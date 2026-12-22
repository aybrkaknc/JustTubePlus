/*
 * Buttons under and in the video:
 * - Share, Thanks and Report as icons beside Like/Dislike. YouTube keeps them
 *   in ⋮ (Minimal Video Player), so each one clicks the real button, or opens
 *   ⋮ without showing it (html[data-jt-silent]) and clicks its row.
 *   Each can be removed in the settings (hideShare, hideThanks, hideReport).
 * - Save in the player's bottom bar. YouTube's own Save button stays in the
 *   page but hidden; for a click it is put under ours (invisible), so its menu
 *   opens there.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const html = document.documentElement;
  const ACTIONS = 'ytd-watch-metadata #actions ytd-menu-renderer';
  const KEEP_LIKE = 'segmented-like-dislike-button-view-model, ytd-segmented-like-dislike-button-renderer, like-button-view-model, dislike-button-view-model';
  const SHARE = /^(share|payla[sş])/i;
  const THANKS = /^(thanks|te[sş]ekk[uü]r)/i;
  const REPORT = /^(report|bildir)/i;
  const SAVE = /^save\b|kaydet/i;
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const PATHS = {
    share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 4v11M8 8l4-4 4 4',
    thanks: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
    report: 'M5 21V4M5 4h11l-2 4 2 4H5',
    save: 'M7 4h10v16l-5-4-5 4z',
  };

  let settings = { enabled: false };
  let queued = false;
  let probing = false;
  const hasThanks = new Map(); // video ID → its ⋮ menu has Thanks.

  const on = () => settings.enabled && settings.simpleWatch;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** A button's name: its text, or its label. */
  function labelOf(el) {
    const button = el.querySelector('button, a, [role="button"]') ?? el;
    const text = (button.textContent || '').trim().replace(/\s+/g, ' ');
    return text || button.getAttribute('aria-label') || button.getAttribute('title') || el.getAttribute('aria-label') || '';
  }

  /** YouTube's own button under the video (hidden or not) with this name. */
  function nativeItem(pattern) {
    const items = document.querySelectorAll(`${ACTIONS} > :is(#top-level-buttons-computed, #flexible-item-buttons) > *`);
    return [...items].find((item) => !item.matches(KEEP_LIKE) && !item.querySelector(KEEP_LIKE) && pattern.test(labelOf(item)));
  }

  const press = (item) => (item.querySelector('button, a, [role="button"]') ?? item).click();
  const rowText = (row) => (row.textContent || '').replace(/\s+/g, ' ').trim();
  const moreButton = () => [...document.querySelectorAll(`${ACTIONS} > :is(#button-shape, yt-icon-button#button):not([hidden]) button`)].find((b) => b.offsetWidth > 0);

  /** Opens ⋮ without showing it, finds the row, and clicks it (or just closes ⋮). */
  async function throughMenu(pattern, click) {
    const button = moreButton();
    if (!button) return false;
    html.setAttribute('data-jt-silent', '');
    let found = false;
    try {
      button.click();
      let row = null;
      for (let i = 0; i < 10 && !row; i++) {
        await wait(150);
        const list = kit.openMenuList();
        row = list && [...list.children].find((r) => !r.classList.contains('jt-proxy-item') && pattern.test(rowText(r)));
      }
      found = !!row;
      if (row && click) press(row);
      else kit.closeMenu(kit.openMenuList(), button);
    } finally {
      setTimeout(() => html.removeAttribute('data-jt-silent'), 500);
    }
    return found;
  }

  function icon(kind, filled = false) {
    return kit.svg([PATHS[kind]], { size: 24, pathAttrs: filled ? { ...LINE, fill: 'currentColor' } : LINE });
  }

  function actionButton(kind, label, run) {
    const button = kit.el('button', 'jt-act-button');
    button.type = 'button';
    button.dataset.kind = kind;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.append(icon(kind));
    button.addEventListener('click', run);
    return button;
  }

  // ---- Share, Thanks, Report beside Like ----

  function syncGroup() {
    const menu = location.pathname === '/watch' ? document.querySelector(ACTIONS) : null;
    let group = document.querySelector('.jt-act-group');
    if (!on() || !menu || !menu.querySelector(':scope > :is(#button-shape, yt-icon-button#button):not([hidden])')) {
      group?.remove();
      return;
    }
    if (!group) {
      group = kit.el('div', 'jt-act-group');
      group.append(
        actionButton('share', t('Share'), () => {
          const item = nativeItem(SHARE);
          if (item) press(item);
        }),
        actionButton('thanks', t('Thanks'), () => throughMenu(THANKS, true)),
        actionButton('report', t('Report'), () => throughMenu(REPORT, true)),
      );
    }
    const id = kit.watchVideoId();
    const hidden = { share: settings.hideShare || !nativeItem(SHARE), thanks: settings.hideThanks || hasThanks.get(id) !== true, report: settings.hideReport };
    for (const button of group.children) button.hidden = hidden[button.dataset.kind];
    // Same colour and corners as YouTube's ⋮ button (hidden, but still styled).
    const more = menu.querySelector(':scope > :is(#button-shape, yt-icon-button#button) button');
    if (more) {
      const look = getComputedStyle(more);
      if (look.backgroundColor !== 'rgba(0, 0, 0, 0)') group.style.setProperty('--jt-act-bg', look.backgroundColor);
      if (parseFloat(look.borderTopLeftRadius) > 0) group.style.setProperty('--jt-act-radius', look.borderTopLeftRadius);
    }
    const after = menu.querySelector(':scope > #top-level-buttons-computed');
    if (after && group.previousElementSibling !== after) after.after(group);
    // Thanks only shows when ⋮ has it: look once per video.
    if (!settings.hideThanks && id && !hasThanks.has(id) && !probing) {
      probing = true;
      hasThanks.set(id, false);
      throughMenu(THANKS, false).then((found) => {
        hasThanks.set(id, found);
        probing = false;
        schedule();
      });
    }
  }

  /** Without the Minimal Video Player YouTube's own buttons are on show: the
      ones turned off are hidden where they are. */
  function syncRemoved() {
    const off = settings.enabled && !settings.simpleWatch
      ? [settings.hideShare && SHARE, settings.hideThanks && THANKS, settings.hideReport && REPORT].filter(Boolean)
      : [];
    for (const item of document.querySelectorAll(`${ACTIONS} > :is(#top-level-buttons-computed, #flexible-item-buttons) > *`)) {
      const liked = item.matches(KEEP_LIKE) || item.querySelector(KEEP_LIKE);
      item.toggleAttribute('data-jt-removed', !liked && off.some((pattern) => pattern.test(labelOf(item))));
    }
  }

  // ---- Save in the player's bar ----

  function syncSave() {
    const item = on() && settings.saveInBar && location.pathname === '/watch' ? nativeItem(SAVE) : null;
    let own = document.querySelector('.jt-save-button');
    for (const old of document.querySelectorAll('[data-jt-save-moved]')) if (old !== item) old.removeAttribute('data-jt-save-moved');
    if (!item || !document.querySelector('#movie_player .ytp-right-controls')) {
      own?.remove();
      return;
    }
    item.setAttribute('data-jt-save-moved', '');
    if (!own) {
      own = kit.el('button', 'jt-save-button ytp-button');
      own.type = 'button';
      own.title = t('Save');
      own.setAttribute('aria-label', t('Save'));
      own.addEventListener('click', () => {
        const native = nativeItem(SAVE);
        if (!native) return;
        const r = own.getBoundingClientRect();
        native.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
        native.setAttribute('data-jt-save-anchor', '');
        press(native);
        setTimeout(() => {
          native.removeAttribute('data-jt-save-anchor');
          native.style.cssText = '';
        }, 1500);
      });
    }
    const saved = (item.querySelector('button')?.getAttribute('aria-pressed') ?? '') === 'true';
    if (own.dataset.saved !== String(saved) || !own.firstChild) {
      own.dataset.saved = String(saved);
      own.replaceChildren(icon('save', saved));
    }
    kit.placeInBar(own, null);
  }

  function sync() {
    queued = false;
    syncGroup();
    syncRemoved();
    syncSave();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 300);
  }

  let observer = null;

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    document.addEventListener('yt-navigate-finish', schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (settings.enabled) attach();
    schedule();
  });
})();
