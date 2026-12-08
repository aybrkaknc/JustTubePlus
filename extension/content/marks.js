/*
 * Thumbnails:
 * - Watched videos are darkened and say "Watched"; part-watched ones say where
 *   you'll resume. From history.js, and from the red bar YouTube draws.
 *   Not on the History page.
 * - "Hide watched videos" takes them out of Home and the videos beside a
 *   video.
 * - Pointing at a thumbnail shows Watched and Watch later buttons. They float
 *   over the page, because YouTube's preview covers the thumbnail itself.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const history = globalThis.JustTubeHistory;
  const { t } = globalThis.JustTubeI18n;
  const THUMB = 'ytd-thumbnail, yt-thumbnail-view-model';
  const YT_PROGRESS = 'ytd-thumbnail-overlay-resume-playback-renderer #progress, [class*="ProgressBarSegment"], [class*="progress-bar"] [style*="width"]';
  const FEEDS = 'ytd-browse[page-subtype="home"], ytd-watch-next-secondary-results-renderer';
  const ICONS = {
    check: 'M4.5 12.5 9.5 17.5 19.5 7',
    clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  };

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  const later = new Set(); // Added to Watch later in this tab.

  /** The video a thumbnail opens, or null (Shorts and playlists don't count). */
  function idOf(thumb) {
    const link = thumb.closest('a[href]') ?? thumb.querySelector('a[href]');
    const href = link?.getAttribute('href');
    return href && href.startsWith('/watch') && !href.includes('list=RD') ? kit.videoIdOf(href) : null;
  }

  /** How far YouTube's own red bar goes, 0 to 1. */
  function youtubeProgress(thumb) {
    const bar = thumb.querySelector(YT_PROGRESS);
    const width = parseFloat(bar?.style.width);
    return Number.isFinite(width) ? width / 100 : 0;
  }

  /** { watched, position, part } for a thumbnail. */
  function stateOf(thumb, id) {
    const entry = history.get(id);
    const youtube = youtubeProgress(thumb);
    const own = entry?.duration ? entry.position / entry.duration : 0;
    const part = own || youtube;
    const watched = entry?.watched === 1 || (entry?.watched !== -1 && youtube >= 0.5);
    return { watched, part: entry?.watched === -1 && !own ? 0 : part, position: entry?.position ?? 0 };
  }

  function paint(thumb) {
    const id = idOf(thumb);
    const on = settings.enabled && settings.markWatched && id && location.pathname !== '/feed/history';
    const state = id ? stateOf(thumb, id) : null;

    // Hiding works on the whole card.
    const card = thumb.closest('ytd-rich-item-renderer, yt-lockup-view-model, ytd-compact-video-renderer');
    if (card) kit.setFlag(card, 'data-jt-seen', !!(settings.enabled && settings.hideWatched && state?.watched && card.closest(FEEDS)));

    let mark = thumb.querySelector(':scope > .jt-mark');
    const label = !on ? '' : state.watched ? t('Watched') : state.position >= 10 ? t('Resume at $1', history.clock(state.position)) : '';
    const bar = on && state.part > 0.01 && !youtubeProgress(thumb) ? Math.min(100, Math.round(state.part * 100)) : 0;
    if (!label && !bar) {
      mark?.remove();
      return;
    }
    const signature = `${state.watched}|${label}|${bar}`;
    if (mark?.dataset.signature === signature) return;
    mark?.remove();
    mark = kit.el('div', state.watched ? 'jt-mark jt-mark-watched' : 'jt-mark');
    mark.dataset.signature = signature;
    if (label) mark.append(kit.el('span', 'jt-mark-label', label));
    if (bar) {
      const line = kit.el('i', 'jt-mark-bar');
      line.style.width = `${bar}%`;
      mark.append(line);
    }
    thumb.append(mark);
  }

  function sync() {
    queued = false;
    for (const thumb of document.querySelectorAll(THUMB)) paint(thumb);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 400);
  }

  // ---- Buttons over the thumbnail ----

  let bar = null;
  let thumb = null; // The thumbnail they're for.
  let timer = 0;

  function button(name, onClick) {
    const b = kit.el('button', 'jt-thumb-button');
    b.type = 'button';
    b.dataset.name = name;
    b.append(kit.svg([ICONS[name]], { size: 16, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = thumb && idOf(thumb);
      if (id) onClick(id, b);
    });
    return b;
  }

  function label(b, text, pressed) {
    b.setAttribute('aria-label', text);
    b.title = text;
    b.setAttribute('aria-pressed', String(pressed));
  }

  async function toggleLater(id, b) {
    const add = !later.has(id);
    try {
      const action = add ? { action: 'ACTION_ADD_VIDEO', addedVideoId: id } : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: id };
      const result = await globalThis.JustTubeApi.post('browse/edit_playlist', { playlistId: 'WL', actions: [action] });
      if (result.status !== 'STATUS_SUCCEEDED') throw new Error(result.status);
      if (add) later.add(id);
      else later.delete(id);
      refresh();
    } catch (err) {
      console.warn('[JustTube] watch later failed', err);
      label(b, t("Couldn't change Watch later"), false);
    }
  }

  /** Shows what the buttons would do for the current thumbnail. */
  function refresh() {
    const id = thumb && idOf(thumb);
    if (!bar || !id) return;
    const [watched, watchLater] = bar.children;
    const seen = stateOf(thumb, id).watched;
    label(watched, seen ? t('Mark as not watched') : t('Mark as watched'), seen);
    label(watchLater, later.has(id) ? t('Remove from Watch later') : t('Watch later'), later.has(id));
    watchLater.hidden = !globalThis.JustTubeApi.signedIn();
  }

  /** Top right of the thumbnail, left of the preview's sound and captions. */
  function place() {
    if (!thumb?.isConnected) return hide();
    const r = thumb.getBoundingClientRect();
    const controls = document.querySelector('ytd-video-preview .ytInlinePlayerControlsTopRightControls')?.getBoundingClientRect();
    const beside = controls?.width && controls.left < r.right && controls.right > r.left && controls.top < r.bottom && controls.top >= r.top - 8;
    bar.style.left = `${(beside ? controls.left - 4 : r.right - 8) - bar.offsetWidth}px`;
    bar.style.top = `${beside ? controls.top : r.top + 8}px`;
  }

  function hide() {
    clearInterval(timer);
    bar?.remove();
    thumb = null;
  }

  function show(next) {
    if (next === thumb) return;
    hide();
    if (!idOf(next) || next.getBoundingClientRect().width < 120) return;
    thumb = next;
    bar ??= (() => {
      const box = kit.el('div', 'jt-thumb-bar');
      box.append(
        button('check', (id) => {
          history.mark(id, !stateOf(thumb, id).watched);
          refresh();
        }),
        button('clock', toggleLater),
      );
      return box;
    })();
    document.body.append(bar);
    refresh();
    place();
    // The preview's controls appear a moment later.
    timer = setInterval(place, 200);
  }

  const wanted = () => settings.enabled && settings.thumbButtons;

  function onPointerMove(e) {
    if (!wanted() || !(e.target instanceof Element)) return;
    const over = e.target.closest(THUMB);
    if (over) return show(over);
    if (!thumb || bar?.contains(e.target)) return;
    const r = thumb.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) hide();
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver((records) => {
      // Not for its own marks.
      if (records.every((r) => r.target instanceof Element && r.target.closest('.jt-mark, .jt-thumb-bar'))) return;
      schedule();
    });
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] }));
    document.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
    window.addEventListener('scroll', hide, { passive: true });
    document.addEventListener('yt-navigate-start', hide);
    document.addEventListener('yt-navigate-finish', schedule);
    history.onChange(schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled) attach();
    if (!wanted()) hide();
    if (observer) schedule();
  });
})();
