/*
 * Shared helpers for JustTube's content scripts on YouTube. (Scripts that run
 * in the page can't use these.)
 *
 * Each feature script registers with `onSettings(update)`. content.js calls
 * `applySettings(settings)` when settings change, which runs every update in
 * order. One failing doesn't stop the rest.
 *
 * Also: SVG icons, card selectors, channel links, the open ⋮ menu, the
 * sidebar's animation timing, page positions and waiting for an element.
 *
 * Exposes globalThis.JustTubeKit.
 */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // ---- Settings ----

  const updates = [];

  /** Calls `update(settings)` whenever settings are applied. */
  function onSettings(update) {
    updates.push(update);
  }

  function applySettings(settings) {
    for (const update of updates) {
      try {
        update(settings);
      } catch (err) {
        console.error('[JustTube]', err);
      }
    }
  }

  // ---- Making elements ----

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  /**
   * A 24×24 icon from path data. `size` sets its width/height, `className` its
   * class, `pathAttrs` attributes for every path.
   */
  function svg(paths, { size = 24, className = '', pathAttrs = null } = {}) {
    const icon = document.createElementNS(SVG_NS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
    icon.setAttribute('aria-hidden', 'true');
    if (className) icon.setAttribute('class', className);
    for (const d of paths) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      if (pathAttrs) for (const [k, v] of Object.entries(pathAttrs)) path.setAttribute(k, v);
      icon.append(path);
    }
    return icon;
  }

  /** Sets or removes a true/false attribute, only when it changes. */
  function setFlag(node, name, on) {
    if (node.hasAttribute(name) !== on) node.toggleAttribute(name, on);
  }

  // ---- What's on the page ----

  /** Every kind of video card (feeds, search, Up next, playlists). */
  const VIDEO_CARDS = 'ytd-rich-item-renderer, yt-lockup-view-model, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer';
  /** Video cards plus playlist and Shorts cards. */
  const ANY_CARDS = `${VIDEO_CARDS}, ytd-playlist-renderer, ytd-reel-item-renderer`;

  /** A link to a channel: /@handle, /channel/UC…, /c/name, /user/name. */
  const CHANNEL_HREF = /^\/(@[^/?#]+|channel\/[\w-]+|c\/[^/?#]+|user\/[^/?#]+)\/?(?:[?#]|$)/;
  /** A channel's pages (its main page and tabs). */
  const CHANNEL_PAGE = /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/;

  /** "/@name" for a link to a channel's main page, or null. */
  function channelPath(href) {
    const m = typeof href === 'string' ? href.match(CHANNEL_HREF) : null;
    return m ? `/${m[1]}` : null;
  }

  const VIDEO_ID = /^[\w-]{6,20}$/;

  /** The video a link opens (/watch?v= or /shorts/), or null. */
  function videoIdOf(href) {
    try {
      const url = new URL(href, location.href);
      const id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/shorts\/([\w-]+)/)?.[1];
      return id && VIDEO_ID.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  /** The video on the open watch page, or null. */
  function watchVideoId() {
    return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
  }

  /** Typing in a text field (also inside shadow roots). */
  function isTyping(node) {
    for (let e = node; e; e = e.parentElement ?? e.getRootNode?.()?.host) {
      if (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) return true;
    }
    return false;
  }

  /** The key was pressed while typing. */
  function typingIn(e) {
    return isTyping(e.composedPath?.()[0] ?? e.target) || isTyping(document.activeElement);
  }

  /**
   * Where an element is on the page, ignoring transforms like motion.js's
   * slide.
   */
  function pageBox(node) {
    let x = 0;
    let y = 0;
    for (let n = node; n; n = n.offsetParent) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    return { x, y, w: node.offsetWidth, h: node.offsetHeight };
  }

  // ---- Animation ----

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  /** The sidebar's timing (--jt-motion / --jt-ease in tokens.css). */
  function motionTiming() {
    const style = getComputedStyle(document.documentElement);
    const raw = style.getPropertyValue('--jt-motion').trim();
    const ms = raw.endsWith('ms') ? parseFloat(raw) : parseFloat(raw) * 1000;
    return {
      duration: Number.isFinite(ms) ? ms : 320,
      easing: style.getPropertyValue('--jt-ease').trim() || 'cubic-bezier(0.2, 0, 0, 1)',
    };
  }

  // ---- Waiting for YouTube to build something ----

  const waiting = new Map(); // selector → { promise, resolve }
  let waitObserver = null;

  function checkWaiting() {
    for (const [selector, w] of waiting) {
      const found = document.querySelector(selector);
      if (!found) continue;
      waiting.delete(selector);
      w.resolve(found);
    }
    if (!waiting.size) {
      waitObserver?.disconnect();
      waitObserver = null;
    }
  }

  /** Gives the first element matching `selector` once it exists. */
  function whenElement(selector) {
    const found = document.querySelector(selector);
    if (found) return Promise.resolve(found);
    let w = waiting.get(selector);
    if (!w) {
      let resolve;
      const promise = new Promise((r) => (resolve = r));
      w = { promise, resolve };
      waiting.set(selector, w);
    }
    if (!waitObserver) {
      waitObserver = new MutationObserver(checkWaiting);
      waitObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
    return w.promise;
  }

  // ---- The open ⋮ menu (a card's, or the one under a video) ----

  /** The list of the open ⋮ menu, if any (not the profile menu). */
  function openMenuList() {
    for (const list of document.querySelectorAll('ytd-popup-container :is(yt-list-view-model[role="menu"], ytd-menu-popup-renderer tp-yt-paper-listbox)')) {
      if (list.getBoundingClientRect().height > 0 && !list.closest('ytd-multi-page-menu-renderer')) return list;
    }
    return null;
  }

  /** Makes the menu resize to fit after adding rows. */
  function refitMenu(list) {
    const dropdown = list.closest('tp-yt-iron-dropdown');
    if (!dropdown) return;
    const resize = () => dropdown.dispatchEvent(new CustomEvent('iron-resize', { bubbles: false }));
    resize();
    requestAnimationFrame(resize);
  }

  /**
   * Closes the menu `list` is in. The menu ignores a fake Escape or outside
   * click, so it clicks `button` (the ⋮ that opened it) again. If it's still
   * open after that, it's hidden until the next click.
   */
  function closeMenu(list, button) {
    const dropdown = list.closest('tp-yt-iron-dropdown');
    button?.click();
    setTimeout(() => {
      if (!dropdown?.isConnected || dropdown.getBoundingClientRect().height <= 0) return;
      dropdown.style.visibility = 'hidden';
      window.addEventListener('click', () => dropdown.style.removeProperty('visibility'), { capture: true, once: true });
    }, 100);
  }

  // ---- Buttons and panels in the player ----

  /** Puts `own` in the player's bottom bar, before `before` (when it is there) or the subtitles button. */
  function placeInBar(own, before) {
    const bar = document.querySelector('#movie_player .ytp-right-controls-left') ?? document.querySelector('#movie_player .ytp-right-controls');
    if (!bar) return false;
    const anchor = before?.parentElement === bar ? before : bar.querySelector(':scope > .ytp-subtitles-button');
    if (own.parentElement !== bar || own.nextElementSibling !== anchor) bar.insertBefore(own, anchor);
    return true;
  }

  /** Opens `root` over the video; the player doesn't also react to it (pause, seek, shortcuts). */
  function placeOverVideo(root) {
    const player = document.getElementById('movie_player');
    if (!player) return false;
    root.classList.add('jt-over-video');
    for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress', 'contextmenu', 'wheel']) {
      root.addEventListener(type, (e) => e.stopPropagation());
    }
    player.append(root);
    return true;
  }

  const CHANNEL_TAB = /^\/(@[^/]+|channel\/[\w-]+|c\/[^/]+|user\/[^/]+)/;

  // Some channels keep an old address, youtube.com/name, which looks like any
  // other page: there the page itself says it is a channel.
  const channelBrowse = () => document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden])');
  const isChannelPage = () => CHANNEL_PAGE.test(location.pathname) || !!channelBrowse();

  /** The channel whose page (any tab of it) this is: { path, name }, or null. */
  function pageChannel() {
    const header = channelBrowse()?.querySelector('yt-page-header-view-model');
    let found = location.pathname.match(CHANNEL_TAB)?.[1];
    // At an old address: the @handle in the header is how cards elsewhere link to it.
    found ??= [...(header?.querySelectorAll('yt-content-metadata-view-model span') ?? [])].map((s) => s.textContent.trim()).find((text) => text.startsWith('@'));
    if (!found) return null;
    const title = header?.querySelector('h1');
    return { path: `/${found}`, name: title?.textContent.trim() || found };
  }

  /**
   * The channel a video card shows: { path, name }, path '' when there is only a
   * name. On a channel's own page a card without a link is that channel's, and
   * says so with `page: true`.
   */
  function channelOf(card) {
    for (const a of card.querySelectorAll('a[href]')) {
      const path = channelPath(a.getAttribute('href'));
      if (!path) continue;
      const name = [...card.querySelectorAll('a[href]')]
        .filter((x) => x.getAttribute('href') === a.getAttribute('href'))
        .map((x) => x.textContent.trim())
        .find(Boolean);
      return { path, name: (name ?? path.slice(1).replace(/^@/, '')).replace(/\s+/g, ' ') };
    }
    // There the line under the title is the view count, not a name.
    if (card.closest('ytd-browse[page-subtype="channels"]')) {
      const own = pageChannel();
      if (own) return { ...own, page: true };
    }
    // Beside a video and in History there's often no link, only the name: the
    // first part of the first line.
    const row = card.querySelector('.ytContentMetadataViewModelMetadataRow, .yt-content-metadata-view-model__metadata-row');
    const text = (row ? (row.querySelector('span') ?? row) : card.querySelector('ytd-channel-name #text'))?.textContent.trim();
    return text ? { path: '', name: text.replace(/\s+/g, ' ') } : null;
  }

  globalThis.JustTubeKit = Object.freeze({
    channelOf,
    pageChannel,
    isChannelPage,
    SVG_NS,
    onSettings,
    applySettings,
    el,
    svg,
    setFlag,
    VIDEO_CARDS,
    ANY_CARDS,
    CHANNEL_HREF,
    CHANNEL_PAGE,
    channelPath,
    videoIdOf,
    watchVideoId,
    isTyping,
    typingIn,
    pageBox,
    reducedMotion,
    motionTiming,
    whenElement,
    openMenuList,
    refitMenu,
    closeMenu,
    placeInBar,
    placeOverVideo,
  });
})();
