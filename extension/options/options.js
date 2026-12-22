(() => {
  'use strict';

  const { api, load, replaceAll, reset } = globalThis.JustTube;
  const { t, localize } = globalThis.JustTubeI18n;
  const $ = (id) => document.getElementById(id);

  document.documentElement.lang = api.i18n.getUILanguage();
  localize();

  globalThis.JustTubeUI.bindControls();

  // Inside the menu's Settings column (popup.js): the sections are tabs, one
  // at a time, and the top bar is left to the menu.
  const params = new URLSearchParams(location.search);
  const panel = params.has('panel');
  if (params.get('theme') === 'light' || params.get('theme') === 'dark') document.documentElement.dataset.theme = params.get('theme');
  if (panel) document.documentElement.classList.add('panel');

  // ---- Descriptions: behind an "i" beside the setting's name ----

  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);

  /** Above the "i", or below it when there's no room; kept inside the window. */
  function showTip(q, text) {
    tip.textContent = text;
    tip.hidden = false;
    const at = q.getBoundingClientRect();
    const left = Math.min(at.left - 12, document.documentElement.clientWidth - tip.offsetWidth - 8);
    const above = at.top - tip.offsetHeight - 6;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${above >= 8 ? above : at.bottom + 6}px`;
  }

  const hideTip = () => {
    tip.hidden = true;
  };
  addEventListener('scroll', hideTip, { capture: true, passive: true });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideTip();
  });

  // Descriptions with an id are status lines that change; they stay in view.
  for (const desc of document.querySelectorAll('.field .row-text > .row-desc:not([id])')) {
    const label = desc.parentElement.querySelector(':scope > .row-label');
    if (!label) continue;
    // A span, not a button: a button would take the row's label from its control.
    const q = document.createElement('span');
    q.className = 'tip-q';
    q.tabIndex = 0;
    q.setAttribute('role', 'img');
    q.setAttribute('aria-label', desc.textContent.trim());
    const show = () => showTip(q, desc.textContent.trim());
    q.addEventListener('mouseenter', show);
    q.addEventListener('focus', show);
    q.addEventListener('mouseleave', hideTip);
    q.addEventListener('blur', hideTip);
    q.addEventListener('click', (e) => {
      e.preventDefault(); // Not a click on the row: the switch stays as it is.
      show();
    });
    label.after(q);
    desc.parentElement.classList.add('has-tip');
  }

  // ---- Side nav: jumps to a section and highlights the one in view ----

  const sections = [...document.querySelectorAll('.section')];
  const navItems = [...document.querySelectorAll('.nav-item[data-section]')];

  // A highlight that slides to the chosen item, so moving between sections shows.
  const navBar = $('nav-bar');
  const indicator = document.createElement('span');
  indicator.className = 'nav-ind still';
  indicator.setAttribute('aria-hidden', 'true');
  navBar.append(indicator); // Not first: the first group label has no top padding.
  let activeId = null;

  function placeIndicator(animate = true) {
    const item = navItems.find((a) => a.dataset.section === activeId);
    indicator.hidden = !item?.offsetHeight;
    if (indicator.hidden) return;
    indicator.classList.toggle('still', !animate);
    indicator.style.height = `${item.offsetHeight}px`;
    indicator.style.transform = `translateY(${item.offsetTop}px)`;
  }

  /** Follows the items while the panel's bar opens or closes (they move as it does). */
  function trackIndicator() {
    const end = performance.now() + 320;
    const tick = () => {
      placeIndicator(false);
      if (performance.now() < end) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  addEventListener('resize', () => placeIndicator(false));
  addEventListener('load', () => placeIndicator(false));
  if (panel) for (const type of ['mouseenter', 'mouseleave', 'focusin', 'focusout']) navBar.addEventListener(type, trackIndicator);

  function setActive(id) {
    for (const a of navItems) {
      if (a.dataset.section === id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
    if (id === activeId) return;
    const first = activeId === null;
    activeId = id;
    placeIndicator(!first);
  }

  /** The section at the top of the screen. */
  function current() {
    const visible = sections.filter((s) => !s.hidden);
    if (!visible.length) return null;
    // At the bottom of the page, the last section is picked.
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) return visible.at(-1).id;
    let id = visible[0].id;
    // A section counts once it reaches where jumping to it puts it.
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    for (const s of visible) if (s.getBoundingClientRect().top <= padding + (parseFloat(getComputedStyle(s).scrollMarginTop) || 0) + 4) id = s.id;
    return id;
  }

  const searching = () => document.body.classList.contains('searching');

  let ticking = false;
  addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        // Only while searching: then the matching sections are stacked.
        if (searching()) setActive(current());
      });
    },
    { passive: true },
  );

  // ---- Pages: one section at a time, its cards in balanced columns ----

  // Tried in order until the page fits the window: the narrowest a column gets
  // (px), and whether rows and gaps are tightened.
  const LAYOUTS = [
    { min: 420, dense: false },
    { min: 360, dense: false },
    { min: 360, dense: true },
    { min: 310, dense: true },
    { min: 310, dense: true, tight: true }, // Short windows.
  ];
  const GAP = 16;
  const cardsOf = new Map(); // section -> its cards, in order
  for (const s of sections) {
    const cards = [...s.querySelectorAll(':scope > .card')];
    if (!cards.length) continue;
    const wrap = document.createElement('div');
    wrap.className = 'section-cols';
    cards[0].before(wrap);
    wrap.append(...cards);
    cardsOf.set(s, cards);
  }

  /**
   * Which column each card goes in: the split with the smallest difference
   * between the tallest and the shortest column, and, among about equal ones,
   * the one that keeps the cards closest to their order. (Tries every split;
   * there are few cards.)
   */
  function split(heights, n) {
    const k = heights.length;
    const assign = new Array(k).fill(0);
    let best = assign.slice();
    let bestCost = Infinity;
    const ORDER_COST = 12; // px of difference one card out of order is worth
    const visit = (i) => {
      if (i === k) {
        const sums = new Array(n).fill(0);
        const counts = new Array(n).fill(0);
        for (let j = 0; j < k; j++) {
          sums[assign[j]] += heights[j];
          counts[assign[j]]++;
        }
        const tall = sums.map((h, c) => h + GAP * Math.max(0, counts[c] - 1));
        let cost = Math.max(...tall) - Math.min(...tall);
        for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) if (assign[a] > assign[b]) cost += ORDER_COST;
        if (cost < bestCost) {
          bestCost = cost;
          best = assign.slice();
        }
        return;
      }
      for (let c = 0; c < n; c++) {
        assign[i] = c;
        visit(i + 1);
      }
    };
    visit(0);
    return best;
  }

  /** Whether a page's cards end inside the window. */
  function fits(wrap) {
    let bottom = wrap.offsetHeight + parseFloat(getComputedStyle(wrap.parentElement).marginBottom)
      + parseFloat(getComputedStyle(wrap.closest('.content')).paddingBottom);
    for (let el = wrap; el; el = el.offsetParent) bottom += el.offsetTop;
    return bottom <= innerHeight;
  }

  /** Lays a page out so it needs no scrolling, if any layout manages that. */
  function balance(s) {
    const wrap = s.querySelector(':scope > .section-cols');
    const cards = cardsOf.get(s);
    if (!wrap || !cards || !wrap.clientWidth) return;
    const use = (layout) => {
      s.classList.toggle('dense', layout.dense);
      s.classList.toggle('tight', !!layout.tight);
      arrange(wrap, cards, layout.min);
    };
    for (const layout of panel ? LAYOUTS.slice(0, 1) : LAYOUTS) {
      use(layout);
      if (fits(wrap)) return;
    }
    // It scrolls either way: no reason to squeeze it.
    use(LAYOUTS[0]);
  }

  /** Puts a page's cards in as many columns as fit, with the columns ending at about the same height. */
  function arrange(wrap, cards, min) {
    const shown = cards.filter((c) => !c.hidden);
    const n = Math.max(1, Math.min(shown.length, Math.floor((wrap.clientWidth + GAP) / (min + GAP))));
    const cols = Array.from({ length: n }, () => {
      const col = document.createElement('div');
      col.className = 'section-col';
      return col;
    });
    wrap.replaceChildren(...cols);
    // Every card in the first column, to measure it at the width a column has.
    cols[0].append(...cards);
    if (n === 1) return;
    const heights = shown.map((c) => c.offsetHeight);
    let where;
    if (shown.length <= 9) where = split(heights, n);
    else {
      // Many cards: each into the shortest column so far.
      const sums = new Array(n).fill(0);
      where = heights.map((h) => {
        const c = sums.indexOf(Math.min(...sums));
        sums[c] += h + GAP;
        return c;
      });
    }
    shown.forEach((c, i) => cols[where[i]].append(c));
    for (const c of cards) if (c.hidden) cols[0].append(c);
  }

  function balanceAll() {
    for (const s of sections) if (!s.hidden && getComputedStyle(s).display !== 'none') balance(s);
  }

  let balancing = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(balancing);
    balancing = requestAnimationFrame(balanceAll);
  }).observe(document.querySelector('.content'));
  // A change of height alone leaves .content's size as it was.
  addEventListener('resize', () => {
    cancelAnimationFrame(balancing);
    balancing = requestAnimationFrame(balanceAll);
  });

  /** Shows one section, from the top. */
  function showTab(id) {
    const from = sections.findIndex((s) => s.classList.contains('is-active'));
    const to = sections.findIndex((s) => s.id === id);
    if (to < 0) return;
    for (const s of sections) {
      s.classList.remove('go-d', 'go-u');
      s.classList.toggle('is-active', s.id === id);
    }
    // The page comes in from the side you moved toward.
    if (from >= 0 && from !== to) sections[to].classList.add(to > from ? 'go-d' : 'go-u');
    setActive(id);
    balance(sections[to]);
    scrollTo(0, 0);
  }

  for (const a of navItems) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      // Picking a page ends a search.
      if (searching()) {
        input.value = '';
        search();
      }
      showTab(a.dataset.section);
      if (panel) {
        // The bar closes at once; it opens again once the pointer has left it.
        $('nav-bar')?.classList.add('held');
        if (e.detail > 0) a.blur();
      } else {
        history.replaceState(null, '', `#${a.dataset.section}`);
      }
    });
  }

  if (panel) {
    // One button in every section's head: the same settings, full page, in a new tab.
    const openFull = () => {
      const id = sections.find((s) => s.classList.contains('is-active'))?.id ?? '';
      api.tabs.create({ url: api.runtime.getURL(`options/options.html#${id}`) }).catch(() => {});
      window.parent.postMessage({ justtube: 'close-menu' }, location.origin);
    };
    for (const head of document.querySelectorAll('.section-head')) {
      const step = document.createElement('span');
      step.className = 'section-step';
      step.textContent = `${sections.indexOf(head.closest('.section')) + 1} / ${sections.length}`;
      head.append(step);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'open-full';
      b.title = b.ariaLabel = t('Open in full page');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 6H6.5A2.5 2.5 0 0 0 4 8.5v9A2.5 2.5 0 0 0 6.5 20h9a2.5 2.5 0 0 0 2.5-2.5V14"/></svg>';
      b.addEventListener('click', openFull);
      head.append(b);
    }
    $('nav-bar')?.addEventListener('mouseleave', () => $('nav-bar').classList.remove('held'));
    showTab(sections[0].id);
  } else {
    const fromHash = () => {
      const id = location.hash.slice(1);
      return sections.some((s) => s.id === id) ? id : sections[0].id;
    };
    showTab(fromHash());
    addEventListener('hashchange', () => {
      if (searching()) {
        input.value = '';
        search();
      }
      showTab(fromHash());
    });
  }

  // ---- Search ----

  const input = $('search');
  const clear = $('search-clear');
  const fields = [...document.querySelectorAll('.field')];

  // Each label's original text, so highlights can be removed.
  const texts = new Map();
  for (const f of fields) {
    for (const el of f.querySelectorAll('.row-label, .row-desc')) texts.set(el, el.textContent);
  }

  function highlight(el, words) {
    const text = texts.get(el);
    el.textContent = '';
    if (!words.length) {
      el.textContent = text;
      return;
    }
    const lower = text.toLowerCase();
    // Highlights every word that matches.
    const marks = [];
    for (const w of words) {
      for (let i = lower.indexOf(w); i !== -1; i = lower.indexOf(w, i + w.length)) marks.push([i, i + w.length]);
    }
    marks.sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [start, end] of marks) {
      if (end <= pos) continue;
      const from = Math.max(start, pos);
      if (from > pos) el.append(text.slice(pos, from));
      const m = document.createElement('mark');
      m.textContent = text.slice(from, end);
      el.append(m);
      pos = end;
    }
    el.append(text.slice(pos));
  }

  function search() {
    const query = input.value.trim().toLowerCase();
    const words = query.split(/\s+/).filter(Boolean);
    clear.hidden = !input.value;
    document.body.classList.toggle('searching', words.length > 0);

    for (const f of fields) {
      const hay = `${f.textContent} ${f.dataset.keywords ?? ''}`.toLowerCase();
      f.hidden = !words.every((w) => hay.includes(w));
      for (const el of f.querySelectorAll('.row-label, .row-desc')) highlight(el, f.hidden ? [] : words);
    }

    // A card with no matching setting is hidden too.
    for (const cards of cardsOf.values()) {
      for (const c of cards) c.hidden = words.length > 0 && !!c.querySelector('.field') && !c.querySelector('.field:not([hidden])');
    }

    let any = false;
    for (const s of sections) {
      s.hidden = !s.querySelector('.field:not([hidden])');
      any ||= !s.hidden;
      const nav = navItems.find((a) => a.dataset.section === s.id);
      nav?.classList.toggle('nav-empty', s.hidden);
    }
    $('no-results').hidden = any;
    $('no-results-query').textContent = input.value.trim();
    if (words.length) scrollTo({ top: 0 });
    balanceAll();
    setActive(words.length ? current() : (sections.find((s) => s.classList.contains('is-active'))?.id ?? current()));
  }

  input.addEventListener('input', search);
  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    input.focus();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    search();
    input.focus();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (input.value) {
      input.value = '';
      search();
    } else {
      input.blur();
    }
  });

  // "/" goes to the search box, like on YouTube.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type="checkbox"]), textarea, select'))) return;
    e.preventDefault();
    input.focus();
    input.select();
  });

  // ---- Custom CSS, shortcuts, setup ----

  const cssInput = $('custom-css');
  api.storage.local.get('customCss').then(({ customCss }) => (cssInput.value = customCss ?? ''), () => {});
  $('save-css').addEventListener('click', async () => {
    await api.storage.local.set({ customCss: cssInput.value });
    const status = $('css-status');
    status.textContent = t('Saved.');
    texts.set(status, status.textContent);
  });
  // Firefox has no shortcuts page to open; it's under Add-ons there.
  $('edit-shortcuts').addEventListener('click', () => api.tabs.create({ url: 'chrome://extensions/shortcuts' }).catch(() => {}));
  // Starts from the first page, not where it was left.
  $('run-setup').addEventListener('click', async () => {
    await api.storage.local.remove(['wizardStep', 'wizardPack']).catch(() => {});
    api.tabs.create({ url: api.runtime.getURL('welcome/welcome.html') });
  });

  // ---- Watch history ----

  const readHistory = async () => (await api.storage.local.get('history')).history ?? {};
  async function showHistoryCount() {
    const el = $('history-count');
    el.textContent = t('Videos: $1', Object.keys(await readHistory()).length);
    texts.set(el, el.textContent);
  }
  showHistoryCount();
  api.storage.onChanged.addListener((changes, area) => area === 'local' && changes.history && showHistoryCount());
  $('clear-history').addEventListener('click', () => {
    if (confirm(t('Delete your whole watch history? This cannot be undone.'))) api.storage.local.remove('history');
  });

  // ---- SponsorBlock: time skipped ----

  async function showSaved() {
    const el = $('sb-saved');
    const minutes = Math.round(((await api.storage.local.get('sbSaved')).sbSaved || 0) / 60);
    el.textContent = minutes >= 60 ? t('$1 h $2 min', Math.floor(minutes / 60), minutes % 60) : t('$1 min', minutes);
    texts.set(el, el.textContent);
  }
  showSaved();
  api.storage.onChanged.addListener((changes, area) => area === 'local' && changes.sbSaved && showSaved());

  // ---- Backup & reset ----

  $('export').addEventListener('click', async () => {
    const settings = await load();
    const file = { app: 'JustTubePlus', version: api.runtime.getManifest().version, settings, history: await readHistory(), blocked: await globalThis.JustTubeBlocklist.load(), feeds: await globalThis.JustTubeFeedStore.load() };
    const blob = new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'justtubeplus-settings.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const status = $('import-status');
  const statusText = status.textContent;
  let statusTimer = 0;
  function say(msg, error = false) {
    status.textContent = msg;
    status.classList.toggle('error', error);
    texts.set(status, msg);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      status.textContent = statusText;
      status.classList.remove('error');
      texts.set(status, statusText);
    }, 5000);
  }

  $('import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const settings = data?.settings ?? data;
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('not settings');
      await replaceAll(settings);
      // The block list from the file replaces this one.
      if (data.feeds && typeof data.feeds === 'object') {
        await globalThis.JustTubeFeedStore.edit((d) => Object.assign(d, globalThis.JustTubeFeedStore.normalize(data.feeds)));
      }
      if (data.blocked && typeof data.blocked === 'object') {
        await globalThis.JustTubeBlocklist.edit((d) => Object.assign(d, globalThis.JustTubeBlocklist.normalize(data.blocked)));
      }
      // Watch history from the file is added to what's here.
      if (data.history && typeof data.history === 'object' && !Array.isArray(data.history)) {
        const entries = Object.entries(data.history).filter(([, v]) => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite));
        await api.storage.local.set({ history: { ...(await readHistory()), ...Object.fromEntries(entries) } });
      }
      say(t('Imported from $1.', file.name));
    } catch {
      say(t("That file isn't a JustTubePlus settings file."), true);
    }
  });

  $('reset').addEventListener('click', () => {
    if (confirm(t('Put every JustTubePlus setting back to its default?'))) reset();
  });
})();
