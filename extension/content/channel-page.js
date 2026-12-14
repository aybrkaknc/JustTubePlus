/*
 * Channel pages: the parts that need YouTube's own data.
 *
 * Runs in the page (manifest "world": "MAIN") because YouTube keeps some data
 * on the element (`el.data`), and only the page can read it. Only runs on
 * channel pages.
 *
 * 1. Memberships: marks the header's Join button and its offer line ("£0 for
 *    1st month…") with `data-jt-membership`. declutter.css hides them while
 *    "Hide memberships" is on. Works in any language.
 *
 * 2. Sort chips: on channels with members-only videos, YouTube puts the sort
 *    order in a dropdown ("Latest ▾"). This shows the options as chips instead.
 *    Clicking one picks the option in YouTube's hidden dropdown
 *    (html[data-jt-sorting], layout.css), so YouTube does the sorting.
 *
 * 3. Tabs: names each tab by its address (data-jt-tab="home", "posts"…), so
 *    declutter.css can leave the chosen ones out in any language, and keeps the
 *    line under the open tab in place.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const CHANNEL_PAGE = /^\/(@|channel\/|c\/|user\/)/;

  // ---- 1. Memberships ----

  const MEMBERSHIP = /sponsor|membership|ypc/i;
  const MARK = 'data-jt-membership';
  // Each data object is only checked once.
  const seen = new WeakMap(); // data object → is about memberships

  function about(data) {
    if (!data || typeof data !== 'object') return false;
    let is = seen.get(data);
    if (is === undefined) {
      try {
        is = MEMBERSHIP.test(JSON.stringify(data));
      } catch {
        is = false;
      }
      seen.set(data, is);
    }
    return is;
  }

  function mark(el, is) {
    if (is !== el.hasAttribute(MARK)) el.toggleAttribute(MARK, is);
  }

  function scanMemberships() {
    for (const header of document.querySelectorAll('yt-page-header-view-model')) {
      // Action buttons (Subscribe, Join, …).
      for (const action of header.querySelectorAll('.ytFlexibleActionsViewModelAction')) {
        const button = action.querySelector('button-view-model') ?? action;
        mark(action, about(action.data ?? button.data));
      }
      // Info lines: the membership offer is one of them.
      for (const meta of header.querySelectorAll('yt-content-metadata-view-model')) {
        const rows = meta.data?.metadataRows;
        if (!Array.isArray(rows)) continue;
        const els = meta.querySelectorAll('.ytContentMetadataViewModelMetadataRow');
        rows.forEach((row, i) => els[i] && mark(els[i], about(row)));
      }
    }
  }

  // ---- 2. Sort chips ----

  const HIDDEN = 'data-jt-sort-dropdown';

  function options(chip) {
    try {
      const sheet = chip.data?.tapCommand?.innertubeCommand?.showSheetCommand;
      const items = sheet?.panelLoadingStrategy?.inlineContent?.sheetViewModel?.content?.listViewModel?.listItems;
      const names = (items ?? []).map((i) => i?.listItemViewModel?.title?.content).filter(Boolean);
      return names.length > 1 ? names : null;
    } catch {
      return null;
    }
  }

  function current(dropdown) {
    return dropdown.data?.text ?? dropdown.textContent.trim();
  }

  async function choose(dropdown, name) {
    if (current(dropdown) === name || root.hasAttribute('data-jt-sorting')) return;
    root.setAttribute('data-jt-sorting', '');
    try {
      dropdown.querySelector('button')?.click();
      for (let i = 0; i < 40; i++) {
        const item = [...document.querySelectorAll('yt-sheet-view-model yt-list-item-view-model')].find((e) => e.textContent.trim() === name);
        if (item) {
          (item.querySelector('button') ?? item).click();
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    } finally {
      // Waits for the sheet to finish closing.
      setTimeout(() => root.removeAttribute('data-jt-sorting'), 400);
    }
  }

  function makeChip(box, dropdown, name) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jt-sort-chip';
    b.setAttribute('role', 'tab');
    b.textContent = name;
    b.addEventListener('click', () => {
      for (const other of box.children) other.setAttribute('aria-selected', String(other === b));
      choose(dropdown, name);
    });
    return b;
  }

  function renderChips(dropdown, names) {
    const wrapper = dropdown.closest('.ytChipBarViewModelChipWrapper') ?? dropdown;
    let box = wrapper.previousElementSibling;
    if (!box?.classList.contains('jt-sort-chips')) {
      box = document.createElement('div');
      box.className = 'jt-sort-chips';
      box.setAttribute('role', 'tablist');
      wrapper.before(box);
    }
    const buttons = [...box.children];
    if (buttons.length !== names.length || buttons.some((b, i) => b.textContent !== names[i])) {
      box.replaceChildren(...names.map((name) => makeChip(box, dropdown, name)));
    }
    const selected = current(dropdown);
    if (!root.hasAttribute('data-jt-sorting')) {
      for (const b of box.children) {
        const is = String(b.textContent === selected);
        if (b.getAttribute('aria-selected') !== is) b.setAttribute('aria-selected', is);
      }
    }
    if (!wrapper.hasAttribute(HIDDEN)) wrapper.setAttribute(HIDDEN, '');
  }

  function scanSortChips() {
    for (const button of document.querySelectorAll('ytd-browse[page-subtype="channels"] chip-bar-view-model button[role="combobox"]')) {
      const dropdown = button.closest('chip-view-model');
      const names = dropdown && options(dropdown);
      if (names) renderChips(dropdown, names);
    }
  }

  // ---- 3. Tabs ----

  const TAB_PATHS = { featured: 'home', posts: 'posts', community: 'posts', store: 'store', shorts: 'shorts' };
  const TAB_GAP = 24; // YouTube's space after a tab.

  function scanTabs() {
    const browse = document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden])');
    const data = browse?.data?.contents?.twoColumnBrowseResultsRenderer?.tabs;
    if (!data) return;
    const kinds = new Map(); // tab title → kind
    for (const entry of data) {
      const tab = entry.tabRenderer;
      const url = tab?.endpoint?.commandMetadata?.webCommandMetadata?.url;
      const kind = url && TAB_PATHS[url.split('?')[0].split('/').pop()];
      if (kind) kinds.set(tab.title, kind);
    }
    const tabs = [...browse.querySelectorAll('yt-tab-group-shape yt-tab-shape')];
    for (const tab of tabs) {
      const kind = kinds.get(tab.getAttribute('tab-title'));
      if (kind && tab.getAttribute('data-jt-tab') !== kind) tab.setAttribute('data-jt-tab', kind);
    }
    // YouTube still counts a hidden tab's space when it places the line.
    const line = browse.querySelector('yt-tab-group-shape .tabGroupShapeSlider');
    if (!line) return;
    const open = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    const gone = tabs.slice(0, Math.max(0, open)).filter((tab) => getComputedStyle(tab).display === 'none').length;
    const shift = gone ? `-${gone * TAB_GAP}px` : '';
    if (line.style.marginLeft !== shift) line.style.marginLeft = shift;
  }

  // ---- Observer ----

  // Checks again when the page changes, at most once a frame, only on channel
  // pages.
  let queued = false;
  function queue() {
    // The second test: a channel at an old address, youtube.com/name.
    if (queued || !(CHANNEL_PAGE.test(location.pathname) || document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden])'))) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scanMemberships();
      scanSortChips();
      scanTabs();
    });
  }
  new MutationObserver(queue).observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'data-jt-ch-home', 'data-jt-ch-posts', 'data-jt-ch-store', 'data-jt-ch-shorts'],
  });
  document.addEventListener('yt-navigate-finish', queue);
})();
