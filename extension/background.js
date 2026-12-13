/*
 * Background script. Gets dislike counts from the Return YouTube Dislike API
 * and sponsor segments from the SponsorBlock API for the content script, hands it the waiting music, opens the settings
 * page for the small menu, and marks a new install so YouTube shows where the
 * settings button is (header-button.js).
 *
 * The dislike request is made here because YouTube's page blocks it. Only the
 * video ID is sent, no cookies. The music is read here too: Chrome logs an
 * error when a content script on youtube.com fetches an extension file.
 */
'use strict';

// Firefox loads it from the manifest; Chrome's service worker asks for it.
if (!globalThis.JustTubeI18n) importScripts('shared/i18n.js');

const api = globalThis.browser ?? globalThis.chrome;
const DISLIKE_API = 'https://returnyoutubedislikeapi.com/votes?videoId=';
const VIDEO_ID = /^[\w-]{6,20}$/;

async function fetchDislikes(id) {
  try {
    const r = await fetch(DISLIKE_API + encodeURIComponent(id), { credentials: 'omit' });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data || !Number.isFinite(data.dislikes)) return null;
    return { dislikes: data.dislikes, likes: Number.isFinite(data.likes) ? data.likes : null };
  } catch {
    return null;
  }
}

// SponsorBlock: only the first 4 characters of the video ID's SHA-256 go out,
// so the server can't tell which video it is. The answer lists every video that
// starts like that, and the matching one is kept here.
const SEGMENT_API = 'https://sponsor.ajay.app/api/skipSegments/';
const SEGMENT_KINDS = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'];
const segmentCache = new Map(); // id → { at, segments }
const SEGMENT_KEEP = 10 * 60 * 1000;

async function fetchSegments(id) {
  const hit = segmentCache.get(id);
  if (hit && Date.now() - hit.at < SEGMENT_KEEP) return hit.segments;
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
    const prefix = [...new Uint8Array(digest)].slice(0, 2).map((b) => b.toString(16).padStart(2, '0')).join('');
    const query = `?categories=${encodeURIComponent(JSON.stringify(SEGMENT_KINDS))}&actionTypes=${encodeURIComponent('["skip"]')}`;
    const r = await fetch(SEGMENT_API + prefix + query, { credentials: 'omit' });
    let segments = [];
    if (r.ok) {
      const list = await r.json();
      const mine = Array.isArray(list) ? list.find((v) => v?.videoID === id) : null;
      segments = (mine?.segments ?? [])
        .filter((x) => SEGMENT_KINDS.includes(x?.category) && Array.isArray(x.segment) && x.segment.length === 2 && x.segment.every(Number.isFinite) && x.segment[1] > x.segment[0])
        .map((x) => ({ start: x.segment[0], end: x.segment[1], kind: x.category }));
    } else if (r.status !== 404) {
      return null; // Not cached: try again next time.
    }
    if (segmentCache.size > 50) segmentCache.clear();
    segmentCache.set(id, { at: Date.now(), segments });
    return segments;
  } catch {
    return null;
  }
}

let liftMusic = null;

// The music file as base64 text, which messages can carry in every browser.
function getLiftMusic() {
  liftMusic ??= fetch(api.runtime.getURL('audio/lift.ogg'))
    .then((r) => r.arrayBuffer())
    .then((b) => {
      const bytes = new Uint8Array(b);
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(text);
    })
    .catch(() => {
      liftMusic = null;
      return null;
    });
  return liftMusic;
}

api.runtime.onInstalled.addListener(({ reason }) => {
  // A new install starts with the centred video (theatre mode) and the setup
  // steps.
  if (reason === 'install') {
    api.storage.local.set({ showIntro: true, showSettingsHint: true, sideView: false });
    api.tabs.create({ url: api.runtime.getURL('welcome/welcome.html') });
  }
});

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'jt:open-options') {
    Promise.resolve(api.runtime.openOptionsPage())
      .catch(() => api.tabs.create({ url: api.runtime.getURL('options/options.html') }))
      .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'jt:segments' && typeof msg.videoId === 'string' && VIDEO_ID.test(msg.videoId)) {
    fetchSegments(msg.videoId).then((segments) => sendResponse({ segments }));
    return true;
  }
  if (msg?.type === 'jt:lift-music') {
    getLiftMusic().then((data) => sendResponse({ data }));
    return true;
  }
  if (!msg || msg.type !== 'jt:dislikes' || typeof msg.videoId !== 'string' || !VIDEO_ID.test(msg.videoId)) return false;
  fetchDislikes(msg.videoId).then((votes) => sendResponse(votes ?? { dislikes: null, likes: null }));
  return true; // Keeps the message open for the reply.
});

// Keyboard shortcuts go to the active tab (extras.js). Other sites have no
// JustTubePlus script, so the message just fails.
api.commands?.onCommand.addListener(async (command) => {
  const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id) api.tabs.sendMessage(tab.id, { type: 'jt:command', command }).catch(() => {});
});

// ---- Downloads (content/download.js and the helper program) ----

// Downloads are held here, so they go on when their page is left or closed.
// Two run at once and the rest wait. They're listed in storage.local
// ("downloads") for the settings page.
const HELPER = 'com.justtubeplus.helper';
const AT_ONCE = 2;
const KEPT = 100;
const jobs = new Map(); // key → what the pages show, and the helper's port
const LIST_ID = /^(PL|OL|UU)[\w-]{10,64}$/;
const pages = new Set();
const { t } = globalThis.JustTubeI18n;

const publicJob = ({ port, subs, ...job }) => ({ type: 'job', ...job });
const active = (job) => job?.state === 'queued' || job?.state === 'running';

function tell(message) {
  for (const page of pages) page.postMessage(message);
}

// The saved list changes one step at a time.
let saving = Promise.resolve();

function editList(edit) {
  saving = saving
    .then(async () => {
      const { downloads = [] } = await api.storage.local.get('downloads');
      await api.storage.local.set({ downloads: edit(downloads).slice(0, KEPT) });
    })
    .catch((err) => console.warn('[JustTube] downloads list', err));
}

function remember(job) {
  const { type, percent, speed, eta, stage, ...entry } = publicJob(job);
  editList((list) => [entry, ...list.filter((other) => other.id !== job.id)]);
}

// The browser closed in the middle of these.
editList((list) => list.map((entry) => (active(entry) && !jobs.has(entry.id) ? { ...entry, state: 'error', code: 'stopped' } : entry)));

/** One request to the helper. `onEnd` gets 'missing' if it isn't installed. */
function ask(request, onMessage, onEnd) {
  let port;
  try {
    port = api.runtime.connectNative(HELPER);
  } catch {
    onEnd('missing');
    return null;
  }
  port.onMessage.addListener(onMessage);
  port.onDisconnect.addListener((p) => {
    const why = api.runtime.lastError?.message ?? p.error?.message ?? '';
    onEnd(/not found|forbidden|no such native/i.test(why) ? 'missing' : why);
  });
  port.postMessage(request);
  return port;
}

function notify(job) {
  const done = job.state === 'done';
  const why = job.code === 'missing' || job.code === 'tools' ? t('Open the video and press Download to set up.') : (job.detail ?? '');
  api.notifications
    ?.create(done ? `jt-file:${job.file}` : `jt-error:${job.id}`, {
      type: 'basic',
      iconUrl: api.runtime.getURL('icons/icon-128.png'),
      title: done ? t('Download finished') : t('Download failed. $1', '').trim(),
      message: (done ? (job.list ? [job.title, t('Videos: $1', job.count)].join('\n') : job.file) : [job.title, why].filter(Boolean).join('\n')) || job.id,
    })
    ?.catch?.(() => {});
}

const reveal = (file) => ask({ cmd: 'reveal', file }, () => {}, () => {});

// Clicking "finished" shows the file in its folder.
api.notifications?.onClicked.addListener((id) => {
  if (id.startsWith('jt-file:')) reveal(id.slice('jt-file:'.length));
  api.notifications.clear(id);
});

function update(job, patch) {
  if (jobs.get(job.id) !== job) return; // Cancelled.
  const was = job.state;
  Object.assign(job, patch);
  tell(publicJob(job));
  if (job.state === was) return;
  remember(job);
  if (!active(job)) {
    notify(job);
    next();
  }
}

function run(job) {
  update(job, { state: 'running', percent: 0 });
  job.port = ask(
    { cmd: 'download', id: job.video, list: job.list, ...job.clip, kind: job.kind, quality: job.quality, subs: job.subs },
    ({ type, ...data }) => {
      if (type === 'progress') update(job, data);
      else if (type === 'done') update(job, { ...data, state: 'done', port: null });
      else if (type === 'error') update(job, { ...data, state: 'error', port: null });
    },
    (why) => {
      if (job.state === 'running') update(job, { state: 'error', code: why === 'missing' ? 'missing' : 'helper', port: null });
    },
  );
}

/** Starts what's waiting, as far as there's room. */
function next() {
  let room = AT_ONCE - [...jobs.values()].filter((job) => job.state === 'running').length;
  for (const job of jobs.values()) {
    if (room <= 0) break;
    if (job.state !== 'queued') continue;
    room -= 1;
    run(job);
  }
}

/** A video, a part of one (`clip`) or a playlist (`list`). */
function startDownload({ video, list, clip, title, kind, quality, subs }) {
  if (list ? !LIST_ID.test(list) : typeof video !== 'string' || !VIDEO_ID.test(video)) return;
  const range = clip ? { start: Number(clip.start), end: Number(clip.end), fit: !!clip.fit } : undefined;
  // downloadKey() in content/download.js makes the same.
  const id = list ? `list:${list}` : range ? `${video}@${range.start}-${range.end}${range.fit ? '-fit' : ''}-${kind}` : video;
  if (active(jobs.get(id))) return;
  const job = { id, video: list ? undefined : video, list, clip: range, title: String(title ?? '').slice(0, 200), kind, quality, subs, state: 'queued', percent: 0, at: Date.now() };
  jobs.delete(id); // To the back of the line.
  jobs.set(id, job);
  tell(publicJob(job));
  remember(job);
  next();
}

function cancelDownload(id) {
  const job = jobs.get(id);
  if (!job) return;
  jobs.delete(id);
  job.port?.disconnect(); // The helper stops when its input closes.
  tell({ type: 'job', id, state: 'cancelled' });
  editList((list) => list.filter((entry) => entry.id !== id));
  next();
}

/** Takes the finished ones off the list. The files stay. */
function clearDownloads() {
  for (const [id, job] of jobs) if (!active(job)) jobs.delete(id);
  editList((list) => list.filter(active));
}

/** The PowerShell that installs the helper and the tools, for this extension. */
async function setupScript() {
  const [setup, host] = await Promise.all(['helper/setup.ps1', 'helper/host.ps1'].map((path) => fetch(api.runtime.getURL(path)).then((r) => r.text())));
  return setup.replace('__ID__', api.runtime.id).replace('__HOST__', () => host.trimEnd()).replace(/\r/g, '').trimEnd();
}

/** The script as a .bat to open, or as one block to paste into PowerShell. */
async function setupFile() {
  const script = await setupScript();
  const head = [
    '@echo off',
    'set "JTSELF=%~f0"',
    `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:JTSELF); iex $t.Substring($t.IndexOf('#' + 'PS#') + 4)"`,
    'pause',
    'exit /b',
    '#PS#',
  ];
  return `${head.join('\n')}\n${script}`.replace(/\r?\n/g, '\r\n');
}

api.runtime.onConnect.addListener((page) => {
  if (page.name !== 'jt:download') return;
  pages.add(page);
  page.onDisconnect.addListener(() => pages.delete(page));
  for (const job of jobs.values()) page.postMessage(publicJob(job));
  const reply = (message) => pages.has(page) && page.postMessage(message);
  page.onMessage.addListener((msg) => {
    if (msg?.cmd === 'download') startDownload(msg);
    else if (msg?.cmd === 'cancel') cancelDownload(msg.id);
    // The page names a job; the file and the settings are the ones held here.
    else if (msg?.cmd === 'reveal') {
      const file = jobs.get(msg.id)?.file;
      if (file) reveal(file);
    } else if (msg?.cmd === 'retry') {
      const job = jobs.get(msg.id);
      if (job && !active(job)) startDownload(job);
    }
    else if (msg?.cmd === 'reveal') reveal(String(msg.file ?? ''));
    else if (msg?.cmd === 'clear') clearDownloads();
    else if (msg?.cmd === 'check' || msg?.cmd === 'setup') {
      let answered = false;
      ask(
        { cmd: msg.cmd },
        (data) => {
          answered ||= data.type !== 'installing';
          reply(data);
        },
        (why) => answered || reply(why === 'missing' ? { type: 'missing' } : { type: 'error', code: 'helper' }),
      );
    } else if (msg?.cmd === 'setupFile') {
      setupFile().then((text) => reply({ type: 'setupFile', text }));
    } else if (msg?.cmd === 'setupCommand') {
      setupScript().then((script) => reply({ type: 'setupCommand', text: `& {\n${script}\n}\n` }));
    }
  });
});
