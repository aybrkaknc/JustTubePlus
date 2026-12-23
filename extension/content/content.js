/*
 * JustTube's main content script.
 *
 * Runs as soon as a YouTube page starts loading. It only changes the <html>
 * element: settings go on it as data-attributes, and the stylesheets do the
 * rest.
 */
(() => {
  'use strict';

  const { load, onChange, normalize, DEFAULTS } = globalThis.JustTube;
  const { JustTubeKit } = globalThis;
  const root = document.documentElement;
  const CACHE_KEY = 'justtube:cache';
  const systemDark = matchMedia('(prefers-color-scheme: dark)');

  /** YouTube's own dark mode choice, saved so it can be put back. */
  let youtubeDark = root.hasAttribute('dark');
  let settings = readCache() ?? { ...DEFAULTS };

  // ---- Cache: applies the right look straight away, before storage loads ----

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? normalize(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  function writeCache(s) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(s));
    } catch {
      /*
       * Storage may be unavailable (private mode, blocked cookies). That's
       * fine.
       */
    }
  }

  // ---- Theme ----

  /**
   * While JustTube is on, light/dark is the one chosen (Theme: system, light
   * or dark). When off, YouTube decides.
   */
  function themeIsForced(s) {
    return s.enabled;
  }

  function wantDark(s) {
    if (!themeIsForced(s)) return youtubeDark;
    return s.theme === 'system' ? systemDark.matches : s.theme === 'dark';
  }

  // YouTube marks its top bar dark on its own, apart from <html>: its buttons
  // would stay white on a light bar.
  let masthead = null;
  let mastheadOurs = false;

  function syncMasthead() {
    // Left alone while we're off, unless we changed it before.
    if (!masthead || (!themeIsForced(settings) && !mastheadOurs)) return;
    mastheadOurs = themeIsForced(settings);
    const on = wantDark(settings);
    masthead.toggleAttribute('dark', on);
    masthead.toggleAttribute('light', !on && mastheadOurs);
  }

  JustTubeKit.whenElement('ytd-masthead').then((found) => {
    masthead = found;
    new MutationObserver(syncMasthead).observe(masthead, { attributes: true, attributeFilter: ['dark'] });
    syncMasthead();
  });

  function setDark(on) {
    // YouTube's newer colours are its own dark or light ones until an element
    // says which: without "light", a page served dark stays dark underneath.
    root.toggleAttribute('light', !on && themeIsForced(settings));
    syncMasthead();
    if (on === root.hasAttribute('dark')) return;
    if (on) root.setAttribute('dark', '');
    else root.removeAttribute('dark');
  }

  // ---- Apply ----

  /** Settings put on <html> as data-attributes for the stylesheets. */
  const ATTRS = {
    fadeIn: 'data-jt-fade-in',
    flatPlayer: 'data-jt-flat-player',
    // Read by quality.js.
    quality: 'data-jt-quality',
    // Read by speed.js.
    speed: 'data-jt-speed',
    adSkip: 'data-jt-ad-skip', // Also read by ads.js.
    shorts: 'data-jt-shorts',
    quietSidebar: 'data-jt-quiet-sidebar',
    hideFeedChips: 'data-jt-hide-feed-chips',
    channelHideHome: 'data-jt-ch-home', // Also read by channel-page.js, like the next three.
    channelHidePosts: 'data-jt-ch-posts',
    channelHideStore: 'data-jt-ch-store',
    channelHideShorts: 'data-jt-ch-shorts',
    channelLayout: 'data-jt-channel-layout',
    hideVoiceSearch: 'data-jt-hide-voice',
    hideKeyHints: 'data-jt-hide-key-hints',
    youLinks: 'data-jt-you',
    hidePlayables: 'data-jt-hide-playables',
    hideMixes: 'data-jt-hide-mixes',
    hideAi: 'data-jt-hide-ai',
    searchGrid: 'data-jt-search-grid',
    iconOnlyMiniGuide: 'data-jt-icon-guide',
    columns: 'data-jt-columns',
    corners: 'data-jt-corners',
    textSize: 'data-jt-text-size',
    quietPlayer: 'data-jt-quiet-player',
    simpleWatch: 'data-jt-simple-watch',
    hoverSidebars: 'data-jt-hover-sidebars',
    widenSidebar: 'data-jt-widen-sidebar', // Read by enhance.js.
    panelSize: 'data-jt-panel-size',
    floatPlayer: 'data-jt-float-player',
    moveCreate: 'data-jt-move-create',
    groupMenu: 'data-jt-group-menu',
    hideAds: 'data-jt-hide-ads',
    hideMemberships: 'data-jt-hide-memberships',
    hideChannelCard: 'data-jt-hide-channel-card',
    hideSearchShelves: 'data-jt-hide-search-shelves',
    hideHomeShelves: 'data-jt-hide-home-shelves',
    sponsorTag: 'data-jt-sponsor-tag',
    searchHome: 'data-jt-search-home',
    hideSurveys: 'data-jt-hide-surveys',
    subsLatestOnly: 'data-jt-subs-latest',
    subscriptionsButton: 'data-jt-subs-button',
    // Read by quality.js, player-api.js and codecs.js.
    qualityFullscreen: 'data-jt-quality-fs',
    qualityPlaylist: 'data-jt-quality-list',
    standardCodecs: 'data-jt-standard-codecs',
    defaultVolume: 'data-jt-volume',
    wheelControl: 'data-jt-wheel',
    floatSize: 'data-jt-float-size',
    floatCorner: 'data-jt-float-corner',
    hideLiveChat: 'data-jt-hide-live-chat',
    shortsColumns: 'data-jt-shorts-columns',
    postsColumns: 'data-jt-posts-columns',
    themeShade: 'data-jt-theme-shade',
    fullTitles: 'data-jt-full-titles',
    chapterList: 'data-jt-chapter-list',
    descExtras: 'data-jt-desc-extras',
    downloadButton: 'data-jt-download-button',
  };

  /** The value each of content.js's attributes should have. */
  function attrsFor(s) {
    const attrs = { 'data-jt': s.enabled ? 'on' : 'off' };
    for (const [key, name] of Object.entries(ATTRS)) {
      const v = s[key];
      attrs[name] = typeof v === 'boolean' ? (v ? 'on' : 'off') : v;
    }
    attrs['data-jt-dim-thumbs'] = s.dimLevel < 100 ? 'on' : 'off';
    attrs['data-jt-font'] = s.font === 'inter' || s.font === 'youtube' ? s.font : 'custom';
    return attrs;
  }

  function writeAttrs(s) {
    for (const [name, value] of Object.entries(attrsFor(s))) {
      if (root.getAttribute(name) !== value) root.setAttribute(name, value);
    }
    const dim = String(s.dimLevel / 100);
    if (root.style.getPropertyValue('--jt-dim') !== dim) root.style.setProperty('--jt-dim', dim);
    const floatWidth = `${s.floatWidth}px`;
    if (root.style.getPropertyValue('--jt-float-custom') !== floatWidth) root.style.setProperty('--jt-float-custom', floatWidth);
    setDark(wantDark(s));
  }

  function apply(s) {
    settings = s;
    writeAttrs(s);
    JustTubeKit.applySettings(s); // Runs every feature's update().
  }

  // ---- Shorts → normal player ----

  /**
   * Where a Shorts link should go instead: the normal player, or Home for the
   * Shorts feed.
   */
  function shortsToWatch(url) {
    const m = url.pathname.match(/^\/shorts(?:\/([\w-]*))?\/?$/);
    if (!m) return null;
    return m[1] ? `/watch?v=${m[1]}` : '/';
  }

  function shortsRedirectOn() {
    return settings.enabled && settings.shorts !== 'youtube';
  }

  function redirectIfShorts() {
    if (!shortsRedirectOn()) return;
    const target = shortsToWatch(location);
    if (target) location.replace(target);
  }

  // Catches clicks on Shorts links before YouTube opens the Shorts player.
  document.addEventListener(
    'click',
    (e) => {
      if (!shortsRedirectOn() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href*="/shorts/"]') : null;
      if (!link) return;
      const url = new URL(link.href, location.href);
      const target = url.hostname === location.hostname ? shortsToWatch(url) : null;
      if (!target) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      location.assign(target);
    },
    true,
  );

  // Catches every other way into Shorts (back button, links inside YouTube).
  document.addEventListener('yt-navigate-start', redirectIfShorts);
  document.addEventListener('yt-navigate-finish', redirectIfShorts);
  window.addEventListener('popstate', redirectIfShorts);

  // ---- No video previews on hover ----

  // YouTube starts a card's preview when the pointer enters the card or its
  // thumbnail. Stopping that event here stops the preview, while everything
  // inside the card (title, ⋮ menu) still works.
  const PREVIEW_HOSTS = [
    '.ytLockupViewModelHost',
    '.yt-lockup-view-model',
    '.ytLockupViewModelContentImage',
    '.yt-lockup-view-model__content-image',
    'yt-thumbnail-view-model',
    'ytd-thumbnail',
    'ytd-rich-grid-media',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
  ].join(', ');

  window.addEventListener(
    'mouseenter',
    (e) => {
      if (!settings.enabled || !(e.target instanceof Element) || !e.target.matches(PREVIEW_HOSTS)) return;
      // A watched video gets no preview either: it would cover its mark.
      if (!settings.hoverPreview || e.target.querySelector('.jt-mark-watched')) e.stopImmediatePropagation();
    },
    true,
  );

  // Puts our attributes and theme back if something else changes them. Only
  // content.js's own attributes are watched, since other scripts also keep page
  // state on <html>.
  const OWNED = Object.keys(attrsFor(DEFAULTS));
  new MutationObserver((records) => {
    const want = attrsFor(settings);
    let restore = false;
    for (const r of records) {
      if (r.attributeName !== 'dark') {
        restore ||= root.getAttribute(r.attributeName) !== want[r.attributeName];
        continue;
      }
      const has = root.hasAttribute('dark');
      if (!themeIsForced(settings)) {
        youtubeDark = has; // YouTube is in charge, so its choice is just saved.
      } else if (has !== wantDark(settings)) {
        youtubeDark = has; // YouTube changed it: save it, then put ours back.
        restore = true;
      }
    }
    if (restore) writeAttrs(settings);
  }).observe(root, { attributes: true, attributeFilter: ['dark', ...OWNED] });

  systemDark.addEventListener('change', () => setDark(wantDark(settings)));

  // 1. Applies saved or default settings straight away.
  apply(settings);
  redirectIfShorts();

  // 2. Then the real synced settings.
  load().then((s) => {
    apply(s);
    writeCache(s);
    redirectIfShorts();
  });

  // 3. Updates live from the popup and options page.
  onChange((s) => {
    apply(s);
    writeCache(s);
  });
})();
