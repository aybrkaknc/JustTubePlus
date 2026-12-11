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

  // The Settings column is as wide as the window allows: 440 to 553px. With
  // Hide parts of YouTube open too, that column's width is taken off first.
  let hostWidth = 0;
  function fitSettings() {
    if (!hostWidth) return;
    const hide = document.body.classList.contains('popup-open') ? 354 + 10 : 0;
    const room = hostWidth - 16 - 338 - 10 - hide; // The panel's margin, the menu card, the gap to Settings.
    document.documentElement.style.setProperty('--settings-w', `${Math.max(440, Math.min(553, Math.floor(room)))}px`);
  }
  window.addEventListener('message', (e) => {
    // The Settings card asks to close the panel after it opened the full page.
    if (embedded && e.origin === location.origin && e.data?.justtube === 'close-menu') return closeMenu();
    if (!embedded || e.source !== window.parent || e.origin !== 'https://www.youtube.com') return;
    const msg = e.data;
    if (!msg || msg.justtube !== 'host' || typeof msg.width !== 'number') return;
    hostWidth = msg.width;
    fitSettings();
  });

  function tellPage(msg) {
    if (embedded) window.parent.postMessage({ justtube: 'panel', ...msg }, 'https://www.youtube.com');
  }

  if (embedded) {
    document.documentElement.classList.add('embedded');
    // The menu does not scroll, so a wheel turn over it would move YouTube's
    // page behind the panel. (The Settings column holds its own scroll, below.)
    document.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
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

  globalThis.JustTubeUI.bindControls();

  const { load, save, onChange } = globalThis.JustTube;
  const $ = (id) => document.getElementById(id);

  /** Closes the menu, or YouTube's panel. */
  const closeMenu = () => (embedded ? tellPage({ close: true }) : window.close());

  // ---- The line under the logo ----

  async function showStatus(settings) {
    const parts = [settings.blockAds ? t('Ad blocking on') : t('Ad blocking off')];
    const saved = Math.round(((await api.storage.local.get('sbSaved').catch(() => ({}))).sbSaved || 0) / 60);
    if (settings.sponsorBlock && saved > 0) parts.push(t('SponsorBlock saved $1', saved >= 60 ? t('$1 h $2 min', Math.floor(saved / 60), saved % 60) : t('$1 min', saved)));
    $('status').textContent = parts.join(' · ');
  }

  // ---- Switches that change more than one setting ----

  const clips = document.querySelector('[data-tile="clips"]');
  const shorts = document.querySelector('[data-tile="shorts"]');

  function showTiles(settings) {
    clips.checked = settings.clipButton || settings.downloadButton;
    shorts.checked = settings.shorts === 'hide';
  }

  clips.addEventListener('change', () => save({ clipButton: clips.checked, downloadButton: clips.checked }));
  shorts.addEventListener('change', () => save({ shorts: shorts.checked ? 'hide' : 'player' }));

  // ---- Package ----

  function showPack(settings) {
    const now = globalThis.JustTubePresets.detect(settings);
    for (const button of document.querySelectorAll('#pack button')) button.setAttribute('aria-pressed', String(button.dataset.pack === now));
  }

  for (const button of document.querySelectorAll('#pack button')) {
    button.addEventListener('click', async () => {
      if (button.dataset.pack === 'custom') return openSettings();
      if (!confirm(t('This changes the settings the setup asks about. Continue?'))) return;
      await globalThis.JustTubePresets.apply(button.dataset.pack);
      api.storage.local.set({ wizardPack: button.dataset.pack }).catch(() => {});
    });
  }

  // ---- This video ----

  async function sendToPage(message) {
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      return tab?.id ? await api.tabs.sendMessage(tab.id, message) : null;
    } catch {
      return null; // Not a YouTube tab: nothing there to answer.
    }
  }

  async function showVideo() {
    const info = await sendToPage({ type: 'jt:page-info' });
    $('not-youtube').hidden = !!info || embedded;
    $('this-video').hidden = !info?.watch || !info.channel;
    if (info?.watch && info.channel) {
      $('video-channel').textContent = info.channel.name;
      $('video-title').textContent = info.title;
    }
  }

  $('block-channel').addEventListener('click', async () => {
    await sendToPage({ type: 'jt:block-channel' });
    closeMenu();
  });
  $('hide-video').addEventListener('click', async () => {
    await sendToPage({ type: 'jt:hide-video' });
    closeMenu();
  });
  $('open-youtube').addEventListener('click', async () => {
    await api.tabs.create({ url: 'https://www.youtube.com/' });
    closeMenu();
  });

  // ---- The footer ----

  async function openSettings() {
    try {
      await api.runtime.sendMessage({ type: 'jt:open-options' });
    } catch {
      try {
        await api.runtime.openOptionsPage();
      } catch {
        await api.tabs?.create({ url: api.runtime.getURL('options/options.html') });
      }
    }
    closeMenu();
  }

  // Settings: the settings page opens as a column beside the menu, like Hide
  // parts of YouTube. Settings is on the left, Hide parts on the right, and
  // both can be open.
  const settingsButton = document.getElementById('open-options');
  const settingsFrame = document.querySelector('.settings-frame');

  function setSettings(open) {
    settingsButton.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('settings-open', open);
    settingsFrame.inert = !open;
    if (open && !settingsFrame.getAttribute('src')) {
      const dark = document.documentElement.dataset.theme;
      settingsFrame.src = settingsFrame.dataset.src + (dark ? `&theme=${dark}` : '');
    }
  }

  function setHideParts(open) {
    toggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('popup-open', open);
    inner.inert = !open;
    fitSettings();
  }

  settingsButton.addEventListener('click', () => {
    if (!hint.hidden) closeHint();
    const open = settingsButton.getAttribute('aria-expanded') !== 'true';
    if (open && !embedded) setHideParts(false); // The toolbar window has room for one.
    setSettings(open);
  });

  $('open-wizard').addEventListener('click', async () => {
    await api.storage.local.remove(['wizardStep', 'wizardPack']).catch(() => {});
    await api.tabs.create({ url: api.runtime.getURL('welcome/welcome.html') });
    closeMenu();
  });

  const render = (settings) => {
    showStatus(settings);
    showTiles(settings);
    showPack(settings);
  };
  load().then(render);
  onChange(render);
  showVideo();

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
    if (open && !embedded) setSettings(false);
    setHideParts(open);
  });
})();
