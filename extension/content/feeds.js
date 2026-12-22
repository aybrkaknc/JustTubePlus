/*
 * Your own feeds on the Subscriptions page, like Reddit's custom feeds: a bar
 * at the top with "All", your feeds, "+" and a pencil. A feed is a set of
 * channels and shows only their videos (and their Shorts and posts). A
 * channel can be in several feeds. The page always opens on "All".
 *
 * A chip shows how many channels the feed has, and a dot when it has a video
 * you haven't seen since you last opened it. Chips can be dragged into another
 * order. Channels are added in the edit dialog, from a video's ⋮ menu or from
 * the "Subscribed" menu (blocklist.js adds the rows).
 *
 * With the Subscriptions tools on (subs-view.js), the chips carry unread counts
 * and the bar ends with the view switch and the Filter button.
 *
 * Exposes globalThis.JustTubeFeeds = { openPicker, current, keys, channels, refresh }.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const store = globalThis.JustTubeFeedStore;
  const blocklist = globalThis.JustTubeBlocklist;
  const { t } = globalThis.JustTubeI18n;

  const PAGE = 'ytd-browse[page-subtype="subscriptions"]:not([hidden])';
  const LOAD_LIMIT = 5; // Loads without you scrolling before YouTube's loading is paused.
  const ICONS = {
    plus: ['M12 5v14', 'M5 12h14'],
    pencil: ['M14.5 4.5l5 5L9 20H4v-5z', 'M12.5 6.5l5 5'],
    feed: ['M4 6h16', 'M4 12h16', 'M4 18h9'],
    check: ['M4.5 12.5l5 5 10-11'],
    search: ['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'M15.5 15.5L20 20'],
    sort: ['M8 5v14', 'M4.5 8.5L8 5l3.5 3.5', 'M16 19V5', 'M12.5 15.5L16 19l3.5-3.5'],
    down: ['M6 9l6 6 6-6'],
    left: ['M15 6l-6 6 6 6'],
    name: ['M4 18l4-12 4 12', 'M5.5 14h5', 'M15 8h5l-5 8h5'],
    clock: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 8v4l3 2'],
    box: ['M5 5h14v14H5z', 'M8.5 12l2.5 2.5 4.5-5'],
  };
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

  let settings = { enabled: false };
  let feeds = [];
  let loaded = false;
  let selected = ''; // Feed ID, or '' for All. Not stored: the page opens on All.
  let lastPath = location.pathname;
  let observer = null;
  let queued = false;
  let signature = '';
  let dragged = null;
  let stall = { items: 0, loads: 0, y: 0, paused: false };
  const baselining = new Set();

  const active = () => settings.enabled && settings.feedsBar;
  const keyOf = (channel) => (channel.path ? blocklist.channelKey(channel.path) : blocklist.fold(channel.name));
  const icon = (name, size = 18) => kit.svg(ICONS[name], { size, pathAttrs: LINE });

  function button(className, label, ...content) {
    const b = kit.el('button', className);
    b.type = 'button';
    if (label) {
      b.title = label;
      b.setAttribute('aria-label', label);
    }
    b.append(...content);
    return b;
  }

  function toast(text) {
    document.querySelector('.jt-toast')?.remove();
    const el = kit.el('div', 'jt-toast');
    el.setAttribute('role', 'status');
    el.append(kit.el('span', '', text));
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add('jt-toast-in'));
    setTimeout(() => el.remove(), 4000);
  }

  // ---- What is on the page ----

  /** Cards in the grid, in order; `shelf` marks the ones in a Shorts or posts shelf. */
  function items(grid) {
    return [...grid.querySelectorAll('ytd-rich-item-renderer')].map((card) => ({ card, shelf: !!card.closest('ytd-rich-shelf-renderer') }));
  }

  /** The feed's channel keys: paths, and names for cards that only show a name. */
  function keysOf(feed) {
    const keys = new Set();
    for (const c of feed.channels) {
      keys.add(blocklist.channelKey(c.path));
      keys.add(blocklist.fold(c.name));
    }
    return keys;
  }

  // What each card shows, read once: a long list is gone through often.
  const read = new WeakMap();

  function infoOf(card) {
    const href = card.querySelector('a[href*="/watch?v="]')?.getAttribute('href') ?? '';
    let info = read.get(card);
    // YouTube can reuse a card for another video.
    if (!info || info.href !== href || !info.channel) {
      info = { href, id: kit.videoIdOf(href), channel: kit.channelOf(card) };
      read.set(card, info);
    }
    return info;
  }

  /** Is a card from one of the feed's channels? Unreadable normal cards stay. */
  function matches({ card, shelf }, keys) {
    const { channel } = infoOf(card);
    if (!channel) return !shelf;
    return keys.has(keyOf(channel)) || keys.has(blocklist.fold(channel.name));
  }

  /** The newest videos of a feed that are loaded (the page lists newest first). */
  function newest(all, keys) {
    const ids = [];
    for (const item of all) {
      if (item.shelf || !infoOf(item.card).channel || !matches(item, keys)) continue;
      const { id } = infoOf(item.card);
      if (id && !ids.includes(id)) ids.push(id);
      if (ids.length >= store.MAX_SEEN) break;
    }
    return ids;
  }

  // ---- The bar ----

  function select(id) {
    selected = id;
    stall = { items: 0, loads: 0, y: 0, paused: false };
    const grid = document.querySelector(`${PAGE} ytd-rich-grid-renderer`);
    const feed = feeds.find((f) => f.id === id);
    if (grid && feed) {
      // Opening a feed clears its dot.
      const seen = newest(items(grid), keysOf(feed));
      if (seen.length) store.edit((d) => d.list.forEach((f) => f.id === id && (f.seen = seen)));
      feed.seen = seen.length ? seen : feed.seen;
    }
    sync();
    scrollTo({ top: 0 });
  }

  function chip(label, id, feed, dot) {
    const b = button('jt-feed-chip', '', kit.el('span', '', label));
    b.setAttribute('aria-pressed', String(selected === id));
    b.addEventListener('click', () => select(id));
    if (!feed) return b;
    b.append(kit.el('span', 'jt-feed-count', String(feed.channels.length)));
    if (dot) {
      const mark = kit.el('span', 'jt-feed-dot');
      mark.title = t('New videos');
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', t('New videos'));
      b.append(mark);
    }
    b.draggable = true;
    b.addEventListener('dragstart', (e) => {
      dragged = id;
      b.classList.add('jt-feed-dragged');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', label);
    });
    b.addEventListener('dragend', () => {
      dragged = null;
      b.classList.remove('jt-feed-dragged');
    });
    b.addEventListener('dragover', (e) => {
      if (!dragged || dragged === id) return;
      e.preventDefault();
      b.classList.add('jt-feed-target');
    });
    b.addEventListener('dragleave', () => b.classList.remove('jt-feed-target'));
    b.addEventListener('drop', (e) => {
      e.preventDefault();
      b.classList.remove('jt-feed-target');
      if (dragged && dragged !== id) move(dragged, id);
    });
    return b;
  }

  /** Puts `from` where `to` is. */
  function move(from, to) {
    const change = (list) => {
      const a = list.findIndex((f) => f.id === from);
      const b = list.findIndex((f) => f.id === to);
      if (a < 0 || b < 0) return;
      const [feed] = list.splice(a, 1);
      list.splice(b, 0, feed);
    };
    change(feeds);
    store.edit((d) => change(d.list));
    sync();
  }

  function renderBar(grid, dots) {
    // With "latest videos only" (on by default) the header is hidden, so the
    // bar then goes on the grid itself.
    const top = grid.querySelector(':scope > #header');
    const header = top && getComputedStyle(top).display !== 'none' ? top : grid;
    let bar = header.querySelector(':scope > .jt-feeds');
    const subs = globalThis.JustTubeSubs;
    const counts = [subs?.unread() ?? 0, ...feeds.map((f) => subs?.unread(keysOf(f)) ?? 0)];
    const tools = subs?.toolbar() ?? null;
    const next = JSON.stringify([selected, counts, !!tools, feeds.map((f) => [f.id, f.name, f.channels.length, dots.has(f.id)])]);
    if (bar && next === signature) return;
    signature = next;
    if (!bar) {
      document.querySelectorAll('.jt-feeds').forEach((el) => el.remove());
      bar = kit.el('div', 'jt-feeds');
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', t('Feeds'));
      header.prepend(bar);
    }
    const add = button('jt-feed-chip jt-feed-add', t('New feed'), icon('plus'));
    add.addEventListener('click', () => openDialog(null));
    const edit = button('jt-feed-edit', t('Edit feed'), icon('pencil'));
    edit.addEventListener('click', () => {
      const feed = feeds.find((f) => f.id === selected);
      if (feed) openDialog(feed);
    });
    // Always in its place, so nothing shifts; shown only with a feed chosen.
    edit.style.visibility = selected ? 'visible' : 'hidden';
    const chips = [chip(t('All'), '', null), ...feeds.map((f) => chip(f.name, f.id, f, dots.has(f.id) && f.id !== selected))];
    chips.forEach((el, i) => counts[i] && el.append(kit.el('span', 'jt-feed-unread', String(counts[i]))));
    bar.replaceChildren(kit.el('h2', 'jt-feed-title', t('Feeds')), kit.el('span', 'jt-feed-rule'), ...chips, add, edit, ...(tools ? [tools] : []));
  }

  /** Under the cards: loading, nothing found, or "Load more" once paused. */
  function note(grid, empty, paused, loading) {
    // Kept while a feed is chosen: coming and going, it would move the page.
    let el = grid.querySelector(':scope > .jt-feed-note');
    if (!el) {
      el = kit.el('div', 'jt-feed-note');
      el.append(kit.el('p', '', ''), button('jt-feed-more', '', kit.el('span', '', t('Load more'))));
      el.querySelector('button').addEventListener('click', () => {
        stall = { items: 0, loads: 0, y: 0, paused: false };
        sync();
      });
      grid.append(el);
    }
    const text = loading ? t('Loading…') : !empty ? '' : paused ? t('No videos from this feed in what’s loaded so far.') : t('No videos from this feed yet. Scroll to load more.');
    const p = el.querySelector('p');
    if (p.textContent !== text) p.textContent = text;
    el.querySelector('button').hidden = !paused;
  }

  /**
   * With most cards hidden YouTube's loader stays on screen and loads page
   * after page. After several loads without you scrolling on, it is hidden
   * until "Load more".
   */
  function guardLoading(total) {
    if (!selected) return false;
    if (total > stall.items) {
      stall.loads = scrollY > stall.y + 200 ? 0 : stall.loads + 1;
      stall.items = total;
      stall.y = scrollY;
      if (stall.loads >= LOAD_LIMIT) stall.paused = true;
    }
    return stall.paused;
  }

  // ---- Showing only the feed ----

  function clear() {
    document.querySelectorAll('[data-jt-feed-on], [data-jt-feed-filter], [data-jt-feed-stop]').forEach((el) => {
      el.removeAttribute('data-jt-feed-on');
      el.removeAttribute('data-jt-feed-filter');
      el.removeAttribute('data-jt-feed-stop');
    });
    document.querySelectorAll('.jt-feed-note').forEach((el) => el.remove());
  }

  function sync() {
    queued = false;
    const grid = active() ? document.querySelector(`${PAGE} ytd-rich-grid-renderer`) : null;
    if (!grid || !loaded) {
      document.querySelectorAll('.jt-feeds').forEach((el) => el.remove());
      clear();
      return;
    }
    if (selected && !feeds.some((f) => f.id === selected)) selected = '';
    const all = items(grid);

    // The new-video dot.
    const dots = new Set();
    for (const feed of feeds) {
      const ids = newest(all, keysOf(feed));
      if (!ids.length) continue;
      if (!feed.seen) {
        // First look at this feed: what is there now counts as seen.
        feed.seen = ids;
        if (!baselining.has(feed.id)) {
          baselining.add(feed.id);
          store.edit((d) => d.list.forEach((f) => f.id === feed.id && (f.seen ??= ids))).finally(() => baselining.delete(feed.id));
        }
      } else if (!feed.seen.includes(ids[0])) dots.add(feed.id);
    }
    renderBar(grid, dots);

    const feed = feeds.find((f) => f.id === selected);
    if (!feed) {
      clear();
      return;
    }
    const keys = keysOf(feed);
    let found = 0;
    const shelves = new Map(); // shelf -> has a match
    for (const item of all) {
      const match = matches(item, keys);
      kit.setFlag(item.card, 'data-jt-feed-on', match);
      // One hidden as watched or blocked doesn't count as something to see.
      if (match && !item.card.matches('[data-jt-blocked], :has([data-jt-seen]), [data-jt-seen]')) found++;
      if (item.shelf) {
        const shelf = item.card.closest('ytd-rich-section-renderer');
        if (shelf) shelves.set(shelf, shelves.get(shelf) || match);
      }
    }
    for (const [shelf, has] of shelves) kit.setFlag(shelf, 'data-jt-feed-on', has);
    const paused = guardLoading(all.length);
    const loader = grid.querySelector('ytd-continuation-item-renderer');
    // On the grid, so cards and loaders YouTube adds later are hidden at once:
    // only the ones marked above show.
    kit.setFlag(grid, 'data-jt-feed-filter', true);
    if (loader) {
      kit.setFlag(loader, 'data-jt-feed-stop', paused);
    }
    note(grid, found === 0, paused, !!loader && !paused);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 200);
  }

  // ---- Channels you're subscribed to ----

  let subscriptions = null; // Promise of [{ path, name }].
  let fetchedAt = 0;
  const FRESH = 5 * 60 * 1000;

  /** The subscription list, asked again once it is a few minutes old. */
  function allSubscriptions() {
    if (!subscriptions || Date.now() - fetchedAt > FRESH) {
      fetchedAt = Date.now();
      subscriptions = fetchSubscriptions();
      subscriptions.catch(() => (subscriptions = null));
    }
    return subscriptions;
  }

  /** Resolves true when you're subscribed to the channel at `path`. */
  function subscribed(path) {
    const key = blocklist.channelKey(path);
    return allSubscriptions().then(
      (channels) => channels.some((c) => blocklist.channelKey(c.path) === key),
      () => false,
    );
  }

  /** Every channelRenderer and continuation token in one of YouTube's answers. */
  function collect(node, out) {
    if (!node || typeof node !== 'object') return;
    const renderer = node.channelRenderer ?? node.gridChannelRenderer;
    if (renderer) {
      const path = kit.channelPath(renderer.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl) ?? (renderer.channelId ? `/channel/${renderer.channelId}` : null);
      const name = renderer.title?.simpleText ?? renderer.title?.runs?.map((r) => r.text).join('');
      const thumb = renderer.thumbnail?.thumbnails?.[0]?.url;
      if (path && name) out.channels.push({ path, name, thumb: thumb?.startsWith('//') ? `https:${thumb}` : thumb });
      return;
    }
    const token = node.continuationCommand?.token;
    if (token) out.token = token;
    for (const value of Object.values(node)) collect(value, out);
  }

  async function fetchSubscriptions() {
    const api = globalThis.JustTubeApi;
    if (!api?.signedIn()) return [];
    const channels = [];
    let body = { browseId: 'FEchannels' };
    for (let page = 0; page < 40 && body; page++) {
      const out = { channels: [], token: null };
      collect(await api.post('browse', body), out);
      channels.push(...out.channels);
      body = out.token && out.channels.length ? { continuation: out.token } : null;
    }
    await stamp(channels);
    return channels;
  }

  /**
   * YouTube doesn't say when you subscribed, so the time each channel was
   * first seen in the list is kept (storage.local "subSeen"). Those there the
   * first time count as the oldest.
   */
  async function stamp(channels) {
    if (!channels.length) return;
    const api = globalThis.browser ?? globalThis.chrome;
    try {
      const { subSeen: seen = null } = await api.storage.local.get('subSeen');
      const next = {};
      for (const c of channels) {
        const key = blocklist.channelKey(c.path);
        c.since = next[key] = seen ? (seen[key] ?? Date.now()) : 0;
      }
      await api.storage.local.set({ subSeen: next });
    } catch (err) {
      console.warn('[JustTube] could not keep subscription times', err);
    }
  }

  /** Channels the page shows: its cards and the sidebar's subscriptions. */
  function channelsOnPage() {
    const found = [];
    for (const card of document.querySelectorAll(`${PAGE} ytd-rich-item-renderer`)) {
      const c = kit.channelOf(card);
      if (c?.path) found.push(c);
    }
    for (const a of document.querySelectorAll('ytd-guide-section-renderer ytd-guide-entry-renderer a#endpoint[href^="/@"]')) {
      const path = kit.channelPath(a.getAttribute('href'));
      if (path) found.push({ path, name: (a.getAttribute('title') || a.textContent).trim() });
    }
    return found;
  }

  function merge(into, list) {
    for (const c of list) {
      const key = blocklist.channelKey(c.path);
      // The subscription list knows more (picture, time) than a card or a saved feed.
      into.set(key, { ...into.get(key), ...c });
    }
  }

  // ---- The sort menu of the dialog ----

  const SORTS = () => [
    { label: t('Name'), icon: 'name', options: [['az', 'A-Z'], ['za', 'Z-A']] },
    { label: t('Subscription time'), icon: 'clock', options: [['new', t('Newest subscriptions')], ['old', t('Oldest subscriptions')]] },
    { label: t('Chosen channels'), icon: 'box', options: [['top', t('On top')], ['mix', t('Mixed in')]] },
  ];

  const byName = (a, b) => a.name.localeCompare(b.name);
  const ORDERS = {
    az: byName,
    za: (a, b) => byName(b, a),
    new: (a, b) => (b.since ?? 0) - (a.since ?? 0) || byName(a, b),
    old: (a, b) => (a.since ?? 0) - (b.since ?? 0) || byName(a, b),
  };

  /**
   * The sort button with its card and, beside it, the card of one criterion.
   * `state` is { order, top }; `changed` redraws the list.
   */
  function sortMenu(dialog, state, changed) {
    const label = kit.el('span');
    const toggle = button('jt-feed-sort', t('Sort by'), icon('sort', 16), label, icon('down', 16));
    toggle.setAttribute('aria-haspopup', 'menu');
    toggle.setAttribute('aria-expanded', 'false');
    const main = kit.el('div', 'jt-feed-menu');
    const side = kit.el('div', 'jt-feed-menu');
    main.setAttribute('role', 'menu');
    side.setAttribute('role', 'menu');
    main.hidden = side.hidden = true;
    let open = -1;

    const chosen = (key) => (key === 'top' ? state.top : key === 'mix' ? !state.top : state.order === key);
    const showLabel = () => (label.textContent = { az: 'A-Z', za: 'Z-A', new: t('Newest'), old: t('Oldest') }[state.order]);
    const isOpen = () => !main.hidden;
    const close = () => {
      open = -1;
      main.hidden = side.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    };

    function drawSide(criterion) {
      const rows = criterion.options.map(([key, text]) => {
        const row = button('jt-feed-mi', '', kit.el('span', 'jt-feed-radio'), kit.el('span', 'jt-feed-mi-label', text));
        row.setAttribute('role', 'menuitemradio');
        row.setAttribute('aria-checked', String(chosen(key)));
        row.addEventListener('click', () => {
          if (key === 'top' || key === 'mix') state.top = key === 'top';
          else state.order = key;
          close();
          showLabel();
          changed();
          toggle.focus();
        });
        return row;
      });
      side.replaceChildren(kit.el('div', 'jt-feed-menu-title', criterion.label), ...rows);
    }

    function show(index) {
      if (open === index) return;
      open = index;
      const rows = [...main.querySelectorAll('.jt-feed-mi')];
      rows.forEach((row, i) => row.setAttribute('aria-expanded', String(i === index)));
      drawSide(SORTS()[index]);
      side.hidden = false;
      // Beside the card, past the dialog's edge if need be, not off the window.
      side.style.left = `${Math.max(8 - dialog.getBoundingClientRect().left, main.offsetLeft - side.offsetWidth - 6)}px`;
      side.style.top = `${main.offsetTop + rows[index].offsetTop - 6}px`;
    }

    toggle.addEventListener('click', () => {
      if (isOpen()) return close();
      const rows = SORTS().map((criterion, index) => {
        const chip = kit.el('span', 'jt-feed-mi-icon');
        chip.append(icon(criterion.icon, 16));
        const current = index < 2 ? criterion.options.find(([key]) => chosen(key))?.[1] : null;
        const row = button('jt-feed-mi', '', chip, kit.el('span', 'jt-feed-mi-label', criterion.label), ...(current ? [kit.el('span', 'jt-feed-mi-value', current)] : []), icon('left', 16));
        row.setAttribute('role', 'menuitem');
        row.setAttribute('aria-haspopup', 'menu');
        row.addEventListener('click', () => show(index));
        row.addEventListener('mouseenter', () => show(index));
        return row;
      });
      main.replaceChildren(kit.el('div', 'jt-feed-menu-title', t('Sort by')), ...rows);
      main.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      const from = toggle.getBoundingClientRect();
      const box = dialog.getBoundingClientRect();
      main.style.left = `${from.right - box.left - main.offsetWidth}px`;
      main.style.top = `${from.bottom - box.top + 6}px`;
    });
    dialog.addEventListener('click', (e) => {
      if (isOpen() && !toggle.contains(e.target) && !main.contains(e.target) && !side.contains(e.target)) close();
    });
    // Escape closes the menu first, then the dialog.
    dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !isOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      close();
      toggle.focus();
    });

    showLabel();
    return { toggle, cards: [main, side] };
  }

  // ---- The edit dialog ----

  function avatar(channel) {
    const el = kit.el('span', 'jt-feed-avatar', channel.name.slice(0, 2).toUpperCase());
    if (channel.thumb) {
      const img = kit.el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = channel.thumb;
      img.addEventListener('error', () => img.remove());
      el.append(img);
    }
    return el;
  }

  /** A new feed (`feed` null) or an existing one. `preset` channels start chosen. */
  function openDialog(feed, preset = []) {
    closePicker();
    if (!feed && feeds.length >= store.MAX_FEEDS) {
      toast(t('You can have up to $1 feeds', String(store.MAX_FEEDS)));
      return;
    }
    const known = new Map();
    const chosen = new Set();
    merge(known, feed?.channels ?? preset);
    for (const c of feed?.channels ?? preset) chosen.add(blocklist.channelKey(c.path));
    merge(known, channelsOnPage());
    const sorting = { order: 'az', top: true };

    const dialog = kit.el('dialog', 'jt-dialog jt-feed-dialog');
    const name = kit.el('input', 'jt-feed-input');
    name.type = 'text';
    name.maxLength = store.MAX_NAME;
    name.placeholder = t('Feed name');
    name.setAttribute('aria-label', t('Feed name'));
    name.value = feed?.name ?? '';
    const search = kit.el('input', 'jt-feed-search');
    search.type = 'search';
    search.placeholder = t('Search subscriptions');
    search.setAttribute('aria-label', t('Search subscriptions'));
    const list = kit.el('div', 'jt-feed-list');
    const menu = sortMenu(dialog, sorting, () => draw());
    const head = kit.el('div', 'jt-feed-head');
    head.append(icon('search', 17), search, kit.el('span', 'jt-feed-divider'), menu.toggle);
    const panel = kit.el('div', 'jt-feed-panel');
    panel.append(head, list);
    const count = kit.el('p', 'jt-feed-status');
    const state = kit.el('p', 'jt-feed-status');
    const buttons = kit.el('div', 'jt-dialog-buttons');
    const cancel = button('', '', kit.el('span', '', t('Cancel')));
    const save = button('jt-feed-save', '', kit.el('span', '', t('Save')));
    if (feed) {
      const del = button('jt-feed-delete', '', kit.el('span', '', t('Delete feed')));
      del.addEventListener('click', async () => {
        if (!(await confirm(t('Delete the feed “$1”? You stay subscribed to its channels.', feed.name), t('Delete')))) return;
        await store.edit((d) => (d.list = d.list.filter((f) => f.id !== feed.id)));
        feeds = feeds.filter((f) => f.id !== feed.id);
        dialog.remove();
        select('');
      });
      buttons.append(del);
    }
    buttons.append(cancel, save);
    dialog.append(kit.el('h2', '', feed ? t('Edit feed') : t('New feed')), name, panel, count, state, buttons, ...menu.cards);

    const showCount = () => (count.textContent = t('$1 channels selected', String(chosen.size)));

    const draw = () => {
      const q = blocklist.fold(search.value);
      const order = ORDERS[sorting.order];
      const rows = [...known.entries()]
        .filter(([, c]) => !q || blocklist.fold(c.name).includes(q))
        .sort(([ka, a], [kb, b]) => (sorting.top ? chosen.has(kb) - chosen.has(ka) : 0) || order(a, b));
      list.replaceChildren(
        ...rows.map(([key, c]) => {
          const row = kit.el('label', 'jt-feed-channel');
          const box = kit.el('input');
          box.type = 'checkbox';
          box.checked = chosen.has(key);
          box.addEventListener('change', () => {
            if (box.checked) chosen.add(key);
            else chosen.delete(key);
            showCount();
          });
          const mark = kit.el('span', 'jt-feed-box');
          mark.append(icon('check', 16));
          row.append(avatar(c), kit.el('span', 'jt-feed-channel-name', c.name), box, mark);
          return row;
        }),
      );
      if (!rows.length) list.append(kit.el('div', 'jt-feed-none', t('No channel matches')));
      showCount();
    };

    search.addEventListener('input', draw);
    cancel.addEventListener('click', () => dialog.remove());
    dialog.addEventListener('cancel', () => dialog.remove());
    save.addEventListener('click', async () => {
      const title = name.value.trim();
      if (!title) {
        name.focus();
        return;
      }
      const channels = [...chosen].map((k) => known.get(k)).filter(Boolean);
      const id = feed?.id ?? store.newId();
      await store.edit((d) => {
        const old = d.list.find((f) => f.id === id);
        // Changing the channels changes what counts as new.
        if (old) Object.assign(old, { name: title, channels, seen: undefined });
        else d.list.push({ id, name: title, channels });
      });
      feeds = (await store.load()).list;
      dialog.remove();
      if (document.querySelector(PAGE)) select(id);
      else toast(t('Feed saved'));
    });

    // Enter saves (on a button it presses that button), Escape closes. After the
    // sort menu's own Escape, which only closes the menu.
    dialog.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Enter' && !e.target.closest('button')) {
        e.preventDefault();
        if (!e.repeat) save.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        dialog.remove();
      }
    });

    document.body.append(dialog);
    dialog.showModal();
    name.focus();
    draw();

    state.textContent = t('Loading subscriptions…');
    allSubscriptions().then(
      (channels) => {
        merge(known, channels);
        state.textContent = '';
        draw();
      },
      (err) => {
        console.warn('[JustTube] could not list subscriptions', err);
        state.textContent = t('Couldn’t load all subscriptions');
      },
    );
  }

  function confirm(text, yes) {
    return new Promise((resolve) => {
      const dialog = kit.el('dialog', 'jt-dialog');
      const row = kit.el('div', 'jt-dialog-buttons');
      const no = button('', '', kit.el('span', '', t('Cancel')));
      const ok = button('jt-dialog-danger', '', kit.el('span', '', yes));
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

  // ---- Adding a channel from a video or a channel page ----

  let picker = null;

  function closePicker() {
    picker?.remove();
    picker = null;
  }

  /** A small list of feeds with a tick on those that have the channel. */
  function openPicker(channel, anchor) {
    closePicker();
    if (!channel?.path) return;
    const rect = anchor.getBoundingClientRect();
    picker = kit.el('div', 'jt-feed-picker');
    picker.setAttribute('role', 'menu');
    const key = blocklist.channelKey(channel.path);
    const draw = () => {
      const rows = feeds.map((feed) => {
        const has = feed.channels.some((c) => blocklist.channelKey(c.path) === key);
        const row = button('jt-feed-pick', '', has ? icon('check') : kit.el('span', 'jt-feed-gap'), kit.el('span', '', feed.name));
        row.setAttribute('role', 'menuitemcheckbox');
        row.setAttribute('aria-checked', String(has));
        row.addEventListener('click', async () => {
          await store.edit((d) => {
            const f = d.list.find((x) => x.id === feed.id);
            if (!f) return;
            f.channels = has ? f.channels.filter((c) => blocklist.channelKey(c.path) !== key) : [...f.channels, { path: channel.path, name: channel.name }];
          });
          feeds = (await store.load()).list;
          toast(has ? t('$1 removed from $2', channel.name, feed.name) : t('$1 added to $2', channel.name, feed.name));
          if (picker) draw();
          sync();
        });
        return row;
      });
      const add = button('jt-feed-pick', '', icon('plus'), kit.el('span', '', t('New feed…')));
      add.addEventListener('click', () => openDialog(null, [channel]));
      picker.replaceChildren(kit.el('div', 'jt-feed-picker-title', channel.name), ...rows, add);
    };
    draw();
    document.body.append(picker);
    const width = picker.offsetWidth;
    picker.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
    picker.style.top = `${Math.max(8, Math.min(rect.bottom + 4, innerHeight - picker.offsetHeight - 8))}px`;
  }

  // ---- Wiring ----

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('yt-navigate-finish', () => {
      // A new visit to the page starts on All.
      if (location.pathname !== lastPath) selected = '';
      lastPath = location.pathname;
      closePicker();
      schedule();
    });
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (picker && !e.composedPath().includes(picker)) closePicker();
      },
      true,
    );
    document.addEventListener('keydown', (e) => e.key === 'Escape' && closePicker(), true);
    store.load().then((data) => {
      feeds = data.list;
      loaded = true;
      schedule();
    });
    store.onChange((data) => {
      feeds = data.list;
      schedule();
    });
  }

  kit.onSettings((next) => {
    settings = next;
    if (active()) attach();
    else closePicker();
    if (observer) schedule();
  });

  const current = () => (active() ? (feeds.find((f) => f.id === selected) ?? null) : null);

  globalThis.JustTubeFeeds = Object.freeze({ openPicker, subscribed, enabled: active, current, keys: keysOf, channels: allSubscriptions, refresh: schedule });
})();
