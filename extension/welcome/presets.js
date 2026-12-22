/*
 * The setup packages. Recommended is every setting the wizard asks about at its
 * default; Plain adds clean-up on top; Custom changes nothing.
 */
(() => {
  'use strict';

  const { DEFAULTS, save } = globalThis.JustTube;

  /** Every setting on the wizard's pages. */
  const MANAGED = [
    'corners', 'themeShade', 'textSize', 'fullTitles',
    'columns', 'searchGrid', 'shorts', 'hideFeedChips', 'feedsBar', 'searchHome', 'homeRedirect', 'hideAi',
    'simpleWatch', 'descExtras', 'commentTools', 'chapterList', 'channelMenuArrow', 'hideShare', 'hideThanks', 'hideReport',
    'quality', 'speed', 'defaultVolume', 'blockAutoplay', 'wheelControl', 'floatPlayer',
    'blockAds', 'adSkip', 'sponsorBlock', 'sbSponsor', 'sbIntro', 'sbSelfpromo', 'sbInteraction', 'sbOutro',
    'clipButton', 'downloadButton', 'showDislikes',
    'font', 'glanceMode', 'glanceMinutes', 'glanceKey', 'playlistGlance', 'glanceVolume',
  ];

  const PLAIN = {
    blockAds: true,
    adSkip: true,
    shorts: 'hide',
    hideFeedChips: true,
    feedsBar: false,
    hideAi: true,
    simpleWatch: true,
    descExtras: 'hide',
    sponsorBlock: false,
    glanceMode: 'modifier',
    clipButton: false,
    downloadButton: false,
  };

  function patchFor(pack) {
    if (pack === 'custom') return null;
    const base = Object.fromEntries(MANAGED.map((key) => [key, DEFAULTS[key]]));
    return pack === 'plain' ? { ...base, ...PLAIN } : base;
  }

  /** Which package the settings are: recommended, plain, or custom. */
  function detect(settings) {
    for (const pack of ['recommended', 'plain']) {
      if (Object.entries(patchFor(pack)).every(([key, value]) => settings[key] === value)) return pack;
    }
    return 'custom';
  }

  globalThis.JustTubePresets = Object.freeze({
    detect,
    apply: (pack) => {
      const patch = patchFor(pack);
      return patch ? save(patch) : Promise.resolve();
    },
  });
})();
