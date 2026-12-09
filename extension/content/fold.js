/*
 * Description extras (chapters, transcript, music…) as closed rows that open
 * when you press them. Each gets a row of its own on top (title, count,
 * arrow); the section's content shows only while data-jt-open is on it
 * (description.css). They start closed; a new video starts closed again.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const ITEMS = 'ytd-watch-metadata ytd-structured-description-content-renderer #items';
  // Not folded: the facts, the text, the channel, shelves with their own look.
  const SKIP = new Set([
    'ytd-video-description-header-renderer',
    'ytd-expandable-video-description-body-renderer',
    'ytd-video-description-infocards-section-renderer',
    'ytd-reel-shelf-renderer',
    'yt-shopping-description-shelf-view-model',
    'ytd-structured-description-divider-renderer',
  ]);
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    chapters: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    transcript: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
    music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM19 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
    other: 'M5 7h14M5 12h14M5 17h14',
  };

  let settings = { enabled: false };
  let queued = false;
  let observer = null;

  const on = () => settings.enabled && settings.simpleWatch && settings.descExtras === 'fold';

  function kindOf(section) {
    const tag = section.localName;
    if (tag.includes('transcript')) return 'transcript';
    if (tag.includes('music')) return 'music';
    if (section.querySelector('ytd-macro-markers-list-item-renderer')) return 'chapters';
    return 'other';
  }

  function titleOf(section) {
    const heading = section.querySelector('#title, h3, #header-text, #title-text');
    const text = (heading?.textContent || '').trim().replace(/\s+/g, ' ');
    if (text) return text;
    // Sections without a heading element (Video details…): their first line.
    if (!section.offsetHeight) return '';
    const line = (section.innerText || '').split(/\n/).map((l) => l.trim()).find(Boolean) ?? '';
    return line.length <= 60 ? line : '';
  }

  function build(kind) {
    const head = kit.el('button', 'jt-fold-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', 'false');
    head.append(kit.svg([ICONS[kind]], { size: 20, className: 'jt-fold-icon', pathAttrs: LINE }), kit.el('span', 'jt-fold-title'), kit.el('span', 'jt-fold-count'), kit.svg(['M9 6l6 6-6 6'], { size: 18, className: 'jt-fold-arrow', pathAttrs: LINE }));
    head.addEventListener('click', () => toggle(head));
    return head;
  }

  const SLIDE_MS = 220;

  /** Opens or closes a section: its height slides between the row and the whole. */
  function toggle(head) {
    const section = head.parentElement;
    const opening = head.getAttribute('aria-expanded') !== 'true';
    head.setAttribute('aria-expanded', String(opening));
    // The last slide isn't over yet: let it end where it is.
    clearTimeout(Number(section.dataset.jtSlide));
    if (kit.reducedMotion.matches) {
      section.toggleAttribute('data-jt-open', opening);
      section.style.cssText = '';
      return;
    }
    const from = section.offsetHeight;
    if (opening) section.setAttribute('data-jt-open', '');
    // The height it ends at: the row for closed, everything for open.
    const to = opening ? section.scrollHeight : head.offsetHeight;
    section.style.cssText = `height:${from}px;overflow:hidden`;
    void section.offsetHeight;
    section.style.cssText = `height:${to}px;overflow:hidden;transition:height ${SLIDE_MS}ms ease`;
    section.dataset.jtSlide = String(
      setTimeout(() => {
        section.style.cssText = '';
        section.toggleAttribute('data-jt-open', opening);
        delete section.dataset.jtSlide;
      }, SLIDE_MS + 30),
    );
  }

  function clear() {
    for (const head of document.querySelectorAll('.jt-fold-head')) head.remove();
    for (const section of document.querySelectorAll('[data-jt-fold]')) {
      section.removeAttribute('data-jt-fold');
      section.removeAttribute('data-jt-open');
    }
  }

  function sync() {
    queued = false;
    const box = on() ? document.querySelector(ITEMS) : null;
    if (!box) {
      clear();
      return;
    }
    for (const section of box.children) {
      if (SKIP.has(section.localName) || section.hidden) continue;
      const title = titleOf(section);
      let head = section.querySelector(':scope > .jt-fold-head');
      if (!head) {
        if (!title) continue; // Not loaded yet.
        head = build(kindOf(section));
        section.prepend(head);
        section.setAttribute('data-jt-fold', '');
      }
      const label = head.querySelector('.jt-fold-title');
      if (title && label.textContent !== title) label.textContent = title;
      const count = section.querySelectorAll('ytd-macro-markers-list-item-renderer').length;
      const counter = head.querySelector('.jt-fold-count');
      const text = count ? String(count) : '';
      if (counter.textContent !== text) counter.textContent = text;
    }
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 300);
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    document.addEventListener('yt-navigate-finish', schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (settings.enabled) attach();
    schedule();
  });
})();
