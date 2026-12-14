/*
 * A channel page's own controls (with the "Channel layout" setting, which also
 * shortens the header, styles/channel.css):
 *
 * - "Add to feed" (subscribed channels) and "Block channel" in the header.
 * - The channel's name in the tab bar once the header has scrolled away.
 * - "Unwatched" and "Play all" beside the sort chips of Videos and Live.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const BROWSE = 'ytd-browse[page-subtype="channels"]:not([hidden])';
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    feed: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M17 14v6', 'M14 17h6'],
    block: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M6 6l12 12'],
    unwatched: ['M4 4l16 16', 'M9.5 5.5A9 9 0 0 1 21 12a12 12 0 0 1-2.2 2.9', 'M6.5 7.5A12 12 0 0 0 3 12c1.8 3.7 5 6.5 9 6.5 1.3 0 2.5-.3 3.6-.8'],
    play: ['M8 5.5v13l11-6.5z'],
  };

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  let unwatched = false; // Off again on every page.
  const subscribed = new Map(); // channel path → true, false, or null while asked

  const on = () => settings.enabled && settings.channelLayout;
  const browse = () => document.querySelector(BROWSE);

  function button(icon, label, run, iconOnly = false) {
    const b = kit.el('button', 'jt-ch-btn');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(kit.svg(ICONS[icon], { size: 18, pathAttrs: LINE }));
    if (!iconOnly) b.append(kit.el('span', '', label));
    b.addEventListener('click', run);
    return b;
  }

  // ---- Header ----

  /** Asked again, the last answer stands until the new one: the button doesn't blink out. */
  function ask(path) {
    if (!subscribed.has(path)) subscribed.set(path, null);
    globalThis.JustTubeFeeds.subscribed(path).then((yes) => {
      subscribed.set(path, yes);
      schedule();
    });
  }

  function syncActions(page) {
    const row = page.querySelector('#page-header yt-flexible-actions-view-model');
    if (!row) return;
    const channel = kit.pageChannel();
    let own = row.querySelector(':scope > .jt-ch-actions');
    if (!channel || !globalThis.JustTubeBlockActions) {
      own?.remove();
      return;
    }
    const feeds = globalThis.JustTubeFeeds;
    const canFeed = !!feeds?.enabled();
    if (canFeed && !subscribed.has(channel.path)) ask(channel.path);
    const signature = `${channel.path}|${canFeed && subscribed.get(channel.path) === true}`;
    if (own?.dataset.signature === signature) return;
    own?.remove();
    own = kit.el('div', 'jt-ch-actions');
    own.dataset.signature = signature;
    if (canFeed && subscribed.get(channel.path) === true) {
      const add = button('feed', t('Add to feed'), () => feeds.openPicker(channel, add));
      own.append(add);
    }
    own.append(button('block', t('Block channel'), () => globalThis.JustTubeBlockActions.blockChannel(channel), true));
    row.append(own);
  }

  /** Subscribing or unsubscribing here changes which buttons belong. */
  function onSubscribeClick(e) {
    if (!(e.target instanceof Element) || !e.target.closest('yt-subscribe-button-view-model, ytd-subscribe-button-renderer, tp-yt-iron-dropdown')) return;
    setTimeout(() => {
      const channel = on() && globalThis.JustTubeFeeds?.enabled() && kit.pageChannel();
      if (channel) ask(channel.path);
    }, 3000);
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
    if (!chips) return;
    if (!own) {
      own = kit.el('div', 'jt-ch-tools');
      const only = button('unwatched', t('Unwatched'), () => {
        unwatched = !unwatched;
        schedule();
      });
      only.classList.add('jt-ch-only');
      own.append(only);
      if (globalThis.JustTubeApi?.signedIn()) own.append(button('play', t('Play all'), () => playAll(listKind())));
      chips.parentElement.append(own);
    }
    own.querySelector('.jt-ch-only').setAttribute('aria-pressed', String(unwatched));
  }

  // ---- Wiring ----

  function sync() {
    queued = false;
    const page = on() ? browse() : null;
    if (!page) {
      if (!on()) document.querySelectorAll('.jt-ch-actions, .jt-ch-name, .jt-ch-tools').forEach((el) => el.remove());
      return;
    }
    syncActions(page);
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
    window.addEventListener('click', onSubscribeClick, true);
    document.addEventListener('yt-navigate-start', () => (unwatched = false));
    document.addEventListener('yt-navigate-finish', schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (on()) attach();
    if (observer) schedule();
  });
})();
