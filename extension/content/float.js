/*
 * Small player while scrolling: on a watch page, when the video's place
 * scrolls off screen (e.g. reading comments), the player moves into a small
 * box in the bottom-right corner (data-jt-float on ytd-watch-flexy, styled in
 * watch.css). Scrolling back up puts it back. Its ✕ closes the box until the
 * video's place is in view again; its ↑ scrolls back to the video. When the
 * video ends, the box closes the same way.
 *
 * The box can be dragged anywhere in the window (not from the player's
 * controls or buttons). Where it was dropped is kept for later videos.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  // How much of the video's place may still show when it floats.
  const SHOWING = 0.35;

  let settings = { enabled: false };
  let attached = false;
  let dismissed = false;
  let frame = 0;
  const POSITION_KEY = 'justtube:float-position';
  const MARGIN = 8; // Closest the box goes to the window's edges.
  let drag = null;

  const wanted = () => settings.enabled && settings.floatPlayer && !settings.hideVideo;

  function watchFlexy() {
    return location.pathname === '/watch' ? document.querySelector('ytd-watch-flexy:not([hidden])') : null;
  }

  /** The player's box, and the place it leaves on the page. */
  function playerBoxes(flexy) {
    const box = flexy?.querySelector('#player-container:has(#movie_player)') ?? flexy?.querySelector('#player-container');
    const place = box?.parentElement;
    return box && place ? { box, place } : null;
  }

  /** The video's place is mostly scrolled off the top. */
  function offScreen(place) {
    const rect = place.getBoundingClientRect();
    if (rect.height < 50) return false;
    const top = document.querySelector('#masthead-container')?.getBoundingClientRect().bottom ?? 0;
    return rect.bottom < Math.max(top, 0) + rect.height * SHOWING;
  }

  function setFloat(flexy, want) {
    if (!flexy || flexy.hasAttribute('data-jt-float') === want) return;
    flexy.toggleAttribute('data-jt-float', want);
    if (want) {
      addBar(flexy);
      applySaved(flexy);
    }
    // The player sizes the video and its controls to its new box.
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  function sync() {
    frame = 0;
    const flexy = watchFlexy();
    for (const other of document.querySelectorAll('ytd-watch-flexy[data-jt-float]')) {
      if (other !== flexy || !wanted()) setFloat(other, false);
    }
    if (!flexy || !wanted()) return;
    const boxes = playerBoxes(flexy);
    const blocked =
      !boxes ||
      flexy.hasAttribute('fullscreen') ||
      document.fullscreenElement ||
      document.querySelector('ytd-app[miniplayer-is-active]');
    const away = !blocked && offScreen(boxes.place);
    if (!away) dismissed = false;
    setFloat(flexy, away && !dismissed);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(sync);
  }

  // ---- The box's buttons ----

  function button(label, path, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jt-float-button';
    b.setAttribute('aria-label', label);
    b.dataset.tip = label;
    b.append(kit.svg([path], { pathAttrs: { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }));
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    // The player doesn't also react (pause, show controls).
    for (const type of ['mousedown', 'mouseup', 'dblclick', 'pointerdown', 'pointerup']) b.addEventListener(type, (e) => e.stopPropagation());
    return b;
  }

  function addBar(flexy) {
    const boxes = playerBoxes(flexy);
    if (!boxes || boxes.box.querySelector(':scope > .jt-float-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'jt-float-bar';
    bar.append(
      button(t('Back to the video'), 'M12 19V5M5.5 11.5 12 5l6.5 6.5', () => {
        window.scrollTo({ top: 0, behavior: kit.reducedMotion.matches ? 'auto' : 'smooth' });
      }),
      button(t('Close'), 'M6 6l12 12M18 6 6 18', () => {
        dismissed = true;
        setFloat(flexy, false);
      }),
    );
    boxes.box.append(bar);
  }

  // ---- Dragging the box ----

  /** The saved spot, as the box's distance from the right and bottom edges. */
  function savedPosition() {
    try {
      const pos = JSON.parse(localStorage.getItem(POSITION_KEY));
      // A spot dragged to under another position setting doesn't count.
      if ((pos?.corner ?? 'bottom-right') !== settings.floatCorner) return null;
      return Number.isFinite(pos?.right) && Number.isFinite(pos?.bottom) ? pos : null;
    } catch {
      return null;
    }
  }

  /** Puts the box at a spot, kept inside the window and under the top bar. */
  function place(flexy, box, right, bottom) {
    const width = box.offsetWidth;
    const height = box.offsetHeight;
    const top = Math.max(document.querySelector('#masthead-container')?.getBoundingClientRect().bottom ?? 0, 0) + MARGIN;
    const maxRight = Math.max(MARGIN, html().clientWidth - width - MARGIN);
    const maxBottom = Math.max(MARGIN, window.innerHeight - height - top);
    right = Math.round(Math.min(Math.max(right, MARGIN), maxRight));
    bottom = Math.round(Math.min(Math.max(bottom, MARGIN), maxBottom));
    flexy.style.setProperty('--jt-float-right', right + 'px');
    flexy.style.setProperty('--jt-float-bottom', bottom + 'px');
    return { right, bottom };
  }

  const html = () => document.documentElement;

  function applySaved(flexy) {
    const boxes = playerBoxes(flexy);
    const pos = savedPosition();
    if (!boxes || !pos) {
      flexy.style.removeProperty('--jt-float-right');
      flexy.style.removeProperty('--jt-float-bottom');
      return;
    }
    place(flexy, boxes.box, pos.right, pos.bottom);
  }

  function onPointerDown(e) {
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const flexy = watchFlexy();
    if (!flexy?.hasAttribute('data-jt-float')) return;
    const box = e.target.closest('#player-container');
    if (!box || !flexy.contains(box)) return;
    // The player's controls (progress bar, buttons) and ours work as usual.
    if (e.target.closest('.ytp-chrome-bottom, .ytp-chrome-top, button, a, input, .jt-float-bar, .ytp-popup, .ytp-ce-element, .ytp-ad-module')) return;
    const rect = box.getBoundingClientRect();
    drag = {
      flexy, box, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
      right: html().clientWidth - rect.right, bottom: window.innerHeight - rect.bottom,
    };
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      drag.flexy.setAttribute('data-jt-float-dragging', '');
      drag.box.setPointerCapture?.(e.pointerId);
    }
    e.preventDefault();
    place(drag.flexy, drag.box, drag.right - dx, drag.bottom - dy);
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { flexy, moved } = drag;
    drag = null;
    if (!moved) return;
    flexy.removeAttribute('data-jt-float-dragging');
    const right = parseFloat(flexy.style.getPropertyValue('--jt-float-right'));
    const bottom = parseFloat(flexy.style.getPropertyValue('--jt-float-bottom'));
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify({ right, bottom, corner: settings.floatCorner }));
    } catch {}
    // Letting go doesn't also pause or play the video.
    const swallow = (c) => {
      c.preventDefault();
      c.stopImmediatePropagation();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, true), 0);
  }

  function onEnded(e) {
    const flexy = watchFlexy();
    if (!flexy?.hasAttribute('data-jt-float') || !(e.target instanceof HTMLVideoElement) || !e.target.closest('#movie_player')) return;
    dismissed = true;
    setFloat(flexy, false);
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('ended', onEnded, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerUp, true);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', () => {
      const flexy = watchFlexy();
      if (flexy?.hasAttribute('data-jt-float')) applySaved(flexy);
      schedule();
    }, { passive: true });
    document.addEventListener('fullscreenchange', schedule);
    document.addEventListener('yt-navigate-finish', () => {
      dismissed = false;
      schedule();
    });
  }

  function update(next) {
    const moved = settings.floatCorner && next.floatCorner !== settings.floatCorner;
    const resized = settings.floatSize !== next.floatSize || settings.floatWidth !== next.floatWidth;
    settings = next;
    // Picking a position forgets where it was dragged.
    if (moved) {
      try {
        localStorage.removeItem(POSITION_KEY);
      } catch {}
    }
    const flexy = watchFlexy();
    if ((moved || resized) && flexy?.hasAttribute('data-jt-float')) {
      applySaved(flexy);
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
    if (wanted()) attach();
    schedule();
  }

  kit.onSettings(update);
})();
