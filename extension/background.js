/*
 * Background script. Gets dislike counts from the Return YouTube Dislike API
 * for the content script, hands it the waiting music, opens the settings
 * page for the small menu, and marks a new install so YouTube shows where the
 * settings button is (header-button.js).
 *
 * The dislike request is made here because YouTube's page blocks it. Only the
 * video ID is sent, no cookies. The music is read here too: Chrome logs an
 * error when a content script on youtube.com fetches an extension file.
 */
'use strict';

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
const HELPER = 'com.justtubeplus.helper';
const jobs = new Map(); // video ID → what the page shows, and the helper's port
const pages = new Set();

const publicJob = ({ port, ...job }) => ({ type: 'job', ...job });

function tell(message) {
  for (const page of pages) page.postMessage(message);
}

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

function startDownload({ id, kind, quality, subs }) {
  if (jobs.get(id)?.port) return;
  const job = { id, state: 'running', percent: 0 };
  jobs.set(id, job);
  const update = (patch) => {
    if (jobs.get(id) !== job) return; // Cancelled.
    Object.assign(job, patch);
    tell(publicJob(job));
  };
  update({});
  job.port = ask(
    { cmd: 'download', id, kind, quality, subs },
    ({ type, ...data }) => {
      if (type === 'progress') update(data);
      else if (type === 'done') update({ ...data, state: 'done', port: null });
      else if (type === 'error') update({ ...data, state: 'error', port: null });
    },
    (why) => {
      if (job.state === 'running') update({ state: 'error', code: why === 'missing' ? 'missing' : 'helper', port: null });
    },
  );
}

function cancelDownload(id) {
  const job = jobs.get(id);
  if (!job) return;
  jobs.delete(id);
  job.port?.disconnect(); // The helper stops when its input closes.
  tell({ type: 'job', id, state: 'cancelled' });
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
