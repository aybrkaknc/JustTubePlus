/*
 * Downloads: a button beside Clip that saves the video with yt-dlp, through a
 * helper program on your computer (extension/helper). While the helper is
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
  const HELPER_VERSION = 2; // helper/host.ps1's.

  let settings = { enabled: false };
  let observer = null;
  let queued = false;
  let panel = null; // { root, body, id } while open.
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
    } else if (message.type === 'setupFile') {
      saveFile(message.text);
      return;
    } else if (message.type === 'setupCommand') {
      command = message.text;
    } else {
      tools = message;
      if (message.type === 'missing' && !command) send({ cmd: 'setupCommand' });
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

  /** The choices, then Download. */
  function choices(id) {
    const subs = document.createElement('input');
    subs.type = 'checkbox';
    subs.checked = choice.subs;
    subs.addEventListener('change', () => remember({ subs: subs.checked }));
    const subsLabel = kit.el('label', 'jt-download-subs');
    subsLabel.append(subs, kit.el('span', '', t('Also download subtitles')));
    const picks = [segments([['video', t('Video (MP4)')], ['audio', t('Audio only (MP3)')]], 'kind')];
    if (choice.kind === 'video') picks.push(segments([['best', t('Best')], ['1080', '1080p'], ['720', '720p'], ['480', '480p']], 'quality'));
    const title = document.querySelector('ytd-watch-flexy ytd-watch-metadata h1')?.textContent.trim();
    const start = button(t('Download'), 'jt-clip-save', () => send({ cmd: 'download', id, title, ...choice }));
    return [row(...picks), row(subsLabel, start)];
  }

  function progress(job) {
    if (job.state === 'queued') {
      const leave = button(t('Cancel'), 'jt-clip-pill jt-download-end', () => send({ cmd: 'cancel', id: job.id }));
      return [row(note(t('Waiting in line…')), leave)];
    }
    const bar = kit.el('div', 'jt-clip-progress');
    bar.style.setProperty('--done', `${job.percent}%`);
    const text = job.subtitles ? t('Getting subtitles…') : job.speed ? t('$1% · $2 · $3 left', Math.round(job.percent), job.speed, job.eta) : t('Starting…');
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
    const parts = choices(id);
    if (job?.state === 'done') {
      parts.push(note(job.already ? t('Already downloaded: $1', job.file) : t('Saved to Downloads: $1', job.file)));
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

  function openPanel() {
    const metadata = document.querySelector('ytd-watch-flexy ytd-watch-metadata');
    const id = kit.watchVideoId();
    if (!metadata || !id) return;
    document.dispatchEvent(new CustomEvent('justtube:panel', { detail: 'download' }));
    const root = kit.el('div', 'jt-clip-panel jt-download-panel');
    const head = kit.el('div', 'jt-clip-head');
    const close = button('✕', 'jt-clip-pill', closePanel);
    close.setAttribute('aria-label', t('Close'));
    head.append(kit.el('span', '', t('Download')), close);
    const body = kit.el('div');
    root.append(head, body);
    panel = { root, body, id };
    metadata.before(root);
    check();
  }

  function closePanel() {
    panel?.root.remove();
    panel = null;
  }

  // ---- The button, and YouTube's menu rows ----

  function sync() {
    queued = false;
    const menu = location.pathname === '/watch' ? document.querySelector(ACTIONS) : null;
    let own = document.querySelector('.jt-download-button');
    if (!on() || !menu || live()) {
      own?.remove();
      return;
    }
    if (!own) {
      own = button('', 'jt-download-button', () => (panel?.root.isConnected ? closePanel() : openPanel()));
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

  // For the button on thumbnails (marks.js).
  globalThis.JustTubeDownload = Object.freeze({
    start: (id, title) => send({ cmd: 'download', id, title, ...choice }),
    state: (id) => jobs.get(id)?.state ?? null,
  });

  kit.onSettings((next) => {
    settings = next;
    if (on()) attach();
    else closePanel();
    schedule();
  });
})();
