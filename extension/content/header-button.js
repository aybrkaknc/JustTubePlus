/*
 * The JustTube settings button in YouTube's top bar, beside the bell. It opens
 * the small settings menu (the popup page) in a panel under the button.
 *
 * The panel's page saves settings itself. This file adds the button, sizes the
 * panel and closes it on Escape, a click outside or a page change.
 *
 * After a new install, a pop-up under the button points it out once
 * (background.js sets showIntro in storage.local).
 */
(() => {
  'use strict';

  const { api } = globalThis.JustTube;
  const kit = globalThis.JustTubeKit;
  const { t } = globalThis.JustTubeI18n;
  const PANEL_URL = api.runtime.getURL('popup/popup.html');
  const PANEL_ORIGIN = new URL(PANEL_URL).origin;

  let settings = null;
  let button = null;
  let panel = null;
  let frame = null;
  let observer = null;

  // The JustTube logo (88×30): thumb, red cuff, wordmark.
  const LOGO = [
    'M11.9864 4.37528C12.6851 11.1891 8.68027 14.031 7.54541 14.6922C7.55479 14.7625 7.55948 14.8376 7.55948 14.9126V24.6339L9.4259 25.6609H19.241C19.2598 25.6609 19.2832 25.6609 19.302 25.6656C21.5623 25.9751 21.6514 23.3021 21.6514 22.9692C21.6374 22.8003 21.7312 22.6315 21.8953 22.5612C23.3115 21.9515 22.7113 20.0382 22.655 19.8741C22.58 19.6818 22.6691 19.4614 22.8566 19.3676C24.6949 18.4766 23.5366 16.8728 23.3866 16.6712C23.2646 16.5399 23.2459 16.3382 23.3444 16.1788C26.6739 11.0719 16.2726 12.3334 15.6067 12.4178C15.5551 12.4272 15.4988 12.4318 15.4425 12.4178C15.2221 12.3756 15.0814 12.1645 15.1237 11.9441C16.6759 4.07984 13.0978 4.16425 11.977 4.3659L11.9864 4.37528Z',
    'M6.89357 24.7512V14.9126C6.89357 14.6781 6.79978 14.4671 6.64503 14.317C6.49027 14.1623 6.27925 14.0685 6.04946 14.0685H0.844111C0.609636 14.0685 0.398608 14.1623 0.248544 14.317C0.0937901 14.4718 0 14.6828 0 14.9126V24.7512C0 24.9856 0.0937901 25.1967 0.248544 25.3467C0.403297 25.5015 0.614325 25.5953 0.844111 25.5953H6.04946C6.28394 25.5953 6.49496 25.5015 6.64503 25.3467C6.77165 25.2201 6.85606 25.056 6.88419 24.8731C6.88419 24.845 6.88419 24.8121 6.89357 24.784C6.89357 24.7746 6.89357 24.7606 6.89357 24.7512Z',
    'M27.2 24.4V22.32C27.6267 22.32 27.98 22.2933 28.26 22.24C28.54 22.1867 28.7533 22.0933 28.9 21.96C29.06 21.8133 29.1733 21.6067 29.24 21.34C29.3067 21.06 29.34 20.7067 29.34 20.28V7.8H32.28V20.4C32.28 21.3067 32.1733 22.06 31.96 22.66C31.7467 23.2467 31.3733 23.6867 30.84 23.98C30.32 24.26 29.58 24.4 28.62 24.4H27.2ZM35.6234 24.18C35.1701 24.18 34.7968 24.0667 34.5034 23.84C34.2101 23.6 33.9968 23.2867 33.8634 22.9C33.7301 22.5 33.6634 22.08 33.6634 21.64V12.44H36.3834V21.14C36.3834 21.4867 36.4368 21.76 36.5434 21.96C36.6634 22.1467 36.8768 22.24 37.1834 22.24C37.3834 22.24 37.5834 22.1867 37.7834 22.08C37.9968 21.9733 38.2034 21.8467 38.4034 21.7V12.44H41.1234V24H38.4034V22.9C38.0168 23.2733 37.5901 23.58 37.1234 23.82C36.6568 24.06 36.1568 24.18 35.6234 24.18ZM45.5566 24.18C44.5832 24.18 43.7832 23.92 43.1566 23.4C42.5299 22.88 42.0832 22.12 41.8166 21.12L43.8366 20.34C43.9966 20.9667 44.2099 21.4467 44.4766 21.78C44.7432 22.1133 45.0899 22.28 45.5166 22.28C45.8366 22.28 46.0766 22.2 46.2366 22.04C46.3966 21.88 46.4766 21.66 46.4766 21.38C46.4766 21.06 46.3766 20.7733 46.1766 20.52C45.9899 20.2533 45.6632 19.9267 45.1966 19.54L43.7966 18.36C43.2899 17.92 42.8766 17.4733 42.5566 17.02C42.2499 16.5533 42.0966 15.9733 42.0966 15.28C42.0966 14.6533 42.2366 14.12 42.5166 13.68C42.8099 13.2267 43.2032 12.88 43.6966 12.64C44.2032 12.3867 44.7632 12.26 45.3766 12.26C46.3366 12.26 47.1032 12.54 47.6766 13.1C48.2499 13.6467 48.6232 14.3667 48.7966 15.26L46.9566 16.02C46.8899 15.7 46.7899 15.4067 46.6566 15.14C46.5366 14.86 46.3766 14.6333 46.1766 14.46C45.9766 14.2867 45.7366 14.2 45.4566 14.2C45.1766 14.2 44.9499 14.2867 44.7766 14.46C44.6166 14.6333 44.5366 14.8533 44.5366 15.12C44.5366 15.3467 44.6299 15.58 44.8166 15.82C45.0166 16.06 45.2966 16.3333 45.6566 16.64L47.0766 17.92C47.3832 18.1867 47.6766 18.4733 47.9566 18.78C48.2366 19.0867 48.4699 19.4333 48.6566 19.82C48.8432 20.1933 48.9366 20.6267 48.9366 21.12C48.9366 21.7867 48.7832 22.3467 48.4766 22.8C48.1832 23.2533 47.7766 23.6 47.2566 23.84C46.7499 24.0667 46.1832 24.18 45.5566 24.18ZM52.9844 24.14C52.251 24.14 51.671 24.02 51.2444 23.78C50.831 23.54 50.5377 23.1933 50.3644 22.74C50.191 22.2867 50.1044 21.7467 50.1044 21.12V14.24H48.9444V12.44H50.1044V8.98H52.8444V12.44H54.6044V14.24H52.8444V20.88C52.8444 21.28 52.931 21.5667 53.1044 21.74C53.2777 21.9 53.5377 21.98 53.8844 21.98C54.031 21.98 54.171 21.9733 54.3044 21.96C54.451 21.9467 54.591 21.9333 54.7244 21.92V24C54.4977 24.0267 54.231 24.0533 53.9244 24.08C53.631 24.12 53.3177 24.14 52.9844 24.14ZM56.8939 24V9.98H54.3139V7.8H62.3939V9.98H59.8539V24H56.8939ZM63.8492 24.18C63.3959 24.18 63.0226 24.0667 62.7292 23.84C62.4359 23.6 62.2226 23.2867 62.0892 22.9C61.9559 22.5 61.8892 22.08 61.8892 21.64V12.44H64.6092V21.14C64.6092 21.4867 64.6626 21.76 64.7692 21.96C64.8892 22.1467 65.1026 22.24 65.4092 22.24C65.6092 22.24 65.8092 22.1867 66.0092 22.08C66.2226 21.9733 66.4292 21.8467 66.6292 21.7V12.44H69.3492V24H66.6292V22.9C66.2426 23.2733 65.8159 23.58 65.3492 23.82C64.8826 24.06 64.3826 24.18 63.8492 24.18ZM75.6223 24.18C75.1957 24.18 74.7957 24.08 74.4223 23.88C74.049 23.68 73.7023 23.4333 73.3823 23.14V24H70.6623V7.8H73.3823V13.32C73.7157 13 74.0757 12.7467 74.4623 12.56C74.8623 12.36 75.289 12.26 75.7423 12.26C76.2623 12.26 76.689 12.38 77.0223 12.62C77.3557 12.86 77.6157 13.18 77.8023 13.58C77.989 13.9667 78.1157 14.3867 78.1823 14.84C78.2623 15.28 78.3023 15.7067 78.3023 16.12V20.04C78.3023 20.8 78.209 21.4933 78.0223 22.12C77.849 22.7467 77.5623 23.2467 77.1623 23.62C76.7757 23.9933 76.2623 24.18 75.6223 24.18ZM74.5823 22.28C74.8757 22.28 75.089 22.1867 75.2223 22C75.369 21.8 75.4623 21.54 75.5023 21.22C75.5557 20.8867 75.5823 20.5267 75.5823 20.14V16C75.5823 15.64 75.5557 15.32 75.5023 15.04C75.449 14.7467 75.349 14.5133 75.2023 14.34C75.069 14.1667 74.8557 14.08 74.5623 14.08C74.349 14.08 74.1423 14.1333 73.9423 14.24C73.7423 14.3333 73.5557 14.44 73.3823 14.56V21.86C73.5557 21.98 73.7423 22.08 73.9423 22.16C74.1557 22.24 74.369 22.28 74.5823 22.28ZM82.8736 24.18C82.0069 24.18 81.3003 24.02 80.7536 23.7C80.2069 23.3667 79.8003 22.8867 79.5336 22.26C79.2803 21.62 79.1536 20.8533 79.1536 19.96V16.48C79.1536 15.56 79.2803 14.7867 79.5336 14.16C79.8003 13.5333 80.2069 13.06 80.7536 12.74C81.3136 12.42 82.0203 12.26 82.8736 12.26C83.7936 12.26 84.5069 12.4333 85.0136 12.78C85.5336 13.1267 85.9003 13.6333 86.1136 14.3C86.3403 14.9533 86.4536 15.7533 86.4536 16.7V18.34H81.8536V20.62C81.8536 20.9933 81.8869 21.3 81.9536 21.54C82.0336 21.78 82.1536 21.9533 82.3136 22.06C82.4736 22.1667 82.6669 22.22 82.8936 22.22C83.1336 22.22 83.3269 22.1667 83.4736 22.06C83.6203 21.94 83.7269 21.7733 83.7936 21.56C83.8603 21.3333 83.8936 21.0533 83.8936 20.72V19.76H86.4336V20.54C86.4336 21.7133 86.1403 22.6133 85.5536 23.24C84.9669 23.8667 84.0736 24.18 82.8736 24.18ZM81.8536 17H83.8936V15.9C83.8936 15.5 83.8603 15.18 83.7936 14.94C83.7269 14.6867 83.6203 14.5067 83.4736 14.4C83.3269 14.28 83.1203 14.22 82.8536 14.22C82.6136 14.22 82.4203 14.28 82.2736 14.4C82.1269 14.52 82.0203 14.72 81.9536 15C81.8869 15.28 81.8536 15.68 81.8536 16.2V17Z',
  ];

  // Three sliders, in YouTube's 24px outline style.
  const ICON = ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 5v4', 'M9 15v4', 'M4 12h3', 'M11 12h9', 'M9 10v4'];

  function makeButton() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jt-settings-button';
    b.setAttribute('aria-label', t('JustTubePlus settings'));
    b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-expanded', 'false');
    b.append(kit.svg(ICON));
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (panel?.classList.contains('jt-open')) close();
      else open();
    });
    return b;
  }

  // ---- Panel ----

  function theme() {
    return document.documentElement.hasAttribute('dark') ? 'dark' : 'light';
  }

  function buildPanel() {
    panel = document.createElement('div');
    panel.className = 'jt-settings-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', t('JustTubePlus settings'));
    frame = document.createElement('iframe');
    frame.addEventListener('load', sendHost);
    frame.title = t('JustTubePlus settings');
    frame.className = 'jt-settings-frame';
    panel.append(frame);
    document.body.append(panel);
  }

  function place() {
    if (!button || !panel) return;
    const r = button.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom + 6)}px`;
    panel.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
  }

  /**
   * After JustTube is updated, tabs that were already open can't show the
   * settings page ("This page has been blocked"), so it says so and shows a
   * Reload button.
   */
  function orphaned() {
    try {
      return !api.runtime?.id;
    } catch {
      return true;
    }
  }

  function showUpdated() {
    if (panel.querySelector('.jt-settings-updated')) return;
    frame.hidden = true;
    const box = document.createElement('div');
    box.className = 'jt-settings-updated';
    const title = document.createElement('p');
    title.className = 'jt-settings-updated-title';
    title.textContent = t('JustTubePlus was updated');
    const text = document.createElement('p');
    text.textContent = t('Reload this page to open its settings.');
    const reload = document.createElement('button');
    reload.type = 'button';
    reload.textContent = t('Reload');
    reload.addEventListener('click', () => location.reload());
    box.append(title, text, reload);
    panel.append(box);
  }

  /** Tells the menu how wide the window is, so its Settings column fits. */
  function sendHost() {
    frame?.contentWindow?.postMessage({ justtube: 'host', width: window.innerWidth }, PANEL_ORIGIN);
  }

  function open() {
    closeIntro(true);
    if (!panel) buildPanel();
    if (orphaned()) {
      showUpdated();
    } else {
      // Loads with YouTube's light/dark mode.
      // The same colour scheme as the page inside, or the frame gets a solid backdrop.
      frame.style.colorScheme = theme();
      const src = `${PANEL_URL}?embedded=1&theme=${theme()}`;
      if (frame.getAttribute('src') !== src) frame.src = src;
    }
    place();
    panel.classList.add('jt-open');
    button?.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    window.addEventListener('resize', sendHost);
  }

  function close() {
    if (!panel) return;
    panel.classList.remove('jt-open');
    button?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    window.removeEventListener('resize', sendHost);
  }

  function onOutside(e) {
    if (panel.contains(e.target) || button?.contains(e.target)) return;
    close();
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      close();
      button?.focus();
    }
  }

  // The panel page sends its size, and asks to close after Settings.
  window.addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== PANEL_ORIGIN) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object' || msg.justtube !== 'panel') return;
    if (typeof msg.height === 'number') {
      frame.style.height = `${Math.min(Math.ceil(msg.height), window.innerHeight - 80)}px`;
    }
    // As wide as the page's columns. It's pinned by its right edge, so it grows
    // to the left.
    if (typeof msg.width === 'number') {
      panel.style.width = `${Math.min(Math.ceil(msg.width), window.innerWidth - 16)}px`;
    }
    if (msg.close) close();
  });

  document.addEventListener('yt-navigate-start', close);

  // ---- First-install pop-up ----

  let intro = null;
  // YouTube adds its own top-bar buttons after ours, which moves ours.
  const introObserver = new ResizeObserver(() => placeIntro());

  function makeLogo() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 88 30');
    svg.setAttribute('class', 'jt-intro-logo');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'JustTubePlus');
    LOGO.forEach((d, i) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', i === 1 ? '#ff0033' : 'currentColor');
      if (i === 0) path.setAttribute('class', 'jt-intro-thumb');
      path.setAttribute('fill-rule', 'evenodd');
      svg.append(path);
    });
    const brand = document.createElement('div');
    brand.className = 'jt-intro-brand';
    const plus = document.createElement('span');
    plus.className = 'jt-intro-plus';
    plus.textContent = '+';
    brand.append(svg, plus);
    return brand;
  }

  function placeIntro() {
    if (!intro || !button?.isConnected) return;
    const r = button.getBoundingClientRect();
    const center = r.left + r.width / 2;
    const width = intro.offsetWidth;
    // Right-aligned under the button, inside the window.
    const left = Math.max(8, Math.min(center + 28 - width, window.innerWidth - 8 - width));
    intro.style.top = `${Math.round(r.bottom + 12)}px`;
    intro.style.left = `${Math.round(left)}px`;
    intro.style.setProperty('--jt-intro-arrow', `${Math.round(center - left)}px`);
  }

  function showIntro() {
    if (intro || !button?.isConnected || !settings?.enabled) return;
    intro = document.createElement('div');
    intro.className = 'jt-intro';
    intro.setAttribute('role', 'dialog');
    intro.setAttribute('aria-label', t('JustTubePlus settings'));
    const text = document.createElement('p');
    text.className = 'jt-intro-text';
    text.textContent = t('You can access the settings menu here');
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'jt-intro-close';
    ok.textContent = t('Got it');
    ok.addEventListener('click', () => closeIntro(true));
    intro.append(makeLogo(), text, ok);
    document.body.append(intro);
    placeIntro();
    window.addEventListener('resize', placeIntro);
    // YouTube's buttons after ours grow when it adds one (Sign in, the bell).
    for (const el of [button.closest('#end'), button.nextElementSibling]) if (el) introObserver.observe(el);
  }

  /** Removes the pop-up. `done`: never show it again. */
  function closeIntro(done) {
    if (done) {
      // After an update this tab's link to the extension is gone and the call
      // throws at once; opening the panel must still get to its Reload box.
      try {
        api.storage.local.remove('showIntro').catch(() => {});
      } catch {
        /* Nothing to remove from here. */
      }
    }
    if (!intro) return;
    intro.remove();
    intro = null;
    window.removeEventListener('resize', placeIntro);
    introObserver.disconnect();
  }

  async function syncIntro() {
    if (!button?.isConnected || !settings?.enabled) return closeIntro(false);
    try {
      const { showIntro: want } = await api.storage.local.get('showIntro');
      if (want) showIntro();
      else closeIntro(false);
    } catch {
      /* Storage is unavailable after an update; the pop-up can wait. */
    }
  }

  // Closed in another tab.
  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.showIntro) syncIntro();
  });

  // ---- Button ----

  function sync() {
    const want = !!settings?.headerButton;
    const buttons = document.querySelector('ytd-masthead #end #buttons');
    if (!want) {
      button?.remove();
      close();
      return;
    }
    if (!buttons) return;
    if (!button) button = makeButton();
    // Goes just before YouTube's button list, not inside it. Inside, YouTube
    // added a hidden copy of its last button on page changes, which doubled the
    // icons.
    if (buttons.previousElementSibling !== button) {
      buttons.before(button);
      syncIntro();
    }
    placeIntro();
  }

  /** Runs when settings change. The button stays while JustTube is off, so
      it can be turned back on from here. */
  function update(next) {
    settings = next;
    sync();
    syncIntro();
    if (next.headerButton && !observer) {
      // YouTube builds the top bar later and sometimes rebuilds it.
      observer = new MutationObserver(() => {
        if (!button?.isConnected || button.nextElementSibling?.id !== 'buttons') sync();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    } else if (!next.headerButton && observer) {
      observer.disconnect();
      observer = null;
    }
  }

  kit.onSettings(update);
})();
