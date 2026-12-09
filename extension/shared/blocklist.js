/*
 * The block list, used by the content scripts and the settings page. Kept in
 * storage.local (synced settings are too small for lists):
 * blocked = { words: [text], channels: [{ path, name }],
 *             videos: [{ id, title }], categories: [name] }
 *
 * Exposes globalThis.JustTubeBlocklist.
 */
(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const KEY = 'blocked';

  // YouTube's video categories, by their English names.
  const CATEGORIES = [
    'Music', 'Gaming', 'News & Politics', 'Sports', 'Entertainment', 'Comedy', 'Education', 'Science & Technology',
    'Film & Animation', 'People & Blogs', 'Autos & Vehicles', 'Howto & Style', 'Travel & Events', 'Pets & Animals',
    'Nonprofits & Activism',
  ];

  /** Lower case, with İ, I, ı and i all the same. */
  const fold = (text) => String(text).replace(/İ/g, 'i').toLowerCase().replace(/ı/g, 'i').replace(/\s+/g, ' ').trim();

  const list = (value) => (Array.isArray(value) ? value : []);

  function normalize(raw) {
    return {
      words: list(raw?.words).filter((w) => typeof w === 'string' && w.trim()),
      channels: list(raw?.channels).filter((c) => c && (typeof c.path === 'string' || typeof c.name === 'string')),
      videos: list(raw?.videos).filter((v) => v && typeof v.id === 'string'),
      categories: list(raw?.categories).filter((c) => CATEGORIES.includes(c)),
    };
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

  /** A test for "one of these words appears as a whole word", or null. */
  function matcher(words) {
    const parts = words.map(fold).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!parts.length) return null;
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}\\p{N}])`, 'u');
    return (text) => pattern.test(fold(text));
  }

  /** The same channel link, however it's written. */
  function channelKey(path) {
    try {
      return fold(decodeURIComponent(path));
    } catch {
      return fold(path);
    }
  }

  globalThis.JustTubeBlocklist = Object.freeze({ CATEGORIES, fold, normalize, load, edit, onChange, matcher, channelKey });
})();
