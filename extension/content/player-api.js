/*
 * Starting volume, and the mouse wheel over the video: volume, or speed with
 * Ctrl. A short label over the video shows the new value.
 *
 * Runs in the page (manifest "world": "MAIN") to use the player's own volume
 * and speed. Settings: <html data-jt-volume="…" data-jt-wheel="on|off">.
 * The speed shortcuts arrive as `justtube:speed` events ("up" / "down").
 * `justtube:ask-video` puts the playing video's ID on the player.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const SPEED_STEP = 0.05;
  const VOLUME_STEP = 5;

  const on = () => root.getAttribute('data-jt') === 'on';

  function player() {
    const p = document.getElementById('movie_player');
    return p && typeof p.setVolume === 'function' ? p : null;
  }

  // ---- Which video the player holds (history.js asks) ----

  document.addEventListener('justtube:ask-video', () => {
    const p = player();
    p?.setAttribute('data-jt-video', p.getVideoData?.()?.video_id ?? '');
  });

  // ---- Starting volume ----

  let doneFor = '';

  function startVolume() {
    const want = Number(root.getAttribute('data-jt-volume'));
    const p = player();
    if (!on() || !want || !p || p.classList.contains('ad-showing')) return;
    const id = p.getVideoData?.()?.video_id ?? '';
    if (!id || id === doneFor) return;
    doneFor = id;
    p.setVolume(want);
  }

  document.addEventListener('playing', (e) => e.target instanceof HTMLVideoElement && e.target.closest('#movie_player') && startVolume(), true);

  // ---- The label over the video ----

  let label = null;
  let labelTimer = 0;

  function show(text) {
    const p = player();
    if (!p) return;
    if (!label || !p.contains(label)) {
      label = document.createElement('div');
      label.className = 'jt-bezel';
      p.append(label);
    }
    label.textContent = text;
    label.classList.add('visible');
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => label.classList.remove('visible'), 900);
  }

  // ---- Speed ----

  function changeSpeed(direction) {
    const p = player();
    const video = p?.querySelector('video.html5-main-video');
    if (!video || p.classList.contains('ad-showing')) return;
    const next = Math.round(Math.min(16, Math.max(0.25, video.playbackRate + direction * SPEED_STEP)) * 100) / 100;
    // The player only knows its own steps. Others go straight to the video.
    if (p.getAvailablePlaybackRates?.().includes(next)) p.setPlaybackRate(next);
    else video.playbackRate = next;
    show(`${next}×`);
  }

  document.addEventListener('justtube:speed', (e) => on() && changeSpeed(e.detail === 'up' ? 1 : -1));

  // ---- Mouse wheel ----

  // Menus and panels over the video keep their own scrolling.
  const OWN_SCROLL = '.ytp-popup, .ytp-settings-menu, .ytp-fullscreen-grid, .ytp-playlist-menu, .jt-tools-panel';

  window.addEventListener(
    'wheel',
    (e) => {
      if (!on() || root.getAttribute('data-jt-wheel') !== 'on' || !e.deltaY) return;
      const target = e.target instanceof Element ? e.target : null;
      const p = player();
      if (!p || !target || !p.contains(target) || target.closest(OWN_SCROLL)) return;
      e.preventDefault();
      e.stopPropagation();
      const direction = e.deltaY < 0 ? 1 : -1;
      if (e.ctrlKey) {
        changeSpeed(direction);
        return;
      }
      const volume = Math.min(100, Math.max(0, (p.isMuted() ? 0 : p.getVolume()) + direction * VOLUME_STEP));
      if (volume > 0 && p.isMuted()) p.unMute();
      p.setVolume(volume);
      show(`${volume}%`);
    },
    { capture: true, passive: false },
  );
})();
