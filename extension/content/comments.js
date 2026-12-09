/*
 * Comment tools: a search box and filter buttons above the comments, and
 * long comments that open by themselves.
 *
 * Searching loads comments first (up to FIRST_LOAD), so most of them are
 * covered; if some are still unloaded, a button loads the rest. Comments that
 * don't match get data-jt-cm-hide (content/styles/comments.css). Matches are
 * marked with the CSS Custom Highlight API, so YouTube's own text is untouched.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const COMMENTS = 'ytd-comments#comments';
  const THREADS = 'ytd-comment-thread-renderer';
  const MORE_ITEM = '#sections > #contents > ytd-continuation-item-renderer';
  const FIRST_LOAD = 500;
  const STEP_TIMEOUT = 5000;
  const FILTERS = ['all', 'time', 'question', 'owner', 'pinned'];

  let settings = { enabled: false, commentTools: false };
  let query = '';
  let filter = 'all';
  let loading = false;
  let stopLoading = false;
  let note = '';
  let tools = null;
  let observer = null;
  let scanTimer = 0;
  let searchTimer = 0;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const lower = (text) => String(text).replace(/İ/g, 'i').toLowerCase().replace(/ı/g, 'i');
  const threads = () => [...document.querySelectorAll(`${COMMENTS} ${THREADS}`)];
  const textOf = (thread) => thread.querySelector('#comment #content-text')?.textContent ?? '';

  // ---- Which comments match ----

  const TIME = /(?<!\d)\d{1,2}:\d{2}(?::\d{2})?(?!\d)/;
  // A question mark, an opening question word, or the Turkish "mı/mi/mu/mü".
  const QUESTION = /\?|^\s*(nasıl|nasil|neden|niçin|nicin|niye|kim|nerede|nereden|hangi|kaç|kac|how|why|what|who|where|when|which|does|should)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])m[ıiuü](?![\p{L}\p{N}])/iu;

  function ownerPath() {
    return document.querySelector('ytd-video-owner-renderer a[href^="/@"], #owner a[href^="/@"]')?.getAttribute('href') ?? null;
  }

  function passesFilter(thread, owner) {
    if (filter === 'all') return true;
    const text = textOf(thread);
    if (filter === 'time') return !!thread.querySelector('#comment #content-text a[href*="t="]') || TIME.test(text);
    if (filter === 'question') return QUESTION.test(text);
    if (filter === 'owner') {
      const author = thread.querySelector('#comment a#author-text')?.getAttribute('href');
      return (!!owner && author === owner) || !!thread.querySelector('#comment #author-comment-badge ytd-author-comment-badge-renderer');
    }
    const badge = thread.querySelector('#comment #pinned-comment-badge');
    return !!badge && [...badge.children].some((c) => c.tagName !== 'TEMPLATE' && !c.hidden);
  }

  // ---- Applying ----

  function highlight(shown, word) {
    if (!globalThis.CSS?.highlights || !globalThis.Highlight) return;
    CSS.highlights.delete('jt-find');
    if (!word) return;
    const ranges = [];
    for (const thread of shown) {
      const body = thread.querySelector('#comment #content-text');
      if (!body) continue;
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const folded = lower(node.data);
        if (folded.length !== node.data.length) continue;
        for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + word.length)) {
          const range = new Range();
          range.setStart(node, at);
          range.setEnd(node, at + word.length);
          ranges.push(range);
        }
      }
    }
    if (ranges.length) CSS.highlights.set('jt-find', new Highlight(...ranges));
  }

  function totalComments() {
    const digits = document.querySelector(`${COMMENTS} ytd-comments-header-renderer #count`)?.textContent.replace(/\D/g, '');
    return digits ? Number(digits) : null;
  }

  function apply() {
    const all = threads();
    const word = lower(query.trim());
    const owner = ownerPath();
    const active = !!word || filter !== 'all';
    const shown = [];
    for (const thread of all) {
      const hit = !active || ((!word || lower(textOf(thread)).includes(word)) && passesFilter(thread, owner));
      kit.setFlag(thread, 'data-jt-cm-hide', !hit);
      if (hit) shown.push(thread);
    }
    highlight(shown, word);
    syncHeader();
    const status = tools?.querySelector('.jt-cm-status');
    const action = tools?.querySelector('.jt-cm-action');
    if (!status || !action) return;
    const total = totalComments();
    const unloaded = total && total > all.length ? total - all.length : 0;
    const canLoad = !!document.querySelector(MORE_ITEM);
    let text = '';
    if (loading) text = t('Loading comments… $1', all.length);
    else if (note) text = note;
    else if (active) text = shown.length ? t('$1 of $2 comments', shown.length, all.length) : t('No comments match.');
    if (!loading && !note && active && canLoad && unloaded) text += `. ${t('$1 comments not loaded yet.', unloaded)}`;
    status.textContent = text.trim();
    action.hidden = !(loading || (active && canLoad && !note));
    action.textContent = loading ? t('Stop') : t('Load and search');
  }

  // ---- Loading more comments ----

  async function loadMore(limit) {
    if (loading) return;
    loading = true;
    stopLoading = false;
    const scrollY = window.scrollY;
    try {
      while (!stopLoading && threads().length < limit) {
        const item = document.querySelector(MORE_ITEM);
        if (!item) break;
        const before = threads().length;
        item.scrollIntoView({ block: 'center' });
        for (let waited = 0; waited < STEP_TIMEOUT && threads().length === before && document.body.contains(item); waited += 250) await sleep(250);
        if (threads().length === before && document.body.contains(item)) break;
        apply();
      }
    } finally {
      loading = false;
      window.scrollTo({ top: scrollY });
      apply();
    }
  }

  async function search() {
    note = '';
    if (!query.trim()) {
      apply();
      return;
    }
    apply();
    await loadMore(FIRST_LOAD);
  }

  // ---- The box ----

  const ICON = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const nativeSorts = () => [...document.querySelectorAll(`${COMMENTS} ytd-comments-header-renderer tp-yt-paper-listbox#menu > a`)];
  const sortLabel = (item) => item.textContent.trim().split('\n')[0].trim();
  const filterLabels = () => ({ all: t('All'), time: t('Timestamped'), question: t('Questions'), owner: t('Channel owner'), pinned: t('Pinned') });

  function closeMenu() {
    const menu = tools?.querySelector('.jt-cm-menu');
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    tools.querySelector('.jt-cm-sort')?.setAttribute('aria-expanded', 'false');
  }

  function menuRow(label, selected, run) {
    const row = kit.el('button', 'jt-cm-row-item');
    row.type = 'button';
    row.setAttribute('role', 'menuitemradio');
    row.setAttribute('aria-checked', String(selected));
    row.append(kit.svg(selected ? ['M5 12.5 10 17.5 19 7'] : [], { size: 16, pathAttrs: ICON }), kit.el('span', '', label));
    row.addEventListener('click', () => {
      run();
      closeMenu();
    });
    return row;
  }

  function openMenu() {
    const menu = tools.querySelector('.jt-cm-menu');
    const button = tools.querySelector('.jt-cm-sort');
    menu.replaceChildren();
    const sorts = nativeSorts();
    if (sorts.length) {
      menu.append(kit.el('div', 'jt-cm-menu-title', t('Sort by')));
      for (const item of sorts) menu.append(menuRow(sortLabel(item), item.classList.contains('iron-selected'), () => item.click()));
      menu.append(kit.el('div', 'jt-cm-menu-rule'));
    }
    menu.append(kit.el('div', 'jt-cm-menu-title', t('Filter')));
    for (const [name, label] of Object.entries(filterLabels())) {
      menu.append(
        menuRow(label, filter === name, () => {
          filter = name;
          note = '';
          apply();
        }),
      );
    }
    menu.style.left = `${button.offsetLeft}px`;
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  }

  /** The count and the filter mark on the sort button. */
  function syncHeader() {
    if (!tools) return;
    const count = document.querySelector(`${COMMENTS} ytd-comments-header-renderer #count`)?.textContent.trim().replace(/\s+/g, ' ') ?? '';
    const countEl = tools.querySelector('.jt-cm-count');
    if (countEl.textContent !== count) countEl.textContent = count;
    const badge = tools.querySelector('.jt-cm-badge');
    badge.textContent = filter === 'all' ? '' : filterLabels()[filter];
    badge.hidden = filter === 'all';
  }

  function build() {
    const box = kit.el('div');
    box.id = 'jt-cm-tools';
    const row = kit.el('div', 'jt-cm-top');
    const field = kit.el('label', 'jt-cm-field');
    field.append(kit.svg(['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20'], { size: 18, pathAttrs: ICON }));
    const input = kit.el('input', 'jt-cm-input');
    input.type = 'search';
    input.placeholder = t('Search comments');
    input.setAttribute('aria-label', t('Search comments'));
    input.autocomplete = 'off';
    input.addEventListener('input', () => {
      query = input.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(search, 350);
    });
    input.addEventListener('keydown', (e) => e.stopPropagation());
    field.append(input);
    const count = kit.el('span', 'jt-cm-count');
    const sort = kit.el('button', 'jt-cm-sort');
    sort.type = 'button';
    sort.setAttribute('aria-haspopup', 'menu');
    sort.setAttribute('aria-expanded', 'false');
    const badge = kit.el('span', 'jt-cm-badge');
    badge.hidden = true;
    sort.append(kit.svg(['M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3'], { size: 18, pathAttrs: ICON }), kit.el('span', '', t('Sort by')), badge);
    sort.addEventListener('click', () => (tools.querySelector('.jt-cm-menu').hidden ? openMenu() : closeMenu()));
    row.append(field, count, sort);
    const menu = kit.el('div', 'jt-cm-menu');
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    const line = kit.el('div', 'jt-cm-line');
    const status = kit.el('span', 'jt-cm-status');
    status.setAttribute('aria-live', 'polite');
    const action = kit.el('button', 'jt-cm-action');
    action.type = 'button';
    action.hidden = true;
    action.addEventListener('click', () => {
      if (loading) stopLoading = true;
      else loadMore(Infinity);
    });
    line.append(status, action);
    box.append(row, menu, line);
    return box;
  }

  function place() {
    const header = document.querySelector(`${COMMENTS} ytd-comments-header-renderer`);
    if (!header) return;
    tools ??= build();
    // Between the title row and the box you write in.
    const anchor = header.querySelector(':scope > #red-commenting-div, :scope > #simple-box');
    if (anchor && anchor.previousElementSibling !== tools) anchor.before(tools);
  }

  // ---- Long comments ----

  function openLong() {
    for (const button of document.querySelectorAll(`${COMMENTS} ytd-expander[collapsed] #more:not([data-jt-opened])`)) {
      if (!button.offsetHeight) continue;
      button.setAttribute('data-jt-opened', '');
      button.click();
    }
  }

  // ---- Watching the page ----

  function scan() {
    scanTimer = 0;
    if (!settings.enabled) return;
    if (settings.commentTools) {
      place();
      syncHeader();
      if (query.trim() || filter !== 'all') apply();
    }
    if (settings.commentAutoOpen) openLong();
  }

  function schedule() {
    if (!scanTimer) scanTimer = setTimeout(scan, 200);
  }

  function observe() {
    if (observer || !document.body) return;
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function reset() {
    query = '';
    filter = 'all';
    note = '';
    stopLoading = true;
    CSS.highlights?.delete('jt-find');
    tools?.remove();
    tools = null;
  }

  document.addEventListener('pointerdown', (e) => tools && !e.composedPath().includes(tools) && closeMenu(), true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu(), true);
  document.addEventListener('yt-navigate-start', reset);

  kit.onSettings((next) => {
    settings = next;
    const wanted = settings.enabled && (settings.commentTools || settings.commentAutoOpen);
    if (wanted) {
      if (document.body) observe();
      else document.addEventListener('DOMContentLoaded', observe, { once: true });
      schedule();
    } else {
      observer?.disconnect();
      observer = null;
    }
    if (!settings.enabled || !settings.commentTools) {
      if (tools) reset();
      for (const thread of document.querySelectorAll('[data-jt-cm-hide]')) thread.removeAttribute('data-jt-cm-hide');
    }
  });
})();
