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

  // The Settings column is as wide as the window allows: 380 to 440px.
  let hostWidth = 0;
  function fitSettings() {
    if (!hostWidth) return;
    const room = hostWidth - 16 - 338 - 10; // The panel's margin, the menu card, the gap to Settings.
    document.documentElement.style.setProperty('--settings-w', `${Math.max(380, Math.min(440, Math.floor(room)))}px`);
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
    new ResizeObserver(() => tellSize()).observe(document.body);
  }

  /*
   * The size of YouTube's panel. While Settings is open it is the full width
   * from the first frame: the page resizes the panel a frame late, which made
   * the menu shake if it grew along with the column. The spare room is
   * see-through, and the cards stay at the right edge (popup.css).
   */
  function tellSize() {
    if (!embedded) return;
    const r = document.body.getBoundingClientRect();
    let width = r.width;
    if (document.body.classList.contains('settings-open')) {
      const column = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--settings-w')) || 440;
      width = Math.max(width, document.querySelector('.popup-col').offsetWidth + 10 + column);
    }
    tellPage({ height: Math.ceil(r.height), width: Math.ceil(width) });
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
    if (!settings.enabled) return void ($('status').textContent = t('JustTubePlus is off'));
    const parts = [settings.blockAds ? t('Ad blocking on') : t('Ad blocking off')];
    const saved = Math.round(((await api.storage.local.get('sbSaved').catch(() => ({}))).sbSaved || 0) / 60);
    if (settings.sponsorBlock && saved > 0) parts.push(t('SponsorBlock saved $1', saved >= 60 ? t('$1 h $2 min', Math.floor(saved / 60), saved % 60) : t('$1 min', saved)));
    $('status').textContent = parts.join(' · ');
  }

  // ---- Hide Shorts: one choice of the three the setting has ----

  const shorts = document.querySelector('[data-tile="shorts"]');

  function showShorts(settings) {
    shorts.checked = settings.shorts === 'hide';
  }

  shorts.addEventListener('change', () => save({ shorts: shorts.checked ? 'hide' : 'player' }));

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
    const onVideo = !!info?.watch && !!info.channel;
    $('this-video').hidden = !onVideo;
    // Videos per row: on YouTube's lists, where it shows at once.
    $('feed-block').hidden = onVideo || (!info && !embedded);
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

  // Settings: the settings page opens as a column beside the menu.
  const settingsButton = document.getElementById('open-options');
  const settingsFrame = document.querySelector('.settings-frame');

  function loadSettings() {
    if (settingsFrame.getAttribute('src')) return;
    const dark = document.documentElement.dataset.theme;
    settingsFrame.src = settingsFrame.dataset.src + (dark ? `&theme=${dark}` : '');
  }
  // Loaded once the menu is up, still closed: loading it as the column opened
  // froze the slide for a few frames.
  setTimeout(loadSettings, 250);

  function setSettings(open) {
    if (open) loadSettings();
    settingsButton.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('settings-open', open);
    settingsFrame.inert = !open;
    tellSize();
  }

  $('open-full').addEventListener('click', () => {
    if (!hint.hidden) closeHint();
    openSettings();
  });

  settingsButton.addEventListener('click', () => {
    if (!hint.hidden) closeHint();
    const open = settingsButton.getAttribute('aria-expanded') !== 'true';
    setSettings(open);
  });

  $('open-wizard').addEventListener('click', async () => {
    await api.storage.local.remove(['wizardStep', 'wizardPack']).catch(() => {});
    await api.tabs.create({ url: api.runtime.getURL('welcome/welcome.html') });
    closeMenu();
  });

  const render = (settings) => {
    showStatus(settings);
    showShorts(settings);
    // Switched off, only the switch and the footer stay.
    document.body.classList.toggle('jt-off', !settings.enabled);
  };
  load().then(render);
  onChange(render);
  showVideo();

})();
