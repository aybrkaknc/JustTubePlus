/*
 * Like / Dislike: the chosen side fills the whole pair (green for Like, red
 * for Dislike), with its thumb in the middle. Pressing anywhere on the filled
 * pair takes the vote back; changing your mind to the other side is a second
 * press. The state is YouTube's own (aria-pressed), so it also holds for a
 * video you already voted on. The look is in layout.css.
 */
(() => {
  'use strict';

  const kit = globalThis.JustTubeKit;
  const GROUP = 'ytd-watch-metadata segmented-like-dislike-button-view-model';
  const WRAPPER = '[class*="SegmentedButtonsWrapper"]';
  const BUTTONS = { L: 'like-button-view-model button', D: 'dislike-button-view-model button' };
  const SLIDE_MS = 380;

  let settings = { enabled: false };
  let queued = false;
  let observer = null;

  const on = () => settings.enabled;

  const pressed = (wrapper, side) => wrapper.querySelector(BUTTONS[side])?.getAttribute('aria-pressed') === 'true';
  const stateOf = (wrapper) => (pressed(wrapper, 'L') ? 'L' : pressed(wrapper, 'D') ? 'D' : '');

  /** Puts the fill over one button, as it is right now. */
  function overButton(wrapper, fill, side) {
    const box = wrapper.getBoundingClientRect();
    const rect = wrapper.querySelector(BUTTONS[side])?.getBoundingClientRect();
    if (!rect) return;
    fill.style.left = `${rect.left - box.left}px`;
    fill.style.width = `${rect.width}px`;
    fill.style.borderRadius = side === 'L' ? 'var(--jt-act-radius, 10px) 4px 4px var(--jt-act-radius, 10px)' : '4px var(--jt-act-radius, 10px) var(--jt-act-radius, 10px) 4px';
  }

  function clearFill(fill) {
    fill.style.left = fill.style.width = fill.style.borderRadius = fill.style.transition = '';
  }

  function sync() {
    queued = false;
    for (const group of document.querySelectorAll(GROUP)) {
      const wrapper = group.querySelector(WRAPPER);
      if (!wrapper) continue;
      if (!on()) {
        wrapper.querySelector(':scope > .jt-vote-fill')?.remove();
        wrapper.removeAttribute('data-jt-vote');
        delete wrapper.dataset.jtVoteSeen;
        continue;
      }
      let fill = wrapper.querySelector(':scope > .jt-vote-fill');
      if (!fill) {
        fill = kit.el('span', 'jt-vote-fill');
        wrapper.prepend(fill);
      }
      const now = stateOf(wrapper);
      const seen = wrapper.dataset.jtVoteSeen;
      if (seen === now) continue;
      const first = seen === undefined;
      wrapper.dataset.jtVoteSeen = now;
      const was = seen ?? '';
      // Where the thumb goes: the middle of the whole pair.
      const side = now || was;
      const button = side ? wrapper.querySelector(BUTTONS[side]) : null;
      if (button) {
        const shift = (wrapper.offsetWidth - button.offsetWidth) / 2;
        wrapper.style.setProperty('--jt-vote-shift', `${side === 'L' ? shift : -shift}px`);
      }
      clearTimeout(Number(wrapper.dataset.jtVoteTimer));
      if (first || kit.reducedMotion.matches) {
        wrapper.removeAttribute('data-jt-vote-closing');
        clearFill(fill);
        if (now) wrapper.dataset.jtVote = now;
        else wrapper.removeAttribute('data-jt-vote');
        continue;
      }
      if (now) {
        // Grows from the pressed button over the whole pair.
        wrapper.removeAttribute('data-jt-vote-closing');
        fill.style.transition = 'none';
        overButton(wrapper, fill, now);
        void fill.offsetWidth;
        fill.style.transition = '';
        fill.style.left = fill.style.width = fill.style.borderRadius = '';
        wrapper.dataset.jtVote = now;
        wrapper.dataset.jtVotePop = now;
        wrapper.dataset.jtVoteTimer = String(setTimeout(() => wrapper.removeAttribute('data-jt-vote-pop'), 600));
      } else {
        // Takes the vote back: the colour goes first, the shape pulls in.
        wrapper.dataset.jtVoteClosing = '';
        overButton(wrapper, fill, was);
        wrapper.removeAttribute('data-jt-vote');
        wrapper.dataset.jtVoteTimer = String(
          setTimeout(() => {
            wrapper.removeAttribute('data-jt-vote-closing');
            clearFill(fill);
          }, SLIDE_MS + 40),
        );
      }
    }
  }

  /** A press on the side that isn't chosen takes the vote back instead. */
  function onClick(event) {
    if (!on()) return;
    const wrapper = event.target.closest?.(`${GROUP} ${WRAPPER}`);
    if (!wrapper) return;
    const state = stateOf(wrapper);
    if (!state) return;
    const other = state === 'L' ? 'D' : 'L';
    const otherButton = wrapper.querySelector(BUTTONS[other]);
    if (!otherButton?.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    wrapper.querySelector(BUTTONS[state])?.click();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  }

  function attach() {
    if (observer) return;
    observer = new MutationObserver(schedule);
    kit.whenElement('ytd-app').then((app) => observer.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] }));
    document.addEventListener('click', onClick, true);
    document.addEventListener('yt-navigate-finish', schedule);
  }

  kit.onSettings((next) => {
    settings = next;
    if (settings.enabled) attach();
    schedule();
  });
})();
