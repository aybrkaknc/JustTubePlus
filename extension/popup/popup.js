(() => {
  'use strict';

  const { api } = globalThis.JustTube;

  const { t, localize } = globalThis.JustTubeI18n;
  document.documentElement.lang = api.i18n.getUILanguage();
  localize();

  // Opened from the settings button in YouTube's top bar. Matches YouTube's
  // light/dark mode and tells the page how big the panel is.
  const params = new URLSearchParams(location.search);
  const embedded = params.has('embedded') && window.parent !== window;
  const forcedTheme = params.get('theme');
  if (forcedTheme === 'light' || forcedTheme === 'dark') document.documentElement.dataset.theme = forcedTheme;

  function tellPage(msg) {
    if (embedded) window.parent.postMessage({ justtube: 'panel', ...msg }, 'https://www.youtube.com');
  }

  if (embedded) {
    document.documentElement.classList.add('embedded');
    // Reports the size every frame, so the panel grows with the side column.
    new ResizeObserver(() => {
      const r = document.body.getBoundingClientRect();
      tellPage({ height: Math.ceil(r.height), width: Math.ceil(r.width) });
    }).observe(document.body);
  }

  // First open after installing: a note that more settings are in All
  // settings (background.js sets showSettingsHint).
  const hint = document.getElementById('settings-hint');
  function closeHint() {
    hint.hidden = true;
    api.storage.local.remove('showSettingsHint').catch(() => {});
  }
  api.storage.local.get('showSettingsHint').then((s) => (hint.hidden = !s.showSettingsHint), () => {});
  document.getElementById('settings-hint-close').addEventListener('click', closeHint);

  // Closes only once the settings tab is open: Firefox drops the request if
  // the menu goes away first.
  document.getElementById('open-options').addEventListener('click', async () => {
    if (!hint.hidden) closeHint();
    try {
      await api.runtime.sendMessage({ type: 'jt:open-options' });
    } catch {
      try {
        await api.runtime.openOptionsPage();
      } catch {
        await api.tabs?.create({ url: api.runtime.getURL('options/options.html') });
      }
    }
    if (embedded) tellPage({ close: true });
    else window.close();
  });

  globalThis.JustTubeUI.bindControls();

  // Hide parts of YouTube: opens the map in a column beside the menu.
  const toggle = document.querySelector('.hide-parts-toggle');
  const inner = document.querySelector('.hide-parts-inner');
  const count = document.getElementById('hide-parts-count');
  const mapRoot = document.querySelector('[data-focus-map]');
  mapRoot.addEventListener('fmap-change', (e) => {
    count.dataset.n = String(e.detail);
    count.textContent = e.detail ? t('$1 hidden', e.detail) : t('None hidden');
  });
  globalThis.JustTubeFocusMap.mount(mapRoot);
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('popup-open', open);
    inner.inert = !open;
  });
})();
