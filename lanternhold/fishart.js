/* lh-build 202701021631 */
/* Lanternhold fishing pictures (v191, John 29 Dec 2026). Every fish is drawn from its row in core.js (shape, two colors,
   rarity), so a new fish needs no new drawing. LHFish.fish(sp), pole(id), lure(id), gear(id), box(n), pearl() and pond(hue) return
   SVG strings; ui.js turns them into images. */
(function (root) {
  'use strict';
  let gid = 0;
  const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const sh = (h, f) => '#' + hx(h).map(v => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))))).map(v => v.toString(16).padStart(2, '0')).join('');
  const INK = '#140d0a';
  const svg = (w, h, body) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w * 2 + '" height="' + h * 2 + '" stroke-linejoin="round" stroke-linecap="round">' + body + '</svg>';
  const P = (d, fill, x) => '<path d="' + d + '" fill="' + fill + '" stroke="' + INK + '"' + (/stroke-width/.test(x || '') ? '' : ' stroke-width="2"') + (x || '') + '/>';
  const L = (d, c, w, x) => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (w || 1.5) + '"' + (x || '') + '/>';
  const C = (x, y, r, f, e) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"' + (e || '') + '/>';
  // body: outline facing right in a 140 x 80 box; back and belly fins, tail, side fin; eye [x, y, r]; gill x
  const S = {
    dace: { b: 'M30 40 C48 22 88 20 118 38 C120 40 120 42 118 43 C92 58 50 56 30 40Z', t: 'M34 40 C24 34 18 24 10 20 C14 32 14 48 10 60 C18 56 26 46 34 40Z', f: ['M62 27 C66 14 78 12 86 15 C84 20 84 24 86 26Z', 'M66 53 C70 62 78 64 84 62 C82 58 82 54 82 52Z'], s: 'M84 42 C76 44 70 50 70 54 C78 54 86 50 88 46Z', e: [106, 37, 4], g: 94 },
    carp: { b: 'M28 42 C40 16 84 10 118 40 C122 44 120 47 116 49 C90 70 44 66 28 42Z', t: 'M34 42 C24 32 14 24 6 24 C14 36 14 50 6 62 C18 60 28 52 34 42Z', f: ['M48 24 C50 10 66 6 90 12 C88 18 88 20 92 23Z', 'M56 61 C58 72 70 74 76 70 C74 66 76 64 76 63Z'], s: 'M82 48 C72 48 64 56 64 62 C74 62 84 58 88 52Z', e: [104, 37, 4.2], g: 90 },
    pike: { b: 'M22 40 C40 26 84 26 106 32 C118 34 130 38 132 42 C126 46 114 50 104 51 C80 56 42 54 22 40Z', t: 'M28 40 C20 32 12 24 4 22 C10 34 10 46 4 60 C14 56 22 48 28 40Z', f: ['M38 32 C38 18 50 14 60 18 C58 24 60 28 62 29Z', 'M42 51 C42 62 54 66 62 62 C60 58 62 54 64 53Z'], s: 'M88 44 C80 46 74 50 74 56 C82 56 90 52 92 48Z', e: [108, 37, 3.8], g: 94, m: 'M132 42 C124 43 118 44 112 43' },
    eel: { b: 'M8 54 C20 34 34 34 46 46 C56 56 66 56 76 42 C86 28 104 22 120 30 C128 33 132 38 128 42 C122 46 112 42 104 42 C94 42 90 52 82 60 C68 74 48 72 36 58 C28 50 20 50 8 54Z', t: '', f: ['M34 37 C46 26 58 42 64 47 C58 50 52 50 46 46Z', 'M84 33 C92 18 108 16 114 27 C102 24 92 26 84 33Z'], s: 'M100 40 C94 42 92 46 94 50 C100 48 104 45 104 42Z', e: [115, 33, 3.4], g: 105 },
    sun: { b: 'M36 40 C44 14 90 6 114 38 C118 42 116 45 112 48 C90 74 44 66 36 40Z', t: 'M42 40 C34 32 26 24 16 22 C22 34 22 48 16 60 C28 58 36 50 42 40Z', f: ['M52 20 C56 4 78 0 96 10 C92 14 92 16 94 19Z', 'M54 60 C60 76 80 78 94 68 C90 66 90 64 92 62Z'], s: 'M82 44 C74 44 68 50 68 56 C76 56 84 52 86 48Z', e: [102, 35, 4.6], g: 88 },
    cat: { b: 'M22 44 C40 30 74 24 100 26 C118 28 128 38 126 46 C124 54 108 58 92 58 C64 58 40 54 22 44Z', t: 'M28 44 C18 38 12 28 4 28 C10 38 10 50 4 62 C14 60 22 52 28 44Z', f: ['M70 28 C70 14 80 10 88 14 C86 20 86 24 90 26Z', 'M44 52 C48 62 58 64 66 61 C64 58 64 57 66 56Z'], s: 'M90 52 C80 54 74 60 76 66 C84 66 92 60 94 56Z', e: [110, 36, 3.6], g: 96, w: 1, m: 'M126 47 C120 50 114 50 110 48' },
    puff: { b: 'M36 42 C36 16 62 8 84 12 C106 14 118 30 118 42 C118 60 100 72 78 70 C54 70 36 62 36 42Z', t: 'M40 42 C32 36 26 30 18 32 C22 38 22 46 18 54 C26 54 34 48 40 42Z', f: ['M58 16 C56 6 66 2 74 6 C72 10 74 11 76 12Z', 'M60 68 C60 76 68 78 74 74 C72 72 74 71 74 70Z'], s: 'M84 44 C74 42 68 48 70 54 C78 56 86 52 88 48Z', e: [102, 32, 5.4], g: 0, k: 1, m: 'M118 45 C113 48 110 47 108 45' },
    ray: { b: 'M124 42 C112 34 104 30 96 22 C86 10 72 6 60 10 C60 20 52 32 38 40 C52 48 60 60 60 70 C72 74 86 70 96 60 C104 52 112 50 124 42Z', t: 'M42 40 C30 36 18 44 4 38 C16 52 32 48 42 44Z', f: [], s: '', e: [106, 36, 3.2], g: 0, r: 1 },
    angler: { b: 'M34 46 C40 22 70 12 96 22 C112 28 122 36 122 42 L104 48 L122 54 C112 68 88 72 66 68 C48 66 36 58 34 46Z', t: 'M40 46 C30 40 24 30 14 30 C20 40 20 52 14 64 C24 62 34 54 40 46Z', f: ['M46 28 C44 14 54 10 62 14 C60 18 62 20 64 21Z', 'M52 64 C52 74 62 78 70 72 C68 70 68 69 70 68Z'], s: 'M76 48 C66 48 60 54 60 60 C70 60 78 58 80 52Z', e: [98, 32, 4.6], g: 0, a: 1 },
    sail: { b: 'M26 48 C44 34 82 32 106 40 C116 42 126 44 136 45 C126 49 116 52 106 54 C80 62 46 60 26 48Z', t: 'M32 48 C24 40 20 28 10 20 C16 36 16 56 10 72 C20 66 26 56 32 48Z', f: ['M44 40 C40 18 56 4 92 6 C92 18 94 30 98 38Z', 'M52 58 C52 68 62 72 70 68 C68 64 70 62 72 60Z'], s: 'M88 50 C80 52 74 58 76 64 C84 62 90 58 92 54Z', e: [104, 45, 3.6], g: 92 },
  };
  function fish(sp) {
    const s = S[sp.sh] || S.dace, id = 'f' + (++gid), no = +sp.id.slice(3), c = sp.c, c2 = sp.c2, fin = sh(c2, -0.12), big = sp.r >= 3;
    let d = '<defs><linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset=".12" stop-color="' + sh(c, -0.25) + '"/><stop offset=".45" stop-color="' + c + '"/><stop offset=".85" stop-color="' + sh(c2, 0.1) + '"/></linearGradient>' +
      '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + sh(c2, 0.15) + '"/><stop offset="1" stop-color="' + sh(c, -0.1) + '"/></linearGradient><clipPath id="' + id + 'c"><path d="' + s.b + '"/></clipPath>' +
      (big ? '<radialGradient id="' + id + 'g"><stop offset="0" stop-color="' + sh(c2, 0.2) + '" stop-opacity=".55"/><stop offset="1" stop-color="' + c2 + '" stop-opacity="0"/></radialGradient>' : '') + '</defs>';
    if (big) d += '<ellipse cx="70" cy="42" rx="70" ry="38" fill="url(#' + id + 'g)"/>';
    const ff = 'url(#' + id + 'f)';
    if (s.t) d += P(s.t, ff) + L('M' + (sp.sh === 'ray' ? '34 42 L18 43' : '30 42 L16 34 M30 42 L15 48'), sh(c, -0.35), 1.2, ' opacity=".6"');
    for (const f of s.f) d += P(f, ff);
    if (sp.sh === 'sail') d += L('M54 38 C52 26 56 16 62 10 M66 36 C64 24 68 14 74 7 M78 36 C78 24 80 14 84 7', sh(c, -0.35), 1.2, ' opacity=".6"');
    if (s.k) for (let i = 0; i < 9; i++) { const a = Math.PI * (0.62 + i * 0.16), x = 77 + 40 * Math.cos(a), y = 41 + 30 * Math.sin(a); d += P('M' + (x - 3).toFixed(1) + ' ' + y.toFixed(1) + ' L' + (77 + 49 * Math.cos(a)).toFixed(1) + ' ' + (41 + 38 * Math.sin(a)).toFixed(1) + ' L' + (x + 3).toFixed(1) + ' ' + (y + 1).toFixed(1) + 'Z', fin); }
    d += P(s.b, 'url(#' + id + 'b)');
    // pattern, by place in the pool: bands, spots, scales, a side line, patches
    let p = ''; const dk = sh(c, -0.4), lt = sh(c2, 0.25), k = (no * 3 + sp.sh.length + hx(c)[0]) % 5;
    if (k === 0) for (let x = 44; x < 96; x += 13) p += L('M' + x + ' 6 C' + (x + 7) + ' 28 ' + (x + 7) + ' 50 ' + x + ' 76', dk, 5, ' opacity=".5"');
    else if (k === 1) for (let i = 0; i < 16; i++) p += C(42 + (i * 23) % 56, 20 + (i * 17) % 40, 1.8 + i % 3 * 0.8, i % 2 ? lt : dk, ' opacity=".65"');
    else if (k === 2) for (let y = 18; y < 66; y += 8) for (let x = 38 + (y % 16 ? 5 : 0); x < 90; x += 10) p += L('M' + x + ' ' + y + ' q5 4 0 8', dk, 1.3, ' opacity=".45"');
    else if (k === 3) p += L('M20 44 C50 34 80 34 122 42', lt, 4, ' opacity=".8"') + L('M20 50 C50 41 80 41 122 47', dk, 1.6, ' opacity=".5"');
    else for (let i = 0; i < 5; i++) p += '<ellipse cx="' + (46 + i * 13) + '" cy="' + (26 + i % 2 * 14) + '" rx="' + (6 + i % 3 * 2) + '" ry="5" fill="' + (i % 2 ? dk : lt) + '" opacity=".5"/>';
    d += '<g clip-path="url(#' + id + 'c)">' + p + '<path d="M20 26 C50 10 96 12 126 34 L126 6 L20 6Z" fill="#fff" opacity=".13"/></g>' + L(s.b, INK, 2);
    if (s.r) d += L('M58 40 C74 36 92 38 108 41', dk, 1.4, ' opacity=".6"') + C(106, 48, 3.2, '#fff', ' stroke="' + INK + '" stroke-width="1.4"') + C(107, 48, 1.7, INK);
    if (s.g) d += L('M' + s.g + ' ' + (s.e[1] - 8) + ' q-7 10 0 19', dk, 1.8, ' opacity=".75"');
    if (s.s) d += P(s.s, ff, ' stroke-width="1.6"');
    if (s.w) d += L('M124 44 C132 40 136 34 138 28 M123 50 C130 54 134 60 134 66 M116 54 C118 62 116 68 112 72', INK, 1.8);
    if (s.m) d += L(s.m, INK, 1.6);
    if (s.a) d += L('M92 21 C94 6 112 2 122 12', INK, 2) + C(124, 16, 8, sh(c2, 0.2), ' opacity=".35"') + C(124, 16, 4.2, sh(c2, 0.4), ' stroke="' + INK + '" stroke-width="1.4"') + '<path d="M121 43 l-3 5 l-3 -4 l-3 4.5 l-3 -3.5 M121 53.5 l-3 -5 l-3 4 l-3 -4.5 l-3 3" fill="#fff8e0" stroke="' + INK + '" stroke-width="1"/>';
    const [ex, ey, er] = s.e; d += C(ex, ey, er, sp.r === 4 ? '#ffe07a' : '#fdf8ea', ' stroke="' + INK + '" stroke-width="1.5"') + C(ex + er * 0.2, ey, er * 0.55, INK) + C(ex + er * 0.42, ey - er * 0.35, er * 0.22, '#fff');
    if (sp.r === 4) d += P('M88 14 l-2 -10 l6 5 l4 -8 l4 8 l6 -5 l-2 10Z', '#f5c242', ' stroke-width="1.5" transform="translate(' + (ex - 98) + ' ' + (ey - er - (sp.sh === 'carp' ? 20 : sp.sh === 'ray' ? 19 : 16)) + ') rotate(' + (sp.sh === 'ray' ? 24 : 12) + ' 98 12) scale(.95)"');
    return svg(140, 80, d);
  }
  const G = (id, a, b) => '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>';
  const POLES = { willow: ['#8a6a42', '#c9b48a', ''], ash: ['#b8986a', '#e8dcc0', ''], cane: ['#d8b050', '#8a5a2a', 'ring'], iron: ['#4a3a34', '#8a8a92', 'ring'], glow: ['#4a6a68', '#7af0d8', 'orb'], ember: ['#7a2a1a', '#ff9a3a', 'orb'], storm: ['#3a3a78', '#a0e0ff', 'orb'], lamp: ['#6a4a1a', '#ffe07a', 'lamp'], tide: ['#b02a5a', '#ffd0e4', 'pearl'] };
  function pole(id) {
    const [a, b, x] = POLES[id] || POLES.willow; let d = '<defs>' + G('pa' + (++gid), sh(a, 0.25), sh(a, -0.25)) + '</defs>'; const f = 'url(#pa' + gid + ')';
    d += L('M72 8 C76 26 76 40 74 52', '#d8e0e8', 1.2) + L('M74 52 c0 6 -7 6 -7 1', '#c0c8d0', 1.8);
    d += P('M10 72 L68 6 L73 8 L18 77Z', f) + P('M9 73 L25 55 L31 60 L17 78Z', sh(a, -0.35)) + L('M14 70 l5 5 M18 65 l5 5 M22 61 l5 5', b, 1.6);
    d += C(36, 56, 7.5, sh(b, -0.1), ' stroke="' + INK + '" stroke-width="2"') + C(36, 56, 3, sh(a, -0.3)) + L('M36 56 L45 60', INK, 2);
    for (const [x0, y0] of [[44, 34], [56, 21], [67, 9]]) d += C(x0 + 2, y0 + 2, 2.6, 'none', ' stroke="' + sh(b, 0.1) + '" stroke-width="1.8"');
    if (x === 'ring') d += L('M38 41 l5 5 M51 26 l5 5', b, 3);
    if (x === 'orb') d += C(71, 8, 10, b, ' opacity=".3"') + C(71, 8, 4.5, sh(b, 0.3), ' stroke="' + INK + '" stroke-width="1.5"');
    if (x === 'pearl') d += L('M30 49 l6 5 M42 36 l6 5 M54 23 l5 5', '#f5c242', 3.2) + C(71, 9, 13, b, ' opacity=".35"') + C(71, 9, 6, '#fff4fa', ' stroke="' + INK + '" stroke-width="1.6"') + C(69, 7, 2, '#fff');
    if (x === 'lamp') d += C(62, 22, 14, b, ' opacity=".3"') + L('M56 21 L62 15', INK, 1.6) + P('M56 18 h12 l2 12 h-16Z', '#ffd24a') + P('M56 18 l6 -5 l6 5Z', '#8a5a2a') + P('M53 30 h18 v3 h-18Z', '#8a5a2a');
    return svg(84, 84, d);
  }
  const LURES = {
    bread: () => C(32, 34, 17, '#e0b878', ' stroke="' + INK + '" stroke-width="2"') + C(27, 28, 5, '#f4dcae') + C(38, 40, 2, '#a8783a') + C(28, 42, 1.6, '#a8783a') + C(40, 30, 1.6, '#a8783a'),
    grub: () => C(32, 34, 24, '#a0ffd0', ' opacity=".22"') + P('M14 40 C12 28 24 22 32 26 C42 20 54 28 50 40 C46 50 40 44 32 44 C26 50 16 50 14 40Z', '#8fe8b0') + L('M24 26 q-3 10 1 20 M34 26 q-3 9 0 18 M43 25 q-2 10 0 20', '#3f8a5a', 1.6) + C(47, 33, 2, INK),
    spin: () => P('M32 8 C44 12 46 28 32 36 C18 28 20 12 32 8Z', '#e0b040') + L('M27 14 C23 20 24 26 29 30', '#fff2b0', 2.5) + C(32, 40, 4, '#c03a2a', ' stroke="' + INK + '" stroke-width="1.6"') + L('M32 44 V50 M32 50 c0 8 -9 8 -9 1 M32 50 c0 8 9 8 9 1', '#c8d0d8', 2.2),
    jig: () => C(32, 20, 11, '#7a8490', ' stroke="' + INK + '" stroke-width="2"') + C(28, 17, 3, '#c0c8d0') + C(36, 19, 2.2, INK) + P('M24 29 L18 48 L26 42 L30 52 L34 42 L40 50 L46 44 L40 29Z', '#b04a5a') + L('M44 40 c8 4 4 16 -4 13', '#c8d0d8', 2.2),
    fly: () => P('M30 30 C12 22 10 10 14 6 C26 8 34 18 34 28Z', '#e8e0cc') + P('M34 30 C40 12 50 8 56 10 C56 22 46 30 36 32Z', '#7ab0c8') + P('M26 30 h16 v7 h-16Z', '#5a3a2a') + L('M30 30 v7 M35 30 v7', '#e0b040', 2) + L('M42 34 c14 4 8 22 -4 16', '#c8d0d8', 2.2),
    efly: () => C(32, 30, 25, '#ff9a3a', ' opacity=".25"') + P('M30 30 C12 22 10 10 14 6 C26 8 34 18 34 28Z', '#ff7a2a') + P('M34 30 C40 12 50 8 56 10 C56 22 46 30 36 32Z', '#ffd060') + P('M26 30 h16 v7 h-16Z', '#6a1f14') + L('M30 30 v7 M35 30 v7', '#ffe08a', 2) + L('M42 34 c14 4 8 22 -4 16', '#c8d0d8', 2.2),
    moon: () => C(32, 32, 24, '#c0d8ff', ' opacity=".2"') + P('M12 32 C22 18 42 18 54 31 C42 44 22 44 12 32Z', '#c8d4ec') + P('M16 32 L6 22 L8 42Z', '#90a0c8') + L('M18 30 C28 24 38 24 48 29', '#fff', 2.4) + C(45, 30, 2.6, INK) + L('M32 41 c0 10 -9 9 -9 3', '#c8d0d8', 2.2),
    spoon: () => C(32, 28, 25, '#ffe07a', ' opacity=".28"') + P('M32 4 C46 10 46 34 32 42 C18 34 18 10 32 4Z', '#f5c242') + L('M27 11 C22 20 23 28 28 34', '#fff6c8', 3) + C(32, 9, 2, INK) + L('M32 42 V48 M32 48 c0 9 -9 9 -9 2 M32 48 c0 9 9 9 9 2', '#e8d8a0', 2.2),
  };
  const lure = id => svg(64, 64, (LURES[id] || LURES.bread)());
  const GC = [['#c9a868', '#8a6a3a'], ['#6f8a5a', '#3f5236'], ['#5a78a8', '#e8c060'], ['#b8483a', '#f5c242'], ['#b02a5a', '#ffe0ee']];
  function gear(id) {
    const n = Math.max(0, Math.min(4, +id.slice(-1) - 1)), k = id.slice(0, -1), [a, b] = GC[n], lk = n === 3, my = n === 4; let d = lk || my ? C(32, 32, 30, my ? '#ff6aa8' : '#ffd86a', ' opacity=".2"') : '';
    if (k === 'hat') d += P('M4 42 C14 34 50 34 60 42 C56 52 8 52 4 42Z', a) + P('M16 40 C16 16 24 12 32 14 C42 12 48 18 48 40 C38 44 26 44 16 40Z', sh(a, 0.12)) + P('M16 34 C26 38 38 38 48 34 L48 40 C38 44 26 44 16 40Z', b) + (n === 2 ? C(32, 28, 5, '#ffe07a', ' stroke="' + INK + '" stroke-width="1.6"') : '') + (lk ? L('M40 34 c8 -2 10 8 3 8 M24 35 c-8 -2 -9 7 -3 8', '#d8e0e8', 2) + P('M44 22 C52 12 58 14 58 18 C54 22 50 25 46 27Z', '#7ad0c0', ' stroke-width="1.5"') : '');
    else if (k === 'vest') d += P('M14 12 L26 6 L32 20 L38 6 L50 12 L48 56 L34 58 L32 24 L30 58 L16 56Z', a) + P('M19 32 h9 v9 h-9Z', sh(a, -0.25), ' stroke-width="1.5"') + P('M37 32 h8 v9 h-8Z', sh(a, -0.25), ' stroke-width="1.5"') + P('M19 45 h9 v8 h-9Z', b, ' stroke-width="1.5"') + P('M37 45 h8 v8 h-8Z', b, ' stroke-width="1.5"') + (n > 1 ? L('M18 18 l7 -4 M46 18 l-7 -4', b, 3) : '') + (lk ? C(41, 24, 3, '#7ad0c0', ' stroke="' + INK + '" stroke-width="1.3"') + L('M22 24 l4 3', '#d8e0e8', 2) : '');
    else if (k === 'boots') d += P('M10 8 h16 v30 c8 4 10 8 10 14 h-26Z', sh(a, -0.12)) + P('M30 10 h16 v28 c8 4 12 9 12 16 h-28Z', a) + P('M29 52 h30 v5 h-30Z', b) + P('M30 10 h16 v6 h-16Z', b) + P('M10 8 h16 v6 h-16Z', b) + (lk ? L('M35 26 q4 -5 7 0 q-3 7 -7 0', '#fff2b0', 1.8) : '');
    else d += L('M8 58 L30 34', INK, 7) + L('M8 58 L30 34', sh(b, 0.1), 4) + P('M28 32 C20 12 52 2 58 20 C60 36 38 44 28 32Z', 'rgba(255,255,255,.08)', ' stroke-width="6"') + L('M28 32 C20 12 52 2 58 20 C60 36 38 44 28 32Z', a, 3.4) + L('M30 34 C30 52 48 56 56 28 M36 36 C40 46 48 44 52 32 M30 22 L48 48 M40 12 L55 38 M56 18 L36 46 M46 9 L30 40', lk ? '#ffe9a0' : '#e8e0d0', 1.3, ' opacity=".85"');
    if (my) { const [x, y] = { hat: [32, 27], vest: [32, 26], boots: [38, 28], net: [28, 35] }[k]; d += C(x, y, 5, '#fff4fa', ' stroke="' + INK + '" stroke-width="1.6"') + C(x - 1.5, y - 1.5, 1.5, '#fff') + (k === 'hat' ? P('M20 18 L18 6 L26 13 L32 3 L38 13 L46 6 L44 18Z', '#f5c242', ' stroke-width="1.6"') : ''); }
    return svg(64, 64, d);
  }
  function pearl() { return svg(64, 64, C(32, 32, 28, '#ff9ac4', ' opacity=".22"') + C(32, 32, 18, '#f4dce8', ' stroke="' + INK + '" stroke-width="2.4"') + '<path d="M20 40 C28 50 44 46 47 32 C48 44 40 50 32 50 C26 50 22 46 20 40Z" fill="#d08ab0" opacity=".6"/>' + C(26, 26, 5, '#fff')); }
  function box(n) {
    const [a, b] = [['#8a949c', '#5a646c'], ['#a8743e', '#5a3a1e'], ['#d8a848', '#7a5220'], ['#5a7a9a', '#d8c080'], ['#7a3a5a', '#f5c242']][Math.max(0, Math.min(4, n | 0))];
    let d = L('M22 18 C22 6 42 6 42 18', INK, 6) + L('M22 18 C22 6 42 6 42 18', b, 3) + P('M6 18 h52 v14 h-52Z', sh(a, 0.15)) + P('M6 32 h52 v24 h-52Z', a) + P('M27 28 h10 v10 h-10Z', b) + C(32, 33, 1.6, INK);
    if (n > 1) d += L('M12 18 V56 M52 18 V56', b, 3.4); if (n > 2) d += P('M10 41 h12 v9 h-12Z', b, ' stroke-width="1.5"') + P('M42 41 h12 v9 h-12Z', b, ' stroke-width="1.5"');
    return svg(64, 64, d);
  }
  // A cooked dish: c the color of its food, r how grand it is (0 bowl, 2 pan, 3 platter, 4 the long table).
  function dish(o) {
    const c = o.c, lt = sh(c, 0.35), dk = sh(c, -0.35), steam = L('M24 16 q-5 -5 0 -10 M34 14 q-5 -5 0 -10 M44 16 q-5 -5 0 -10', '#fff', 2.4, ' opacity=".55"'); let d = o.r >= 3 ? C(32, 34, 30, lt, ' opacity=".25"') : '';
    if (o.r === 0) d += P('M8 30 H56 C56 48 46 56 32 56 C18 56 8 48 8 30Z', '#8a5a34') + '<ellipse cx="32" cy="30" rx="24" ry="8" fill="' + c + '" stroke="' + INK + '" stroke-width="2"/>' + P('M20 29 q8 -8 18 0 l6 -4 v8 l-6 -3 q-10 6 -18 -1Z', lt, ' stroke-width="1.4"') + C(44, 31, 2, '#7ab04a') + C(17, 31, 1.8, '#7ab04a') + L('M14 40 C20 50 30 52 40 50', '#c08a54', 2);
    else if (o.r === 2) d += L('M50 38 L62 30', INK, 7) + L('M50 38 L62 30', '#7a5030', 4) + '<ellipse cx="29" cy="40" rx="26" ry="15" fill="#3a3a42" stroke="' + INK + '" stroke-width="2"/><ellipse cx="29" cy="37" rx="21" ry="10" fill="' + dk + '"/>' + P('M13 37 q9 -11 22 -2 l8 -5 v13 l-8 -5 q-13 8 -22 -1Z', c, ' stroke-width="1.6"') + L('M20 34 l3 6 M26 33 l3 7', dk, 1.6) + C(40, 42, 2.4, '#e8503a') + C(15, 43, 2, '#7ab04a');
    else { d += '<ellipse cx="32" cy="44" rx="29" ry="12" fill="' + (o.r === 4 ? '#f5c242' : '#c8d0d8') + '" stroke="' + INK + '" stroke-width="2"/><ellipse cx="32" cy="42" rx="23" ry="8" fill="' + (o.r === 4 ? '#fff2b8' : '#eef2f6') + '"/>' + P('M10 38 C18 22 36 22 46 34 L57 26 C54 34 54 40 57 47 L46 41 C36 50 18 50 10 38Z', c) + L('M26 28 q5 9 0 17 M34 28 q5 9 0 17', lt, 2.4) + C(17, 36, 2, INK) + C(27, 49, 3, '#f0d040', ' stroke="' + INK + '" stroke-width="1.2"') + C(38, 49, 3, '#e8503a', ' stroke="' + INK + '" stroke-width="1.2"') + L('M20 26 q3 -8 9 -8 M22 25 q8 -3 11 -9', '#6aa048', 2.4); if (o.r === 4) d += C(48, 48, 3, '#8aa8e8', ' stroke="' + INK + '" stroke-width="1.2"') + C(16, 48, 3, '#7ac0a0', ' stroke="' + INK + '" stroke-width="1.2"'); }
    return svg(64, 64, d + steam);
  }
  const fillet = c => svg(64, 64, P('M6 38 C14 18 38 12 58 22 C54 40 34 52 14 48 C10 47 6 44 6 38Z', c) + P('M6 38 C14 18 38 12 58 22 C40 20 20 28 12 44 C8 43 6 41 6 38Z', sh(c, 0.45), ' stroke-width="1.4"') + L('M22 41 q8 -4 8 -14 M32 41 q9 -5 9 -16 M42 36 q7 -5 8 -12', sh(c, 0.5), 2));
  // Dungeon ingredients (v214): g game, p Rift Pepper, and a herb for each hazard.
  const leaf = (x, y, a, c, k) => '<g transform="translate(' + x + ' ' + y + ') rotate(' + a + ') scale(' + (k || 1) + ')">' + P('M0 0 C-11 -8 -9 -22 0 -30 C9 -22 11 -8 0 0Z', c) + L('M0 -3 V-22', sh(c, -0.35), 1.8) + '</g>';
  const ING = {
    g: () => P('M14 42 C4 26 18 10 34 14 C50 16 54 34 42 42 C34 50 22 52 14 42Z', '#b8604a') + P('M20 38 C14 28 22 20 32 21 C42 22 44 32 37 36 C31 42 25 43 20 38Z', '#e0a088', ' stroke-width="1.4"') + L('M42 42 L52 52', INK, 9) + L('M42 42 L52 52', '#f2ede2', 5) + C(55, 50, 4, '#f2ede2', ' stroke="' + INK + '" stroke-width="1.6"') + C(50, 56, 4, '#f2ede2', ' stroke="' + INK + '" stroke-width="1.6"'),
    p: () => L('M32 16 C32 8 38 6 42 7', INK, 6) + L('M32 16 C32 8 38 6 42 7', '#5a8a3a', 3.4) + P('M22 20 C26 12 40 12 43 20 C47 36 36 52 18 58 C24 46 18 34 22 20Z', '#e0463a') + L('M28 22 C26 32 29 40 26 47', '#ff9a80', 3),
    burn: () => leaf(32, 56, 0, '#8fd8d0', 1.3) + leaf(32, 54, -48, '#7fd0c8') + leaf(32, 54, 48, '#7fd0c8') + C(22, 22, 2, '#f4ffff') + C(43, 20, 2, '#f4ffff'),
    wither: () => L('M32 26 V12 M32 18 l-9 -8 M32 18 l9 -8', '#6a9a48', 4) + P('M22 28 C28 22 38 22 43 28 C48 38 40 46 36 60 C32 52 30 52 26 58 C26 46 16 40 22 28Z', '#c0a050') + L('M25 34 h10 M30 42 h9', '#7a6020', 2),
    drain: () => L('M32 58 C32 44 30 36 32 22', '#4a8a30', 4) + C(20, 30, 9, '#6ab84a', ' stroke="' + INK + '" stroke-width="2"') + C(44, 28, 9, '#6ab84a', ' stroke="' + INK + '" stroke-width="2"') + C(32, 16, 10, '#84d060', ' stroke="' + INK + '" stroke-width="2"') + C(21, 45, 7, '#6ab84a', ' stroke="' + INK + '" stroke-width="2"') + C(43, 44, 7, '#6ab84a', ' stroke="' + INK + '" stroke-width="2"'),
    gloom: () => L('M32 60 V34', '#5a8a3a', 4) + leaf(32, 56, 58, '#5a8a3a', 0.6) + C(32, 24, 20, '#ffe080', ' opacity=".35"') + P('M18 16 C22 20 26 14 32 8 C38 14 42 20 46 16 C50 32 42 38 32 38 C22 38 14 32 18 16Z', '#f0c040') + C(32, 27, 4, '#fff6c0'),
    crush: () => P('M16 12 L44 8 L50 50 L22 57Z', '#8a7a6a') + P('M44 8 L52 14 L56 48 L50 50Z', '#5a4c40') + L('M22 18 L27 50 M31 15 L33 32 M36 30 L42 48 M40 14 L41 24', '#5a4c40', 2.4),
  };
  const ing = k => svg(64, 64, (ING[k] || ING.g)());
  // Hesper, who runs the Hold's kitchen: headscarf, gray curls, ladle.
  function hesper() {
    return svg(96, 96, '<circle cx="48" cy="48" r="46" fill="#3f2a22"/><circle cx="48" cy="42" r="34" fill="#ffb050" opacity=".18"/>' +
      P('M12 94 C12 72 26 64 48 64 C70 64 84 72 84 94Z', '#8a4a3a') + P('M33 67 L30 94 H66 L63 67 C54 73 42 73 33 67Z', '#f2ead8') + L('M33 82 h30', '#c8a860', 2.4) +
      P('M30 36 C28 56 36 66 48 66 C60 66 68 56 66 36Z', '#a86e4c') + C(29, 44, 5.5, '#c8c4c0', ' stroke="' + INK + '" stroke-width="2"') + C(67, 44, 5.5, '#c8c4c0', ' stroke="' + INK + '" stroke-width="2"') + C(30, 53, 4.5, '#c8c4c0', ' stroke="' + INK + '" stroke-width="2"') + C(66, 53, 4.5, '#c8c4c0', ' stroke="' + INK + '" stroke-width="2"') +
      P('M27 40 C24 14 38 8 48 8 C58 8 72 14 69 40 C60 30 36 30 27 40Z', '#4f8a78') + C(40, 17, 2.2, '#f0e0a0') + C(52, 15, 2.2, '#f0e0a0') + C(60, 24, 2.2, '#f0e0a0') + C(34, 27, 2.2, '#f0e0a0') + C(47, 25, 2.2, '#f0e0a0') +
      L('M37 44 q4 -4 8 0 M52 44 q4 -4 8 0', INK, 2.6) + L('M41 54 q7 7 15 0', '#6a2e22', 2.8) + P('M46 46 q3 -2 5 0 q1 5 -2.500 5 q-3.500 0 -2.500 -5Z', '#94593a', ' stroke-width="1.4"') + C(37, 51, 3, '#d8765a', ' opacity=".5"') + C(60, 51, 3, '#d8765a', ' opacity=".5"') +
      L('M78 92 L72 62', INK, 7) + L('M78 92 L72 62', '#c8a060', 3.6) + P('M62 52 C62 64 80 66 81 54Z', '#b8c0c8'));
  }
  // The kitchen fire, for a dish cooked by hand. 640 x 260.
  function hearth(c) {
    let d = '<defs><radialGradient id="hl"><stop offset="0" stop-color="#ffb347" stop-opacity=".8"/><stop offset="1" stop-color="#ff7a20" stop-opacity="0"/></radialGradient></defs><rect width="640" height="260" fill="#1c120d"/>';
    for (let y = 0; y < 6; y++) for (let x = -1; x < 9; x++) d += '<rect x="' + (x * 80 + (y % 2) * 40 + 2) + '" y="' + (y * 40 + 2) + '" width="76" height="36" rx="4" fill="' + ['#2c1f18', '#33251c', '#281b15'][(x + y * 2 + 3) % 3] + '"/>';
    d += '<path d="M190 260 V120 C190 50 450 50 450 120 V260Z" fill="#0d0806" stroke="#6b4c26" stroke-width="8"/><circle cx="320" cy="210" r="190" fill="url(#hl)"/>';
    d += '<path d="M240 232 C226 200 256 190 258 164 C282 184 276 200 288 208 C290 182 312 172 314 146 C344 172 334 198 346 206 C356 192 354 182 366 172 C382 200 412 204 398 232Z" fill="#ff8a2a"/><path d="M268 234 C262 214 282 206 286 192 C300 206 298 216 306 220 C312 204 322 198 324 184 C342 204 336 216 344 222 C352 214 354 208 360 204 C366 218 378 222 370 234Z" fill="#ffd860"/>';
    d += '<path d="M226 238 L420 226 M224 226 L416 240" stroke="#1a0f0a" stroke-width="18" stroke-linecap="round"/><path d="M226 238 L420 226 M224 226 L416 240" stroke="#6a4426" stroke-width="12" stroke-linecap="round"/>';
    d += '<path d="M236 60 V96 M404 60 V96 M236 98 C236 74 404 74 404 98" fill="none" stroke="#2a2a30" stroke-width="7"/><path d="M228 100 H412 C414 150 388 184 320 184 C252 184 226 150 228 100Z" fill="#34343c" stroke="#120c0a" stroke-width="5"/><ellipse cx="320" cy="101" rx="92" ry="17" fill="' + c + '" stroke="#120c0a" stroke-width="5"/><ellipse cx="290" cy="98" rx="14" ry="5" fill="' + sh(c, 0.4) + '"/><ellipse cx="346" cy="104" rx="18" ry="5" fill="' + sh(c, 0.4) + '"/><path d="M250 124 C254 150 270 164 292 170" fill="none" stroke="#6a6a76" stroke-width="6" stroke-linecap="round"/>';
    d += '<path d="M40 150 H150 M490 150 H600" stroke="#6b4420" stroke-width="12"/><path d="M60 144 v-34 h26 v34Z M108 144 v-24 h20 v24Z M510 144 v-28 h24 v28Z M556 144 v-40 h22 v40Z" fill="#8a6a42" stroke="#140d0a" stroke-width="3"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260" preserveAspectRatio="xMidYMid slice" width="1280" height="520">' + d + '</svg>';
  }
  // Marlow the fishmonger: oilskin hat, white beard, striped apron, a fish under one arm.
  function monger() {
    return svg(96, 96, '<circle cx="48" cy="48" r="46" fill="#22383f"/><circle cx="48" cy="40" r="34" fill="#ffc860" opacity=".16"/>' +
      P('M12 94 C12 70 26 62 48 62 C70 62 84 70 84 94Z', '#3f6b78') + P('M32 66 L36 94 H62 L65 66 C54 72 42 72 32 66Z', '#efe6d2') + L('M40 70 V94 M48 71 V94 M57 70 V94', '#b04a3a', 3) +
      P('M31 34 C30 54 36 62 48 62 C60 62 66 54 65 34Z', '#d8a07a') + P('M30 44 C30 66 40 74 48 74 C56 74 66 66 66 44 C62 52 56 51 48 51 C40 51 34 52 30 44Z', '#f2ede2') + L('M41 58 q7 5 14 0', '#8a4a3a', 2.4) + P('M44 42 q4 -4 8 0 q2 9 -4 9 q-6 0 -4 -9Z', '#c88a66', ' stroke-width="1.6"') +
      C(40, 40, 2.4, INK) + C(56, 40, 2.4, INK) + L('M35 35 q5 -3 9 0 M52 35 q5 -3 9 0', '#f2ede2', 3) +
      P('M18 34 C28 27 68 27 78 34 C74 40 22 40 18 34Z', '#d8a838') + P('M30 31 C30 12 40 8 48 8 C56 8 66 12 66 31 C56 34 40 34 30 31Z', '#e8bc4a') + L('M31 28 C42 31 54 31 65 28', '#7a5220', 3) +
      '<g transform="translate(50 66) rotate(-14) scale(.36)">' + P(S.carp.t, '#a8c8d8', ' stroke-width="4"') + P(S.carp.b, '#7aa0b8', ' stroke-width="4"') + C(104, 37, 5, '#fff') + C(105, 37, 3, INK) + '</g>');
  }
  // Marlow's Cup: n 0 gold, 1 silver, 2 bronze.
  function cup(n) {
    const a = ['#f5c242', '#cfd6dc', '#c98a52'][n] || '#f5c242', b = sh(a, -0.3), l = sh(a, 0.5);
    return svg(64, 64, L('M16 14 C2 12 4 32 20 32 M48 14 C62 12 60 32 44 32', INK, 7) + L('M16 14 C2 12 4 32 20 32 M48 14 C62 12 60 32 44 32', b, 3.6) + P('M14 8 H50 C50 30 44 40 36 42 V48 H28 V42 C20 40 14 30 14 8Z', a) + P('M18 52 C18 48 46 48 46 52 V58 H18Z', b) + L('M20 13 C20 24 23 31 27 35', l, 3) +
      P('M24 22 C29 15 37 16 41 22 L46 17 V28 L41 23 C37 29 29 29 24 22Z', b, ' stroke-width="1.5"') + C(29, 21.5, 1.3, INK));
  }
  // The pool behind the float: rock arch, water in the pool's own hue, lantern light. 640 x 260.
  function pond(hue) {
    const w = (s, l, a) => 'hsla(' + hue + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')'; let d = '<defs><linearGradient id="pw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + w(45, 34) + '"/><stop offset="1" stop-color="' + w(55, 10) + '"/></linearGradient><linearGradient id="pk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0908"/><stop offset="1" stop-color="' + w(25, 17) + '"/></linearGradient><radialGradient id="pl"><stop offset="0" stop-color="#ffd27a" stop-opacity=".75"/><stop offset="1" stop-color="#ffb040" stop-opacity="0"/></radialGradient></defs>';
    d += '<rect width="640" height="260" fill="url(#pk)"/>';
    d += '<path d="M0 0 H640 V120 C610 70 560 96 540 40 C500 20 470 46 420 26 C360 4 300 40 240 22 C190 8 150 50 100 38 C80 90 30 70 0 126Z" fill="#17100d"/><path d="M150 30 l8 34 l9 -36Z M300 30 l6 26 l8 -28Z M470 34 l8 40 l10 -40Z M380 18 l6 22 l7 -20Z" fill="#17100d"/>';
    d += '<rect y="118" width="640" height="142" fill="url(#pw)"/><path d="M0 118 C80 112 120 122 200 118 C300 113 380 123 460 118 C540 113 600 121 640 118" fill="none" stroke="' + w(60, 62, 0.5) + '" stroke-width="2"/>';
    for (let i = 0; i < 26; i++) { const x = (i * 97) % 620, y = 128 + (i * 41) % 122, l = 20 + (i * 13) % 50; d += '<path d="M' + x + ' ' + y + ' q' + l / 2 + ' -4 ' + l + ' 0" fill="none" stroke="' + w(60, 66, 0.22) + '" stroke-width="2"/>'; }
    d += '<path d="M0 260 V150 C30 140 70 152 96 176 C120 200 118 236 134 260Z" fill="#231812"/><path d="M0 150 C30 140 70 152 96 176" fill="none" stroke="#6b4c26" stroke-width="3"/>';
    d += '<circle cx="70" cy="104" r="120" fill="url(#pl)"/><path d="M46 156 V84 q0 -14 24 -10" fill="none" stroke="#4a3420" stroke-width="6"/><path d="M58 84 h24 l4 28 h-32Z" fill="#ffd66a" stroke="#1a100a" stroke-width="3"/><path d="M56 84 l14 -10 l14 10Z M52 112 h36 v6 h-36Z" fill="#6b4420" stroke="#1a100a" stroke-width="3"/>';
    d += '<path d="M560 260 c4 -50 -6 -70 -10 -90 M580 260 c0 -60 10 -80 8 -110 M604 260 c-2 -40 8 -60 16 -84" fill="none" stroke="' + w(35, 26) + '" stroke-width="6" stroke-linecap="round"/><ellipse cx="588" cy="146" rx="6" ry="18" fill="#5a3a22"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260" preserveAspectRatio="xMidYMax slice" width="1280" height="520">' + d + '</svg>';
  }
  // Weather over the pond (v209), laid on top of the pool picture. o: { w, night }. 640 x 260.
  function sky(o) {
    let d = '<defs><linearGradient id="sf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe8ea" stop-opacity=".1"/><stop offset=".55" stop-color="#dfe8ea" stop-opacity=".5"/><stop offset="1" stop-color="#dfe8ea" stop-opacity=".12"/></linearGradient><radialGradient id="sm"><stop offset="0" stop-color="#dfe8ff" stop-opacity=".6"/><stop offset="1" stop-color="#dfe8ff" stop-opacity="0"/></radialGradient></defs>';
    if (o.night) { d += '<rect width="640" height="260" fill="#060a24" opacity=".46"/><circle cx="330" cy="96" r="60" fill="url(#sm)"/><path d="M322 74 a24 24 0 1 0 26 32 a19 19 0 0 1 -26 -32Z" fill="#f2f0dc"/><path d="M296 150 h66 M306 164 h48 M314 180 h30" stroke="#e8ecff" stroke-width="3" stroke-linecap="round" opacity=".5"/>'; for (let i = 0; i < 9; i++) d += C(190 + (i * 83) % 270, 78 + (i * 31) % 34, 1.6 + i % 3 * 0.5, '#fff6d0', ' opacity=".8"'); }
    if (o.w === 'rain' || o.w === 'storm') { const n = o.w === 'storm' ? 90 : 60, t = o.w === 'storm' ? 12 : 5; d += '<rect width="640" height="260" fill="' + (o.w === 'storm' ? '#141030' : '#1c2c3c') + '" opacity="' + (o.w === 'storm' ? 0.4 : 0.22) + '"/>'; for (let i = 0; i < n; i++) { const x = (i * 157) % 660, y = (i * 89) % 230, l = 14 + i % 4 * 5; d += '<path d="M' + x + ' ' + y + ' l' + -t + ' ' + l + '" stroke="#cfe4f4" stroke-width="1.6" opacity="' + (0.35 + i % 3 * 0.12) + '"/>'; } for (let i = 0; i < 14; i++) d += '<ellipse cx="' + (130 + (i * 71) % 480) + '" cy="' + (136 + (i * 37) % 110) + '" rx="11" ry="3" fill="none" stroke="#dcf0ff" stroke-width="1.5" opacity=".55"/>'; }
    if (o.w === 'storm') d += '<path d="M232 0 L210 46 L230 50 L198 104 L250 42 L228 38 L250 0Z" fill="#fff6b8" stroke="#a890ff" stroke-width="3" transform="translate(156 76) scale(.5)"/>';
    if (o.w === 'fog') d += '<rect y="60" width="640" height="200" fill="url(#sf)"/>' + [[90, 118, 190, 17], [330, 104, 220, 15], [540, 132, 170, 18], [230, 158, 210, 15], [470, 184, 230, 16]].map(e => '<ellipse cx="' + e[0] + '" cy="' + e[1] + '" rx="' + e[2] + '" ry="' + e[3] + '" fill="#eef4f4" opacity=".26"/>').join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260" preserveAspectRatio="xMidYMax slice" width="1280" height="520">' + d + '</svg>';
  }
  // A small weather sign: 'day', 'night', 'rain', 'fog' or 'storm'.
  const cloud = c => P('M16 38 C6 38 6 25 16 25 C17 12 37 10 41 21 C54 18 59 38 46 38Z', c);
  const WX = {
    day: () => C(32, 32, 12, '#f5c242', ' stroke="' + INK + '" stroke-width="2"') + [0, 45, 90, 135, 180, 225, 270, 315].map(a => '<path d="M32 13 V6" stroke="#c98a1a" stroke-width="4" stroke-linecap="round" transform="rotate(' + a + ' 32 32)"/>').join(''),
    night: () => P('M38 10 A23 23 0 1 0 54 42 A19 19 0 0 1 38 10Z', '#c8d0f0'),
    rain: () => cloud('#a8bcc8') + L('M20 45 l-3 9 M33 45 l-3 9 M46 45 l-3 9', '#4a90c0', 4),
    fog: () => cloud('#d4dcdc') + L('M10 46 h40 M18 54 h38', '#8a9a9c', 4),
    storm: () => cloud('#7a78a0') + P('M34 36 L24 50 H32 L28 61 L43 45 H35 L40 36Z', '#f5d442', ' stroke-width="1.6"'),
  };
  const wx = k => svg(64, 64, (WX[k] || WX.day)());
  // Marlow's boats: 1 rowboat, 2 skiff with a lantern, 3 a covered boat with a sail.
  function boat(n) {
    const c = ['#9a6a3e', '#7a5436', '#4f6a78'][n - 1] || '#9a6a3e', w = L('M4 56 q7 -5 14 0 t14 0 t14 0 t14 0', '#5aa0c0', 3);
    let d = ''; if (n === 3) d += L('M32 42 V6', INK, 5) + L('M32 42 V6', '#8a6238', 2.4) + P('M35 8 C54 16 54 30 50 36 L35 37Z', '#f0e6cc') + P('M29 14 C18 20 14 30 16 36 L29 36Z', '#d8c8a0');
    if (n === 2) d += L('M50 42 V16 h-7', INK, 4) + C(42, 23, 12, '#ffd060', ' opacity=".35"') + P('M37 18 h10 l-1 11 h-8Z', '#ffd66a');
    d += P('M6 38 H58 C56 52 48 56 40 56 H22 C13 56 8 50 6 38Z', c) + P('M4 36 H60 V41 H4Z', sh(c, 0.3)) + L('M12 47 H52', sh(c, -0.35), 1.6);
    if (n === 1) d += P('M36 44 h10 v8 h-10Z', '#c8a878', ' stroke-width="1.4"') + L('M14 30 L46 56', INK, 4.5) + L('M14 30 L46 56', '#d0a870', 2.2);
    return svg(64, 64, d + w);
  }
  root.LHFish = Object.freeze({ sky, wx, boat, fish, pole, lure, gear, box, pond, pearl, dish, fillet, hearth, monger, cup, ing, hesper });
})(typeof window !== 'undefined' ? window : globalThis);
