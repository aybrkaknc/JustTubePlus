/*
 * The font rows on the settings page: the list of fonts on this computer, a
 * mark on each for Turkish letters, and a sample that follows the choices.
 *
 * Where the browser can't list fonts (Firefox), the name is typed instead.
 */
(() => {
  'use strict';

  const { load, save, onChange } = globalThis.JustTube;
  const { t } = globalThis.JustTubeI18n;
  const { AREAS, stack } = globalThis.JustTubeType;

  const TURKISH = [...'çÇğĞıİöÖşŞüÜ'];
  const canList = typeof globalThis.queryLocalFonts === 'function';
  const pickers = [...document.querySelectorAll('[data-font]')];
  let settings = null;
  let families = []; // Fonts on this computer.

  // ---- What a font can draw ----

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const pen = canvas.getContext('2d', { willReadFrequently: true });

  /** Does `text` come from `family` itself, not from what stands in for it? */
  function draws(family, text) {
    const [a, b] = ['serif', 'monospace'].map((fallback) => {
      pen.clearRect(0, 0, 48, 48);
      pen.font = `24px "${family}", ${fallback}`;
      pen.fillText(text, 8, 32);
      return pen.getImageData(0, 0, 48, 48).data.join();
    });
    return a === b;
  }

  const known = new Map();
  /** { installed, turkish } for a font setting's value. */
  function check(value) {
    if (value in NAMES) return { installed: true, turkish: true };
    if (!known.has(value)) {
      // Icon fonts have no letters, but the list says they're there.
      const installed = families.includes(value) || (draws(value, 'm') && draws(value, 'W'));
      known.set(value, { installed, turkish: installed && TURKISH.every((c) => draws(value, c)) });
    }
    return known.get(value);
  }

  function badge(turkish) {
    const el = document.createElement('span');
    el.className = 'tr-badge';
    el.title = turkish ? t('Has Turkish letters') : t('Missing Turkish letters');
    const mark = document.createElement('b');
    mark.className = turkish ? 'yes' : 'no';
    mark.textContent = turkish ? '✓' : '✕';
    el.append('TR ', mark);
    return el;
  }

  // ---- Lists ----

  const NAMES = { 'space-grotesk': 'Space Grotesk', inter: 'Inter', youtube: "YouTube's" };

  function option(value) {
    const el = document.createElement('option');
    el.value = value;
    const name = document.createElement('span');
    name.textContent = value ? (NAMES[value] ?? value) : t('Same as general');
    el.append(name);
    if (value && !NAMES[value]) {
      const { installed, turkish } = check(value);
      // A symbol font's own letters wouldn't spell its name.
      if (installed && turkish) name.style.fontFamily = `"${value}"`;
      if (installed) el.append(badge(turkish));
    }
    return el;
  }

  function fill(select) {
    const key = select.dataset.font;
    const current = settings[key];
    const values = [...(key === 'font' ? [] : ['']), 'space-grotesk', 'inter', 'youtube', ...families];
    // A font from another computer stays chosen.
    if (!values.includes(current)) values.push(current);
    const signature = values.join('|');
    if (select.dataset.signature !== signature) {
      select.dataset.signature = signature;
      for (const old of select.querySelectorAll('option')) old.remove();
      select.append(...values.map(option));
    }
    select.value = current;
  }

  /** The typed version: the value and what's known about it. */
  function show(input) {
    const value = settings[input.dataset.font];
    if (document.activeElement !== input) input.value = NAMES[value] ?? value;
    const state = input.nextElementSibling;
    state.textContent = '';
    if (!value || NAMES[value]) return;
    const { installed, turkish } = check(value);
    state.append(installed ? badge(turkish) : t('Not installed'));
  }

  function toInput(select) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'font-input';
    input.dataset.font = select.dataset.font;
    input.setAttribute('list', 'font-names');
    input.setAttribute('aria-label', select.getAttribute('aria-label'));
    input.placeholder = select.dataset.font === 'font' ? 'Space Grotesk' : t('Same as general');
    input.addEventListener('change', () => {
      const typed = input.value.trim();
      const name = Object.keys(NAMES).find((k) => NAMES[k].toLowerCase() === typed.toLowerCase() || k === typed.toLowerCase());
      save({ [input.dataset.font]: name ?? typed });
    });
    const state = document.createElement('span');
    state.className = 'font-state';
    select.replaceWith(input, state);
    return input;
  }

  // ---- Sample ----

  function sample() {
    for (const el of document.querySelectorAll('[data-sample]')) {
      const area = el.dataset.sample;
      const size = settings[`font${area}Size`];
      const weight = settings[`font${area}Weight`];
      el.style.fontFamily = stack(settings[`font${area}`] || settings.font);
      el.style.zoom = size / 100;
      el.style.fontWeight = weight === 'default' ? '' : weight;
    }
  }

  function render() {
    for (const el of pickers) (el.tagName === 'SELECT' ? fill : show)(el);
    sample();
  }

  // ---- The list from the computer ----

  const button = document.getElementById('list-fonts');
  const status = document.getElementById('list-fonts-status');

  async function listFonts() {
    try {
      const fonts = await globalThis.queryLocalFonts();
      families = [...new Set(fonts.map((f) => f.family))].filter((f) => !/["\;{}<>]/.test(f)).sort((a, b) => a.localeCompare(b));
      button.hidden = families.length > 0;
      if (families.length) status.textContent = t('Fonts on this computer: $1', families.length);
      render();
    } catch (err) {
      console.warn('[JustTube] could not list fonts', err);
      status.textContent = t("The browser didn't allow reading the fonts.");
    }
  }

  async function start() {
    settings = await load();
    if (canList) {
      button.addEventListener('click', listFonts);
      const allowed = await navigator.permissions.query({ name: 'local-fonts' }).catch(() => null);
      if (allowed?.state === 'granted') await listFonts();
    } else {
      for (let i = 0; i < pickers.length; i++) pickers[i] = toInput(pickers[i]);
      button.hidden = true;
      status.textContent = t("This browser can't list your fonts. Type a font's name.");
    }
    render();
    onChange((next) => {
      settings = next;
      render();
    });
  }

  start();
})();
