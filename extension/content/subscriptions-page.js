/*
 * The subscribed channels page (/feed/channels): a channel can be left with its
 * ✕ button (Undo for a few seconds), and all of them at once from the bar on top,
 * after a question. The layout and what each card shows come from the "Channels
 * page" settings (subscriptions-page.css reads them as attributes on the page).
 *
 * The page's own cards are hidden and a light grid is drawn instead: YouTube's
 * are so heavy that a few hundred channels make the page crawl, and hidden they
 * no longer load more.
 *
 * YouTube gives no subscribe date, so the "Recently subscribed" order keeps its
 * own: the first time a channel is seen among the subscriptions.
 *
 * Channels are read with YouTube's own requests (JustTubeApi), so a channel's
 * ID is known even when its card shows only its handle.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const { api } = globalThis.JustTube;

  const SINCE = 'subsSince'; // channel ID → when first seen; 0: subscribed before this was kept.
  const CHECKED = 'subsSinceAt';
  const CHECK_EVERY = 12 * 60 * 60 * 1000;

  const PAGE = 'ytd-browse[page-subtype="subscriptions-channels"]:not([hidden])';
  const UNDO_MS = 5000;
  const BATCH = 50; // Channels per request.
  const CROSS = ['M6 6l12 12', 'M18 6 6 18'];
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' };
  const PEOPLE = ['M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M3 20a6 6 0 0 1 12 0', 'M16 9l5 5M21 9l-5 5'];

  let settings = { enabled: false };
  let attached = false;
  let queued = false;
  let channels = null; // Promise of { list, byHandle }, for this visit.
  let busy = false;
  let toast = null;
  let toastTimer = 0;
  let recent = false; // "Recently subscribed" is picked.
  let checkDue = true;
  const waiting = new Map(); // channel ID → { timer }: left, not yet sent.

  const on = () => settings.enabled && location.pathname === '/feed/channels' && !!document.querySelector(PAGE);

  /** Every value under `key`, anywhere in `node`, in page order. */
  function all(node, key, out = []) {
    if (node && typeof node === 'object') {
      if (key in node) out.push(node[key]);
      for (const value of Object.values(node)) all(value, key, out);
    }
    return out;
  }

  const textOf = (text) => text?.simpleText ?? text?.runs?.map((r) => r.text).join('') ?? '';

  /** A channel as the grid needs it. */
  const toChannel = (r) => ({
    id: r.channelId,
    title: textOf(r.title),
    handle: r.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl ?? '',
    avatar: r.thumbnail?.thumbnails?.at(-1)?.url ?? '',
    count: textOf(r.videoCountText), // YouTube has the two lines swapped.
    verified: !!r.ownerBadges?.length,
  });

  /** Every subscribed channel, read page by page. */
  async function readAll() {
    const api = globalThis.JustTubeApi;
    const list = [];
    let page = await api.post('browse', { browseId: 'FEchannels' });
    for (let i = 0; i < 50; i++) {
      list.push(...all(page, 'channelRenderer').map(toChannel));
      const next = all(all(page, 'continuationItemRenderer'), 'token')[0];
      if (!next) break;
      page = await api.post('browse', { continuation: next });
    }
    return { list };
  }

  /** Dates the channels not seen before, and gives all the dates. */
  async function record(list) {
    const stored = (await api.storage.local.get(SINCE))[SINCE] ?? {};
    if (!list.length) return stored;
    // The first time, or another account: these were subscribed at unknown times.
    const first = list.filter((c) => c.id in stored).length < list.length / 2;
    const fresh = list.filter((c) => !(c.id in stored));
    if (!fresh.length) return stored;
    for (const c of fresh) stored[c.id] = first ? 0 : Date.now();
    await api.storage.local.set({ [SINCE]: stored });
    return stored;
  }

  /** Left channels lose their date, so subscribing again counts as new. */
  async function forget(ids) {
    const stored = (await api.storage.local.get(SINCE))[SINCE];
    if (!stored) return;
    for (const id of ids) delete stored[id];
    await api.storage.local.set({ [SINCE]: stored });
  }

  /** Looks for new subscriptions twice a day, whichever page is open, so the dates stay close. */
  async function checkNew() {
    checkDue = false;
    try {
      if (!globalThis.JustTubeApi?.signedIn()) return;
      const at = (await api.storage.local.get(CHECKED))[CHECKED] ?? 0;
      if (Date.now() - at < CHECK_EVERY) return;
      await record((await readAll()).list);
      await api.storage.local.set({ [CHECKED]: Date.now() });
    } catch (err) {
      console.warn('[JustTube] new subscriptions not checked', err);
    }
  }

  /** The channels of this visit, read once. */
  function loadChannels() {
    channels ??= readAll()
      .then(async (found) => ({ ...found, since: await record(found.list) }))
      .catch((err) => {
        console.warn('[JustTube] channels not read', err);
        channels = null;
        return { list: [], since: {} };
      });
    return channels;
  }

  // ---- Messages ----

  function showToast(text, undo) {
    if (!toast) {
      toast = kit.el('div', 'jt-subs-toast');
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.replaceChildren(kit.el('span', '', text));
    if (undo) {
      const b = kit.el('button', '', t('Undo'));
      b.type = 'button';
      b.addEventListener('click', () => {
        toast.hidden = true;
        undo();
      });
      toast.append(b);
    }
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast && (toast.hidden = true), UNDO_MS);
  }

  /** The channels in the grid, without the ones being left. */
  function showCount() {
    const count = document.querySelector(`${PAGE} .jt-subs-total`);
    if (!count || !document.querySelector(`${PAGE} .jt-subs-grid`)) return;
    count.textContent = t('$1 channels', document.querySelectorAll(`${PAGE} .jt-subs-card:not([data-jt-leaving])`).length);
  }

  /** A channel's card, in the grid as it is now drawn. */
  const cardOf = (id) => document.querySelector(`.jt-subs-card[data-id="${CSS.escape(id)}"]`);

  // ---- One channel ----

  /** Sends the leaving of one channel now; a failure brings its card back. */
  async function send(id) {
    const left = waiting.get(id);
    if (!left) return;
    clearTimeout(left.timer);
    waiting.delete(id);
    try {
      await globalThis.JustTubeApi.post('subscription/unsubscribe', { channelIds: [id] });
      cardOf(id)?.remove();
      showCount();
      forget([id]);
      channels = null; // Read again when the grid is drawn next.
    } catch (err) {
      console.warn('[JustTube] unsubscribe failed', err);
      cardOf(id)?.removeAttribute('data-jt-leaving');
      showCount();
      showToast(t("Couldn't unsubscribe from $1", left.title));
    }
  }

  /** Hides the card now; the channel is left after the Undo time, unless Undo is pressed. */
  function leaveOne(card, channel) {
    if (waiting.has(channel.id)) return;
    card.dataset.jtLeaving = 'true';
    const timer = setTimeout(() => send(channel.id), UNDO_MS);
    waiting.set(channel.id, { timer, title: channel.title });
    showCount();
    showToast(t('Unsubscribed from $1', channel.title), () => {
      clearTimeout(timer);
      waiting.delete(channel.id);
      cardOf(channel.id)?.removeAttribute('data-jt-leaving');
      showCount();
    });
  }

  /** Leaving on the page is finished now, not dropped by the navigation. */
  function sendWaiting() {
    for (const id of [...waiting.keys()]) send(id);
  }

  // ---- All of them ----

  /** A question over the page: Cancel, or `yes` runs `run`. Escape cancels. */
  function ask(text, yes, run) {
    const box = kit.el('div', 'jt-subs-ask');
    const panel = kit.el('div', 'jt-subs-askbox');
    const row = kit.el('div', 'jt-subs-askrow');
    const no = kit.el('button', '', t('Cancel'));
    no.type = 'button';
    const go = kit.el('button', 'jt-subs-danger', yes);
    go.type = 'button';
    const close = () => {
      box.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    no.addEventListener('click', close);
    go.addEventListener('click', () => {
      close();
      run();
    });
    box.addEventListener('click', (e) => e.target === box && close());
    row.append(no, go);
    panel.append(kit.el('p', '', text), row);
    box.append(panel);
    document.addEventListener('keydown', onKey, true);
    document.body.append(box);
    no.focus();
  }

  async function leaveAll(button) {
    if (busy) return;
    busy = true;
    let list = [];
    try {
      list = (await loadChannels()).list;
    } finally {
      busy = false;
    }
    if (!list.length) return showToast(t('Nothing to unsubscribe from'));
    ask(t('$1 channels will be unsubscribed. To subscribe again you would need to do it for each one.', list.length), t('Unsubscribe from all'), () => runAll(button, list));
  }

  async function runAll(button, list) {
    busy = true;
    button.disabled = true;
    const label = button.querySelector('span');
    const cards = new Map([...document.querySelectorAll(`${PAGE} .jt-subs-card`)].map((card) => [card.dataset.id, card]));
    let done = 0;
    let failed = false;
    for (let i = 0; i < list.length; i += BATCH) {
      const part = list.slice(i, i + BATCH);
      label.textContent = t('Unsubscribing… $1 / $2', done, list.length);
      try {
        await globalThis.JustTubeApi.post('subscription/unsubscribe', { channelIds: part.map((c) => c.id) });
      } catch (err) {
        console.warn('[JustTube] unsubscribe all failed', err);
        failed = true;
        break;
      }
      for (const c of part) {
        cards.get(c.id)?.remove();
        done++;
      }
      showCount();
    }
    forget(list.slice(0, done).map((c) => c.id));
    busy = false;
    button.disabled = false;
    label.textContent = t('Unsubscribe from all');
    if (failed) showToast(t("Couldn't unsubscribe from $1 channels. $2 done.", list.length - done, done));
    else showToast(t('Unsubscribed from $1 channels', done));
    // The page lists the rest again, from YouTube, once the message has been read.
    if (!failed) setTimeout(() => location.reload(), 2000);
  }

  // ---- Making the page ----

  function addCross(card, channel) {
    const b = kit.el('button', 'jt-subs-x');
    b.type = 'button';
    b.title = t('Unsubscribe from this channel');
    b.setAttribute('aria-label', t('Unsubscribe from this channel'));
    b.append(kit.svg(CROSS, { size: 14, pathAttrs: LINE }));
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      leaveOne(card, channel);
    });
    card.append(b);
  }

  /** One row on top: the title, the filter, the count and "Unsubscribe from all". */
  function addBar() {
    const head = document.querySelector(`${PAGE} #page-header`);
    if (!head || head.querySelector('.jt-subs-bar')) return;
    const bar = kit.el('div', 'jt-subs-bar');
    const count = kit.el('span', 'jt-subs-total');
    const button = kit.el('button', 'jt-subs-all');
    button.type = 'button';
    button.append(kit.svg(PEOPLE, { size: 16, pathAttrs: LINE }), kit.el('span', '', t('Unsubscribe from all')));
    button.addEventListener('click', () => leaveAll(button));
    bar.append(count, button);
    head.append(bar);
    showCount();
  }

  /**
   * The filter chips sit beside the title (their own script keeps working).
   * YouTube draws new ones below after a sort, so the moved ones are replaced.
   */
  function liftChips() {
    const fresh = document.querySelector(`${PAGE} ytd-section-list-renderer chip-bar-view-model`);
    const head = document.querySelector(`${PAGE} #page-header`);
    if (!fresh || !head) return;
    for (const old of head.querySelectorAll('chip-bar-view-model')) old.remove();
    head.insertBefore(fresh, head.querySelector('.jt-subs-bar'));
  }

  // ---- Recently subscribed ----

  const chipButton = () => document.querySelector(`${PAGE} #page-header chip-bar-view-model button`);

  /** The chip reads what is picked; YouTube's own word comes back after. */
  function labelChip() {
    const label = chipButton()?.querySelector('.ytChipShapeText');
    if (!label) return;
    const wanted = recent ? t('Recently subscribed') : label.dataset.jtOwn;
    if (recent) label.dataset.jtOwn ??= label.textContent;
    if (wanted && label.textContent !== wanted) label.textContent = wanted;
    if (!recent) delete label.dataset.jtOwn;
  }

  function channelCard(channel) {
    const card = kit.el('div', 'jt-subs-card');
    card.dataset.id = channel.id;
    if (waiting.has(channel.id)) card.dataset.jtLeaving = 'true';
    const link = kit.el('a', 'channel-link');
    link.href = channel.handle || `/channel/${channel.id}`;
    const img = kit.el('img');
    img.alt = '';
    img.loading = 'lazy';
    img.src = channel.avatar;
    const name = kit.el('span', 'jt-subs-name', channel.title);
    if (channel.verified) name.append(kit.svg(['M5 12.5l4.5 4.5L19 7.5'], { size: 11, className: 'jt-subs-tick', pathAttrs: LINE }));
    link.append(img, name);
    if (channel.handle) link.append(kit.el('span', 'jt-subs-handle', decodeURIComponent(channel.handle.slice(1))));
    if (channel.count) link.append(kit.el('span', 'jt-subs-number', channel.count));
    card.append(link);
    addCross(card, channel);
    return card;
  }

  /** Every channel, in the order YouTube gives them, or newest first. */
  async function addGrid() {
    const host = document.querySelector(`${PAGE} ytd-section-list-renderer`);
    if (!host || host.querySelector('.jt-subs-own')) return;
    const own = kit.el('div', 'jt-subs-own');
    own.append(kit.el('p', 'jt-subs-note', t('Loading…')));
    host.append(own);
    const { list, since = {} } = await loadChannels();
    if (!list.length) return own.replaceChildren(kit.el('p', 'jt-subs-note', t('No channels to show. Reload the page to try again.')));
    const grid = kit.el('div', 'jt-subs-grid');
    const sorted = recent ? [...list].sort((a, b) => (since[b.id] || 0) - (since[a.id] || 0)) : list;
    grid.append(...sorted.map(channelCard));
    own.replaceChildren(grid);
    showCount();
    if (recent && !list.some((c) => since[c.id])) own.prepend(kit.el('p', 'jt-subs-note', t('Dates are recorded for subscriptions made from now on.')));
  }

  /** Draws the grid again, reading the channels afresh if asked. */
  function redraw(read) {
    if (read) channels = null;
    document.querySelector('.jt-subs-own')?.remove();
    schedule();
  }

  function setRecent(value) {
    recent = value;
    labelChip();
    redraw(false);
  }

  /** YouTube fetched the list again (subs-data.js): draw it in that order. */
  async function onFetched(e) {
    if (!on()) return;
    const list = JSON.parse(e.detail).map(toChannel);
    const known = (await loadChannels()).list.length;
    // A reply holding only part of the list is read whole instead.
    if (list.length < known) return redraw(true);
    channels = record(list).then((since) => ({ list, since }));
    redraw(false);
  }

  /** Our choice at the end of YouTube's sort menu, once the menu is open. */
  function addOption(button, tries = 0) {
    const item = [...document.querySelectorAll('tp-yt-iron-dropdown yt-list-view-model[role="menu"]')].find((list) => list.getBoundingClientRect().height > 0);
    if (!item) {
      if (tries < 20) setTimeout(() => addOption(button, tries + 1), 50);
      return;
    }
    if (item.querySelector('.jt-subs-option')) return;
    const option = kit.el('button', 'jt-subs-option', t('Recently subscribed'));
    option.type = 'button';
    option.setAttribute('role', 'menuitem');
    option.addEventListener('click', (e) => {
      e.stopPropagation();
      setRecent(true);
      kit.closeMenu(item, button);
    });
    item.append(option);
    kit.refitMenu(item);
  }

  function onClick(e) {
    if (!on() || !(e.target instanceof Element)) return;
    const button = chipButton();
    if (button && button.contains(e.target)) return addOption(button);
    if (e.target.closest('.jt-subs-option')) return;
    // One of YouTube's own orders: our choice leaves it.
    if (recent && e.target.closest('tp-yt-iron-dropdown yt-list-view-model')?.querySelector('.jt-subs-option')) setRecent(false);
    for (const option of document.querySelectorAll('.jt-subs-option')) option.remove();
  }

  /** The settings the page's CSS reads, as attributes on the page. */
  function applyLayout() {
    const root = document.documentElement;
    root.dataset.jtSubsCols = settings.subsColumns ?? '8';
    root.dataset.jtSubsAvatar = settings.subsAvatar ?? '52';
    kit.setFlag(root, 'data-jt-subs-nohandle', !settings.subsHandle);
    kit.setFlag(root, 'data-jt-subs-count', !!settings.subsCount);
    kit.setFlag(root, 'data-jt-subs-always', !!settings.subsAlways);
    kit.setFlag(root, 'data-jt-subs-nobulk', !settings.subsBulk);
    kit.setFlag(root, 'data-jt-subs-own', !!settings.enabled); // subs-data.js reads it too.
  }

  function ensure() {
    queued = false;
    if (!on()) return;
    loadChannels();
    addBar();
    liftChips();
    labelChip();
    addGrid();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(ensure, 150);
  }

  function attach() {
    if (attached) return;
    attached = true;
    // The page isn't built yet when the script starts (document_start), so the whole document is watched.
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('click', onClick, true);
    document.addEventListener('justtube:channels', onFetched);
    document.addEventListener('yt-navigate-start', () => {
      sendWaiting();
      recent = false;
      document.querySelector('.jt-subs-own')?.remove();
    });
    document.addEventListener('yt-navigate-finish', () => {
      channels = null;
      schedule();
    });
  }

  kit.onSettings((next) => {
    settings = next;
    applyLayout();
    if (next.enabled) attach();
    // A while after the page opens, so it doesn't wait for this.
    if (next.enabled && checkDue) {
      checkDue = false;
      setTimeout(checkNew, 15000);
    }
    schedule();
  });
})();
