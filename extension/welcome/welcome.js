/*
 * First-time setup: one group of settings per step. Each control saves as soon
 * as it's changed (controls.js), so skipping keeps what's been chosen.
 */
(() => {
  'use strict';

  const { t, localize } = globalThis.JustTubeI18n;
  const $ = (id) => document.getElementById(id);
  const steps = [...document.querySelectorAll('.step')];
  let current = 0;

  function show(index) {
    current = Math.min(Math.max(index, 0), steps.length - 1);
    steps.forEach((step, i) => (step.hidden = i !== current));
    const last = current === steps.length - 1;
    $('back').hidden = current === 0;
    $('next').hidden = last;
    $('skip').hidden = last;
    $('progress').textContent = t('Step $1 of $2', current + 1, steps.length);
  }

  document.documentElement.lang = (globalThis.browser ?? globalThis.chrome).i18n.getUILanguage();
  localize();
  globalThis.JustTubeUI.bindControls();
  $('next').addEventListener('click', () => show(current + 1));
  $('back').addEventListener('click', () => show(current - 1));
  $('skip').addEventListener('click', () => show(steps.length - 1));
  show(0);
})();
