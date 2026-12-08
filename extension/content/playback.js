/*
 * What may play, and when:
 * - Block autoplay: in background tabs, or everywhere until you press play.
 * - Autoplay of the next video off.
 * - One at a time: starting a video pauses the ones in other tabs.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const channel = new BroadcastChannel('justtube-playback');
  const TAB = Math.random().toString(36).slice(2);
  const GESTURE_MS = 1500;

  let settings = { enabled: false };
  let attached = false;
  let allowed = null; // The video you may watch: started by you, or seen.
  let gestureAt = -Infinity;
  let autonavDoneFor = null; // Autoplay was already switched off for this video.

  const isMain = (video) => video instanceof HTMLVideoElement && !!video.closest('#movie_player');
  const mainVideo = () => document.querySelector('#movie_player video.html5-main-video');

  /** Pauses a video that started by itself. Returns true if it did. */
  function block(video) {
    const mode = settings.blockAutoplay;
    const id = kit.watchVideoId();
    if (!settings.enabled || mode === 'off' || !id || allowed === id) return false;
    if (document.documentElement.hasAttribute('data-jt-recording')) return false; // A clip (clip.js).
    if (video.closest('.ad-showing')) return false;
    const byYou = performance.now() - gestureAt < GESTURE_MS;
    if (byYou || (mode === 'background' && !document.hidden)) {
      allowed = id;
      return false;
    }
    video.pause();
    return true;
  }

  function onPlaying(e) {
    const video = e.target;
    if (!isMain(video) || block(video)) return;
    if (!settings.enabled) return;
    // Once per video, so switching Autoplay back on yourself stays.
    const id = kit.watchVideoId();
    if (settings.noAutonav && id && autonavDoneFor !== id) {
      const knob = video.closest('#movie_player').querySelector('.ytp-autonav-toggle-button');
      if (knob) {
        autonavDoneFor = id;
        if (knob.getAttribute('aria-checked') === 'true') knob.closest('button')?.click();
      }
    }
    if (settings.pauseOthers && !video.muted) channel.postMessage(TAB);
  }

  // A press on the player, or its keys, means you want it to play.
  function onGesture(e) {
    if (e.type === 'keydown') {
      if ((e.key === ' ' || e.key === 'k') && !kit.typingIn(e)) gestureAt = performance.now();
    } else if (e.target instanceof Element && e.target.closest('#movie_player')) {
      gestureAt = performance.now();
    }
  }

  channel.onmessage = ({ data }) => {
    if (data !== TAB && settings.enabled && settings.pauseOthers) mainVideo()?.pause();
  };

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('play', (e) => isMain(e.target) && block(e.target), true);
    document.addEventListener('playing', onPlaying, true);
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    // Moving to another video asks again.
    document.addEventListener('yt-navigate-start', () => (allowed = null));
  }

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled) attach();
  });
})();
