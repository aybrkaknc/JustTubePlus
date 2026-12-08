/*
 * Standard video formats: tells YouTube the browser can't play WebM, VP9,
 * AV1 or more than 30 frames a second, so it sends H.264 at 30 fps or less.
 *
 * Runs in the page (manifest "world": "MAIN"). The setting is read from
 * <html data-jt-standard-codecs="on|off"> each time YouTube asks, so a change
 * applies from the next page load.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const on = () => root.getAttribute('data-jt') === 'on' && root.getAttribute('data-jt-standard-codecs') === 'on';

  function blocked(type) {
    const text = String(type);
    if (/^video\/webm|vp09|vp9|av01/i.test(text)) return true;
    const rate = /framerate=(\d+)/i.exec(text);
    return !!rate && Number(rate[1]) > 30;
  }

  if (window.MediaSource?.isTypeSupported) {
    const original = window.MediaSource.isTypeSupported.bind(window.MediaSource);
    window.MediaSource.isTypeSupported = (type) => (on() && blocked(type) ? false : original(type));
  }

  const canPlay = HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType = function (type) {
    return on() && blocked(type) ? '' : canPlay.call(this, type);
  };
})();
