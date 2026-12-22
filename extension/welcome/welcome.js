/*
 * First-time setup: a full page of steps. Each control saves as soon as it is
 * changed (controls.js), so leaving at any point keeps what was chosen. Where
 * the wizard stands is kept in storage.local (wizardStep, wizardPack).
 */
(() => {
  'use strict';

  const api = globalThis.JustTube.api;
  const { load, onChange } = globalThis.JustTube;
  const { t, localize } = globalThis.JustTubeI18n;
  const $ = (id) => document.getElementById(id);

  const all = [...document.querySelectorAll('.step')];
  // The helper only exists for Windows.
  const steps = all.filter((step) => step.dataset.step !== 'downloads' || globalThis.JustTubeHelper.windows());
  for (const step of all) if (!steps.includes(step)) step.remove();

  let current = 0;
  let pack = 'custom'; // Until one is chosen, the pages are the choices.
  let picked = false; // A package card was chosen.
  let edited = false; // Something was changed by hand after a package.
  let help = null;

  const store = (patch) => api.storage.local.set(patch).catch(() => {});

  // ---- The steps ----

  function buildRail() {
    const rail = $('rail');
    rail.replaceChildren();
    steps.forEach((step, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'wz-rail-item';
      item.dataset.index = String(index);
      const mark = document.createElement('span');
      mark.className = 'wz-rail-mark';
      const name = document.createElement('span');
      name.textContent = t(step.dataset.name);
      item.append(mark, name);
      item.addEventListener('click', () => show(index));
      rail.append(item);
    });
    const dots = $('dots');
    dots.replaceChildren(...steps.map(() => document.createElement('i')));
  }

  function show(index) {
    current = Math.min(Math.max(index, 0), steps.length - 1);
    steps.forEach((step, i) => (step.hidden = i !== current));
    for (const item of $('rail').children) {
      const i = Number(item.dataset.index);
      item.toggleAttribute('data-current', i === current);
      item.toggleAttribute('data-done', i < current);
      item.querySelector('.wz-rail-mark').textContent = i < current ? '✓' : String(i + 1);
      if (i === current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
    [...$('dots').children].forEach((dot, i) => dot.toggleAttribute('data-on', i <= current));
    const last = current === steps.length - 1;
    $('back').hidden = current === 0;
    $('next').hidden = last;
    $('skip').hidden = last;
    $('progress').textContent = t('Step $1 of $2', current + 1, steps.length);
    updateNext();
    help.page(steps[current]);
    if (steps[current].dataset.step === 'ready') renderSummary();
    scrollTo({ top: 0 });
    store({ wizardStep: current });
  }

  // ---- Packages ----

  function markPack(next) {
    pack = next;
    picked = true;
    for (const button of document.querySelectorAll('.wz-pack')) button.setAttribute('aria-checked', String(button.dataset.pack === pack));
    store({ wizardPack: pack });
    updateNext();
  }

  /** On the first page, a ready package turns Next into "Complete setup". */
  const finishing = () => current === 0 && picked && pack !== 'custom';

  function updateNext() {
    $('next').textContent = finishing() ? t('Complete setup') : t('Next');
  }

  // A ready package is applied when chosen; "Complete setup" then opens the last page.
  async function choosePack(next) {
    // Choosing again replaces what was chosen by hand on later pages.
    if (edited && next !== 'custom' && !confirm(t('This replaces the choices you made by hand. Continue?'))) return;
    markPack(next);
    edited = false;
    await globalThis.JustTubePresets.apply(next);
  }

  // A change made by hand after a package turns it into Custom.
  function watchEdits() {
    const main = document.querySelector('.wz-main');
    const changed = (e) => {
      if (!e.isTrusted || e.target.closest?.('.wz-packs') || !e.target.closest?.('[data-setting], [data-toggle]')) return;
      edited = true;
      if (pack !== 'custom') markPack('custom');
    };
    main.addEventListener('change', changed);
    main.addEventListener('click', changed);
  }

  // ---- The last page ----

  const NAMES = { recommended: () => t('Recommended'), plain: () => t('Plain'), custom: () => t('Custom') };

  async function renderSummary() {
    const s = await load();
    const onOff = (value) => (value ? t('On') : t('Off'));
    const rows = [
      [t('Package'), NAMES[pack]()],
      [t('Ad blocking'), onOff(s.blockAds)],
      [t('SponsorBlock'), onOff(s.sponsorBlock)],
      [t('Quick look'), { auto: t('Automatic'), modifier: t('Key and click'), off: t('Off') }[s.glanceMode]],
      [t('Dislike counts'), onOff(s.showDislikes)],
      [t('Clip and Download buttons'), onOff(s.clipButton || s.downloadButton)],
    ];
    if (globalThis.JustTubeHelper.windows()) {
      const state = globalThis.JustTubeHelper.state();
      rows.push([t('Download helper'), state === 'ready' ? t('Ready') : t('Not set up')]);
    }
    const card = $('summary');
    card.replaceChildren();
    for (const [name, value] of rows) {
      const row = document.createElement('div');
      row.className = 'wz-sum-row';
      const label = document.createElement('span');
      label.textContent = name;
      const state = document.createElement('span');
      state.textContent = value;
      row.append(label, state);
      card.append(row);
    }
  }

  // ---- Start ----

  document.documentElement.lang = (globalThis.browser ?? globalThis.chrome).i18n.getUILanguage();
  localize();
  globalThis.JustTubeUI.bindControls();
  help = globalThis.JustTubeHelp.mount($('help'), document.querySelector('.wz-main'));
  buildRail();
  watchEdits();

  for (const button of document.querySelectorAll('.wz-pack')) button.addEventListener('click', () => choosePack(button.dataset.pack));
  $('next').addEventListener('click', () => show(finishing() ? steps.length - 1 : current + 1));
  $('back').addEventListener('click', () => show(current - 1));
  $('skip').addEventListener('click', () => show(steps.length - 1));
  document.addEventListener('wizard:helper', () => steps[current]?.dataset.step === 'ready' && renderSummary());
  onChange(() => steps[current]?.dataset.step === 'ready' && renderSummary());

  // Enter goes on, Shift+Enter goes back (not while pressing a button or choosing from a list).
  addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.closest?.('button, select, a, input[type="range"]')) return;
    e.preventDefault();
    if (e.shiftKey) show(current - 1);
    else $('next').click();
  });

  api.storage.local.get(['wizardStep', 'wizardPack']).then((saved) => {
    if (NAMES[saved.wizardPack]) markPack(saved.wizardPack);
    show(Number.isInteger(saved.wizardStep) ? saved.wizardStep : 0);
  }, () => show(0));
})();
