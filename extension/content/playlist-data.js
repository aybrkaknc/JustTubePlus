/*
 * Reads and changes a playlist with YouTube's own requests (JustTubeApi), for
 * the playlist window (playlists.js).
 *
 * A list comes in pages, as playlistVideoRenderer rows or, for Liked videos,
 * as lockup view models; both are read here.
 *
 * Exposes globalThis.JustTubePlaylistData.
 */
(() => {
  'use strict';

  // Without it YouTube leaves deleted and private videos out of the list.
  const WITH_UNAVAILABLE = 'wgYCCAA%3D';
  const PRIVACY = ['PRIVATE', 'PUBLIC', 'UNLISTED']; // By YouTube's own numbers.
  const BATCH = 50; // Actions per request.

  const post = (path, body) => globalThis.JustTubeApi.post(path, body);

  /** Every value under `key`, anywhere in `node`, in page order. */
  function all(node, key, out = []) {
    if (node && typeof node === 'object') {
      if (key in node) out.push(node[key]);
      for (const value of Object.values(node)) all(value, key, out);
    }
    return out;
  }

  const textOf = (t) => t?.simpleText ?? t?.content ?? t?.runs?.map((r) => r.text).join('') ?? '';
  const clockToSeconds = (text) => (/^\d+(:\d\d)+$/.test(text) ? text.split(':').reduce((sum, n) => sum * 60 + Number(n), 0) : null);

  function fromRow(row) {
    const byline = row.shortBylineText?.runs?.[0];
    return {
      id: row.videoId,
      setId: row.setVideoId,
      title: textOf(row.title),
      channel: byline?.text ?? '',
      channelPath: byline?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl ?? '',
      seconds: Number(row.lengthSeconds) || null,
      length: textOf(row.lengthText),
      playable: !!row.isPlayable,
      percent: all(row.thumbnailOverlays, 'percentDurationWatched')[0] ?? 0,
    };
  }

  function fromLockup(card) {
    const meta = card.metadata?.lockupMetadataViewModel;
    const channel = all(meta?.metadata, 'metadataParts')[0]?.[0]?.text;
    const length = all(card.contentImage, 'thumbnailBadgeViewModel').map((b) => b.text).find((text) => clockToSeconds(text) !== null) ?? '';
    return {
      id: card.contentId,
      setId: null,
      title: meta?.title?.content ?? '',
      channel: channel?.content ?? '',
      channelPath: all(channel, 'canonicalBaseUrl')[0] ?? '',
      seconds: clockToSeconds(length),
      length,
      playable: true,
      percent: all(card.contentImage, 'startPercent')[0] ?? 0,
    };
  }

  /** The videos and the next page's token in a part of an answer. */
  function parse(node) {
    const rows = all(node, 'playlistVideoRenderer');
    const videos = rows.length ? rows.map(fromRow) : all(node, 'lockupViewModel').filter((c) => c.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO').map(fromLockup);
    const next = [...all(node, 'continuationItemRenderer'), ...all(node, 'continuationItemViewModel')][0];
    return { videos, token: next ? all(next, 'token')[0] ?? null : null };
  }

  /**
   * Reads list `id`. `onPage(list)` is told after every page; returning false
   * stops. The list: { id, title, privacy, order, orderName, canSort, editable,
   * canReorder, videos, done }.
   */
  async function read(id, onPage = () => true) {
    const answer = await post('browse', { browseId: `VL${id}`, params: WITH_UNAVAILABLE });
    const sections = all(answer.contents, 'sectionListRenderer')[0];
    if (!sections) throw new Error('playlist not readable');
    const holder = all(sections, 'playlistVideoListRenderer')[0];
    const privacy = all(answer, 'privacyDropdownItemRenderer').find((p) => p.isSelected);
    const sorts = all(answer, 'sortFilterSubMenuRenderer')[0]?.subMenuItems ?? [];
    const selected = sorts.findIndex((s) => s.selected);
    const list = {
      id,
      title: answer.metadata?.playlistMetadataRenderer?.title ?? textOf(answer.header?.playlistHeaderRenderer?.title),
      privacy: privacy ? PRIVACY[privacy.int32Value] ?? null : null,
      order: selected,
      orderName: textOf(sorts[selected]?.title) || (sorts[selected]?.title ?? ''),
      canSort: selected >= 0,
      editable: !!holder?.isEditable,
      canReorder: !!holder?.canReorder,
      videos: [],
      done: false,
    };
    let page = parse(holder ?? sections);
    // The token may sit beside the list, not in it.
    page.token ??= parse(sections).token;
    for (;;) {
      list.videos.push(...page.videos);
      list.done = !page.token;
      if (onPage(list) === false || list.done) return list;
      const next = await post('browse', { continuation: page.token });
      page = parse(all(next, 'continuationItems'));
      if (!page.videos.length) page.token = null;
    }
  }

  async function edit(playlistId, actions) {
    for (let i = 0; i < actions.length; i += BATCH) {
      const result = await post('browse/edit_playlist', { playlistId, actions: actions.slice(i, i + BATCH) });
      if (result.status !== 'STATUS_SUCCEEDED') throw new Error(result.status ?? 'edit failed');
    }
  }

  /** `progress(done)` is told after each like taken back. */
  async function remove(listId, videos, progress) {
    // Liked videos is not an ordinary list: removing is taking the like back.
    if (listId === 'LL') {
      let done = 0;
      for (const video of videos) {
        await post('like/removelike', { target: { videoId: video.id } });
        progress?.(++done);
      }
      return;
    }
    await edit(listId, videos.map((v) => ({ action: 'ACTION_REMOVE_VIDEO', setVideoId: v.setId })));
  }

  /** Puts `video` after `before`, or first when there is none. */
  const move = (listId, video, before) => edit(listId, [{ action: 'ACTION_MOVE_VIDEO_AFTER', setVideoId: video.setId, ...(before ? { movedSetVideoIdPredecessor: before.setId } : {}) }]);
  const rename = (listId, name) => edit(listId, [{ action: 'ACTION_SET_PLAYLIST_NAME', playlistName: name }]);
  const setPrivacy = (listId, privacy) => edit(listId, [{ action: 'ACTION_SET_PLAYLIST_PRIVACY', playlistPrivacy: privacy }]);
  /** 0 manual, 1 newest added first, 2 oldest added first. YouTube keeps it on the list. */
  const setOrder = (listId, order) => edit(listId, [{ action: 'ACTION_SET_PLAYLIST_VIDEO_ORDER', playlistVideoOrder: order }]);

  /** The lists a video can be moved to: [{ id, title }]. */
  async function targets(videoId) {
    const answer = await post('playlist/get_add_to_playlist', { videoIds: [videoId], excludeWatchLater: false });
    return all(answer, 'playlistAddToOptionRenderer').map((o) => ({ id: o.playlistId, title: textOf(o.title) }));
  }

  /** Adds the videos list `id` doesn't have yet (YouTube would add them twice). */
  async function add(id, videos) {
    const there = new Set((await read(id)).videos.map((v) => v.id));
    const missing = [...new Set(videos.map((v) => v.id))].filter((v) => !there.has(v));
    await edit(id, missing.map((v) => ({ action: 'ACTION_ADD_VIDEO', addedVideoId: v })));
    return missing.length;
  }

  globalThis.JustTubePlaylistData = Object.freeze({ read, remove, move, rename, setPrivacy, setOrder, targets, add });
})();
