/*
 * Playback speed: starts each video at the chosen speed.
 *
 * Runs in the page (manifest "world": "MAIN") because only the page can use
 * YouTube's player. content.js puts the setting on <html data-jt-speed="…">.
 *
 * Each new video in the main player (also the miniplayer) starts at the
 * chosen speed. 'auto' leaves it to YouTube. If you change the speed
 * yourself, it stays until the next video. Ads are left at their own speed.
 */
(() => {
  'use strict';

  const root = document.documentElement;

  let doneFor = ''; // The video it was last set for.
  let timer = 0;

  function wanted() {
    if (root.getAttribute('data-jt') !== 'on') return 'auto';
    return root.getAttribute('data-jt-speed') || 'auto';
  }

  function player() {
    const p = document.getElementById('movie_player');
    return p && typeof p.setPlaybackRate === 'function' ? p : null;
  }

  /** Sets the video's speed. Returns true when done. */
  function setNow(force) {
    const want = wanted();
    const p = player();
    if (!p) return false;
    if (p.classList.contains('ad-showing')) return false; // Waits for the video after the ad.
    const id = p.getVideoData?.()?.video_id ?? '';
    if (!id) return false;
    if (!force && id === doneFor) return true;
    doneFor = id;
    if (want === 'auto') return true;
    const rate = Number(want);
    const rates = p.getAvailablePlaybackRates?.() ?? [];
    if (!rate) return true;
    try {
      // The player only knows its own steps. Faster goes straight to the video.
      if (rates.length && !rates.includes(rate)) {
        const video = p.querySelector('video.html5-main-video');
        if (video) video.playbackRate = rate;
      } else p.setPlaybackRate(rate);
    } catch {
      doneFor = '';
      return false;
    }
    return true;
  }

  /** Tries for a few seconds, until the player has the video. */
  function schedule(force = false) {
    clearInterval(timer);
    if (setNow(force)) return;
    let tries = 0;
    timer = setInterval(() => {
      if (setNow(force) || ++tries > 40) clearInterval(timer);
    }, 250);
  }

  function inMainPlayer(e) {
    return e.target instanceof HTMLVideoElement && e.target.closest('#movie_player');
  }

  // Video events don't bubble, so they're caught on the way down.
  for (const type of ['loadedmetadata', 'playing']) {
    document.addEventListener(type, (e) => inMainPlayer(e) && schedule(), true);
  }
  document.addEventListener('yt-navigate-finish', () => schedule());

  // The setting changed: applies it to the video playing now.
  let last = null;
  new MutationObserver(() => {
    const now = wanted();
    if (now === last) return;
    const first = last === null;
    last = now;
    if (!first && now !== 'auto') schedule(true);
  }).observe(root, { attributes: true, attributeFilter: ['data-jt', 'data-jt-speed'] });
  last = wanted();
})();
