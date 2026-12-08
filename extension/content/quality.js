/*
 * Video quality: starts each video at the chosen quality.
 *
 * Runs in the page (manifest "world": "MAIN") because only the page can use
 * YouTube's player. content.js puts the setting on <html data-jt-quality="…">.
 *
 * Each new video in the main player (also the miniplayer) starts at the chosen
 * quality, or the best it has. 'auto' leaves it to YouTube. If you change the
 * quality yourself, it stays until the next video. Hover previews are left
 * alone.
 */
(() => {
  'use strict';

  const root = document.documentElement;

  /** YouTube's quality names and their heights. */
  const HEIGHT = {
    highres: 4320,
    hd2880: 2880,
    hd2160: 2160,
    hd1440: 1440,
    hd1080: 1080,
    hd720: 720,
    large: 480,
    medium: 360,
    small: 240,
    tiny: 144,
  };

  let doneFor = ''; // The video it was last set for.
  let timer = 0;

  /** The choice for where the video is: full screen, a playlist, or else. */
  function wanted() {
    if (root.getAttribute('data-jt') !== 'on') return 'auto';
    const special = (name) => {
      const value = root.getAttribute(name);
      return value && value !== 'auto' ? value : null;
    };
    return (
      (document.fullscreenElement && special('data-jt-quality-fs')) ||
      (new URLSearchParams(location.search).has('list') && special('data-jt-quality-list')) ||
      root.getAttribute('data-jt-quality') ||
      'auto'
    );
  }

  // With no choice outside full screen, the quality from before comes back.
  let beforeFullscreen = null;

  document.addEventListener('fullscreenchange', () => {
    const p = player();
    if (!p) return;
    const choice = root.getAttribute('data-jt-quality-fs');
    if (document.fullscreenElement) {
      if (!choice || choice === 'auto') return;
      beforeFullscreen = p.getPlaybackQuality?.() ?? null;
      schedule(true);
    } else if (beforeFullscreen) {
      if (wanted() === 'auto') p.setPlaybackQualityRange(beforeFullscreen, beforeFullscreen);
      else schedule(true);
      beforeFullscreen = null;
    }
  });

  /** The highest level at or below the choice, or else the lowest one. */
  function pick(levels, want) {
    const known = levels.filter((l) => l in HEIGHT).sort((a, b) => HEIGHT[b] - HEIGHT[a]);
    if (!known.length) return null;
    if (want === 'best') return known[0];
    const max = Number(want);
    return known.find((l) => HEIGHT[l] <= max) ?? known[known.length - 1];
  }

  function player() {
    const p = document.getElementById('movie_player');
    return p && typeof p.getAvailableQualityLevels === 'function' ? p : null;
  }

  /** Sets the video's quality. Returns true when done. */
  function setNow(force) {
    const want = wanted();
    const p = player();
    if (!p) return false;
    if (p.classList.contains('ad-showing')) return false; // Waits for the video after the ad.
    const id = p.getVideoData?.()?.video_id ?? '';
    if (!id) return false;
    if (!force && id === doneFor) return true;
    if (want === 'auto') {
      doneFor = id;
      return true;
    }
    const level = pick(p.getAvailableQualityLevels() ?? [], want);
    if (!level) return false; // Levels aren't known yet.
    try {
      p.setPlaybackQualityRange(level, level);
    } catch {
      return false;
    }
    doneFor = id;
    return true;
  }

  /**
   * Tries for a few seconds, since the levels only show once the video starts.
   */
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
  }).observe(root, { attributes: true, attributeFilter: ['data-jt', 'data-jt-quality'] });
  last = wanted();
})();
