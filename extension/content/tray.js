/*
 * The download card in the bottom-left corner: what is downloading, waiting,
 * finished or failed, wherever it was started (a video's menu, a thumbnail or
 * the player). It opens by itself when a download starts, can be made into a
 * small pill, and stays while you browse. The downloads themselves are held by
 * background.js (globalThis.JustTubeDownload here).
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const downloads = globalThis.JustTubeDownload;
  const { t } = globalThis.JustTubeI18n;

  const ICONS = {
    download: ['M12 4v11', 'M7.5 10.5 12 15l4.5-4.5', 'M5 20h14'],
    clock: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 8v4l3 2'],
    done: ['M4.5 12.5l5 5 10-11'],
    error: ['M12 4 21 20H3z', 'M12 10v4', 'M12 17v.5'],
    minus: ['M5 12h14'],
    close: ['M6 6l12 12', 'M18 6 6 18'],
  };
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const icon = (name, size = 16) => kit.svg(ICONS[name], { size, pathAttrs: LINE });

  let settings = { enabled: false };
  let root = null;
  let mini = false;
  const rows = new Map(); // job ID → { el, state, bar, text }
  const dismissed = new Set(); // Finished ones you closed: ID and start time.
  const seenActive = new Set();

  const active = (job) => job.state === 'queued' || job.state === 'running';
  const stamp = (job) => `${job.id}:${job.at}`;

  function button(className, label, ...content) {
    const b = kit.el('button', className);
    b.type = 'button';
    if (label) {
      b.title = label;
      b.setAttribute('aria-label', label);
    }
    b.append(...content);
    return b;
  }

  function statusOf(job) {
    if (job.state === 'queued') return t('Waiting in line…');
    if (job.state === 'done') return `${t('Finished')} · ${job.kind === 'audio' ? 'MP3' : 'MP4'}`;
    if (job.state === 'error') {
      if (job.code === 'missing' || job.code === 'tools') return t('Open the video and press Download to set up.');
      return job.detail ? t('Download failed. $1', job.detail).trim() : t('Download failed. $1', '').trim();
    }
    if (job.subtitles) return t('Getting subtitles…');
    if (job.total) return t('Video $1 of $2 · $3%', job.index, job.total, Math.round(job.percent));
    if (job.speed) return t('$1% · $2 · $3 left', Math.round(job.percent), job.speed, job.eta);
    return t('Starting…');
  }

  /** A row for a job in its current state. */
  function build(job) {
    const el = kit.el('div', 'jt-tray-item');
    el.dataset.state = job.state;
    const badge = kit.el('span', 'jt-tray-icon');
    badge.append(icon(job.state === 'queued' ? 'clock' : job.state === 'done' ? 'done' : job.state === 'error' ? 'error' : 'download'));
    const main = kit.el('div', 'jt-tray-main');
    const title = kit.el('div', 'jt-tray-name', job.title || job.video || job.id);
    title.title = title.textContent;
    const bar = job.state === 'running' ? kit.el('div', 'jt-tray-bar') : null;
    bar?.append(kit.el('i'));
    const text = kit.el('div', 'jt-tray-status');
    main.append(title, ...(bar ? [bar] : []), text);
    let action = null;
    if (active(job)) {
      action = button('jt-tray-ib', t('Cancel'), icon('close'));
      action.addEventListener('click', () => downloads.cancel(job.id));
    } else if (job.state === 'done' && job.file) {
      action = button('jt-tray-btn', '', kit.el('span', '', t('Show in folder')));
      action.addEventListener('click', () => downloads.reveal(job.id));
    } else if (job.state === 'error') {
      action = button('jt-tray-btn', '', kit.el('span', '', t('Try again')));
      action.addEventListener('click', () => downloads.retry(job.id));
    }
    el.append(badge, main, ...(action ? [action] : []));
    return { el, state: job.state, bar, text };
  }

  function update(row, job) {
    const text = statusOf(job);
    if (row.text.textContent !== text) row.text.textContent = text;
    if (row.bar) row.bar.firstChild.style.width = `${job.percent ?? 0}%`;
  }

  function mount() {
    const card = kit.el('div', 'jt-tray-card');
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', t('Downloads'));
    const head = kit.el('div', 'jt-tray-head');
    const count = kit.el('span', 'jt-tray-count');
    const min = button('jt-tray-ib', t('Minimize'), icon('minus'));
    const close = button('jt-tray-ib', t('Close'), icon('close'));
    head.append(kit.el('h2', '', t('Downloads')), count, kit.el('span', 'jt-tray-space'), min, close);
    const list = kit.el('div', 'jt-tray-list');
    card.append(head, list);
    const pill = button('jt-tray-pill', t('Downloads'));
    const ring = kit.el('span', 'jt-tray-ring');
    const inner = kit.el('b');
    inner.append(icon('download', 14));
    ring.append(inner);
    const label = kit.el('span');
    pill.append(ring, label);
    min.addEventListener('click', () => {
      mini = true;
      render();
    });
    // Closing puts away what's finished; what's still going stays as the pill.
    close.addEventListener('click', () => {
      for (const job of downloads.jobs()) if (!active(job)) dismissed.add(stamp(job));
      mini = true;
      render();
    });
    pill.addEventListener('click', () => {
      mini = false;
      render();
    });
    const el = kit.el('div', 'jt-tray');
    // For tray.css: not over a full-screen video. A :has() on the page's root is costly.
    document.addEventListener('fullscreenchange', () => document.documentElement.toggleAttribute('data-jt-full', !!document.fullscreenElement));
    el.append(card, pill);
    return { el, card, pill, list, count, ring, label };
  }

  function render() {
    const jobs = settings.enabled ? downloads.jobs().filter((job) => !dismissed.has(stamp(job))) : [];
    for (const job of jobs) {
      // A new download opens the card.
      if (active(job) && !seenActive.has(stamp(job))) {
        seenActive.add(stamp(job));
        mini = false;
      }
    }
    // Finished ones from before this page aren't brought up.
    const shown = jobs.filter((job) => seenActive.has(stamp(job)));
    if (!shown.length) {
      root?.el.remove();
      root = null;
      rows.clear();
      return;
    }
    root ??= mount();
    if (!root.el.isConnected) document.body.append(root.el);

    for (const [id, row] of rows) {
      if (!shown.some((job) => job.id === id)) {
        row.el.remove();
        rows.delete(id);
      }
    }
    for (const job of shown) {
      let row = rows.get(job.id);
      if (!row || row.state !== job.state) {
        const next = build(job);
        if (row) row.el.replaceWith(next.el);
        else root.list.append(next.el);
        row = next;
        rows.set(job.id, row);
      }
      update(row, job);
    }

    const running = shown.filter(active);
    const percent = running.length ? Math.round(running.reduce((sum, job) => sum + (job.percent ?? 0), 0) / running.length) : 100;
    root.count.textContent = t('$1 downloads', String(shown.length));
    root.label.textContent = `${t('$1 downloads', String(shown.length))} · ${percent}%`;
    root.ring.style.setProperty('--done', String(percent));
    root.card.hidden = mini;
    root.pill.hidden = !mini;
  }

  downloads.onChange(render);
  kit.onSettings((next) => {
    const first = !settings.enabled && next.enabled;
    settings = next;
    render();
    // Downloads still going from before this page was loaded.
    if (first) {
      api.storage.local.get('downloads').then(
        ({ downloads: list = [] }) => list.some(active) && downloads.connect(),
        () => {},
      );
    }
  });
})();
