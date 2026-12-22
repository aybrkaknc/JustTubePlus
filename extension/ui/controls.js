/*
 * Connects the controls in the popup and options page to JustTube's settings.
 *
 * - class="switch" data-setting="key": a checkbox.
 * - class="segmented" data-setting="key": a row of buttons with data-value.
 * - class="select" data-setting="key": a dropdown.
 * - type="number" data-setting="key": a box with - and + and its unit
 *   (data-unit="min", "%" or "px") inside.
 * - type="range" data-setting="key": a slider for a number. An <output
 *   for="id"> shows its value with a % sign.
 *
 * Each control saves to storage.sync, and every control updates when a setting
 * changes, so the popup, options page and other devices stay the same.
 * - class="segmented" with button[data-toggle="key"]: each switches one setting.
 *
 * data-implied-by="key": the switch is on and locked while that setting is on
 * (data-implied-title says why).
 */
(() => {
  'use strict';

  const { load, save, onChange } = globalThis.JustTube;

  // Controls that stand for more than one setting: how to read the choice from
  // the settings, and what picking a value saves.
  const VIRTUAL = {
    // Theme, and the shade of the dark one.
    themePick: {
      read: (s) => (s.theme === 'dark' && s.themeShade !== 'default' ? s.themeShade : s.theme),
      write: (v) => (v === 'system' || v === 'light' || v === 'dark' ? { theme: v, themeShade: 'default' } : { theme: 'dark', themeShade: v }),
    },
    channelOpen: {
      read: (s) => (s.channelHideHome ? 'hide' : s.channelVideos ? 'videos' : 'keep'),
      write: (v) => ({ channelVideos: v !== 'keep', channelHideHome: v === 'hide' }),
    },
    homeOpen: {
      read: (s) => (s.homeRedirect ? 'subs' : s.searchHome ? 'search' : 'normal'),
      write: (v) => ({ searchHome: v === 'search', homeRedirect: v === 'subs' }),
    },
    floatPick: {
      read: (s) => (s.floatPlayer ? s.floatSize : 'off'),
      write: (v) => (v === 'off' ? { floatPlayer: false } : { floatPlayer: true, floatSize: v }),
    },
    adSound: {
      read: (s) => (!s.adSkip ? 'off' : s.adMusic ? 'music' : 'silent'),
      write: (v) => (v === 'off' ? { adSkip: false } : { adSkip: true, adMusic: v === 'music' }),
    },
  };

  const valueOf = (key, s) => (VIRTUAL[key] ? VIRTUAL[key].read(s) : String(s[key]));
  const patchFor = (key, v) => (VIRTUAL[key] ? VIRTUAL[key].write(v) : { [key]: v });

  /** "key=value" or "key!=value"; several, space-separated, must all hold. */
  const holds = (rule, s) =>
    rule.split(' ').every((part) => {
      const [, key, not, value] = part.match(/^(\w+?)(!?)=(.*)$/);
      return (String(s[key]) === value) !== !!not;
    });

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
      const value = valueOf(group.dataset.setting, settings);
      for (const btn of group.querySelectorAll('button[data-value]')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.value === value));
      }
    }

    // Buttons that each switch one setting; pressed means on.
    for (const btn of root.querySelectorAll('button[data-toggle]')) {
      const implied = !!btn.dataset.implied && holds(btn.dataset.implied, settings);
      btn.setAttribute('aria-pressed', String(implied || !!settings[btn.dataset.toggle]));
      btn.disabled = implied;
    }

    for (const select of root.querySelectorAll('select[data-setting]')) {
      select.value = valueOf(select.dataset.setting, settings);
    }

    for (const input of root.querySelectorAll('input[type="range"][data-setting]')) {
      // Not while it's being dragged.
      if (document.activeElement !== input || !input.matches(':active')) input.value = String(settings[input.dataset.setting]);
      showRange(root, input);
    }

    for (const input of root.querySelectorAll('input.num-input[data-setting]')) {
      if (document.activeElement !== input) input.value = String(settings[input.dataset.setting]);
      input.dispatchEvent(new Event('jt:value'));
    }

    // data-show-when: only shown while the rule holds (see holds).
    for (const el of root.querySelectorAll('[data-show-when]')) {
      el.style.display = holds(el.dataset.showWhen, settings) ? '' : 'none';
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

  /** A number box: the value and its unit inside, - and + side by side. */
  function numberBox(input) {
    const { t } = globalThis.JustTubeI18n;
    const min = Number(input.min);
    const max = Number(input.max);
    const step = Number(input.step) || 1;
    const wrap = document.createElement('span');
    wrap.className = 'num';
    const unit = document.createElement('span');
    unit.className = 'num-unit';
    unit.textContent = input.dataset.unit === 'min' ? t('min') : (input.dataset.unit ?? '');
    const buttons = document.createElement('span');
    buttons.className = 'num-buttons';
    const make = (label, path) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${path}"/></svg>`;
      return b;
    };
    const less = make(t('Decrease'), 'M2 6h8');
    const more = make(t('Increase'), 'M2 6h8M6 2v8');
    buttons.append(less, more);
    input.className = 'num-input';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.replaceWith(wrap);
    wrap.append(input, unit, buttons);

    const clamp = (v) => Math.min(max, Math.max(min, v));
    const sync = () => {
      const v = Number(input.value);
      less.disabled = v <= min;
      more.disabled = v >= max;
    };
    const nudge = (dir) => {
      const v = Number(input.value);
      input.value = String(clamp((Number.isFinite(v) ? v : min) + dir * step));
      sync();
    };
    const commit = () => input.dispatchEvent(new Event('change', { bubbles: true }));
    let timer = 0;
    const stop = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = 0;
      commit();
    };
    for (const [button, dir] of [[less, -1], [more, 1]]) {
      button.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        nudge(dir);
        // Held down: speeds up after a short wait.
        timer = setTimeout(function again() {
          nudge(dir);
          timer = setTimeout(again, 70);
        }, 400);
      });
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, stop);
      // Keyboard: Enter or Space.
      button.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        nudge(dir);
        commit();
      });
    }
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      nudge(e.key === 'ArrowUp' ? 1 : -1);
      commit();
    });
    // Scrolling over the box steps it; saved once the wheel stops.
    let wheelTimer = 0;
    wrap.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        nudge(e.deltaY < 0 ? 1 : -1);
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(commit, 300);
      },
      { passive: false },
    );
    for (const type of ['input', 'change', 'jt:value']) input.addEventListener(type, sync);
    sync();
  }

  /** Lists with the dropdown drawn in our colours, where the browser can. */
  function themedSelect(select) {
    if (!CSS.supports('appearance', 'base-select') || select.querySelector(':scope > button')) return;
    const button = document.createElement('button');
    button.append(document.createElement('selectedcontent'));
    select.prepend(button);
  }

  function wire(root) {
    for (const select of root.querySelectorAll('select.select')) themedSelect(select);
    for (const input of root.querySelectorAll('input[type="number"][data-setting]')) numberBox(input);
    for (const input of root.querySelectorAll('input[type="checkbox"][data-setting]')) {
      input.addEventListener('change', () => save({ [input.dataset.setting]: input.checked }));
    }
    for (const group of root.querySelectorAll('.segmented[data-setting]')) {
      group.setAttribute('role', 'group');
      for (const btn of group.querySelectorAll('button[data-value]')) {
        btn.type = 'button';
        btn.addEventListener('click', () => save(patchFor(group.dataset.setting, btn.dataset.value)));
      }
    }
    for (const select of root.querySelectorAll('select[data-setting]')) {
      select.addEventListener('change', () => save(patchFor(select.dataset.setting, select.value)));
    }
    for (const btn of root.querySelectorAll('button[data-toggle]')) {
      btn.type = 'button';
      btn.addEventListener('click', () => save({ [btn.dataset.toggle]: btn.getAttribute('aria-pressed') !== 'true' }));
    }
    for (const input of root.querySelectorAll('input.num-input[data-setting]')) {
      input.addEventListener('change', () => {
        const value = Number(input.value);
        if (!input.value || !Number.isFinite(value)) return;
        input.value = String(Math.min(Number(input.max), Math.max(Number(input.min), Math.round(value))));
        save({ [input.dataset.setting]: Number(input.value) });
      });
    }
    // Saved when let go (storage.sync limits how often it can be written);
    // the number follows while dragging.
    for (const input of root.querySelectorAll('input[type="range"][data-setting]')) {
      const key = input.dataset.setting;
      input.addEventListener('input', () => {
        showRange(root, input);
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
