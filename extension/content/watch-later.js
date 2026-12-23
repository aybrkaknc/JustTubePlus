/*
 * The Watch later and Liked videos pages (/playlist?list=WL and LL): how long the list is and how much
 * of it is watched (under the title), one row with a search box, YouTube's sort
 * button, "Clear watched" (search and clearing happen in the playlist window,
 * playlists.js) and the number of unavailable videos, "Manage" in the page's header, one click removal with
 * Undo from a thumbnail (marks.js), and a Glance that keeps the list beside it.
 * On Liked videos "Remove all" is "Remove all likes", and there is no
 * thumbnail removal. Its cards are the newer lockups.
 *
 * YouTube doesn't redraw its cards when a video is removed with a request, so
 * removed ones are hidden here.
 *
 * Exposes globalThis.JustTubeWatchLater.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const WATCH_LATER = 'WL';
  const LIKED = 'LL';
  const UNDO_MS = 5000;
  const PAGE = 'ytd-browse[page-subtype="playlist"]:not([hidden])';
  const CARD = `${PAGE} ytd-playlist-video-renderer, ${PAGE} yt-item-section-renderer yt-lockup-view-model`;
  const THUMB_LINK = 'a#thumbnail[href], a.ytLockupViewModelContentImage[href]';

  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    search: ['M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'M15.5 15.5 20 20'],
    manage: ['M5 4.5h4.5V9H5z', 'M14.5 4.5H19V9h-4.5z', 'M5 15h4.5v4.5H5z', 'M14.5 15H19v4.5h-4.5z'],
    clean: ['M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8z', 'M18 16v4', 'M16 18h4'],
    trash: ['M5 7h14', 'M10 4h4', 'M7 7l1 13h8l1-13'],
    hidden: ['M4 4l16 16', 'M9.5 5.5A9 9 0 0 1 21 12a12 12 0 0 1-2.2 2.9', 'M6.5 7.5A12 12 0 0 0 3 12c1.8 3.7 5 6.5 9 6.5 1.3 0 2.5-.3 3.6-.8'],
  };

  let settings = { enabled: false };
  let attached = false;
  let observer = null;
  let queued = false;
  let videos = null; // The list, once read.
  let loaded = ''; // Which list that is.
  let name = ''; // Its title, as YouTube has it.
  let reading = null;
  const gone = new Set(); // Video IDs taken out, their cards hidden.
  const waiting = new Map(); // video ID → timer of a removal not sent yet.
  let bar = null; // { root, summary, clean, hidden, all, none }
  let toastBox = null;

  const data = () => globalThis.JustTubePlaylistData;
  const listId = () => new URLSearchParams(location.search).get('list');
  const onPage = () => settings.enabled && settings.watchLaterTools && location.pathname === '/playlist' && [WATCH_LATER, LIKED].includes(listId());
  const title = () => name || (listId() === LIKED ? t('Liked videos') : t('Watch later'));
  const manage = (options) => globalThis.JustTubePlaylists?.open(listId(), title(), options);
  const idOf = (card) => kit.videoIdOf(card.querySelector(THUMB_LINK)?.getAttribute('href') ?? '');

  // ---- The list's numbers ----

  // A failed read is not repeated until the next visit.
  function read() {
    if (reading) return reading;
    const id = listId();
    const mine = data()
      .read(id)
      .then((list) => {
        // Another page by now: not its list.
        if (reading !== mine) return;
        videos = list.videos;
        loaded = id;
        name = list.title;
        draw();
      })
      .catch((err) => {
        console.warn('[JustTube] list not read', err);
      });
    reading = mine;
    return reading;
  }

  function watched(video) {
    const entry = globalThis.JustTubeHistory?.get(video.id);
    return entry?.watched === 1 || (entry?.watched !== -1 && video.percent >= 50);
  }

  function draw() {
    if (!bar) return;
    const list = (videos ?? []).filter((v) => !gone.has(v.id));
    const seen = list.filter((v) => v.playable && watched(v)).length;
    const seconds = list.reduce((sum, v) => sum + (v.seconds ?? 0), 0);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const unavailable = list.filter((v) => !v.playable).length;
    bar.hidden.hidden = !unavailable;
    bar.hidden.title = t('$1 unavailable videos are hidden', unavailable);
    // Texts are written only when they change: the page is watched for changes.
    const count = t('$1 hidden', unavailable);
    if (bar.hidden.lastChild.textContent !== count) bar.hidden.lastChild.textContent = count;
    const text = videos
      ? [t('$1 videos', list.length), hours ? t('$1 h $2 min', hours, minutes) : t('$1 min', minutes), t('$1 watched', seen)].join(' · ')
      : t('Loading…');
    if (bar.summary.textContent !== text) bar.summary.textContent = text;
    bar.clean.disabled = !seen;
    const liked = listId() === LIKED;
    const label = liked ? t('Remove all likes') : t('Remove all');
    if (bar.all.lastChild.textContent !== label) bar.all.lastChild.textContent = label;
    bar.all.title = liked ? t('Takes back your like on every video') : t('Removes every video from the list');
    bar.all.disabled = !list.length;
    // Emptied here: YouTube's cards stay in the page, so a line stands for them.
    const none = !!videos && !list.length;
    bar.none.hidden = !none;
    const page = bar.root.closest('ytd-browse');
    if (page) kit.setFlag(page, 'data-jt-wl-empty', none);
  }

  // ---- The row above the videos ----

  function button(label, className, onClick) {
    const b = kit.el('button', className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  const icon = (name) => kit.svg(ICONS[name], { size: 18, pathAttrs: LINE });

  function iconButton(name, label, className, onClick) {
    const b = button('', `jt-wl-btn ${className}`.trim(), onClick);
    b.append(icon(name), kit.el('span', '', label));
    return b;
  }

  function build() {
    const root = kit.el('div', 'jt-wl-bar');
    const summary = kit.el('span', 'jt-wl-summary');
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = t('Search this list by title or channel');
    search.setAttribute('aria-label', t('Search this list'));
    // The whole list is in the window, not in the cards loaded here: what is
    // typed carries on there.
    search.addEventListener('input', () => {
      const query = search.value;
      if (!query) return;
      search.value = '';
      manage({ query });
    });
    // Typing is not a YouTube shortcut.
    search.addEventListener('keydown', (e) => e.stopPropagation());
    const box = kit.el('label', 'jt-wl-search');
    box.append(icon('search'), search);
    const clean = iconButton('clean', t('Clear watched'), '', () => manage({ clean: true }));
    clean.title = t('Removes the watched videos from the list');
    const hidden = iconButton('hidden', '', 'jt-wl-hidden', () => manage());
    hidden.hidden = true;
    const all = iconButton('trash', t('Remove all'), 'jt-wl-all', () => globalThis.JustTubePlaylistEmpty.ask(listId(), title(), videos.filter((v) => !gone.has(v.id))));
    const none = kit.el('p', 'jt-wl-none', t('No videos in this list'));
    none.hidden = true;
    root.append(box, clean, hidden, all, none);
    bar = { root, summary, clean, hidden, all, none };
  }

  function sync() {
    queued = false;
    const primary = onPage() ? document.querySelector(`${PAGE} ytd-two-column-browse-results-renderer > #primary`) : null;
    if (!primary) {
      bar?.root.remove();
      bar?.summary.remove();
      document.querySelector('.jt-wl-manage')?.remove();
      for (const name of ['data-jt-wl', 'data-jt-wl-empty']) document.querySelector(`[${name}]`)?.removeAttribute(name);
      return;
    }
    if (!bar) build();
    kit.setFlag(primary.closest('ytd-browse'), 'data-jt-wl', true);
    // In the row of YouTube's sort button, so the three make one line.
    const row = primary.querySelector(':is(ytd-item-section-renderer, yt-item-section-renderer) > #header');
    if (row) {
      if (bar.root.parentElement !== row) row.append(bar.root);
    } else if (bar.root.parentElement !== primary) {
      primary.prepend(bar.root);
    }
    // Under the title, in place of YouTube's count.
    const meta = document.querySelector(`${PAGE} ytd-playlist-header-renderer .metadata-text-wrapper`);
    if (meta && bar.summary.parentElement !== meta) meta.append(bar.summary);

    // Beside "Play all" and "Shuffle"; the header comes in two shapes.
    const actions = [...document.querySelectorAll(`${PAGE} :is(.metadata-wrapper > .play-menu, yt-page-header-view-model yt-flexible-actions-view-model)`)].find((e) => e.offsetWidth);
    if (actions && !actions.querySelector('.jt-wl-manage')) actions.append(iconButton('manage', t('Manage'), 'jt-wl-manage', () => manage()));
    // Only its icon shows here, so its name is a tooltip.
    const shuffle = actions?.querySelector('.shuffle-button :is(button, a)');
    if (shuffle && !shuffle.title) shuffle.title = shuffle.textContent.trim();

    for (const card of document.querySelectorAll(CARD)) kit.setFlag(card, 'data-jt-wl-gone', gone.has(idOf(card)));
    read();
    draw();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 400);
  }

  // ---- Removing ----

  /** Videos left or came back (here or in the playlist window). */
  function changed(ids, removed) {
    for (const id of ids) {
      if (removed) gone.add(id);
      else gone.delete(id);
    }
    schedule();
  }

  function toast(text, undo) {
    toastBox?.remove();
    const box = kit.el('div', 'jt-wl-toast');
    box.setAttribute('role', 'status');
    box.append(kit.el('span', '', text));
    if (undo) {
      box.append(button(t('Undo'), 'jt-wl-undo', () => {
        box.remove();
        undo();
      }));
    }
    document.body.append(box);
    toastBox = box;
    setTimeout(() => box.remove(), UNDO_MS);
  }

  async function send(id) {
    waiting.delete(id);
    try {
      await reading;
      const known = loaded === WATCH_LATER ? videos?.find((v) => v.id === id) : null;
      const video = known ?? (await data().read(WATCH_LATER)).videos.find((v) => v.id === id);
      if (video) await data().remove(WATCH_LATER, [video]);
      if (loaded === WATCH_LATER) videos = videos?.filter((v) => v.id !== id) ?? null;
      draw();
    } catch (err) {
      console.warn('[JustTube] not removed from Watch later', err);
      changed([id], false);
      toast(t("Couldn't change Watch later"));
    }
  }

  /** Hides the video now and takes it off the list after the Undo time. */
  function remove(id) {
    if (waiting.has(id)) return;
    gone.add(id);
    sync();
    // The list may still be needed to find the video, so it is kept until sent.
    const timer = setTimeout(() => send(id), UNDO_MS);
    waiting.set(id, timer);
    toast(t('Removed from Watch later'), () => cancel(id));
  }

  /** True when a removal of this video was still waiting and is now dropped. */
  function cancel(id) {
    if (!waiting.has(id)) return false;
    clearTimeout(waiting.get(id));
    waiting.delete(id);
    gone.delete(id);
    sync();
    return true;
  }

  function flush() {
    for (const [id, timer] of waiting) {
      clearTimeout(timer);
      send(id);
    }
  }

  // ---- Glance ----

  /** Is this video on the open Watch later page? Only there the thumbnail button removes. */
  const has = (id) => onPage() && listId() === WATCH_LATER && !gone.has(id) && [...document.querySelectorAll(CARD)].some((card) => idOf(card) === id);

  function asVideo(card) {
    const id = idOf(card);
    // The badge can hold the text twice ("11:4211:42"): the first clock is taken.
    const length = card.querySelector('ytd-thumbnail badge-shape, ytd-thumbnail-overlay-time-status-renderer, yt-thumbnail-view-model badge-shape')?.textContent.match(/\d+(?::\d\d){1,2}/)?.[0] ?? '';
    return {
      card,
      link: card.querySelector(THUMB_LINK),
      id,
      seconds: length ? length.split(':').reduce((sum, n) => sum * 60 + Number(n), 0) : null,
      title: card.querySelector('#video-title, h3')?.textContent.trim() ?? '',
      channel: kit.channelOf(card)?.name ?? '',
      length,
    };
  }

  /** What Glance needs to step through this list, or null elsewhere. */
  function glanceSource() {
    if (!onPage()) return null;
    const list = () => [...document.querySelectorAll(CARD)].filter((card) => !card.hasAttribute('data-jt-wl-gone') && idOf(card)).map(asVideo);
    const back = (id) => {
      const card = [...document.querySelectorAll(CARD)].find((c) => idOf(c) === id);
      card?.scrollIntoView({ block: 'center' });
    };
    return { list, name: title(), back };
  }

  // ---- Wiring ----

  function start() {
    observer?.disconnect();
    observer = null;
    if (onPage()) {
      observer = new MutationObserver(schedule);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    schedule();
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('yt-navigate-finish', () => {
      // A new visit reads the list again.
      videos = null;
      reading = null;
      name = '';
      gone.clear();
      for (const v of globalThis.JustTubePlaylistEmpty?.waiting(listId()) ?? []) gone.add(v.id);
      start();
    });
    document.addEventListener('yt-navigate-start', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('justtube:playlist-changed', (e) => e.detail.list === listId() && changed(e.detail.ids, e.detail.removed));
    globalThis.JustTubeHistory?.onChange(draw);
  }

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled && next.watchLaterTools) attach();
    if (attached) start();
  });

  globalThis.JustTubeWatchLater = Object.freeze({ has, remove, cancel, glanceSource });
})();
