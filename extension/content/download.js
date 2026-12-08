/*
 * Downloads: a button beside Clip that saves the video with yt-dlp, through a
 * helper program on your computer (extension/helper), and "Download all" on a
 * playlist. clip.js uses the helper too (globalThis.JustTubeDownload). While the helper is
 * missing, the panel offers two ways to set it up: a file to open, or commands
 * to paste into PowerShell. background.js holds the downloads.
 *
 * With the button on, YouTube's own Download is hidden (download.css, and the
 * menu rows here).
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const ACTIONS = 'ytd-watch-metadata #actions ytd-menu-renderer';
  const ARROW = 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14';
  const CHOICE = 'downloadChoice';
  const LIST_ID = /^(PL|OL|UU)[\w-]{10,64}$/; // Mixes and your own private lists can't.
  const ASK_ABOVE = 10; // A longer playlist is asked about first.
  const HELPER_VERSION = 3; // helper/host.ps1's.

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  let panel = null; // { root, body, id, list } while open. id: the job's.
  const listeners = new Set(); // Told when a job changes.
  let waiting = []; // Waiting to hear whether the helper is there.
  let port = null;
  let tools = null; // The helper's answer: { type: 'check' | 'missing' | … }.
  const jobs = new Map(); // video ID → job from background.js
  let choice = { kind: 'video', quality: 'best', subs: false };
  let way = 'file'; // The setup tab shown: 'file' or 'command'.
  let command = ''; // Kept ready, so copying happens on the click itself.
  const TOOLS_COMMAND = 'winget install yt-dlp.yt-dlp';
  api.storage.local.get(CHOICE).then((data) => Object.assign(choice, data[CHOICE]), () => {});

  const on = () => settings.enabled && settings.downloadButton;
  const live = () => !!document.querySelector('ytd-watch-flexy #movie_player .ytp-time-display.ytp-live');

  // ---- background.js ----

  function send(message) {
    if (!port) {
      port = api.runtime.connect({ name: 'jt:download' });
      port.onDisconnect.addListener(() => (port = null));
      port.onMessage.addListener(receive);
    }
    port.postMessage(message);
  }

  function receive(message) {
    if (message.type === 'job') {
      if (message.state === 'cancelled') jobs.delete(message.id);
      else jobs.set(message.id, message);
      listeners.forEach((fn) => fn());
    } else if (message.type === 'setupFile') {
      saveFile(message.text);
      return;
    } else if (message.type === 'setupCommand') {
      command = message.text;
    } else {
      tools = message;
      if (message.type === 'missing' && !command) send({ cmd: 'setupCommand' });
      if (message.type !== 'installing') {
        const ready = message.type === 'check' && message.helper >= HELPER_VERSION && !!message.version && message.ffmpeg;
        waiting.forEach((resolve) => resolve(ready));
        waiting = [];
      }
    }
    render();
  }

  function saveFile(text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'JustTubePlus-setup.bat';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---- The panel ----

  function button(label, className, onClick) {
    const b = kit.el('button', className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function row(...children) {
    const el = kit.el('div', 'jt-clip-row');
    el.append(...children);
    return el;
  }

  const note = (text, error = false) => kit.el('div', error ? 'jt-clip-status error' : 'jt-clip-status', text);

  function remember(patch) {
    Object.assign(choice, patch);
    api.storage.local.set({ [CHOICE]: choice }).catch(() => {});
    render();
  }

  function segments(options, key) {
    const group = kit.el('div', 'jt-clip-seg');
    group.setAttribute('role', 'group');
    for (const [value, label] of options) {
      const b = button(label, '', () => remember({ [key]: value }));
      b.setAttribute('aria-pressed', String(choice[key] === value));
      group.append(b);
    }
    return group;
  }

  function check() {
    if (tools?.type !== 'missing') tools = null;
    send({ cmd: 'check' });
    render();
  }

  function install() {
    tools = { type: 'installing' };
    send({ cmd: 'setup' });
    render();
  }

  function start() {
    const { id, list } = panel;
    const title = list?.title ?? document.querySelector('ytd-watch-flexy ytd-watch-metadata h1')?.textContent.trim();
    send({ cmd: 'download', title, ...(list ? { list: list.id } : { video: id }), ...choice });
  }

  /** Asks before a long playlist. */
  function confirmStart() {
    const { list } = panel;
    if (!list || (list.count && list.count <= ASK_ABOVE)) return start();
    const text = list.count ? t('$1 videos will be downloaded. Continue?', list.count) : t('The whole playlist will be downloaded. Continue?');
    const no = button(t('Cancel'), 'jt-clip-pill jt-download-end', render);
    const yes = button(t('Download'), 'jt-clip-save', () => {
      start();
      render();
    });
    panel.body.replaceChildren(row(note(text), no, yes));
  }

  /** The choices, then Download. */
  function choices() {
    const subs = document.createElement('input');
    subs.type = 'checkbox';
    subs.checked = choice.subs;
    subs.addEventListener('change', () => remember({ subs: subs.checked }));
    const subsLabel = kit.el('label', 'jt-download-subs');
    subsLabel.append(subs, kit.el('span', '', t('Also download subtitles')));
    const picks = [segments([['video', t('Video (MP4)')], ['audio', t('Audio only (MP3)')]], 'kind')];
    if (choice.kind === 'video') picks.push(segments([['best', t('Best')], ['1080', '1080p'], ['720', '720p'], ['480', '480p']], 'quality'));
    const go = button(panel.list ? t('Download all') : t('Download'), 'jt-clip-save', confirmStart);
    return [row(...picks), row(subsLabel, go)];
  }

  function progress(job) {
    if (job.state === 'queued') {
      const leave = button(t('Cancel'), 'jt-clip-pill jt-download-end', () => send({ cmd: 'cancel', id: job.id }));
      return [row(note(t('Waiting in line…')), leave)];
    }
    const bar = kit.el('div', 'jt-clip-progress');
    bar.style.setProperty('--done', `${job.percent}%`);
    const text = job.subtitles
      ? t('Getting subtitles…')
      : job.total
        ? t('Video $1 of $2 · $3%', job.index, job.total, Math.round(job.percent))
        : job.speed
          ? t('$1% · $2 · $3 left', Math.round(job.percent), job.speed, job.eta)
          : t('Starting…');
    const cancel = button(t('Cancel'), 'jt-clip-pill jt-download-end', () => send({ cmd: 'cancel', id: job.id }));
    return [bar, row(note(text), cancel)];
  }

  function copy(text, b) {
    navigator.clipboard.writeText(text).then(
      () => {
        b.textContent = t('Copied');
        setTimeout(() => (b.textContent = t('Copy')), 1500);
      },
      () => (b.textContent = t("Couldn't copy")),
    );
  }

  /** A command with its Copy button. `shown` stands in for a long one. */
  function code(text, shown = text) {
    const box = kit.el('div', 'jt-download-code');
    const b = button(t('Copy'), 'jt-clip-pill', () => copy(text, b));
    b.disabled = !text;
    box.append(kit.el('code', '', shown), b);
    return box;
  }

  function step(number, title, ...children) {
    const el = kit.el('div', 'jt-download-step');
    const body = kit.el('div');
    body.append(kit.el('strong', '', title), ...children);
    el.append(kit.el('span', '', String(number)), body);
    return el;
  }

  function fileSteps() {
    const get = button(t('Download setup file'), 'jt-clip-save jt-download-start', () => send({ cmd: 'setupFile' }));
    return [
      step(1, t('Download the setup file'), row(get)),
      step(2, t('Open JustTubePlus-setup.bat'), note(t('If the browser warns, choose Keep. If Windows warns, choose More info, then Run anyway. It also installs missing tools.'))),
    ];
  }

  function commandSteps() {
    const link = kit.el('a', '', 'github.com/yt-dlp/yt-dlp');
    link.href = 'https://github.com/yt-dlp/yt-dlp#installation';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const help = note(t('No winget? Get "App Installer" from the Microsoft Store. To download by hand:') + ' ');
    help.append(link);
    return [
      note(t('Open PowerShell from the Start menu. Copy a command, right-click to paste, press Enter.')),
      step(1, t('Install the tools (yt-dlp, ffmpeg)'), code(TOOLS_COMMAND), help),
      step(2, t('Connect the tools to the extension'), code(command, '& { … JustTubePlus … }'), note(t('The command is long; Copy takes all of it.'))),
    ];
  }

  function missing() {
    const tabs = kit.el('div', 'jt-clip-seg');
    tabs.setAttribute('role', 'group');
    for (const [value, label] of [['file', t('Setup file (easy)')], ['command', t('With commands')]]) {
      const b = button(label, '', () => {
        way = value;
        render();
      });
      b.setAttribute('aria-pressed', String(way === value));
      tabs.append(b);
    }
    return [
      note(tools?.type === 'check' ? t('The helper needs an update. Set it up once more.') : t('One-time setup, for Windows.')),
      row(tabs),
      ...(way === 'file' ? fileSteps() : commandSteps()),
      row(button(t('Check setup'), 'jt-clip-save', check)),
    ];
  }

  function content(id) {
    const job = jobs.get(id);
    if (job?.state === 'running' || job?.state === 'queued') return progress(job);
    if (!tools) return [note(t('Checking…'))];
    if (tools.type === 'missing' || job?.code === 'missing') return missing();
    if (tools.type === 'installing') return [note(t('Installing… this can take a few minutes.'))];
    if (tools.type === 'error') return [note(t("The helper didn't answer."), true), row(button(t('Check again'), 'jt-clip-pill', check))];
    if ((tools.helper ?? 1) < HELPER_VERSION) {
      if (!command) send({ cmd: 'setupCommand' });
      return missing();
    }
    if (!tools.version || !tools.ffmpeg) {
      return [note(t('The helper is missing yt-dlp or ffmpeg.')), row(button(t('Install'), 'jt-clip-save jt-download-start', install))];
    }
    const parts = choices();
    if (job?.state === 'done') {
      if (job.list) parts.push(note(job.failed ? t('Saved $1 videos, $2 failed.', job.count, job.failed) : t('Saved $1 videos to Downloads.', job.count)));
      else parts.push(note(job.already ? t('Already downloaded: $1', job.file) : t('Saved to Downloads: $1', job.file)));
      if (job.subtitles === false) parts.push(note(t('No Turkish or English subtitles.')));
    } else if (job?.state === 'error') {
      parts.push(note(t('Download failed. $1', job.detail ?? ''), true), row(button(t('Update the tools'), 'jt-clip-pill', install)));
    } else {
      parts.push(note(t('Download only what you have the right to.')));
    }
    return parts;
  }

  function render() {
    if (!panel) return;
    panel.body.replaceChildren(...content(panel.id));
  }

  /** `list`: { id, title, count } for a playlist; else the video being watched. */
  function openPanel(place, list) {
    const id = list ? `list:${list.id}` : kit.watchVideoId();
    if (!id) return;
    document.dispatchEvent(new CustomEvent('justtube:panel', { detail: 'download' }));
    const root = kit.el('div', 'jt-clip-panel jt-download-panel');
    const head = kit.el('div', 'jt-clip-head');
    const close = button('✕', 'jt-clip-pill', closePanel);
    close.setAttribute('aria-label', t('Close'));
    head.append(kit.el('span', '', list ? list.title || t('Download all') : t('Download')), close);
    const body = kit.el('div');
    root.append(head, body);
    panel = { root, body, id, list };
    place(root);
    check();
  }

  function openForVideo() {
    const metadata = document.querySelector('ytd-watch-flexy ytd-watch-metadata');
    if (metadata) openPanel((root) => metadata.before(root));
  }

  function closePanel() {
    panel?.root.remove();
    panel = null;
  }

  // ---- The button, and YouTube's menu rows ----

  const shown = (selector) => [...document.querySelectorAll(selector)].find((el) => el.getBoundingClientRect().width);

  /** "Download all" on a playlist's page, and on the list beside a video. */
  function syncList() {
    const id = new URLSearchParams(location.search).get('list') ?? '';
    const onPage = location.pathname === '/playlist';
    let anchor = null;
    if (on() && LIST_ID.test(id)) {
      if (onPage) anchor = shown('ytd-browse yt-page-header-view-model yt-flexible-actions-view-model');
      else if (location.pathname === '/watch') anchor = document.querySelector('ytd-watch-flexy ytd-playlist-panel-renderer #playlist-actions');
    }
    let own = document.querySelector('.jt-download-list');
    if (own && own.parentElement !== anchor) {
      own.remove();
      own = null;
    }
    if (!anchor || own) return;
    own = button(t('Download all'), 'jt-clip-pill jt-download-list', () => {
      if (panel?.root.isConnected) return closePanel();
      const box = own.closest('ytd-playlist-panel-renderer');
      // innerText: the panel also holds a hidden second copy.
      const counted = box
        ? box.querySelector('.index-message-wrapper')?.innerText.match(/[/]\s*([\d.,]+)/)
        : document.querySelector('ytd-browse yt-page-header-view-model yt-content-metadata-view-model')?.innerText.match(/([\d.,]+)\s*videos?\b/i);
      const title = box ? box.querySelector('#header-description')?.innerText.split('\n')[0] : shown('ytd-browse yt-page-header-view-model h1')?.innerText;
      const list = { id, title: title?.trim(), count: counted ? Number(counted[1].replace(/[.,]/g, '')) : 0 };
      openPanel((root) => (box ? box.querySelector('#header-contents').after(root) : own.parentElement.after(root)), list);
    });
    anchor.append(own);
  }

  function sync() {
    queued = false;
    syncList();
    const menu = location.pathname === '/watch' ? document.querySelector(ACTIONS) : null;
    let own = document.querySelector('.jt-download-button');
    if (!on() || !menu || live()) {
      own?.remove();
      return;
    }
    if (!own) {
      own = button('', 'jt-download-button', () => (panel?.root.isConnected ? closePanel() : openForVideo()));
      own.append(kit.svg([ARROW], { size: 24, pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
    }
    own.title = t('Download');
    own.setAttribute('aria-label', t('Download'));
    // The ⋮ button's own classes, like Clip's.
    const more = menu.querySelector(':scope > #button-shape button');
    const classes = `jt-download-button ${more?.className ?? ''}`.trim();
    if (own.className !== classes) own.className = classes;
    // After Clip, or where it would be.
    const after = menu.querySelector(':scope > .jt-clip-button') ?? menu.querySelector(':scope > #top-level-buttons-computed');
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

  /** "Download" rows in an open menu. Newer menus have nothing else to match. */
  function hideMenuRows() {
    const list = kit.openMenuList();
    for (const item of list?.children ?? []) {
      if (/^(download|indir)$/i.test((item.textContent || '').trim())) item.hidden = true;
    }
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
    document.addEventListener(
      'click',
      () => {
        if (on()) for (const wait of [50, 250, 700]) setTimeout(hideMenuRows, wait);
      },
      true,
    );
    document.addEventListener('justtube:panel', (e) => e.detail !== 'download' && closePanel());
    document.addEventListener('yt-navigate-start', closePanel);
    document.addEventListener('yt-navigate-finish', schedule);
  }

  // For the button on thumbnails (marks.js) and quick clips (clip.js).
  globalThis.JustTubeDownload = Object.freeze({
    start: (video, title) => send({ cmd: 'download', video, title, ...choice }),
    state: (id) => jobs.get(id)?.state ?? null,
    job: (id) => jobs.get(id) ?? null,
    cancel: (id) => send({ cmd: 'cancel', id }),
    onChange: (fn) => listeners.add(fn),
    /** Is the helper there and up to date? */
    ready: () =>
      new Promise((resolve) => {
        waiting.push(resolve);
        send({ cmd: 'check' });
      }),
    /** Saves a part of a video. Returns the job's ID, as background.js makes it. */
    clip({ video, title, start, end, fit, kind }) {
      send({ cmd: 'download', video, title, kind, quality: 'best', subs: false, clip: { start, end, fit } });
      return `${video}@${start}-${end}${fit ? '-fit' : ''}-${kind}`;
    },
  });

  kit.onSettings((next) => {
    settings = next;
    if (on()) attach();
    else closePanel();
    schedule();
  });
})();
