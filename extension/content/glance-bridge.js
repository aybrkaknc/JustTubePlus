/*
 * Glance's link to the player in its window (see glance.js). Runs in the
 * page's own world, because the player's methods (cueVideoById, playVideo…)
 * can't be called from a content script.
 *
 * The window's page is a same-origin iframe, so this script can reach its
 * player. glance.js sends commands with window.postMessage and reads the
 * player's state from the iframe's data-p attribute.
 */
(() => {
  'use strict';

  const ALLOWED = new Set(['cueVideoById', 'loadVideoById', 'playVideo', 'pauseVideo', 'stopVideo', 'seekTo', 'mute', 'unMute', 'setVolume', 'setRate']);
  let pending = [];
  let last = '';

  const frame = () => document.querySelector('iframe.jt-glance-frame');

  function playerOf(f) {
    try {
      const p = f?.contentDocument?.getElementById('movie_player');
      return p && typeof p.getPlayerState === 'function' && typeof p.cueVideoById === 'function' ? p : null;
    } catch {
      return null;
    }
  }

  /** The player only knows its own speeds; others go straight to the video. */
  function setRate(p, rate) {
    if (p.getAvailablePlaybackRates?.().includes(rate)) p.setPlaybackRate(rate);
    else {
      const video = p.querySelector('video.html5-main-video');
      if (video) video.playbackRate = rate;
    }
  }

  function flush(p) {
    for (const cmd of pending.splice(0)) {
      try {
        if (cmd.fn === 'setRate') setRate(p, cmd.args[0]);
        else p[cmd.fn](...cmd.args);
      } catch {}
    }
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || e.origin !== location.origin || d?.jtg !== 'cmd' || !ALLOWED.has(d.fn)) return;
    pending.push({ fn: d.fn, args: Array.isArray(d.args) ? d.args : [] });
    const p = playerOf(frame());
    if (p) flush(p);
  });

  function report() {
    const f = frame();
    if (!f) return;
    const p = playerOf(f);
    let s = { ready: 0 };
    if (p) {
      flush(p);
      let status = '';
      let rid = '';
      let title = '';
      let author = '';
      try {
        const response = p.getPlayerResponse?.();
        status = response?.playabilityStatus?.status ?? '';
        rid = response?.videoDetails?.videoId ?? '';
        title = response?.videoDetails?.title ?? '';
        author = response?.videoDetails?.author ?? '';
      } catch {}
      s = {
        ready: 1,
        state: p.getPlayerState(),
        time: Math.round(p.getCurrentTime() * 10) / 10,
        dur: Math.round(p.getDuration?.() ?? 0),
        id: p.getVideoData?.()?.video_id ?? '',
        ad: p.classList.contains('ad-showing') ? 1 : 0,
        // The video can't play at all (members only, private, age check…).
        bad: status && status !== 'OK' ? 1 : 0,
        rid,
        title,
        author,
        vol: p.getVolume?.() ?? 100,
        muted: p.isMuted?.() ? 1 : 0,
        rate: Math.round((p.querySelector('video.html5-main-video')?.playbackRate ?? 1) * 100) / 100,
      };
    }
    const json = JSON.stringify(s);
    if (json === last) return;
    last = json;
    f.dataset.p = json;
    f.dispatchEvent(new CustomEvent('jt-glance-state'));
  }

  // A like or comment notification has no link: its video and comment are only
  // in the page's data, so they are noted on the row before glance.js sees the click.
  window.addEventListener('pointerdown', (e) => {
    const row = e.target instanceof Element && e.target.closest('ytd-notification-renderer');
    if (!row) return;
    const found = row.data?.navigationEndpoint?.getCommentsFromInboxCommand;
    if (found) row.dataset.jtComment = JSON.stringify({ v: found.videoId, c: found.linkedCommentId });
    else delete row.dataset.jtComment;
  }, true);

  // Glance took the click: the bell's menu closes, as it would on its own.
  window.addEventListener('jt-glance-notice', (e) => e.target.closest?.('tp-yt-iron-dropdown')?.close?.(), true);

  // The player says when its state changes, so a picture is noticed at once
  // (the timer only keeps the time up to date).
  let listening = null;
  function listen() {
    const p = playerOf(frame());
    if (!p || listening === p) return;
    listening = p;
    try {
      p.addEventListener('onStateChange', report);
    } catch {}
  }

  setInterval(() => {
    listen();
    report();
  }, 100);
})();
