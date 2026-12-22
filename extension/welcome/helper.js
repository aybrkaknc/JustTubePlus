/*
 * The download helper on the "Downloads and clips" page: is it there, and how
 * to set it up. Talks to background.js through the same port as
 * content/download.js (jt:download).
 */
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const { t } = globalThis.JustTubeI18n;
  const HELPER_VERSION = 3; // helper/host.ps1's.
  const $ = (id) => document.getElementById(id);

  let port = null;
  let state = 'checking'; // checking | ready | update | missing | error

  function send(message) {
    if (!port) {
      port = api.runtime.connect({ name: 'jt:download' });
      port.onDisconnect.addListener(() => (port = null));
      port.onMessage.addListener(receive);
    }
    port.postMessage(message);
  }

  function saveFile(text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'JustTubePlus-setup.bat';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function receive(message) {
    if (message.type === 'setupFile') return saveFile(message.text);
    if (message.type === 'check') state = message.helper >= HELPER_VERSION && message.version && message.ffmpeg ? 'ready' : 'update';
    else if (message.type === 'missing') state = 'missing';
    else if (message.type === 'error') state = 'error';
    else return;
    render();
    document.dispatchEvent(new CustomEvent('wizard:helper', { detail: state }));
  }

  function render() {
    const status = $('helper-status');
    if (!status) return;
    const text = {
      checking: t('Checking…'),
      ready: t('The helper is ready.'),
      update: t('The helper needs an update. Set it up once more.'),
      missing: t('Not set up yet. You can skip this and do it later.'),
      error: t("Couldn't reach the helper."),
    }[state];
    status.textContent = text;
    status.dataset.state = state;
    // Ready: a clear badge, and only a small way to check again.
    const ready = state === 'ready';
    $('helper-card').dataset.state = state;
    $('helper-ready').hidden = !ready;
    status.hidden = ready;
    $('helper-file').hidden = ready;
    $('helper-check').hidden = ready;
    $('helper-again').hidden = !ready;
    const steps = $('helper-steps');
    steps.hidden = state === 'ready' || state === 'checking';
    if (!steps.hidden && !steps.firstChild) {
      const list = document.createElement('ol');
      for (const line of [
        t('Download the setup file.'),
        t('Open JustTubePlus-setup.bat. If the browser warns, choose Keep. If Windows warns, choose More info, then Run anyway.'),
        t('Press Check.'),
      ]) {
        const li = document.createElement('li');
        li.textContent = line;
        list.append(li);
      }
      steps.append(list);
    }
  }

  const windows = () => /Win/i.test(navigator.userAgentData?.platform ?? navigator.platform ?? '');

  globalThis.JustTubeHelper = Object.freeze({
    windows,
    state: () => state,
    check() {
      state = 'checking';
      render();
      send({ cmd: 'check' });
    },
  });

  if (!windows()) return;
  document.addEventListener('DOMContentLoaded', () => {
    $('helper-file')?.addEventListener('click', () => send({ cmd: 'setupFile' }));
    $('helper-check')?.addEventListener('click', () => globalThis.JustTubeHelper.check());
    $('helper-again')?.addEventListener('click', () => globalThis.JustTubeHelper.check());
    render();
    globalThis.JustTubeHelper.check();
  });
})();
