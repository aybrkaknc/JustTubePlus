/*
 * The first comments of a video, for the Glance window (glance.js), asked with
 * YouTube's own requests (JustTubeApi). The first request finds where the
 * comments are, the second one reads them. For a notification's comment YouTube
 * is asked for the video's link to it, and puts that comment first. A comment of your own is posted only
 * when you press Send, and a vote only when you press its button.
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

  async function read(videoId, linked) {
    const api = globalThis.JustTubeApi;
    let params;
    if (linked) {
      const url = `https://www.youtube.com/watch?v=${videoId}&lc=${linked}`;
      params = (await api.post('navigation/resolve_url', { url })).endpoint?.watchEndpoint?.params;
    }
    const watch = await api.post('next', { videoId, ...(params && { params }) });
    const section = all(watch, 'itemSectionRenderer').find((s) => s.sectionIdentifier === 'comment-item-section');
    const token = all(section, 'token')[0];
    if (!token) return { list: [], params: null }; // Turned off.
    const answer = await api.post('next', { continuation: token });
    const keyed = (name) => new Map(all(answer.frameworkUpdates, name).map((c) => [c.key, c]));
    const byKey = keyed('commentEntityPayload');
    const buttons = keyed('engagementToolbarSurfaceEntityPayload');
    const states = keyed('engagementToolbarStateEntityPayload');
    // The threads give the order; replies are not among them.
    const threads = all(answer.onResponseReceivedEndpoints, 'commentThreadRenderer');
    // A linked reply comes with its thread, under the comment it answers.
    const reply = linked?.includes('.') ? all(threads[0], 'commentViewModel').find((v) => v.commentId === linked) : null;
    const rows = threads.slice(0, SHOWN);
    if (reply) rows.splice(1, 0, reply);
    const list = rows
      .map((thread) => ({ thread, c: byKey.get(all(thread, 'commentKey')[0]) }))
      .filter((found) => found.c)
      .map(({ thread, c }) => {
        const surface = buttons.get(all(thread, 'toolbarSurfaceKey')[0]);
        const state = states.get(all(thread, 'toolbarStateKey')[0])?.likeState ?? '';
        // What YouTube's own buttons send; missing when you are signed out.
        const action = (name) => all(surface?.[`${name}Command`], 'performCommentActionEndpoint')[0]?.action ?? null;
        return {
          linked: !!linked && c.properties?.commentId === linked,
          reply: thread === reply,
          author: c.author?.displayName ?? '',
          avatar: c.author?.avatarThumbnailUrl ?? '',
          time: c.properties?.publishedTime ?? '',
          text: c.properties?.content?.content ?? '',
          likes: (c.toolbar?.likeCountNotliked ?? '').trim(),
          likesLiked: (c.toolbar?.likeCountLiked ?? '').trim(),
          vote: state.endsWith('_LIKED') ? 'like' : state.endsWith('_DISLIKED') ? 'dislike' : '',
          actions: { like: action('like'), unlike: action('unlike'), dislike: action('dislike'), undislike: action('undislike') },
        };
      });
    // What YouTube wants back with a comment; missing when you can't write one.
    // `me`: your own picture, the one beside YouTube's comment box.
    const me = all(answer, 'commentSimpleboxRenderer')[0]?.authorThumbnail?.thumbnails?.at(-1)?.url ?? '';
    return { list, params: all(answer, 'createCommentParams')[0] ?? null, me };
  }

  /** { list: [{ author, avatar, time, text, likes, vote, actions, linked, reply }], params, me }. A failed read is asked again next time. */
  function get(videoId, linked) {
    const key = linked ? `${videoId} ${linked}` : videoId;
    let found = cache.get(key);
    if (!found) {
      if (cache.size >= KEPT) cache.delete(cache.keys().next().value);
      found = read(videoId, linked);
      cache.set(key, found);
      found.catch(() => cache.delete(key));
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
    for (const key of cache.keys()) if (key.startsWith(videoId)) cache.delete(key); // Read again next time, with the new one.
  }

  /** Likes or dislikes a comment of the list as you; the same one again takes it back. */
  async function vote(comment, kind) {
    const next = comment.vote === kind ? '' : kind;
    const action = comment.actions[next || `un${comment.vote}`];
    if (!action) throw new Error('no vote');
    const answer = await globalThis.JustTubeApi.post('comment/perform_comment_action', { actions: [action] });
    const status = all(answer, 'status')[0];
    if (status !== 'STATUS_SUCCEEDED') throw new Error(status ?? 'not voted');
    comment.vote = next;
  }

  globalThis.JustTubeGlanceComments = Object.freeze({ get, add, vote });
})();
