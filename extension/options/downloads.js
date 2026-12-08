/*
 * The downloads list on the settings page: what's running, waiting and done.
 * background.js keeps it and does the work.
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const { t } = globalThis.JustTubeI18n;
  const list = document.getElementById('download-list');
  const live = new Map(); // video ID → progress, from background.js
  let saved = [];
  let port = null;

  function send(message) {
    if (!port) {
      port = api.runtime.connect({ name: 'jt:download' });
      port.onDisconnect.addListener(() => (port = null));
      port.onMessage.addListener((msg) => {
        if (msg.type !== 'job') return;
        if (msg.state === 'running') live.set(msg.id, msg);
        else live.delete(msg.id);
        render();
      });
    }
    if (message) port.postMessage(message);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(text, message) {
    const b = el('button', 'text-button', text);
    b.type = 'button';
    b.addEventListener('click', () => send(message));
    return b;
  }

  function stateText(entry) {
    const job = live.get(entry.id);
    if (entry.state === 'queued') return t('Waiting in line…');
    if (entry.state === 'running') {
      if (job?.stage === 'compress') return t('Fitting into 10 MB… $1%', Math.round(job.percent));
      if (job?.total) return t('Video $1 of $2 · $3%', job.index, job.total, Math.round(job.percent));
      if (job?.speed) return t('$1% · $2 · $3 left', Math.round(job.percent), job.speed, job.eta);
      return entry.clip ? t('Preparing the clip…') : t('Starting…');
    }
    if (entry.state === 'done' && entry.list) return entry.failed ? t('Saved $1 videos, $2 failed.', entry.count, entry.failed) : t('Saved $1 videos to Downloads.', entry.count);
    if (entry.state === 'done') return entry.already ? t('Already downloaded: $1', entry.file) : t('Saved to Downloads: $1', entry.file);
    if (entry.code === 'stopped') return t('Stopped: the browser was closed.');
    return t('Download failed. $1', entry.detail ?? '');
  }

  function render() {
    list.replaceChildren(
      ...saved.map((entry) => {
        const row = el('li');
        const text = el('div');
        text.append(el('strong', '', entry.title || entry.file || entry.id), el('span', entry.state === 'error' ? 'error' : '', stateText(entry)));
        if (entry.state === 'running') {
          const bar = el('i');
          bar.style.setProperty('--done', `${live.get(entry.id)?.percent ?? 0}%`);
          text.append(bar);
        }
        row.append(text);
        if (entry.state === 'running' || entry.state === 'queued') row.append(button(t('Cancel'), { cmd: 'cancel', id: entry.id }));
        else if (entry.state === 'done' && entry.file) row.append(button(t('Show in folder'), { cmd: 'reveal', file: entry.file }));
        return row;
      }),
    );
    document.getElementById('no-downloads').hidden = saved.length > 0;
  }

  const read = () =>
    api.storage.local.get('downloads').then(({ downloads = [] }) => {
      saved = downloads;
      // The progress of what's running comes over the port.
      if (saved.some((entry) => entry.state === 'running')) send();
      render();
    });

  document.getElementById('clear-downloads').addEventListener('click', () => send({ cmd: 'clear' }));
  api.storage.onChanged.addListener((changes, area) => area === 'local' && changes.downloads && read());
  read();
})();
