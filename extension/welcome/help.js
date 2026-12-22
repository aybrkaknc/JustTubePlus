/*
 * The panel on the right: what the setting under the pointer (or the keyboard
 * focus) does and how each choice changes YouTube. With nothing under the
 * pointer it shows the page's own summary.
 */
(() => {
  'use strict';

  const { t } = globalThis.JustTubeI18n;

  const PAGE = {
    look: () => t('Appearance'),
    home: () => t('Home and feeds'),
    watch: () => t('Video page'),
    player: () => t('Player'),
    glance: () => t('Quick look'),
    ads: () => t('Ads and sponsors'),
    downloads: () => t('Downloads'),
    privacy: () => t('Video page'),
  };

  // key → { page, what, options: [[choice, what it does]…] }
  const HELP = {
    corners: { page: 'look', what: () => t('How round the corners of thumbnails, the player, buttons and menus are.'), options: () => [[t('Square'), t('Sharp edges everywhere.')], [t('Small'), t('A little rounding.')], [t('Medium'), t('The JustTubePlus default.')], [t('Large'), t('Very round, a soft look.')]] },
    theme: { page: 'look', what: () => t('Light or dark, for YouTube and these pages.'), options: () => [[t('System'), t('Follows the light or dark mode of your computer.')], [t('Light theme'), t('Always light, whatever the computer uses.')], [t('Dark theme'), t('Always dark, whatever the computer uses.')]] },
    themeShade: { page: 'look', what: () => t('The dark background used in dark mode.'), options: () => [[t('Default'), t('JustTubePlus’s dark grey.')], [t('Black'), t('Pure black. Good for OLED screens.')], [t('Grey'), t('A lighter dark grey.')]] },
    textSize: { page: 'look', what: () => t('Makes all of YouTube’s text smaller or bigger.'), options: () => [['90%', t('A little smaller.')], ['100%', t('YouTube’s size.')], ['110%', t('A little bigger.')], ['120%', t('Bigger, easier to read.')]] },
    font: { page: 'look', what: () => t('The typeface of all text on YouTube. Fonts for single parts, such as titles, are in the settings.'), options: () => [['Space Grotesk', t('JustTubePlus’s own typeface.')], ['Inter', t('A neutral, easy to read typeface.')], [t('YouTube’s'), t('YouTube’s own font, left as it is.')]] },
    fullTitles: { page: 'look', what: () => t('Long video titles are shown in full instead of ending with “…”.') },
    columns: { page: 'home', what: () => t('How many videos sit side by side on Home, Subscriptions and search.'), options: () => [[t('Auto'), t('YouTube decides from the window width.')], ['3 / 4 / 5', t('A fixed number in every row.')]] },
    searchGrid: { page: 'home', what: () => t('Shows search results as cards in a grid instead of one long list.') },
    shorts: { page: 'home', what: () => t('What happens to Shorts.'), options: () => [[t('As video'), t('Shorts open in the normal player, among the other videos.')], [t('Hide'), t('Shorts disappear everywhere.')], [t('Keep as Shorts'), t('Nothing changes.')]] },
    hideFeedChips: { page: 'home', what: () => t('Removes the topic filters (All, Music, Gaming…) above the Home feed.') },
    feedsBar: { page: 'home', what: () => t('Groups your subscriptions into feeds of your own, such as Music. A feed shows only its channels’ videos.') },
    searchHome: { page: 'home', what: () => t('Home shows only the logo and a search box, with no recommendations.') },
    homeRedirect: { page: 'home', what: () => t('Opening Home takes you to your Subscriptions instead.') },
    simpleWatch: { page: 'watch', what: () => t('The video sits in the middle. The Up next list slides in from the screen edge, and extra buttons move into menus.') },
    descExtras: { page: 'watch', what: () => t('The parts below a video’s description: chapters, transcript, music and video details.'), options: () => [[t('Shown'), t('All open, one long list.')], [t('Folded'), t('Closed rows that slide open when you press them.')], [t('Hidden'), t('None of them show.')]] },
    commentTools: { page: 'watch', what: () => t('Adds a search box above the comments and a Sort menu with filters: timestamped, questions, the channel owner and pinned comments.') },
    chapterList: { page: 'watch', what: () => t('Shows the chapter list in the description and beside the video. Turn it off to hide it.') },
    channelMenuArrow: { page: 'watch', what: () => t('An arrow inside the Subscribe button. Its menu has Block channel, which hides the channel everywhere.') },
    hideShare: { page: 'watch', what: () => t('Removes the Share button beside Like.') },
    hideThanks: { page: 'watch', what: () => t('Removes the Thanks button beside Like (it only shows on some videos).') },
    hideReport: { page: 'watch', what: () => t('Removes the Report button beside Like.') },
    quality: { page: 'player', what: () => t('The quality every video starts at. A video that does not go that high plays at its best.') },
    speed: { page: 'player', what: () => t('The speed every video starts at.') },
    defaultVolume: { page: 'player', what: () => t('The volume every video starts at.') },
    blockAutoplay: { page: 'player', what: () => t('Stops videos from playing on their own.'), options: () => [[t('Off'), t('Videos start as YouTube wants.')], [t('Background tabs'), t('Only tabs you are not looking at stay paused.')], [t('Always'), t('Every video waits until you press play.')]] },
    wheelControl: { page: 'player', what: () => t('The mouse wheel over the video changes the volume. With Ctrl it changes the speed.') },
    floatPlayer: { page: 'player', what: () => t('When you scroll down, the video shrinks into a small player in a corner and keeps playing.') },
    glanceMode: { page: 'glance', what: () => t('A video opens in a window over the page and plays at once, with no page load. Move between videos with N and B or the arrow keys, pin the window to a corner with P.'), options: () => [[t('Automatic'), t('Short videos (under 20 minutes by default) open in the window.')], [t('Key and click'), t('Only when you hold a key (Alt by default) while clicking a video.')], [t('Off'), t('Videos open as usual.')]] },
    glanceMinutes: { page: 'glance', what: () => t('In Automatic mode, videos shorter than this open in the window. Longer ones open the normal page.') },
    glanceKey: { page: 'glance', what: () => t('In Key and click mode, hold this key while clicking a video to open it in the window.') },
    playlistGlance: { page: 'glance', what: () => t('On the Playlists page, channel pages and search, a list opens in a window with its videos instead of a new page.') },
    glanceVolume: { page: 'glance', what: () => t('How loud a video starts in the Glance window. The mouse wheel changes it while watching.') },
    blockAds: { page: 'ads', what: () => t('Blocks ads before and during videos, with uBlock Origin’s rules. Reload YouTube after changing it.') },
    adSkip: { page: 'ads', what: () => t('Ads that still get through are muted and dimmed.') },
    sponsorBlock: { page: 'ads', what: () => t('Skips parts that viewers marked, such as sponsors and intros. It looks them up at sponsor.ajay.app, which cannot tell which video you watch.') },
    sbSponsor: { page: 'ads', what: () => t('What to do with sponsor parts.'), options: () => [[t('Skip'), t('Jumps over it and shows an Undo button.')], [t('Ask'), t('Asks first: Skip or Stay.')], [t('Mark only'), t('Only colours it on the progress bar.')], [t('Off'), t('Ignores it.')]] },
    sbIntro: { page: 'ads', what: () => t('What to do with intro parts.'), options: () => [[t('Skip'), t('Jumps over it and shows an Undo button.')], [t('Ask'), t('Asks first: Skip or Stay.')], [t('Mark only'), t('Only colours it on the progress bar.')], [t('Off'), t('Ignores it.')]] },
    sbSelfpromo: { page: 'ads', what: () => t('What to do with parts where the creator promotes their own things.'), options: () => [[t('Skip'), t('Jumps over it and shows an Undo button.')], [t('Ask'), t('Asks first: Skip or Stay.')], [t('Mark only'), t('Only colours it on the progress bar.')], [t('Off'), t('Ignores it.')]] },
    sbInteraction: { page: 'ads', what: () => t('What to do with parts that ask you to like or subscribe.'), options: () => [[t('Skip'), t('Jumps over it and shows an Undo button.')], [t('Ask'), t('Asks first: Skip or Stay.')], [t('Mark only'), t('Only colours it on the progress bar.')], [t('Off'), t('Ignores it.')]] },
    sbOutro: { page: 'ads', what: () => t('What to do with outro parts.'), options: () => [[t('Skip'), t('Jumps over it and shows an Undo button.')], [t('Ask'), t('Asks first: Skip or Stay.')], [t('Mark only'), t('Only colours it on the progress bar.')], [t('Off'), t('Ignores it.')]] },
    clipButton: { page: 'downloads', what: () => t('A scissors button in the player’s bottom bar. It saves part of a video as a file.') },
    downloadButton: { page: 'downloads', what: () => t('A download button in the player’s bottom bar. It needs the helper below (Windows).') },
    showDislikes: { page: 'privacy', what: () => t('Shows the dislike count under videos. The video’s ID is sent to returnyoutubedislikeapi.com. Nothing else is sent.') },
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  /** What to show when no setting is under the pointer. */
  function overview(root, step) {
    root.replaceChildren(
      el('div', 'wz-help-kind', t('This page')),
      el('div', 'wz-help-title', step.querySelector('.section-title')?.textContent ?? ''),
      el('p', 'wz-help-text', step.querySelector('.section-desc')?.textContent ?? ''),
      el('p', 'wz-help-muted', t('Point at a setting to see what it does and how it changes YouTube.')),
    );
  }

  function show(root, field) {
    const key = field.querySelector('[data-setting]')?.dataset.setting;
    const info = HELP[key];
    if (!info) return false;
    const label = field.querySelector('.row-label')?.textContent ?? key;
    const parts = [el('div', 'wz-help-kind', t('Explanation')), el('div', 'wz-help-title', label), el('p', 'wz-help-text', info.what())];
    const options = info.options?.() ?? [];
    if (options.length) {
      parts.push(el('div', 'wz-help-kind wz-help-gap', t('How it changes')));
      for (const [name, what] of options) {
        const row = el('p', 'wz-help-option');
        row.append(el('b', '', `${name}: `), document.createTextNode(what));
        parts.push(row);
      }
    }
    parts.push(el('p', 'wz-help-muted wz-help-gap', t('Later: Settings › $1', PAGE[info.page]())));
    root.replaceChildren(...parts);
    return true;
  }

  /** Follows the pointer and the keyboard focus over the page's settings. */
  function mount(root, main) {
    let step = null;
    const showFor = (field) => field && show(root, field);
    main.addEventListener('mouseover', (e) => showFor(e.target.closest?.('.field')));
    main.addEventListener('focusin', (e) => showFor(e.target.closest?.('.field')));
    return {
      page(next) {
        step = next;
        overview(root, step);
      },
    };
  }

  globalThis.JustTubeHelp = Object.freeze({ mount });
})();
