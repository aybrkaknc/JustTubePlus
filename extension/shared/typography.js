/*
 * Fonts for the parts of YouTube, used by the content script and the settings
 * page. Exposes globalThis.JustTubeType.
 */
(() => {
  'use strict';

  const INTER = '"JustTube Inter", "Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const SPACE = `"JustTube Space Grotesk", ${INTER}`;
  const YOUTUBE = 'Roboto, Arial, sans-serif';

  /** A font setting's value ('space-grotesk', 'inter', 'youtube' or a family) as a CSS list. */
  function stack(value) {
    if (!value || value === 'inter') return INTER;
    if (value === 'space-grotesk') return SPACE;
    if (value === 'youtube') return YOUTUBE;
    return `"${value}", ${INTER}`;
  }

  // Each has a font<Name>, font<Name>Size and font<Name>Weight setting.
  const AREAS = ['Titles', 'Channels', 'Meta', 'Description', 'Comments'];

  globalThis.JustTubeType = Object.freeze({ AREAS, stack });
})();
