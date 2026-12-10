/*
 * The description's More / Less button: our own, in a fixed place (top right
 * of the description box, description.css) and size, whatever YouTube does to
 * its own button. It only presses YouTube's #expand and #collapse, which stay
 * in the page, unseen (auto-open.js presses the same ones).
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const INNER = 'ytd-watch-metadata #description #description-inner';
  const EXPANDER = 'ytd-text-inline-expander#description-inline-expander';
  const LINE = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

  let settings = { enabled: false };
  let queued = false;
  let observer = null;

  const on = () => settings.enabled;

  const SLIDE_MS = 260;
  let busy = false;
  // The box's height when folded, kept from the last time it was opened here.
  let foldedHeight = 0;

  function press(expander) {
    const open = expander.hasAttribute('is-expanded');
    expander.querySelector(open ? ':scope > #collapse' : ':scope > #expand')?.click();
  }

  /** The whole box, text and extras, grows or shrinks as one piece. */
  function slide(inner, from, to, after) {
    inner.style.cssText = `height:${from}px;overflow:hidden`;
    void inner.offsetHeight;
    inner.style.cssText = `height:${to}px;overflow:hidden;transition:height ${SLIDE_MS}ms var(--jt-ease, ease)`;
    setTimeout(after, SLIDE_MS + 30);
  }

  function release(inner) {
    inner.style.cssText = '';
    busy = false;
  }

  function toggle(expander) {
    if (busy) return;
    const inner = expander.closest('#description-inner');
    const open = expander.hasAttribute('is-expanded');
    if (!inner || kit.reducedMotion.matches || (open && !foldedHeight)) {
      press(expander);
      return;
    }
    busy = true;
    if (open) {
      // Shrinks to the folded height, then YouTube folds it: nothing jumps.
      slide(inner, inner.offsetHeight, foldedHeight, () => {
        press(expander);
        requestAnimationFrame(() => requestAnimationFrame(() => release(inner)));
      });
      return;
    }
    foldedHeight = inner.offsetHeight;
    inner.style.cssText = `height:${foldedHeight}px;overflow:hidden`;
    press(expander);
    // Once YouTube has drawn the open text, grow to its height.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        inner.style.height = 'auto';
        const full = inner.offsetHeight;
        slide(inner, foldedHeight, full, () => release(inner));
      }),
    );
  }

  function remove() {
    for (const button of document.querySelectorAll('.jt-desc-toggle')) button.remove();
  }

  function sync() {
    queued = false;
    const inner = on() ? document.querySelector(INNER) : null;
    const expander = inner?.querySelector(EXPANDER);
    if (!inner || !expander) {
      remove();
      return;
    }
    const open = expander.hasAttribute('is-expanded');
    const more = expander.querySelector(':scope > #expand');
    // Folded: only when YouTube found more text to show.
    const canOpen = !!more && !more.hidden && !!more.offsetParent;
    let button = inner.querySelector(':scope > .jt-desc-toggle');
    if (!open && !canOpen) {
      button?.remove();
      return;
    }
    if (!button) {
      button = kit.el('button', 'jt-desc-toggle');
      button.type = 'button';
      button.append(kit.svg(['M6 9l6 6 6-6'], { size: 18, pathAttrs: LINE }));
      button.addEventListener('click', (event) => {
        event.preventDefault();
        const current = document.querySelector(EXPANDER);
        if (current) toggle(current);
      });
      inner.prepend(button);
    }
    // The label is YouTube's own words for the button, so it follows the language.
    const label = (expander.querySelector(open ? ':scope > #collapse' : ':scope > #expand')?.textContent || '').trim().replace(/[….]+/g, '').trim();
    if (label && button.title !== label) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    button.toggleAttribute('data-open', open);
    button.setAttribute('aria-expanded', String(open));
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(sync, 150);
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['is-expanded', 'hidden'] }));
    document.addEventListener('yt-navigate-finish', schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (settings.enabled) attach();
    schedule();
  });
})();
