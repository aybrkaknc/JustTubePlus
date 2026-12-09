/*
 * A small still drawing beside the main settings, showing what they change.
 * 128×72, in the greys of the other previews with a little red.
 *
 * Adds them to every [data-setting] row on the page that has no preview yet.
 */
(() => {
  'use strict';

  const { t } = globalThis.JustTubeI18n;

  // ---- Shapes ----

  const T1 = 'var(--t1)';
  const T2 = 'var(--t2)';
  const T3 = 'var(--t3)';
  const S = 'var(--t-strong)';
  const A = 'var(--accent)';
  const W = 'var(--text)';
  const SHADE = 'rgb(0 0 0 / 0.7)';

  const g = (...parts) => parts.join('');
  const r = (x, y, w, h, fill = T1, rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" style="fill:${fill}"/>`;
  const box = (x, y, w, h, stroke = A, rx = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" style="fill:none;stroke:${stroke};stroke-width:1.5"/>`;
  const c = (x, y, radius, fill) => `<circle cx="${x}" cy="${y}" r="${radius}" style="fill:${fill}"/>`;
  const p = (d, stroke = W, width = 1.6) => `<path d="${d}" style="fill:none;stroke:${stroke};stroke-width:${width};stroke-linecap:round;stroke-linejoin:round"/>`;
  const play = (x, y, fill = '#fff') => `<path d="M${x} ${y}l9 5.5l-9 5.5z" style="fill:${fill}"/>`;
  const text = (x, y, value, fill = W, size = 7) => `<text x="${x}" y="${y}" text-anchor="middle" style="fill:${fill};font-size:${size}px;font-weight:600">${value}</text>`;
  const pill = (x, y, w, label, fill = SHADE, color = '#fff') => r(x, y, w, 11, fill, 5.5) + text(x + w / 2, y + 8, label, color, 6.5);

  /** A video card: thumbnail with a title line. */
  const card = (x, y, w, h, fill = T1) => r(x, y, w, h, fill) + r(x, y + h + 3, w * 0.8, 2.5, S, 1);
  /** A video player filling most of the picture. */
  const screen = () => r(8, 8, 112, 56, T3, 4);
  /** Comment lines down the left. */
  const comments = (width = 56) => [12, 24, 36, 48, 60].map((y, i) => c(12, y, 3, T2) + r(19, y - 2, i % 2 ? width * 0.7 : width, 3.5, T2, 1)).join('');



  // ---- One drawing per setting ----

  const ART = {
    themeShade: () => [['#0f0f10', 8], ['#000000', 46], ['#26262b', 84]].map(([fill, x], i) => g(r(x, 10, 36, 52, fill, 4) + box(x, 10, 36, 52, S, 4) + r(x + 6, 20, 24, 14, '#46464d') + r(x + 6, 39, 18, 2.5, '#8a8a93', 1))).join(''),
    fullTitles: () => r(8, 8, 50, 28) + r(8, 40, 50, 3, S, 1) + r(8, 46, 34, 3, S, 1) + text(48, 50, '…', S, 8) + r(68, 8, 50, 28, T2) + r(68, 40, 50, 3, W, 1) + r(68, 46, 46, 3, W, 1) + g(r(68, 52, 50, 3, W, 1) + r(68, 58, 30, 3, W, 1)),
    blockAds: () => screen() + play(60, 20, S) + pill(16, 46, 34, t('Ad'), T2, S) + g(p('M16 62l34-18', A, 2.6)) + r(56, 54, 56, 2.5, S, 1) + g(r(56, 54, 56, 2.5, A, 1)),
    floatPlayer: () => g(comments()) + g(r(72, 34, 48, 28, T1, 4) + box(72, 34, 48, 28) + play(92, 42.5)),
    blockAutoplay: () => screen() + g(c(64, 36, 14, SHADE) + play(60.5, 30.5)) + r(16, 56, 96, 2.5, S, 1),
    wheelControl: () => screen() + pill(30, 14, 34, '80%') + r(86, 22, 20, 30, 'none', 10) + box(86, 22, 20, 30, W, 10) + g(p('M96 28v7', A, 2.4)) + p('M92 16l4-4l4 4M92 58l4 4l4-4', A),
    clipButton: () => screen() + c(54, 20, 3.5, 'none') + p('M52 18a3 3 0 1 0 .1 0M52 32a3 3 0 1 0 .1 0M55 22l18 12M55 31l18-12') + r(12, 48, 104, 7, T2, 3) + g(r(42, 48, 36, 7, A, 0)) + r(40, 44, 4, 15, W, 1) + r(76, 44, 4, 15, W, 1),
    playerTools: () => r(18, 6, 92, 60, T3, 6) + [['M0 3h3l2-3h6l2 3h3v10H0zM8 5a3 3 0 1 0 .1 0', 0, 0], ['M12 0l3 3l-3 3M1 8V6a3 3 0 0 1 3-3h11M4 16l-3-3l3-3M15 8v2a3 3 0 0 1-3 3H1', 1, 0], ['M8 0v16M6 3L0 13h6zM10 3l6 10h-6z', 2, 0], ['M14 10A7 7 0 0 1 6 2a7 7 0 1 0 8 8z', 0, 1], ['M1 3h14v10H1zM8 8h5v3H8z', 1, 1], ['M9 1h6v6M15 1L8 8M13 10v5H1V3h5', 2, 1]].map(([d, col, line], i) => g(r(26 + col * 27, 13 + line * 27, 24, 22, T2, 4) + `<g transform="translate(${30 + col * 27} ${16 + line * 27})">${p(d, W, 1.3)}</g>`)).join(''),
    markWatched: () => card(8, 14, 52, 30) + g(r(8, 14, 52, 30, 'rgb(0 0 0 / 0.65)') + text(34, 31, t('Watched'), '#fff', 7.5) + r(8, 42, 52, 2.5, A, 0)) + card(68, 14, 52, 30, T2) + r(68, 42, 24, 2.5, A, 0) + pill(70, 28, 26, '4:12'),
    thumbButtons: () => r(14, 10, 100, 50, T1, 4) + g(c(86, 21, 8, SHADE) + p('M82 21l3 3l5-6', '#fff', 1.5) + c(104, 21, 8, SHADE) + p('M104 16.5v5l3 2M104 15.5a5.5 5.5 0 1 0 .1 0', '#fff', 1.4)),
  };

  // ---- Putting them on the page ----

  for (const [key, art] of Object.entries(ART)) {
    for (const control of document.querySelectorAll(`[data-setting="${key}"]`)) {
      const field = control.closest('.field');
      if (!field || field.querySelector(':scope > .preview')) continue;
      const preview = document.createElement('span');
      preview.className = 'preview pv-art';
      preview.setAttribute('aria-hidden', 'true');
      // Fixed drawings from this file; t() text is from _locales.
      const svg = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 72">${art()}</svg>`, 'image/svg+xml').documentElement;
      preview.append(document.importNode(svg, true));
      field.prepend(preview);
    }
  }
})();
