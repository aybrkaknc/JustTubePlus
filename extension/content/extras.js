/*
 * - Home opens Subscriptions instead.
 * - Your own CSS (storage.local customCss: too big for synced settings).
 * - Keyboard shortcuts, passed on from background.js.
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const html = document.documentElement;

  let settings = { enabled: false };
  let css = '';
  let style = null;

  function redirectHome() {
    if (settings.enabled && settings.homeRedirect && location.pathname === '/') location.replace('/feed/subscriptions');
  }

  function applyCss() {
    if (!settings.enabled || !css) {
      style?.remove();
      return;
    }
    style ??= kit.el('style');
    style.id = 'jt-custom-css';
    style.textContent = css;
    // Last in <html>, so it wins over YouTube's and JustTube's styles.
    if (!style.isConnected) html.append(style);
  }

  api.storage.local.get('customCss').then(
    ({ customCss }) => {
      css = typeof customCss === 'string' ? customCss : '';
      applyCss();
    },
    () => {},
  );
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.customCss) return;
    css = changes.customCss.newValue ?? '';
    applyCss();
  });

  api.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== 'jt:command' || !settings.enabled) return;
    if (msg.command === 'speed-up' || msg.command === 'speed-down') {
      document.dispatchEvent(new CustomEvent('justtube:speed', { detail: msg.command.slice(6) }));
    } else {
      globalThis.JustTubeTools.run(msg.command);
    }
  });

  document.addEventListener('yt-navigate-finish', redirectHome);

  kit.onSettings((next) => {
    settings = next;
    redirectHome();
    applyCss();
  });
})();
