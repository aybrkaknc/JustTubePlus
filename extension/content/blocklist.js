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

  // Where videos are suggested or browsed. Not History or playlists, where
  // they were put on purpose.
  const SCOPES = 'ytd-browse[page-subtype="home"], ytd-browse[page-subtype="hashtag-landing-page"], ytd-browse[page-subtype="channels"], ytd-search, ytd-watch-next-secondary-results-renderer';
  const CARDS = 'ytd-rich-item-renderer, ytd-video-renderer, yt-lockup-view-model, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-channel-renderer';
  const TITLE = '#video-title, .ytLockupMetadataViewModelTitle, .yt-lockup-metadata-view-model__title, h3';
  const END_CARDS = '.ytp-videowall-still, .ytp-modern-videowall-still, .ytp-fullscreen-grid-stills-container a';
  const MENU_BUTTON = ':is(.ytLockupMetadataViewModelMenuButton, ytd-menu-renderer, #menu, #menu-button) :is(button, yt-icon-button)';
  // Matched against blocklist.fold (lower case, İ ı I all "i"): /i alone
  // doesn't match the Turkish İ.
  const NOT_INTERESTED = /^(not interested|ilgilenmiyorum|ilgimi çekmiyor)$/;
  const DONT_RECOMMEND = /^(don'?t recommend channel|kanali önerme|bu kanali önerme)$/;
  const DOWNLOAD = /^(download|indir)$/;
  // YouTube's rows that can be kept out of a video's ⋮ menu: setting → text.
  const MENU_OFF = {
    menuHideNotInterested: NOT_INTERESTED,
    menuHideDontRecommend: DONT_RECOMMEND,
    menuHideShare: /^(share|paylaş)$/,
    menuHideReport: /^(report|bildir|şikayet et)$/,
  };
  const ICONS = {
    info: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 11v6', 'M12 7.5v.5'],
    hide: ['M3 3l18 18', 'M10.6 5.1A10 10 0 0 1 12 5c6 0 9 7 9 7a16 16 0 0 1-2.2 3.2M6.6 6.6C4.3 8.2 3 12 3 12s3 7 9 7a9 9 0 0 0 4.3-1.1', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
    block: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M6 6l12 12'],
    feed: ['M4 6h16', 'M4 12h16', 'M4 18h9'],
    download: ['M12 4v11', 'M7.5 10.5 12 15l4.5-4.5', 'M5 20h14'],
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

  const channelOf = kit.channelOf;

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
    const channel = channelOf(card);
    // A blocked channel's own page still shows its videos.
    if (!channel?.page && channelBlocked(channel)) return true;
    if (words?.(titleOf(card))) return true;
    if (!id || !deep()) return false;
    if (metaBlocked(id)) return true;
    if (!meta[id] && !asked.has(id)) near.observe(card);
    return false;
  }

  function sync() {
    queued = false;
    syncArrow();
    syncCollab();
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
    return [...list.children].find((row) => !row.classList.contains('jt-block-item') && pattern.test(blocklist.fold(rowText(row))));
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

    // Its own mark: sync() takes data-jt-blocked off anything that isn't a card.
    list.querySelectorAll(':scope > [data-jt-menu-off]').forEach((row) => row.removeAttribute('data-jt-menu-off'));
    for (const [key, pattern] of Object.entries(MENU_OFF)) {
      if (settings[key]) nativeRow(list, pattern)?.setAttribute('data-jt-menu-off', '');
    }
    // Our Download (yt-dlp) takes the place of YouTube's, whose row can be
    // drawn after ours: looked at on every pass.
    const downloads = globalThis.JustTubeDownload;
    const native = downloads?.enabled() ? nativeRow(list, DOWNLOAD) : null;
    native?.setAttribute('data-jt-menu-off', '');
    const placed = list.querySelector(`:scope > .jt-block-item[data-at="${lastClickAt}"][data-kind="download"]`);
    // Moved only when it isn't there already: this runs on every change of the
    // menu, and a move is a change, so it would call itself without end.
    if (native && placed && placed.nextElementSibling !== native) native.before(placed);
    if (list.querySelector(`:scope > .jt-block-item[data-at="${lastClickAt}"]`)) return;
    for (const old of list.querySelectorAll(':scope > .jt-block-item')) old.remove();

    const card = lastCard.closest('ytd-rich-item-renderer') ?? lastCard;
    const id = videoOf(card);
    const channel = channelOf(card);
    const title = titleOf(card);
    const rows = [];
    if (id && downloads?.enabled()) {
      const own = menuRow('download', t('Download'), (menu) => {
        kit.closeMenu(menu, lastButton);
        downloads.start(id, title);
      });
      own.dataset.at = String(lastClickAt);
      if (native) native.before(own);
      else rows.push(own);
    }
    // Watch later is your own list: nothing to hide from it.
    if (id && !(location.pathname === '/playlist' && location.search.includes('list=WL'))) {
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
    // Your own feeds (content/feeds.js), for channels you're subscribed to:
    // the row shows once the subscription list says so.
    if (channel?.path && globalThis.JustTubeFeeds?.enabled()) {
      const add = menuRow('feed', t('Add to feed'), (menu) => {
        const rect = lastButton.getBoundingClientRect();
        kit.closeMenu(menu, lastButton);
        globalThis.JustTubeFeeds.openPicker(channel, { getBoundingClientRect: () => rect });
      });
      add.hidden = true;
      rows.push(add);
      globalThis.JustTubeFeeds.subscribed(channel.path).then((yes) => {
        if (!yes || !add.isConnected) return;
        add.hidden = false;
        kit.refitMenu(list);
      });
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

  // ---- The arrow on Subscribe ----

  let arrowPopup = null;

  function closeArrow() {
    arrowPopup?.remove();
    arrowPopup = null;
    document.querySelector('.jt-sub-arrow')?.setAttribute('aria-expanded', 'false');
  }

  /** The channel of the video being watched: { path, name }. */
  function ownerChannel() {
    const a = document.querySelector('ytd-watch-metadata #owner ytd-channel-name a[href]');
    const path = a ? kit.channelPath(a.getAttribute('href')) : null;
    return path ? { path, name: (a.textContent || '').trim() || path } : null;
  }

  /** The channel the arrow is for: the video's on its page, else the channel page's. */
  const arrowChannel = () => (location.pathname === '/watch' ? ownerChannel() : kit.pageChannel());

  function openArrow(button) {
    if (arrowPopup) return closeArrow();
    const popup = kit.el('div', 'jt-sub-popup');
    popup.setAttribute('role', 'menu');
    // More rows (such as "Add to group") can go here.
    const rows = [
      [
        t('Block channel'),
        ICONS.block,
        () => {
          const channel = arrowChannel();
          if (channel) blockChannel(channel);
        },
      ],
    ];
    if (location.pathname !== '/watch') rows.unshift([t('Channel info'), ICONS.info, () => globalThis.JustTubeChannel?.openAbout()]);
    for (const [label, icon, run] of rows) {
      const row = kit.el('button');
      row.type = 'button';
      row.setAttribute('role', 'menuitem');
      row.append(kit.svg(icon, { size: 18, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' } }), kit.el('span', '', label));
      row.addEventListener('click', () => {
        closeArrow();
        run();
      });
      popup.append(row);
    }
    const r = button.getBoundingClientRect();
    popup.style.left = `${Math.max(8, r.left)}px`;
    popup.style.top = `${r.bottom + 4}px`;
    document.body.append(popup);
    arrowPopup = popup;
    button.setAttribute('aria-expanded', 'true');
  }

  // YouTube's own language, since the menus around it are in it.
  const blockLabel = () => (/^tr/i.test(document.documentElement.lang) ? 'Kanalı engelle' : 'Block channel');

  /** A Block button on each channel in the Collaborators dialog. */
  function syncCollab() {
    const on = settings.enabled && settings.channelMenuArrow;
    const links = on ? document.querySelectorAll('ytd-popup-container a[href]') : [];
    if (!on) document.querySelectorAll('.jt-collab-block').forEach((b) => b.remove());
    for (const a of links) {
      const path = kit.channelPath(a.getAttribute('href'));
      const row = path && a.closest('yt-list-item-view-model, [role="listitem"], ytd-channel-renderer');
      if (!row || row.querySelector('.jt-collab-block')) continue;
      const name = (a.textContent || '').trim() || (row.querySelector('[role="text"], .yt-core-attributed-string')?.textContent || '').trim() || path;
      const label = blockLabel();
      const btn = kit.el('button', 'jt-collab-block');
      btn.type = 'button';
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.append(kit.svg(ICONS.block, { size: 18, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' } }));
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        blockChannel({ path, name });
      });
      row.append(btn);
    }
  }

  /** The channel whose "Subscribed" menu that button opens. */
  function menuChannel(anchor) {
    // A row of the channel list (Manage subscriptions, search results).
    const row = anchor.closest('ytd-channel-renderer');
    if (row) {
      const path = kit.channelPath(row.querySelector('a[href]')?.getAttribute('href'));
      const name = row.querySelector('#channel-title #text, ytd-channel-name #text')?.textContent.trim();
      return path ? { path, name: name || path.slice(1) } : null;
    }
    return location.pathname === '/watch' ? ownerChannel() : kit.pageChannel();
  }

  /** Adds "Add to feed" and "Block channel" to the open "Subscribed" menu. */
  function addBellRow(anchor, channel) {
    const ITEMS = '[role="menuitem"], [role="option"], yt-list-item-view-model, tp-yt-paper-item';
    // The dropdown itself can measure 0: look for rows that are on screen.
    const drop = [...document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown, ytd-popup-container yt-sheet-view-model')].find((d) => [...d.querySelectorAll(ITEMS)].some((i) => i.getBoundingClientRect().height > 0));
    if (!drop || drop.querySelector('.jt-bell-row')) return;
    const last = [...drop.querySelectorAll(ITEMS)].pop();
    const row = (icon, label, run) => {
      const b = kit.el('button', 'jt-bell-row');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.append(kit.svg(ICONS[icon], { size: 24, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' } }), kit.el('span', '', label));
      b.addEventListener('click', () => {
        const rect = anchor.getBoundingClientRect();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        run(channel, rect);
      });
      return b;
    };
    const rows = [row('block', blockLabel(), () => blockChannel(channel))];
    // In a channel's header, whose description and links are hidden.
    if (settings.channelLayout && anchor.closest('yt-page-header-view-model') && globalThis.JustTubeChannel) rows.unshift(row('info', t('Channel info'), () => globalThis.JustTubeChannel.openAbout()));
    if (globalThis.JustTubeFeeds?.enabled()) rows.unshift(row('feed', t('Add to feed'), (channel, rect) => globalThis.JustTubeFeeds.openPicker(channel, { getBoundingClientRect: () => rect })));
    // Into the list itself, under its last row: a row's own parent can be a
    // wrapper that lays things out side by side.
    (drop.querySelector('yt-list-view-model, tp-yt-paper-listbox') ?? last?.parentElement ?? drop).append(...rows);
    window.dispatchEvent(new Event('resize'));
  }

  /** YouTube's "Subscribed" button (watch page and channel page) opens that menu. */
  function onSubscribedClick(e) {
    if (e.target instanceof Element && e.target.closest('.jt-sub-arrow')) return;
    const anchor = e.target instanceof Element && e.target.closest('yt-subscribe-button-view-model, ytd-subscribe-button-renderer #notification-preference-button');
    if (!anchor) return;
    // Rows left in a reused menu would belong to another channel.
    document.querySelectorAll('.jt-bell-row').forEach((el) => el.remove());
    // The menu can be slow the first time, and redraws itself once loaded.
    const channel = menuChannel(anchor);
    if (!channel) return;
    for (const delay of [80, 200, 400, 800, 1500, 2500, 4000]) setTimeout(() => addBellRow(anchor, channel), delay);
  }

  function syncArrow() {
    const onVideo = location.pathname === '/watch';
    let anchor = null;
    if (settings.enabled && onVideo && settings.channelMenuArrow) anchor = document.querySelector('ytd-watch-metadata #owner #subscribe-button');
    else if (settings.enabled && !onVideo && settings.channelLayout && kit.isChannelPage()) {
      anchor = document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden]) #page-header yt-subscribe-button-view-model');
    }
    let own = document.querySelector('.jt-sub-arrow');
    // Subscribed: YouTube already shows its own bell with a chevron, so no second
    // arrow; the rows go into the bell's own menu instead (onSubscribedClick).
    // On a channel page the subscribed button is the one with the bell.
    const nativeMenu = anchor?.querySelector(onVideo ? '#notification-preference-button' : 'animated-icon');
    if (!anchor || !arrowChannel() || (nativeMenu && nativeMenu.offsetWidth > 0)) {
      own?.remove();
      closeArrow();
      return;
    }
    if (!own) {
      own = kit.el('button', 'jt-sub-arrow');
      own.type = 'button';
      own.title = t('More');
      own.setAttribute('aria-label', t('More'));
      own.setAttribute('aria-haspopup', 'menu');
      own.setAttribute('aria-expanded', 'false');
      own.append(kit.svg(['M6 9l6 6 6-6'], { size: 18, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
      own.addEventListener('click', () => openArrow(own));
    }
    // Inside the Subscribe button, in its colour (red, or grey once subscribed).
    if (own.parentElement !== anchor) anchor.append(own);
    const main = [...anchor.querySelectorAll('button')].find((b) => b !== own && b.offsetWidth > 0);
    if (main) {
      const look = getComputedStyle(main);
      own.style.setProperty('--jt-arrow-bg', look.backgroundColor);
      own.style.setProperty('--jt-arrow-fg', look.color);
    }
  }

  document.addEventListener('pointerdown', (e) => arrowPopup && !e.composedPath().includes(arrowPopup) && !e.composedPath().includes(document.querySelector('.jt-sub-arrow')) && closeArrow(), true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeArrow(), true);
  document.addEventListener('yt-navigate-start', closeArrow);

  // The popup asks which video is open, and can block its channel or hide it.
  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'jt:page-info') {
      const id = kit.watchVideoId();
      sendResponse({ watch: !!id, id, title: document.querySelector('ytd-watch-metadata h1')?.textContent.trim() ?? '', channel: ownerChannel() });
    } else if (msg?.type === 'jt:block-channel') {
      const channel = ownerChannel();
      if (channel) blockChannel(channel);
      sendResponse({ ok: !!channel });
    } else if (msg?.type === 'jt:hide-video') {
      const id = kit.watchVideoId();
      if (id) hideVideo(id, document.querySelector('ytd-watch-metadata h1')?.textContent.trim() ?? '');
      sendResponse({ ok: !!id });
    }
  });

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('click', onSubscribedClick, true);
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

  // For Glance.
  globalThis.JustTubeBlockActions = Object.freeze({ blockChannel });
})();
