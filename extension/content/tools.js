/*
 * Player tools: screenshot, A-B loop, flip, lights off, wide, picture in
 * picture, pop-up window, reverse playlist, and the Picture & sound panel
 * (volume boost and video filters).
 *
 * watch.js shows `items` as tiles in the ⚙ menu. extras.js runs them for the
 * keyboard shortcuts. Everything lasts for this tab only, except the starting
 * volume boost (setting).
 *
 * Exposes globalThis.JustTubeTools.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const html = document.documentElement;
  const REVERSE_KEY = 'justtube:reverse';

  let settings = { enabled: false };
  let attached = false;

  const player = () => document.querySelector('ytd-watch-flexy #movie_player');
  const video = () => player()?.querySelector('video.html5-main-video') ?? null;

  /** "3.28" for 208 seconds: safe in a file name. */
  const stamp = (seconds) => `${Math.floor(seconds / 60)}.${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

  // ---- Notice over the video ----

  let note = null;
  let noteTimer = 0;

  function say(text) {
    const p = player();
    if (!p) return;
    if (!note || !p.contains(note)) {
      note = kit.el('div', 'jt-bezel');
      p.append(note);
    }
    note.textContent = text;
    note.classList.add('visible');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.classList.remove('visible'), 1200);
  }

  // ---- Screenshot ----

  function screenshot() {
    const v = video();
    if (!v?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d').drawImage(v, 0, 0);
    const title = document.title.replace(/ - YouTube$/, '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'video';
    const name = `${title} (${stamp(v.currentTime)}).png`;
    canvas.toBlob((blob) => {
      if (!blob) return say(t('Screenshot failed'));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      // Also on the clipboard, where the browser allows it.
      navigator.clipboard?.write?.([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
      say(t('Screenshot saved'));
    }, 'image/png');
  }

  // ---- A-B loop ----

  let a = null;
  let b = null;

  function abLoop() {
    const v = video();
    if (!v) return;
    if (a === null) {
      a = v.currentTime;
      say(t('Loop start set'));
    } else if (b === null && v.currentTime > a + 0.5) {
      b = v.currentTime;
      v.currentTime = a;
      say(t('A-B loop on'));
    } else {
      a = b = null;
      say(t('A-B loop off'));
    }
  }

  // ---- Flip and filters ----

  const FLIPS = ['', 'x', 'y'];
  let flip = '';

  const FILTERS = [
    // key, label, css function, unit, min, max, normal
    ['brightness', 'Brightness', 'brightness', '%', 0, 200, 100],
    ['contrast', 'Contrast', 'contrast', '%', 0, 200, 100],
    ['saturation', 'Saturation', 'saturate', '%', 0, 200, 100],
    ['grayscale', 'Grayscale', 'grayscale', '%', 0, 100, 0],
    ['sepia', 'Sepia', 'sepia', '%', 0, 100, 0],
    ['invert', 'Invert', 'invert', '%', 0, 100, 0],
    ['hue', 'Hue', 'hue-rotate', 'deg', 0, 360, 0],
    ['blur', 'Blur', 'blur', 'px', 0, 10, 0],
  ];
  const filters = {};

  function applyPicture() {
    const p = player();
    if (!p) return;
    kit.setFlag(p, 'data-jt-flip-x', settings.enabled && flip === 'x');
    kit.setFlag(p, 'data-jt-flip-y', settings.enabled && flip === 'y');
    const v = video();
    if (!v) return;
    const css = FILTERS.filter(([key, , , , , , normal]) => key in filters && filters[key] !== normal)
      .map(([key, , fn, unit]) => `${fn}(${filters[key]}${unit})`)
      .join(' ');
    const want = settings.enabled ? css : '';
    // Only touches a filter this script set.
    if (want) v.style.filter = v.dataset.jtFilter = want;
    else if (v.dataset.jtFilter) {
      v.style.filter = '';
      delete v.dataset.jtFilter;
    }
  }

  function cycleFlip() {
    flip = FLIPS[(FLIPS.indexOf(flip) + 1) % FLIPS.length];
    applyPicture();
  }

  // ---- Volume boost ----

  let boost = null; // Chosen in the panel; null uses the setting.
  let audio = null;
  let gain = null;
  const sources = new WeakMap();

  const boostNow = () => (settings.enabled ? (boost ?? Number(settings.boostLevel || 100)) : 100);

  async function applyBoost() {
    const v = video();
    const level = boostNow() / 100;
    if (!v || (!gain && level === 1)) return;
    audio ??= new AudioContext();
    // A suspended context would silence the video, so it must be running
    // before the video's sound is sent through it.
    if (audio.state !== 'running') await audio.resume().catch(() => {});
    if (audio.state !== 'running') return;
    if (!gain) {
      gain = audio.createGain();
      gain.connect(audio.destination);
    }
    if (!sources.has(v)) {
      const source = audio.createMediaElementSource(v);
      source.connect(gain);
      sources.set(v, source);
    }
    gain.gain.value = level;
  }

  // ---- Picture & sound panel ----

  let panel = null;

  function slider(label, min, max, value, unit, onInput) {
    const row = kit.el('label', 'jt-tools-row');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    const out = kit.el('span', 'jt-tools-value', `${value}${unit}`);
    const fill = () => input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
    fill();
    input.addEventListener('input', () => {
      out.textContent = `${input.value}${unit}`;
      fill();
      onInput(Number(input.value));
    });
    row.append(kit.el('span', 'jt-tools-label', t(label)), input, out);
    return row;
  }

  function closePanel() {
    panel?.remove();
    panel = null;
  }

  function togglePanel() {
    const p = player();
    if (panel?.isConnected) return closePanel();
    if (!p) return;
    panel = kit.el('div', 'jt-tools-panel');
    // The player doesn't also react (pause, seek, shortcuts).
    for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'contextmenu']) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    const head = kit.el('div', 'jt-tools-head');
    const close = kit.el('button', 'jt-tools-button', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', t('Close'));
    close.addEventListener('click', closePanel);
    head.append(kit.el('span', '', t('Picture & sound')), close);
    panel.append(head);
    panel.append(
      slider('Volume boost', 100, 600, boostNow(), '%', (value) => {
        boost = value;
        applyBoost();
      }),
    );
    for (const [key, label, , unit, min, max, normal] of FILTERS) {
      panel.append(
        slider(label, min, max, filters[key] ?? normal, unit === 'deg' ? '°' : unit, (value) => {
          filters[key] = value;
          applyPicture();
        }),
      );
    }
    const reset = kit.el('button', 'jt-tools-button jt-tools-reset', t('Reset'));
    reset.type = 'button';
    reset.addEventListener('click', () => {
      for (const key of Object.keys(filters)) delete filters[key];
      boost = 100;
      applyPicture();
      applyBoost();
      closePanel();
      togglePanel();
    });
    panel.append(reset);
    p.append(panel);
  }

  // ---- Lights off ----

  let shade = null;
  let shadeFrame = 0;

  // A hole the size of the video in a very large shadow.
  function followVideo() {
    const box = player()?.getBoundingClientRect();
    if (!shade || !box) return setDim(false);
    Object.assign(shade.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    shadeFrame = requestAnimationFrame(followVideo);
  }

  function setDim(want) {
    cancelAnimationFrame(shadeFrame);
    shade?.remove();
    shade = null;
    if (!want) return;
    shade = kit.el('div', 'jt-shade');
    document.body.append(shade);
    followVideo();
  }

  // ---- Wide ----

  function setWide(want) {
    if (html.hasAttribute('data-jt-wide') === want) return;
    html.toggleAttribute('data-jt-wide', want);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  // ---- Picture in picture and pop-up ----

  function pip() {
    const v = video();
    if (!v) return;
    if (document.pictureInPictureElement) document.exitPictureInPicture();
    else v.requestPictureInPicture?.().catch(() => say(t("Picture in picture isn't available")));
  }

  function popup() {
    const v = video();
    const id = kit.watchVideoId();
    if (!v || !id) return;
    v.pause();
    window.open(`/watch?v=${id}&t=${Math.floor(v.currentTime)}s&jtpop=1`, '_blank', 'popup,width=854,height=480');
  }

  // ---- Reverse playlist ----

  let reverse = false;
  try {
    reverse = sessionStorage.getItem(REVERSE_KEY) === '1';
  } catch {
    /* Off. */
  }
  let steppedFrom = null;

  const inPlaylist = () => new URLSearchParams(location.search).has('list');

  function toggleReverse() {
    reverse = !reverse;
    try {
      if (reverse) sessionStorage.setItem(REVERSE_KEY, '1');
      else sessionStorage.removeItem(REVERSE_KEY);
    } catch {
      /* Not kept. */
    }
  }

  /** Just before the end, goes to the video above in the playlist. */
  function stepBack(v) {
    if (!reverse || !inPlaylist() || !v.duration || v.duration - v.currentTime > 0.6) return;
    const id = kit.watchVideoId();
    if (steppedFrom === id || v.closest('.ad-showing')) return;
    const current = document.querySelector('ytd-watch-flexy ytd-playlist-panel-video-renderer[selected]');
    const link = current?.previousElementSibling?.querySelector('a#wc-endpoint');
    if (!link) return;
    steppedFrom = id;
    link.click();
  }

  // ---- Tiles ----

  const items = [
    { key: 'screenshot', label: () => t('Screenshot'), path: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', run: screenshot },
    {
      key: 'abloop',
      label: () => (a !== null && b === null ? t('Set end') : t('A-B loop')),
      path: 'M17 3.5 20 6.5l-3 3M4 11V9.5a3 3 0 0 1 3-3h13M7 20.5 4 17.5l3-3M20 13v1.5a3 3 0 0 1-3 3H4',
      checked: () => a !== null,
      run: abLoop,
    },
    { key: 'flip', label: () => t('Flip'), path: 'M12 3v18M9 7 3 17h6zM15 7l6 10h-6z', checked: () => flip !== '', run: cycleFlip },
    { key: 'dim', label: () => t('Lights off'), path: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', checked: () => !!shade, run: () => setDim(!shade) },
    { key: 'wide', label: () => t('Wide'), path: 'M3 5h18v14H3zM7 10l-2 2 2 2M17 10l2 2-2 2', checked: () => html.hasAttribute('data-jt-wide'), run: () => setWide(!html.hasAttribute('data-jt-wide')) },
    { key: 'pip', label: () => t('PiP'), path: 'M3 5h18v14H3zM12 12h6v4h-6z', run: pip },
    { key: 'popup', label: () => t('Pop-up'), path: 'M14 4h6v6M20 4l-8 8M18 14v6H4V6h6', run: popup },
    { key: 'adjust', label: () => t('Adjust'), path: 'M4 7h10M18 7h2M16 5v4M4 17h4M12 17h8M10 15v4', run: togglePanel },
    { key: 'reverse', label: () => t('Reverse'), path: 'M20 12H5M11 6l-6 6 6 6', visible: inPlaylist, checked: () => reverse, run: toggleReverse },
  ];

  function run(key) {
    if (settings.enabled && video()) items.find((item) => item.key === key)?.run();
  }

  // ---- Events ----

  function onTime(e) {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !v.closest('#movie_player') || !settings.enabled) return;
    if (a !== null && b !== null && (v.currentTime >= b || v.currentTime < a - 1)) v.currentTime = a;
    stepBack(v);
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('timeupdate', onTime, true);
    document.addEventListener(
      'playing',
      (e) => {
        if (!(e.target instanceof HTMLVideoElement) || !e.target.closest('ytd-watch-flexy #movie_player')) return;
        applyPicture();
        applyBoost();
      },
      true,
    );
    // With the panel open, ⚙ closes it instead of opening the menu over it.
    window.addEventListener(
      'click',
      (e) => {
        if (!panel?.isConnected || !(e.target instanceof Element) || !e.target.closest('.ytp-settings-button')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        closePanel();
      },
      true,
    );
    // The boost setting needs a click before the browser lets sound through.
    window.addEventListener('pointerdown', () => boostNow() !== 100 && applyBoost(), true);
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !kit.typingIn(e)) {
          setDim(false);
          setWide(false);
          closePanel();
        }
      },
      true,
    );
    document.addEventListener('yt-navigate-start', () => {
      a = b = null;
      closePanel();
      setDim(false);
      if (!new URLSearchParams(location.search).has('jtpop')) setWide(false);
    });
  }

  // The pop-up window shows only the video.
  if (new URLSearchParams(location.search).has('jtpop')) setWide(true);

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled) attach();
    else {
      setDim(false);
      setWide(false);
      closePanel();
    }
    applyPicture();
    applyBoost();
  });

  globalThis.JustTubeTools = Object.freeze({ items, run });
})();
