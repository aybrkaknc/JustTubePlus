/*
 * Hides blocked channels, hidden videos and videos with a muted word on Home,
 * in search, beside a video and on its end screen. A card's ⋮ menu gets "Hide
 * video" and "Block channel" in place of YouTube's "Not interested" and "Don't
 * recommend channel" (whose feedback is still sent).
 *
 * Deep filter: with muted words searched in tags or descriptions, or with
 * blocked categories, each video near the screen is asked about once
 * (youtubei/v1/player, without cookies) and the answer is kept.
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const blocklist = globalThis.JustTubeBlocklist;
  const { t } = globalThis.JustTubeI18n;

  const SCOPES = 'ytd-browse[page-subtype="home"], ytd-search, ytd-watch-next-secondary-results-renderer';
  const CARDS = 'ytd-rich-item-renderer, ytd-video-renderer, yt-lockup-view-model, ytd-compact-video-renderer, ytd-channel-renderer';
  const TITLE = '#video-title, .ytLockupMetadataViewModelTitle, .yt-lockup-metadata-view-model__title, h3';
  const END_CARDS = '.ytp-videowall-still, .ytp-modern-videowall-still, .ytp-fullscreen-grid-stills-container a';
  const MENU_BUTTON = ':is(.ytLockupMetadataViewModelMenuButton, ytd-menu-renderer, #menu, #menu-button) :is(button, yt-icon-button)';
  const NOT_INTERESTED = /^(not interested|ilgilenmiyorum|ilgimi çekmiyor)$/i;
  const DONT_RECOMMEND = /^(don'?t recommend channel|kanalı önerme|bu kanalı önerme)$/i;
  const ICONS = {
    hide: ['M3 3l18 18', 'M10.6 5.1A10 10 0 0 1 12 5c6 0 9 7 9 7a16 16 0 0 1-2.2 3.2M6.6 6.6C4.3 8.2 3 12 3 12s3 7 9 7a9 9 0 0 0 4.3-1.1', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
    block: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M6 6l12 12'],
  };
  const META_KEY = 'videoMeta';
  const META_MAX = 2000;
  const PARALLEL = 3;

  let settings = { enabled: false };
  let data = blocklist.normalize(null);
  let channelKeys = new Set();
  let channelNames = new Set();
  let videoIds = new Set();
  let words = null; // (text) => boolean, or null.
  let observer = null;
  let queued = false;

  function compile(next) {
    data = next;
    channelKeys = new Set(data.channels.filter((c) => c.path).map((c) => blocklist.channelKey(c.path)));
    channelNames = new Set(data.channels.map((c) => blocklist.fold(c.name ?? '')).filter(Boolean));
    videoIds = new Set(data.videos.map((v) => v.id));
    words = blocklist.matcher(data.words);
    schedule();
  }

  const empty = () => !data.words.length && !data.channels.length && !data.videos.length && !data.categories.length;

  // ---- What a card shows ----

  function channelOf(card) {
    for (const a of card.querySelectorAll('a[href]')) {
      const path = kit.channelPath(a.getAttribute('href'));
      if (!path) continue;
      const name = [...card.querySelectorAll('a[href]')]
        .filter((x) => x.getAttribute('href') === a.getAttribute('href'))
        .map((x) => x.textContent.trim())
        .find(Boolean);
      return { path, name: (name ?? path.slice(1).replace(/^@/, '')).replace(/\s+/g, ' ') };
    }
    // Beside a video there's often no link, only the name.
    const text = card.querySelector('.ytContentMetadataViewModelMetadataRow, .yt-content-metadata-view-model__metadata-row, ytd-channel-name #text')?.textContent.trim();
    return text ? { path: '', name: text.replace(/\s+/g, ' ') } : null;
  }

  function videoOf(card) {
    const link = card.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
    return link ? kit.videoIdOf(link.getAttribute('href')) : null;
  }

  const titleOf = (card) => card.querySelector(TITLE)?.textContent.trim() ?? '';

  function channelBlocked(channel) {
    if (!channel) return false;
    return (channel.path && channelKeys.has(blocklist.channelKey(channel.path))) || channelNames.has(blocklist.fold(channel.name));
  }

  // ---- Tags, description and category ----

  const deepWords = () => !!words && (settings.searchTags || settings.searchDescription);
  const deep = () => deepWords() || data.categories.length > 0;

  let meta = {}; // id → [category, tags, description, saved at]
  let metaTimer = 0;
  const wanted = []; // IDs waiting to be asked about.
  const asked = new Set();
  let running = 0;
  let pauseUntil = 0;
  let clientVersion = null;

  api.storage.local.get(META_KEY).then(
    (stored) => {
      meta = { ...stored[META_KEY], ...meta };
      schedule();
    },
    () => {},
  );

  function saveMeta() {
    clearTimeout(metaTimer);
    metaTimer = setTimeout(() => {
      const ids = Object.keys(meta);
      if (ids.length > META_MAX) {
        ids.sort((a, b) => meta[a][3] - meta[b][3]);
        for (const id of ids.slice(0, ids.length - META_MAX)) delete meta[id];
      }
      api.storage.local.set({ [META_KEY]: meta }).catch(() => {});
    }, 2000);
  }

  function metaBlocked(id) {
    const entry = meta[id];
    if (!entry) return false;
    const [category, tags, description] = entry;
    if (data.categories.includes(category)) return true;
    if (!words) return false;
    return (settings.searchTags && words(tags)) || (settings.searchDescription && words(description));
  }

  async function ask(id) {
    clientVersion ??= [...document.scripts].map((s) => s.textContent.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1]).find(Boolean) ?? '2.20260101.00.00';
    const response = await fetch(`${location.origin}/youtubei/v1/player?prettyPrint=false`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion, hl: 'en' } }, videoId: id }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    const details = json.videoDetails;
    if (!details) throw new Error('no details');
    meta[id] = [
      json.microformat?.playerMicroformatRenderer?.category ?? '',
      (details.keywords ?? []).join(' | ').slice(0, 600),
      String(details.shortDescription ?? '').slice(0, 1000),
      Date.now(),
    ];
    saveMeta();
  }

  function pump() {
    while (running < PARALLEL && wanted.length && performance.now() >= pauseUntil) {
      const id = wanted.shift();
      running += 1;
      ask(id)
        .catch((err) => {
          // Probably limited: the card stays and nothing is asked for a while.
          console.warn('[JustTube] could not read video details', err);
          pauseUntil = performance.now() + 60000;
        })
        .finally(() => {
          running -= 1;
          schedule();
          pump();
        });
    }
  }

  const near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        const id = videoOf(target);
        if (!id || meta[id] || asked.has(id)) continue;
        asked.add(id);
        wanted.push(id);
      }
      pump();
    },
    { rootMargin: '600px' },
  );

  // ---- Hiding ----

  function hidden(card) {
    const id = videoOf(card);
    if (id && videoIds.has(id)) return true;
    if (channelBlocked(channelOf(card))) return true;
    if (words?.(titleOf(card))) return true;
    if (!id || !deep()) return false;
    if (metaBlocked(id)) return true;
    if (!meta[id] && !asked.has(id)) near.observe(card);
    return false;
  }

  function sync() {
    queued = false;
    const active = settings.enabled && !empty();
    const seen = new Set();
    if (active) {
      for (const scope of document.querySelectorAll(SCOPES)) {
        for (const card of scope.querySelectorAll(CARDS)) {
          const item = card.closest('ytd-rich-item-renderer') ?? card;
          if (seen.has(item)) continue;
          seen.add(item);
          kit.setFlag(item, 'data-jt-blocked', hidden(item));
        }
      }
      // The end screen shows a title and channel, no links to a channel.
      for (const still of document.querySelectorAll(END_CARDS)) {
        seen.add(still);
        const text = still.textContent;
        const id = kit.videoIdOf(still.getAttribute('href') ?? '');
        const byName = [...channelNames].some((name) => name.length > 2 && blocklist.fold(text).includes(name));
        kit.setFlag(still, 'data-jt-blocked', videoIds.has(id) || byName || !!words?.(text));
      }
    }
    for (const el of document.querySelectorAll('[data-jt-blocked]')) {
      if (!seen.has(el)) el.removeAttribute('data-jt-blocked');
    }
  }

  function schedule() {
    if (queued || !observer) return;
    queued = true;
    setTimeout(sync, 250);
  }

  // ---- Notice and question ----

  let toastEl = null;

  function toast(text, undo) {
    toastEl?.remove();
    const el = kit.el('div', 'jt-toast');
    el.setAttribute('role', 'status');
    el.append(kit.el('span', '', text));
    if (undo) {
      const b = kit.el('button', 'jt-toast-action', t('Undo'));
      b.type = 'button';
      b.addEventListener('click', () => {
        el.remove();
        undo();
      });
      el.append(b);
    }
    document.body.append(el);
    toastEl = el;
    requestAnimationFrame(() => el.classList.add('jt-toast-in'));
    setTimeout(() => el.remove(), 8000);
  }

  /** Resolves true when the second button is chosen. */
  function confirmDialog(text, yes) {
    return new Promise((resolve) => {
      const dialog = kit.el('dialog', 'jt-dialog');
      const no = kit.el('button', '', t('Cancel'));
      const ok = kit.el('button', 'jt-dialog-danger', yes);
      no.type = ok.type = 'button';
      const row = kit.el('div', 'jt-dialog-buttons');
      row.append(no, ok);
      dialog.append(kit.el('p', '', text), row);
      const done = (answer) => {
        dialog.remove();
        resolve(answer);
      };
      no.addEventListener('click', () => done(false));
      ok.addEventListener('click', () => done(true));
      dialog.addEventListener('cancel', () => done(false));
      document.body.append(dialog);
      dialog.showModal();
      no.focus();
    });
  }

  // ---- Hiding a video, blocking a channel ----

  function hideVideo(id, title) {
    blocklist.edit((d) => {
      d.videos = [{ id, title }, ...d.videos.filter((v) => v.id !== id)];
    });
    toast(t('Video hidden'), () => blocklist.edit((d) => (d.videos = d.videos.filter((v) => v.id !== id))));
  }

  async function blockChannel(channel) {
    let subscription = null; // The channel's ID, when you're subscribed.
    if (channel.path && globalThis.JustTubeApi.signedIn()) {
      const info = await globalThis.JustTubeDom?.loadChannel(channel.path, true).catch(() => null);
      if (info?.channelId && info.subscribed === true) {
        const yes = await confirmDialog(t("You're subscribed to $1. Blocking will unsubscribe you.", channel.name), t('Block and unsubscribe'));
        if (!yes) return false;
        subscription = info.channelId;
      }
    }
    const setSubscribed = (on) => globalThis.JustTubeApi.post(`subscription/${on ? 'subscribe' : 'unsubscribe'}`, { channelIds: [subscription] });
    const same = (c) => (channel.path ? blocklist.channelKey(c.path ?? '') === blocklist.channelKey(channel.path) : blocklist.fold(c.name) === blocklist.fold(channel.name));
    await blocklist.edit((d) => (d.channels = [{ path: channel.path, name: channel.name }, ...d.channels.filter((c) => !same(c))]));
    let message = t('$1 blocked', channel.name);
    if (subscription) {
      try {
        await setSubscribed(false);
      } catch {
        subscription = null;
        message = t("$1 blocked, but you couldn't be unsubscribed", channel.name);
      }
    }
    toast(message, () => {
      blocklist.edit((d) => (d.channels = d.channels.filter((c) => !same(c))));
      if (subscription) setSubscribed(true).catch(() => toast(t("Couldn't subscribe to $1", channel.name)));
    });
    return true;
  }

  // ---- The ⋮ menu ----

  let lastCard = null;
  let lastButton = null;
  let lastClickAt = 0;

  const rowText = (row) => (row.textContent || '').replace(/\s+/g, ' ').trim().replace(/’/g, "'");

  function nativeRow(list, pattern) {
    return [...list.children].find((row) => !row.classList.contains('jt-block-item') && pattern.test(rowText(row)));
  }

  function menuRow(kind, label, onClick) {
    const item = kit.el('button', 'jt-block-item');
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.dataset.kind = kind;
    item.append(kit.svg(ICONS[kind], { className: 'jt-menu-icon' }), kit.el('span', '', label));
    item.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(item.parentElement);
    });
    return item;
  }

  /** Sends YouTube its own feedback, or just closes the menu. */
  function feedback(list, pattern) {
    const row = settings.replaceFeedback ? nativeRow(list, pattern) : null;
    if (row) (row.querySelector('button, a, [role="menuitem"]') ?? row).click();
    else kit.closeMenu(list, lastButton);
  }

  function syncMenu() {
    if (!settings.enabled || !lastCard || performance.now() - lastClickAt > 4000) return;
    const list = kit.openMenuList();
    if (!list) return;
    const box = (list.closest('tp-yt-iron-dropdown') ?? list).getBoundingClientRect();
    const from = lastButton.getBoundingClientRect();
    if (Math.max(0, box.left - from.right, from.left - box.right) > 48 || Math.max(0, box.top - from.bottom, from.top - box.bottom) > 48) return;

    if (settings.replaceFeedback) {
      for (const pattern of [NOT_INTERESTED, DONT_RECOMMEND]) nativeRow(list, pattern)?.setAttribute('data-jt-blocked', '');
    }
    if (list.querySelector(`:scope > .jt-block-item[data-at="${lastClickAt}"]`)) return;
    for (const old of list.querySelectorAll(':scope > .jt-block-item')) old.remove();

    const card = lastCard.closest('ytd-rich-item-renderer') ?? lastCard;
    const id = videoOf(card);
    const channel = channelOf(card);
    const title = titleOf(card);
    const rows = [];
    if (id) {
      rows.push(menuRow('hide', t('Hide video'), (menu) => {
        feedback(menu, NOT_INTERESTED);
        hideVideo(id, title);
      }));
    }
    if (channel) {
      rows.push(menuRow('block', t('Block channel'), async (menu) => {
        // Asked first: cancelling sends nothing.
        const row = settings.replaceFeedback ? nativeRow(menu, DONT_RECOMMEND) : null;
        kit.closeMenu(menu, lastButton);
        if (await blockChannel(channel)) (row?.querySelector('button, a, [role="menuitem"]') ?? row)?.click();
      }));
    }
    for (const row of rows) row.dataset.at = String(lastClickAt);
    list.append(...rows);
    kit.refitMenu(list);
  }

  function onClickCapture(e) {
    if (!(e.target instanceof Element)) return;
    const button = e.target.closest(MENU_BUTTON);
    const card = button?.closest(kit.VIDEO_CARDS);
    if (!card) {
      if (!e.target.closest('ytd-popup-container')) lastCard = null;
      return;
    }
    lastCard = card;
    lastButton = button;
    lastClickAt = Math.round(performance.now());
    for (const delay of [0, 60, 200, 500]) setTimeout(syncMenu, delay);
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    window.addEventListener('click', onClickCapture, true);
    document.addEventListener('yt-navigate-finish', schedule);
    kit.whenElement('ytd-popup-container').then((popups) => new MutationObserver(syncMenu).observe(popups, { childList: true, subtree: true }));
    blocklist.load().then(compile);
    blocklist.onChange(compile);
  }

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled) attach();
    schedule();
  });
})();
