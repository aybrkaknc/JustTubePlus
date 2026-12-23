/*
 * Changes to YouTube's page that CSS can't do on its own:
 *
 * 1. Profile menu: adds "You" links (History, Playlists, Watch later…) and
 *    "Create" links (Upload video, Go live).
 * 2. Hides the player's "Experiencing interruptions?" notice.
 * 3. Shows dislike counts on the watch page, from the Return YouTube Dislike
 *    API (through background.js). Only the video ID is sent.
 * 4. Sidebar: a "Subscriptions" button under Home, and "Channels" instead of
 *    the "Subscriptions ›" heading.
 * 5. Downloads: a simple empty page instead of the Premium ad.
 * 6. Search: shelves show all their videos instead of "+8 more".
 * 7. Search: channel cards get the channel's banner, video count and latest
 *    upload, from the channel's Videos page on YouTube.
 * 8. Page state on <html> (rail, page, signed in…), "#ad" on cut off titles,
 *    Home as a search page, channels opening on Videos, tooltips, and the "/"
 *    and Escape keys for the search box.
 *
 * One MutationObserver runs them all, only while JustTube is on.
 *
 * Exposes globalThis.JustTubeDom = { loadChannel } (used by subscribe.js).
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const html = document.documentElement;
  let settings = { enabled: false };

  // ---------------------------------------------------------------------------
  // 1. Profile menu
  // ---------------------------------------------------------------------------

  // 24px outline icons made for JustTube.
  const ICONS = {
    history: ['M3 12a9 9 0 1 0 2.64-6.36L3 8.3', 'M3 3.5v4.8h4.8', 'M12 7.5V12l3 2'],
    playlists: ['M3 6h12', 'M3 11h12', 'M3 16h7', 'M15 14.5v6l5-3z'],
    watchLater: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.5V12l3 2'],
    liked: ['M7.5 10.5V20', 'M7.5 10.5 11 3.6a2 2 0 0 1 3.6 1.5L14 9h5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1z'],
    yourVideos: ['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M10 9v6l5-3z'],
    downloads: ['M12 4v11', 'M7.5 10.5 12 15l4.5-4.5', 'M5 20h14'],
    upload: ['M12 20V9', 'M7.5 13.5 12 9l4.5 4.5', 'M5 4h14'],
    channels: ['M6.5 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M6.5 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M12 6h8', 'M12 8.5h5', 'M12 16h8', 'M12 18.5h5'],
    subscriptions: ['M5 8h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 8z', 'M6 5h12', 'M8.5 2.5h7', 'M10.5 11.2v5.6l4.6-2.8z'],
    create: ['M12 5v14', 'M5 12h14'],
    account: ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M4.5 20a7.5 7.5 0 0 1 15 0'],
    preferences: ['M4 7h10', 'M18 7h2', 'M16 5v4', 'M4 17h4', 'M12 17h8', 'M10 15v4'],
    chevron: ['M9 5.5 15.5 12 9 18.5'],
    yourChannel: ['M5 3.5h14A1.5 1.5 0 0 1 20.5 5v14a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z', 'M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M7 17.5a5 5 0 0 1 10 0'],
    switchAccount: ['M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M3.5 19.5a5.5 5.5 0 0 1 9.6-3.7', 'M15 12.5h6', 'M18.5 10 21 12.5 18.5 15', 'M21 18h-6', 'M17.5 15.5 15 18l2.5 2.5'],
    live: ['M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z', 'M8.5 8.5a5 5 0 0 0 0 7', 'M15.5 8.5a5 5 0 0 1 0 7', 'M5.6 5.6a9 9 0 0 0 0 12.8', 'M18.4 5.6a9 9 0 0 1 0 12.8'],
  };

  const YOU_LINKS = [
    ['history', 'History', '/feed/history'],
    ['playlists', 'Playlists', '/feed/playlists'],
    ['watchLater', 'Watch later', '/playlist?list=WL'],
    ['liked', 'Liked videos', '/playlist?list=LL'],
    ['yourVideos', 'Your videos', 'https://studio.youtube.com/'],
    ['downloads', 'Downloads', '/feed/downloads'],
  ];

  const CREATE_LINKS = [
    ['upload', 'Upload video', 'https://www.youtube.com/upload'],
    ['live', 'Go live', 'https://www.youtube.com/livestreaming'],
  ];

  const icon = (name) => kit.svg(ICONS[name], { className: 'jt-menu-icon' });

  function section(kind, links) {
    const el = document.createElement('div');
    el.className = 'jt-menu-section';
    el.dataset.jtMenu = kind;
    el.setAttribute('role', 'group');
    for (const [iconName, label, href] of links) {
      const a = document.createElement('a');
      a.className = 'jt-menu-item';
      a.href = href;
      a.setAttribute('role', 'menuitem');
      if (href.startsWith('https://studio.')) a.target = '_blank';
      const text = document.createElement('span');
      text.textContent = t(label);
      a.append(icon(iconName), text);
      el.append(a);
    }
    return el;
  }

  // A menu opened from the profile picture is the account menu. Knowing this
  // from the click lets our rows go in before the menu shows.
  let accountMenuUntil = 0;
  document.addEventListener(
    'click',
    (e) => {
      if (e.target instanceof Element && e.target.closest('#avatar-btn')) accountMenuUntil = performance.now() + 4000;
    },
    true,
  );

  /**
   * The account menu: opened from the profile picture, or showing the account
   * header.
   */
  function isAccountMenu(menu) {
    if (menu.querySelector('#header ytd-active-account-header-renderer')) return true;
    if (menu.querySelector('#header ytd-simple-menu-header-renderer')) return false; // A sub-page (Appearance, …).
    return performance.now() < accountMenuUntil && !!menu.closest('ytd-popup-container');
  }

  function syncMenu(menu, force = false) {
    const sections = menu.querySelector('#sections');
    if (!sections) return;
    const account = force || isAccountMenu(menu);
    const wanted = account
      ? [['you', settings.youLinks === 'menu' && YOU_LINKS], ['create', settings.moveCreate && CREATE_LINKS]]
      : [];
    // Removes ours when this isn't the account menu (YouTube reuses the
    // element).
    for (const el of sections.querySelectorAll(':scope > .jt-menu-section')) {
      if (!wanted.some(([kind, links]) => links && kind === el.dataset.jtMenu)) el.remove();
    }
    let anchor = null;
    for (const [kind, links] of wanted) {
      if (!links) continue;
      let el = sections.querySelector(`:scope > .jt-menu-section[data-jt-menu="${kind}"]`);
      if (!el) el = section(kind, links);
      // Skips the submenu headers, which go right before their sections.
      let ref = anchor ? anchor.nextSibling : sections.firstChild;
      while (ref instanceof Element && ref.classList.contains('jt-menu-group')) ref = ref.nextSibling;
      if (el !== ref) sections.insertBefore(el, ref);
      anchor = el;
    }
    syncMenuGroups(menu, account);
    syncAccountHeader(menu, account);
  }

  // ---- Profile menu as submenus (groupMenu) ----
  // Create, Account and Preferences each become one row that opens in place.
  // YouTube's sections stay where they are: each is tagged with its group and
  // folded, with a header row before the first one. Sections are found by what
  // they link to, not their text.

  const MENU_GROUPS = {
    create: { label: 'Create', icon: 'create' },
    account: { label: 'Account', icon: 'account' },
    preferences: { label: 'Preferences', icon: 'preferences' },
  };
  const openGroups = new Set(); // Remembered while the page is open.

  function menuGroupOf(sec) {
    if (sec.matches('.jt-menu-section')) return sec.dataset.jtMenu === 'create' ? 'create' : null;
    // Appearance, language, location… and "Your data in YouTube".
    if (sec.querySelector('ytd-toggle-theme-compact-link-renderer, a[href*="yourdata"], a[href*="account_privacy"]')) return 'preferences';
    // Google Account, Switch account, Sign out, YouTube Studio, Purchases.
    if (sec.querySelector('a[href*="logout"], a[href*="myaccount.google"], a[href*="accounts.google"], a[href*="families.google"], a[href*="studio.youtube.com"], a[href*="paid_memberships"], a[href*="/purchases"]')) return 'account';
    return null;
  }

  function makeGroupHeader(kind) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'jt-menu-group';
    button.dataset.jtGroup = kind;
    const text = document.createElement('span');
    text.textContent = t(MENU_GROUPS[kind].label);
    const chevron = icon('chevron');
    chevron.classList.add('jt-menu-chevron');
    button.append(icon(MENU_GROUPS[kind].icon), text, chevron);
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (openGroups.has(kind)) openGroups.delete(kind);
      else openGroups.add(kind);
      applyGroup(button.closest('#sections'), kind, true);
    });
    return button;
  }

  /**
   * YouTube fixes the menu's height when it opens, so an opened group scrolled
   * instead of growing. This lets it grow down to 16px above the bottom of the
   * window.
   */
  function letMenuGrow(sections) {
    const menu = sections.closest('ytd-multi-page-menu-renderer');
    if (!menu) return;
    const room = Math.floor(window.innerHeight - menu.getBoundingClientRect().top - 16);
    if (room > menu.offsetHeight) menu.style.maxHeight = `${room}px`;
  }

  /** Opens or folds a group. `animate` is for a click. */
  function applyGroup(sections, kind, animate) {
    if (!sections) return;
    const open = openGroups.has(kind);
    const header = sections.querySelector(`:scope > .jt-menu-group[data-jt-group="${kind}"]`);
    header?.setAttribute('aria-expanded', String(open));
    if (animate) letMenuGrow(sections);
    for (const sec of sections.querySelectorAll(`:scope > [data-jt-menu-group="${kind}"]`)) {
      if (sec.hasAttribute('data-jt-open') === open && !animate) continue;
      sec.toggleAttribute('data-jt-open', open);
      if (!animate) {
        sec.style.maxHeight = open ? 'none' : '0px';
        continue;
      }
      // Animates between 0 and the content's height, then lets an open group
      // size itself, so nothing gets cut off.
      sec.style.maxHeight = open ? '0px' : `${sec.scrollHeight}px`;
      void sec.offsetHeight;
      sec.style.maxHeight = open ? `${sec.scrollHeight}px` : '0px';
      if (open) {
        const done = (ev) => {
          if (ev.target !== sec || ev.propertyName !== 'max-height') return;
          sec.removeEventListener('transitionend', done);
          if (sec.hasAttribute('data-jt-open')) sec.style.maxHeight = 'none';
        };
        sec.addEventListener('transitionend', done);
      }
    }
  }

  function clearMenuGroups(sections) {
    for (const el of sections.querySelectorAll(':scope > .jt-menu-group')) el.remove();
    for (const sec of sections.querySelectorAll(':scope > [data-jt-menu-group]')) {
      sec.removeAttribute('data-jt-menu-group');
      sec.removeAttribute('data-jt-open');
      sec.removeAttribute('data-jt-menu-group-end');
      sec.style.removeProperty('max-height');
    }
  }

  function syncMenuGroups(menu, isAccount) {
    const sections = menu.querySelector('#sections');
    if (!sections) return;
    if (!settings.groupMenu || !isAccount) {
      clearMenuGroups(sections);
      return;
    }
    let last = null;
    const firstOf = {};
    for (const sec of [...sections.children]) {
      if (sec.matches('.jt-menu-group')) continue;
      const kind = menuGroupOf(sec);
      if (kind) {
        if (sec.dataset.jtMenuGroup !== kind) {
          sec.dataset.jtMenuGroup = kind;
          sec.removeAttribute('data-jt-open');
        }
        firstOf[kind] ??= sec;
        last = sec;
      } else if (sec.dataset.jtMenuGroup) {
        sec.removeAttribute('data-jt-menu-group');
        sec.removeAttribute('data-jt-open');
        sec.style.removeProperty('max-height');
      }
    }
    for (const sec of sections.querySelectorAll(':scope > [data-jt-menu-group-end]')) if (sec !== last) sec.removeAttribute('data-jt-menu-group-end');
    if (last && !last.hasAttribute('data-jt-menu-group-end')) last.setAttribute('data-jt-menu-group-end', '');
    for (const kind of Object.keys(MENU_GROUPS)) {
      let header = sections.querySelector(`:scope > .jt-menu-group[data-jt-group="${kind}"]`);
      if (!firstOf[kind]) {
        header?.remove();
        continue;
      }
      header ??= makeGroupHeader(kind);
      if (header.nextElementSibling !== firstOf[kind]) sections.insertBefore(header, firstOf[kind]);
      applyGroup(sections, kind, false);
    }
  }

  // ---- Account header: "View your channel" and "Switch account" as icons ----
  // "View your channel" becomes an icon button, next to one that opens
  // YouTube's account switcher (by clicking its "Switch account" row in the
  // folded Account group).

  /** The "Switch account" row: in the section with Sign out, the row that
      opens a sub-page. */
  function switchAccountItem(menu) {
    const section = [...menu.querySelectorAll('#sections > *')].find((sec) => sec.querySelector('a[href*="logout"]'));
    if (!section) return null;
    for (const item of section.querySelectorAll('ytd-compact-link-renderer, yt-list-item-view-model')) {
      const href = item.querySelector('a')?.getAttribute('href');
      if (!href || href === '#') return item;
    }
    return null;
  }

  function makeIconButton(kind, label, href) {
    const el = document.createElement(href ? 'a' : 'button');
    el.className = 'jt-account-action';
    el.dataset.jtAction = kind;
    el.dataset.tip = label;
    el.setAttribute('aria-label', label);
    if (href) el.href = href;
    else el.type = 'button';
    el.append(icon(kind));
    return el;
  }

  function clearAccountHeader(menu) {
    menu.querySelector('.jt-account-actions')?.remove();
    for (const el of menu.querySelectorAll('[data-jt-hidden-link]')) el.removeAttribute('data-jt-hidden-link');
    menu.querySelector('[data-jt-compact-header]')?.removeAttribute('data-jt-compact-header');
  }

  function syncAccountHeader(menu, isAccount) {
    const header = menu.querySelector('#header ytd-active-account-header-renderer');
    if (!settings.groupMenu || !isAccount || !header) {
      clearAccountHeader(menu);
      return;
    }
    const channelLink = [...header.querySelectorAll('a[href]')].find((a) => !a.closest('.jt-account-actions') && /^\/(channel\/|@|c\/|user\/)/.test(a.getAttribute('href')));
    let actions = header.querySelector(':scope > .jt-account-actions');
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'jt-account-actions';
      const channel = makeIconButton('yourChannel', t('View your channel'), '/');
      const switcher = makeIconButton('switchAccount', t('Switch account'));
      switcher.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const item = switchAccountItem(menu);
        // The innermost part, so the click goes through everything listening
        // for it.
        (item?.querySelector('tp-yt-paper-item') ?? item?.querySelector('a, button') ?? item)?.click();
      });
      actions.append(channel, switcher);
      header.append(actions);
    }
    header.setAttribute('data-jt-compact-header', '');
    const channelButton = actions.querySelector('[data-jt-action="yourChannel"]');
    if (channelLink) {
      if (channelButton.getAttribute('href') !== channelLink.getAttribute('href')) channelButton.setAttribute('href', channelLink.getAttribute('href'));
      // Hides the text link (and its row, if it has its own).
      const row = channelLink.closest('#manage-account, #channel-container') ?? channelLink;
      if (!row.hasAttribute('data-jt-hidden-link')) row.setAttribute('data-jt-hidden-link', '');
    }
    channelButton.hidden = !channelLink;
    actions.querySelector('[data-jt-action="switchAccount"]').hidden = !switchAccountItem(menu);
  }

  function syncMenus() {
    for (const menu of document.querySelectorAll('ytd-multi-page-menu-renderer')) syncMenu(menu);
  }

  // ---------------------------------------------------------------------------
  // 2. "Experiencing interruptions?" toast
  // ---------------------------------------------------------------------------

  // The notice keeps changing how it's built, so it's found by its English text
  // (or its help link, 3037019) and the box around it is hidden. Checked on
  // every page change so it's hidden before it shows, and checked again every
  // so often on watch pages.
  // \s also matches non-breaking spaces. The text may be split across nodes.
  const INTERRUPTIONS = /Experiencing\s+interruptions/i;
  const HELP_LINK = 'a[href*="3037019"]';
  // Skips text inside <script>/<style>, since YouTube's page has megabytes of
  // script.
  const INTERRUPTIONS_XPATH =
    './/text()[not(parent::script or parent::style)][contains(., "interruptions")] | .//a[contains(@href, "3037019")]';
  const TOAST_HOSTS = 'tp-yt-paper-toast, yt-notification-action-renderer';
  const STOP = new Set(['HTML', 'BODY', 'YTD-APP', 'YTD-POPUP-CONTAINER', 'YTD-PAGE-MANAGER', 'YTD-WATCH-FLEXY', 'YTD-MASTHEAD', 'YTD-WATCH-METADATA']);
  const SKIP = /^(STYLE|SCRIPT|NOSCRIPT|TEMPLATE|TITLE|TEXTAREA|INPUT)$/;

  const isToastText = (el) => INTERRUPTIONS.test(el.textContent) || !!el.querySelector?.(HELP_LINK);

  /**
   * The notice's outer box: a known notice element, or the biggest parent with
   * only the notice's text.
   */
  function toastBox(node) {
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el || SKIP.test(el.tagName) || el.closest('[contenteditable], ytd-watch-metadata #title, ytd-watch-metadata #description, ytd-comments, ytd-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model, ytd-rich-item-renderer')) return null;
    // The text may be split over several nodes, so it goes up until the whole
    // phrase is there.
    while (!isToastText(el) && el.parentElement && !STOP.has(el.parentElement.tagName)) el = el.parentElement;
    if (!isToastText(el)) return null;
    const known = el.closest(TOAST_HOSTS);
    if (known) return known.parentElement?.closest('tp-yt-paper-toast') ?? known;
    while (el.parentElement && !STOP.has(el.parentElement.tagName) && el.parentElement.textContent.trim().length <= 80) {
      el = el.parentElement;
    }
    return STOP.has(el.tagName) ? null : el;
  }

  function hideToast(node) {
    const box = toastBox(node);
    if (!box || box.hasAttribute('data-jt-interruptions')) return;
    box.setAttribute('data-jt-interruptions', '');
    box.style.setProperty('display', 'none', 'important'); // Even if our stylesheet doesn't reach it.
  }

  function unhideToast(box) {
    box.removeAttribute('data-jt-interruptions');
    box.style.removeProperty('display');
  }

  function sweep(root) {
    const found = document.evaluate(INTERRUPTIONS_XPATH, root, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < found.snapshotLength; i++) hideToast(found.snapshotItem(i));
  }

  /** Where YouTube shows its pop-up messages. */
  const TOAST_ROOTS = 'ytd-popup-container, tp-yt-paper-toast, yt-notification-action-renderer';

  /**
   * Hides any "interruptions" notice, and shows boxes YouTube reused for
   * another message again. `full` searches the whole page (once per page
   * change). Otherwise only the pop-up areas, since searching the whole page
   * each time was slow.
   */
  function syncToasts(full = false) {
    for (const el of document.querySelectorAll('[data-jt-interruptions]')) {
      if (!isToastText(el)) unhideToast(el);
    }
    if (full) sweep(document.body ?? document);
    else for (const root of document.querySelectorAll(TOAST_ROOTS)) if (!root.parentElement?.closest(TOAST_ROOTS)) sweep(root);
    if (!full) return;
    // Notices inside a shadow root (newer parts) aren't found by the search
    // above.
    for (const host of document.querySelectorAll('ytd-popup-container > *, body > *, ytd-app > *')) {
      if (host.shadowRoot) {
        for (const el of host.shadowRoot.querySelectorAll('*')) {
          if (el.children.length === 0 && INTERRUPTIONS.test(el.textContent)) hideToast(el);
        }
      }
    }
  }

  /** Quick check of only what changed. */
  function checkToastMutations(records) {
    for (const r of records) {
      if (r.type === 'characterData') {
        const parent = r.target.parentElement;
        if (/interruptions/i.test(r.target.data)) hideToast(r.target);
        else {
          // A hidden notice reused for another message ("Saved to Watch later")
          // shows again.
          const box = parent?.closest('[data-jt-interruptions]');
          if (box && !isToastText(box)) unhideToast(box);
        }
        continue;
      }
      for (const n of r.addedNodes) {
        if (n.nodeType === Node.TEXT_NODE) {
          if (/interruptions/i.test(n.data)) hideToast(n);
        } else if (
          n.nodeType === Node.ELEMENT_NODE &&
          // Only pop-ups, since reading the text of everything added was slow.
          (n.matches(TOAST_ROOTS) || n.closest(TOAST_ROOTS) || n.parentElement === document.body) &&
          (/interruptions/i.test(n.textContent) || n.querySelector?.(HELP_LINK))
        ) {
          syncToasts();
          return;
        }
      }
    }
  }

  // Backup: on watch pages, checks every second.
  let toastTimer = 0;

  function syncToastTimer() {
    const want = settings.enabled && location.pathname === '/watch';
    if (want && !toastTimer) toastTimer = setInterval(syncToasts, 1000);
    else if (!want && toastTimer) {
      clearInterval(toastTimer);
      toastTimer = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Dislike counts
  // ---------------------------------------------------------------------------

  // The request goes through background.js, since YouTube's page blocks it.
  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  const cache = new Map(); // videoId -> Promise<{ dislikes, likes } | null>

  function requestDislikes(id) {
    try {
      // Works in Chrome and Firefox.
      return Promise.resolve(runtime.sendMessage({ type: 'jt:dislikes', videoId: id }))
        .then((res) => (res && Number.isFinite(res.dislikes) ? { dislikes: res.dislikes, likes: Number.isFinite(res.likes) ? res.likes : null } : null))
        .catch(() => null);
    } catch {
      return Promise.resolve(null); // The extension was reloaded or updated: the page needs a refresh.
    }
  }

  function fetchDislikes(id) {
    if (!cache.has(id)) {
      const p = requestDislikes(id);
      cache.set(id, p);
      p.then((n) => {
        if (n === null) cache.delete(id); // Lets a later visit try again.
      });
      if (cache.size > 200) cache.delete(cache.keys().next().value);
    }
    return cache.get(id);
  }

  let countFormat = null; // [lang, Intl.NumberFormat]

  function formatCount(n) {
    const lang = html.lang || undefined;
    try {
      if (countFormat?.[0] !== lang) countFormat = [lang, new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 })];
      return countFormat[1].format(n);
    } catch {
      return String(n);
    }
  }

  let dislikeRequest = 0;

  function clearDislikes() {
    for (const el of document.querySelectorAll('.jt-dislike-count, .jt-ratio')) el.remove();
  }

  const DISLIKE_BUTTON = 'ytd-watch-metadata dislike-button-view-model button, #top-level-buttons-computed dislike-button-view-model button';

  /**
   * The Return YouTube Dislike extension is on the page. Its count is used
   * instead of ours (so it isn't shown twice); its bar is hidden in
   * layout.css and ours stays.
   */
  function otherDislikes(button) {
    if (document.querySelector('#ryd-bar-container, .ryd-tooltip')) return true;
    for (const el of button.querySelectorAll('.yt-spec-button-shape-next__button-text-content, #text')) {
      if (!el.closest('.jt-dislike-count') && /\d/.test(el.textContent)) return true;
    }
    return false;
  }

  function syncDislikes() {
    const id = kit.watchVideoId();
    if (!id) return;
    const button = document.querySelector(DISLIKE_BUTTON);
    if (!button) return;
    const other = otherDislikes(button);
    if (other) button.querySelector('.jt-dislike-count')?.remove();
    const existing = button.querySelector('.jt-dislike-count');
    if (other || existing?.dataset.videoId === id) return;
    const ticket = ++dislikeRequest;
    fetchDislikes(id).then((votes) => {
      if (ticket !== dislikeRequest || votes === null || kit.watchVideoId() !== id || !settings.showDislikes || !settings.enabled) return;
      const live = document.querySelector(DISLIKE_BUTTON);
      if (!live) return;
      if (!otherDislikes(live)) {
        let span = live.querySelector('.jt-dislike-count');
        if (!span) {
          span = document.createElement('span');
          span.className = 'jt-dislike-count';
          live.append(span);
        }
        span.dataset.videoId = id;
        span.textContent = formatCount(votes.dislikes);
        span.title = t('Estimated by Return YouTube Dislike');
      }
      syncRatio(live, id, votes);
    });
  }

  /**
   * The share of likes, as the tooltip of the dislike count (no bar is drawn).
   */
  function syncRatio(dislikeButton, id, { likes, dislikes }) {
    const span = dislikeButton.querySelector('.jt-dislike-count');
    const total = (likes ?? 0) + dislikes;
    if (!span || likes === null || total <= 0) return;
    const percent = Math.round((likes / total) * 1000) / 10;
    span.title = `${percent}% liked · ${likes.toLocaleString()} / ${dislikes.toLocaleString()} (Return YouTube Dislike estimate)`;
  }

  // ---------------------------------------------------------------------------
  // 4. Sidebar: Subscriptions button + "Channels" heading
  // ---------------------------------------------------------------------------

  // Subscribed channels link to /@handle (Explore's links use /channel/ IDs, so
  // they don't count).
  const CHANNEL_LINK = 'ytd-guide-entry-renderer a#endpoint[href^="/@"]';

  /** The sidebar section with your subscribed channels (signed in only). */
  // Sections with your own library (History, Playlists, You…) are never the
  // channel list, even if "Show more" adds /@ links ("Your channel").
  const LIBRARY_LINK = [
    'a[href="/feed/you"]',
    'a[href="/feed/history"]',
    'a[href="/feed/playlists"]',
    'a[href^="/playlist?list=WL"]',
    'a[href^="/playlist?list=LL"]',
    'a[href="/feed/downloads"]',
    'a[href="/feed/clips"]',
    'a[href^="/feed/courses"]',
    'a[href^="https://studio.youtube.com"]',
  ].join(', ');

  /**
   * A subscribed channel's entry: a /@ link with the channel's profile photo
   * (not an icon like "Your channel").
   */
  function isChannelEntry(link) {
    return !!link.querySelector('yt-img-shadow, img, #img');
  }

  let lastChannelsSection = null;

  function channelsSection() {
    // Keeps the same section while it's still a channel list, so a half-rebuilt
    // sidebar can't move it.
    const valid = (section) =>
      section.isConnected &&
      !section.querySelector(LIBRARY_LINK) &&
      [...section.querySelectorAll(CHANNEL_LINK)].filter(isChannelEntry).length >= 2;
    if (lastChannelsSection && valid(lastChannelsSection)) return lastChannelsSection;
    lastChannelsSection = null;
    for (const section of document.querySelectorAll('ytd-guide-renderer ytd-guide-section-renderer')) {
      if (valid(section)) return (lastChannelsSection = section);
    }
    return null;
  }

  /**
   * The heading above the channel list ("Subscriptions ›"). YouTube builds it
   * in a few ways, so it's found by position: the first entry or title before
   * the first channel.
   */
  function channelsHeader(section) {
    const firstChannel = section.querySelector(CHANNEL_LINK)?.closest('ytd-guide-entry-renderer');
    const candidates = section.querySelectorAll(
      '#guide-section-title, ytd-guide-collapsible-section-entry-renderer #header-entry, ytd-guide-entry-renderer',
    );
    for (const el of candidates) {
      if (el.matches('ytd-guide-entry-renderer') && (el.querySelector('a#endpoint[href^="/@"]') || el.closest('ytd-guide-collapsible-entry-renderer'))) continue;
      if (firstChannel && !(el.compareDocumentPosition(firstChannel) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (!el.textContent.trim()) continue;
      return el;
    }
    return null;
  }

  // YouTube's outline Subscriptions icon, built in so it shows straight away.
  const YT_SUBSCRIPTIONS_ICON =
    'M18 1H6a2 2 0 00-2 2h16a2 2 0 00-2-2Zm3 4H3a2 2 0 00-2 2v13a2 2 0 002 2h18a2 2 0 002-2V7a2 2 0 00-2-2ZM3 20V7h18v13H3Zm13-6.5L10 10v7l6-3.5Z';

  const subscriptionsIcon = () => kit.svg([YT_SUBSCRIPTIONS_ICON], { className: 'jt-yt-icon' });

  // YouTube's small sidebar (narrow windows) shows a filled Subscriptions icon
  // on that page. This uses the outline one everywhere, like the other icons.
  function syncMiniSubsIcon() {
    const endpoint = document.querySelector('ytd-mini-guide-entry-renderer a[href="/feed/subscriptions"]');
    if (!endpoint || endpoint.querySelector(':scope > .jt-mini-subs-icon')) return;
    const own = endpoint.querySelector(':scope > yt-icon, :scope > .guide-icon');
    if (!own) return;
    const icon = subscriptionsIcon();
    icon.classList.add('jt-mini-subs-icon');
    own.after(icon);
  }

  function makeGuideEntry() {
    const a = document.createElement('a');
    a.className = 'jt-guide-entry jt-subs-entry';
    a.href = '/feed/subscriptions';
    a.setAttribute('aria-label', t('Subscriptions'));
    const label = document.createElement('span');
    label.textContent = t('Subscriptions');
    a.append(subscriptionsIcon(), label);
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      // Uses one of YouTube's own links if it can, so the page doesn't reload.
      const native = document.querySelector(
        'ytd-mini-guide-entry-renderer a[href="/feed/subscriptions"], ytd-guide-renderer a#endpoint[href="/feed/subscriptions"]',
      );
      if (native) {
        native.click();
      } else {
        location.assign('/feed/subscriptions');
      }
    });
    return a;
  }

  // The channel list can be folded (the arrow on the right of the heading).
  // Remembered in this browser.
  const CHANNELS_COLLAPSED_KEY = 'justtube:channels-collapsed';

  function channelsCollapsed() {
    try {
      return localStorage.getItem(CHANNELS_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setChannelsCollapsed(collapsed) {
    try {
      localStorage.setItem(CHANNELS_COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {
      /* Storage isn't available: it still works on this page. */
    }
    applyChannelsCollapsed();
  }

  function applyChannelsCollapsed() {
    const collapsed = settings.enabled && channelsCollapsed();
    html.toggleAttribute('data-jt-channels-collapsed', collapsed);
    const toggle = document.querySelector('.jt-channels-toggle');
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', collapsed ? t('Show channels') : t('Hide channels'));
    }
  }

  /** "Channels" (opens the channel list) with a fold arrow on the right. */
  function makeChannelsHeading() {
    const heading = document.createElement('div');
    heading.className = 'jt-channels-heading';
    const a = document.createElement('a');
    a.className = 'jt-channels-link';
    a.href = '/feed/channels';
    const label = document.createElement('span');
    label.textContent = t('Channels');
    // No "›" here: the fold arrow is the only arrow.
    a.setAttribute('aria-label', t('All channels'));
    a.append(label);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'jt-channels-toggle';
    toggle.append(kit.svg(['M6 15l6-6 6 6'], { size: 20 }));
    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setChannelsCollapsed(!channelsCollapsed());
    });
    heading.append(a, toggle);
    return heading;
  }

  function makeChannelsRailEntry() {
    const a = document.createElement('a');
    a.className = 'jt-guide-entry jt-channels-rail-entry';
    a.href = '/feed/channels';
    a.setAttribute('aria-label', t('Channels'));
    const label = document.createElement('span');
    label.textContent = t('Channels');
    a.append(icon('channels'), label);
    return a;
  }

  function restoreHeader(header) {
    const label = header.querySelector('[data-jt-original-title]') ?? (header.dataset.jtOriginalTitle !== undefined ? header : null);
    if (label) {
      label.textContent = label.dataset.jtOriginalTitle;
      delete label.dataset.jtOriginalTitle;
    }
    const link = header.querySelector('a#endpoint[data-jt-original-tooltip]');
    if (link) {
      link.title = link.dataset.jtOriginalTooltip;
      delete link.dataset.jtOriginalTooltip;
    }
    header.removeAttribute('data-jt-channels-header');
  }

  function syncGuide() {
    const on = settings.enabled && settings.subscriptionsButton;
    const section = on ? channelsSection() : null;
    const first = document.querySelector('ytd-guide-renderer ytd-guide-section-renderer #items');
    let ours = document.querySelector('.jt-subs-entry');
    const nativeSubs = first?.querySelector('ytd-guide-entry-renderer a#endpoint[href="/feed/subscriptions"]');

    if (!on || !section || !first || nativeSubs) {
      ours?.remove();
    } else {
      const entry = ours ?? makeGuideEntry();
      const home = first.querySelector('ytd-guide-entry-renderer:has(> a#endpoint[href="/"])');
      const after = home ?? first.firstElementChild;
      if (entry.previousElementSibling !== after) after ? after.after(entry) : first.prepend(entry);
      entry.classList.toggle('jt-active', location.pathname === '/feed/subscriptions');
    }

    // Marks the channel list, and gives the closed rail one "Channels" icon
    // instead of every channel's photo.
    for (const el of document.querySelectorAll('[data-jt-channels-section]')) {
      if (el !== section) el.removeAttribute('data-jt-channels-section');
    }
    let rail = document.querySelector('.jt-channels-rail-entry');
    if (!section) {
      rail?.remove();
    } else {
      section.setAttribute('data-jt-channels-section', '');
      const items = section.querySelector('#items');
      if (items) {
        rail ??= makeChannelsRailEntry();
        // Order: heading, then rail icon. Only moved when out of place.
        const heading = items.querySelector(':scope > .jt-channels-heading');
        const wanted = heading ? heading.nextElementSibling : items.firstElementChild;
        if (wanted !== rail) heading ? heading.after(rail) : items.prepend(rail);
      }
    }

    // Hides YouTube's heading ("Subscriptions ›") and shows our own "Channels
    // ›", linking to the channel list.
    const header = section && channelsHeader(section);
    for (const el of document.querySelectorAll('[data-jt-channels-header]')) {
      if (el !== header) restoreHeader(el);
    }
    if (header) header.setAttribute('data-jt-channels-header', '');
    let heading = document.querySelector('.jt-channels-heading');
    if (!section) {
      heading?.remove();
    } else {
      const items = section.querySelector('#items');
      if (items) {
        if (!heading) {
          heading = makeChannelsHeading();
          items.prepend(heading);
          applyChannelsCollapsed();
        } else if (items.firstElementChild !== heading) {
          items.prepend(heading);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Downloads: a simple "No downloads" message instead of the Premium ad
  // ---------------------------------------------------------------------------

  // With nothing downloaded, YouTube shows a "Get YouTube Premium" banner. It's
  // hidden and a simple empty message goes in its place.
  function makeDownloadsEmpty() {
    const el = document.createElement('div');
    el.className = 'jt-empty-state';
    const svg = kit.svg(ICONS.downloads, { size: 48 });
    const title = document.createElement('p');
    title.className = 'jt-empty-title';
    title.textContent = t('No downloads available');
    const text = document.createElement('p');
    text.className = 'jt-empty-text';
    text.textContent = t('Videos you download will show up here.');
    el.append(svg, title, text);
    return el;
  }

  function syncDownloads() {
    const on = settings.enabled && location.pathname === '/feed/downloads';
    for (const el of document.querySelectorAll('[data-jt-downloads-promo]')) {
      if (!on || !el.isConnected || !el.querySelector('ytd-statement-banner-renderer')) {
        el.removeAttribute('data-jt-downloads-promo');
        el.querySelector(':scope > .jt-empty-state')?.remove();
      }
    }
    if (!on) return;
    const page = document.querySelector('ytd-browse:not([hidden])');
    const promo = page?.querySelector('ytd-rich-section-renderer:has(ytd-statement-banner-renderer)');
    if (!promo) return;
    if (!promo.hasAttribute('data-jt-downloads-promo')) promo.setAttribute('data-jt-downloads-promo', '');
    if (!promo.querySelector(':scope > .jt-empty-state')) promo.append(makeDownloadsEmpty());
  }

  // ---------------------------------------------------------------------------
  // 6. Search: shelves show all their videos
  // ---------------------------------------------------------------------------

  // Search shelves ("Latest from <channel>") show 2 videos and a "+8 more"
  // button, but all of them are already loaded. With the search grid on, the
  // button is hidden (layout.css) and clicked here once, so the whole shelf
  // shows.
  function syncSearchShelves() {
    if (!settings.searchGrid || location.pathname !== '/results') return;
    for (const more of document.querySelectorAll('ytd-search ytd-shelf-renderer ytd-vertical-list-renderer > #more:not([hidden])')) {
      if (more.dataset.jtExpanded) continue;
      more.dataset.jtExpanded = '1';
      (more.querySelector('yt-formatted-string') ?? more).click();
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Search: channel cards with banner, video count and latest upload
  // ---------------------------------------------------------------------------

  // Search results don't have a channel's banner or uploads, so each channel
  // card reads them from the channel's Videos page once it's near the screen
  // (only YouTube is contacted). Results are saved for the tab, so going back
  // to a search doesn't load them again.
  const CHANNEL_CACHE_KEY = 'justtube:channel:';
  // YouTube's newest search results show a channel as a yt-lockup-view-model,
  // the same as a video but with a profile photo. Marked so layout.css can tell
  // them apart.
  const CHANNEL_LOCKUP = 'yt-lockup-view-model[data-jt-channel-lockup]';
  const CHANNEL_RESULT = `:is(ytd-channel-renderer, yt-official-card-view-model, ${CHANNEL_LOCKUP})`;
  const CHANNEL_TTL_MS = 30 * 60 * 1000;
  const channelInfo = new Map(); // path → Promise<info | null>
  const channelLoaded = new Map(); // path → info, once known
  const MAX_REFILLS = 5;
  let channelObserver = null;

  /** The first value under `key` anywhere inside `obj`. */
  function findKey(obj, key, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 40) return undefined;
    if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
    for (const value of Array.isArray(obj) ? obj : Object.values(obj)) {
      const found = findKey(value, key, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  /** Every string under `key` inside `obj`. */
  function allStrings(obj, key, out = [], depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 40) return out;
    for (const [k, value] of Object.entries(obj)) {
      if (k === key && typeof value === 'string') out.push(value);
      else allStrings(value, key, out, depth + 1);
    }
    return out;
  }

  const httpsUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);

  /** Banner, video count and latest upload from a channel's Videos page. */
  function parseChannelPage(html) {
    const marker = html.indexOf('ytInitialData = ');
    if (marker < 0) return null;
    const start = html.indexOf('{', marker);
    const end = html.indexOf(';</script>', start);
    if (start < 0 || end < 0) return null;
    const data = JSON.parse(html.slice(start, end));
    const header = data.header ?? {};

    // Banner: from the new header or the old one.
    const sources = findKey(header, 'imageBannerViewModel')?.image?.sources ?? findKey(header, 'banner')?.thumbnails ?? [];
    const sized = [...sources].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
    const banner = httpsUrl((sized.find((s) => (s.width ?? 0) >= 1200) ?? sized.at(-1))?.url);

    // "860 videos"
    const videos = allStrings(findKey(header, 'contentMetadataViewModel'), 'content').find((t) => /\d/.test(t) && /video/i.test(t)) ?? null;

    // Latest upload: the first video on the Videos tab.
    let latest = null;
    const lockup = findKey(data.contents, 'lockupViewModel');
    if (lockup?.contentId) {
      const meta = lockup.metadata?.lockupMetadataViewModel;
      const parts = allStrings(meta?.metadata, 'content');
      latest = {
        id: lockup.contentId,
        title: meta?.title?.content ?? '',
        views: parts[0] ?? '',
        age: parts[1] ?? '',
        duration: findKey(lockup.contentImage, 'thumbnailBadgeViewModel')?.text ?? '',
      };
    } else {
      const video = findKey(data.contents, 'videoRenderer');
      if (video?.videoId) {
        latest = {
          id: video.videoId,
          title: video.title?.runs?.[0]?.text ?? video.title?.simpleText ?? '',
          views: video.shortViewCountText?.simpleText ?? video.viewCountText?.simpleText ?? '',
          age: video.publishedTimeText?.simpleText ?? '',
          duration: video.lengthText?.simpleText ?? '',
        };
      }
    }
    if (latest && !/^[\w-]{6,20}$/.test(latest.id)) latest = null;

    // For Subscribe/Unsubscribe in the ⋮ menu (subscribe.js): the channel's ID,
    // and whether you're subscribed (signed in only, null if unknown).
    const channelId = data.metadata?.channelMetadataRenderer?.externalId ?? html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ?? null;
    const state = findKey(data.frameworkUpdates, 'subscriptionStateEntity');
    const subscribed = typeof state?.subscribed === 'boolean' ? state.subscribed : typeof findKey(header, 'subscribed') === 'boolean' ? findKey(header, 'subscribed') : null;
    return { banner, videos, latest, channelId, subscribed };
  }

  /** `fresh`: skips the saved copies (the ⋮ menu needs the current state). */
  function loadChannel(path, fresh = false) {
    if (!fresh && channelInfo.has(path)) return channelInfo.get(path);
    const promise = (async () => {
      try {
        const cached = fresh ? null : JSON.parse(sessionStorage.getItem(CHANNEL_CACHE_KEY + path) ?? 'null');
        if (cached && Date.now() - cached.time < CHANNEL_TTL_MS) return cached.info;
      } catch {
        /* Storage isn't available: just fetch. */
      }
      try {
        const response = await fetch(`${location.origin}${path}/videos`, { credentials: 'same-origin' });
        if (!response.ok) return null;
        const info = parseChannelPage(await response.text());
        try {
          sessionStorage.setItem(CHANNEL_CACHE_KEY + path, JSON.stringify({ time: Date.now(), info }));
        } catch {
          /* Full or not available. That's fine. */
        }
        return info;
      } catch {
        return null;
      }
    })();
    channelInfo.set(path, promise);
    // A failed load is tried again next time.
    promise.then((info) => {
      if (!info && channelInfo.get(path) === promise) channelInfo.delete(path);
    });
    return promise;
  }

  /** "/@Grian" (or /channel/UC…) for a channel card, or null. */
  function channelPathOf(card) {
    for (const link of card.querySelectorAll('a[href]')) {
      const path = kit.channelPath(link.getAttribute('href'));
      if (path) return path;
    }
    return null;
  }

  /** The newer card type can rebuild itself and lose what JustTube added. */
  function channelCardIncomplete(card, info) {
    return (
      (info.latest && !card.querySelector('.jt-channel-latest')) ||
      (card.dataset.jtBanner && !card.querySelector(':scope > .jt-channel-banner'))
    );
  }

  function clearChannelCard(card) {
    for (const el of card.querySelectorAll('.jt-channel-banner, .jt-channel-latest, .jt-channel-videos')) el.remove();
  }

  /**
   * The banner, made smaller from the original. YouTube's link crops it and
   * adds white where the original is too small, which showed as a light bar on
   * some cards, so the uncropped picture is used.
   */
  function bannerUrl(url) {
    const m = url.match(/^(https:\/\/yt3\.(?:googleusercontent|ggpht)\.com\/[^=?#]+)=/);
    return m ? `${m[1]}=w1707` : url;
  }

  function fillChannelCard(card, info) {
    clearChannelCard(card);
    card.dataset.jtFilled = '1';
    if (info.banner) {
      // Only once the picture has loaded, so a missing banner leaves a plain
      // card.
      const url = bannerUrl(info.banner).replace(/["\\]/g, '');
      const path = card.dataset.jtChannel;
      const probe = new Image();
      probe.onload = () => {
        if (!card.isConnected || card.dataset.jtChannel !== path || card.querySelector(':scope > .jt-channel-banner')) return;
        const banner = kit.el('div', 'jt-channel-banner');
        banner.style.setProperty('--jt-banner', `url("${url}")`);
        card.prepend(banner);
        card.dataset.jtBanner = '1';
      };
      probe.src = url;
    }
    // "860 videos" after "@handle • subscribers".
    const metadata = card.matches('ytd-channel-renderer')
      ? card.querySelector('#metadata')
      : card.matches(CHANNEL_LOCKUP)
        ? card.querySelector('.ytContentMetadataViewModelMetadataRow')
        : null;
    if (info.videos && metadata) metadata.append(kit.el('span', 'jt-channel-videos', info.videos));

    // ytd-channel-renderer: inside its content row. Newer types: on the card.
    const section = card.matches('ytd-channel-renderer') ? card.querySelector('#content-section') : card;
    if (info.latest && section) {
      const { id, title, views, age, duration } = info.latest;
      const link = kit.el('a', 'jt-channel-latest');
      link.href = `/watch?v=${id}`;
      link.title = title;
      const thumb = kit.el('div', 'jt-latest-thumb');
      const img = kit.el('img');
      img.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
      img.alt = '';
      img.loading = 'lazy';
      thumb.append(img);
      if (duration) thumb.append(kit.el('span', 'jt-latest-duration', duration));
      const text = kit.el('div', 'jt-latest-text');
      const meta = kit.el('div', 'jt-latest-meta');
      if (views) meta.append(kit.el('span', 'jt-latest-views', views));
      if (age) meta.append(kit.el('span', 'jt-latest-age', age));
      text.append(kit.el('div', 'jt-latest-title', title), meta);
      const body = kit.el('div', 'jt-latest-body');
      body.append(thumb, text);
      link.append(kit.el('div', 'jt-latest-label', t('Latest Video')), body);
      section.append(link);
    }
  }

  function onChannelVisible(entries) {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const card = entry.target;
      channelObserver.unobserve(card);
      const path = card.dataset.jtChannel;
      if (!path) continue;
      loadChannel(path).then((info) => {
        if (info) channelLoaded.set(path, info);
        // The card may have been reused for another channel.
        if (info && card.isConnected && card.dataset.jtChannel === path) fillChannelCard(card, info);
      });
    }
  }

  function markChannelLockups() {
    for (const lockup of document.querySelectorAll('ytd-search ytd-item-section-renderer > #contents > yt-lockup-view-model')) {
      const isChannel = !!lockup.querySelector(':scope > div > a.ytLockupViewModelContentImage :is(yt-decorated-avatar-view-model, yt-avatar-shape)');
      if (isChannel !== lockup.hasAttribute('data-jt-channel-lockup')) lockup.toggleAttribute('data-jt-channel-lockup', isChannel);
    }
  }

  // Only the channel that matches the search. YouTube puts the best match first
  // and mixes other channels in with the videos. Kept: the first channel, and
  // any listed with it before the first video. The rest are hidden (layout.css,
  // data-jt-channel-extra).
  function markExtraChannels() {
    let videoSeen = false; // In this batch or before.
    let pastFirstBatch = false;
    let kept = false;
    for (const contents of document.querySelectorAll('ytd-search ytd-section-list-renderer > #contents > ytd-item-section-renderer > #contents')) {
      for (const item of contents.children) {
        if (!item.matches(CHANNEL_RESULT)) {
          if (item.matches('ytd-video-renderer, yt-lockup-view-model')) videoSeen = true;
          continue;
        }
        const keep = !pastFirstBatch && (!kept || !videoSeen);
        if (keep) kept = true;
        if (keep === item.hasAttribute('data-jt-channel-extra')) item.toggleAttribute('data-jt-channel-extra', !keep);
      }
      if (videoSeen) pastFirstBatch = true;
    }
  }

  function syncChannelCards() {
    if (!settings.searchGrid || location.pathname !== '/results') return;
    markChannelLockups();
    markExtraChannels();
    for (const card of document.querySelectorAll(`ytd-search ${CHANNEL_RESULT}:not([data-jt-channel-extra])`)) {
      const path = channelPathOf(card);
      if (!path) continue;
      if (card.dataset.jtChannel === path) {
        // Already done: puts back anything YouTube removed (a few times at
        // most).
        const info = channelLoaded.get(path);
        const refills = Number(card.dataset.jtRefills ?? 0);
        if (card.dataset.jtFilled && info && refills < MAX_REFILLS && channelCardIncomplete(card, info)) {
          card.dataset.jtRefills = String(refills + 1);
          fillChannelCard(card, info);
        }
        continue;
      }
      // New card, or YouTube reused it for another channel.
      clearChannelCard(card);
      delete card.dataset.jtFilled;
      delete card.dataset.jtBanner;
      delete card.dataset.jtRefills;
      card.dataset.jtChannel = path;
      channelObserver ??= new IntersectionObserver(onChannelVisible, { rootMargin: '800px 0px' });
      channelObserver.observe(card);
    }
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  let observer = null;
  let timer = 0;

  // YouTube only builds the full sidebar when it's opened or ☰ is hovered, so
  // the icon rail waited until you hovered ☰. This sends that hover once, so
  // it's built straight away.
  let guidePrimed = false;

  function primeGuide() {
    if (guidePrimed) return;
    const button = document.querySelector('ytd-masthead #guide-button');
    if (!button) return;
    guidePrimed = true;
    if (document.querySelector('ytd-guide-renderer ytd-guide-section-renderer')) return; // Already built.
    button.dispatchEvent(new MouseEvent('mouseenter'));
    button.dispatchEvent(new MouseEvent('mouseleave'));
  }

  // Page state on <html>, so stylesheets can use simple attribute selectors
  // instead of :has() on the whole page (which was slow).
  // "Rail mode": the sidebar is docked. YouTube drops this for a moment while
  // changing pages, which flashed. So rail mode turns on at once but only turns
  // off once it's been undocked for a moment, except on watch pages.
  const RAIL_GRACE_MS = 600;
  let railTimer = 0;
  let drawerObserver = null;
  let observedDrawer = null;

  function syncRail() {
    const drawer = document.querySelector('tp-yt-app-drawer#guide');
    if (!drawer) return;
    if (drawer !== observedDrawer) {
      // Again if YouTube replaced the drawer.
      observedDrawer = drawer;
      drawerObserver ??= new MutationObserver(syncRail);
      drawerObserver.disconnect();
      drawerObserver.observe(drawer, { attributes: true, attributeFilter: ['persistent'] });
    }
    // Settings pages (/account…) have YouTube's own settings menu where the
    // sidebar goes, so there's no rail there.
    const settingsPage = /^\/account(?:[_/]|$)/.test(location.pathname);
    if (drawer.hasAttribute('persistent') && !settingsPage) {
      clearTimeout(railTimer);
      railTimer = 0;
      if (!html.hasAttribute('data-jt-rail')) html.setAttribute('data-jt-rail', '');
    } else if (html.hasAttribute('data-jt-rail') && !railTimer) {
      const leave = () => {
        railTimer = 0;
        if (!drawer.hasAttribute('persistent') || /^\/account(?:[_/]|$)/.test(location.pathname)) html.removeAttribute('data-jt-rail');
        syncPageState();
      };
      if (location.pathname === '/watch' || settingsPage) leave();
      else railTimer = setTimeout(leave, RAIL_GRACE_MS);
    }
  }

  // Pointing at the docked icon rail widens it over the page ("Widen sidebar on
  // hover"). The short waits keep a passing pointer from opening it.
  const WIDEN_DELAY = 40;
  const NARROW_DELAY = 80;
  const NARROW_TIME = 180; // The narrowing animation (layout.css).
  let widenTimer = 0;
  let widenWant = false;

  function widenRail(want) {
    if (want === widenWant) return;
    widenWant = want;
    clearTimeout(widenTimer);
    const drawer = document.querySelector('tp-yt-app-drawer#guide');
    if (want) drawer?.removeAttribute('data-jt-narrowing');
    widenTimer = setTimeout(() => {
      const guide = document.querySelector('tp-yt-app-drawer#guide');
      if (want) guide?.setAttribute('data-jt-hover', '');
      else if (guide?.hasAttribute('data-jt-hover')) {
        // Narrows first, still looking open; the rest goes when it's narrow.
        guide.setAttribute('data-jt-narrowing', '');
        widenTimer = setTimeout(() => {
          guide.removeAttribute('data-jt-hover');
          guide.removeAttribute('data-jt-narrowing');
        }, NARROW_TIME);
      }
    }, want ? WIDEN_DELAY : NARROW_DELAY);
  }

  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch' || !(e.target instanceof Element)) return;
      const on = html.getAttribute('data-jt') === 'on' && html.getAttribute('data-jt-widen-sidebar') === 'on';
      widenRail(on && !!e.target.closest('tp-yt-app-drawer#guide #contentContainer'));
    },
    { passive: true, capture: true },
  );
  // Out of the window: no more pointer events follow.
  document.addEventListener('pointerout', (e) => e.relatedTarget || widenRail(false), { passive: true, capture: true });

  function syncPageState() {
    const set = (name, on) => {
      if (html.hasAttribute(name) !== on) html.toggleAttribute(name, on);
    };
    syncRail();
    set('data-jt-signed-in', !!document.querySelector('ytd-masthead #avatar-btn'));
    set(
      'data-jt-guide-docked',
      html.hasAttribute('data-jt-rail') && !!document.querySelector('ytd-guide-renderer ytd-guide-section-renderer'),
    );
    // Search with the Shorts filter: YouTube changes the results without
    // changing the address, leaving only Shorts. Shorts shelves then show even
    // with Shorts hidden.
    const results = location.pathname === '/results' ? document.querySelector('ytd-search:not([hidden]) ytd-section-list-renderer') : null;
    set(
      'data-jt-search-shorts',
      (location.pathname === '/results' && searchFilterIsShorts()) ||
      !!results &&
        !!results.querySelector('ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer, a[href^="/shorts/"]') &&
        // No normal videos. Shorts can be built like videos, so anything in a
        // Shorts shelf or linking to one doesn't count.
        !results.querySelector(
          ':is(ytd-video-renderer, yt-lockup-view-model):not(grid-shelf-view-model *, ytd-reel-shelf-renderer *):not(:has(a[href^="/shorts/"]))',
        ),
    );
    const PAGES = { '/': 'home', '/feed/subscriptions': 'subscriptions', '/feed/downloads': 'downloads', '/feed/history': 'history' };
    // Watch later and Liked videos as a grid (layout.css, "playlist-grid").
    const list = location.pathname === '/playlist' ? new URLSearchParams(location.search).get('list') : null;
    const page = list === 'WL' || list === 'LL' ? 'playlist-grid' : PAGES[location.pathname] ?? 'other';
    if (html.getAttribute('data-jt-page') !== page) html.setAttribute('data-jt-page', page);
  }

  function run() {
    timer = 0;
    if (!settings.enabled) return;
    syncPageState();
    primeGuide();
    if (settings.youLinks === 'menu' || settings.moveCreate || settings.groupMenu) syncMenus();
    syncToastTimer();
    if (settings.showDislikes) syncDislikes();
    syncGuide();
    syncMiniSubsIcon();
    syncDownloads();
    syncSearchShelves();
    syncChannelCards();
    syncChannelTab();
    syncHomeHero();
    syncAdTags();
  }

  // ---- "#ad" after titles that are cut off ----
  // The tag is the title's ::after (declutter.css), so when YouTube cuts a long
  // title short, the tag is cut off too. For those, a floating copy goes at the
  // end of the last line instead ("Long titl… #ad"), pushed down there by a
  // spacer (the box's ::before).
  const TAG_CARDS = kit.VIDEO_CARDS;
  const TAG_TITLES = '.ytLockupMetadataViewModelTitle > span, .yt-lockup-metadata-view-model__title > span, a#video-title > yt-formatted-string, yt-formatted-string#video-title';

  function tagFor(card) {
    const label = card.querySelector('.sponsorThumbnailLabelVisible');
    const style = label?.getAttribute('style') ?? '';
    if (/category-(sponsor|exclusive_access)/.test(style)) return '#ad';
    if (/category-selfpromo/.test(style)) return '#promo';
    return null;
  }

  /** The box that cuts off the title: the title or a parent. */
  function clampBox(title, card) {
    for (let el = title; el && el !== card; el = el.parentElement) {
      const n = parseInt(getComputedStyle(el).webkitLineClamp, 10);
      if (n > 0) return [el, n];
    }
    return [null, 0];
  }

  function untag(box) {
    box.removeAttribute('data-jt-tag-clamp');
    for (const el of box.closest(TAG_CARDS)?.querySelectorAll('[data-jt-tag-clamped]') ?? []) el.removeAttribute('data-jt-tag-clamped');
    for (const extra of box.querySelectorAll(':scope > .jt-tag-float')) extra.remove();
  }

  let adTagsAt = 0;
  let adTagsTimer = 0;

  function untagAll() {
    for (const box of document.querySelectorAll('[data-jt-tag-clamp]')) untag(box);
  }

  function syncAdTags() {
    // At most twice a second, since it measures every tagged title.
    const now = performance.now();
    clearTimeout(adTagsTimer);
    if (now - adTagsAt < 500) {
      adTagsTimer = setTimeout(syncAdTags, 500 - (now - adTagsAt));
      return;
    }
    adTagsAt = now;
    if (!settings.enabled || !settings.sponsorTag) {
      untagAll();
      return;
    }
    // Boxes whose card lost its tag.
    for (const box of document.querySelectorAll('[data-jt-tag-clamp]')) {
      const card = box.closest(TAG_CARDS);
      if (!card || !tagFor(card)) untag(box);
    }
    for (const label of document.querySelectorAll('.sponsorThumbnailLabelVisible')) {
      const card = label.closest(TAG_CARDS);
      const tag = card && tagFor(card);
      const title = tag && card.querySelector(TAG_TITLES);
      if (!title || !title.offsetParent) continue;
      const [box, lines] = clampBox(title, card);
      if (!box) continue;
      const clamped = box.hasAttribute('data-jt-tag-clamp');
      const overflows = box.scrollHeight > box.clientHeight + 1;
      if (overflows && !clamped) {
        const float = document.createElement('span');
        float.className = 'jt-tag-float';
        float.textContent = tag;
        box.style.setProperty('--jt-tag-above', String(lines - 1));
        box.setAttribute('data-jt-tag-clamp', '');
        box.prepend(float);
        title.setAttribute('data-jt-tag-clamped', '');
      } else if (clamped) {
        // YouTube can redraw the title inside the box, leaving the old copy
        // beside a new title that shows its own tag ("#ad #ad"). One copy, and
        // the title shown now hides its tag.
        const floats = box.querySelectorAll(':scope > .jt-tag-float');
        for (const extra of [...floats].slice(1)) extra.remove();
        for (const el of box.querySelectorAll('[data-jt-tag-clamped]')) if (el !== title) el.removeAttribute('data-jt-tag-clamped');
        if (floats.length && !title.hasAttribute('data-jt-tag-clamped')) title.setAttribute('data-jt-tag-clamped', '');
        const float = floats[0];
        if (!float) {
          untag(box); // YouTube rebuilt the title, so it's set up again next time.
        } else if (!overflows) {
          // Fits now? Checks without the floating tag before putting it back
          // inline.
          untag(box);
          if (box.scrollHeight > box.clientHeight + 1) {
            box.setAttribute('data-jt-tag-clamp', '');
            box.prepend(float);
            title.setAttribute('data-jt-tag-clamped', '');
          }
        } else if (float.textContent !== tag) {
          float.textContent = tag;
        }
      }
    }
  }

  // ---- Empty Home: a search page ----
  // Signed out (or with watch history off), Home has no videos, only a "Your
  // YouTube history is off" box. Instead it becomes a search page: the YouTube
  // logo over the search box, which moves there from the top bar (the same box,
  // so suggestions and "/" still work). layout.css places it with
  // --jt-hero-x/--jt-hero-w.
  let heroLogo = null;
  let heroObserver = null;

  // Goes by the page on screen, not the address: after a search the address
  // changes at once, but Home stays until the results show, and the box stays
  // until then.
  /**
   * Home as a search page: when it has no videos, or always with Search-only
   * Home on.
   */
  /**
   * Filters → Type → Shorts in search, read from the address. `sp` holds the
   * filters, and Shorts is the bytes 0x10 0x09, whatever other filters are on.
   */
  function searchFilterIsShorts() {
    let sp = new URLSearchParams(location.search).get('sp');
    if (!sp) return false;
    try {
      while (/%[0-9A-F]{2}/i.test(sp)) sp = decodeURIComponent(sp);
      const bytes = atob(sp.replace(/-/g, '+').replace(/_/g, '/'));
      return bytes.includes('\x10\x09');
    } catch {
      return false;
    }
  }

  function homeIsEmpty() {
    const home = document.querySelector('ytd-page-manager > ytd-browse[page-subtype="home"]:not([hidden])');
    if (!home) return false;
    if (settings.searchHome) return true;
    return !!home.querySelector('ytd-feed-nudge-renderer') && !home.querySelector('ytd-rich-item-renderer');
  }

  // Where the page is, ignoring motion.js's slide (measured mid-slide, the box
  // ended up off centre).
  function placeHero() {
    const pages = document.querySelector('ytd-page-manager');
    if (!pages) return;
    const { x: left, w: width } = kit.pageBox(pages);
    html.style.setProperty('--jt-hero-x', `${Math.round(left - scrollX + width / 2)}px`);
    html.style.setProperty('--jt-hero-w', `${Math.round(width)}px`);
  }

  // YouTube switches pages by setting [hidden] on the old one, which the main
  // observer doesn't see. Watched here, so the box leaves as soon as Home does.
  let pageSwitchObserver = null;
  let heroReturnTimer = 0;

  function watchPageSwitch(on) {
    if (!on) {
      pageSwitchObserver?.disconnect();
      pageSwitchObserver = null;
      return;
    }
    const pages = document.querySelector('ytd-page-manager');
    if (!pages || pageSwitchObserver) return;
    pageSwitchObserver = new MutationObserver(() => syncHomeHero());
    pageSwitchObserver.observe(pages, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  }

  function setHero(on) {
    if (on === html.hasAttribute('data-jt-home-hero')) return;
    if (on) {
      if (!heroLogo) {
        heroLogo = document.createElement('a');
        heroLogo.className = 'jt-home-logo';
        heroLogo.href = '/';
        heroLogo.setAttribute('aria-label', 'YouTube');
      }
      fillHeroLogo();
      if (!heroLogo.isConnected) document.body.append(heroLogo);
      placeHero();
      heroObserver ??= new ResizeObserver(placeHero);
      const pages = document.querySelector('ytd-page-manager');
      if (pages) heroObserver.observe(pages);
      window.addEventListener('resize', placeHero);
      watchPageSwitch(true);
      clearTimeout(heroReturnTimer);
      html.removeAttribute('data-jt-search-return');
      html.setAttribute('data-jt-home-hero', '');
    } else {
      html.removeAttribute('data-jt-home-hero');
      heroObserver?.disconnect();
      watchPageSwitch(false);
      window.removeEventListener('resize', placeHero);
      // Back in the top bar: it fades in there (layout.css).
      html.setAttribute('data-jt-search-return', '');
      clearTimeout(heroReturnTimer);
      heroReturnTimer = setTimeout(() => html.removeAttribute('data-jt-search-return'), 600);
    }
  }

  function fillHeroLogo() {
    if (!heroLogo || heroLogo.firstChild) return;
    const svg = document.querySelector('ytd-masthead ytd-topbar-logo-renderer #logo-icon svg');
    if (svg) heroLogo.append(svg.cloneNode(true));
  }

  function syncHomeHero() {
    setHero(settings.enabled && homeIsEmpty());
    fillHeroLogo(); // The top bar's logo can show up after the page.
  }

  // ---- Opening a video: the sidebar hides at once ----
  // The watch page has no sidebar, but YouTube only hides it once the video's
  // page has loaded. Clicking a video link hides it straight away (layout.css,
  // data-jt-to-watch) until the watch page takes over.
  let toWatchTimer = 0;

  function clearToWatch(delay = 0) {
    clearTimeout(toWatchTimer);
    toWatchTimer = delay ? setTimeout(() => html.removeAttribute('data-jt-to-watch'), delay) : 0;
    if (!delay) html.removeAttribute('data-jt-to-watch');
  }

  function onLinkClick(e) {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('#guide-button, ytd-guide-renderer, ytd-mini-guide-renderer')) {
      clearToWatch(); // Opening the sidebar on purpose.
      return;
    }
    const a = target?.closest('a[href]');
    if (!a || location.pathname === '/watch') return;
    const url = new URL(a.href, location.href);
    const toVideo = url.pathname === '/watch' || (settings.shorts !== 'youtube' && url.pathname.startsWith('/shorts/'));
    if (url.origin !== location.origin || !toVideo) return;
    html.setAttribute('data-jt-to-watch', '');
    clearToWatch(8000); // Never longer than this.
  }

  function onNavigateFinish() {
    if (settings.enabled) syncToasts(true);
    // The watch page has hidden the sidebar itself by now. Anywhere else, it
    // comes back.
    if (html.hasAttribute('data-jt-to-watch')) clearToWatch(location.pathname === '/watch' ? 1000 : 0);
    if (html.hasAttribute('data-jt-home-hero')) syncHomeHero();
    schedule();
  }

  // ---- Channels open on their Videos tab ----
  // Opening a channel's main page (/@name, /channel/…) clicks its Videos tab,
  // once per visit. Home is still one click away. Until then, Home's content is
  // hidden so it doesn't flash.
  let channelHandled = ''; // The channel already switched (or given up on) this visit.
  let channelSwitchTimer = 0;

  function setChannelSwitching(on) {
    clearTimeout(channelSwitchTimer);
    channelSwitchTimer = 0;
    if (on) {
      html.setAttribute('data-jt-channel-switching', '');
      channelSwitchTimer = setTimeout(() => html.removeAttribute('data-jt-channel-switching'), 2500);
    } else {
      html.removeAttribute('data-jt-channel-switching');
    }
  }

  function syncChannelTab() {
    const path = location.pathname;
    const channel = path.match(kit.CHANNEL_PAGE)?.[0] ?? (kit.isChannelPage() ? path.match(/^\/[^/]+/)[0] : '');
    if (channel !== channelHandled) channelHandled = '';
    const atRoot = !!channel && /^\/?$/.test(path.slice(channel.length));
    if (!(settings.channelVideos || settings.channelHideHome) || !atRoot || channelHandled === channel) {
      if (html.hasAttribute('data-jt-channel-switching') && !atRoot) setChannelSwitching(false);
      return;
    }
    if (!html.hasAttribute('data-jt-channel-switching')) setChannelSwitching(true);
    const browse = document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden])');
    // All of them: Home may be left off (settings) and still be the open one.
    const tabs = browse ? [...browse.querySelectorAll('yt-tab-group-shape yt-tab-shape, tp-yt-paper-tab')] : [];
    const shown = (tab) => tab.getBoundingClientRect().width > 0;
    if (!tabs.some(shown)) return; // Not built yet. The next change tries again.
    const title = (t) => (t.getAttribute('tab-title') ?? t.textContent).trim();
    // Only while Home is the open tab.
    if (tabs[0].getAttribute('aria-selected') !== 'true' && !tabs[0].matches('.iron-selected')) return;
    let videos = tabs.find((t) => /^videos$/i.test(title(t)));
    // Other languages, or no Videos tab: the first tab shown after Home.
    if (!videos && (!/^en\b/i.test(html.lang) || settings.channelHideHome)) videos = tabs.slice(1).find(shown);
    channelHandled = channel;
    if (!videos) {
      setChannelSwitching(false);
      return;
    }
    videos.click();
  }

  function schedule() {
    if (!timer) timer = setTimeout(run, 120);
  }

  /** Menus are updated straight away, so the profile menu opens already
      complete. */
  function onMutations(records) {
    checkToastMutations(records);
    // The search box leaves Home as soon as the next page replaces it.
    if (html.hasAttribute('data-jt-home-hero') && settings.enabled) syncHomeHero();
    // Text-only changes (the player's clock…) are only checked for the notice.
    if (records.every((r) => r.type === 'characterData')) return;
    watchPopups();
    schedule();
  }

  // Menus are in ytd-popup-container. Watching only that lets JustTube's rows
  // go back in as soon as YouTube rebuilds a menu, so it never jumps.
  let popupsWatched = false;

  function watchPopups() {
    if (popupsWatched) return;
    popupsWatched = true;
    kit.whenElement('ytd-popup-container').then((popups) => {
      new MutationObserver(() => {
        if (settings.enabled && (settings.youLinks === 'menu' || settings.moveCreate || settings.groupMenu)) syncMenus();
      }).observe(popups, { childList: true, subtree: true });
    });
  }

  // The search card hover (layout.css) and Dim thumbnails' brighten on hover
  // (base.css) follow the card under the pointer. YouTube's preview is a
  // separate player over the card, which ends the card's :hover, so the hovered
  // card is tracked here and kept while the pointer is on its preview.
  const SEARCH_CARD = 'ytd-search :is(ytd-video-renderer, ytd-playlist-renderer)';
  const ANY_CARD = kit.ANY_CARDS;
  let hoveredCard = null;

  // ---- Tooltips: icon-only sidebars and top-bar icons ----
  // Pointing at an icon without a visible name shows its name in a dark pill:
  // beside the small sidebars' entries, and under the top bar's icon buttons.
  // It's one element on <body>, since inside the sidebar it would be cut off.
  // Browser tooltips (`title`) are removed so only one shows. YouTube's own
  // top-bar tooltips are hidden (layout.css).
  const TIP_SIDE = [
    'ytd-mini-guide-entry-renderer',
    'tp-yt-app-drawer#guide ytd-guide-entry-renderer',
    'tp-yt-app-drawer#guide .jt-guide-entry',
    'tp-yt-app-drawer#guide .jt-channels-toggle',
  ].join(', ');
  const TIP_BELOW = [
    'ytd-masthead #guide-button',
    'ytd-masthead #voice-search-button',
    'ytd-masthead .ytSearchboxComponentSearchButton',
    'ytd-masthead #search-icon-legacy',
    'ytd-masthead #end ytd-topbar-menu-button-renderer',
    'ytd-masthead #end ytd-notification-topbar-button-renderer',
    'ytd-masthead #end ytd-button-renderer',
    'ytd-masthead #end .jt-settings-button',
    'ytd-masthead #end #avatar-btn',
    'ytd-masthead #end button',
  ].join(', ');
  let tip = null;
  let tipFor = null;
  let tipTimer = 0;

  /**
   * Removes the browser's tooltip text from `el` and everything in it, and
   * keeps it for ours.
   */
  function stealTitles(el) {
    for (const t of [el, ...el.querySelectorAll('[title]')]) {
      const title = t.getAttribute('title');
      if (title === null) continue;
      if (title && !t.dataset.jtTip) t.dataset.jtTip = title;
      t.removeAttribute('title');
    }
  }

  function nameOf(el) {
    return (
      el.getAttribute('aria-label') ||
      el.dataset.jtTip ||
      el.querySelector('[data-jt-tip]')?.dataset.jtTip ||
      el.querySelector('[aria-label]')?.getAttribute('aria-label') ||
      ''
    ).trim();
  }

  /** A sidebar entry's name, if its label isn't fully shown (else null). */
  function hiddenLabel(entry) {
    const label = entry.querySelector('tp-yt-paper-item > :is(.title, yt-formatted-string), .title, #endpoint .title, :scope > span');
    const text = (label?.textContent || nameOf(entry)).trim();
    if (!text) return null;
    if (!label || !label.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return text;
    const r = label.getBoundingClientRect();
    const box = (label.closest('tp-yt-paper-item, a') ?? entry).getBoundingClientRect();
    const shown = Math.min(r.right, box.right) - r.left;
    return shown < Math.min(r.width, label.scrollWidth) - 2 ? text : null;
  }

  /** A top-bar button's name, if it only shows an icon (else null). */
  function iconName(button) {
    if (button.textContent.trim() && button.querySelector('.ytSpecButtonShapeNextButtonTextContent, yt-formatted-string:not(:empty), span:not(:empty)')?.checkVisibility()) return null;
    return nameOf(button) || null;
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    tip?.removeAttribute('data-show');
  }

  function onTipOver(e) {
    const t = e.target instanceof Element ? e.target : null;
    const side = t?.closest(TIP_SIDE);
    const below = side ? null : t?.closest(TIP_BELOW);
    const target = side ?? below ?? null;
    if (target === tipFor) return;
    hideTip();
    if (!target) return;
    tipFor = target;
    stealTitles(target);
    tipTimer = setTimeout(() => {
      if (tipFor !== target || !target.isConnected) return;
      const text = side ? hiddenLabel(target) : iconName(target);
      if (!text) return;
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'jt-tip';
        tip.setAttribute('role', 'tooltip');
      }
      if (!tip.isConnected) document.body.append(tip);
      tip.textContent = text;
      tip.toggleAttribute('data-below', !side);
      const r = (side ? target.querySelector('#endpoint, tp-yt-paper-item, a') ?? target : target).getBoundingClientRect();
      if (side) {
        tip.style.left = `${Math.round(r.right + 8)}px`;
        tip.style.top = `${Math.round(r.top + r.height / 2)}px`;
      } else {
        // Centred under the icon, 8px inside the window.
        const w = tip.offsetWidth;
        const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), html.clientWidth - w - 8);
        tip.style.left = `${Math.round(left)}px`;
        tip.style.top = `${Math.round(r.bottom + 8)}px`;
      }
      tip.setAttribute('data-show', '');
    }, 400);
  }

  function onPointerOver(e) {
    onTipOver(e);
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('ytd-video-preview, #video-preview')) return; // Keeps the card under the preview.
    const card = target?.closest(SEARCH_CARD) ?? target?.closest(ANY_CARD) ?? null;
    if (card === hoveredCard) return;
    hoveredCard?.removeAttribute('data-jt-hover');
    hoveredCard = card;
    card?.setAttribute('data-jt-hover', '');
  }

  // "/" goes to the search box (unless you're typing). The text field exactly,
  // since the search box also has a hidden file input (search by image).
  const SEARCH_INPUT =
    'ytd-masthead :is(input[name="search_query"], input#search, yt-searchbox input:not([type="file"]):not([type="hidden"]):not([type="button"]):not([type="submit"]))';

  function onSlash(e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
    if (kit.typingIn(e)) return;
    const input = document.querySelector(SEARCH_INPUT);
    if (!input) return;
    e.preventDefault();
    e.stopPropagation();
    input.focus();
    input.select();
  }

  // Escape in the search box leaves it (and closes its suggestions), so the
  // page's keys work again.
  // A comment opened from the notifications menu: YouTube's popup blocks the
  // wheel there, so the comment list is scrolled here instead.
  const COMMENT_LIST = 'ytd-multi-page-menu-renderer[menu-style="multi-page-menu-style-type-comments"] > #container';
  function canScroll(el, dy) {
    if (el.scrollHeight <= el.clientHeight + 1) return false;
    const oy = getComputedStyle(el).overflowY;
    if (oy !== 'auto' && oy !== 'scroll') return false;
    return dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
  }
  function onMenuWheel(e) {
    if (e.ctrlKey || !e.deltaY || !(e.target instanceof Element)) return;
    const list = e.target.closest(COMMENT_LIST);
    if (!list) return;
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= list.clientHeight;
    let el = e.target;
    while (el && el !== list && !canScroll(el, dy)) el = el.parentElement;
    e.preventDefault();
    e.stopPropagation();
    if (el && canScroll(el, dy)) el.scrollTop += dy;
  }

  function onEscape(e) {
    if (e.key !== 'Escape' || e.isComposing) return;
    const input = document.querySelector(SEARCH_INPUT);
    const active = document.activeElement;
    if (!input || (active !== input && !input.contains(active) && !(e.composedPath?.() ?? []).includes(input))) return;
    setTimeout(() => input.blur(), 0); // After YouTube has handled the key.
  }

  /** Runs when settings change. */
  function update(next) {
    settings = next;
    if (next.enabled && !observer) {
      observer = new MutationObserver(onMutations);
      observer.observe(html, { childList: true, subtree: true, characterData: true });
      document.addEventListener('yt-navigate-finish', onNavigateFinish);
      document.addEventListener('click', onLinkClick, true);
      window.addEventListener('resize', schedule);
      window.addEventListener('keydown', onSlash, true);
      window.addEventListener('keydown', onEscape, true);
      document.addEventListener('pointerover', onPointerOver, { passive: true });
      document.addEventListener('pointerdown', hideTip, true);
      document.addEventListener('wheel', hideTip, { passive: true, capture: true });
      window.addEventListener('wheel', onMenuWheel, { passive: false, capture: true });
      html.addEventListener('pointerleave', hideTip);
    } else if (!next.enabled && observer) {
      observer.disconnect();
      observer = null;
      document.removeEventListener('yt-navigate-finish', onNavigateFinish);
      document.removeEventListener('click', onLinkClick, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('keydown', onSlash, true);
      window.removeEventListener('keydown', onEscape, true);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerdown', hideTip, true);
      document.removeEventListener('wheel', hideTip, { capture: true });
      window.removeEventListener('wheel', onMenuWheel, { capture: true });
      html.removeEventListener('pointerleave', hideTip);
      hideTip();
    }
    if (!next.enabled) {
      setHero(false);
      clearToWatch();
      clearTimeout(adTagsTimer);
      untagAll();
      hoveredCard?.removeAttribute('data-jt-hover');
      hoveredCard = null;
    }
    if (!next.enabled || !next.showDislikes) clearDislikes();
    if (!next.enabled || !(next.youLinks === 'menu' || next.moveCreate)) {
      for (const el of document.querySelectorAll('.jt-menu-section')) el.remove();
    }
    if (!next.enabled || !next.groupMenu) {
      for (const sections of document.querySelectorAll('ytd-multi-page-menu-renderer #sections')) clearMenuGroups(sections);
      for (const menu of document.querySelectorAll('ytd-multi-page-menu-renderer')) clearAccountHeader(menu);
    } else {
      syncMenus();
    }
    syncToastTimer();
    syncDownloads();
    syncGuide(); // Also undoes the sidebar changes when turned off.
    applyChannelsCollapsed();
    schedule();
  }

  kit.onSettings(update);
  globalThis.JustTubeDom = Object.freeze({ loadChannel });
})();
