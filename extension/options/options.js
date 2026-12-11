(() => {
  'use strict';

  const { api, load, replaceAll, reset } = globalThis.JustTube;
  const { t, localize } = globalThis.JustTubeI18n;
  const $ = (id) => document.getElementById(id);

  document.documentElement.lang = api.i18n.getUILanguage();
  localize();

  $('version').textContent = `JustTubePlus v${api.runtime.getManifest().version}`;
  globalThis.JustTubeUI.bindControls();
  for (const el of document.querySelectorAll('[data-focus-map]')) globalThis.JustTubeFocusMap.mount(el);

  // Inside the menu's Settings column (popup.js): the sections are tabs, one
  // at a time, and the top bar is left to the menu.
  const params = new URLSearchParams(location.search);
  const panel = params.has('panel');
  if (params.get('theme') === 'light' || params.get('theme') === 'dark') document.documentElement.dataset.theme = params.get('theme');
  if (panel) document.documentElement.classList.add('panel');

  // ---- Side nav: jumps to a section and highlights the one in view ----

  const sections = [...document.querySelectorAll('.section')];
  const navItems = [...document.querySelectorAll('.nav-item[data-section]')];

  function setActive(id) {
    for (const a of navItems) {
      if (a.dataset.section === id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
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

  let ticking = false;
  let heldUntil = 0; // After a click, the item you chose stays until the page stops moving.
  addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (!panel && performance.now() > heldUntil) setActive(current());
      });
    },
    { passive: true },
  );

  /** Panel: shows one section, from the top. */
  function showTab(id) {
    for (const s of sections) s.classList.toggle('is-active', s.id === id);
    setActive(id);
    scrollTo(0, 0);
  }

  for (const a of navItems) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (panel) {
        showTab(a.dataset.section);
        // The bar closes at once; it opens again once the pointer has left it.
        $('nav-bar')?.classList.add('held');
        if (e.detail > 0) a.blur();
        return;
      }
      const target = $(a.dataset.section);
      if (!target || target.hidden) return;
      const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      setActive(a.dataset.section);
      heldUntil = performance.now() + 900;
      history.replaceState(null, '', `#${a.dataset.section}`);
    });
  }

  if (panel) {
    showTab(sections[0].id);
    // One button in every section's head: the same settings, full page, in a new tab.
    const openFull = () => {
      const id = sections.find((s) => s.classList.contains('is-active'))?.id ?? '';
      api.tabs.create({ url: api.runtime.getURL(`options/options.html#${id}`) }).catch(() => {});
      window.parent.postMessage({ justtube: 'close-menu' }, location.origin);
    };
    for (const head of document.querySelectorAll('.section-head')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'open-full';
      b.title = b.ariaLabel = t('Open in full page');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 6H6.5A2.5 2.5 0 0 0 4 8.5v9A2.5 2.5 0 0 0 6.5 20h9a2.5 2.5 0 0 0 2.5-2.5V14"/></svg>';
      b.addEventListener('click', openFull);
      head.append(b);
    }
    $('nav-bar')?.addEventListener('mouseleave', () => $('nav-bar').classList.remove('held'));
  }
  else setActive(location.hash.slice(1) || sections[0].id);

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
    setActive(current());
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
    const file = { app: 'JustTubePlus', version: api.runtime.getManifest().version, settings, history: await readHistory(), blocked: await globalThis.JustTubeBlocklist.load() };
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
