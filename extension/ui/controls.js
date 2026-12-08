/*
 * Connects the controls in the popup and options page to JustTube's settings.
 *
 * - class="switch" data-setting="key": a checkbox.
 * - class="segmented" data-setting="key": a row of buttons with data-value.
 * - class="select" data-setting="key": a dropdown.
 * - type="range" data-setting="key": a slider for a number. An <output
 *   for="id"> shows its value with a % sign.
 *
 * Each control saves to storage.sync, and every control updates when a setting
 * changes, so the popup, options page and other devices stay the same.
 * data-implied-by="key": the switch is on and locked while that setting is on
 * (data-implied-title says why).
 * data-reflect="key": gets data-value="<value>", for previews that follow a
 * setting, and --value: <value> when it's a number.
 */
(() => {
  'use strict';

  const { load, save, onChange } = globalThis.JustTube;

  function render(root, settings) {
    root.dataset.enabled = String(settings.enabled);

    for (const input of root.querySelectorAll('input[type="checkbox"][data-setting]')) {
      // Switched on and locked while the other setting is on.
      const by = input.dataset.impliedBy;
      const implied = !!by && Boolean(settings[by]);
      input.checked = implied || Boolean(settings[input.dataset.setting]);
      if (!by) continue;
      input.disabled = implied;
      if (implied) input.title = input.dataset.impliedTitle || '';
      else input.removeAttribute('title');
    }

    for (const group of root.querySelectorAll('.segmented[data-setting]')) {
      const value = settings[group.dataset.setting];
      for (const btn of group.querySelectorAll('button[data-value]')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.value === value));
      }
    }

    for (const select of root.querySelectorAll('select[data-setting]')) {
      select.value = String(settings[select.dataset.setting]);
    }

    for (const input of root.querySelectorAll('input[type="range"][data-setting]')) {
      // Not while it's being dragged.
      if (document.activeElement !== input || !input.matches(':active')) input.value = String(settings[input.dataset.setting]);
      showRange(root, input);
    }

    for (const input of root.querySelectorAll('input[type="number"][data-setting]')) {
      if (document.activeElement !== input) input.value = String(settings[input.dataset.setting]);
    }

    // data-show-when="key=value": only shown while the setting has that value.
    for (const el of root.querySelectorAll('[data-show-when]')) {
      const [key, value] = el.dataset.showWhen.split('=');
      el.style.display = String(settings[key]) === value ? '' : 'none';
    }

    for (const el of root.querySelectorAll('[data-reflect]')) {
      const value = settings[el.dataset.reflect];
      el.dataset.value = String(value);
      if (typeof value === 'number') el.style.setProperty('--value', String(value));
    }
  }

  /** Writes a slider's value into its <output> and its fill (--fill). */
  function showRange(root, input) {
    const out = input.id ? root.querySelector(`output[for="${input.id}"]`) : null;
    if (out) out.textContent = `${input.value}%`;
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    input.style.setProperty('--fill', `${((Number(input.value) - min) / (max - min)) * 100}%`);
  }

  function wire(root) {
    for (const input of root.querySelectorAll('input[type="checkbox"][data-setting]')) {
      input.addEventListener('change', () => save({ [input.dataset.setting]: input.checked }));
    }
    for (const group of root.querySelectorAll('.segmented[data-setting]')) {
      group.setAttribute('role', 'group');
      for (const btn of group.querySelectorAll('button[data-value]')) {
        btn.type = 'button';
        btn.addEventListener('click', () => save({ [group.dataset.setting]: btn.dataset.value }));
      }
    }
    for (const select of root.querySelectorAll('select[data-setting]')) {
      select.addEventListener('change', () => save({ [select.dataset.setting]: select.value }));
    }
    for (const input of root.querySelectorAll('input[type="number"][data-setting]')) {
      input.addEventListener('change', () => {
        const value = Number(input.value);
        if (!input.value || !Number.isFinite(value)) return;
        input.value = String(Math.min(Number(input.max), Math.max(Number(input.min), Math.round(value))));
        save({ [input.dataset.setting]: Number(input.value) });
      });
    }
    // Saved when let go (storage.sync limits how often it can be written);
    // the number and previews follow while dragging.
    for (const input of root.querySelectorAll('input[type="range"][data-setting]')) {
      const key = input.dataset.setting;
      input.addEventListener('input', () => {
        showRange(root, input);
        for (const el of root.querySelectorAll(`[data-reflect="${key}"]`)) el.style.setProperty('--value', input.value);
      });
      input.addEventListener('change', () => save({ [key]: Number(input.value) }));
    }
  }

  /** Sets up every control inside `root` (the whole page by default). */
  async function bindControls(root = document.body) {
    wire(root);
    render(root, await load());
    onChange((settings) => render(root, settings));
  }

  globalThis.JustTubeUI = Object.freeze({ bindControls });
})();
