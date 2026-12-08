/*
 * Clips: saves a part of the video as a file, recorded in the browser.
 *
 * A Clip button beside Like opens a panel under the video. Saving plays the
 * chosen part once at normal speed while MediaRecorder records it, then the
 * file goes to Downloads. Nothing is sent anywhere and nothing else needs to
 * be installed.
 *
 * With the download helper set up (download.js), yt-dlp saves the part instead:
 * no waiting for it to play, and no length limit except to fit 10 MB.
 *
 * The recording stops if an ad starts, the video is skipped, or you leave the
 * page. While it runs, <html data-jt-recording> tells playback.js not to
 * block it.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const html = document.documentElement;
  const MAX_SECONDS = 180;
  const FIT_BYTES = 10e6;
  const AUDIO_BITS = 128000;
  const ACTIONS = 'ytd-watch-metadata #actions ytd-menu-renderer';
  const SCISSORS = 'M6 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8.2 7.3 20 17M8.2 16.7 20 7';

  // The first type the browser can record is used.
  const TYPES = {
    video: ['video/mp4;codecs=avc3.640028,mp4a.40.2', 'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'],
    audio: ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'],
  };

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  let panel = null; // The open panel's parts, or null.
  let recording = null; // { stop(error) } while recording.
  let quick = false; // The helper saves the part, instead of recording it.
  let start = 0;
  let end = 30;
  let format = 'video';
  let fit = false;

  const video = () => document.querySelector('ytd-watch-flexy video.html5-main-video');
  const player = () => document.querySelector('ytd-watch-flexy #movie_player');
  const on = () => settings.enabled && settings.clipButton;

  function canClip() {
    const v = video();
    return !!v?.captureStream && !!window.MediaRecorder && Number.isFinite(v.duration) && v.duration > 1 && !player()?.querySelector('.ytp-time-display.ytp-live');
  }

  /** 208 → "3:28", 3725 → "1:02:05". */
  function clock(seconds) {
    const s = Math.floor(seconds);
    const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
    if (!parts[0]) parts.shift();
    return parts.map((n, i) => (i ? String(n).padStart(2, '0') : String(n))).join(':');
  }

  /** "3:28", "1:02:05" or "208" → seconds, or null. */
  function seconds(text) {
    const parts = text.trim().replace(',', '.').split(':');
    if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
    return parts.reduce((total, p) => total * 60 + Number(p), 0);
  }

  // ---- The panel ----

  function button(label, className, onClick) {
    const b = kit.el('button', className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function choice(options, current, onPick) {
    const group = kit.el('div', 'jt-clip-seg');
    group.setAttribute('role', 'group');
    for (const [value, label] of options) {
      const b = button(label, '', () => {
        onPick(value);
        for (const other of group.children) other.setAttribute('aria-pressed', String(other === b));
      });
      b.setAttribute('aria-pressed', String(value === current));
      group.append(b);
    }
    return group;
  }

  function slider(label, onInput) {
    const input = document.createElement('input');
    input.type = 'range';
    input.step = '0.1';
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => onInput(Number(input.value)));
    return input;
  }

  function timeField(label, onValue, onNow) {
    const wrap = kit.el('div', 'jt-clip-time');
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.size = 8;
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => onValue(seconds(input.value)));
    // The player's keys don't act while typing here.
    input.addEventListener('keydown', (e) => e.stopPropagation());
    wrap.append(kit.el('span', '', label), input, button(t('Now'), 'jt-clip-pill', onNow));
    return { wrap, input };
  }

  // Recording is in real time, and 10 MB only holds so much.
  const limit = () => (quick && !(fit && format === 'video') ? Infinity : MAX_SECONDS);

  /** Keeps the range inside the video and at most limit() long. */
  function setRange(from, to, moved) {
    const v = video();
    if (!v) return;
    const length = v.duration;
    start = Math.min(Math.max(from ?? start, 0), length - 1);
    end = Math.min(Math.max(to ?? end, 1), length);
    if (moved === 'start') {
      if (end <= start) end = Math.min(start + 1, length);
      if (end - start > limit()) end = start + limit();
    } else {
      if (start >= end) start = Math.max(end - 1, 0);
      if (end - start > limit()) start = end - limit();
    }
    render();
  }

  /** Shows the chosen moment in the video while a handle moves. */
  function preview(time) {
    const v = video();
    if (!v || recording) return;
    v.pause();
    v.currentTime = time;
  }

  function render() {
    const v = video();
    if (!panel || !v) return;
    const length = v.duration;
    for (const [input, value] of [[panel.from, start], [panel.to, end]]) {
      input.max = String(length);
      input.value = String(value);
    }
    panel.track.style.setProperty('--from', `${(start / length) * 100}%`);
    panel.track.style.setProperty('--to', `${(end / length) * 100}%`);
    panel.startField.value = clock(start);
    panel.endField.value = clock(end);
    panel.save.textContent = quick ? t('Download clip ($1 s)', Math.round(end - start)) : t('Save clip ($1 s)', Math.round(end - start));
  }

  function say(text, error = false) {
    if (!panel) return;
    panel.status.textContent = text;
    panel.status.classList.toggle('error', error);
  }

  function openPanel() {
    const metadata = document.querySelector('ytd-watch-flexy ytd-watch-metadata');
    const v = video();
    if (!metadata || !v || !canClip()) return;
    document.dispatchEvent(new CustomEvent('justtube:panel', { detail: 'clip' }));
    const root = kit.el('div', 'jt-clip-panel');
    const head = kit.el('div', 'jt-clip-head');
    const close = button('✕', 'jt-clip-pill', closePanel);
    close.setAttribute('aria-label', t('Close'));
    head.append(kit.el('span', '', t('Clip')), close);

    const track = kit.el('div', 'jt-clip-track');
    const from = slider(t('Start'), (value) => {
      setRange(value, null, 'start');
      preview(start);
    });
    const to = slider(t('End'), (value) => {
      setRange(null, value, 'end');
      preview(end);
    });
    track.append(from, to);

    const startTime = timeField(t('Start'), (value) => setRange(value, null, 'start'), () => setRange(v.currentTime, null, 'start'));
    const endTime = timeField(t('End'), (value) => setRange(null, value, 'end'), () => setRange(null, v.currentTime, 'end'));
    const times = kit.el('div', 'jt-clip-row');
    times.append(startTime.wrap, endTime.wrap);

    const lengths = kit.el('div', 'jt-clip-seg');
    for (const n of [15, 30, 60]) lengths.append(button(t('$1 sec', n), '', () => setRange(start, start + n, 'start')));

    const save = button('', 'jt-clip-save', () => (quick ? saveWithHelper() : record()));
    const cancel = button(t('Cancel'), 'jt-clip-pill', () => (quick ? globalThis.JustTubeDownload.cancel(panel.job) : recording?.stop(t('Cancelled.'))));
    cancel.hidden = true;
    const actions = kit.el('div', 'jt-clip-row');
    actions.append(
      lengths,
      choice([['video', t('Video')], ['audio', t('Audio only')]], format, (value) => {
        format = value;
        setRange(null, null, 'start');
      }),
      choice([[false, t('Full quality')], [true, t('Fit 10 MB')]], fit, (value) => {
        fit = value;
        setRange(null, null, 'start');
      }),
      cancel,
      save,
    );

    const progress = kit.el('div', 'jt-clip-progress');
    progress.hidden = true;
    const status = kit.el('div', 'jt-clip-status');
    status.setAttribute('role', 'status');

    root.append(head, track, times, actions, progress, status);
    panel = { root, track, from, to, startField: startTime.input, endField: endTime.input, save, cancel, progress, status };
    metadata.before(root);
    start = Math.max(0, Math.min(v.currentTime, v.duration - 1));
    setRange(start, start + 30, 'start');
    say(t('Up to 3 minutes. Saving plays that part once.'));

    quick = false;
    const mine = panel;
    if (!settings.downloadButton) return;
    globalThis.JustTubeDownload?.ready().then((ready) => {
      if (panel !== mine || recording || !ready) return;
      quick = true;
      say(t('Saved with yt-dlp, without playing it.'));
      render();
    });
  }

  // ---- Saving with the helper ----

  function saveWithHelper() {
    const id = kit.watchVideoId();
    if (!id) return;
    const title = document.querySelector('ytd-watch-flexy ytd-watch-metadata h1')?.textContent.trim();
    const round = (n) => Math.round(n * 10) / 10;
    panel.job = globalThis.JustTubeDownload.clip({ video: id, title, start: round(start), end: round(end), fit: fit && format === 'video', kind: format });
    say(t('Preparing the clip…'));
    panel.save.disabled = true;
    panel.cancel.hidden = false;
  }

  /** Shows how the helper is getting on with this panel's clip. */
  function showJob() {
    if (!quick || !panel?.job) return;
    const job = globalThis.JustTubeDownload.job(panel.job);
    const going = job?.state === 'queued' || job?.state === 'running';
    panel.save.disabled = going;
    panel.cancel.hidden = !going;
    panel.progress.hidden = !(going && job.stage === 'compress');
    panel.progress.style.setProperty('--done', `${job?.percent ?? 0}%`);
    if (!job) say(t('Cancelled.'));
    else if (job.state === 'queued') say(t('Waiting in line…'));
    else if (going) say(job.stage === 'compress' ? t('Fitting into 10 MB… $1%', Math.round(job.percent)) : t('Preparing the clip…'));
    else if (job.state === 'done') say(job.already ? t('Already downloaded: $1', job.file) : t('Saved to Downloads: $1', job.file));
    else say(t('Download failed. $1', job.detail ?? ''), true);
    if (!going) panel.job = null;
  }

  function closePanel() {
    recording?.stop(t('Cancelled.'));
    panel?.root.remove();
    panel = null;
  }

  // ---- Recording ----

  function busy(want) {
    if (!panel) return;
    panel.root.classList.toggle('recording', want);
    panel.save.disabled = want;
    panel.cancel.hidden = !want;
    panel.progress.hidden = !want;
    for (const input of panel.root.querySelectorAll('input, .jt-clip-seg button, .jt-clip-time button')) input.disabled = want;
  }

  const once = (node, type, ms) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(type)), ms);
      node.addEventListener(
        type,
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });

  /**
   * The video's sound at 48 kHz. captureStream gives the sound device's own
   * rate, and the AAC encoder refuses high ones (192 kHz), which stops the
   * recorder with nothing.
   */
  async function resampled(tracks) {
    if (!tracks.length) return { tracks, close: () => {} };
    const context = new AudioContext({ sampleRate: 48000 });
    await context.resume();
    const out = context.createMediaStreamDestination();
    context.createMediaStreamSource(new MediaStream(tracks)).connect(out);
    return { tracks: out.stream.getAudioTracks(), close: () => context.close() };
  }

  function fileName(extension) {
    const title = document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'clip';
    const stamp = (s) => clock(s).replace(/:/g, '.');
    return `${title} (${stamp(start)}-${stamp(end)}).${extension}`;
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function videoBits(v, length) {
    const full = v.videoHeight >= 1080 ? 8e6 : v.videoHeight >= 720 ? 5e6 : 2.5e6;
    if (!fit) return full;
    // Room is left for the audio and the file's own overhead.
    return Math.max(150000, Math.min(full, Math.floor((FIT_BYTES * 8 * 0.88) / length - AUDIO_BITS)));
  }

  async function record() {
    const v = video();
    const p = player();
    if (!v || !p || recording) return;
    if (p.classList.contains('ad-showing')) return say(t('Wait for the ad to end.'), true);

    const before = { time: v.currentTime, paused: v.paused, rate: v.playbackRate, loop: v.loop };
    const from = start;
    const to = end;
    const length = to - from;
    let done = false;
    let recorder = null;
    let sound = null;
    let timer = 0;
    const listeners = new AbortController();

    const cleanup = () => {
      done = true;
      clearInterval(timer);
      listeners.abort();
      html.removeAttribute('data-jt-recording');
      sound?.close();
      sound = null;
      recording = null;
      busy(false);
    };
    const restore = () => {
      if (!v.isConnected) return;
      v.loop = before.loop;
      v.playbackRate = before.rate;
      v.currentTime = before.time;
      if (before.paused) v.pause();
    };

    recording = {
      stop(error) {
        if (done) return;
        cleanup();
        if (recorder && recorder.state !== 'inactive') {
          recorder.ondataavailable = recorder.onstop = null;
          recorder.stop();
        }
        restore();
        say(error, true);
      },
    };
    busy(true);
    html.setAttribute('data-jt-recording', '');

    try {
      say(t('Getting ready…'));
      v.pause();
      v.loop = false;
      v.playbackRate = 1;
      const seeked = once(v, 'seeked', 15000);
      v.currentTime = from;
      await seeked;
      if (done) return;
      const playing = once(v, 'playing', 15000);
      await v.play();
      await playing;
      if (done) return;

      const stream = v.captureStream();
      sound = await resampled(stream.getAudioTracks());
      if (done) return sound.close();
      const tracks = format === 'audio' ? sound.tracks : [...stream.getVideoTracks(), ...sound.tracks];
      const type = TYPES[format].find((x) => MediaRecorder.isTypeSupported(x));
      if (!tracks.length || !type) throw new Error('nothing to record');
      recorder = new MediaRecorder(new MediaStream(tracks), {
        mimeType: type,
        videoBitsPerSecond: videoBits(v, length),
        audioBitsPerSecond: AUDIO_BITS,
      });
      const chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onerror = () => recording?.stop(t("This video can't be recorded."));
      recorder.onstop = () => {
        // Stopped by itself: the encoder gave up.
        if (!done) return recording?.stop(t("This video can't be recorded."));
        const blob = new Blob(chunks, { type: type.split(';')[0] });
        if (!blob.size) return say(t("This video can't be recorded."), true);
        const extension = type.startsWith('audio/mp4') ? 'm4a' : type.includes('mp4') ? 'mp4' : 'webm';
        download(blob, fileName(extension));
        say(t('Saved to Downloads ($1 MB).', (blob.size / 1e6).toFixed(1)));
      };

      const listen = (name, fn) => v.addEventListener(name, fn, { signal: listeners.signal });
      // Buffering and pausing aren't recorded.
      listen('waiting', () => recorder.state === 'recording' && recorder.pause());
      listen('pause', () => !v.ended && recorder.state === 'recording' && recorder.pause());
      listen('playing', () => recorder.state === 'paused' && recorder.resume());
      listen('seeking', () => recording?.stop(t('Stopped: the video was skipped.')));
      listen('emptied', () => recording?.stop(t('Stopped: the video changed.')));

      const finish = () => {
        if (done) return;
        cleanup();
        recorder.stop();
        restore();
      };
      listen('ended', finish);
      const check = () => {
        if (done) return;
        if (p.classList.contains('ad-showing')) return recording?.stop(t('Stopped: an ad started.'));
        const at = Math.max(0, v.currentTime - from);
        panel?.progress.style.setProperty('--done', `${Math.min(100, (at / length) * 100)}%`);
        say(t('Recording… $1 / $2 s. Keep this tab open.', Math.min(Math.floor(at), Math.round(length)), Math.round(length)));
        if (v.currentTime >= to) finish();
      };
      listen('timeupdate', check);
      timer = setInterval(check, 100);
      recorder.start(1000);
      check();
    } catch (err) {
      console.warn('[JustTube] clip failed', err);
      recording?.stop(t("This video can't be recorded."));
    }
  }

  // ---- The button ----

  function sync() {
    queued = false;
    const menu = location.pathname === '/watch' ? document.querySelector(ACTIONS) : null;
    let own = document.querySelector('.jt-clip-button');
    const wanted = on() && menu && canClip();
    if (!wanted) {
      own?.remove();
      return;
    }
    if (!own) {
      own = button('', 'jt-clip-button', () => (panel?.root.isConnected ? closePanel() : openPanel()));
      own.append(kit.svg([SCISSORS], { size: 24, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' } }));
    }
    own.title = t('Clip');
    own.setAttribute('aria-label', t('Clip'));
    // The ⋮ button's own classes, so shape, size and colour follow YouTube's.
    const more = menu.querySelector(':scope > #button-shape button');
    const classes = `jt-clip-button ${more?.className ?? ''}`.trim();
    if (own.className !== classes) own.className = classes;
    // A direct child of the menu, so watch.js doesn't move it into ⋮.
    const after = menu.querySelector(':scope > #top-level-buttons-computed');
    if (own.parentElement !== menu || (after && own.previousElementSibling !== after)) {
      if (after) after.after(own);
      else menu.prepend(own);
    }
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 300);
  }

  function attach() {
    if (observer) return;
    globalThis.JustTubeDownload?.onChange(showJob);
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    document.addEventListener('loadedmetadata', schedule, true);
    document.addEventListener('durationchange', schedule, true);
    document.addEventListener('yt-navigate-start', closePanel);
    // Only one panel under the video.
    document.addEventListener('justtube:panel', (e) => e.detail !== 'clip' && closePanel());
    document.addEventListener('yt-navigate-finish', schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (on()) attach();
    else closePanel();
    schedule();
  });
})();
