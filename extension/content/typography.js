/*
 * The font, size and weight chosen for each part of YouTube, and a general font
 * from your computer. Writes one stylesheet with only what you changed.
 *
 * Size uses zoom: YouTube sizes each kind of title and text differently, and
 * zoom scales whatever size it has.
 */
(() => {
  'use strict';

  const { AREAS, stack } = globalThis.JustTubeType;

  const ROW = '.ytContentMetadataViewModelMetadataRow';
  const LOCKUP = '.ytLockupMetadataViewModelMetadata';
  const SELECTORS = {
    Titles: ['a#video-title', 'span#video-title', '.ytLockupMetadataViewModelTitle', '.yt-lockup-metadata-view-model__title', '.shortsLockupViewModelHostMetadataTitle', 'ytd-watch-metadata h1.ytd-watch-metadata'],
    // In a card with two lines under the title, the first is the channel.
    Channels: ['ytd-channel-name', `${LOCKUP} ${ROW}:first-child:not(:last-child)`, '.ytPageHeaderViewModelTitle'],
    Meta: ['#metadata-line', 'ytd-watch-info-text', '#owner-sub-count', `${LOCKUP} ${ROW}:last-child`, '.ytPageHeaderViewModelContentMetadata'],
    Description: ['ytd-text-inline-expander', '.metadata-snippet-container', '.ytPageHeaderViewModelDescription'],
    Comments: ['ytd-comment-view-model #header', 'ytd-comment-view-model ytd-expander'],
  };
  // Stronger than the page's own rules and base.css's Inter.
  const ROOT = ':root[data-jt="on"]:not(#jt-w):not(#jt-x)';

  function css(s) {
    const rules = [];
    if (s.font !== 'inter' && s.font !== 'youtube') rules.push(`:root[data-jt="on"][data-jt-font="custom"] { --jt-font: ${stack(s.font)}; }`);
    for (const area of AREAS) {
      const own = SELECTORS[area].map((sel) => `${ROOT} ${sel}`);
      const all = own.flatMap((sel) => [sel, `${sel} *`]).join(',\n');
      const font = s[`font${area}`];
      const size = s[`font${area}Size`];
      const weight = s[`font${area}Weight`];
      if (font) rules.push(`${all} { font-family: ${stack(font)} !important; }`);
      if (weight !== 'default') rules.push(`${all} { font-weight: ${weight} !important; }`);
      // Not the descendants, or it would add up.
      if (size !== '100') rules.push(`${own.join(',\n')} { zoom: ${size / 100}; }`);
    }
    return rules.join('\n');
  }

  let style = null;

  globalThis.JustTubeKit.onSettings((s) => {
    const text = s.enabled ? css(s) : '';
    if (!style && !text) return;
    style ??= Object.assign(document.createElement('style'), { id: 'justtube-typography' });
    style.textContent = text;
    if (!style.isConnected) (document.head ?? document.documentElement).append(style);
  });
})();
