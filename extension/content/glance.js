/*
 * Glance: a short video opens in a window over the page and plays at once,
 * with no page load. Click it, or (in "Key and click" mode) hold the chosen key
 * while clicking any video.
 *
 * YouTube won't play its /embed player inside youtube.com (error 152), so the
 * window holds one hidden copy of YouTube's own watch page in an iframe (same
 * origin). That page loads once, at idle, is cut down to the player with a
 * stylesheet, and is driven by glance-bridge.js, which runs in the page's world
 * (a content script can't call the player's methods). Switching video is then
 * a player call, with no page load.
 *
 * The window opens in the click itself, with the thumbnail as a poster, and a
 * ring shows until there is a picture, so it never looks stuck. If YouTube's
 * hover preview was playing, the video starts from the second it reached.
 * With "Mouse wheel changes volume" on, the wheel changes the volume over the
 * window, and Ctrl+wheel the speed, as on the video page.
 *
 * The window can move to the next or previous video card without closing (Right / N and
 * Left / B, or the buttons in the bar), shows an end card when the video ends, can be
 * pinned to a corner while you browse, and keeps the watch history (Glance's
 * page has no content script, so it reports the position itself).
 *
 * Opened from a playlist (playlists.js), the list stands beside the picture and
 * a button goes back to it. Once a video plays, its first comments are read
 * (glance-comments.js) and wait behind "Show comments" in the same place.
 *
 * A video in the bell's menu opens here whatever its length; a like or comment
 * notification opens its video with that comment shown first.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const THUMB = 'ytd-thumbnail, yt-thumbnail-view-model';
  const TITLE = '#video-title, .ytLockupMetadataViewModelTitle, .yt-lockup-metadata-view-model__title, h3';
  // The duration badge, in the old (ytd-thumbnail) and new (lockup) markup. Its
  // class names change, so match on the element and a stable part of the name.
  const BADGE = 'badge-shape, [class*="BadgeShapeText"], [class*="badge-shape__text"], ytd-thumbnail-overlay-time-status-renderer';
  const CLOCK = /^\d{1,2}(?::\d{2}){1,2}$/;
  const STUCK = 9000; // ms without a picture before the window says why.
  const MUTE_AFTER = 6000; // ms without playing before trying muted.
  const GIVE_UP = 8000; // ms of "can't play" before the video's page opens instead.
  const VOLUME_STEP = 5; // The same steps as the wheel on the video page.
  const SPEED_STEP = 0.05;
  const SIDE = 268; // The playlist beside the picture, with its gap.
  const SIDE_FROM = 900; // Narrower windows have no room for it.
  const META_ROW = '.ytContentMetadataViewModelMetadataRow, .yt-content-metadata-view-model__metadata-row, #metadata-line';

  // What the page inside the window shows: only the player, filling the frame.
  const FRAME_CSS = `
    ytd-masthead, #masthead-container, #secondary, #below, #comments, #chat,
    ytd-miniplayer, tp-yt-app-drawer, #guide, ytd-mini-guide-renderer,
    ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop, #cinematics,
    ytd-watch-flexy #related { display: none !important; }
    html, body { overflow: hidden !important; background: #000 !important; }
    ytd-app { --ytd-masthead-height: 0px !important; }
    #movie_player { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 2147483000 !important; }
    #movie_player .html5-video-container, #movie_player video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; }
  `;

  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ICONS = {
    open: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'],
    close: ['M6 6l12 12', 'M18 6 6 18'],
    back: ['M19 12H5', 'M11 6l-6 6 6 6'],
    side: ['M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M15 5v14'],
    like: ['M7 11v9H4v-9zM7 11l4-7c2 0 2.5 1.5 2 3.5L12.5 10H19a2 2 0 0 1 2 2.300L19.500 18.500a2 2 0 0 1-2 1.500H7'],
    dislike: ['M7 13V4H4v9zM7 13l4 7c2 0 2.5-1.5 2-3.500L12.500 14H19a2 2 0 0 0 2-2.300L19.500 5.500a2 2 0 0 0-2-1.500H7'],
    comments: ['M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'],
    prev: ['M15 6l-6 6 6 6'],
    next: ['M9 6l6 6-6 6'],
    later: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 7.5V12l3 2'],
    block: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M6 6l12 12'],
    pin: ['M15 4.5l-4 4-4 1.5-1.5 1.5 7 7 1.5-1.5 1.5-4 4-4', 'M9 15l-4.5 4.5', 'M14.5 4l5.5 5.5'],
    replay: ['M4 12a8 8 0 1 0 2.3-5.7L4 8.5', 'M4 4v4.5h4.5'],
  };

  let settings = { enabled: false };
  let attached = false;

  // ---- Page side: which card, which video, how long ----

  /** Seconds from a card's duration badge ("3:28", "1:02:15"), or null. */
  function durationOf(card) {
    const scope = card.querySelector(THUMB) ?? card;
    for (const node of scope.querySelectorAll(BADGE)) {
      const text = node.textContent.trim();
      if (!CLOCK.test(text)) continue;
      return text.split(':').map(Number).reduce((total, n) => total * 60 + n, 0);
    }
    return null;
  }

  /** The /watch link of a card, or null. `mixes` also takes a link into a Mix (list=RD). */
  function linkOf(card, mixes = false) {
    for (const a of card.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href?.startsWith('/watch') && (mixes || !href.includes('list=RD'))) return a;
    }
    return null;
  }

  // Lengths seen on the cards: while YouTube's hover preview plays, the card
  // has no duration badge, and a click then would not be known as a short video.
  const lengths = new Map();

  /** What the card is, or null when it isn't a plain video card. */
  function inspect(card) {
    // A playlist's card shows a video's picture but is not that video.
    if (card.matches('ytd-playlist-renderer, ytd-grid-playlist-renderer') || card.querySelector('yt-collections-stack')) return null;
    // Music videos link into their own Mix (list=RD), and so do real Mix cards.
    // Only a card with a length is a video.
    const first = linkOf(card, true);
    const firstId = first && kit.videoIdOf(first.getAttribute('href'));
    if (!firstId) return null;
    const seconds = durationOf(card) ?? lengths.get(firstId) ?? null;
    const link = linkOf(card) ?? (seconds !== null ? first : null);
    const id = link && kit.videoIdOf(link.getAttribute('href'));
    if (!id) return null;
    if (seconds !== null && lengths.get(id) !== seconds) {
      if (lengths.size > 3000) lengths.clear();
      lengths.set(id, seconds);
    }
    return { card, link, id, seconds };
  }

  function cacheLengths() {
    for (const card of document.querySelectorAll(kit.VIDEO_CARDS)) inspect(card);
  }

  const auto = () => settings.glanceMode === 'auto';
  const unplayable = new Set(); // Videos the window can't play (members only…): they open normally.

  /** Is a plain click on this video a Glance? */
  function shortEnough(info) {
    return auto() && info.seconds !== null && info.seconds < settings.glanceMinutes * 60 && !unplayable.has(info.id);
  }

  // The key only counts in "Key and click" mode.
  const modifierOf = (e) => settings.glanceMode === 'modifier' && ({ alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey })[settings.glanceKey];
  const anyModifier = (e) => e.altKey || e.ctrlKey || e.shiftKey || e.metaKey;

  let hoverCard = null;

  /**
   * The card of a video link. YouTube's hover preview floats over the card, not
   * inside it, so a link in the preview leads back to the card by its video.
   */
  function cardOf(link) {
    const own = link.closest(kit.VIDEO_CARDS);
    if (own || !link.closest('ytd-video-preview')) return own;
    const id = kit.videoIdOf(link.getAttribute('href'));
    if (!id) return null;
    if (hoverCard?.isConnected && inspect(hoverCard)?.id === id) return hoverCard;
    for (const card of document.querySelectorAll(kit.VIDEO_CARDS)) {
      if (card.getBoundingClientRect().height && inspect(card)?.id === id) return card;
    }
    return null;
  }

  /** Where YouTube's own hover preview is, in seconds (0 when none plays). */
  function previewTime() {
    const video = document.querySelector('ytd-video-preview video');
    return video && video.isConnected && !video.paused && video.currentTime > 1 ? video.currentTime : 0;
  }

  // ---- The window ----

  let ui = null;
  let state = 'idle'; // 'idle' | 'open' | 'pinned' (a small window in the corner)
  let current = null; // The card shown in the window.
  let source = null; // Another list of videos to step through (the playlist window), or null for the page's cards.
  let sourceName = '';
  let sourceBack = null; // Shows the list again, at the video.
  let sideHidden = false; // Closed by hand, until the page reloads.
  let commentsOpen = false; // Hidden each time the window opens.
  let comments = { id: null, state: 'waiting', list: [], params: null }; // 'waiting' | 'ready' | 'failed'
  let want = null; // { id, at, sent } while the window is open.
  let player = { ready: 0 }; // What glance-bridge.js reports.
  let pausedPage = [];
  let lastFocus = null;
  let stuckTimer = 0;

  /** Calls a method of the player (through glance-bridge.js). */
  function send(fn, ...args) {
    window.postMessage({ jtg: 'cmd', fn, args }, location.origin);
  }

  const setLoading = (on) => {
    if (ui) ui.stage.dataset.loading = on ? 'true' : 'false';
  };

  const icon = (name, size) => kit.svg(ICONS[name], { size, pathAttrs: LINE });

  /** Sizes the stage from the window size. */
  function layout() {
    if (!ui) return;
    const roomy = state === 'open' && innerWidth >= SIDE_FROM;
    const side = roomy && (commentsOpen || (!!source && !sideHidden));
    const room = side ? innerWidth * 0.94 - 16 - SIDE : innerWidth * 0.8 - 16;
    const w = state === 'pinned' ? 344 : Math.max(280, Math.round(Math.min(room, (innerHeight - 100) * (16 / 9))));
    ui.root.style.setProperty('--jt-glance-w', `${w + 16 + (side ? SIDE : 0)}px`);
    ui.side.hidden = !side;
    ui.back.hidden = !source;
    ui.sideButton.hidden = !source || !roomy;
    ui.sideButton.setAttribute('aria-pressed', String(side));
    // With the list there, the "Comments" tab opens them; the button is for single videos.
    const readable = !!(globalThis.JustTubeGlanceComments && globalThis.JustTubeApi?.signedIn());
    ui.commentsButton.hidden = !!source || !roomy || !readable;
    ui.commentsTab.hidden = !readable;
    ui.sideName.hidden = !!source;
    ui.tabs.hidden = !source;
    ui.listTab.setAttribute('aria-selected', String(!commentsOpen));
    ui.commentsTab.setAttribute('aria-selected', String(commentsOpen));
    ui.sideList.hidden = commentsOpen;
    ui.commentList.hidden = !commentsOpen;
    ui.compose.hidden = !commentsOpen || !comments.params;
    ui.sideName.textContent = t('Comments');
    ui.stage.style.height = `${Math.round((w * 9) / 16)}px`;
  }

  /** Shows a word for a moment over the picture (the volume, the speed). */
  function flash(text) {
    ui.osd.textContent = text;
    ui.osd.dataset.on = 'true';
    clearTimeout(ui.osdTimer);
    ui.osdTimer = setTimeout(() => {
      if (ui) ui.osd.dataset.on = 'false';
    }, 900);
  }

  /** Jumps in the open video. An ad is left to play. */
  function seekBy(seconds) {
    if (!player.ready || player.ad || player.id !== want?.id) return;
    // Kept here too, so quick presses add up before the player reports back.
    player.time = Math.max(0, Math.min((player.time ?? 0) + seconds, player.dur || Infinity));
    send('seekTo', player.time, true);
    showEnd(false);
    flash(`${seconds > 0 ? '+' : '−'}${Math.abs(seconds)} s`);
  }

  /**
   * The wheel, as on the video page: volume, or with Ctrl the speed. With the
   * setting off it does nothing, but the page behind still doesn't scroll.
   */
  function onWheel(e) {
    e.preventDefault();
    if (state === 'idle' || !settings.wheelControl || !e.deltaY || !player.ready) return;
    const direction = e.deltaY < 0 ? 1 : -1;
    if (e.ctrlKey) {
      const rate = Math.round(Math.min(16, Math.max(0.25, (player.rate ?? 1) + direction * SPEED_STEP)) * 100) / 100;
      send('setRate', rate);
      flash(`${rate}×`);
      return;
    }
    const volume = Math.min(100, Math.max(0, (player.muted ? 0 : (player.vol ?? 100)) + direction * VOLUME_STEP));
    if (volume > 0 && player.muted) send('unMute');
    send('setVolume', volume);
    flash(t('Volume $1%', volume));
  }

  // ---- The player ----

  /** "Watched" in the bar: by the history, or by the mark on its card. */
  function showSeen() {
    if (!current) return;
    const entry = globalThis.JustTubeHistory?.get(current.id);
    ui.seen.hidden = !isSeen(current);
    const row = source && ui.sideList.querySelector('[aria-current="true"]');
    if (row && !ui.seen.hidden && !row.querySelector('.jt-glance-rowseen')) row.firstChild.append(kit.el('span', 'jt-glance-rowseen', t('Watched')));
  }

  function isSeen(info) {
    const entry = globalThis.JustTubeHistory?.get(info.id);
    return entry?.watched === 1 || (entry?.watched !== -1 && !!info.card.querySelector('.jt-mark-watched'));
  }

  /** The playlist beside the picture: every video, the playing one marked. */
  function drawSide(list) {
    ui.listTab.title = sourceName;
    const rows = list.map((info) => {
      const row = kit.el('button', 'jt-glance-row');
      row.type = 'button';
      row.setAttribute('aria-current', String(info.id === current.id));
      const thumb = kit.el('span', 'jt-glance-rowthumb');
      const img = kit.el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = `https://i.ytimg.com/vi/${info.id}/mqdefault.jpg`;
      thumb.append(img);
      if (isSeen(info)) thumb.append(kit.el('span', 'jt-glance-rowseen', t('Watched')));
      if (info.length) thumb.append(kit.el('span', 'jt-glance-rowlength', info.length));
      const text = kit.el('span', 'jt-glance-rowtext');
      text.append(kit.el('span', '', info.title), kit.el('small', '', info.channel));
      row.append(thumb, text);
      row.addEventListener('click', () => info.id !== current.id && show(info));
      return row;
    });
    ui.sideList.replaceChildren(...rows);
  }

  /** The button's word, and the comments themselves. */
  function drawComments() {
    const ready = comments.state === 'ready' && (comments.list.length > 0 || !!comments.params);
    ui.compose.hidden = !commentsOpen || !comments.params;
    let label = t('Loading comments…');
    if (comments.state === 'failed') label = t('Comments unavailable');
    else if (comments.state === 'ready') label = !ready ? t('No comments') : commentsOpen ? t('Hide comments') : t('Show comments');
    ui.commentsButton.lastChild.textContent = label;
    ui.commentsButton.disabled = !ready && !commentsOpen;
    ui.commentsButton.setAttribute('aria-pressed', String(commentsOpen));
    if (!ready) {
      ui.commentList.replaceChildren(kit.el('p', 'jt-glance-note2', label));
      return;
    }
    const rows = comments.list.map((c) => {
      const row = kit.el('div', 'jt-glance-comment');
      if (c.linked) row.classList.add('jt-glance-linked');
      if (c.reply) row.classList.add('jt-glance-reply');
      const avatar = kit.el('img');
      avatar.alt = '';
      avatar.loading = 'lazy';
      if (c.avatar) avatar.src = c.avatar;
      const body = kit.el('div');
      body.append(kit.el('small', '', [c.author, c.time].filter(Boolean).join(' · ')), kit.el('p', '', c.text));
      body.append(votes(c));
      row.append(avatar, body);
      return row;
    });
    const all = kit.el('button', 'jt-glance-allcomments', t('See all comments on the page'));
    all.type = 'button';
    all.addEventListener('click', openPage);
    ui.commentList.replaceChildren(...rows, all);
    ui.commentList.scrollTop = 0;
  }

  /** Like and dislike under a comment. Off for one YouTube gave no buttons for. */
  function votes(c) {
    const row = kit.el('div', 'jt-glance-votes');
    const buttons = ['like', 'dislike'].map((kind) => {
      const b = kit.el('button', 'jt-glance-vote');
      b.type = 'button';
      b.setAttribute('aria-label', kind === 'like' ? t('Like') : t('Dislike'));
      b.disabled = !c.actions?.[kind];
      b.append(icon(kind, 15), kit.el('span'));
      row.append(b);
      return [kind, b];
    });
    const show = () => {
      for (const [kind, b] of buttons) b.setAttribute('aria-pressed', String(c.vote === kind));
      buttons[0][1].lastChild.textContent = (c.vote === 'like' ? c.likesLiked : c.likes) ?? '';
    };
    for (const [kind, b] of buttons) {
      b.addEventListener('click', async () => {
        if (row.dataset.busy) return;
        row.dataset.busy = 'true';
        try {
          await globalThis.JustTubeGlanceComments.vote(c, kind);
          show();
        } catch (err) {
          console.warn('[JustTube] comment not voted', err);
          flash(t("Couldn't vote on the comment"));
        }
        delete row.dataset.busy;
      });
    }
    show();
    return row;
  }

  /** Read once the video plays, so opening stays quick. */
  async function loadComments(id) {
    const reader = globalThis.JustTubeGlanceComments;
    if (!reader || !globalThis.JustTubeApi?.signedIn() || comments.id === id) return;
    const linked = current?.comment;
    comments = { id, linked, state: 'waiting', list: [], params: null };
    const mine = comments;
    try {
      const { list, params, me } = await reader.get(id, linked);
      mine.me = me;
      mine.list = [...list];
      mine.params = params;
      mine.state = 'ready';
    } catch (err) {
      console.warn('[JustTube] comments not read', err);
      mine.state = 'failed';
    }
    if (comments === mine && state !== 'idle') drawComments();
  }

  /** The box under the comments: tall while written in. */
  function sizeCompose(active) {
    const box = ui.input;
    box.style.height = '';
    if (active) box.style.height = `${Math.min(120, Math.max(72, box.scrollHeight + 2))}px`;
    ui.composeRow.hidden = !active;
    ui.send.disabled = !box.value.trim() || box.readOnly;
  }

  function resetCompose() {
    ui.input.value = '';
    ui.input.readOnly = false;
    ui.input.blur();
    sizeCompose(false);
  }

  async function sendComment() {
    const text = ui.input.value.trim();
    const mine = comments;
    if (!text || !mine.params || ui.input.readOnly) return;
    ui.input.readOnly = true;
    ui.send.disabled = true;
    ui.send.textContent = t('Sending…');
    let sent = false;
    try {
      await globalThis.JustTubeGlanceComments.add(mine.id, text);
      sent = true;
    } catch (err) {
      console.warn('[JustTube] comment not posted', err);
    }
    ui.send.textContent = t('Send');
    if (sent) mine.list.unshift({ author: t('You'), avatar: mine.me ?? '', time: t('just now'), text, likes: '' });
    if (state === 'idle' || comments !== mine) return;
    ui.input.readOnly = false;
    if (sent) {
      resetCompose();
      drawComments();
      flash(t('Comment posted'));
    } else {
      sizeCompose(true); // The text stays, to try again.
      flash(t("Couldn't post the comment"));
    }
  }

  function showComments(on) {
    commentsOpen = on;
    layout();
    drawComments();
  }

  /** The playing video's row is kept in view, without moving the page. */
  function revealRow() {
    const row = ui.sideList.querySelector('[aria-current="true"]');
    if (!row || ui.side.hidden) return;
    const box = ui.sideList.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < box.top || r.bottom > box.bottom) ui.sideList.scrollTop += r.top - box.top - (box.height - r.height) / 2;
  }

  /** Closes the window and shows the video in the list, opening it again if need be. */
  function backToList() {
    const id = current?.id;
    const back = sourceBack;
    closeGlance();
    back?.(id);
  }

  function onPlayerState() {
    try {
      player = JSON.parse(ui.frame.dataset.p);
    } catch {
      player = { ready: 0 };
    }
    if (state === 'idle') {
      // Nobody is watching: the page's own autoplay must not keep going.
      if (player.ready && player.state === 1 && !pip()) send('pauseVideo');
      return;
    }
    ui.ad.hidden = !(player.ad && player.id === want?.id);
    // Glance's page has no content script, so the history is kept from here.
    if (want && player.ready && player.id === want.id && !player.ad) globalThis.JustTubeHistory?.record(player.id, player.time, player.dur);
    showSeen();
    showName();
    drive();
  }

  /** A notification says little about its video: the title and channel come from the player. */
  function showName() {
    if (!current?.notice || player.rid !== current.id || !player.title || ui.title.textContent === player.title) return;
    ui.title.textContent = player.title;
    ui.sub.textContent = player.author;
    ui.panel.setAttribute('aria-label', player.title);
  }

  /** The video of Glance's page is in picture-in-picture (from its own player button). */
  function pip() {
    try {
      return !!ui.frame.contentDocument?.pictureInPictureElement;
    } catch {
      return false;
    }
  }

  /** Moves the open window toward "the wanted video is playing". */
  function drive() {
    if (!want || !player.ready) return;
    if (player.bad && (player.rid || player.id) === want.id) {
      // YouTube can say "not available" for a few seconds and then play: the ad
      // blocker reloads the player. Only if it stays (members only, age
      // check…) does the video's page open instead.
      if (want.badSince === undefined) {
        want.badSince = performance.now();
        const mine = want;
        setTimeout(() => want === mine && drive(), GIVE_UP + 100);
      } else if (performance.now() - want.badSince >= GIVE_UP) {
        unplayable.add(want.id);
        goToPage(current, 0);
        return;
      }
    } else if (player.rid === want.id) {
      want.badSince = undefined;
    }
    if (!want.sent) {
      want.sent = true;
      if (player.id === want.id) {
        if (want.at > 1) send('seekTo', want.at, true);
      } else {
        send('loadVideoById', want.at > 1 ? { videoId: want.id, startSeconds: want.at } : want.id);
      }
      send('setVolume', volume());
      send('unMute');
      send('playVideo');
      const mine = want;
      // Still nothing: say it again (a call can be lost while the player starts).
      setTimeout(() => {
        if (state === 'idle' || want !== mine || player.state === 1 || player.bad) return;
        if (player.id !== mine.id) send('loadVideoById', mine.id);
        send('playVideo');
      }, 3500);
      // Loading can be slow; only one that stays still this long is the browser
      // refusing sound before the page has had a click: play on, muted.
      setTimeout(() => {
        if (state === 'idle' || want !== mine || mine.played || player.bad) return;
        mine.muted = true;
        send('mute');
        send('playVideo');
      }, MUTE_AFTER);
      return;
    }
    if (player.id !== want.id) return;
    if (player.state === 0) {
      // Just after Replay the player may still say "ended" for a moment.
      if (performance.now() > (want.ignoreEnd ?? 0)) showEnd(true);
      return;
    }
    if (player.state === 1) {
      showEnd(false);
      clearTimeout(stuckTimer);
      ui.poster.dataset.hidden = 'true';
      ui.frame.dataset.shown = 'true';
      ui.note.hidden = true;
      setLoading(false);
      want.played = true;
      loadComments(want.id);
      if (!want.volumeSet && !want.muted) {
        // Said once more now that the player runs: the first call can be lost,
        // and a reloaded player starts muted.
        want.volumeSet = true;
        send('setVolume', volume());
        send('unMute');
      } else if (want.muted && !want.told) {
        want.told = true;
        flash(t('Muted: your browser blocks sound until you click'));
      }
    }
  }

  const volume = () => Math.min(100, Math.max(0, Math.round(settings.glanceVolume ?? 50)));

  function injectFrame() {
    let tries = 0;
    const timer = setInterval(() => {
      let doc = null;
      try {
        doc = ui.frame.contentDocument;
      } catch {}
      if (doc?.head && doc.location.pathname === '/watch') {
        clearInterval(timer);
        if (!doc.getElementById('jt-glance-css')) {
          const style = doc.createElement('style');
          style.id = 'jt-glance-css';
          style.textContent = FRAME_CSS;
          doc.head.append(style);
        }
        // The wheel works over the player too.
        doc.addEventListener('wheel', onWheel, { capture: true, passive: false });
        // The window's keys work while the player has the focus too.
        // On the window, so it comes before the player's own key handling.
        doc.defaultView.addEventListener('keydown', (e) => handleKey(e) && e.stopImmediatePropagation(), true);
        send('mute');
      } else if (++tries > 400) {
        clearInterval(timer);
      }
    }, 25);
  }

  /** Loads the watch page into the frame, once. True when it just did. */
  function ensureFrame(id) {
    build();
    if (ui.frame.getAttribute('src')) return false;
    ui.frame.src = `/watch?v=${id}`;
    return true;
  }

  // ---- Building the window ----

  function build() {
    if (ui) return ui;
    const root = kit.el('div', 'jt-glance');
    root.dataset.state = 'idle';
    const scrim = kit.el('div', 'jt-glance-scrim');
    const panel = kit.el('div', 'jt-glance-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;
    const bar = kit.el('div', 'jt-glance-bar');
    const iconButton = (name, label, extra = '') => {
      const b = kit.el('button', `jt-glance-btn jt-glance-x ${extra}`.trim());
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.append(icon(name, 16));
      return b;
    };
    const back = kit.el('button', 'jt-glance-btn');
    back.type = 'button';
    back.append(icon('back', 16), kit.el('span', '', t('Back to list')));
    back.hidden = true;
    const sideButton = iconButton('side', t('Show or hide the list'));
    sideButton.hidden = true;
    const commentsButton = kit.el('button', 'jt-glance-btn');
    commentsButton.type = 'button';
    commentsButton.append(icon('comments', 16), kit.el('span'));
    commentsButton.hidden = true;
    const prev = iconButton('prev', t('Previous video'));
    const next = iconButton('next', t('Next video'));
    const head = kit.el('div', 'jt-glance-head');
    const title = kit.el('span', 'jt-glance-title');
    const sub = kit.el('span', 'jt-glance-sub');
    // Over an arrow, the video it leads to shows here, in the title's place.
    const peek = kit.el('div', 'jt-glance-peek');
    peek.setAttribute('aria-hidden', 'true');
    const peekThumb = kit.el('span', 'jt-glance-peekthumb');
    const peekImage = kit.el('img');
    peekImage.alt = '';
    const peekLength = kit.el('span', 'jt-glance-peeklength');
    peekThumb.append(peekImage, peekLength);
    const peekText = kit.el('span', 'jt-glance-peektext');
    const peekTitle = kit.el('span', 'jt-glance-title');
    const peekSub = kit.el('span', 'jt-glance-sub');
    peekText.append(peekTitle, peekSub);
    peek.append(peekThumb, peekText);
    head.append(title, sub, peek);
    const seen = kit.el('span', 'jt-glance-seen', t('Watched'));
    seen.hidden = true;
    const later = iconButton('later', t('Watch later'), 'jt-glance-more');
    const block = iconButton('block', t('Block channel'), 'jt-glance-more');
    const pin = iconButton('pin', t('Pin to corner'));
    pin.setAttribute('aria-pressed', 'false');
    const open = kit.el('button', 'jt-glance-btn jt-glance-more');
    open.type = 'button';
    open.append(icon('open', 16), kit.el('span', '', t('Open page')));
    const close = iconButton('close', t('Close'));
    bar.append(back, prev, next, head, seen, commentsButton, sideButton, later, block, pin, open, close);

    const stage = kit.el('div', 'jt-glance-stage');
    stage.dataset.loading = 'false';
    const poster = kit.el('img', 'jt-glance-poster');
    poster.alt = '';
    poster.decoding = 'async';
    const frame = document.createElement('iframe');
    frame.className = 'jt-glance-frame';
    frame.dataset.shown = 'false';
    frame.title = 'JustTubePlus Glance';
    frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
    frame.setAttribute('allowfullscreen', '');
    // From the click until the first picture: a ring and a word, so it never looks stuck.
    const spin = kit.el('div', 'jt-glance-spin');
    spin.setAttribute('role', 'status');
    spin.setAttribute('aria-label', t('Loading'));
    spin.append(kit.el('i'), kit.el('span', '', t('Loading…')));
    const osd = kit.el('div', 'jt-glance-osd');
    osd.setAttribute('role', 'status');
    osd.dataset.on = 'false';
    const note = kit.el('div', 'jt-glance-note', t('This video can’t play in a preview.'));
    note.hidden = true;
    const ad = kit.el('div', 'jt-glance-ad', t('Ad'));
    ad.hidden = true;
    const end = kit.el('div', 'jt-glance-end');
    end.hidden = true;
    const replay = kit.el('button', 'jt-glance-pill');
    replay.type = 'button';
    replay.append(icon('replay', 16), kit.el('span', '', t('Replay')));
    const nextUp = kit.el('button', 'jt-glance-pill jt-glance-main');
    nextUp.type = 'button';
    end.append(kit.el('span', '', t('Video ended')), kit.el('div', 'jt-glance-pills'));
    end.lastChild.append(replay, nextUp);
    stage.append(poster, frame, spin, osd, note, ad, end);
    const body = kit.el('div', 'jt-glance-body');
    const side = kit.el('div', 'jt-glance-side');
    side.hidden = true;
    const sideInner = kit.el('div', 'jt-glance-sidein');
    const sideName = kit.el('strong');
    const sideList = kit.el('div', 'jt-glance-list');
    const tabs = kit.el('div', 'jt-glance-tabs');
    tabs.setAttribute('role', 'tablist');
    const tab = (label) => {
      const b = kit.el('button', 'jt-glance-tab', label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      tabs.append(b);
      return b;
    };
    const listTab = tab(t('List'));
    const commentsTab = tab(t('Comments'));
    const commentList = kit.el('div', 'jt-glance-list');
    commentList.hidden = true;
    const compose = kit.el('div', 'jt-glance-compose');
    compose.hidden = true;
    const input = kit.el('textarea');
    input.placeholder = t('Write a comment…');
    input.setAttribute('aria-label', t('Write a comment…'));
    input.maxLength = 10000;
    const composeRow = kit.el('div', 'jt-glance-composerow');
    composeRow.hidden = true;
    const cancel = kit.el('button', 'jt-glance-btn', t('Cancel'));
    cancel.type = 'button';
    const sendButton = kit.el('button', 'jt-glance-btn jt-glance-send', t('Send'));
    sendButton.type = 'button';
    composeRow.append(cancel, sendButton);
    compose.append(input, composeRow);
    sideInner.append(sideName, tabs, sideList, commentList, compose);
    input.addEventListener('focus', () => sizeCompose(true));
    input.addEventListener('input', () => sizeCompose(true));
    cancel.addEventListener('click', resetCompose);
    sendButton.addEventListener('click', sendComment);
    // What is typed here is text, not a shortcut.
    for (const type of ['keydown', 'keyup', 'keypress']) {
      input.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type !== 'keydown') return;
        if (e.key === 'Escape') resetCompose();
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendComment();
      });
    }
    side.append(sideInner);
    // The wheel scrolls the list here; it is not the volume.
    side.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    body.append(stage, side);
    panel.append(bar, body);
    root.append(scrim, panel);
    document.body.append(root);
    ui = { root, scrim, panel, bar, stage, poster, frame, spin, osd, note, ad, end, replay, nextUp, title, sub, seen, back, sideButton, head, peekImage, peekLength, peekTitle, peekSub, peekDir: 0, side, sideName, sideList, commentsButton, tabs, listTab, commentsTab, commentList, compose, input, composeRow, send: sendButton, prev, next, later, block, pin, open, close, osdTimer: 0 };

    scrim.addEventListener('click', closeGlance);
    close.addEventListener('click', closeGlance);
    open.addEventListener('click', openPage);
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    nextUp.addEventListener('click', () => step(1));
    for (const [button, dir] of [[prev, -1], [next, 1]]) {
      button.removeAttribute('title'); // The browser's own tooltip would cover the preview.
      for (const type of ['pointerenter', 'focus']) button.addEventListener(type, () => showPeek(dir));
      button.addEventListener('pointerleave', () => showPeek(0));
      // The new video's player takes the focus while the pointer stays on the arrow.
      button.addEventListener('blur', () => button.matches(':hover') || showPeek(0));
    }
    back.addEventListener('click', backToList);
    sideButton.addEventListener('click', () => {
      // Hides the panel, or brings it back with the list.
      sideHidden = !ui.side.hidden;
      showComments(false);
      revealRow();
    });
    commentsButton.addEventListener('click', () => showComments(!commentsOpen));
    listTab.addEventListener('click', () => {
      sideHidden = false;
      showComments(false);
      revealRow();
    });
    commentsTab.addEventListener('click', () => showComments(true));
    replay.addEventListener('click', () => {
      if (want) want.ignoreEnd = performance.now() + 1500;
      showEnd(false);
      send('seekTo', 0, true);
      send('playVideo');
    });
    pin.addEventListener('click', () => setPinned(state !== 'pinned'));
    later.addEventListener('click', toggleLater);
    block.addEventListener('click', blockCurrent);
    bar.addEventListener('pointerdown', dragStart);
    root.addEventListener('wheel', onWheel, { passive: false });
    frame.addEventListener('jt-glance-state', onPlayerState);
    frame.addEventListener('load', injectFrame);
    layout();
    return ui;
  }

  // ---- Pointing at a video ----

  // The preview floats over the card, so pointing at it still means the same card.
  function onPointerOver(e) {
    if (!settings.enabled || settings.glanceMode === 'off' || state === 'open') return;
    if (e.target instanceof Element && e.target.closest('ytd-video-preview')) return;
    hoverCard = e.target instanceof Element ? e.target.closest(kit.VIDEO_CARDS) : null;
    if (hoverCard) inspect(hoverCard); // Its length is noted before the preview hides the badge.
  }

  // ---- Opening and closing ----

  function posterUrl(info) {
    const img = info.notice ? null : info.card.querySelector('img');
    return img?.complete && img.naturalWidth && img.currentSrc ? img.currentSrc : `https://i.ytimg.com/vi/${info.id}/hqdefault.jpg`;
  }

  const channelOf = kit.channelOf;

  /** "Channel · 1.2M views · 3 days ago", as far as the card shows it. */
  function subtitleOf(info) {
    const channel = channelOf(info.card)?.name;
    const clean = (node) => node?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    // A row holding only a separator says nothing.
    const rows = [...info.card.querySelectorAll(META_ROW)].map(clean).filter((r) => r && !/^[•·\s]+$/.test(r));
    // Watch later's older list keeps views and date in #video-info.
    const meta = clean(info.card.querySelector('#video-info')) || rows.filter((r) => r !== channel).pop();
    return [channel, meta].filter(Boolean).join(' · ');
  }

  /** The cards a step can go to: the ones on the page that Glance would open. */
  function cards() {
    if (current?.notice) return [current]; // From the bell: nothing to step through.
    if (source) return source().filter((info) => !unplayable.has(info.id));
    const list = [];
    const ids = new Set();
    for (const card of document.querySelectorAll(kit.VIDEO_CARDS)) {
      if (!card.getBoundingClientRect().height) continue;
      const info = inspect(card);
      // A card can sit inside another one (a lockup in a rich item): one entry per video.
      if (info && !ids.has(info.id) && !unplayable.has(info.id) && (!auto() || shortEnough(info))) {
        ids.add(info.id);
        list.push(info);
      }
    }
    return list;
  }

  /** The card `dir` steps from the current one (wrapping), or null. */
  function neighbour(dir) {
    const list = cards();
    if (list.length < 2 || !current) return null;
    const at = list.findIndex((x) => x.id === current.id);
    if (at < 0) return list[dir > 0 ? 0 : list.length - 1];
    return list[(at + dir + list.length) % list.length];
  }

  /** Where to start: the second YouTube's hover preview reached, else where you left it. */
  function startAt(id) {
    const live = previewTime();
    if (live) return live;
    const saved = settings.resumeVideos ? globalThis.JustTubeHistory?.get(id) : null;
    return saved && saved.position >= 10 && saved.position < saved.duration * 0.95 ? saved.position : 0;
  }

  /** Shows `info` in the window (open or pinned), and asks the player for it. */
  function show(info) {
    current = info;
    ui.title.textContent = info.title ?? info.card.querySelector(TITLE)?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    const list = source ? cards() : null;
    ui.sub.textContent = list ? [info.channel, `${list.findIndex((x) => x.id === info.id) + 1} / ${list.length}`].filter(Boolean).join(' · ') : subtitleOf(info);
    if (list) drawSide(list);
    else ui.sideList.replaceChildren();
    if (comments.id !== info.id || comments.linked !== info.comment) {
      comments = { id: null, state: 'waiting', list: [], params: null };
      resetCompose();
    }
    layout();
    drawComments();
    revealRow();
    showSeen();
    ui.panel.setAttribute('aria-label', ui.title.textContent);
    ui.poster.src = posterUrl(info);
    ui.poster.dataset.hidden = 'false';
    ui.frame.dataset.shown = 'false';
    ui.note.hidden = true;
    ui.ad.hidden = true;
    ui.spin.hidden = false;
    showEnd(false);
    setLoading(true);
    const marks = globalThis.JustTubeMarks;
    ui.later.hidden = !(marks && globalThis.JustTubeApi?.signedIn());
    ui.later.setAttribute('aria-pressed', String(!!marks?.isLater(info.id)));
    ui.block.hidden = !!source || !(globalThis.JustTubeBlockActions && channelOf(info.card));
    const others = cards().length > 1;
    ui.prev.hidden = ui.next.hidden = !others;
    showPeek(others ? ui.peekDir : 0); // The pointer may still be on the arrow.
    want = { id: info.id, at: startAt(info.id), sent: false };
    ensureFrame(info.id);
    drive();
    clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => {
      if (state !== 'idle' && player.state !== 1) {
        ui.spin.hidden = true;
        ui.note.hidden = false;
      }
    }, STUCK);
  }

  /** Goes to the next or previous card without closing the window. */
  function step(dir) {
    const next = state !== 'idle' && neighbour(dir);
    if (!next) return;
    show(next);
    next.card.scrollIntoView({ block: source ? 'nearest' : 'center', behavior: 'smooth' });
  }

  /** The previous (-1) or next (1) video in the title's place; 0 puts the title back. */
  function showPeek(dir) {
    ui.peekDir = dir;
    const other = dir ? neighbour(dir) : null;
    ui.head.dataset.peek = other ? 'true' : 'false';
    if (!other) return;
    const s = other.seconds ?? lengths.get(other.id);
    const two = (n) => String(n).padStart(2, '0');
    ui.peekImage.src = `https://i.ytimg.com/vi/${other.id}/mqdefault.jpg`;
    ui.peekLength.textContent = s == null ? '' : s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
    ui.peekLength.hidden = s == null;
    ui.peekTitle.textContent = other.card.querySelector(TITLE)?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    ui.peekSub.textContent = `${dir < 0 ? t('Previous video') : t('Next video')} · ${dir < 0 ? 'B' : 'N'}`;
  }

  /** The end card: Replay, and the next video. */
  function showEnd(on) {
    if (!ui || ui.end.hidden === !on) return;
    ui.end.hidden = !on;
    if (!on) return;
    const next = neighbour(1);
    ui.nextUp.hidden = !next;
    if (next) ui.nextUp.replaceChildren(icon('next', 16), kit.el('span', '', t('Next: $1', next.card.querySelector(TITLE)?.textContent.replace(/\s+/g, ' ').trim() ?? '')));
  }

  function pausePage() {
    // Other videos on the page stop while the window is open (not YouTube's hover preview).
    pausedPage = [...document.querySelectorAll('video')].filter((v) => !v.paused && !v.closest('ytd-video-preview'));
    for (const v of pausedPage) v.pause();
  }

  function resumePage() {
    for (const v of pausedPage) v.play?.().catch(() => {});
    pausedPage = [];
  }

  function openGlance(info) {
    build();
    state = 'open';
    lastFocus = document.activeElement;
    ui.root.dataset.state = 'open';
    ui.pin.setAttribute('aria-pressed', 'false');
    layout();
    document.documentElement.setAttribute('data-jt-glance-open', '');
    pausePage();
    show(info);
    ui.frame.contentWindow?.focus();
  }

  /** Pinned: a small window in the corner that stays while you browse. */
  function setPinned(on) {
    if (state === 'idle' || on === (state === 'pinned')) return;
    state = on ? 'pinned' : 'open';
    ui.root.dataset.state = state;
    ui.pin.setAttribute('aria-pressed', String(on));
    const label = on ? t('Unpin') : t('Pin to corner');
    ui.pin.title = label;
    ui.pin.setAttribute('aria-label', label);
    ui.panel.setAttribute('aria-modal', String(!on));
    resetPlace();
    if (on) {
      document.documentElement.removeAttribute('data-jt-glance-open');
      resumePage();
    } else {
      document.documentElement.setAttribute('data-jt-glance-open', '');
      pausePage();
    }
    layout();
  }

  // The pinned window moves by its top bar.
  let drag = null;

  const resetPlace = () => Object.assign(ui.panel.style, { left: '', top: '', right: '', bottom: '' });

  function dragStart(e) {
    if (state !== 'pinned' || e.button !== 0 || e.target.closest('button')) return;
    const r = ui.panel.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    ui.bar.setPointerCapture(e.pointerId);
    ui.bar.addEventListener('pointermove', dragMove);
    ui.bar.addEventListener('pointerup', dragEnd, { once: true });
  }

  function dragMove(e) {
    if (!drag) return;
    const r = ui.panel.getBoundingClientRect();
    const x = Math.min(innerWidth - r.width, Math.max(0, e.clientX - drag.dx));
    const y = Math.min(innerHeight - r.height, Math.max(0, e.clientY - drag.dy));
    // Left and top only: the CSS corner (right, bottom) would stretch it.
    Object.assign(ui.panel.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' });
  }

  function dragEnd() {
    drag = null;
    ui.bar.removeEventListener('pointermove', dragMove);
  }

  async function toggleLater() {
    if (!current) return;
    const marks = globalThis.JustTubeMarks;
    const id = current.id;
    if (!(await marks.toggleLater(id))) {
      flash(t("Couldn't change Watch later"));
      return;
    }
    if (current?.id !== id) return;
    const on = marks.isLater(id);
    ui.later.setAttribute('aria-pressed', String(on));
    flash(on ? t('Added to Watch later') : t('Removed from Watch later'));
  }

  async function blockCurrent() {
    if (!current) return;
    const list = cards();
    const at = Math.max(0, list.findIndex((x) => x.id === current.id));
    const channel = channelOf(current.card);
    if (!channel || !(await globalThis.JustTubeBlockActions.blockChannel(channel))) return;
    // Its cards are hidden now: go on to the one that took its place.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const rest = cards().filter((x) => channelOf(x.card)?.path !== channel.path);
    if (state === 'idle') return;
    if (!rest.length) closeGlance();
    else {
      show(rest[Math.min(at, rest.length - 1)]);
      current.card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function closeGlance() {
    if (state === 'idle') return;
    state = 'idle';
    current = null;
    source = null;
    commentsOpen = false;
    want = null;
    hoverCard = null;
    drag = null;
    clearTimeout(stuckTimer);
    clearTimeout(ui.osdTimer);
    ui.osd.dataset.on = 'false';
    ui.root.dataset.state = 'idle';
    resetPlace();
    ui.panel.setAttribute('aria-modal', 'true');
    setLoading(false);
    showEnd(false);
    document.documentElement.removeAttribute('data-jt-glance-open');
    ui.frame.dataset.shown = 'false';
    ui.note.hidden = true;
    if (ui.frame.getAttribute('src') && !pip()) send('pauseVideo');
    resumePage();
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }

  /** Opens the video's own page (the link the card has), from the same second. */
  function openPage() {
    goToPage(current, Math.floor(player.time ?? 0));
  }

  /** Closes the window and opens `info`'s own page, from `at` seconds. */
  function goToPage(info, at) {
    if (!info) return;
    const { link, id, url } = info;
    closeGlance();
    bypass = true;
    try {
      if (url) location.assign(url);
      else if (link.isConnected) link.click();
      else location.assign(`/watch?v=${id}`);
    } finally {
      bypass = false;
    }
    if (at >= 3) resumeAt(id, at);
  }

  /** Seeks the page's player once it has the video. */
  function resumeAt(id, seconds) {
    let tries = 0;
    const timer = setInterval(() => {
      const video = document.querySelector('#movie_player video');
      if (kit.watchVideoId() === id && video && video.readyState > 0) {
        video.currentTime = seconds;
        clearInterval(timer);
      } else if (++tries > 40) {
        clearInterval(timer);
      }
    }, 200);
  }

  // ---- Clicks and keys ----

  let bypass = false;

  /** A click on a video, like or comment in the bell's menu, or null (a post, the row's menu). */
  function noticeOf(target) {
    const row = target.closest('ytd-notification-renderer');
    if (!row || target.closest('button, ytd-menu-renderer')) return null;
    const link = row.querySelector('a');
    const href = link?.getAttribute('href') ?? '';
    let id = href ? kit.videoIdOf(href) : null; // A /watch or /shorts link.
    let comment;
    if (!id && row.dataset.jtComment) ({ v: id, c: comment } = JSON.parse(row.dataset.jtComment));
    if (!id) return null;
    const title = row.querySelector('.message')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    const url = comment ? `/watch?v=${id}&lc=${comment}` : href;
    return { card: row, link, id, seconds: null, notice: true, title, url, comment };
  }

  /**
   * The bell's menu. Heard on the window, before the document's listeners: the
   * Shorts redirect (content.js) would take a Short's link first.
   */
  function onNoticeClick(e) {
    if (bypass || !settings.enabled || settings.glanceMode === 'off' || e.button !== 0 || !(e.target instanceof Element)) return;
    const notice = noticeOf(e.target);
    if (!notice) return;
    const held = modifierOf(e);
    if (unplayable.has(notice.id) || (anyModifier(e) ? !held : !auto())) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    notice.card.dispatchEvent(new CustomEvent('jt-glance-notice', { bubbles: true }));
    if (state !== 'idle') closeGlance();
    openGlance(notice);
    if (notice.comment) showComments(true);
  }

  function onClick(e) {
    if (bypass || !settings.enabled || settings.glanceMode === 'off' || e.button !== 0 || !(e.target instanceof Element)) return;
    if (state !== 'idle' && ui.root.contains(e.target)) return;
    const link = e.target.closest('a[href]');
    if (!link || !link.getAttribute('href')?.startsWith('/watch')) return;
    const card = cardOf(link);
    if (!card) return;
    const info = inspect(card);
    if (!info) return;

    const keyed = modifierOf(e);
    if (anyModifier(e) && !keyed) return; // Ctrl, Shift… keep their normal meaning.
    if (!keyed && !shortEnough(info)) return;
    if (keyed && unplayable.has(info.id)) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    // A pinned window takes the new video; otherwise the window opens.
    source = null;
    // Watch later keeps its list beside the video.
    const from = globalThis.JustTubeWatchLater?.glanceSource();
    const own = from?.list().find((v) => v.id === info.id);
    if (own) openFrom(own, from.list, from.name, from.back);
    else if (state === 'pinned') show(info);
    else openGlance(info);
  }

  /** Opens `info` from a list of its own: `list()` gives the videos the arrows go through. */
  function openFrom(info, list, name, back) {
    if (state !== 'idle') closeGlance();
    source = list;
    sourceName = name ?? '';
    sourceBack = back ?? null;
    openGlance(info);
  }

  const typing = (el) => el instanceof Element && !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');

  /**
   * The window's keys: N next video, B previous, Right and Left 5 seconds on
   * or back, P pin, Esc close; Tab stays inside the open window. The arrows are
   * the window's while it is open (not pinned). True when the key was used.
   */
  function handleKey(e) {
    if (state === 'idle') return false;
    if (e.key === 'Tab' && state === 'open' && e.target.ownerDocument === document) {
      const stops = [...ui.panel.querySelectorAll('button:not([hidden]):not([disabled]), textarea')].filter((b) => b.offsetParent);
      const first = stops[0];
      const last = stops[stops.length - 1];
      const inside = ui.panel.contains(document.activeElement);
      if (!inside || (e.shiftKey && document.activeElement === first)) {
        e.preventDefault();
        (e.shiftKey && inside ? last : first)?.focus();
        return true;
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
        return true;
      }
      return false;
    }
    if (typing(e.target) || e.ctrlKey || e.altKey || e.metaKey) return false;
    if (e.key === 'Escape') closeGlance();
    else if (e.shiftKey) return false;
    else if (e.key === 'n' || e.key === 'N') step(1);
    else if (e.key === 'b' || e.key === 'B') step(-1);
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && state === 'open') seekBy(e.key === 'ArrowRight' ? 5 : -5);
    else if (e.key === 'p' || e.key === 'P') setPinned(state !== 'pinned');
    else return false;
    e.preventDefault();
    return true;
  }

  function onKeyDown(e) {
    if (handleKey(e)) e.stopPropagation();
  }

  // ---- Wiring ----

  /** Loads the player's page before anyone clicks, so the first Glance is quick too. */
  function warm() {
    if (ui?.frame.getAttribute('src') || !settings.enabled || settings.glanceMode === 'off') return;
    for (const card of document.querySelectorAll(kit.VIDEO_CARDS)) {
      const info = inspect(card);
      if (info) {
        ensureFrame(info.id);
        return;
      }
    }
  }

  function scheduleWarm() {
    const run = () => {
      cacheLengths();
      warm();
    };
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 5000 });
    else setTimeout(run, 3000);
  }

  function attach() {
    if (attached) return;
    attached = true;
    window.addEventListener('click', onNoticeClick, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true });
    window.addEventListener('resize', layout);
    // The open window closes when the page changes; a pinned one stays, until a video page opens.
    const leave = () => state === 'open' && closeGlance();
    document.addEventListener('yt-navigate-start', leave);
    window.addEventListener('popstate', leave);
    document.addEventListener('yt-navigate-finish', () => {
      hoverCard = null;
      if (state === 'pinned' && location.pathname === '/watch') closeGlance();
      scheduleWarm();
    });
  }

  globalThis.JustTubeGlance = Object.freeze({ open: openFrom, state: () => state });

  kit.onSettings((next) => {
    settings = next;
    if (!next.enabled || next.glanceMode === 'off') {
      closeGlance();
      return;
    }
    attach();
    scheduleWarm();
  });
})();
