/*
 * A channel page's own controls (with the "Channel layout" setting, which also
 * shortens the header, styles/channel.css):
 *
 * - The channel's numbers under its name: subscribers, videos, views and the
 *   year it was made, from its "About" data. YouTube's own lines (description,
 *   links) are hidden; "Channel info" in the Subscribe menu (blocklist.js)
 *   opens YouTube's window with them.
 * - The channel's name in the tab bar once the header has scrolled away.
 * - "Hide watched", "Half watched" and "Play all" beside the sort chips of
 *   Videos and Live; "Half watched" takes the place of the "Oldest" chip.
 *
 * Exposes globalThis.JustTubeChannel = { openAbout }.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const BROWSE = 'ytd-browse[page-subtype="channels"]:not([hidden])';
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    unwatched: ['M4 4l16 16', 'M9.5 5.5A9 9 0 0 1 21 12a12 12 0 0 1-2.2 2.9', 'M6.5 7.5A12 12 0 0 0 3 12c1.8 3.7 5 6.5 9 6.5 1.3 0 2.5-.3 3.6-.8'],
    play: ['M8 5.5v13l11-6.5z'],
    partial: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 7.5V12l3 2'],
  };
  const ENOUGH = 300; // Loaded videos at which "Half watched" stops asking for more.

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  let unwatched = false; // Off again on every page.
  let partial = false;
  const about = new Map(); // channel path → its numbers, null while asked, false if not to be had
  const KEPT = 30 * 60 * 1000;

  const on = () => settings.enabled && settings.channelLayout;
  const browse = () => document.querySelector(BROWSE);

  function button(icon, label, run) {
    const b = kit.el('button', 'jt-ch-btn');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(kit.svg(ICONS[icon], { size: 18, pathAttrs: LINE }));
    b.append(kit.el('span', '', label));
    b.addEventListener('click', run);
    return b;
  }

  // ---- The numbers under the name ----

  /** The first value under `key`, anywhere in `node`. */
  function find(node, key) {
    if (!node || typeof node !== 'object') return undefined;
    if (key in node) return node[key];
    for (const value of Object.values(node)) {
      const found = find(value, key);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  /** YouTube's texts ("256 B abone") cut down to what is shown. */
  function numbers(data) {
    const first = (text) => (text ?? '').replace(/\s+\S+$/, ''); // Without the word at the end.
    const views = Number((data.viewCountText ?? '').replace(/\D/g, ''));
    return {
      subscribers: first(data.subscriberCountText),
      videos: first(data.videoCountText),
      views: views || null,
      viewsText: data.viewCountText ?? '',
      year: (data.joinedDateText?.content ?? '').match(/\b(?:19|20)\d\d\b/)?.[0] ?? '',
    };
  }

  async function read(path) {
    const key = `jt:about:${path}`;
    try {
      const kept = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (kept && Date.now() - kept.time < KEPT) return kept.info;
    } catch {
      /* Storage isn't available: just fetch. */
    }
    const response = await fetch(`${location.origin}${path}/about`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.text()).match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];
    const found = data && find(JSON.parse(data), 'aboutChannelViewModel');
    if (!found) throw new Error('no about data');
    const info = numbers(found);
    try {
      sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), info }));
    } catch {
      /* Full or not available. That's fine. */
    }
    return info;
  }

  function ask(path) {
    about.set(path, null);
    read(path).then(
      (info) => {
        about.set(path, info);
        schedule();
      },
      // YouTube's own lines then stay as they are.
      (err) => {
        about.set(path, false);
        console.warn('[JustTube] channel numbers not read', err);
      },
    );
  }

  function stat(value, label, className = '') {
    const item = kit.el('span', `jt-ch-stat ${className}`.trim());
    item.append(kit.el('b', '', value), kit.el('small', '', label));
    return item;
  }

  function syncStats(page) {
    const box = page.querySelector('#page-header .ytPageHeaderViewModelHeadlineInfo');
    const title = box?.querySelector(':scope > .ytPageHeaderViewModelTitle');
    if (!title) return;
    const channel = kit.pageChannel();
    let own = box.querySelector(':scope > .jt-ch-stats');
    let handle = box.querySelector(':scope > .jt-ch-handle');
    const info = channel && about.get(channel.path);
    if (channel && !about.has(channel.path)) ask(channel.path);
    if (!info || (own && own.dataset.path !== channel.path)) {
      own?.remove();
      handle?.remove();
      own = handle = null;
    }
    if (!info || own) return;
    handle = kit.el('span', 'jt-ch-handle', channel.path.startsWith('/@') ? decodeURIComponent(channel.path.slice(1)) : '');
    own = kit.el('div', 'jt-ch-stats');
    own.dataset.path = channel.path;
    if (info.subscribers) own.append(stat(info.subscribers, t('Subscribers'), 'jt-ch-subs'));
    if (info.videos) own.append(stat(info.videos, t('Videos')));
    if (info.views !== null) {
      const short = new Intl.NumberFormat(document.documentElement.lang || undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(info.views);
      const views = stat(short, t('Views'));
      views.title = info.viewsText;
      own.append(views);
    }
    if (info.year) own.append(stat(info.year, t('Year joined')));
    title.after(handle, own);
  }

  /** YouTube's own window with the description and the links ("…more" opens it). */
  function openAbout() {
    const header = browse()?.querySelector('#page-header');
    // Without a description, the "and 4 more links" line opens it.
    (header?.querySelector('yt-description-preview-view-model') ?? header?.querySelector('yt-attribution-view-model a:last-of-type'))?.click();
  }

  // ---- The name in the tab bar ----

  function syncName(page) {
    const bar = page.querySelector('ytd-tabbed-page-header #tabs-container');
    if (!bar) return;
    let own = bar.querySelector(':scope > .jt-ch-name');
    const name = page.querySelector('#page-header h1')?.textContent.trim();
    if (!own) {
      own = kit.el('button', 'jt-ch-name');
      own.type = 'button';
      own.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
      bar.prepend(own);
    }
    if (name && own.textContent !== name) own.textContent = name;
    const header = page.querySelector('#page-header-container');
    const stuck = !!header && header.getBoundingClientRect().bottom <= 60;
    kit.setFlag(own, 'data-jt-stuck', stuck);
  }

  // ---- Unwatched and Play all ----

  const listKind = () => location.pathname.match(/\/(videos|streams)\/?$/)?.[1] ?? null;

  /** The channel's uploads as a list, from the first video shown: long videos, or past streams. */
  async function playAll(kind) {
    const first = [...(browse()?.querySelectorAll('ytd-rich-item-renderer a[href^="/watch"]') ?? [])].find((a) => a.getBoundingClientRect().height);
    const id = first && kit.videoIdOf(first.getAttribute('href'));
    const channel = kit.pageChannel();
    if (!id || !channel) return;
    try {
      const answer = await globalThis.JustTubeApi.post('navigation/resolve_url', { url: location.origin + channel.path });
      const channelId = answer.endpoint?.browseEndpoint?.browseId;
      if (!channelId?.startsWith('UC')) throw new Error('no channel id');
      location.assign(`/watch?v=${id}&list=${kind === 'streams' ? 'UULV' : 'UULF'}${channelId.slice(2)}`);
    } catch (err) {
      console.warn('[JustTube] play all failed', err);
      location.assign(`/watch?v=${id}`);
    }
  }

  function syncTools(page) {
    const kind = listKind();
    const chips = kind ? page.querySelector('ytd-rich-grid-renderer chip-bar-view-model, ytd-rich-grid-renderer ytd-feed-filter-chip-bar-renderer') : null;
    let own = page.querySelector('.jt-ch-tools');
    if (own && (!chips || own.parentElement !== chips.parentElement)) {
      own.remove();
      own = null;
    }
    kit.setFlag(page, 'data-jt-unwatched', !!chips && unwatched);
    kit.setFlag(page, 'data-jt-partial-only', !!chips && partial);
    // Few videos are half watched: without a limit YouTube would load the whole channel.
    const items = partial ? page.querySelectorAll('ytd-rich-grid-renderer ytd-rich-item-renderer') : [];
    kit.setFlag(page, 'data-jt-enough', !!chips && items.length >= ENOUGH);
    if (!chips) {
      page.querySelector('.jt-ch-none')?.remove();
      return;
    }
    // The third sort chip is "Oldest".
    const sorts = chips.querySelector('.jt-sort-chips');
    const oldest = sorts ? sorts.children[2] : chips.querySelectorAll('chip-view-model')[2];
    if (oldest) kit.setFlag(oldest, 'data-jt-oldest', true);
    syncNone(page);
    if (!own) {
      own = kit.el('div', 'jt-ch-tools');
      const only = button('unwatched', t('Hide watched'), () => {
        unwatched = !unwatched;
        schedule();
      });
      only.classList.add('jt-ch-only');
      const half = button('partial', t('Half watched'), () => {
        partial = !partial;
        schedule();
      });
      half.classList.add('jt-ch-half');
      own.append(only, half);
      if (globalThis.JustTubeApi?.signedIn()) own.append(button('play', t('Play all'), () => playAll(listKind())));
      chips.parentElement.append(own);
    }
    own.querySelector('.jt-ch-only').setAttribute('aria-pressed', String(unwatched));
    own.querySelector('.jt-ch-half').setAttribute('aria-pressed', String(partial));
  }

  /** A word instead of an empty grid. */
  function syncNone(page) {
    const grid = page.querySelector('ytd-rich-grid-renderer');
    let none = page.querySelector('.jt-ch-none');
    const empty = partial && !!grid && ![...grid.querySelectorAll('ytd-rich-item-renderer')].some((item) => item.getBoundingClientRect().height);
    if (!empty) {
      none?.remove();
      return;
    }
    if (none) return;
    none = kit.el('p', 'jt-ch-none', t('No half watched videos here yet'));
    grid.before(none);
  }

  // ---- Wiring ----

  function sync() {
    queued = false;
    const page = on() ? browse() : null;
    if (!page) {
      if (!on()) {
        document.querySelectorAll('.jt-ch-stats, .jt-ch-handle, .jt-ch-name, .jt-ch-tools, .jt-ch-none').forEach((el) => el.remove());
        document.querySelectorAll('[data-jt-oldest]').forEach((el) => el.removeAttribute('data-jt-oldest'));
      }
      return;
    }
    syncStats(page);
    syncName(page);
    syncTools(page);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 200);
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    window.addEventListener('scroll', schedule, { passive: true });
    document.addEventListener('yt-navigate-start', () => (unwatched = partial = false));
    document.addEventListener('yt-navigate-finish', schedule);
  }

  globalThis.JustTubeChannel = Object.freeze({ openAbout });

  kit.onSettings((next) => {
    settings = next;
    if (on()) attach();
    if (observer) schedule();
  });
})();
