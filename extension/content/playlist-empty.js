/*
 * "Remove all": takes every video off one of your lists, for the playlist
 * window (playlists.js) and the Watch later page (watch-later.js).
 *
 * It asks first, then hides the videos at once and waits: for UNDO_S seconds a
 * message offers Undo, and only after that is anything sent to YouTube. In
 * Liked videos it takes the likes back, one request each, and counts them. The
 * message belongs to the page, so closing the window or going to another page
 * doesn't shorten the wait. Closing the tab in that time removes nothing.
 *
 * Both sides are told with "justtube:playlist-changed" ({ list, ids, removed,
 * emptied }).
 *
 * Exposes globalThis.JustTubePlaylistEmpty.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;

  const UNDO_S = 10;
  const taken = new Map(); // list ID → its videos taken out here and not sent yet.
  let dialog = null; // { root, no } while the question is up.
  let lastFocus = null;
  let message = null;

  const data = () => globalThis.JustTubePlaylistData;
  const LIKED = 'LL';
  // Liked videos has no set IDs, only the video's own.
  const keyOf = (video) => video.setId ?? video.id;

  function button(label, className, onClick) {
    const b = kit.el('button', className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // ---- The question ----

  function closeDialog() {
    dialog?.root.remove();
    dialog = null;
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
  }

  /** Asks, then empties the list `id`. `videos`: all it holds now. */
  function ask(id, title, videos) {
    if (!videos.length || taken.has(id)) return;
    closeDialog();
    lastFocus = document.activeElement;
    const root = kit.el('div', 'jt-pl jt-pl-over');
    const cover = kit.el('div', 'jt-pl-ask');
    const box = kit.el('div', 'jt-pl-box');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const liked = id === LIKED;
    const text = kit.el('p', '', liked ? t('Remove your like from all $1 videos?', videos.length) : t('Remove all $1 videos from "$2"?', videos.length, title));
    box.setAttribute('aria-label', text.textContent);
    const row = kit.el('div', 'jt-pl-actions');
    const no = button(t('Cancel'), 'jt-pl-btn', closeDialog);
    row.append(no, button(liked ? t('Remove $1 likes', videos.length) : t('Remove $1 videos', videos.length), 'jt-pl-btn jt-pl-yes', () => {
      closeDialog();
      empty(id, videos);
    }));
    const note = liked
      ? t('The likes are taken back one by one. You can undo for 10 seconds, not after that. Keep this tab open until it finishes.')
      : t('The list stays, its videos are taken out. You can undo for 10 seconds, not after that. Closing the tab before then cancels it.');
    box.append(text, kit.el('small', '', note), row);
    cover.append(box);
    root.append(cover);
    cover.addEventListener('click', (e) => e.target === cover && closeDialog());
    document.body.append(root);
    dialog = { root, no };
    no.focus();
  }

  // Added when the page starts, so it comes before the playlist window's keys.
  window.addEventListener('keydown', (e) => {
    if (!dialog) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') closeDialog();
    else if (e.key === 'Tab') {
      const stops = [...dialog.root.querySelectorAll('button')];
      stops[(stops.indexOf(document.activeElement) + 1) % stops.length].focus();
    } else return;
    e.preventDefault();
  }, true);

  // ---- The wait, then YouTube ----

  const tell = (list, videos, removed) => document.dispatchEvent(new CustomEvent('justtube:playlist-changed', { detail: { list, ids: videos.map((v) => v.id), removed, emptied: true } }));

  /** Shows a message at the bottom of the page, in place of the last one. */
  function show(text, undo) {
    message?.remove();
    const box = kit.el('div', 'jt-wl-toast jt-pl-emptied');
    box.setAttribute('role', 'status');
    const words = kit.el('span', '', text);
    box.append(words);
    if (undo) box.append(button(t('Undo'), 'jt-wl-undo', undo));
    document.body.append(box);
    message = box;
    return { box, say: (next) => (words.firstChild.data = next) };
  }

  function empty(id, videos) {
    taken.set(id, videos);
    tell(id, videos, true);
    let left = UNDO_S;
    const words = () => t('$1 videos removed · $2 s', videos.length, left);
    const shown = show(words(), () => {
      clearInterval(timer);
      shown.box.remove();
      taken.delete(id);
      tell(id, videos, false);
    });
    const timer = setInterval(() => {
      if (--left > 0) {
        shown.say(words());
        return;
      }
      clearInterval(timer);
      shown.box.remove();
      send(id, videos);
    }, 1000);
  }

  async function send(id, videos) {
    const counter = id === LIKED ? show(t('Removing likes: $1 of $2', 0, videos.length)) : null;
    try {
      await data().remove(id, videos, (done) => counter?.say(t('Removing likes: $1 of $2', done, videos.length)));
      counter?.box.remove();
      taken.delete(id);
    } catch (err) {
      console.warn('[JustTube] list not emptied', err);
      counter?.box.remove();
      // Part of it may have gone: only what YouTube still has comes back.
      let still = videos;
      try {
        const there = new Set((await data().read(id)).videos.map(keyOf));
        still = videos.filter((v) => there.has(keyOf(v)));
      } catch {}
      taken.delete(id);
      tell(id, still, false);
      const failed = show(t("Couldn't remove every video. Still in the list: $1", still.length));
      setTimeout(() => failed.box.remove(), 6000);
    }
  }

  globalThis.JustTubePlaylistEmpty = Object.freeze({
    ask,
    /** The videos of list `id` that are out of sight but still at YouTube. */
    waiting: (id) => taken.get(id) ?? [],
  });
})();
