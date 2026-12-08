/*
 * Background script. Gets dislike counts from the Return YouTube Dislike API
 * for the content script, hands it the waiting music, opens the settings
 * page for the small menu, and marks a new install so YouTube shows where the
 * settings button is (header-button.js).
 *
 * The dislike request is made here because YouTube's page blocks it. Only the
 * video ID is sent, no cookies. The music is read here too: Chrome logs an
 * error when a content script on youtube.com fetches an extension file.
 */
'use strict';

const api = globalThis.browser ?? globalThis.chrome;
const DISLIKE_API = 'https://returnyoutubedislikeapi.com/votes?videoId=';
const VIDEO_ID = /^[\w-]{6,20}$/;

async function fetchDislikes(id) {
  try {
    const r = await fetch(DISLIKE_API + encodeURIComponent(id), { credentials: 'omit' });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data || !Number.isFinite(data.dislikes)) return null;
    return { dislikes: data.dislikes, likes: Number.isFinite(data.likes) ? data.likes : null };
  } catch {
    return null;
  }
}

let liftMusic = null;

// The music file as base64 text, which messages can carry in every browser.
function getLiftMusic() {
  liftMusic ??= fetch(api.runtime.getURL('audio/lift.ogg'))
    .then((r) => r.arrayBuffer())
    .then((b) => {
      const bytes = new Uint8Array(b);
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(text);
    })
    .catch(() => {
      liftMusic = null;
      return null;
    });
  return liftMusic;
}

api.runtime.onInstalled.addListener(({ reason }) => {
  // A new install starts with the centred video (theatre mode) and the setup
  // steps.
  if (reason === 'install') {
    api.storage.local.set({ showIntro: true, showSettingsHint: true, sideView: false });
    api.tabs.create({ url: api.runtime.getURL('welcome/welcome.html') });
  }
});

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'jt:open-options') {
    Promise.resolve(api.runtime.openOptionsPage())
      .catch(() => api.tabs.create({ url: api.runtime.getURL('options/options.html') }))
      .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'jt:lift-music') {
    getLiftMusic().then((data) => sendResponse({ data }));
    return true;
  }
  if (!msg || msg.type !== 'jt:dislikes' || typeof msg.videoId !== 'string' || !VIDEO_ID.test(msg.videoId)) return false;
  fetchDislikes(msg.videoId).then((votes) => sendResponse(votes ?? { dislikes: null, likes: null }));
  return true; // Keeps the message open for the reply.
});

// Keyboard shortcuts go to the active tab (extras.js). Other sites have no
// JustTubePlus script, so the message just fails.
api.commands?.onCommand.addListener(async (command) => {
  const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id) api.tabs.sendMessage(tab.id, { type: 'jt:command', command }).catch(() => {});
});
