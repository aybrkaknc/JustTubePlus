/*
 * Glance: a short video opens in a window over the page and plays at once,
 * with no page load. Click it, or (in "Key and click" mode) hold the chosen key
 * while clicking any video.
 *
 * YouTube won't play its /embed player inside youtube.com (error 152), so the
 * window holds one hidden copy of YouTube's own watch page in an iframe (same
 * origin). That page loads once, at idle, is cut down to the player with a
 * stylesheet, and is driven by glance-bridge.js, which runs in the page's world
 * (a content script can't call the player's methods). Switching video is then
 * a player call, with no page load.
 *
 * The window opens in the click itself, with the thumbnail as a poster, and a
 * ring shows until there is a picture, so it never looks stuck. If YouTube's
 * hover preview was playing, the video starts from the second it reached.
 * With "Mouse wheel changes volume" on, the wheel changes the volume over the
 * window, and Ctrl+wheel the speed, as on the video page.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const THUMB = 'ytd-thumbnail, yt-thumbnail-view-model';
  const TITLE = '#video-title, .ytLockupMetadataViewModelTitle, .yt-lockup-metadata-view-model__title, h3';
  // The duration badge, in the old (ytd-thumbnail) and new (lockup) markup. Its
  // class names change, so match on the element and a stable part of the name.
  const BADGE = 'badge-shape, [class*="BadgeShapeText"], [class*="badge-shape__text"], ytd-thumbnail-overlay-time-status-renderer';
  const CLOCK = /^\d{1,2}(?::\d{2}){1,2}$/;
  const STUCK = 9000; // ms without a picture before the window says why.
  const VOLUME_STEP = 5; // The same steps as the wheel on the video page.
  const SPEED_STEP = 0.05;

  // What the page inside the window shows: only the player, filling the frame.
  const FRAME_CSS = `
    ytd-masthead, #masthead-container, #secondary, #below, #comments, #chat,
    ytd-miniplayer, tp-yt-app-drawer, #guide, ytd-mini-guide-renderer,
    ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop, #cinematics,
    ytd-watch-flexy #related { display: none !important; }
    html, body { overflow: hidden !important; background: #000 !important; }
    ytd-app { --ytd-masthead-height: 0px !important; }
    #movie_player { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 2147483000 !important; }
    #movie_player .html5-video-container, #movie_player video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; }
  `;

  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    open: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'],
    close: ['M6 6l12 12', 'M18 6 6 18'],
  };

  let settings = { enabled: false };
  let attached = false;

  // ---- Page side: which card, which video, how long ----

  /** Seconds from a card's duration badge ("3:28", "1:02:15"), or null. */
  function durationOf(card) {
    const scope = card.querySelector(THUMB) ?? card;
    for (const node of scope.querySelectorAll(BADGE)) {
      const text = node.textContent.trim();
      if (!CLOCK.test(text)) continue;
      return text.split(':').map(Number).reduce((total, n) => total * 60 + n, 0);
    }
    return null;
  }

  /** The /watch link of a card, or null. */
  function linkOf(card) {
    for (const a of card.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href?.startsWith('/watch') && !href.includes('list=RD')) return a;
    }
    return null;
  }

  /** What the card is, or null when it isn't a plain video card. */
  function inspect(card) {
    const link = linkOf(card);
    const id = link && kit.videoIdOf(link.getAttribute('href'));
    return id ? { card, link, id, seconds: durationOf(card) } : null;
  }

  const auto = () => settings.glanceMode === 'auto';
  const unplayable = new Set(); // Videos the window can't play (members only…): they open normally.

  /** Is a plain click on this video a Glance? */
  function shortEnough(info) {
    return auto() && info.seconds !== null && info.seconds < settings.glanceMinutes * 60 && !unplayable.has(info.id);
  }

  // The key only counts in "Key and click" mode.
  const modifierOf = (e) => settings.glanceMode === 'modifier' && ({ alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey })[settings.glanceKey];
  const anyModifier = (e) => e.altKey || e.ctrlKey || e.shiftKey || e.metaKey;

  let hoverCard = null;

  /**
   * The card of a video link. YouTube's hover preview floats over the card, not
   * inside it, so a link in the preview leads back to the card by its video.
   */
  function cardOf(link) {
    const own = link.closest(kit.VIDEO_CARDS);
    if (own || !link.closest('ytd-video-preview')) return own;
    const id = kit.videoIdOf(link.getAttribute('href'));
    if (!id) return null;
    if (hoverCard?.isConnected && inspect(hoverCard)?.id === id) return hoverCard;
    for (const card of document.querySelectorAll(kit.VIDEO_CARDS)) {
      if (card.getBoundingClientRect().height && inspect(card)?.id === id) return card;
    }
    return null;
  }

  /** Where YouTube's own hover preview is, in seconds (0 when none plays). */
  function previewTime() {
    const video = document.querySelector('ytd-video-preview video');
    return video && video.isConnected && !video.paused && video.currentTime > 1 ? video.currentTime : 0;
  }

  // ---- The window ----

  let ui = null;
  let state = 'idle'; // 'idle' | 'open'
  let current = null; // The card shown in the window.
  let want = null; // { id, at, sent } while the window is open.
  let player = { ready: 0 }; // What glance-bridge.js reports.
  let pausedPage = [];
  let lastFocus = null;
  let stuckTimer = 0;

  /** Calls a method of the player (through glance-bridge.js). */
  function send(fn, ...args) {
    window.postMessage({ jtg: 'cmd', fn, args }, location.origin);
  }

  const setLoading = (on) => {
    if (ui) ui.stage.dataset.loading = on ? 'true' : 'false';
  };

  const icon = (name, size) => kit.svg(ICONS[name], { size, pathAttrs: LINE });

  /** Sizes the stage from the window size. */
  function layout() {
    if (!ui) return;
    const w = Math.max(280, Math.round(Math.min(innerWidth * 0.8 - 16, (innerHeight - 100) * (16 / 9))));
    ui.root.style.setProperty('--jt-glance-w', `${w + 16}px`);
    ui.stage.style.height = `${Math.round((w * 9) / 16)}px`;
  }

  /** Shows a word for a moment over the picture (the volume, the speed). */
  function flash(text) {
    ui.osd.textContent = text;
    ui.osd.dataset.on = 'true';
    clearTimeout(ui.osdTimer);
    ui.osdTimer = setTimeout(() => {
      if (ui) ui.osd.dataset.on = 'false';
    }, 900);
  }

  /**
   * The wheel, as on the video page: volume, or with Ctrl the speed. With the
   * setting off it does nothing, but the page behind still doesn't scroll.
   */
  function onWheel(e) {
    e.preventDefault();
    if (state !== 'open' || !settings.wheelControl || !e.deltaY || !player.ready) return;
    const direction = e.deltaY < 0 ? 1 : -1;
    if (e.ctrlKey) {
      const rate = Math.round(Math.min(16, Math.max(0.25, (player.rate ?? 1) + direction * SPEED_STEP)) * 100) / 100;
      send('setRate', rate);
      flash(`${rate}×`);
      return;
    }
    const volume = Math.min(100, Math.max(0, (player.muted ? 0 : (player.vol ?? 100)) + direction * VOLUME_STEP));
    if (volume > 0 && player.muted) send('unMute');
    send('setVolume', volume);
    flash(t('Volume $1%', volume));
  }

  // ---- The player ----

  function onPlayerState() {
    try {
      player = JSON.parse(ui.frame.dataset.p);
    } catch {
      player = { ready: 0 };
    }
    if (state !== 'open') {
      // Nobody is watching: the page's own autoplay must not keep going.
      if (player.ready && player.state === 1) send('pauseVideo');
      return;
    }
    drive();
  }

  /** Moves the open window toward "the wanted video is playing". */
  function drive() {
    if (!want || !player.ready) return;
    if (player.bad && (player.rid || player.id) === want.id) {
      // It can't play here (members only, age check…): open its page instead.
      unplayable.add(want.id);
      goToPage(current, 0);
      return;
    }
    if (!want.sent) {
      want.sent = true;
      if (player.id === want.id) {
        if (want.at > 1) send('seekTo', want.at, true);
      } else {
        send('loadVideoById', want.at > 1 ? { videoId: want.id, startSeconds: want.at } : want.id);
      }
      send('unMute');
      send('playVideo');
      const mine = want;
      setTimeout(() => {
        // The browser may refuse sound before the page has had a click: play on, muted.
        if (state === 'open' && want === mine && player.state !== 1) {
          send('mute');
          send('playVideo');
        }
      }, 1200);
      setTimeout(() => {
        // Still nothing: say it again (a call can be lost while the player starts).
        if (state !== 'open' || want !== mine || player.state === 1 || player.bad) return;
        if (player.id !== mine.id) send('loadVideoById', mine.id);
        send('mute');
        send('playVideo');
      }, 3500);
      return;
    }
    if (player.id === want.id && player.state === 1) {
      clearTimeout(stuckTimer);
      ui.poster.dataset.hidden = 'true';
      ui.frame.dataset.shown = 'true';
      ui.note.hidden = true;
      setLoading(false);
    }
  }

  function injectFrame() {
    let tries = 0;
    const timer = setInterval(() => {
      let doc = null;
      try {
        doc = ui.frame.contentDocument;
      } catch {}
      if (doc?.head && doc.location.pathname === '/watch') {
        clearInterval(timer);
        if (!doc.getElementById('jt-glance-css')) {
          const style = doc.createElement('style');
          style.id = 'jt-glance-css';
          style.textContent = FRAME_CSS;
          doc.head.append(style);
        }
        // The wheel works over the player too.
        doc.addEventListener('wheel', onWheel, { capture: true, passive: false });
        // Escape inside the player closes the window too.
        doc.addEventListener(
          'keydown',
          (e) => {
            if (e.key !== 'Escape' || state !== 'open') return;
            e.preventDefault();
            e.stopPropagation();
            closeGlance();
          },
          true,
        );
        send('mute');
      } else if (++tries > 400) {
        clearInterval(timer);
      }
    }, 25);
  }

  /** Loads the watch page into the frame, once. True when it just did. */
  function ensureFrame(id) {
    build();
    if (ui.frame.getAttribute('src')) return false;
    ui.frame.src = `/watch?v=${id}`;
    return true;
  }

  // ---- Building the window ----

  function build() {
    if (ui) return ui;
    const root = kit.el('div', 'jt-glance');
    root.dataset.state = 'idle';
    const scrim = kit.el('div', 'jt-glance-scrim');
    const panel = kit.el('div', 'jt-glance-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;
    const bar = kit.el('div', 'jt-glance-bar');
    const title = kit.el('span', 'jt-glance-title');
    const open = kit.el('button', 'jt-glance-btn');
    open.type = 'button';
    open.append(icon('open', 16), kit.el('span', '', t('Open page')));
    const close = kit.el('button', 'jt-glance-btn jt-glance-x');
    close.type = 'button';
    close.setAttribute('aria-label', t('Close'));
    close.append(icon('close', 16));
    bar.append(title, open, close);

    const stage = kit.el('div', 'jt-glance-stage');
    stage.dataset.loading = 'false';
    const poster = kit.el('img', 'jt-glance-poster');
    poster.alt = '';
    poster.decoding = 'async';
    const frame = document.createElement('iframe');
    frame.className = 'jt-glance-frame';
    frame.dataset.shown = 'false';
    frame.title = 'JustTubePlus Glance';
    frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
    frame.setAttribute('allowfullscreen', '');
    // From the click until the first picture: a ring and a word, so it never looks stuck.
    const spin = kit.el('div', 'jt-glance-spin');
    spin.setAttribute('role', 'status');
    spin.setAttribute('aria-label', t('Loading'));
    spin.append(kit.el('i'), kit.el('span', '', t('Loading…')));
    const osd = kit.el('div', 'jt-glance-osd');
    osd.setAttribute('role', 'status');
    osd.dataset.on = 'false';
    const note = kit.el('div', 'jt-glance-note', t('This video can’t play in a preview.'));
    note.hidden = true;
    stage.append(poster, frame, spin, osd, note);
    panel.append(bar, stage);
    root.append(scrim, panel);
    document.body.append(root);
    ui = { root, scrim, panel, stage, poster, frame, spin, osd, note, title, open, close, osdTimer: 0 };

    scrim.addEventListener('click', closeGlance);
    close.addEventListener('click', closeGlance);
    open.addEventListener('click', openPage);
    root.addEventListener('wheel', onWheel, { passive: false });
    frame.addEventListener('jt-glance-state', onPlayerState);
    frame.addEventListener('load', injectFrame);
    layout();
    return ui;
  }

  // ---- Pointing at a video ----

  // The preview floats over the card, so pointing at it still means the same card.
  function onPointerOver(e) {
    if (!settings.enabled || settings.glanceMode === 'off' || state === 'open') return;
    if (e.target instanceof Element && e.target.closest('ytd-video-preview')) return;
    hoverCard = e.target instanceof Element ? e.target.closest(kit.VIDEO_CARDS) : null;
  }

  // ---- Opening and closing ----

  function posterUrl(info) {
    const img = info.card.querySelector('img');
    return img?.complete && img.naturalWidth && img.currentSrc ? img.currentSrc : `https://i.ytimg.com/vi/${info.id}/hqdefault.jpg`;
  }

  function openGlance(info) {
    build();
    current = info;
    state = 'open';
    lastFocus = document.activeElement;
    layout();
    ui.title.textContent = info.card.querySelector(TITLE)?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    ui.panel.setAttribute('aria-label', ui.title.textContent);
    ui.poster.src = posterUrl(info);
    ui.poster.dataset.hidden = 'false';
    ui.frame.dataset.shown = 'false';
    ui.note.hidden = true;
    ui.spin.hidden = false;
    setLoading(true);
    ui.root.dataset.state = 'open';
    document.documentElement.setAttribute('data-jt-glance-open', '');
    // Other videos on the page stop while the window is open (not YouTube's hover preview).
    pausedPage = [...document.querySelectorAll('video')].filter((v) => !v.paused && !v.closest('ytd-video-preview'));
    for (const v of pausedPage) v.pause();

    want = { id: info.id, at: previewTime(), sent: false };
    ensureFrame(info.id);
    drive();
    clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => {
      if (state === 'open' && player.state !== 1) {
        ui.spin.hidden = true;
        ui.note.hidden = false;
      }
    }, STUCK);
    ui.frame.contentWindow?.focus();
  }

  function closeGlance() {
    if (state !== 'open') return;
    state = 'idle';
    current = null;
    want = null;
    hoverCard = null;
    clearTimeout(stuckTimer);
    clearTimeout(ui.osdTimer);
    ui.osd.dataset.on = 'false';
    ui.root.dataset.state = 'idle';
    setLoading(false);
    document.documentElement.removeAttribute('data-jt-glance-open');
    ui.frame.dataset.shown = 'false';
    ui.note.hidden = true;
    if (ui.frame.getAttribute('src')) send('pauseVideo');
    for (const v of pausedPage) v.play?.().catch(() => {});
    pausedPage = [];
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }

  /** Opens the video's own page (the link the card has), from the same second. */
  function openPage() {
    goToPage(current, Math.floor(player.time ?? 0));
  }

  /** Closes the window and opens `info`'s own page, from `at` seconds. */
  function goToPage(info, at) {
    if (!info) return;
    const { link, id } = info;
    closeGlance();
    bypass = true;
    try {
      if (link.isConnected) link.click();
      else location.assign(`/watch?v=${id}`);
    } finally {
      bypass = false;
    }
    if (at >= 3) resumeAt(id, at);
  }

  /** Seeks the page's player once it has the video. */
  function resumeAt(id, seconds) {
    let tries = 0;
    const timer = setInterval(() => {
      const video = document.querySelector('#movie_player video');
      if (kit.watchVideoId() === id && video && video.readyState > 0) {
        video.currentTime = seconds;
        clearInterval(timer);
      } else if (++tries > 40) {
        clearInterval(timer);
      }
    }, 200);
  }

  // ---- Clicks and keys ----

  let bypass = false;

  function onClick(e) {
    if (bypass || !settings.enabled || settings.glanceMode === 'off' || e.button !== 0 || !(e.target instanceof Element)) return;
    if (state === 'open' && ui.root.contains(e.target)) return;
    const link = e.target.closest('a[href]');
    if (!link || !link.getAttribute('href')?.startsWith('/watch')) return;
    const card = cardOf(link);
    if (!card) return;
    const info = inspect(card);
    if (!info) return;

    const keyed = modifierOf(e);
    if (anyModifier(e) && !keyed) return; // Ctrl, Shift… keep their normal meaning.
    if (!keyed && !shortEnough(info)) return;
    if (keyed && unplayable.has(info.id)) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    openGlance(info);
  }

  function onKeyDown(e) {
    if (state === 'open' && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeGlance();
    }
  }

  // ---- Wiring ----

  /** Loads the player's page before anyone clicks, so the first Glance is quick too. */
  function warm() {
    if (ui?.frame.getAttribute('src') || !settings.enabled || settings.glanceMode === 'off') return;
    for (const card of document.querySelectorAll(kit.VIDEO_CARDS)) {
      const info = inspect(card);
      if (info) {
        ensureFrame(info.id);
        return;
      }
    }
  }

  function scheduleWarm() {
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 5000 });
    else setTimeout(warm, 3000);
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true });
    window.addEventListener('resize', layout);
    const leave = () => closeGlance();
    document.addEventListener('yt-navigate-start', leave);
    window.addEventListener('popstate', leave);
    document.addEventListener('yt-navigate-finish', () => {
      hoverCard = null;
      scheduleWarm();
    });
  }

  kit.onSettings((next) => {
    settings = next;
    if (!next.enabled || next.glanceMode === 'off') {
      closeGlance();
      return;
    }
    attach();
    scheduleWarm();
  });
})();
