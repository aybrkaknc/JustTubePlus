/*
 * Hide parts of YouTube: a small drawing of a watch page. Click a part to hide
 * it. Under it are the same parts as buttons, for small parts and for
 * keyboards. Pointing at a part or button highlights both and names it in the
 * caption.
 *
 * <div data-focus-map></div> → JustTubeFocusMap.mount(el)
 *
 * Each part is one setting (shared/settings.js). A part that's already hidden
 * by another one (Buttons inside Video info) shows as hidden and can't be
 * clicked. A part without a rect has only a button.
 */
(() => {
  'use strict';

  const { load, save, onChange } = globalThis.JustTube;
  const { t } = globalThis.JustTubeI18n;

  // Drawing size. The map shrinks to fit smaller spaces.
  const W = 304;
  const H = 272;

  /*
   * rect: [x, y, w, h] in the drawing. bits: shapes inside the part, [x, y, w,
   * h, kind] (kind: '' bar, 'dot', 'pill', 'thumb', 'red', 'box').
   */
  // The player, drawn under its other parts.
  const PLAYER = [8, 30, 196, 106];

  const PARTS = [
    {
      key: 'hideVideo', label: 'Video player',
      desc: 'Removes the video player. The sound keeps playing. K or Space plays and pauses.',
      rect: PLAYER,
      bits: [],
    },
    {
      key: 'hideHeader', label: 'Top bar',
      desc: 'Logo, search and buttons. Comes back when you point at the top edge.',
      rect: [0, 0, W, 22],
      bits: [[10, 7, 8, 8, 'red'], [21, 9, 22, 4, ''], [96, 6, 112, 10, 'pill'], [282, 6, 10, 10, 'dot'], [266, 8, 8, 6, '']],
    },
    {
      key: 'hideEndFeed', label: 'End screen', impliedBy: ['hideSuggested'],
      desc: 'The wall of videos when a video ends.',
      rect: [22, 42, 124, 64],
      bits: [[0, 0, 38, 28, 'thumb'], [43, 0, 38, 28, 'thumb'], [86, 0, 38, 28, 'thumb'], [0, 34, 38, 28, 'thumb'], [43, 34, 38, 28, 'thumb'], [86, 34, 38, 28, 'thumb']],
    },
    {
      key: 'hideEndCards', label: 'End cards',
      desc: 'Video and channel boxes over the last seconds, and info cards.',
      rect: [156, 96, 42, 32],
      bits: [[2, 4, 22, 24, 'box'], [28, 10, 12, 12, 'dot']],
    },
    {
      key: 'hideVideoInfo', label: 'Video info',
      desc: 'Everything under the video: title, channel, buttons and description.',
      rect: [8, 144, 196, 12],
      bits: [[0, 3, 150, 6, 'strong']],
    },
    {
      key: 'hideVideoChannel', label: 'Channel', impliedBy: ['hideVideoInfo'],
      desc: 'The channel name, picture and Subscribe button under the video.',
      rect: [8, 160, 92, 16],
      bits: [[0, 1, 14, 14, 'dot'], [18, 3, 40, 4, ''], [18, 10, 26, 3, ''], [62, 3, 28, 10, 'pill red']],
    },
    {
      key: 'hideVideoButtons', label: 'Buttons', impliedBy: ['hideVideoInfo'],
      desc: 'Like, Share, Save and the rest of the row under the video.',
      rect: [112, 160, 92, 16],
      bits: [[0, 3, 34, 10, 'pill'], [38, 3, 26, 10, 'pill'], [68, 3, 24, 10, 'pill']],
    },
    {
      key: 'hideVideoDescription', label: 'Description', impliedBy: ['hideVideoInfo'],
      desc: 'Views, date and the text under the video.',
      rect: [8, 180, 196, 24],
      bits: [[0, 0, 196, 24, 'box'], [8, 6, 60, 3, ''], [8, 13, 150, 3, ''], [8, 18, 110, 3, '']],
    },
    {
      key: 'hideMerch', label: 'Merch & tickets',
      desc: 'Merch, concert tickets and product shelves.',
      rect: [8, 208, 196, 18],
      bits: [[0, 1, 16, 16, 'box'], [20, 1, 16, 16, 'box'], [40, 1, 16, 16, 'box'], [60, 1, 16, 16, 'box'], [84, 7, 50, 4, '']],
    },
    {
      key: 'hideCommentAvatars', label: 'Profile photos', impliedBy: ['hideComments'],
      desc: 'The round pictures beside comments and replies.',
      rect: [6, 232, 16, 36],
      bits: [[2, 2, 12, 12, 'dot'], [2, 20, 12, 12, 'dot']],
    },
    {
      key: 'hideComments', label: 'Comments',
      desc: 'The whole comments section.',
      rect: [26, 232, 178, 36],
      bits: [[0, 3, 36, 3, ''], [0, 9, 140, 3, ''], [0, 21, 30, 3, ''], [0, 27, 110, 3, '']],
    },
    {
      key: 'hideSuggested', label: 'All suggested videos',
      desc: 'Up next, the end-screen wall, the full-screen grid and the strip on a paused video. Home becomes a search page.',
      rect: null,
      bits: [],
    },
    {
      key: 'hideUpNext', label: 'Up next', impliedBy: ['hideSuggested'],
      desc: 'The videos beside the video. Suggestions elsewhere stay.',
      rect: [212, 30, 86, 238],
      bits: Array.from({ length: 7 }, (_, i) => [
        [0, 4 + i * 33, 38, 22, 'thumb'], [42, 6 + i * 33, 42, 4, ''], [42, 13 + i * 33, 30, 3, ''],
      ]).flat(),
    },
  ];

  // Button order, top to bottom down the page.
  const CHIP_ORDER = ['hideHeader', 'hideSuggested', 'hideUpNext', 'hideVideo', 'hideEndFeed', 'hideEndCards', 'hideVideoInfo', 'hideVideoChannel',
    'hideVideoButtons', 'hideVideoDescription', 'hideMerch', 'hideComments', 'hideCommentAvatars'];

  function el(tag, cls, attrs = {}) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  function place(n, [x, y, w, h]) {
    n.style.left = `${x}px`;
    n.style.top = `${y}px`;
    n.style.width = `${w}px`;
    n.style.height = `${h}px`;
  }

  function mount(root) {
    root.classList.add('fmap');
    const stage = el('div', 'fmap-stage');
    const page = el('div', 'fmap-page', { role: 'group', 'aria-label': t('A YouTube watch page: click a part to hide it') });
    page.style.width = `${W}px`;
    page.style.height = `${H}px`;
    stage.append(page);


    const caption = el('p', 'fmap-caption', { 'aria-live': 'polite' });
    const chips = el('div', 'fmap-chips');
    const parts = new Map(); // key → { button, chip }

    for (const part of PARTS) {
      let button = null;
      if (part.rect) {
        button = el('button', 'fmap-part', { type: 'button', 'data-key': part.key, 'aria-label': t(part.label) });
        place(button, part.rect);
        for (const [x, y, w, h, kind] of part.bits) {
          const bit = el('i', `fmap-bit ${kind}`.trim());
          place(bit, [x, y, w, h]);
          button.append(bit);
        }
        page.append(button);
        // The progress bar stays when the picture is hidden: the sound plays.
        if (part.rect === PLAYER) {
          const progress = el('i', 'fmap-progress');
          place(progress, [PLAYER[0] + 8, PLAYER[1] + PLAYER[3] - 8, PLAYER[2] - 16, 2]);
          page.append(progress);
        }
      }

      const chip = el('button', 'fmap-chip', { type: 'button', 'data-key': part.key });
      chip.textContent = t(part.label);
      chips.append(chip);
      parts.set(part.key, { part, button, chip });
    }

    let current = null;
    let hot = null;

    const hiddenBy = (part) => (part.impliedBy || []).find((k) => current?.[k]);
    const labelOf = (key) => t(PARTS.find((p) => p.key === key)?.label ?? key);

    function describe(part) {
      if (!part) {
        const n = PARTS.filter((p) => current?.[p.key]).length;
        caption.textContent = n ? t('Click a hidden part to bring it back.') : t('Click a part of the page to hide it.');
        caption.classList.remove('fmap-caption-part');
        return;
      }
      const by = hiddenBy(part);
      const state = by ? t('Hidden with $1', labelOf(by)) : current?.[part.key] ? t('Hidden') : t('Shown');
      caption.textContent = '';
      const name = el('strong');
      name.textContent = t(part.label);
      const tag = el('span', 'fmap-state');
      tag.textContent = state;
      const line = el('span');
      line.append(name, ' ', tag, ' · ', t(part.desc));
      caption.append(line);
      caption.classList.add('fmap-caption-part');
    }

    function setHot(key) {
      hot = key;
      for (const [k, { button, chip }] of parts) {
        button?.classList.toggle('hot', k === key);
        chip.classList.toggle('hot', k === key);
      }
      describe(key ? parts.get(key).part : null);
    }

    function render(settings) {
      current = settings;
      for (const [key, { part, button, chip }] of parts) {
        const by = hiddenBy(part);
        const hidden = !!settings[key] || !!by;
        for (const n of [button, chip].filter(Boolean)) {
          n.setAttribute('aria-pressed', String(hidden));
          n.classList.toggle('implied', !!by);
          if (by) n.setAttribute('aria-disabled', 'true');
          else n.removeAttribute('aria-disabled');
        }
        if (button) button.title = `${t(part.label)}: ${by ? t('Hidden with $1', labelOf(by)) : hidden ? t('hidden, click to show') : t('click to hide')}`;
      }
      setHot(hot);
      root.dispatchEvent(new CustomEvent('fmap-change', { detail: PARTS.filter((p) => settings[p.key]).length }));
    }

    function toggle(key) {
      const { part } = parts.get(key);
      if (!current || hiddenBy(part)) return;
      save({ [key]: !current[key] });
    }

    for (const [key, { button, chip }] of parts) {
      for (const n of [button, chip].filter(Boolean)) {
        n.addEventListener('click', () => toggle(key));
        n.addEventListener('pointerenter', () => setHot(key));
        n.addEventListener('pointerleave', () => hot === key && setHot(null));
        n.addEventListener('focus', () => setHot(key));
        n.addEventListener('blur', () => hot === key && setHot(null));
      }
    }

    for (const key of CHIP_ORDER) chips.append(parts.get(key).chip);
    root.append(stage, caption, chips);
    load().then(render);
    onChange(render);
    return { count: () => PARTS.filter((p) => current?.[p.key]).length };
  }

  globalThis.JustTubeFocusMap = Object.freeze({ mount, PARTS });
})();
