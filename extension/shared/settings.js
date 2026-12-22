/*
 * JustTube's settings, used by the content scripts, popup and options page.
 * Exposes one global: JustTube.
 */
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const STORAGE_KEY = 'settings';

  /** Every setting, its values and default. */
  const SCHEMA = {
    enabled: { type: 'bool', default: true },
    // Thumbnail brightness in percent until you point at the video. 100 = not
    // dimmed.
    dimLevel: { type: 'number', min: 0, max: 100, default: 100 },
    // Cards and shelves fade in when they load.
    fadeIn: { type: 'bool', default: true },
    searchGrid: { type: 'bool', default: true },
    // Channel pages open on Videos instead of Home.
    channelVideos: { type: 'bool', default: true },
    // Tabs left off a channel page. Without Home, channels open on Videos.
    channelHideHome: { type: 'bool', default: true },
    channelHidePosts: { type: 'bool', default: true },
    channelHideStore: { type: 'bool', default: true },
    channelHideShorts: { type: 'bool', default: true },
    // Short header, its own buttons and filters (channel-header.js).
    channelLayout: { type: 'bool', default: true },
    // Home is only the logo and a search box.
    searchHome: { type: 'bool', default: false },
    iconOnlyMiniGuide: { type: 'bool', default: true },
    // Videos per row on Home and Subscriptions ('auto' = YouTube decides).
    columns: { type: 'enum', values: ['auto', '3', '4', '5'], default: '4' },
    // Block list (storage.local "blocked", shared/blocklist.js).
    searchTags: { type: 'bool', default: true }, // Muted words in tags too.
    searchDescription: { type: 'bool', default: false },
    replaceFeedback: { type: 'bool', default: true }, // Our rows also send YouTube "Not interested" / "Don't recommend".
    // YouTube's own rows kept out of a video's ⋮ menu.
    menuHideNotInterested: { type: 'bool', default: true },
    menuHideDontRecommend: { type: 'bool', default: true },
    menuHideShare: { type: 'bool', default: true },
    menuHideReport: { type: 'bool', default: true },
    resetButton: { type: 'bool', default: true }, // Reset recommendations on Home.
    // Watch history (this browser only): marks on thumbnails and resuming.
    markWatched: { type: 'bool', default: true },
    resumeVideos: { type: 'bool', default: true },
    thumbButtons: { type: 'bool', default: true }, // Watched and Watch later on thumbnails.
    hideWatched: { type: 'bool', default: false }, // Out of feeds, channel pages and beside a video.
    homeRedirect: { type: 'bool', default: false }, // Home opens Subscriptions.
    shortsColumns: { type: 'enum', values: ['auto', '4', '6', '8'], default: 'auto' },
    postsColumns: { type: 'enum', values: ['auto', '2', '3', '4'], default: 'auto' },
    // Appearance
    fullTitles: { type: 'bool', default: false }, // Video titles are never cut off.
    // 'system' follows the computer's light/dark mode.
    theme: { type: 'enum', values: ['system', 'light', 'dark'], default: 'system' },
    themeShade: { type: 'enum', values: ['default', 'black', 'grey'], default: 'default' },
    // How round corners are: thumbnails, the player, buttons, menus.
    corners: { type: 'enum', values: ['square', 'small', 'medium', 'large'], default: 'medium' },
    // 'space-grotesk' or 'inter' (both come with the extension), 'youtube'
    // (YouTube's own) or a font on the computer.
    font: { type: 'font', default: 'space-grotesk' },
    // The same for parts of YouTube ('' = the one above), with their size in
    // percent and weight (content/typography.js).
    ...Object.fromEntries(
      ['Titles', 'Channels', 'Meta', 'Description', 'Comments'].flatMap((area) => [
        [`font${area}`, { type: 'font', default: '' }],
        [`font${area}Size`, { type: 'enum', values: ['90', '100', '110', '120', '130'], default: '100' }],
        [`font${area}Weight`, { type: 'enum', values: ['default', '300', '400', '500', '700'], default: 'default' }],
      ]),
    ),
    // All of YouTube's text, in percent.
    textSize: { type: 'enum', values: ['90', '100', '110', '120'], default: '100' },
    // Player
    // Quality every video starts at: YouTube's choice ('auto'), the highest
    // ('best'), or a height. Videos that don't go that high play at their best.
    quality: { type: 'enum', values: ['auto', 'best', '2160', '1440', '1080', '720', '480', '360'], default: 'auto' },
    // Playback speed each video starts at; 'auto' leaves it to YouTube.
    speed: { type: 'enum', values: ['auto', '0.5', '0.75', '1', '1.25', '1.5', '1.75', '2', '2.5', '3'], default: 'auto' },
    // Other quality in full screen and in playlists ('auto' = the one above).
    qualityFullscreen: { type: 'enum', values: ['auto', 'best', '2160', '1440', '1080', '720', '480', '360'], default: 'auto' },
    qualityPlaylist: { type: 'enum', values: ['auto', 'best', '2160', '1440', '1080', '720', '480', '360'], default: 'auto' },
    // H.264 at 30 fps or less instead of VP9/AV1 and high frame rates.
    standardCodecs: { type: 'bool', default: false },
    // Playback
    defaultVolume: { type: 'enum', values: ['auto', '10', '25', '50', '75', '100'], default: 'auto' },
    boostLevel: { type: 'enum', values: ['100', '150', '200', '300'], default: '100' },
    blockAutoplay: { type: 'enum', values: ['off', 'background', 'always'], default: 'off' },
    noAutonav: { type: 'bool', default: false }, // The next video doesn't start by itself.
    pauseOthers: { type: 'bool', default: false }, // One video at a time, across tabs.
    wheelControl: { type: 'bool', default: false }, // Wheel: volume; Ctrl+wheel: speed.
    playerTools: { type: 'bool', default: true }, // Tool tiles in the ⚙ menu.
    clipButton: { type: 'bool', default: true }, // Clip beside Like: save a part.
    downloadButton: { type: 'bool', default: true }, // Download with yt-dlp, instead of YouTube's.
    thumbDownload: { type: 'bool', default: false }, // A Download button on thumbnails.
    flatPlayer: { type: 'bool', default: true },
    // YouTube's preview when you point at a video.
    hoverPreview: { type: 'bool', default: true },
    // Glance: a short video opens in a window over the page and plays at once.
    // 'auto' = videos under glanceMinutes; 'modifier' = only with glanceKey held
    // while clicking (any length); 'off'.
    glanceMode: { type: 'enum', values: ['auto', 'modifier', 'off'], default: 'auto' },
    glanceMinutes: { type: 'number', min: 1, max: 600, default: 20 },
    glanceKey: { type: 'enum', values: ['alt', 'ctrl', 'shift', 'meta'], default: 'alt' },
    glanceVolume: { type: 'number', min: 0, max: 100, default: 50 },
    // On the Playlists page a list opens its videos in a window (playlists.js).
    playlistGlance: { type: 'bool', default: true },
    // Blocks ads (content/adblock.js, from uBlock Origin).
    blockAds: { type: 'bool', default: true },
    // Video ads are muted (you can unmute) and dimmed. The name is from when it
    // also skipped them.
    adSkip: { type: 'bool', default: true },
    // Music while an ad is muted.
    adMusic: { type: 'bool', default: true },
    quietPlayer: { type: 'bool', default: true },
    // Dislike counts from Return YouTube Dislike. Off, nothing is sent there.
    showDislikes: { type: 'bool', default: true },
    // SponsorBlock (sponsor.ajay.app): parts viewers marked. Off, nothing is
    // sent there. Each kind: jump over it, ask, only mark the bar, or ignore.
    sponsorBlock: { type: 'bool', default: false },
    sbSponsor: { type: 'enum', values: ['skip', 'ask', 'mark', 'off'], default: 'skip' },
    sbIntro: { type: 'enum', values: ['skip', 'ask', 'mark', 'off'], default: 'mark' },
    sbSelfpromo: { type: 'enum', values: ['skip', 'ask', 'mark', 'off'], default: 'mark' },
    sbInteraction: { type: 'enum', values: ['skip', 'ask', 'mark', 'off'], default: 'mark' },
    sbOutro: { type: 'enum', values: ['skip', 'ask', 'mark', 'off'], default: 'mark' },
    // Minimal Video Player: Up next slides out from the right edge, Share,
    // Download… in the ⋮ menu, Autoplay, Theatre mode… in the ⚙ menu, and no
    // chips or labels over the video.
    simpleWatch: { type: 'bool', default: true },
    // Minimal Video Player: pointing at the left or right edge opens the icon
    // rail or More videos. Off, they open only with ☰ or the More videos tab.
    hoverSidebars: { type: 'bool', default: true },
    // Minimal Video Player: thumbnail and title size in the More videos panel.
    panelSize: { type: 'enum', values: ['small', 'medium', 'large'], default: 'medium' },
    // The video plays in a small player in the corner while scrolled off screen.
    floatPlayer: { type: 'bool', default: true },
    // A named size, a width in pixels (16:9), or 'custom' (floatWidth).
    floatSize: { type: 'enum', values: ['small', 'medium', 'large', '320', '400', '480', '640', '854', 'custom'], default: 'medium' },
    floatWidth: { type: 'number', min: 200, max: 1280, default: 480 },
    floatCorner: { type: 'enum', values: ['bottom-right', 'bottom-left', 'bottom-center', 'top-right', 'top-left', 'top-center'], default: 'bottom-right' },
    hideLiveChat: { type: 'bool', default: false },
    // Live chat opens with a stream. Off, it starts closed.
    liveChat: { type: 'bool', default: false },
    openDescription: { type: 'bool', default: false },
    newestComments: { type: 'bool', default: false },
    // Search and filter buttons above the comments, and long comments that open.
    commentTools: { type: 'bool', default: true },
    commentAutoOpen: { type: 'bool', default: false },
    // YouTube's chapter list: in the description and in the panel at the side.
    chapterList: { type: 'bool', default: true },
    // Description extras (chapters, transcript, music, details): all shown, closed rows, or gone.
    descExtras: { type: 'enum', values: ['show', 'fold', 'hide'], default: 'fold' },
    // Profile menu
    moveCreate: { type: 'bool', default: true },
    // Subscribe/Unsubscribe in a video's ⋮ menu, with undo (Ctrl/⌘+Z).
    menuSubscribe: { type: 'bool', default: true },
    // Profile menu: Create, Account and Preferences open in place.
    groupMenu: { type: 'bool', default: true },
    // The JustTube settings button in the top bar, beside the bell.
    headerButton: { type: 'bool', default: true },
    // Clean up
    // Shorts: opened in the normal player ('player'), hidden ('hide'), or left
    // as they are ('youtube').
    shorts: { type: 'enum', values: ['player', 'hide', 'youtube'], default: 'player' },
    quietSidebar: { type: 'bool', default: true },
    hideFeedChips: { type: 'bool', default: true },
    feedsBar: { type: 'bool', default: true }, // Your own feeds on the Subscriptions page.
    // Filter menu, compact view, channel strip and unread counts there (subs-view.js).
    subscriptionTools: { type: 'bool', default: true },
    subsChannels: { type: 'bool', default: true }, // The line of channel pictures.
    subsUnread: { type: 'bool', default: true }, // Unread counts, dots and "Open all".
    subsView: { type: 'enum', values: ['normal', 'compact'], default: 'normal' }, // Each feed can differ.
    subsSort: { type: 'enum', values: ['new', 'old', 'views', 'dur', 'ch'], default: 'new' },
    subsHideShorts: { type: 'bool', default: false },
    hideVoiceSearch: { type: 'bool', default: true },
    hideKeyHints: { type: 'bool', default: false }, // The "/" key in the search box.
    // Where History, Playlists, Watch later… go: in the sidebar under Channels,
    // in the profile menu, or where YouTube puts them.
    youLinks: { type: 'enum', values: ['sidebar', 'menu', 'youtube'], default: 'sidebar' },
    hidePlayables: { type: 'bool', default: true },
    hideMixes: { type: 'bool', default: true },
    hideAi: { type: 'bool', default: true },
    hideAds: { type: 'bool', default: true },
    hideMemberships: { type: 'bool', default: true },
    hideChannelCard: { type: 'bool', default: true },
    // Search: "Watch again", "People also search for" and posts shelves.
    hideSearchShelves: { type: 'bool', default: true },
    // Home: news, trending, posts and other topic shelves.
    hideHomeShelves: { type: 'bool', default: true },
    // SponsorBlock's shield on thumbnails becomes "#ad" after the title.
    sponsorTag: { type: 'bool', default: true },
    hideSurveys: { type: 'bool', default: true },
    subsLatestOnly: { type: 'bool', default: true },
    subscriptionsButton: { type: 'bool', default: true },
    // Hide parts of YouTube (the map in the popup, focus.css).
    // Suggested videos everywhere: Up next, the end of video wall, the full
    // screen grid. Home becomes a search page.
    hideSuggested: { type: 'bool', default: false },
    hideUpNext: { type: 'bool', default: false }, // Only the videos beside the video.
    hideVideo: { type: 'bool', default: false }, // The whole player; the sound plays.
    hideEndFeed: { type: 'bool', default: false }, // The wall of videos at the end.
    hideEndCards: { type: 'bool', default: false }, // The creator's boxes at the end, and info cards.
    hideComments: { type: 'bool', default: false },
    hideCommentAvatars: { type: 'bool', default: false }, // Profile photos in comments.
    hideMerch: { type: 'bool', default: false }, // Merch, tickets and product shelves.
    // Everything under the video (title, channel, buttons, description)…
    hideVideoInfo: { type: 'bool', default: false },
    // …or parts of it.
    hideVideoButtons: { type: 'bool', default: false },
    // Share, Thanks and Report beside Like; each can be taken away.
    hideShare: { type: 'bool', default: false },
    hideThanks: { type: 'bool', default: false },
    hideReport: { type: 'bool', default: false },
    saveInBar: { type: 'bool', default: true }, // Save in the player's bottom bar.
    channelMenuArrow: { type: 'bool', default: true }, // An arrow on Subscribe with Block channel.
    hideVideoChannel: { type: 'bool', default: false },
    hideVideoDescription: { type: 'bool', default: false },
    // The top bar hides and comes back when you point at the top edge.
    hideHeader: { type: 'bool', default: false },
    // Hide Home videos with fewer views than this.
    minViews: { type: 'enum', values: ['off', '1000', '10000', '100000'], default: '1000' },
  };

  const DEFAULTS = Object.freeze(
    Object.fromEntries(Object.entries(SCHEMA).map(([k, s]) => [k, s.default])),
  );

  /**
   * Settings that aren't on the settings pages anymore. They always use their
   * default, so an old saved choice can't leave one stuck.
   */
  const FIXED = new Set([
    'fadeIn', 'iconOnlyMiniGuide', 'flatPlayer', 'quietPlayer',
    'subscriptionsButton', 'subsLatestOnly', 'youLinks', 'moveCreate', 'groupMenu',
    'menuSubscribe', 'headerButton',
    'hideAds', 'hideChannelCard', 'hideSearchShelves', 'hideHomeShelves', 'sponsorTag',
    'hideMixes', 'hidePlayables', 'hideVoiceSearch',
    'hideSurveys',
  ]);

  /** Turns whatever is in storage into a full, valid settings object. */
  function normalize(raw) {
    const out = { ...DEFAULTS };
    if (!raw || typeof raw !== 'object') return out;
    for (const [key, spec] of Object.entries(SCHEMA)) {
      if (FIXED.has(key)) continue;
      const v = raw[key];
      if (spec.type === 'bool' && typeof v === 'boolean') out[key] = v;
      else if (spec.type === 'enum' && spec.values.includes(v)) out[key] = v;
      else if (spec.type === 'number' && Number.isFinite(v)) out[key] = Math.min(spec.max, Math.max(spec.min, Math.round(v)));
      // A font's name ends up in a stylesheet.
      else if (spec.type === 'font' && typeof v === 'string') out[key] = v.replace(/["\\;{}<>\n\r]/g, '').trim().slice(0, 100) || spec.default;
    }
    // Video title size was small, medium or large.
    if (raw.fontTitlesSize === undefined) out.fontTitlesSize = { small: '90', large: '110' }[raw.titleSize] ?? out.fontTitlesSize;
    // Dim thumbnails was a switch (on = 70%).
    if (!Number.isFinite(raw.dimLevel) && raw.dimThumbnails === true) out.dimLevel = 70;
    return out;
  }

  async function load() {
    try {
      const data = await api.storage.sync.get(STORAGE_KEY);
      return normalize(data[STORAGE_KEY]);
    } catch (err) {
      console.warn('[JustTube] could not read settings, using defaults', err);
      return { ...DEFAULTS };
    }
  }

  // Saves run one after another, so quick clicks don't undo each other.
  let writes = Promise.resolve();

  function write(makeNext) {
    const run = writes.then(async () => {
      const next = normalize(await makeNext());
      await api.storage.sync.set({ [STORAGE_KEY]: next });
      return next;
    });
    writes = run.catch(() => {});
    return run;
  }

  /** Saves some settings and returns the new settings. */
  function save(patch) {
    return write(async () => ({ ...(await load()), ...patch }));
  }

  /**
   * Replaces every setting (import). Missing or wrong values get their default.
   */
  function replaceAll(raw) {
    return write(() => raw);
  }

  /** Puts everything back to default, except the main switch. */
  function reset() {
    return write(async () => ({ ...DEFAULTS, enabled: (await load()).enabled }));
  }

  /** Calls `cb(settings)` when settings change. Returns a function to stop. */
  function onChange(cb) {
    const listener = (changes, area) => {
      if (area === 'sync' && changes[STORAGE_KEY]) cb(normalize(changes[STORAGE_KEY].newValue));
    };
    api.storage.onChanged.addListener(listener);
    return () => api.storage.onChanged.removeListener(listener);
  }

  globalThis.JustTube = Object.freeze({
    api,
    SCHEMA,
    DEFAULTS,
    normalize,
    load,
    save,
    replaceAll,
    reset,
    onChange,
  });
})();
