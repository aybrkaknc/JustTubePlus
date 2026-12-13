/*
 * Hide low-view videos: hides videos with few views on Home and beside the
 * video.
 *
 * Reads each card's view count and marks cards under the limit with
 * [data-jt-low]. declutter.css hides them. Cards it can't read (live streams,
 * other languages) are left alone.
 */
(() => {
  'use strict';

  // Home cards, and the videos beside a playing video.
  const ITEMS = [
    'ytd-browse[page-subtype="home"] ytd-rich-item-renderer',
    'ytd-watch-next-secondary-results-renderer yt-lockup-view-model',
    'ytd-watch-next-secondary-results-renderer ytd-compact-video-renderer',
    'ytd-browse[page-subtype="hashtag-landing-page"] ytd-rich-item-renderer',
  ].join(', ');
  // Topic pages (Gaming…) have the same page type as channels.
  const TOPIC_ITEMS = 'ytd-browse[page-subtype="channels"] ytd-grid-video-renderer';
  const MULTIPLIER = { k: 1e3, m: 1e6, b: 1e9 };

  /**
   * Reads a view count like "1.6K views", "1,234 views", "No views", or "7.9M"
   * next to a play icon. Returns a number or null.
   */
  function parseViews(text, besideIcon = false) {
    const t = String(text).replace(/[\u00a0\u202f]/g, ' ').trim();
    if (/^no views?$/i.test(t)) return 0;
    const m = t.match(/^(\d[\d.,]*)\s*([kmb])?\s*(views?)?$/i);
    if (!m) return null;
    const [, num, suffix, word] = m;
    if (!word && !besideIcon) return null;
    if (suffix) {
      const value = parseFloat(num.replace(',', '.'));
      return Number.isFinite(value) ? Math.round(value * MULTIPLIER[suffix.toLowerCase()]) : null;
    }
    const value = parseInt(num.replace(/[.,]/g, ''), 10);
    return Number.isFinite(value) ? value : null;
  }

  /** A card's view count, or null. */
  function viewsOf(item) {
    // New layout: <span icon/> <span>7.9M</span> · <span>2d ago</span>
    for (const span of item.querySelectorAll('.ytContentMetadataViewModelMetadataRow > .ytAttributedStringHost, .yt-content-metadata-view-model__metadata-row > span')) {
      const prev = span.previousElementSibling;
      const besideIcon = !!prev && /IconWrapper|icon/i.test(String(prev.className));
      const n = parseViews(span.textContent, besideIcon);
      if (n !== null) return n;
    }
    // Old layout: #metadata-line > span "1.6K views"
    for (const span of item.querySelectorAll('#metadata-line span')) {
      const n = parseViews(span.textContent);
      if (n !== null) return n;
    }
    return null;
  }

  let threshold = 0;
  let observer = null;
  let timer = 0;

  function scan() {
    timer = 0;
    const items = globalThis.JustTubeKit.pageChannel() ? ITEMS : `${ITEMS}, ${TOPIC_ITEMS}`;
    for (const item of document.querySelectorAll(items)) {
      const link = item.querySelector('a[href*="/watch?v="]');
      const key = link ? link.getAttribute('href') : '';
      if (item.dataset.jtKey !== key || item.dataset.jtViews === undefined) {
        const views = key ? viewsOf(item) : null;
        if (views === null) {
          delete item.dataset.jtViews;
          item.removeAttribute('data-jt-low');
          continue; // Tries again later.
        }
        item.dataset.jtKey = key;
        item.dataset.jtViews = String(views);
      }
      item.toggleAttribute('data-jt-low', Number(item.dataset.jtViews) < threshold);
    }
  }

  function schedule() {
    if (!timer) timer = setTimeout(scan, 200);
  }

  function clear() {
    for (const item of document.querySelectorAll('[data-jt-low]')) item.removeAttribute('data-jt-low');
  }

  /** Runs when settings change. */
  function update(settings) {
    const min = settings.enabled && settings.minViews !== 'off' ? Number(settings.minViews) : 0;
    threshold = Number.isFinite(min) ? min : 0;
    if (threshold > 0) {
      if (!observer) {
        observer = new MutationObserver(schedule);
        observer.observe(document.documentElement, { childList: true, subtree: true });
      }
      schedule();
    } else {
      observer?.disconnect();
      observer = null;
      clear();
    }
  }

  globalThis.JustTubeKit.onSettings(update);
})();
