/*
 * "Reset recommendations": a button on Home, left of the topic filters. It can
 * delete your YouTube watch history, your search history and this extension's
 * own history. Deleting is permanent, so:
 * - nothing is ticked to start with,
 * - there are two steps before anything happens,
 * - it only uses the "clear all" action YouTube itself offers on the History
 *   page. If that isn't found, nothing is deleted and YouTube's page is opened.
 *
 * Exposes globalThis.JustTubeReset = { findClearToken } (reads only).
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const LABELS = { watch: /^clear all watch history$/i, search: /^clear all search history$/i };
  const PAGES = { watch: '/feed/history', search: 'https://myactivity.google.com/product/youtube' };
  const ACTIVITY = 'https://myactivity.google.com/product/youtube';

  let settings = { enabled: false };
  let observer = null;
  let queued = false;

  // ---- Finding YouTube's own "clear all" ----

  const textOf = (node) => node?.simpleText ?? node?.runs?.map((r) => r.text).join('') ?? node?.content ?? '';

  /** Every object inside `value`. */
  function* objects(value) {
    if (!value || typeof value !== 'object') return;
    yield value;
    for (const child of Object.values(value)) yield* objects(child);
  }

  function find(value, key) {
    for (const node of objects(value)) if (node[key]) return node[key];
    return null;
  }

  /**
   * The token of the confirm button in the dialog opened by the button labelled
   * `label`, or null. Only that exact button counts.
   */
  function findClearToken(page, label) {
    for (const node of objects(page)) {
      if (!label.test(textOf(node.text).trim() || textOf(node.title).trim())) continue;
      const dialog = find(node, 'confirmDialogRenderer');
      const token = dialog && find(dialog.confirmButton ?? dialog.confirmEndpoint, 'feedbackToken');
      if (typeof token === 'string') return token;
    }
    return null;
  }

  /**
   * Whether YouTube answered for a signed-in account. Signed-out visitors get
   * "clear all" buttons too, which would clear something else and report
   * success.
   */
  function signedInAnswer(page) {
    const params = page?.responseContext?.serviceTrackingParams?.flatMap((s) => s.params ?? []) ?? [];
    return params.some((p) => p.key === 'logged_in' && p.value === '1');
  }

  globalThis.JustTubeReset = Object.freeze({ findClearToken, signedInAnswer, LABELS });

  /** Deletes one kind of history. Throws if YouTube didn't say it did. */
  async function clearOnYouTube(kind) {
    const english = { client: { clientName: 'WEB', clientVersion: '2.20260101.00.00', hl: 'en', gl: 'US' } };
    const page = await globalThis.JustTubeApi.post('browse', { context: english, browseId: 'FEhistory' });
    if (!signedInAnswer(page)) throw new Error('YouTube does not see a signed-in account');
    const token = findClearToken(page, LABELS[kind]);
    if (!token) throw new Error('clear action not found');
    const result = await globalThis.JustTubeApi.post('feedback', { context: english, feedbackTokens: [token] });
    if (!result.feedbackResponses?.every((r) => r.isProcessed)) throw new Error('not processed');
  }

  // ---- The panel ----

  function button(text, className, onClick) {
    const b = kit.el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function open() {
    const dialog = kit.el('dialog', 'jt-dialog');
    const close = () => dialog.remove();
    dialog.addEventListener('cancel', close);
    document.body.append(dialog);

    const choices = [
      ['watch', t('YouTube watch history')],
      ['search', t('YouTube search history')],
      ['local', t("JustTubePlus's watch history (watched marks, resume)")],
    ];
    const picked = new Set();

    function first() {
      const next = button(t('Continue'), 'jt-dialog-danger', second);
      next.disabled = true;
      const boxes = choices.map(([kind, label]) => {
        const row = kit.el('label', 'jt-dialog-check');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.addEventListener('change', () => {
          if (box.checked) picked.add(kind);
          else picked.delete(kind);
          next.disabled = !picked.size;
        });
        box.checked = picked.has(kind);
        row.append(box, kit.el('span', '', label));
        return row;
      });
      const activity = kit.el('a', '', t('Delete "Not interested" feedback in Google My Activity'));
      activity.href = ACTIVITY;
      activity.target = '_blank';
      activity.rel = 'noopener';
      const cancel = button(t('Cancel'), '', close);
      const row = kit.el('div', 'jt-dialog-buttons');
      row.append(cancel, next);
      dialog.replaceChildren(
        kit.el('h2', '', t('Reset recommendations')),
        kit.el('p', '', t('YouTube builds your Home page from your history. Deleting it affects every device signed in to your account and cannot be undone.')),
        ...boxes,
        activity,
        row,
      );
      cancel.focus();
    }

    function second() {
      const list = kit.el('ul');
      for (const [kind, label] of choices) if (picked.has(kind)) list.append(kit.el('li', '', label));
      const back = button(t('Back'), '', first);
      const go = button(t('Yes, delete permanently'), 'jt-dialog-danger', run);
      const row = kit.el('div', 'jt-dialog-buttons');
      row.append(back, go);
      dialog.replaceChildren(kit.el('h2', '', t('Delete for good?')), list, kit.el('p', '', t('This cannot be undone.')), row);
      back.focus();
    }

    async function run() {
      dialog.replaceChildren(kit.el('p', '', t('Deleting…')));
      const results = [];
      for (const [kind, label] of choices) {
        if (!picked.has(kind)) continue;
        try {
          if (kind === 'local') await api.storage.local.remove('history');
          else await clearOnYouTube(kind);
          results.push([kind, label, true]);
        } catch (err) {
          console.warn('[JustTube] could not clear', kind, err);
          results.push([kind, label, false]);
        }
      }
      const lines = results.map(([kind, label, ok]) => {
        const line = kit.el('p', '', ok ? t('Deleted: $1', label) : t('Not deleted: $1', label));
        if (!ok && PAGES[kind]) {
          const a = kit.el('a', '', t('Delete it on this page'));
          a.href = PAGES[kind];
          a.target = '_blank';
          a.rel = 'noopener';
          line.append(' ', a);
        }
        return line;
      });
      const row = kit.el('div', 'jt-dialog-buttons');
      row.append(button(t('Close'), '', () => {
        close();
        if (results.some(([, , ok]) => ok)) location.reload();
      }));
      dialog.replaceChildren(...lines, row);
    }

    first();
    dialog.showModal();
  }

  // ---- The button on Home ----

  function sync() {
    queued = false;
    let own = document.querySelector('.jt-reset-button');
    const home = document.querySelector('ytd-browse[page-subtype="home"]:not([hidden])');
    const grid = home?.querySelector('ytd-rich-grid-renderer');
    if (!settings.enabled || !settings.resetButton || !grid || !globalThis.JustTubeApi.signedIn()) {
      own?.remove();
      return;
    }
    own ??= button(t('Reset recommendations'), 'jt-reset-button', open);
    // Left of the topic filters, or on its own when they're hidden.
    const chips = grid.querySelector('ytd-feed-filter-chip-bar-renderer #chips-content');
    const target = chips?.offsetWidth ? chips : grid;
    if (own.parentElement !== target) target.prepend(own);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 400);
  }

  kit.onSettings((next) => {
    settings = next;
    if (next.enabled && !observer) {
      observer = new MutationObserver(schedule);
      kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true }));
      document.addEventListener('yt-navigate-finish', schedule);
    }
    schedule();
  });
})();
