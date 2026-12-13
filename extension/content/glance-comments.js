/*
 * The first comments of a video, for the Glance window (glance.js), asked with
 * YouTube's own requests (JustTubeApi). The first request finds where the
 * comments are, the second one reads them. A comment of your own is posted only
 * when you press Send.
 *
 * Exposes globalThis.JustTubeGlanceComments.
 */
(() => {
  'use strict';

  const SHOWN = 10;
  const KEPT = 50; // Videos whose comments are remembered.
  const cache = new Map(); // video ID → promise of its comments

  /** Every value under `key`, anywhere in `node`, in page order. */
  function all(node, key, out = []) {
    if (node && typeof node === 'object') {
      if (key in node) out.push(node[key]);
      for (const value of Object.values(node)) all(value, key, out);
    }
    return out;
  }

  async function read(videoId) {
    const api = globalThis.JustTubeApi;
    const watch = await api.post('next', { videoId });
    const section = all(watch, 'itemSectionRenderer').find((s) => s.sectionIdentifier === 'comment-item-section');
    const token = all(section, 'token')[0];
    if (!token) return { list: [], params: null }; // Turned off.
    const answer = await api.post('next', { continuation: token });
    const byKey = new Map(all(answer.frameworkUpdates, 'commentEntityPayload').map((c) => [c.key, c]));
    // The threads give the order; replies are not among them.
    const list = all(answer.onResponseReceivedEndpoints, 'commentThreadRenderer')
      .map((thread) => byKey.get(all(thread, 'commentKey')[0]))
      .filter(Boolean)
      .slice(0, SHOWN)
      .map((c) => ({
        author: c.author?.displayName ?? '',
        avatar: c.author?.avatarThumbnailUrl ?? '',
        time: c.properties?.publishedTime ?? '',
        text: c.properties?.content?.content ?? '',
        likes: (c.toolbar?.likeCountNotliked ?? '').trim(),
      }));
    // What YouTube wants back with a comment; missing when you can't write one.
    return { list, params: all(answer, 'createCommentParams')[0] ?? null };
  }

  /** { list: [{ author, avatar, time, text, likes }], params }. A failed read is asked again next time. */
  function get(videoId) {
    let found = cache.get(videoId);
    if (!found) {
      if (cache.size >= KEPT) cache.delete(cache.keys().next().value);
      found = read(videoId);
      cache.set(videoId, found);
      found.catch(() => cache.delete(videoId));
    }
    return found;
  }

  /** Posts `text` under the video, as you. Throws when YouTube doesn't take it. */
  async function add(videoId, text) {
    const { params } = await get(videoId);
    if (!params) throw new Error('comments closed');
    const answer = await globalThis.JustTubeApi.post('comment/create_comment', { commentText: text, createCommentParams: params });
    const status = answer.actionResult?.status ?? all(answer, 'status')[0];
    if (status !== 'STATUS_SUCCEEDED') throw new Error(status ?? 'not posted');
    cache.delete(videoId); // Read again next time, with the new one.
  }

  globalThis.JustTubeGlanceComments = Object.freeze({ get, add });
})();
