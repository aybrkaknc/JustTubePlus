/*
 * Subscribe and Unsubscribe in a video's ⋮ menu, with undo and redo.
 *
 * Signed in, a video's ⋮ menu gets a "Subscribe" or "Unsubscribe" row for its
 * channel at the top. It works straight away, with no confirmation, using the
 * same request as YouTube's Subscribe button. A notice says what happened, with
 * Undo. Ctrl/⌘+Z undoes and Ctrl/⌘+Shift+Z (or Ctrl+Y) redoes, unless you're
 * typing.
 *
 * Whether you're subscribed comes from the channel's page (enhance.js
 * loadChannel), and changes made here are remembered.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const MENU_HOST = ':is(.ytLockupMetadataViewModelMenuButton, ytd-menu-renderer, #menu, #menu-button)';
  const MENU_BUTTON = `${MENU_HOST} :is(button, yt-icon-button)`;
  const ICONS = {
    subscribe: ['M12 4.5a5 5 0 0 0-5 5v3.2L5.5 15.5h13L17 12.7V9.5a5 5 0 0 0-5-5z', 'M10 18.5a2 2 0 0 0 4 0'],
    unsubscribe: ['M12 4.5a5 5 0 0 0-5 5v3.2L5.5 15.5h13L17 12.7V9.5a5 5 0 0 0-5-5z', 'M10 18.5a2 2 0 0 0 4 0', 'M4 4l16 16'],
  };

  let settings = { enabled: false };
  // The card whose ⋮ was last clicked, and when.
  let lastCard = null;
  let lastClickAt = 0;
  let ignoreNextClick = false; // Our own click on ⋮ (to close its menu).
  let lastButton = null; // That ⋮ button.
  // channelId → subscribed, for changes made here.
  const known = new Map();
  const undoStack = [];
  const redoStack = [];

  // ---- YouTube requests ----

  /** YouTube's client settings, from the page's ytcfg script. */
  let config = null;
  function innertube() {
    if (config) return config;
    const text = [...document.scripts].map((s) => s.textContent).find((t) => t.includes('INNERTUBE_CLIENT_VERSION')) ?? '';
    const get = (key) => text.match(new RegExp(`"${key}":"?([^",}]*)"?`))?.[1] ?? null;
    config = {
      clientVersion: get('INNERTUBE_CLIENT_VERSION') ?? '2.20250101.00.00',
      hl: get('INNERTUBE_CONTEXT_HL') ?? 'en',
      gl: get('INNERTUBE_CONTEXT_GL') ?? 'US',
      sessionIndex: get('SESSION_INDEX') ?? '0',
      pageId: get('DELEGATED_SESSION_ID'),
    };
    return config;
  }

  function cookie(name) {
    return document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.slice(name.length + 1) ?? null;
  }

  async function sha1(text) {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** The sign-in header YouTube's own requests use. */
  async function authorization() {
    const ts = Math.floor(Date.now() / 1000);
    const parts = [];
    for (const [name, label] of [['SAPISID', 'SAPISIDHASH'], ['__Secure-1PAPISID', 'SAPISID1PHASH'], ['__Secure-3PAPISID', 'SAPISID3PHASH']]) {
      const value = cookie(name);
      if (value) parts.push(`${label} ${ts}_${await sha1(`${ts} ${value} ${location.origin}`)}`);
    }
    return parts.join(' ');
  }

  const signedIn = () => !!(cookie('SAPISID') || cookie('__Secure-3PAPISID'));

  /** One of YouTube's own requests (youtubei/v1/…), signed in as the page is. */
  async function post(path, body) {
    const cfg = innertube();
    const auth = await authorization();
    if (!auth) throw new Error('not signed in');
    const headers = {
      'Content-Type': 'application/json',
      Authorization: auth,
      'X-Origin': location.origin,
      'X-Goog-AuthUser': cfg.sessionIndex,
      'X-Youtube-Client-Name': '1',
      'X-Youtube-Client-Version': cfg.clientVersion,
    };
    if (cfg.pageId) headers['X-Goog-PageId'] = cfg.pageId;
    const response = await fetch(`${location.origin}/youtubei/v1/${path}?prettyPrint=false`, {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: cfg.clientVersion, hl: cfg.hl, gl: cfg.gl } }, ...body }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  globalThis.JustTubeApi = Object.freeze({ signedIn, post });

  async function setSubscribed(channelId, subscribe) {
    await post(`subscription/${subscribe ? 'subscribe' : 'unsubscribe'}`, { channelIds: [channelId] });
    known.set(channelId, subscribe);
  }

  // ---- The card's channel ----

  function channelOf(card) {
    for (const a of card.querySelectorAll('a[href]')) {
      const path = kit.channelPath(a.getAttribute('href'));
      if (path && !a.closest('a#thumbnail, .ytLockupViewModelContentImage')) {
        const name = (a.textContent || a.getAttribute('title') || '').trim().replace(/\s+/g, ' ');
        return { path, name: name || path.slice(1).replace(/^@/, '') };
      }
    }
    return null;
  }

  // ---- Menu row ----

  const icon = (kind) => kit.svg(ICONS[kind], { className: 'jt-menu-icon' });

  function setItemState(item, state) {
    // state: 'loading' | 'subscribed' | 'unsubscribed' | 'unknown'
    item.dataset.state = state;
    item.disabled = state === 'loading';
    const label = item.querySelector('.jt-sub-label');
    label.textContent = state === 'subscribed' ? t('Unsubscribe') : state === 'loading' ? t('Subscribe…') : t('Subscribe');
    item.querySelector('svg')?.replaceWith(icon(state === 'subscribed' ? 'unsubscribe' : 'subscribe'));
  }

  /** Closes the menu by clicking the card's ⋮ again. */
  function closeMenu(from) {
    const button = lastCard?.querySelector(`${MENU_HOST} button`);
    if (button) ignoreNextClick = true;
    kit.closeMenu(from, button);
  }

  function makeItem(channel) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'jt-sub-item';
    item.setAttribute('role', 'menuitem');
    const label = document.createElement('span');
    label.className = 'jt-sub-label';
    item.append(icon('subscribe'), label);
    item.dataset.channel = channel.path;
    setItemState(item, 'loading');
    item.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const info = item.jtInfo;
      if (!info?.channelId || item.dataset.state === 'loading') return;
      const subscribe = item.dataset.state !== 'subscribed';
      closeMenu(item);
      await perform({ channelId: info.channelId, name: channel.name, subscribe }, undoStack, true);
    });
    return item;
  }

  function syncMenu() {
    if (!settings.enabled || !settings.menuSubscribe) return;
    if (!lastCard || performance.now() - lastClickAt > 4000) return;
    if (!document.querySelector('ytd-masthead #avatar-btn')) return; // Signed in only.
    const list = kit.openMenuList();
    if (!list || !nextTo(list, lastButton)) return;
    const channel = channelOf(lastCard);
    let item = list.querySelector(':scope > .jt-sub-item');
    if (!channel) {
      item?.remove();
      return;
    }
    if (item && item.dataset.channel === channel.path && item.dataset.clickAt === String(lastClickAt)) {
      if (list.firstElementChild !== item) list.prepend(item);
      return;
    }
    item?.remove();
    item = makeItem(channel);
    item.dataset.clickAt = String(lastClickAt);
    list.prepend(item);
    kit.refitMenu(list); // Resizes the menu to fit the new row.
    const thisItem = item;
    globalThis.JustTubeDom?.loadChannel(channel.path, true).then((info) => {
      if (!thisItem.isConnected) return;
      thisItem.jtInfo = info;
      if (!info?.channelId) return thisItem.remove();
      const subscribed = known.has(info.channelId) ? known.get(info.channelId) : info.subscribed;
      setItemState(thisItem, subscribed === true ? 'subscribed' : subscribed === false ? 'unsubscribed' : 'unknown');
    });
  }

  /**
   * The menu that opened from this button (YouTube puts it right beside it).
   */
  function nextTo(list, button) {
    const box = list.closest('tp-yt-iron-dropdown') ?? list;
    const a = box.getBoundingClientRect();
    const b = button?.getBoundingClientRect();
    if (!b?.width) return false;
    const gapX = Math.max(0, a.left - b.right, b.left - a.right);
    const gapY = Math.max(0, a.top - b.bottom, b.top - a.bottom);
    return gapX < 48 && gapY < 48;
  }

  // ---- Subscribing, undo and redo ----

  async function perform(action, stack, fresh) {
    try {
      await setSubscribed(action.channelId, action.subscribe);
    } catch {
      toast(action.subscribe ? t("Couldn't subscribe to $1", action.name) : t("Couldn't unsubscribe from $1", action.name), null);
      return;
    }
    stack.push(action);
    if (fresh) redoStack.length = 0;
    toast(action.subscribe ? t('Subscribed to $1', action.name) : t('Unsubscribed from $1', action.name), undoStack.length ? undo : null);
  }

  function undo() {
    const last = undoStack.pop();
    if (!last) return false;
    const reverse = { ...last, subscribe: !last.subscribe };
    setSubscribed(reverse.channelId, reverse.subscribe)
      .then(() => {
        redoStack.push(last);
        toast(reverse.subscribe ? t('Subscribed to $1', last.name) : t('Unsubscribed from $1', last.name), redoStack.length ? redo : null, 'Redo');
      })
      .catch(() => {
        undoStack.push(last);
        toast(t("Couldn't undo"), null);
      });
    return true;
  }

  function redo() {
    const next = redoStack.pop();
    if (!next) return false;
    perform(next, undoStack, false);
    return true;
  }

  // ---- Notice ----

  let toastEl = null;
  let toastTimer = 0;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  function toast(text, action, actionLabel = 'Undo') {
    toastEl?.remove();
    clearTimeout(toastTimer);
    toastEl = document.createElement('div');
    toastEl.className = 'jt-toast';
    toastEl.setAttribute('role', 'status');
    const message = document.createElement('span');
    message.textContent = text;
    toastEl.append(message);
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'jt-toast-action';
      button.textContent = t(actionLabel);
      button.addEventListener('click', () => action());
      const keys = document.createElement('kbd');
      keys.className = 'jt-toast-keys';
      keys.textContent = actionLabel === 'Undo' ? (isMac ? '⌘Z' : 'Ctrl+Z') : isMac ? '⇧⌘Z' : 'Ctrl+Shift+Z';
      toastEl.append(button, keys);
    }
    document.body.append(toastEl);
    requestAnimationFrame(() => toastEl?.classList.add('jt-toast-in'));
    const el = toastEl;
    toastTimer = setTimeout(() => {
      el.classList.remove('jt-toast-in');
      setTimeout(() => el.remove(), 250);
    }, 6000);
  }

  function onKeyDown(e) {
    if (!settings.enabled || !settings.menuSubscribe) return;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const wantsRedo = (key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey && !isMac);
    const wantsUndo = key === 'z' && !e.shiftKey;
    if (!wantsUndo && !wantsRedo) return;
    if (kit.typingIn(e)) return;
    if (wantsUndo ? !undoStack.length : !redoStack.length) return; // Nothing to undo, so the key is left alone.
    e.preventDefault();
    e.stopPropagation();
    if (wantsUndo) undo();
    else redo();
  }

  // ---- Events ----


  function onClickCapture(e) {
    if (ignoreNextClick) {
      ignoreNextClick = false;
      return;
    }
    const target = e.target instanceof Element ? e.target : null;
    const button = target?.closest(MENU_BUTTON);
    const card = button?.closest(kit.VIDEO_CARDS);
    if (!card) {
      // Another menu opened (a sort menu, the profile menu…), so Subscribe
      // doesn't go in it.
      if (!target?.closest('ytd-popup-container')) lastCard = null;
      return;
    }
    lastCard = card;
    lastButton = button;
    lastClickAt = performance.now();
    // The menu shows up a moment after the click.
    for (const delay of [0, 60, 200, 500]) setTimeout(syncMenu, delay);
  }

  let attached = false;

  function attach() {
    if (attached) return;
    attached = true;
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('keydown', onKeyDown, true);
    kit.whenElement('ytd-popup-container').then((popups) => {
      new MutationObserver(() => syncMenu()).observe(popups, { childList: true, subtree: true });
    });
  }

  function update(next) {
    settings = next;
    if (next.enabled && next.menuSubscribe) attach();
    if (!next.enabled || !next.menuSubscribe) for (const el of document.querySelectorAll('.jt-sub-item')) el.remove();
  }

  kit.onSettings(update);
})();
