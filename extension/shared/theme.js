/*
 * Light or dark for the extension's own pages: the Theme setting, or the
 * computer's when it is "system". A page opened inside YouTube is told
 * (?theme=) and keeps that.
 */
(() => {
  'use strict';

  const { load, onChange } = globalThis.JustTube;
  const root = document.documentElement;
  const told = new URLSearchParams(location.search).get('theme');

  function paint(s) {
    root.dataset.shade = s.themeShade;
    if (told === 'light' || told === 'dark') return;
    if (s.theme === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = s.theme;
  }

  load().then(paint);
  onChange(paint);
})();
