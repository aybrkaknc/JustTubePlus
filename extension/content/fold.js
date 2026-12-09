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
    return (heading?.textContent || '').trim().replace(/\s+/g, ' ');
  }

  function build(kind) {
    const head = kit.el('button', 'jt-fold-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', 'false');
    head.append(kit.svg([ICONS[kind]], { size: 20, className: 'jt-fold-icon', pathAttrs: LINE }), kit.el('span', 'jt-fold-title'), kit.el('span', 'jt-fold-count'), kit.svg(['M9 6l6 6-6 6'], { size: 18, className: 'jt-fold-arrow', pathAttrs: LINE }));
    head.addEventListener('click', () => {
      const section = head.parentElement;
      const open = section.toggleAttribute('data-jt-open');
      head.setAttribute('aria-expanded', String(open));
    });
    return head;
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
