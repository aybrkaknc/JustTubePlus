/*
 * What you've watched, kept in this browser only (storage.local "history":
 * video ID → [position, duration, watched, saved at]). watched is 1, 0, or -1
 * when you took the mark off yourself.
 *
 * On a watch page it saves where you are, and a video you left part-way starts
 * again from there. Ads, live streams, Shorts and videos under a minute aren't
 * saved. marks.js shows it on thumbnails.
 *
 * Exposes globalThis.JustTubeHistory.
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const KEY = 'history';
  const MAX = 10000;
  const WATCHED = 0.5; // This far in counts as watched.
  const FINISHED = 0.95; // From here it starts at the beginning again.
  const MIN_SECONDS = 60;
  const MIN_RESUME = 10;

  let settings = { enabled: false };
  let attached = false;
  let entries = {};
  const listeners = new Set();
  let currentId = null; // The video whose resume has been dealt with.
  let savedAt = 0;

  const ready = api.storage.local.get(KEY).then(
    (data) => {
      entries = data[KEY] ?? {};
      listeners.forEach((fn) => fn());
    },
    () => {},
  );
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEY]) return;
    entries = changes[KEY].newValue ?? {};
    listeners.forEach((fn) => fn());
  });

  function write() {
    const ids = Object.keys(entries);
    if (ids.length > MAX) {
      ids.sort((a, b) => entries[a][3] - entries[b][3]);
      for (const id of ids.slice(0, ids.length - MAX)) delete entries[id];
    }
    api.storage.local.set({ [KEY]: entries }).catch(() => {});
  }

  /** { position, duration, watched } for a video, or null. */
  function get(id) {
    const entry = entries[id];
    return entry ? { position: entry[0], duration: entry[1], watched: entry[2] } : null;
  }

  /** Marks or unmarks a video as watched, by hand. */
  function mark(id, watched) {
    const duration = entries[id]?.[1] ?? 0;
    // Taking the mark off also forgets the position.
    entries[id] = [watched ? duration : 0, duration, watched ? 1 : -1, Date.now()];
    write();
    listeners.forEach((fn) => fn());
  }

  // ---- The video playing ----

  const video = () => document.querySelector('ytd-watch-flexy video.html5-main-video');

  /**
   * The ID being watched, if it's one that gets saved. Asked of the player
   * (player-api.js), not read from the address: moving to another video, the
   * address changes while the player still holds the last one.
   */
  function watchingId(v) {
    const player = v.closest('#movie_player');
    document.dispatchEvent(new CustomEvent('justtube:ask-video'));
    const id = player?.getAttribute('data-jt-video');
    if (!id || !player || player.classList.contains('ad-showing') || document.documentElement.hasAttribute('data-jt-recording')) return null;
    if (!Number.isFinite(v.duration) || v.duration < MIN_SECONDS || player.querySelector('.ytp-time-display.ytp-live')) return null;
    return id;
  }

  /** Stores where a video got to; true once it counts as watched. */
  function store(id, time, duration) {
    const old = entries[id];
    const reached = time / duration >= WATCHED;
    entries[id] = [Math.floor(time), Math.floor(duration), reached || old?.[2] === 1 ? 1 : (old?.[2] ?? 0), Date.now()];
    savedAt = performance.now();
    write();
  }

  /** For Glance, whose page has no content script: it reports the position itself. */
  function record(id, time, duration) {
    if (!settings.enabled || !id || !(duration >= MIN_SECONDS) || time < 1 || performance.now() - savedAt < 5000) return;
    store(id, time, duration);
  }

  function save(v) {
    if (!settings.enabled) return;
    const id = watchingId(v);
    if (!id || id !== currentId || v.currentTime < 1) return;
    store(id, v.currentTime, v.duration);
  }

  // ---- Resume ----

  function clock(seconds) {
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)];
    if (!parts[0]) parts.shift();
    return parts.map((n, i) => (i ? String(n).padStart(2, '0') : String(n))).join(':');
  }

  let notice = null;

  function showNotice(v, position) {
    notice?.remove();
    notice = kit.el('div', 'jt-resume');
    const restart = kit.el('button', '', t('Start over'));
    restart.type = 'button';
    restart.addEventListener('click', (e) => {
      e.stopPropagation();
      v.currentTime = 0;
      notice.remove();
    });
    notice.append(kit.el('span', '', t('Resumed at $1', clock(position))), restart);
    for (const type of ['mousedown', 'mouseup', 'dblclick', 'pointerdown']) notice.addEventListener(type, (e) => e.stopPropagation());
    v.closest('#movie_player')?.append(notice);
    const mine = notice;
    setTimeout(() => mine.remove(), 8000);
  }

  /** Once per video: jumps to where you left it. */
  async function resume(v) {
    await ready;
    const id = watchingId(v);
    if (!id || id === currentId) return;
    currentId = id;
    notice?.remove();
    const entry = entries[id];
    if (!settings.resumeVideos || !entry || new URLSearchParams(location.search).has('t')) return;
    const [position] = entry;
    if (position < MIN_RESUME || position > v.duration * FINISHED || Math.abs(v.currentTime - position) < 5) return;
    v.currentTime = position;
    showNotice(v, position);
  }

  function onTime(e) {
    const v = e.target;
    if (v !== video() || !settings.enabled) return;
    const id = watchingId(v);
    if (!id) return;
    if (id !== currentId) resume(v);
    else if (performance.now() - savedAt > 5000) save(v);
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('timeupdate', onTime, true);
    document.addEventListener('pause', (e) => e.target === video() && save(e.target), true);
    window.addEventListener('pagehide', () => video() && save(video()));
    document.addEventListener('yt-navigate-start', () => {
      if (video()) save(video());
      notice?.remove();
    });
    // Something new is loading into the player, so it may resume again.
    document.addEventListener('emptied', (e) => e.target === video() && (currentId = null), true);
  }

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled) attach();
  });

  globalThis.JustTubeHistory = Object.freeze({ get, mark, record, clock, onChange: (fn) => listeners.add(fn) });
})();
