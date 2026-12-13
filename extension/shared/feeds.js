/*
 * Your own feeds, used by the content script and the settings page. Kept in
 * storage.local (synced settings are too small for lists):
 * feeds = { list: [{ id, name, channels: [{ path, name }], seen?: [video ID] }] }
 * The list's order is the order of the bar. `seen` holds the newest videos of
 * the feed when you last opened it, for the new-video dot.
 *
 * Exposes globalThis.JustTubeFeedStore.
 */
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const KEY = 'feeds';
  const MAX_FEEDS = 30;
  const MAX_CHANNELS = 1000;
  const MAX_NAME = 40;
  const MAX_SEEN = 10;

  const list = (value) => (Array.isArray(value) ? value : []);
  const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

  function normalize(raw) {
    const ids = new Set();
    const feeds = [];
    for (const feed of list(raw?.list)) {
      const id = text(feed?.id, 40);
      const name = text(feed?.name, MAX_NAME);
      if (!id || !name || ids.has(id) || feeds.length >= MAX_FEEDS) continue;
      ids.add(id);
      const channels = list(feed.channels)
        .filter((c) => c && typeof c.path === 'string' && c.path)
        .slice(0, MAX_CHANNELS)
        .map((c) => ({ path: c.path, name: text(c.name, 200) || c.path }));
      const out = { id, name, channels };
      if (Array.isArray(feed.seen)) out.seen = feed.seen.filter((v) => typeof v === 'string').slice(0, MAX_SEEN);
      feeds.push(out);
    }
    return { list: feeds };
  }

  async function load() {
    try {
      return normalize((await api.storage.local.get(KEY))[KEY]);
    } catch {
      return normalize(null);
    }
  }

  // Changes run one after another, so quick clicks don't undo each other.
  let writes = Promise.resolve();

  /** `change(data)` edits the list in place; it's then saved. */
  function edit(change) {
    const run = writes.then(async () => {
      const data = await load();
      change(data);
      await api.storage.local.set({ [KEY]: normalize(data) });
    });
    writes = run.catch(() => {});
    return run;
  }

  function onChange(fn) {
    api.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[KEY]) fn(normalize(changes[KEY].newValue));
    });
  }

  const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  globalThis.JustTubeFeedStore = Object.freeze({ load, edit, onChange, normalize, newId, MAX_FEEDS, MAX_NAME, MAX_SEEN });
})();
