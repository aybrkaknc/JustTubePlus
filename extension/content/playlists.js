/*
 * The playlist window: on the Playlists page, on a channel's pages and in search
 * results, a click on a list opens its videos
 * in a grid over the page, without opening the list. From there: play (in a
 * Glance window, arrows go through the list), download, remove, move to another
 * list, reorder by dragging, sort by date added, rename, change who can see it.
 *
 * The link to the full list page, and Ctrl/Shift/middle click, work as before.
 * Removing and moving are sent after a few seconds, so Undo costs nothing.
 *
 * Exposes globalThis.JustTubePlaylists.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const LIST_ID = /^((PL|OL|UU|FL)[\w-]{10,64}|WL|LL)$/; // Not Mixes.
  const UNDO_MS = 5000;
  const ASK_ABOVE = 10; // More downloads than this are asked about first.
  const SHUFFLE = 'jtShuffle';
  const LIST_CARDS = 'yt-lockup-view-model, ytd-grid-playlist-renderer, ytd-playlist-renderer';

  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    close: ['M6 6l12 12', 'M18 6 6 18'],
    open: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'],
    pencil: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
    play: ['M8 5.5v13l11-6.5z'],
    shuffle: ['M4 7h3.5c5 0 4 10 9 10H20', 'M4 17h3.5c1.7 0 2.7-1.1 3.6-2.6', 'M13.4 9.6C14.2 8.1 15.2 7 16.5 7H20', 'M17.5 4.5 20 7l-2.5 2.5', 'M17.5 14.5 20 17l-2.5 2.5'],
    download: ['M12 4v11', 'M7.5 10.5 12 15l4.5-4.5', 'M5 20h14'],
    trash: ['M5 7h14', 'M10 4h4', 'M7 7l1 13h8l1-13'],
    search: ['M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'M15.5 15.5 20 20'],
    select: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M8 12l3 3 5-6'],
    clean: ['M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8z', 'M18 16v4', 'M16 18h4'],
    sort: ['M8 5v14', 'M5 8l3-3 3 3', 'M16 19V5', 'M13 16l3 3 3-3'],
    move: ['M4 7a1 1 0 0 1 1-1h5l2 2h7a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M9 13.5h6', 'M12.5 11l2.5 2.5-2.5 2.5'],
    check: ['M5 12.5l4.5 4.5L19 7'],
    down: ['M7 10l5 5 5-5'],
    hidden: ['M4 4l16 16', 'M9.5 5.5A9 9 0 0 1 21 12a12 12 0 0 1-2.2 2.9', 'M6.5 7.5A12 12 0 0 0 3 12c1.8 3.7 5 6.5 9 6.5 1.3 0 2.5-.3 3.6-.8'],
    list: ['M4 7h12', 'M4 12h12', 'M4 17h8', 'M18 14v6l4-3z'],
  };

  let settings = { enabled: false };
  let attached = false;
  let ui = null;
  let open = null; // The list shown: see load().
  let generation = 0; // Stops the loading of a window that was closed.

  const data = () => globalThis.JustTubePlaylistData;
  const icon = (name, size = 16) => kit.svg(ICONS[name], { size, pathAttrs: LINE });
  const on = () => settings.enabled && settings.playlistGlance;
  const canRemove = () => !!open?.list && (open.list.editable || open.id === 'LL');
  const canDrag = () => !!open?.list && open.list.canReorder && open.list.order === 0 && !open.query;
  const canDownload = () => !!globalThis.JustTubeDownload?.enabled();

  function button(label, className, onClick, glyph) {
    const b = kit.el('button', className);
    b.type = 'button';
    if (glyph) b.append(icon(glyph));
    if (label) b.append(kit.el('span', '', label));
    b.addEventListener('click', onClick);
    return b;
  }

  function iconButton(glyph, label, onClick, className = '') {
    const b = button('', `jt-pl-icon ${className}`.trim(), onClick, glyph);
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  }

  // ---- Building the window ----

  function build() {
    const root = kit.el('div', 'jt-pl');
    const scrim = kit.el('div', 'jt-pl-scrim');
    const panel = kit.el('div', 'jt-pl-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;

    const head = kit.el('div', 'jt-pl-head');
    const cover = kit.el('div', 'jt-pl-cover');
    const info = kit.el('div', 'jt-pl-info');
    const top = kit.el('div', 'jt-pl-top');
    const titleBox = kit.el('div', 'jt-pl-titlebox');
    const page = iconButton('open', t('Open the playlist page'), () => location.assign(`/playlist?list=${open.id}`));
    top.append(titleBox, page, iconButton('close', t('Close'), close));
    const meta = kit.el('div', 'jt-pl-meta');
    const privacy = button('', 'jt-pl-chip', (e) => menu(e, privacy, privacyItems()));
    const summary = kit.el('span');
    meta.append(privacy, summary);
    const actions = kit.el('div', 'jt-pl-actions');
    const playAll = button(t('Play all'), 'jt-pl-btn jt-pl-main', () => play(false), 'play');
    const shuffle = button(t('Shuffle'), 'jt-pl-btn', () => play(true), 'shuffle');
    const downloadAll = button(t('Download all'), 'jt-pl-btn', () => download(open.list.videos), 'download');
    actions.append(playAll, shuffle, downloadAll);
    info.append(top, meta, actions);
    head.append(cover, info);

    const bar = kit.el('div', 'jt-pl-bar');
    const search = kit.el('label', 'jt-pl-search');
    const input = document.createElement('input');
    input.type = 'search';
    input.placeholder = t('Search this list by title or channel');
    input.setAttribute('aria-label', t('Search this list'));
    input.addEventListener('input', () => {
      open.query = input.value;
      grid.scrollTop = 0;
      draw();
    });
    search.append(icon('search'), input);
    const selectMode = button(t('Select'), 'jt-pl-btn', () => {
      open.selecting = !open.selecting;
      if (!open.selecting) open.selected.clear();
      draw();
    }, 'select');
    const clean = button(t('Clear watched'), 'jt-pl-btn', cleanUp, 'clean');
    clean.title = t('Removes the watched videos from the list');
    const sort = button('', 'jt-pl-btn', (e) => menu(e, sort, sortItems()), 'sort');
    const sortLabel = kit.el('span');
    sort.append(sortLabel, icon('down'));
    const removeAll = button(t('Remove all'), 'jt-pl-btn jt-pl-danger', () => {
      flush(); // What was being removed one by one goes first.
      globalThis.JustTubePlaylistEmpty.ask(open.id, open.list.title, open.list.videos);
    }, 'trash');
    bar.append(search, selectMode, clean, sort, removeAll);

    const grid = kit.el('div', 'jt-pl-grid');

    const selbar = kit.el('div', 'jt-pl-selbar');
    const count = kit.el('strong');
    const selectAll = button(t('Select all'), 'jt-pl-btn', () => {
      for (const v of visible()) open.selected.add(v);
      draw();
    });
    const get = button(t('Download'), 'jt-pl-btn', () => download(chosen()), 'download');
    const move = button(t('Move'), 'jt-pl-btn', (e) => moveMenu(e, move), 'move');
    const drop = button(t('Remove'), 'jt-pl-btn jt-pl-danger', () => removeVideos(chosen()), 'trash');
    const done = iconButton('close', t('End selection'), () => {
      open.selected.clear();
      open.selecting = false;
      draw();
    });
    selbar.append(count, selectAll, kit.el('span', 'jt-pl-space'), get, move, drop, done);

    const toast = kit.el('div', 'jt-pl-toast');
    toast.setAttribute('role', 'status');
    toast.hidden = true;
    const ask = kit.el('div', 'jt-pl-ask');
    ask.hidden = true;

    panel.append(head, bar, grid, selbar, toast, ask);
    root.append(scrim, panel);
    document.body.append(root);
    scrim.addEventListener('click', close);
    panel.addEventListener('click', closeMenus);
    // Typing and keys in here are not YouTube's shortcuts.
    root.addEventListener('keydown', (e) => e.stopPropagation());
    ui = { root, panel, cover, titleBox, privacy, summary, playAll, shuffle, downloadAll, input, search, selectMode, clean, sort, sortLabel, removeAll, grid, selbar, count, get, move, drop, toast, ask, toastTimer: 0 };
  }

  // ---- What is shown ----

  const fold = (text) => text.toLocaleLowerCase('tr');

  /** The videos the search leaves. */
  function visible() {
    const query = fold(open.query.trim());
    const videos = open.list?.videos ?? [];
    return query ? videos.filter((v) => fold(`${v.title} ${v.channel}`).includes(query)) : videos;
  }

  const chosen = () => open.list.videos.filter((v) => open.selected.has(v));

  function watched(video) {
    const entry = globalThis.JustTubeHistory?.get(video.id);
    return entry?.watched === 1 || (entry?.watched !== -1 && video.percent >= 50);
  }

  function duration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return hours ? t('$1 h $2 min', hours, minutes) : t('$1 min', minutes);
  }

  const ORDER_NAMES = () => [t('Manual order'), t('Newest added'), t('Oldest added')];
  const PRIVACY_NAMES = () => ({ PRIVATE: t('Private'), UNLISTED: t('Unlisted'), PUBLIC: t('Public') });

  /** One card, made once per video and kept. */
  function cardOf(video) {
    if (video.el) return video.el;
    const card = kit.el('div', 'jt-pl-card');
    card.tabIndex = 0;
    const thumb = kit.el('div', 'jt-pl-thumb');
    if (video.playable) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = '';
      img.draggable = false;
      img.src = `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
      thumb.append(img);
      if (video.length) thumb.append(kit.el('span', 'jt-pl-length', video.length));
    } else {
      thumb.append(icon('hidden', 22));
    }
    const check = kit.el('span', 'jt-pl-check');
    check.append(icon('check', 14));
    const tools = kit.el('div', 'jt-pl-tools');
    const title = video.playable ? video.title : t('Deleted or private video');
    const meta = kit.el('div', 'jt-pl-by');
    const number = kit.el('span');
    meta.append(number);
    if (video.playable && video.channelPath) {
      const link = kit.el('a', '', video.channel);
      link.href = video.channelPath;
      link.tabIndex = -1;
      meta.append(link);
    } else if (video.playable && video.channel) {
      meta.append(kit.el('span', '', video.channel));
    }
    // Where "Open page" in the Glance window goes.
    const page = kit.el('a');
    page.href = `/watch?v=${video.id}&list=${open.id}`;
    page.hidden = true;
    // YouTube doesn't route a link of ours, so it is opened here.
    page.addEventListener('click', (e) => {
      e.preventDefault();
      location.assign(page.href);
    });
    card.append(thumb, check, tools, kit.el('h3', '', title), meta, page);
    card.addEventListener('click', (e) => onCard(e, video));
    card.addEventListener('keydown', (e) => onCardKey(e, video));
    card.addEventListener('dragstart', (e) => {
      open.drag = video;
      card.dataset.drag = 'true';
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', video.id);
    });
    card.addEventListener('dragend', () => {
      delete card.dataset.drag;
      open.drag = null;
    });
    card.addEventListener('dragover', (e) => {
      if (!open.drag) return;
      e.preventDefault();
      card.dataset.over = 'true';
    });
    card.addEventListener('dragleave', () => delete card.dataset.over);
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      delete card.dataset.over;
      if (open.drag && open.drag !== video) dropOn(open.drag, video);
    });
    video.el = card;
    video.parts = { number, tools, thumb, mark: '' };
    return card;
  }

  /** The same mark as on the site's thumbnails: darkened and "Watched", or how far it got. */
  function paintMark(video) {
    if (!video.playable) return;
    const entry = globalThis.JustTubeHistory?.get(video.id);
    const seen = settings.markWatched && watched(video);
    const own = entry?.duration ? (entry.position / entry.duration) * 100 : 0;
    const part = settings.markWatched && !(entry?.watched === -1 && !own) ? Math.min(100, Math.round(own || video.percent)) : 0;
    const signature = `${seen}|${part}`;
    if (video.parts.mark === signature) return;
    video.parts.mark = signature;
    video.parts.thumb.querySelector('.jt-mark')?.remove();
    if (!seen && part < 2) return;
    const mark = kit.el('div', seen ? 'jt-mark jt-mark-watched' : 'jt-mark');
    if (seen) mark.append(kit.el('span', 'jt-mark-label', t('Watched')));
    if (part >= 2) {
      const line = kit.el('i', 'jt-mark-bar');
      line.style.width = `${part}%`;
      mark.append(line);
    }
    video.parts.thumb.append(mark);
  }

  /** Watched in the Glance window or elsewhere: the marks follow, the grid stays. */
  function repaintMarks() {
    for (const video of open?.list?.videos ?? []) if (video.el) paintMark(video);
  }

  function cardTools(video) {
    const list = [];
    if (video.playable && canDownload()) list.push(iconButton('download', t('Download'), () => download([video])));
    if (canRemove()) list.push(iconButton('trash', t('Remove from list'), () => removeVideos([video])));
    return list;
  }

  function draw() {
    if (!open) return;
    const { list, selected } = open;
    const videos = visible();
    const selecting = open.selecting || selected.size > 0;

    drawTitle();
    ui.privacy.hidden = !list?.privacy || !list.editable;
    if (list?.privacy) ui.privacy.replaceChildren(kit.el('span', '', PRIVACY_NAMES()[list.privacy]), icon('down', 14));
    if (list) {
      const seconds = list.videos.reduce((sum, v) => sum + (v.seconds ?? 0), 0);
      const parts = [t('$1 videos', list.videos.length) + (list.done ? '' : '…'), duration(seconds)];
      if (open.query) parts.push(t('$1 matches', videos.length));
      else if (canDrag()) parts.push(t('drag to reorder'));
      ui.summary.textContent = parts.join(' · ');
      const first = list.videos.find((v) => v.playable);
      // Once the first video has changed, the card on the page follows it.
      if (list.done && first) {
        open.firstId ??= first.id;
        open.newCover ||= first.id !== open.firstId;
        if (open.newCover) setCover(open.id, first.id);
      } else if (list.done && open.firstId) {
        open.newCover = true;
        setCover(open.id, null);
      }
      if (first && ui.cover.dataset.id !== first.id) {
        ui.cover.dataset.id = first.id;
        const img = document.createElement('img');
        img.alt = '';
        img.src = `https://i.ytimg.com/vi/${first.id}/mqdefault.jpg`;
        ui.cover.replaceChildren(img);
      }
    } else {
      ui.summary.textContent = '';
    }

    const any = !!list?.videos.some((v) => v.playable);
    ui.playAll.disabled = ui.shuffle.disabled = !any;
    ui.downloadAll.hidden = !canDownload();
    ui.downloadAll.disabled = !any || !list.done;
    ui.sort.hidden = !(list?.canSort && list.editable);
    if (list) ui.sortLabel.textContent = ORDER_NAMES()[list.order] ?? list.orderName;
    ui.clean.hidden = !canRemove();
    ui.clean.disabled = !list?.done;
    // Not in Liked videos: there every like would be taken back.
    // Liked videos isn't "editable": there it takes the likes back.
    const liked = open.id === 'LL';
    ui.removeAll.hidden = !(list?.editable || (liked && list));
    ui.removeAll.lastChild.textContent = liked ? t('Remove all likes') : t('Remove all');
    ui.removeAll.title = liked ? t('Takes back your like on every video') : t('Removes every video from the list');
    ui.removeAll.disabled = !list?.done || !list.videos.length;
    ui.selectMode.hidden = !(canRemove() || canDownload());

    ui.grid.dataset.selecting = String(selecting);
    const drag = canDrag();
    const scroll = ui.grid.scrollTop;
    const nodes = videos.map((video) => {
      const card = cardOf(video);
      card.draggable = drag;
      card.dataset.selected = String(selected.has(video));
      video.parts.number.textContent = String(list.videos.indexOf(video) + 1);
      video.parts.tools.replaceChildren(...cardTools(video));
      paintMark(video);
      return card;
    });
    if (!nodes.length) {
      const empty = !list ? (open.failed ? t("Couldn't load this list") : t('Loading…')) : open.query ? t('No matching videos') : list.done ? t('No videos in this list') : t('Loading…');
      nodes.push(kit.el('div', 'jt-pl-empty', empty));
    }
    ui.grid.replaceChildren(...nodes);
    ui.grid.scrollTop = scroll;

    ui.selbar.hidden = !selecting;
    ui.count.textContent = t('$1 selected', selected.size);
    ui.get.hidden = !canDownload();
    ui.move.hidden = !(list?.editable && open.id !== 'LL');
    ui.drop.hidden = !canRemove();
    ui.get.disabled = ui.move.disabled = ui.drop.disabled = !selected.size;
    ui.panel.dataset.selecting = String(selecting);
  }

  /** The title, with the rename pencil; left alone while it is being typed. */
  function drawTitle() {
    if (ui.titleBox.querySelector('input')) return;
    const title = kit.el('h2', 'jt-pl-title', open.list?.title ?? open.title);
    ui.panel.setAttribute('aria-label', title.textContent);
    if (open.list?.editable && open.list.privacy) title.append(iconButton('pencil', t('Rename'), editTitle));
    ui.titleBox.replaceChildren(title);
  }

  function editTitle() {
    const input = document.createElement('input');
    input.className = 'jt-pl-rename';
    input.value = open.list.title;
    input.maxLength = 150;
    input.setAttribute('aria-label', t('Playlist name'));
    let finished = false;
    const finish = (save) => {
      if (finished) return;
      finished = true;
      const name = input.value.trim();
      input.remove();
      if (save && name && name !== open.list.title) rename(name);
      else drawTitle();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    ui.titleBox.replaceChildren(input);
    input.focus();
    input.select();
  }

  // ---- Small parts: toast, question, menu ----

  function toast(text, undo) {
    ui.toast.replaceChildren(kit.el('span', '', text));
    if (undo) {
      ui.toast.append(button(t('Undo'), 'jt-pl-undo', () => {
        ui.toast.hidden = true;
        undo();
      }));
    }
    ui.toast.hidden = false;
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => ui && (ui.toast.hidden = true), UNDO_MS);
  }

  function confirmBox(text, yes, danger, run) {
    const box = kit.el('div', 'jt-pl-box');
    const row = kit.el('div', 'jt-pl-actions');
    const no = button(t('Cancel'), 'jt-pl-btn', () => (ui.ask.hidden = true));
    row.append(no, button(yes, `jt-pl-btn ${danger ? 'jt-pl-danger' : 'jt-pl-main'}`, () => {
      ui.ask.hidden = true;
      run();
    }));
    box.append(kit.el('p', '', text), row);
    ui.ask.replaceChildren(box);
    ui.ask.hidden = false;
    no.focus();
  }

  function closeMenus() {
    const had = !!ui?.panel.querySelector('.jt-pl-menu');
    ui?.panel.querySelectorAll('.jt-pl-menu').forEach((m) => m.remove());
    return had;
  }

  /** `items`: [{ label, checked, run }]. */
  function menu(e, anchor, items) {
    e.stopPropagation();
    const was = ui.panel.querySelector('.jt-pl-menu')?.anchor === anchor;
    closeMenus();
    if (was || !items.length) return;
    const box = kit.el('div', 'jt-pl-menu');
    box.setAttribute('role', 'menu');
    box.anchor = anchor;
    for (const item of items) {
      const b = button(item.label, '', () => {
        box.remove();
        item.run();
      });
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(!!item.checked));
      box.append(b);
    }
    box.addEventListener('click', (event) => event.stopPropagation());
    ui.panel.append(box);
    // Under its button, or above it when there is no room below; inside the window.
    const panel = ui.panel.getBoundingClientRect();
    const from = anchor.getBoundingClientRect();
    const below = panel.bottom - from.bottom - 14;
    const up = below < box.offsetHeight && from.top - panel.top > below;
    box.style.maxHeight = `${Math.max(120, (up ? from.top - panel.top : below) - 8)}px`;
    box.style.left = `${Math.max(8, Math.min(from.left - panel.left, panel.width - box.offsetWidth - 8))}px`;
    box.style.top = `${up ? from.top - panel.top - box.offsetHeight - 6 : from.bottom - panel.top + 6}px`;
    box.querySelector('button')?.focus();
  }

  const privacyItems = () => Object.entries(PRIVACY_NAMES()).map(([value, label]) => ({ label, checked: open.list.privacy === value, run: () => setPrivacy(value) }));
  const sortItems = () => ORDER_NAMES().map((label, order) => ({ label, checked: open.list.order === order, run: () => setOrder(order) }));

  // ---- Changes ----

  // One request after another, so they reach YouTube in the order made.
  let chain = Promise.resolve();

  /** Sends a change; on failure `revert` puts the window back and it says so. */
  function send(run, revert) {
    const mine = generation;
    chain = chain.then(run).catch((err) => {
      console.warn('[JustTube] playlist change failed', err);
      if (mine !== generation || !ui) return;
      revert?.();
      draw();
      toast(t("Couldn't change the list. Nothing was saved."));
    });
    return chain;
  }

  // A removal or a move waits here while Undo is offered.
  let pending = null; // { run, timer }

  function flush() {
    if (!pending) return;
    clearTimeout(pending.timer);
    const { run } = pending;
    pending = null;
    run();
  }

  /** YouTube's own cards of list `id`, on the page behind the window. */
  const listCards = (id) =>
    [...document.querySelectorAll(LIST_CARDS)].filter((card) => {
      const link = card.querySelector('a[href*="list="]');
      return link && new URL(link.href).searchParams.get('list') === id;
    });

  /** The card's picture is its first video's; a picture of your own is left alone. */
  function setCover(id, videoId) {
    // Without a video: YouTube's own empty picture.
    const url = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : 'https://i.ytimg.com/img/no_thumbnail.jpg';
    for (const card of listCards(id)) {
      for (const img of card.querySelectorAll('img[src*="/vi"], img[src*="no_thumbnail"]')) {
        if (!videoId || !img.src.includes(`/${videoId}/`)) img.src = url;
      }
    }
  }

  /** YouTube doesn't redraw its list card, so the number on it is changed here. */
  function recount(id, delta) {
    for (const card of listCards(id)) {
      // "11 video", "1.234 videos": only the number changes.
      for (const badge of card.querySelectorAll('badge-shape div, ytd-thumbnail-overlay-side-panel-renderer yt-formatted-string')) {
        badge.textContent = badge.textContent.replace(/\d[\d.,]*/, (n) => Math.max(0, Number(n.replace(/[.,]/g, '')) + delta).toLocaleString(document.documentElement.lang || undefined));
      }
    }
  }

  /** Tells the page behind (watch-later.js hides its own cards). */
  const announce = (list, videos, removed) => document.dispatchEvent(new CustomEvent('justtube:playlist-changed', { detail: { list, ids: videos.map((v) => v.id), removed } }));

  /** Takes `videos` out of the window now and out of YouTube after the Undo time. */
  function takeOut(videos, message, run) {
    flush();
    const { id, list, selected } = open;
    const before = [...list.videos];
    const restore = () => {
      list.videos = before;
      announce(id, videos, false);
      draw();
    };
    list.videos = list.videos.filter((v) => !videos.includes(v));
    announce(id, videos, true);
    for (const v of videos) selected.delete(v);
    if (!selected.size) open.selecting = false;
    recount(id, -videos.length);
    draw();
    // Even with the window gone, a failed request gives the card its number back.
    const sent = () =>
      run().catch((err) => {
        recount(id, videos.length);
        throw err;
      });
    const mine = { run: () => send(sent, restore) };
    mine.timer = setTimeout(() => pending === mine && flush(), UNDO_MS);
    pending = mine;
    toast(message, () => {
      if (pending !== mine) return;
      clearTimeout(mine.timer);
      pending = null;
      recount(id, videos.length);
      restore();
    });
  }

  function removeVideos(videos) {
    if (!videos.length) return;
    const id = open.id;
    const go = () => takeOut(videos, t('Removed $1 videos from the list', videos.length), () => data().remove(id, videos));
    if (videos.length === 1) go();
    else confirmBox(t('Remove $1 videos from this list?', videos.length), t('Remove'), true, go);
  }

  async function moveMenu(e, anchor) {
    e.stopPropagation();
    if (ui.panel.querySelector('.jt-pl-menu')?.anchor === anchor) {
      closeMenus();
      return;
    }
    const id = open.id;
    const videos = chosen().filter((v) => v.playable);
    if (!videos.length) return;
    let lists;
    try {
      lists = await data().targets(videos[0].id);
    } catch (err) {
      console.warn('[JustTube] playlists not readable', err);
      toast(t("Couldn't load your playlists"));
      return;
    }
    if (open?.id !== id) return;
    const items = lists.filter((l) => l.id !== id).map((l) => ({
      label: l.title,
      run: () => confirmBox(t('Move $1 videos to "$2"?', videos.length, l.title), t('Move'), false, () => {
        // Added first: only what arrived is taken out here.
        takeOut(videos, t('Moved $1 videos to "$2"', videos.length, l.title), async () => {
          recount(l.id, await data().add(l.id, videos));
          await data().remove(id, videos);
        });
      }),
    }));
    menu({ stopPropagation() {} }, anchor, items);
  }

  function dropOn(video, target) {
    flush();
    const { id, list } = open;
    const videos = list.videos;
    const from = videos.indexOf(video);
    const to = videos.indexOf(target);
    if (from < 0 || to < 0 || !canDrag()) return;
    const oldBefore = videos[from - 1] ?? null;
    const before = [...videos];
    videos.splice(from, 1);
    videos.splice(to, 0, video);
    const newBefore = videos[to - 1] ?? null;
    const restore = () => (list.videos = [...before]);
    draw();
    send(() => data().move(id, video, newBefore), restore);
    toast(t('Order saved'), () => {
      restore();
      draw();
      send(() => data().move(id, video, oldBefore));
    });
  }

  function rename(name) {
    const { id, list } = open;
    const old = list.title;
    const set = (value) => {
      list.title = value;
      drawTitle();
    };
    set(name);
    send(() => data().rename(id, name), () => (list.title = old));
    toast(t('Name saved'), () => {
      set(old);
      send(() => data().rename(id, old), () => (list.title = name));
    });
  }

  function setPrivacy(value) {
    const { id, list } = open;
    const old = list.privacy;
    if (value === old) return;
    list.privacy = value;
    draw();
    send(() => data().setPrivacy(id, value), () => (list.privacy = old));
    toast(t('Visibility: $1', PRIVACY_NAMES()[value]), () => {
      list.privacy = old;
      draw();
      send(() => data().setPrivacy(id, old), () => (list.privacy = value));
    });
  }

  /** YouTube sorts the list itself, so it is read again afterwards. */
  async function setOrder(order) {
    const { id, list } = open;
    if (order === list.order) return;
    flush();
    const mine = generation;
    await send(async () => {
      await data().setOrder(id, order);
      // The new order takes a moment to show.
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });
    if (mine === generation) load();
  }

  /** Takes the watched videos off the list, after a question. */
  function cleanUp() {
    open.query = '';
    ui.input.value = '';
    open.selected.clear();
    open.selecting = false;
    draw();
    const seen = open.list.videos.filter((v) => v.playable && watched(v));
    const id = open.id;
    if (!seen.length) toast(t('Nothing to clean up'));
    else confirmBox(t('Remove $1 watched videos from this list?', seen.length), t('Remove'), true, () => takeOut(seen, t('Removed $1 videos from the list', seen.length), () => data().remove(id, seen)));
  }

  // ---- Playing and downloading ----

  function play(shuffled) {
    const videos = open.list.videos.filter((v) => v.playable);
    if (!videos.length) return;
    flush();
    const video = videos[shuffled ? Math.floor(Math.random() * videos.length) : 0];
    if (shuffled) sessionStorage.setItem(SHUFFLE, open.id);
    const url = `/watch?v=${video.id}&list=${open.id}`;
    // Whatever was waiting to be sent goes first.
    chain.then(() => location.assign(url));
  }

  /** On the video page after "Shuffle": presses YouTube's shuffle button. */
  function shuffleOnPage() {
    const id = sessionStorage.getItem(SHUFFLE);
    if (!id || new URLSearchParams(location.search).get('list') !== id) return;
    let tries = 0;
    const timer = setInterval(() => {
      const b = document.querySelector('ytd-watch-flexy ytd-playlist-panel-renderer #playlist-action-menu ytd-toggle-button-renderer button');
      if (b) {
        sessionStorage.removeItem(SHUFFLE);
        if (b.getAttribute('aria-pressed') !== 'true') b.click();
      }
      if (b || ++tries > 60) clearInterval(timer);
    }, 250);
  }

  /** A video as the Glance window expects a card. */
  const asCard = (video) => ({ card: cardOf(video), link: cardOf(video).lastElementChild, id: video.id, seconds: video.seconds, title: video.title, channel: video.channel, length: video.length });

  function playInGlance(video) {
    const { id, list } = open;
    // A pinned video stays after this window is closed: it keeps the last list.
    let last = [];
    const source = () => {
      if (open?.id === id && open.list) last = visible().filter((v) => v.playable).map(asCard);
      return last;
    };
    source();
    const back = (videoId) => {
      if (open?.id !== id) openList(id, list.title);
      showCard(videoId);
    };
    if (globalThis.JustTubeGlance) globalThis.JustTubeGlance.open(asCard(video), source, list.title, back);
    else location.assign(`/watch?v=${video.id}&list=${open.id}`);
  }

  /** Scrolls to a video's card and focuses it, once the list has it. */
  function showCard(videoId) {
    let tries = 0;
    const timer = setInterval(() => {
      const card = open?.list?.done ? open.list.videos.find((v) => v.id === videoId)?.el : null;
      if (card?.isConnected) {
        card.scrollIntoView({ block: 'nearest' });
        card.focus({ preventScroll: true });
      }
      if (card?.isConnected || !open || ++tries > 40) clearInterval(timer);
    }, 150);
  }

  async function download(videos) {
    const list = videos.filter((v) => v.playable);
    const tool = globalThis.JustTubeDownload;
    if (!list.length || !tool) return;
    const run = async () => {
      if (!(await tool.ready())) {
        toast(t('Set up the download helper first: use Download on a video page.'));
        return;
      }
      for (const video of list) tool.start(video.id, video.title);
      toast(t('$1 videos added to downloads', list.length));
    };
    if (list.length > ASK_ABOVE) confirmBox(t('$1 videos will be downloaded. Continue?', list.length), t('Download'), false, run);
    else run();
  }

  // ---- Clicks and keys ----

  function toggle(video, range) {
    const videos = visible();
    const from = videos.indexOf(open.last);
    const to = videos.indexOf(video);
    if (range && from >= 0) {
      for (const v of videos.slice(Math.min(from, to), Math.max(from, to) + 1)) open.selected.add(v);
    } else if (!open.selected.delete(video)) {
      open.selected.add(video);
    }
    open.last = video;
    draw();
  }

  function onCard(e, video) {
    // The channel link stays a link; the card tools have their own clicks.
    if (e.target.closest('a[href], .jt-pl-tools')) return;
    if (e.target.closest('.jt-pl-check') || open.selecting || open.selected.size || e.shiftKey) toggle(video, e.shiftKey);
    else if (video.playable) playInGlance(video);
  }

  function onCardKey(e, video) {
    if (e.target !== e.currentTarget) return;
    if (e.key === ' ') toggle(video, e.shiftKey);
    else if (e.key === 'Enter' && video.playable) playInGlance(video);
    else return;
    e.preventDefault();
  }

  /** Esc: the question, then the menu, then the selection, then the window. */
  function onKeyDown(e) {
    if (!open) return;
    // The Glance window in front has its own keys.
    if (globalThis.JustTubeGlance?.state() !== 'idle') return;
    if (e.target instanceof Element && e.target.closest('.jt-pl-rename')) return;
    if (e.key === 'Escape') {
      if (!ui.ask.hidden) ui.ask.hidden = true;
      else if (closeMenus()) {
      } else if (open.selecting || open.selected.size) {
        open.selected.clear();
        open.selecting = false;
        draw();
      } else close();
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === 'Tab') {
      const stops = [...ui.panel.querySelectorAll('button:not([hidden]):not([disabled]), input, .jt-pl-card')].filter((el) => el.offsetParent);
      const at = stops.indexOf(document.activeElement);
      if (at < 0 || (e.shiftKey && at === 0) || (!e.shiftKey && at === stops.length - 1)) {
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0]?.focus();
      }
    }
  }

  // ---- Opening and closing ----

  let lastFocus = null;

  function load() {
    const mine = ++generation;
    const state = open;
    state.list = null;
    state.failed = false;
    state.selected = new Set();
    draw();
    data()
      .read(state.id, (list) => {
        if (mine !== generation) return false;
        // Being emptied: out of sight, though YouTube still has them.
        const out = new Set((globalThis.JustTubePlaylistEmpty?.waiting(state.id) ?? []).map((v) => v.setId ?? v.id));
        const kept = (videos) => videos.filter((v) => !out.has(v.setId ?? v.id));
        // The pages that follow add to what the window already changed.
        if (!state.list) {
          state.list = { ...list, videos: kept(list.videos) };
          state.seen = list.videos.length;
        } else {
          state.list.videos.push(...kept(list.videos.slice(state.seen)));
          state.seen = list.videos.length;
          state.list.done = list.done;
        }
        draw();
        // Asked for from the page: once every video is here.
        if (state.clean && state.list.done) {
          state.clean = false;
          cleanUp();
        }
        return true;
      })
      .catch((err) => {
        console.warn('[JustTube] playlist not loaded', err);
        if (mine !== generation) return;
        if (state.list) state.list.done = true;
        else state.failed = true;
        draw();
      });
  }

  /** "Remove all" emptied a list, or brought its videos back. */
  document.addEventListener('justtube:playlist-changed', ({ detail }) => {
    if (!detail.emptied) return;
    recount(detail.list, detail.removed ? -detail.ids.length : detail.ids.length);
    if (open?.id !== detail.list || !open.list) return;
    if (!detail.removed) {
      load();
      return;
    }
    open.list.videos = [];
    open.selected.clear();
    open.selecting = false;
    draw();
  });

  /** `query` starts in the search box; `clean` goes on to "Clear watched". */
  function openList(id, title, { query = '', clean = false } = {}) {
    attach();
    close();
    build();
    lastFocus = document.activeElement;
    open = { id, title, query, clean, selected: new Set(), selecting: false, list: null, last: null, drag: null };
    ui.input.value = query;
    document.documentElement.setAttribute('data-jt-playlist-open', '');
    load();
    if (query) ui.input.focus();
    else ui.panel.focus();
  }

  function close() {
    if (!open) return;
    flush(); // Undo is no longer on screen: what was removed stays removed.
    generation++;
    open = null;
    clearTimeout(ui.toastTimer);
    ui.root.remove();
    ui = null;
    document.documentElement.removeAttribute('data-jt-playlist-open');
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
  }

  /** Where a list card opens the window: your Playlists page, channel pages and search. */
  const listPage = () => location.pathname === '/feed/playlists' || location.pathname === '/results' || kit.isChannelPage();

  /** A list card there opens the window. */
  function onClick(e) {
    if (!on() || !listPage() || e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
    if (!(e.target instanceof Element) || e.target.closest('.jt-pl, .jt-glance')) return;
    const link = e.target.closest('a[href^="/watch"], a[href^="/playlist"]');
    if (!link) return;
    // An empty list's picture and name lead to its page, so they open the window
    // too; the "View full playlist" line stays a link.
    const fromPage = link.pathname === '/playlist';
    if (fromPage && !link.closest('h3') && !link.querySelector('yt-collection-thumbnail-view-model, yt-thumbnail-view-model, ytd-thumbnail')) return;
    const id = new URL(link.href).searchParams.get('list') ?? '';
    if (!LIST_ID.test(id)) return;
    // YouTube's hover preview floats over the card, not inside it: its link
    // leads back to the card by the list.
    const card = link.closest(LIST_CARDS) ?? (link.closest('ytd-video-preview') && [...document.querySelectorAll(LIST_CARDS)].find((c) => c.querySelector(`a[href*="list=${id}"]`)));
    if (!card) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const title = card.querySelector('h3, #video-title')?.textContent.trim() ?? '';
    openList(id, title);
  }

  const LIST_THUMB = 'a[href*="list="]:not([href*="list=RD"]) yt-collections-stack, ytd-playlist-renderer ytd-playlist-thumbnail';

  /** For the stylesheet: list cards open the window on this page. */
  function markPage() {
    document.documentElement.toggleAttribute('data-jt-playlist-window', !!on() && listPage());
    document.documentElement.style.setProperty('--jt-pl-open-label', JSON.stringify(t('Open playlist')));
  }

  function attach() {
    if (attached) return;
    attached = true;
    globalThis.JustTubeHistory?.onChange(repaintMarks);
    // On the window: before Glance's and YouTube's own handlers on the document.
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('yt-navigate-start', close);
    window.addEventListener('popstate', close);
    // For playlists.css. A :has(:hover) rule there made every mouse move restyle the page.
    document.addEventListener('pointerover', (e) => document.documentElement.toggleAttribute('data-jt-over-list', !!e.target.closest?.(LIST_THUMB)), { passive: true });
    document.addEventListener('yt-navigate-finish', shuffleOnPage);
    document.addEventListener('yt-navigate-finish', markPage);
    shuffleOnPage();
  }

  kit.onSettings((next) => {
    settings = next;
    markPage();
    if (on()) attach();
    else close();
  });

  globalThis.JustTubePlaylists = Object.freeze({ open: openList, close });
})();
