/*
 * Runs in the page's world. On the subscribed channels page YouTube sends every
 * channel at once and builds a heavy card for each, which makes the page crawl.
 * They are taken out of the data before it is drawn; subscriptions-page.js draws
 * its own light grid (and reads the channels itself, past this).
 *
 * Only while that grid is on (the data-jt-subs-own attribute on <html>).
 */
(() => {
  'use strict';

  const on = () => document.documentElement?.hasAttribute('data-jt-subs-own');
  const isChannels = (data) =>
    location.pathname === '/feed/channels' ||
    !!data?.responseContext?.serviceTrackingParams?.some((s) => s.params?.some((p) => p.key === 'browse_id' && p.value === 'FEchannels'));

  /** Moves the channel entries of every list in `node` into `out`. */
  function strip(node, out) {
    if (!node || typeof node !== 'object') return out;
    for (const [key, value] of Object.entries(node)) {
      if (Array.isArray(value) && value.some((item) => item?.channelRenderer)) {
        out.push(...value.filter((item) => item?.channelRenderer));
        node[key] = value.filter((item) => !item?.channelRenderer);
      } else strip(value, out);
    }
    return out;
  }

  /** Takes the channels out of `data` and gives them. */
  function prune(data) {
    try {
      return on() && data && isChannels(data) ? strip(data, []) : [];
    } catch (err) {
      console.warn('[JustTube] channel list left as it is', err);
      return [];
    }
  }

  /** A list fetched again (a new order): the grid is given it, in that order. */
  function fetched(data) {
    const taken = prune(data);
    // Text, as the grid's script lives in another world.
    if (taken.length) document.dispatchEvent(new CustomEvent('justtube:channels', { detail: JSON.stringify(taken.map((item) => item.channelRenderer)) }));
    return data;
  }

  // The first load: the page's own script assigns the data.
  const own = Object.getOwnPropertyDescriptor(window, 'ytInitialData');
  if (!own || own.configurable) {
    let value = own?.value;
    Object.defineProperty(window, 'ytInitialData', {
      configurable: true,
      enumerable: true,
      get: () => (own?.get ? own.get.call(window) : value),
      set: (data) => {
        prune(data);
        if (own?.set) own.set.call(window, data);
        else value = data;
      },
    });
  }

  // Moving to the page inside YouTube.
  document.addEventListener('yt-page-data-fetched', (e) => prune(e.detail?.pageData?.response));

  // A change of order fetches the list again; YouTube may read it either way.
  const parse = JSON.parse;
  JSON.parse = function (text) {
    const data = parse.apply(this, arguments);
    return location.pathname === '/feed/channels' && typeof text === 'string' && text.includes('"channelRenderer"') ? fetched(data) : data;
  };
  const json = Response.prototype.json;
  Response.prototype.json = function () {
    const read = json.apply(this, arguments);
    return this.url.includes('/youtubei/v1/browse') ? read.then(fetched) : read;
  };
})();
