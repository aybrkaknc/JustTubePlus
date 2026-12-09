/*
 * SponsorBlock: the parts of a video that viewers marked (sponsor, intro…).
 * The list comes from background.js (jt:segments). Each kind is jumped over,
 * asked about, or only shown on the progress bar (settings sb*). Skipped time
 * adds up in storage.local "sbSaved" (seconds).
 */
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const KINDS = {
    sponsor: { setting: 'sbSponsor', color: '#00d400', label: () => t('Sponsor') },
    intro: { setting: 'sbIntro', color: '#00ffff', label: () => t('Intro') },
    selfpromo: { setting: 'sbSelfpromo', color: '#ffff00', label: () => t('Self-promotion') },
    interaction: { setting: 'sbInteraction', color: '#cc00ff', label: () => t('Subscribe reminder') },
    outro: { setting: 'sbOutro', color: '#0202ed', label: () => t('Outro') },
  };
  const ASK_MS = 5000;
  const SKIPPED_MS = 6000;

  let settings = { enabled: false, sponsorBlock: false };
  let raw = []; // Every segment of the open video: { start, end, kind }.
  let loadedFor = null; // The video `raw` belongs to.
  let ignored = new Set(); // Segments you undid or chose to stay in.
  let asked = new Set();
  let lastSkip = { index: -1, at: 0 };
  let toastTimer = 0;

  const on = () => settings.enabled && settings.sponsorBlock;
  const mainVideo = () => document.querySelector('#movie_player video.html5-main-video');
  const actionOf = (seg) => settings[KINDS[seg.kind].setting] ?? 'off';
  const active = () => raw.filter((seg) => actionOf(seg) !== 'off');

  // ---- Fetching ----

  async function load(id) {
    loadedFor = id;
    raw = [];
    ignored = new Set();
    asked = new Set();
    draw();
    let reply = null;
    try {
      reply = await api.runtime.sendMessage({ type: 'jt:segments', videoId: id });
    } catch {
      /* The extension was reloaded under the page. */
    }
    if (loadedFor !== id) return;
    if (!Array.isArray(reply?.segments)) {
      loadedFor = null; // Not answered: ask again at the next chance.
      return;
    }
    raw = reply.segments.filter((seg) => KINDS[seg.kind]).sort((a, b) => a.start - b.start);
    draw();
  }

  function refresh() {
    const id = kit.watchVideoId();
    if (!on() || !id) {
      if (raw.length || loadedFor) {
        raw = [];
        loadedFor = null;
        draw();
      }
      return;
    }
    if (id !== loadedFor) load(id);
    else draw();
  }

  // ---- Progress bar marks ----

  function draw() {
    document.getElementById('jt-sb-bar')?.remove();
    const video = mainVideo();
    const bar = document.querySelector('#movie_player .ytp-progress-bar');
    const list = on() ? active() : [];
    if (!bar || !video || !list.length || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const marks = kit.el('div');
    marks.id = 'jt-sb-bar';
    for (const seg of list) {
      const mark = kit.el('span');
      mark.style.left = `${Math.min(100, (seg.start / video.duration) * 100)}%`;
      mark.style.width = `${Math.max(0.3, ((seg.end - seg.start) / video.duration) * 100)}%`;
      mark.style.background = KINDS[seg.kind].color;
      mark.title = KINDS[seg.kind].label();
      marks.append(mark);
    }
    bar.append(marks);
  }

  // ---- Notices over the video ----

  function toast(text, buttons) {
    const player = document.getElementById('movie_player');
    if (!player) return;
    player.querySelector('.jt-sb-toast')?.remove();
    clearTimeout(toastTimer);
    const box = kit.el('div', 'jt-sb-toast');
    box.append(kit.el('span', 'jt-sb-dot'), kit.el('span', 'jt-sb-text', text));
    for (const [label, run] of buttons.list) {
      const button = kit.el('button', 'jt-sb-button', label);
      button.type = 'button';
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        run();
        box.remove();
      });
      box.append(button);
    }
    player.append(box);
    toastTimer = setTimeout(() => box.remove(), buttons.ms);
  }

  function addSaved(seconds) {
    if (!(seconds > 0)) return;
    api.storage.local
      .get('sbSaved')
      .then(({ sbSaved }) => api.storage.local.set({ sbSaved: Math.max(0, (Number(sbSaved) || 0) + seconds) }))
      .catch(() => {});
  }

  function skip(video, index, seg) {
    // The jump takes a moment: don't skip the same part twice in a row.
    if (lastSkip.index === index && performance.now() - lastSkip.at < 1500) return;
    lastSkip = { index, at: performance.now() };
    const from = video.currentTime;
    video.currentTime = seg.end;
    addSaved(seg.end - from);
    toast(t('$1 skipped', KINDS[seg.kind].label()), {
      ms: SKIPPED_MS,
      list: [
        [
          t('Undo'),
          () => {
            ignored.add(index);
            video.currentTime = seg.start;
            addSaved(from - seg.end);
          },
        ],
      ],
    });
  }

  function ask(video, index, seg) {
    asked.add(index);
    toast(t('$1 here', KINDS[seg.kind].label()), {
      ms: ASK_MS,
      list: [
        [t('Skip'), () => skip(video, index, seg)],
        [t('Stay'), () => ignored.add(index)],
      ],
    });
  }

  // ---- Watching the video ----

  function onTime(e) {
    const video = e.target;
    if (!on() || !(video instanceof HTMLVideoElement) || !video.matches('#movie_player video.html5-main-video')) return;
    if (!raw.length || video.closest('.ad-showing')) return;
    if (!document.getElementById('jt-sb-bar') && active().length) draw();
    const now = video.currentTime;
    raw.forEach((seg, index) => {
      const action = actionOf(seg);
      if ((action !== 'skip' && action !== 'ask') || ignored.has(index)) return;
      if (now < seg.start || now >= seg.end - 0.3) return;
      if (action === 'skip') skip(video, index, seg);
      else if (!asked.has(index)) ask(video, index, seg);
    });
  }

  document.addEventListener('timeupdate', onTime, true);
  document.addEventListener('durationchange', (e) => e.target instanceof HTMLVideoElement && on() && draw(), true);
  document.addEventListener('yt-navigate-finish', refresh);
  document.addEventListener('yt-navigate-start', () => {
    clearTimeout(toastTimer);
    document.querySelector('.jt-sb-toast')?.remove();
  });

  kit.onSettings((next) => {
    settings = next;
    refresh();
  });
})();
