/*
 * Thumbnails:
 * - Watched videos are darkened and say "Watched"; part-watched ones say where
 *   you'll resume. From history.js, and from the red bar YouTube draws.
 *   Not on the History page.
 * - "Hide watched videos" takes them out of Home and the videos beside a
 *   video.
 * - Pointing at a thumbnail shows Watched, Watch later, sound and subtitles
 *   buttons. They float over the page, because YouTube's preview covers the
 *   thumbnail itself. Sound and subtitles stand in for the preview's own, which
 *   only exist while it plays: faded until then, so nothing moves or blinks.
 *   The mouse passes through the bar, because YouTube stops the preview when
 *   the pointer leaves it; clicks are matched to the buttons by position.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const history = globalThis.JustTubeHistory;
  const { t } = globalThis.JustTubeI18n;
  const THUMB = 'ytd-thumbnail, yt-thumbnail-view-model';
  const YT_PROGRESS = 'ytd-thumbnail-overlay-resume-playback-renderer #progress, [class*="ResumePlaybackProgress"], [class*="ProgressBarSegment"], [class*="progress-bar"] [style*="width"]';
  // Where "Hide watched" applies: not search, History or playlists.
  const FEEDS = 'ytd-browse[page-subtype="home"], ytd-browse[page-subtype="subscriptions"], ytd-browse[page-subtype="hashtag-landing-page"], ytd-browse[page-subtype="channels"], ytd-watch-next-secondary-results-renderer';
  const ICONS = {
    check: 'M4.5 12.5 9.5 17.5 19.5 7',
    clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
    sound: 'M11 5 6.5 9H3v6h3.5L11 19zM15.5 9.5l5 5M20.5 9.5l-5 5',
    soundOn: 'M11 5 6.5 9H3v6h3.5L11 19zM15.5 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
    captions: 'M3.5 6.5h17v11h-17zM10.5 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3',
    download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14',
  };
  // The preview's own buttons.
  const PREVIEW = 'ytd-video-preview .ytInlinePlayerControlsTopRightControls';
  const PROXIES = { sound: '.ytmMuteButtonButton', captions: '.ytmClosedCaptioningButtonButton' };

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
    // The further of the two: a few seconds in a preview don't undo YouTube's bar.
    const part = Math.max(own, youtube);
    const watched = entry?.watched === 1 || (entry?.watched !== -1 && youtube >= 0.5);
    return { watched, part: entry?.watched === -1 && !own ? 0 : part, position: entry?.position ?? 0 };
  }

  function paint(thumb) {
    const id = idOf(thumb);
    const on = settings.enabled && settings.markWatched && id && location.pathname !== '/feed/history';
    const state = id ? stateOf(thumb, id) : null;

    // Hiding works on the whole card.
    const card = thumb.closest('ytd-rich-item-renderer, yt-lockup-view-model, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-video-renderer');
    // Search results are never hidden by the setting, only by their own buttons.
    if (card && !card.matches('ytd-video-renderer')) kit.setFlag(card, 'data-jt-seen', !!(settings.enabled && settings.hideWatched && state?.watched && card.closest(FEEDS)));
    // For the filter buttons on a channel (channel-header.js).
    if (card) kit.setFlag(card, 'data-jt-watched', !!(settings.enabled && state?.watched));
    if (card) kit.setFlag(card, 'data-jt-partial', !!(settings.enabled && state && !state.watched && state.part > 0.01));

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

  const icon = (name) => kit.svg([ICONS[name]], { size: 16, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } });

  /** The preview's button, if the preview is playing over this thumbnail. */
  function previewButton(name) {
    const controls = document.querySelector(PREVIEW);
    const c = controls?.getBoundingClientRect();
    const r = thumb?.getBoundingClientRect();
    if (!c?.width || !r || c.left >= r.right || c.right <= r.left || c.top >= r.bottom || c.bottom <= r.top) return null;
    return controls.querySelector(PROXIES[name]);
  }

  /** Our sound and subtitles buttons show the preview's state, or are faded. Always in our own icons. */
  function mirror() {
    const save = bar.querySelector('[data-name="download"]');
    const id = thumb && idOf(thumb);
    save.hidden = !settings.thumbDownload || !settings.downloadButton;
    const state = id && globalThis.JustTubeDownload.state(id);
    const going = state === 'queued' || state === 'running';
    label(save, going ? t('Downloading…') : state === 'done' ? t('Download finished') : t('Download'), going || state === 'done');
    for (const b of bar.querySelectorAll('[data-proxy]')) {
      const name = b.dataset.name;
      const real = previewButton(name);
      b.hidden = !settings.hoverPreview;
      b.disabled = !real;
      label(b, real?.getAttribute('aria-label') || (name === 'sound' ? t('Sound') : t('Subtitles')), real?.getAttribute('aria-pressed') === 'true');
      const video = document.querySelector('ytd-video-preview video');
      const kind = name === 'sound' && real && video && !video.muted ? 'soundOn' : name;
      if (b.dataset.icon === kind) continue;
      b.dataset.icon = kind;
      b.replaceChildren(icon(kind));
    }
  }

  function proxy(name) {
    const b = button(name, () => {
      previewButton(name)?.click();
      // The preview's button has changed by the next tick.
      setTimeout(() => thumb && mirror(), 10);
    });
    b.dataset.proxy = '';
    return b;
  }

  function button(name, onClick) {
    const b = kit.el('button', 'jt-thumb-button');
    b.type = 'button';
    b.dataset.name = name;
    b.append(icon(name));
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = thumb && idOf(thumb);
      if (!id) return;
      // A dip and a small bounce. Not :active: the pointer goes past these buttons.
      if (!kit.reducedMotion.matches) b.animate([{ scale: 1 }, { scale: 0.82, offset: 0.35 }, { scale: 1.08, offset: 0.7 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
      onClick(id, b);
    });
    return b;
  }

  function label(b, text, pressed) {
    b.setAttribute('aria-label', text);
    b.title = text;
    b.setAttribute('aria-pressed', String(pressed));
  }

  async function toggleLater(id, b) {
    const list = globalThis.JustTubeWatchLater;
    // On the Watch later page the video is on the list: the button takes it off.
    if (list?.has(id)) {
      later.delete(id);
      list.remove(id);
      refresh();
      return true;
    }
    // Put back before the removal was sent: nothing to ask YouTube.
    if (list?.cancel(id)) {
      refresh();
      return true;
    }
    const add = !later.has(id);
    // Shown at once; taken back if YouTube refuses.
    const set = (on) => {
      if (on) later.add(id);
      else later.delete(id);
      refresh();
    };
    set(add);
    try {
      const action = add ? { action: 'ACTION_ADD_VIDEO', addedVideoId: id } : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: id };
      const result = await globalThis.JustTubeApi.post('browse/edit_playlist', { playlistId: 'WL', actions: [action] });
      if (result.status !== 'STATUS_SUCCEEDED') throw new Error(result.status);
      return true;
    } catch (err) {
      console.warn('[JustTube] watch later failed', err);
      set(!add);
      label(b, t("Couldn't change Watch later"), false);
      return false;
    }
  }

  const onLater = (id) => later.has(id) || !!globalThis.JustTubeWatchLater?.has(id);

  /**
   * Stops and hides the hover preview over a video just marked watched, so its
   * mark shows. YouTube has no way to close it, and takes it off itself once
   * the pointer leaves.
   */
  function holdPreview(on) {
    const video = document.querySelector('ytd-video-preview video');
    const held = document.documentElement.hasAttribute('data-jt-preview-off');
    document.documentElement.toggleAttribute('data-jt-preview-off', on);
    if (on) video?.pause();
    else if (held) video?.play().catch(() => {});
  }

  // The next video's preview shows again; a watched one is stopped once more.
  function onPreviewPlay(e) {
    if (!(e.target instanceof HTMLVideoElement) || !e.target.closest('ytd-video-preview')) return;
    if (!document.documentElement.hasAttribute('data-jt-preview-off')) return;
    if (thumb?.querySelector('.jt-mark-watched')) e.target.pause();
    else document.documentElement.removeAttribute('data-jt-preview-off');
  }

  /** Shows what the buttons would do for the current thumbnail. */
  function refresh() {
    const id = thumb && idOf(thumb);
    if (!bar || !id) return;
    const [watched, watchLater] = bar.children;
    const seen = stateOf(thumb, id).watched;
    label(watched, seen ? t('Mark as not watched') : t('Mark as watched'), seen);
    label(watchLater, onLater(id) ? t('Remove from Watch later') : t('Watch later'), onLater(id));
    watchLater.hidden = !globalThis.JustTubeApi.signedIn();
  }

  /** Top right of the thumbnail. */
  function place() {
    if (!thumb?.isConnected) return hide();
    mirror();
    const r = thumb.getBoundingClientRect();
    bar.style.left = `${r.right - 8 - bar.offsetWidth}px`;
    bar.style.top = `${r.top + 8}px`;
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
          const watched = !stateOf(thumb, id).watched;
          history.mark(id, watched);
          paint(thumb); // The mark is there at once, not on the next pass.
          holdPreview(watched && settings.markWatched);
          refresh();
        }),
        button('clock', toggleLater),
        button('download', (id) => {
          const card = thumb.closest('ytd-rich-item-renderer, yt-lockup-view-model, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer');
          const title = card?.querySelector('#video-title, .ytLockupMetadataViewModelTitle, .yt-lockup-metadata-view-model__title')?.textContent.trim();
          globalThis.JustTubeDownload.start(id, title);
          setTimeout(() => thumb && mirror(), 100);
        }),
        proxy('sound'),
        proxy('captions'),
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

  /** Our button at a point, if any. */
  function buttonAt(x, y) {
    if (!thumb || !bar) return null;
    return (
      [...bar.children].find((b) => {
        const r = b.getBoundingClientRect();
        return r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      }) ?? null
    );
  }

  // Not the page's: they'd open the video under the button.
  function onPress(e) {
    const b = e.isTrusted && e.button === 0 && buttonAt(e.clientX, e.clientY);
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'click' && !b.disabled) b.click();
  }

  function onPointerMove(e) {
    if (!wanted() || !(e.target instanceof Element)) return;
    const pointed = buttonAt(e.clientX, e.clientY);
    for (const b of bar?.children ?? []) b.classList.toggle('jt-hover', b === pointed);
    let over = e.target.closest(THUMB);
    // Reached from the title, the preview already covers the thumbnail: the one
    // under the pointer is meant.
    if (!over && e.target.closest('ytd-video-preview')) {
      over = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.matches(THUMB) && !el.closest('ytd-video-preview'));
    }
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
    document.addEventListener('playing', onPreviewPlay, true);
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) window.addEventListener(type, onPress, true);
    window.addEventListener('scroll', hide, { passive: true });
    document.addEventListener('yt-navigate-start', hide);
    document.addEventListener('yt-navigate-finish', schedule);
    history.onChange(schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    // Ours stand in for the preview's own buttons, wherever the pointer is on the card.
    document.documentElement.toggleAttribute('data-jt-thumb-bar', !!(wanted() && next.hoverPreview));
    if (next.enabled) attach();
    if (!wanted()) hide();
    if (observer) schedule();
  });

  // For Glance: Watch later for a video, and whether it was added in this tab.
  globalThis.JustTubeMarks = Object.freeze({ toggleLater: (id) => toggleLater(id, document.createElement('button')), isLater: onLater });
})();
