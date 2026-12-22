/*
 * Tools on the Subscriptions page: a Filter menu (sort and show), a compact
 * view, a strip of channels with unread counts, and "Open all", which plays a
 * channel's unread videos in the Glance window.
 *
 * It only marks YouTube's cards (hidden, order, day heading); they stay where
 * they are. Sorting and filtering apply to the videos loaded so far.
 *
 * Unread: videos that appeared above the ones already known and are not
 * watched yet. Watching one takes it off the count; nothing else does. Kept in
 * storage.local "subsUnread", the view of each feed in "subsView".
 *
 * Exposes globalThis.JustTubeSubs = { toolbar, unread }.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const blocklist = globalThis.JustTubeBlocklist;
  const { t } = globalThis.JustTubeI18n;
  const api = globalThis.browser ?? globalThis.chrome;

  const PAGE = 'ytd-browse[page-subtype="subscriptions"]:not([hidden])';
  const PROGRESS = 'ytd-thumbnail-overlay-resume-playback-renderer #progress, [class*="ProgressBarSegment"], [class*="progress-bar"] [style*="width"]';
  const ROW = '.ytContentMetadataViewModelMetadataRow, .yt-content-metadata-view-model__metadata-row, #metadata-line';
  const LOAD_LIMIT = 3; // Loads without you scrolling before YouTube's loading is paused.
  const KNOWN_MAX = 1000;
  const UNREAD_MAX = 200;
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    filter: ['M4 5h16l-6 7v6l-4-2v-4z'],
    grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
    list: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.5', 'M4 12h.5', 'M4 18h.5'],
    play: ['M8 5.5v13l11-6.5z'],
    check: ['M4.5 12.5l5 5 10-11'],
    down: ['M6 9l6 6 6-6'],
    close: ['M6 6l12 12', 'M18 6 6 18'],
    reset: ['M4 12a8 8 0 1 0 2.3-5.7L4 8.5', 'M4 4v4.5h4.5'],
  };

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  // null: as the settings say; chosen in the menu, it lasts until the page reloads.
  let pickedSort = null; // 'new' | 'old' | 'views' | 'dur' | 'ch'
  let pickedShorts = null;
  const show = { unseen: false, fresh: false, short: false };
  let channel = ''; // Channel key chosen in the strip.
  let views = {}; // feed ID or 'all' → 'normal' | 'compact', where not the default.
  let store = null; // { started, known: [ID], unread: { ID: channel key } }
  let undo = null; // IDs just marked as watched.
  let pictures = null; // channel key → picture, from your subscriptions.
  let known = []; // The channels of the strip and the panel.
  let panelOpen = false;
  let toolbar = null;
  let area = null;
  let areaSignature = '';
  let menu = null;
  let stall = { items: 0, loads: 0, y: 0, paused: false };
  let more = 0; // Cards there were when "Load more" was pressed: one more page may come.

  const on = () => settings.enabled && settings.subscriptionTools;
  const history = () => globalThis.JustTubeHistory;
  const feed = () => globalThis.JustTubeFeeds?.current?.() ?? null;
  const viewKey = () => feed()?.id ?? 'all';
  const compact = () => (views[viewKey()] ?? settings.subsView) === 'compact';
  const sortBy = () => pickedSort ?? settings.subsSort;
  const noShorts = () => pickedShorts ?? settings.subsHideShorts;
  const filtering = () => !!channel || show.unseen || show.fresh || show.short;
  const icon = (name, size = 16) => kit.svg(ICONS[name], { size, pathAttrs: LINE });

  function button(className, label, glyph, onClick) {
    const b = kit.el('button', className);
    b.type = 'button';
    if (glyph) b.append(icon(glyph));
    if (label) b.append(kit.el('span', '', label));
    b.addEventListener('click', onClick);
    return b;
  }

  // ---- What a card says ----

  const MULTIPLIER = { k: 1e3, b: 1e3, m: 1e6, mn: 1e6, mr: 1e9 };

  /** "674 B", "6,9 B", "1,2 Mn" (Turkish: B is a thousand), "1.2K views". */
  function parseCount(text) {
    const m = text.replace(/ | /g, ' ').trim().match(/^(\d[\d.,]*)\s*(k|mn|mr|m|b)?(\s*(views?|görüntüleme|izlenme))?$/i);
    if (!m) return null;
    let [, num, suffix] = m;
    suffix = suffix?.toLowerCase();
    // In English "B" is a billion, in Turkish a thousand.
    const english = !document.documentElement.lang.startsWith('tr');
    if (suffix) return Math.round(parseFloat(num.replace(',', '.')) * (english && suffix === 'b' ? 1e9 : MULTIPLIER[suffix]));
    return parseInt(num.replace(/[.,]/g, ''), 10);
  }

  const UNITS = [
    [/^(sn|saniye|seconds?)\.?$/, 1 / 3600],
    [/^(dk|dakika|minutes?)\.?$/, 1 / 60],
    [/^(sa|saat|hours?)\.?$/, 1],
    [/^(gün|days?)$/, 24],
    [/^(hf|hafta|weeks?)\.?$/, 168],
    [/^(ay|months?)$/, 730],
    [/^(yıl|years?)$/, 8760],
  ];

  /** "3 gün önce", "2 hours ago" → hours. */
  function parseAge(text) {
    const m = text.toLocaleLowerCase('tr').match(/(\d+)\s*([a-zçğıöşü]+\.?)\s*(önce|ago)/);
    if (!m) return null;
    const unit = UNITS.find(([re]) => re.test(m[2]));
    return unit ? Number(m[1]) * unit[1] : null;
  }

  const cache = new WeakMap();

  function infoOf(card) {
    const link = card.querySelector('a[href*="/watch?v="]');
    const href = link?.getAttribute('href') ?? '';
    let info = cache.get(card);
    if (info && info.href === href && info.channel && info.length !== '') return info;
    const found = kit.channelOf(card);
    const rows = [...card.querySelectorAll(ROW)];
    const spans = [...(rows[rows.length - 1]?.querySelectorAll('span') ?? [])].map((s) => s.textContent.trim()).filter(Boolean);
    const length = [...card.querySelectorAll('badge-shape')].map((b) => b.textContent.trim()).find((x) => /^\d+(:\d\d)+$/.test(x)) ?? '';
    const text = rows[rows.length - 1]?.textContent ?? '';
    info = {
      href,
      link,
      id: kit.videoIdOf(href),
      channel: found?.name ?? '',
      key: found ? (found.path ? blocklist.channelKey(found.path) : blocklist.fold(found.name)) : '',
      title: card.querySelector('h3, #video-title')?.textContent.trim() ?? '',
      views: spans.map(parseCount).find((n) => n !== null) ?? null,
      age: parseAge(text),
      length,
      seconds: length ? length.split(':').reduce((sum, n) => sum * 60 + Number(n), 0) : null,
      // Live and planned streams are not videos to catch up on.
      live: !length && parseAge(text) === null,
    };
    cache.set(card, info);
    return info;
  }

  function watched(card, id) {
    const entry = history()?.get(id);
    const bar = parseFloat(card.querySelector(PROGRESS)?.style.width);
    return entry?.watched === 1 || (entry?.watched !== -1 && bar >= 50);
  }

  const itemsOf = (grid) => [...grid.querySelectorAll(':scope > #contents > ytd-rich-item-renderer')];

  // ---- Unread ----

  function save() {
    api.storage.local.set({ subsUnread: store }).catch(() => {});
  }

  /** New videos are the unknown ones above those seen before. */
  function track(cards) {
    if (!store || !cards.length) return false;
    const known = new Set(store.known);
    const fresh = [];
    const add = [];
    let seenInRow = 0;
    let changed = false;
    for (const card of cards) {
      const info = infoOf(card);
      if (!info.id) continue;
      if (known.has(info.id)) {
        if (!info.live) seenInRow++;
      } else {
        add.push(info.id);
        // A few known in a row: the rest is the older part of the list.
        if (store.started && seenInRow < 3 && !info.live && info.key && !watched(card, info.id)) fresh.push(info);
      }
      if (store.unread[info.id] && watched(card, info.id)) {
        delete store.unread[info.id];
        changed = true;
      }
    }
    // Watched elsewhere, its card no longer loaded.
    for (const id of Object.keys(store.unread)) {
      if (history()?.get(id)?.watched === 1) {
        delete store.unread[id];
        changed = true;
      }
    }
    if (!add.length && !changed) return false;
    for (const info of fresh) store.unread[info.id] = info.key;
    const ids = Object.keys(store.unread);
    for (const id of ids.slice(0, Math.max(0, ids.length - UNREAD_MAX))) delete store.unread[id];
    store.known = [...add, ...store.known].slice(0, KNOWN_MAX);
    store.started = true;
    save();
    return true;
  }

  /** How many unread videos, of all channels or of `keys`. */
  function unread(keys) {
    if (!on() || !settings.subsUnread || !store) return 0;
    const all = Object.values(store.unread);
    return keys ? all.filter((key) => keys.has(key)).length : all.length;
  }

  // ---- Toolbar and menu ----

  const SORTS = () => ({ new: t('Newest first'), old: t('Oldest first'), views: t('Most viewed'), dur: t('Shortest first'), ch: t('Channel name A-Z') });
  const SHOWS = () => ({
    unseen: t('Only unwatched'),
    ...(settings.subsUnread ? { fresh: t('Only unread') } : {}),
    short: t('Short videos (under $1 min)', settings.glanceMinutes),
    noshorts: t('Hide Shorts shelves'),
  });
  const shows = (value) => (value === 'noshorts' ? noShorts() : show[value]);

  function setView(value) {
    if (value === settings.subsView) delete views[viewKey()];
    else views[viewKey()] = value;
    api.storage.local.set({ subsView: views }).catch(() => {});
    sync();
  }

  /** The view switch and the Filter button; feeds.js puts them on its bar. */
  function tools() {
    if (!on()) return null;
    if (!toolbar) {
      toolbar = kit.el('div', 'jt-subs-tools');
      const seg = kit.el('div', 'jt-subs-seg');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', t('View'));
      const view = (label, glyph, value) => {
        const b = button('', '', glyph, () => setView(value));
        b.title = label;
        b.setAttribute('aria-label', label);
        return b;
      };
      seg.append(view(t('Normal'), 'grid', 'normal'), view(t('Compact'), 'list', 'compact'));
      const filter = button('jt-subs-btn', t('Filters'), 'filter', () => (menu ? closeMenu() : openMenu()));
      filter.setAttribute('aria-haspopup', 'menu');
      filter.append(kit.el('b'), icon('down'));
      toolbar.append(seg, filter);
    }
    paintTools();
    return toolbar;
  }

  function paintTools() {
    const [seg, filter] = toolbar.children;
    seg.children[0].setAttribute('aria-pressed', String(!compact()));
    seg.children[1].setAttribute('aria-pressed', String(compact()));
    // What differs from the settings.
    const count = Object.keys(SHOWS()).filter((key) => shows(key) !== (key === 'noshorts' && settings.subsHideShorts)).length + (sortBy() === settings.subsSort ? 0 : 1);
    const badge = filter.querySelector('b');
    badge.hidden = !count;
    if (badge.textContent !== String(count)) badge.textContent = String(count);
  }

  function closeMenu() {
    menu?.remove();
    menu = null;
  }

  function openMenu() {
    menu = kit.el('div', 'jt-subs-menu');
    menu.setAttribute('role', 'menu');
    drawMenu();
    document.body.append(menu);
    const r = toolbar.querySelector('.jt-subs-btn').getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${r.bottom + 6}px`;
    menu.style.maxHeight = `${innerHeight - r.bottom - 14}px`;
    menu.querySelector('button')?.focus();
  }

  function option(role, label, checked, run) {
    const b = button('jt-subs-option', label, null, () => {
      run();
      stall = { items: 0, loads: 0, y: 0, paused: false };
      sync();
      drawMenu();
      menu.querySelectorAll('button')[at]?.focus();
    });
    let at = 0;
    b.addEventListener('click', () => (at = [...menu.querySelectorAll('button')].indexOf(b)), true);
    b.setAttribute('role', role);
    if (role !== 'menuitem') {
      b.setAttribute('aria-checked', String(checked));
      b.prepend(kit.el('i', role === 'menuitemradio' ? 'jt-subs-radio' : 'jt-subs-check'));
    }
    return b;
  }

  function drawMenu() {
    const sorts = Object.entries(SORTS()).map(([value, label]) => option('menuitemradio', label, sortBy() === value, () => (pickedSort = value)));
    const filters = Object.entries(SHOWS()).map(([value, label]) => option('menuitemcheckbox', label, shows(value), () => {
      if (value === 'noshorts') pickedShorts = !noShorts();
      else show[value] = !show[value];
    }));
    const reset = option('menuitem', t('Reset'), false, () => {
      pickedSort = null;
      pickedShorts = null;
      for (const key of Object.keys(show)) show[key] = false;
    });
    reset.prepend(icon('reset'));
    menu.replaceChildren(
      kit.el('h4', '', t('Sort')),
      ...sorts,
      kit.el('hr'),
      kit.el('h4', '', t('Show')),
      ...filters,
      kit.el('hr'),
      reset,
      kit.el('p', '', t('Applies to the videos loaded so far.')),
    );
  }

  // ---- Channel strip and the line under it ----

  /** The channels of the loaded cards, those with unread videos first. */
  function channels(cards, keys) {
    const found = new Map();
    for (const card of cards) {
      const info = infoOf(card);
      if (!info.key || (keys && !keys.has(info.key))) continue;
      let entry = found.get(info.key);
      if (!entry) found.set(info.key, (entry = { key: info.key, name: info.channel, avatar: '' }));
      entry.avatar ||= card.querySelector('img[src*="yt3."]')?.src ?? pictures?.get(info.key) ?? '';
    }
    return [...found.values()].map((c, at) => ({ ...c, at, count: unread(new Set([c.key])) })).sort((a, b) => b.count - a.count || a.at - b.at);
  }

  /** Cards below the fold have no picture yet; your subscriptions list does. */
  function loadPictures() {
    if (pictures || !globalThis.JustTubeFeeds?.channels) return;
    pictures = new Map();
    globalThis.JustTubeFeeds.channels().then((list) => {
      for (const c of list) if (c.thumb) pictures.set(blocklist.channelKey(c.path), c.thumb);
      schedule();
    }, () => (pictures = null));
  }

  function initial(c, size) {
    const picture = kit.el('span', 'jt-subs-avatar', c.avatar ? '' : c.name.slice(0, 1).toLocaleUpperCase('tr'));
    if (size) picture.dataset.size = size;
    if (c.avatar) {
      const img = kit.el('img');
      img.alt = '';
      img.src = c.avatar;
      picture.append(img);
    }
    return picture;
  }

  function choose(key) {
    channel = key;
    panelOpen = false;
    more = 0;
    stall = { items: 0, loads: 0, y: 0, paused: false };
    sync();
  }

  /** A channel's picture in the strip, with its unread count. */
  function face(c) {
    const b = button('jt-subs-channel', '', null, () => choose(channel === c.key ? '' : c.key));
    b.setAttribute('aria-pressed', String(channel === c.key));
    b.title = c.name;
    b.setAttribute('aria-label', c.count ? `${c.name}, ${t('$1 unread', c.count)}` : c.name);
    if (c.count) b.dataset.unread = 'true';
    b.append(initial(c));
    if (c.count) b.append(kit.el('span', 'jt-subs-badge', String(c.count)));
    return b;
  }

  /** Which ends of the strip have channels beyond them. */
  function fade(strip) {
    strip.toggleAttribute('data-more-before', strip.scrollLeft > 1);
    strip.toggleAttribute('data-more-after', strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1);
  }

  /** The wheel moves along the strip; at either end the page scrolls again. */
  function scrollable(strip) {
    strip.addEventListener('scroll', () => fade(strip), { passive: true });
    strip.addEventListener('wheel', (e) => {
      const from = strip.scrollLeft;
      strip.scrollLeft += e.deltaX || e.deltaY;
      if (strip.scrollLeft !== from) e.preventDefault();
    }, { passive: false });
  }

  // ---- All channels: a searchable list under the strip ----

  function makePanel() {
    const panel = kit.el('div', 'jt-subs-panel');
    const input = kit.el('input');
    input.type = 'search';
    input.placeholder = t('Search channels');
    input.setAttribute('aria-label', t('Search channels'));
    input.addEventListener('input', drawList);
    // Typing here is text, not YouTube's shortcuts.
    for (const type of ['keydown', 'keyup', 'keypress']) input.addEventListener(type, (e) => e.key !== 'Escape' && e.stopPropagation());
    panel.append(input, kit.el('div', 'jt-subs-list'));
    return panel;
  }

  function drawList() {
    const panel = area?.querySelector('.jt-subs-panel');
    if (!panel) return;
    const fold = (text) => text.toLocaleLowerCase('tr');
    const query = fold(panel.querySelector('input').value.trim());
    const rows = known.filter((c) => fold(c.name).includes(query)).map((c) => {
      const b = button('jt-subs-row', '', null, () => choose(c.key));
      b.setAttribute('aria-pressed', String(channel === c.key));
      b.append(initial(c, 'small'), kit.el('span', 'jt-subs-name', c.name));
      if (c.count) b.append(kit.el('span', 'jt-subs-count', String(c.count)));
      return b;
    });
    panel.querySelector('.jt-subs-list').replaceChildren(...(rows.length ? rows : [kit.el('p', '', t('No channels found'))]));
  }

  function togglePanel() {
    panelOpen = !panelOpen;
    sync();
    if (panelOpen) area?.querySelector('.jt-subs-panel input')?.focus();
  }

  /** The videos "Open all" plays, as Glance expects them. */
  function queue(cards) {
    return cards
      .map((card) => ({ card, ...infoOf(card) }))
      .filter((info) => info.key === channel && store.unread[info.id] && info.link);
  }

  function openAll(list) {
    const glance = globalThis.JustTubeGlance;
    if (!glance || settings.glanceMode === 'off') {
      list[0].link.click();
      return;
    }
    // A fixed queue: a watched video stays in it, for Previous.
    const source = () => list.filter((info) => info.card.isConnected);
    glance.open(list[0], source, list[0].channel, (id) => list.find((info) => info.id === id)?.card.scrollIntoView({ block: 'center' }));
  }

  function markAll(cards) {
    undo = cards.filter((card) => card.dataset.jtSubsHide === undefined).map((card) => infoOf(card)).filter((info) => info.id && !info.live && history().get(info.id)?.watched !== 1);
    undo = undo.map((info) => ({ id: info.id, key: info.key, unread: !!store.unread[info.id] }));
    for (const { id } of undo) history().mark(id, true);
    sync();
  }

  function undoMark() {
    for (const { id, key, unread: was } of undo) {
      history().mark(id, false);
      if (was) store.unread[id] = key;
    }
    undo = null;
    save();
    globalThis.JustTubeFeeds?.refresh?.();
    sync();
  }

  function drawArea(grid, cards, shown) {
    const keys = feed() ? globalThis.JustTubeFeeds.keys(feed()) : null;
    known = settings.subsChannels ? channels(cards, keys) : [];
    const next = channel && settings.subsUnread ? queue(cards) : [];
    const loose = !settings.feedsBar;
    const signature = JSON.stringify([known.map((c) => [c.key, c.count, !!c.avatar]), channel, next.length, channel && shown, compact(), undo?.length ?? 0, loose, panelOpen, settings.subsChannels]);
    if (area?.isConnected && signature === areaSignature && area.parentElement) return;
    areaSignature = signature;
    if (!area) {
      area = kit.el('div', 'jt-subs');
      area.append(kit.el('div', 'jt-subs-line'), makePanel());
    }

    const strip = kit.el('div', 'jt-subs-strip');
    strip.append(...known.map(face));
    scrollable(strip);
    const line = area.querySelector('.jt-subs-line');
    const scrolled = line.querySelector('.jt-subs-strip')?.scrollLeft ?? 0;
    const parts = [strip];

    const chosen = known.find((c) => c.key === channel);
    if (chosen) {
      const clear = button('jt-subs-btn jt-subs-main', `${chosen.name} · ${shown}`, null, () => choose(''));
      clear.title = t('All channels');
      clear.append(icon('close', 14));
      parts.push(clear);
    }
    if (next.length) parts.push(button('jt-subs-btn', t('Open all ($1)', next.length), 'play', () => openAll(next)));
    if (settings.subsChannels) {
      const all = button('jt-subs-btn jt-subs-all', t('All channels'), null, togglePanel);
      all.setAttribute('aria-expanded', String(panelOpen));
      all.append(icon('down', 14));
      parts.push(all);
    } else parts.unshift(kit.el('span', 'jt-subs-strip'));
    if (compact()) {
      const mark = button('jt-subs-btn', '', 'check', () => markAll(itemsOf(grid)));
      mark.title = t('Mark all as watched');
      mark.setAttribute('aria-label', mark.title);
      parts.push(mark);
    }
    if (undo?.length) {
      const back = button('jt-subs-btn', t('Undo'), null, undoMark);
      back.title = t('$1 videos marked as watched', undo.length);
      parts.push(back);
    }
    // Without the feeds bar the switch and Filter go on this line.
    if (loose) parts.push(tools());
    line.replaceChildren(...parts);
    area.querySelector('.jt-subs-panel').hidden = !panelOpen;
    place(grid);
    strip.scrollLeft = scrolled;
    fade(strip);
    if (panelOpen) drawList();
  }

  /** Under the feeds bar, or where it would be. */
  function place(grid) {
    const bar = grid.querySelector('.jt-feeds');
    if (bar) {
      if (bar.nextElementSibling !== area) bar.after(area);
      return;
    }
    const top = grid.querySelector(':scope > #header');
    const header = top && getComputedStyle(top).display !== 'none' ? top : grid;
    if (area.parentElement !== header) header.prepend(area);
  }

  // ---- Marking the cards ----

  function hidden(card, info) {
    if (channel && info.key !== channel) return true;
    if (show.unseen && watched(card, info.id)) return true;
    if (show.fresh && !store?.unread[info.id]) return true;
    if (show.short && !(info.seconds !== null && info.seconds < settings.glanceMinutes * 60)) return true;
    return false;
  }

  function ordered(cards) {
    const sort = sortBy();
    if (sort === 'new') return cards;
    if (sort === 'old') return [...cards].reverse();
    const last = (value) => (value === null ? Infinity : value);
    const compare = {
      views: (a, b) => (infoOf(b).views ?? -1) - (infoOf(a).views ?? -1),
      dur: (a, b) => last(infoOf(a).seconds) - last(infoOf(b).seconds),
      ch: (a, b) => infoOf(a).channel.localeCompare(infoOf(b).channel, 'tr'),
    }[sort];
    return [...cards].sort(compare);
  }

  // Live and planned streams have no age: with today's.
  const dayOf = (age) => (age === null || age < 24 ? 0 : age < 168 ? 1 : 2);
  const DAYS = () => [t('Today'), t('This week'), t('Older')];

  function set(node, name, value) {
    if (value === null) node.removeAttribute(name);
    else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }

  function setOrder(node, value) {
    if (node.style.order !== value) node.style.order = value;
  }

  function clear() {
    document.querySelectorAll('[data-jt-subs-hide], [data-jt-day], [data-jt-subs-new], [data-jt-subs-view], [data-jt-subs-stop], [data-jt-subs-noshorts]').forEach((el) => {
      for (const name of ['data-jt-subs-hide', 'data-jt-day', 'data-jt-subs-new', 'data-jt-subs-view', 'data-jt-subs-stop', 'data-jt-subs-noshorts']) el.removeAttribute(name);
    });
    document.querySelectorAll(`${PAGE} #contents > [style*="order"]`).forEach((el) => (el.style.order = ''));
    area?.remove();
    document.querySelector('.jt-subs-more')?.remove();
    closeMenu();
  }

  /**
   * With most cards hidden YouTube's loader stays on screen and loads page
   * after page, moving everything each time. A channel or "only unread" leaves
   * few cards, so loading stops at once; the other filters after a few pages
   * without you scrolling. "Load more" then fetches one.
   */
  function guard(grid, total) {
    if (!filtering()) stall = { items: 0, loads: 0, y: 0, paused: false };
    else if (total > stall.items) {
      stall.loads = scrollY > stall.y + 200 ? 0 : stall.loads + 1;
      stall = { items: total, loads: stall.loads, y: scrollY, paused: stall.paused || stall.loads >= LOAD_LIMIT };
    }
    if (more && total > more) more = 0;
    const held = !more && (!!channel || show.fresh || stall.paused);
    // On the grid, so a loader YouTube puts in later is hidden at once too.
    set(grid, 'data-jt-subs-stop', held ? '' : null);

    let box = grid.querySelector(':scope > .jt-subs-more');
    if (!held || !grid.querySelector('ytd-continuation-item-renderer')) {
      box?.remove();
    } else if (!box) {
      box = kit.el('div', 'jt-subs-more');
      box.append(button('jt-subs-btn', t('Load more'), null, () => {
        more = itemsOf(grid).length;
        stall = { items: 0, loads: 0, y: 0, paused: false };
        sync();
      }));
      grid.append(box);
    }
  }

  function sync() {
    queued = false;
    if (!on()) return;
    const grid = document.querySelector(`${PAGE} ytd-rich-grid-renderer`);
    if (!grid) {
      closeMenu();
      return;
    }
    const cards = itemsOf(grid);
    loadPictures();
    if (track(cards)) globalThis.JustTubeFeeds?.refresh?.();

    const view = compact() ? 'compact' : null;
    set(grid, 'data-jt-subs-view', view);
    set(grid, 'data-jt-subs-noshorts', noShorts() ? '' : null);
    const byDate = sortBy() === 'new';
    let day = -1; // The list isn't strictly by age: a heading never comes back.
    let shown = 0;
    const list = ordered(cards);
    list.forEach((card, index) => {
      const info = infoOf(card);
      const hide = hidden(card, info);
      set(card, 'data-jt-subs-hide', hide ? '' : null);
      set(card, 'data-jt-subs-new', settings.subsUnread && store?.unread[info.id] ? '' : null);
      setOrder(card, byDate ? '' : String(index + 1));
      // Feed filtering, "hide watched" and blocking hide cards too.
      const visible = !hide && card.offsetParent !== null;
      if (visible) shown++;
      let heading = null;
      if (view && byDate && visible && dayOf(info.age) > day) heading = DAYS()[(day = dayOf(info.age))];
      set(card, 'data-jt-day', heading);
    });
    // Shelves and the loader stay after the sorted videos.
    for (const other of grid.querySelectorAll(':scope > #contents > :not(ytd-rich-item-renderer)')) setOrder(other, byDate ? '' : '100000');

    guard(grid, cards.length);

    if (toolbar) paintTools();
    drawArea(grid, cards, shown);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 250);
  }

  // ---- Wiring ----

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    history()?.onChange(schedule);
    document.addEventListener('yt-navigate-finish', () => {
      if (location.pathname !== '/feed/subscriptions') {
        channel = '';
        panelOpen = false;
        undo = null;
      }
      closeMenu();
      schedule();
    });
    document.addEventListener('pointerdown', (e) => {
      if (menu && !menu.contains(e.target) && !toolbar.contains(e.target)) closeMenu();
      if (panelOpen && !e.target.closest?.('.jt-subs-panel, .jt-subs-all')) togglePanel();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || (!menu && !panelOpen)) return;
      e.stopPropagation();
      if (menu) closeMenu();
      else togglePanel();
    }, true);
    // Channel pictures load as you scroll, without a change the observer sees.
    window.addEventListener('resize', () => {
      const strip = area?.querySelector('.jt-subs-strip');
      if (strip) fade(strip);
    });
    window.addEventListener('scroll', () => {
      closeMenu();
      schedule();
    }, { passive: true });
    api.storage.local.get(['subsUnread', 'subsView']).then((data) => {
      views = data.subsView ?? {};
      store = { started: false, known: [], unread: {}, ...data.subsUnread };
      globalThis.JustTubeFeeds?.refresh?.();
      schedule();
    }, () => {});
    api.storage.onChanged.addListener((changes, local) => {
      if (local !== 'local' || !changes.subsUnread?.newValue) return;
      store = changes.subsUnread.newValue;
      globalThis.JustTubeFeeds?.refresh?.();
      schedule();
    });
  }

  kit.onSettings((next) => {
    settings = next;
    if (!settings.subsChannels) {
      channel = '';
      panelOpen = false;
    }
    if (!settings.subsUnread) show.fresh = false;
    if (on()) {
      attach();
      schedule();
    } else if (observer) {
      clear();
      toolbar?.remove();
    }
    globalThis.JustTubeFeeds?.refresh?.();
  });

  globalThis.JustTubeSubs = Object.freeze({ toolbar: tools, unread });
})();
