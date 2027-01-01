/* lh-build 202701010710 */
/* Lanternhold illustrated sprites. Each sprite is drawn as layered SVG (outline, shading, rim light, detail),
   tinted per companion or biome, rendered once to an image and then drawn on the arena canvas. */
(function (root) {
  'use strict';
  const PX = root.LHSprites; if (!PX) return;
  // --- colour helpers ---
  function hsl(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; }
    return [h, s, l];
  }
  function hex(h, s, l) {
    const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
    return '#' + f(0) + f(8) + f(4);
  }
  const rot = (c, deg) => { if (!deg) return c; const [h, s, l] = hsl(c); return hex((h + deg + 360) % 360, s, l); };
  const lit = (c, dl) => { const [h, s, l] = hsl(c); return hex(h, s, Math.max(0, Math.min(1, l + dl))); };
  // --- svg helpers ---
  let gid = 0;
  function Ctx(hue) { this.hue = hue || 0; this.defs = []; }
  Ctx.prototype.t = function (c) { return rot(c, this.hue); };           // tinted colour
  Ctx.prototype.lg = function (stops, x1, y1, x2, y2) {                    // linear gradient, returns url()
    const id = 'g' + (++gid);
    this.defs.push('<linearGradient id="' + id + '" x1="' + (x1 == null ? 0 : x1) + '" y1="' + (y1 == null ? 0 : y1) + '" x2="' + (x2 == null ? 1 : x2) + '" y2="' + (y2 == null ? 1 : y2) + '">' +
      stops.map((c, i) => { const [col, op] = Array.isArray(c) ? c : [c, 1]; return '<stop offset="' + (i / Math.max(1, stops.length - 1)).toFixed(3) + '" stop-color="' + col + '"' + (op < 1 ? ' stop-opacity="' + op + '"' : '') + '/>'; }).join('') + '</linearGradient>');
    return 'url(#' + id + ')';
  };
  Ctx.prototype.rg = function (stops, cx, cy, r) {
    const id = 'g' + (++gid);
    this.defs.push('<radialGradient id="' + id + '" cx="' + (cx == null ? 0.5 : cx) + '" cy="' + (cy == null ? 0.5 : cy) + '" r="' + (r == null ? 0.5 : r) + '">' +
      stops.map((c, i) => { const [col, op] = Array.isArray(c) ? c : [c, 1]; return '<stop offset="' + (i / Math.max(1, stops.length - 1)).toFixed(3) + '" stop-color="' + col + '"' + (op < 1 ? ' stop-opacity="' + op + '"' : '') + '/>'; }).join('') + '</radialGradient>');
    return 'url(#' + id + ')';
  };
  // A material: body gradient from a base colour, lit from the upper left.
  Ctx.prototype.mat = function (c, tint) { c = tint === false ? c : this.t(c); return this.lg([lit(c, 0.16), c, lit(c, -0.2)], 0.15, 0, 0.85, 1); };
  Ctx.prototype.glowF = function (sd) { const id = 'f' + (++gid); this.defs.push('<filter id="' + id + '" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="' + sd + '"/></filter>'); return 'url(#' + id + ')'; };
  const OUT = '#0b0d14';
  // Shape with outline: p(d, fill, extra)
  // Outline defaults give way to any stroke settings passed in x (SVG images must be strict XML: no repeated attributes).
  const P = (d, fill, x) => { x = x || ''; return '<path d="' + d + '" fill="' + fill + '"' + (/ stroke=/.test(x) ? '' : ' stroke="' + OUT + '"') + (/stroke-width=/.test(x) ? '' : ' stroke-width="2.4"') + ' stroke-linejoin="round"' + x + '/>'; };
  const Pn = (d, fill, x) => '<path d="' + d + '" fill="' + fill + '"' + (x || '') + '/>';             // no outline
  const L_ = (d, col, w, x) => '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (w || 1.5) + '" stroke-linecap="round" stroke-linejoin="round"' + (x || '') + '/>';
  const E = (cx, cy, rx, ry, fill, x) => '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (x || '') + '/>';
  const Eo = (cx, cy, rx, ry, fill, x) => { x = x || ''; return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + fill + '"' + (/ stroke=/.test(x) ? '' : ' stroke="' + OUT + '"') + (/stroke-width=/.test(x) ? '' : ' stroke-width="2.4"') + x + '/>'; };
  const C = (cx, cy, r, fill, x) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' + (x || '') + '/>';
  const G = (inner, tf, x) => '<g' + (tf ? ' transform="' + tf + '"' : '') + (x || '') + '>' + inner + '</g>';
  // Glowing eye: bright core with a soft halo.
  const eye = (c, x, y, r, col) => E(x, y, r * 2.6, r * 2.2, col, ' opacity=".45" filter="' + c.glowF(r * 0.9) + '"') + E(x, y, r, r * 0.8, lit(col, 0.25)) + E(x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.3, '#ffffff');
  const SK = { light: '#f3c9a4', mid: '#d79b74', dark: '#a8684a' };
  const ART = {};
  // ---------------- heroes: 120 x 160, standing on y = 156, facing right ----------------
  ART.tank = { w: 120, h: 160, draw(c) {
    const steel = c.lg(['#f4f8fc', '#b9c6d4', '#7c8b9e', '#4a5566'], 0.1, 0, 0.9, 1), steelD = c.lg(['#c9d3df', '#7b889a', '#3c4554'], 0, 0, 1, 1);
    const gold = c.lg(['#fff0b8', '#f5c242', '#a87418'], 0, 0, 1, 1), cloth = c.mat('#3a5fa8'), clothD = c.t('#22396b'), plume = c.mat('#d0362c');
    const leather = c.lg(['#7a5536', '#4a3020'], 0, 0, 0, 1);
    return [
      // sword held back over the shoulder
      G(P('M-3 -64 L3 -64 L4 0 L0 7 L-4 0Z', c.lg(['#ffffff', '#c3cfdc', '#6d7b8c'], 0, 0, 1, 0)) + L_('M0 -60 V2', '#ffffff', 0.8, ' opacity=".7"') +
        P('M-11 0 H11 V5 H-11Z', gold) + P('M-2.5 5 H2.5 V18 H-2.5Z', leather) + C(0, 21, 3.6, gold, ' stroke="' + OUT + '" stroke-width="2"'), 'translate(30 92) rotate(-28)'),
      // cape
      P('M36 64 Q26 100 30 140 Q44 146 52 138 L56 70Z', c.lg([lit(c.t('#8a2a2a'), 0.05), c.t('#5a1a1c')], 0, 0, 1, 1)),
      // legs: greaves and boots
      P('M44 112 L56 112 L55 140 L43 140Z', steelD), P('M60 112 L72 112 L73 140 L61 140Z', steel),
      E(49, 126, 6, 3, '#ffffff', ' opacity=".25"'), E(66, 126, 6, 3, '#ffffff', ' opacity=".35"'),
      P('M40 138 H57 Q58 150 56 155 H38 Q37 146 40 138Z', leather), P('M59 138 H76 Q80 146 80 155 H60 Q59 148 59 138Z', leather),
      L_('M40 146 H56 M60 146 H78', '#2a1a10', 1.2),
      // mail skirt
      P('M38 100 H80 L84 118 Q60 124 34 118Z', c.lg(['#9aa6b4', '#5d6878'], 0, 0, 0, 1)),
      L_('M38 106 H80 M37 112 H82', OUT, 0.8, ' opacity=".55" stroke-dasharray="2 2"'),
      // tabard
      P('M48 74 H70 L72 120 L59 126 L46 120Z', cloth), L_('M48 76 L46 118 M70 76 L72 118', gold, 1.4),
      P('M55 92 L59 86 L63 92 L59 104Z', gold),
      // breastplate
      P('M38 66 Q58 56 80 66 L78 98 Q58 106 40 98Z', steel), L_('M59 62 V102', '#ffffff', 1, ' opacity=".5"'),
      L_('M42 70 Q58 62 76 70', '#ffffff', 1.4, ' opacity=".55"'), L_('M40 96 Q58 104 78 96', gold, 1.6),
      P('M50 78 H68 V86 H50Z', clothD, ' opacity=".9"'), P('M56 76 L59 72 L62 76 L62 90 L59 94 L56 90Z', gold),
      C(44, 72, 1.3, '#e8eef6'), C(74, 72, 1.3, '#e8eef6'), C(44, 92, 1.3, '#e8eef6'), C(74, 92, 1.3, '#e8eef6'),
      // belt
      P('M40 98 H78 V104 H40Z', leather), P('M55 97 H63 V105 H55Z', gold), Pn('M57.5 99 H60.5 V103 H57.5Z', leather),
      // back arm (sword arm)
      P('M34 70 Q26 84 30 98 L38 96 Q36 84 40 74Z', steelD), Eo(32, 99, 5, 5, steelD),
      // pauldrons
      P('M30 60 Q36 50 48 56 Q50 66 42 72 Q32 74 30 60Z', steel), L_('M33 63 Q40 56 47 60', gold, 1.4),
      P('M70 56 Q84 50 90 60 Q90 74 78 72 Q70 66 70 56Z', steel), L_('M73 60 Q82 55 88 62', gold, 1.4), L_('M75 66 Q82 63 87 68', '#ffffff', 1, ' opacity=".5"'),
      // helm with visor and plume
      P('M60 22 Q68 6 58 0 Q74 4 76 20 Q70 28 60 22Z', plume), L_('M63 8 Q70 12 71 20', '#ff9a8a', 1, ' opacity=".7"'),
      P('M42 36 Q42 14 59 12 Q76 14 76 36 L76 50 Q59 58 42 50Z', steel),
      L_('M59 13 V52', '#2a3240', 1.4), L_('M46 22 Q52 16 58 15', '#ffffff', 1.6, ' opacity=".7"'),
      P('M45 34 H74 V40 H45Z', '#10141c'), Pn('M61 35.5 H72 V38.5 H61Z', '#ffcf6a', ' opacity=".85"'),
      L_('M48 44 H56 M48 47.5 H56 M63 44 H71 M63 47.5 H71', '#2a3240', 1.1),
      L_('M42 50 Q59 58 76 50', gold, 1.6),
      // kite shield in front
      G(P('M0 0 H34 V20 Q34 44 17 56 Q0 44 0 20Z', c.lg([lit(c.t('#2c4b8e'), 0.08), c.t('#1b2f5e')], 0, 0, 1, 1)) +
        L_('M3 3 H31 V20 Q31 42 17 52 Q3 42 3 20Z', gold, 2.2) +
        P('M5 33 L17 24 L29 33 V39 L17 30 L5 39Z', gold) + P('M17 8 Q23 15 17 21 Q11 15 17 8Z', '#f5c242', ' stroke="' + OUT + '" stroke-width="1.2"') +
        L_('M6 6 Q12 5 16 6', '#ffffff', 1.2, ' opacity=".5"'), 'translate(74 70) rotate(4)'),
      // shield hand
      Eo(80, 92, 5, 4.5, steelD),
    ].join('');
  } };

  // v139 Paladin (Sigil class): white-and-gold plate, raised warhammer, round sunburst shield, open helm with a sun crest.
  ART.paladin = { w: 120, h: 160, draw(c) {
    const plate = c.lg(['#ffffff', '#e9e4d6', '#b9b09a', '#7d735e'], 0.1, 0, 0.9, 1), plateD = c.lg(['#e2dccb', '#a69d86', '#615845'], 0, 0, 1, 1);
    const gold = c.lg(['#fff4c4', '#f5c242', '#a87418'], 0, 0, 1, 1), cloth = c.mat('#f2ead2'), clothD = c.t('#b8a878'), cape = c.lg([lit(c.t('#c8a040'), 0.08), c.t('#7a5a1c')], 0, 0, 1, 1);
    const leather = c.lg(['#7a5536', '#4a3020'], 0, 0, 0, 1), skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1);
    return [
      // warhammer raised behind the shoulder, with a soft glow on its head
      G(P('M-2.4 -6 H2.4 V62 H-2.4Z', c.lg(['#b78a52', '#6a4a2a'], 0, 0, 1, 0)) + P('M-3.4 40 H3.4 V46 H-3.4Z', gold) +
        C(0, -14, 15, c.rg([['#fff6cf', 0.75], ['#f5c242', 0.25], ['#f5c242', 0]]), '') +
        P('M-13 -22 H13 Q15 -14 13 -6 H-13 Q-15 -14 -13 -22Z', plate) + L_('M-11 -14 H11', gold, 2) + P('M-3 -26 H3 V-22 H-3Z', gold), 'translate(28 66) rotate(-18)'),
      // cape
      P('M36 64 Q24 102 28 142 Q44 148 54 138 L58 70Z', cape), L_('M33 90 Q31 112 32 136', '#ffe7a0', 1, ' opacity=".45"'),
      // legs: gilded greaves and sabatons
      P('M44 112 L56 112 L55 140 L43 140Z', plateD), P('M60 112 L72 112 L73 140 L61 140Z', plate),
      L_('M44 124 H56 M60 124 H72', gold, 1.4),
      P('M40 138 H57 Q58 150 56 155 H38 Q37 146 40 138Z', plateD), P('M59 138 H76 Q80 146 80 155 H60 Q59 148 59 138Z', plate),
      L_('M40 146 H56 M60 146 H78', gold, 1.2),
      // tabard with the sun
      P('M46 72 H72 L74 124 L59 130 L44 124Z', cloth), L_('M46 74 L44 122 M72 74 L74 122', gold, 1.6),
      C(59, 108, 6, gold, ' stroke="' + OUT + '" stroke-width="1.4"'), L_('M59 98 V96 M59 118 V120 M49 108 H47 M69 108 H71 M52 101 L50.5 99.5 M66 101 L67.5 99.5 M52 115 L50.5 116.5 M66 115 L67.5 116.5', '#f5c242', 1.6),
      // breastplate
      P('M38 64 Q58 54 80 64 L78 96 Q58 104 40 96Z', plate), L_('M59 60 V100', '#ffffff', 1, ' opacity=".6"'),
      L_('M42 68 Q58 60 76 68', '#ffffff', 1.4, ' opacity=".6"'), L_('M40 94 Q58 102 78 94', gold, 1.8),
      P('M55 70 H63 V76 H69 V83 H63 V92 H55 V83 H49 V76 H55Z', gold),
      // belt
      P('M40 96 H78 V102 H40Z', leather), P('M55 95 H63 V103 H55Z', gold),
      // hammer arm
      P('M34 68 Q26 80 28 92 L36 92 Q36 82 40 72Z', plateD), Eo(31, 92, 5, 5, plateD),
      // pauldrons, gold-rimmed
      P('M30 58 Q36 48 48 54 Q50 64 42 70 Q32 72 30 58Z', plate), L_('M32 60 Q40 52 48 57', gold, 1.8),
      P('M70 54 Q84 48 90 58 Q90 72 78 70 Q70 64 70 54Z', plate), L_('M72 57 Q82 51 89 59', gold, 1.8),
      // face under an open helm
      P('M48 30 Q48 20 59 20 Q70 20 70 30 L70 42 Q59 50 48 42Z', skin),
      E(54.5, 33, 1.6, 2, '#2a1a10'), E(63.5, 33, 1.6, 2, '#2a1a10'), L_('M56 41 Q59 43 62 41', '#8a4a3a', 1.2),
      // helm: cheek guards and a sun crest
      P('M42 34 Q42 12 59 10 Q76 12 76 34 L76 48 Q72 50 70 44 L70 26 Q59 20 48 26 L48 44 Q46 50 42 48Z', plate),
      L_('M42 34 Q59 18 76 34', gold, 1.8), L_('M46 22 Q52 15 58 13', '#ffffff', 1.6, ' opacity=".7"'),
      C(59, 8, 6.5, gold, ' stroke="' + OUT + '" stroke-width="1.6"'), L_('M59 -2 V-4 M51 2 L49.6 0.6 M67 2 L68.4 0.6 M49 8 H47 M69 8 H71', '#f5c242', 1.8),
      // round sunburst shield in front
      G(C(0, 0, 20, c.lg([lit(c.t('#f2ead2'), 0.04), c.t('#cbbf98')], 0, 0, 1, 1), ' stroke="' + OUT + '" stroke-width="2.4"') +
        C(0, 0, 17, 'none', ' stroke="#f5c242" stroke-width="2.4"') + C(0, 0, 6.5, gold, ' stroke="' + OUT + '" stroke-width="1.4"') +
        L_('M0 -9 V-14 M0 9 V14 M-9 0 H-14 M9 0 H14 M-6.4 -6.4 L-10 -10 M6.4 -6.4 L10 -10 M-6.4 6.4 L-10 10 M6.4 6.4 L10 10', '#d9a441', 2) +
        L_('M-12 -10 Q-6 -15 0 -16', '#ffffff', 1.2, ' opacity=".6"'), 'translate(86 94)'),
      // shield hand
      Eo(80, 92, 5, 4.5, plateD),
    ].join('');
  } };

  // v199 Ranger (Sigil class): forest leathers, a hooded short cloak, a drawn longbow with a nocked arrow, quiver on the back.
  ART.ranger = { w: 120, h: 160, draw(c) { return G(ART.ranger.body(c), 'translate(3 8) scale(0.95)'); }, body(c) {
    const jerk = c.mat('#5f7a3a'), jerkD = c.t('#2c3d1e'), cloak = c.lg([lit(c.t('#3f5a34'), 0.08), c.t('#1d2c1a')], 0, 0, 1, 1), hood = c.mat('#466238');
    const leather = c.lg(['#8a5c36', '#4a2e1a'], 0, 0, 0, 1), dark = c.lg(['#4a3424', '#22160e']), brass = c.lg(['#ffe3a0', '#c99a3a', '#7a5a1a']);
    const skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), wood = c.lg(['#d29a5a', '#8a5a30', '#4e3018'], 0, 0, 1, 0), steel = c.lg(['#ffffff', '#c6d1dc', '#6a7889'], 0, 0, 1, 0);
    const fletch = (x, y, k) => G(L_('M0 0 V16', OUT, 3.4) + L_('M0 0 V16', '#d8b07a', 1.6) + P('M0 -8 L4.4 -3 L4 5 L0 2 L-4 5 L-4.4 -3Z', k, ' stroke-width="1.6"'), 'translate(' + x + ' ' + y + ') rotate(-20)');
    return [
      // quiver on the back, three arrows showing
      fletch(26, 48, '#e8e2d0'), fletch(33, 44, '#d8553a'), fletch(39, 47, '#e8e2d0'),
      G(P('M-8 0 H8 L6.5 40 Q0 44 -6.5 40Z', leather) + P('M-9 -2 H9 V5 H-9Z', brass, ' stroke-width="1.8"') + L_('M-6 26 H6', '#e8c48a', 1.2), 'translate(36 58) rotate(-20)'),
      // short cloak
      P('M42 64 Q26 92 28 126 Q38 132 46 126 L50 134 L58 124 L60 70Z', cloak), L_('M37 90 Q33 108 34 124', '#a9d46a', 1, ' opacity=".35"'),
      // legs, a wide steady stance
      P('M46 110 L58 112 L52 140 L40 138Z', jerkD), P('M62 112 L74 110 L82 138 L70 140Z', c.lg(['#6a5236', '#3e2c1a'], 0, 0, 1, 1)),
      P('M36 132 H53 Q55 148 53 155 H31 Q31 146 36 140Z', leather), P('M67 132 H83 Q90 144 91 155 H69 Q67 148 67 132Z', leather),
      P('M35 132 H54 V137 H35Z', '#3a2416', ' stroke-width="1.6"'), P('M66 132 H85 V137 H66Z', '#3a2416', ' stroke-width="1.6"'),
      L_('M37 143 H52 M70 143 H86', '#e8c48a', 1),
      // jerkin with a split skirt
      P('M42 68 Q59 60 77 68 L79 104 L84 124 L68 120 L60 112 L52 121 L37 124 L41 104Z', jerk),
      Pn('M62 64 Q72 65 77 68 L79 104 L84 124 L68 120 L62 113Z', jerkD, ' opacity=".4"'),
      L_('M59 68 V100', '#20301a', 1.4), L_('M55 74 L63 78 M55 81 L63 85 M55 88 L63 92', '#e8c48a', 1.3),
      // quiver strap and belt
      L_('M44 70 L77 100', OUT, 6.4), L_('M44 70 L77 100', '#8a5a34', 3.8), C(61, 85.5, 2.6, brass, ' stroke="' + OUT + '" stroke-width="1.2"'),
      P('M40 101 H80 V108 H40Z', dark), P('M56 100 H65 V109 H56Z', brass), P('M68 107 H78 V118 Q73 121 68 118Z', leather, ' stroke-width="1.8"'),
      // longbow held out in front, string drawn back to the cheek
      L_('M88 24 L62 63 L88 128', '#f4efe0', 1.5),
      L_('M88 23 Q112 48 109 76 Q112 104 88 129', OUT, 8.4), L_('M88 23 Q112 48 109 76 Q112 104 88 129', wood, 5), L_('M91 28 Q108 50 107 72', '#ffe0a8', 1.1, ' opacity=".7"'),
      L_('M109 66 V86', '#3a2416', 6.4), L_('M108 68 V84', '#7a5030', 3), C(88, 23, 2.8, brass, ' stroke="' + OUT + '" stroke-width="1.4"'), C(88, 129, 2.8, brass, ' stroke="' + OUT + '" stroke-width="1.4"'),
      // nocked arrow
      L_('M60 63 L112 75', OUT, 4), L_('M60 63 L112 75', '#e0b47a', 2), P('M110 70 L120 77 L108.6 79.4Z', steel, ' stroke-width="1.6"'), P('M58 58 L68 62 L66.6 67 L56 65.6Z', '#d8553a', ' stroke-width="1.4"'),
      // bow arm
      P('M72 68 Q86 66 102 72 L101 81 Q86 80 73 82Z', jerk), P('M88 67 L101 71 L100 82 L87 80Z', leather, ' stroke-width="1.8"'), L_('M92 69 L91 80 M96 70 L95 81', '#e8c48a', 1), Eo(106, 76, 5, 5, skin),
      // draw arm, elbow back
      P('M44 68 Q28 66 23 74 Q24 82 34 82 L58 70 L55 60Z', jerk), Eo(60, 64, 5, 4.6, skin), P('M43 58 Q32 60 31 70 Q40 76 50 72Z', leather), L_('M35 66 Q40 62 46 62', '#e8c48a', 1.1),
      // hood, brass clasp
      P('M38 52 Q34 16 60 9 Q84 14 82 46 Q82 58 76 64 Q60 72 44 64 Q38 60 38 52Z', hood),
      Pn('M68 13 Q84 24 82 48 Q81 60 72 65 Q78 40 68 13Z', '#000000', ' opacity=".28"'), L_('M42 48 Q41 24 60 14', '#ffffff', 1.3, ' opacity=".28"'),
      P('M47 44 Q47 27 61 25 Q75 27 75 43 Q74 57 61 61 Q48 57 47 44Z', skin),
      Pn('M47 42 Q49 26 61 25 Q74 26 75 40 Q69 32 60 35 Q51 34 47 42Z', c.lg(['#a8622e', '#6a3818'])),
      E(56, 44, 2, 2.6, '#2a2018'), E(68, 44, 2, 2.6, '#2a2018'), C(56.7, 43, 0.7, '#ffffff'), C(68.7, 43, 0.7, '#ffffff'),
      L_('M52.5 39.5 L58.5 40.5 M65.5 40.5 L71.5 39.5', '#6a3818', 1.4), L_('M59 53 Q62.5 55 66 53', '#9a4a3a', 1.4),
      P('M59 9 Q56 -4 45 -7 Q47 6 56 13Z', c.lg(['#ff8a6a', '#c8402a']), ' stroke-width="1.8"'), L_('M57 9 Q54 0 48 -4', '#ffd0b8', 1),
      C(60, 67, 3.6, brass, ' stroke="' + OUT + '" stroke-width="1.4"'),
    ].join('');
  } };

  // v199 Bard (Sigil class): plum doublet with puffed sleeves, a wide feathered hat, playing a lute; a few notes in the air.
  ART.bard = { w: 120, h: 160, draw(c) { return G(ART.bard.body(c), 'translate(3 8) scale(0.95)'); }, body(c) {
    const coat = c.mat('#b0406e'), coatD = c.t('#5e1c3c'), gold = c.lg(['#fff4c4', '#f5c242', '#a87418'], 0, 0, 1, 1), cream = c.lg(['#fffaf0', '#dccfb0']);
    const cape = c.lg([lit(c.t('#2f5f7e'), 0.08), c.t('#16303f')], 0, 0, 1, 1), hose = c.lg(['#f0c860', '#a87a20'], 0, 0, 1, 1), hoseD = c.lg(['#4a7a98', '#234458'], 0, 0, 1, 1), boot = c.lg(['#8a5a34', '#432816'], 0, 0, 0, 1);
    const skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), hair = c.lg(['#7a4a2a', '#3a2010']), lute = c.lg(['#f2b868', '#c07a34', '#7a4418'], 0, 0, 1, 1), neck = c.lg(['#6a4428', '#3a2416'], 0, 0, 1, 0);
    const note = (x, y, k, z) => G(E(0, 0, 4, 3, k, ' stroke="' + OUT + '" stroke-width="1.3" transform="rotate(-20)"') + L_('M3.4 -1 V-14 Q8 -12 9 -7', OUT, 3.6) + L_('M3.4 -1 V-14 Q8 -12 9 -7', k, 1.8), 'translate(' + x + ' ' + y + ') scale(' + z + ')');
    return [
      // half cape
      P('M40 66 Q22 98 26 134 Q40 142 52 132 L58 72Z', cape), L_('M33 92 Q30 112 31 130', '#9fd4ee', 1.1, ' opacity=".5"'),
      // hose, one leg each colour, and turned-down boots
      P('M45 108 L58 110 L55 138 L42 138Z', hoseD), P('M61 110 L74 108 L78 138 L65 138Z', hose),
      P('M39 128 H57 Q58 146 56 155 H36 Q35 146 39 140Z', boot), P('M63 128 H81 Q86 144 87 155 H65 Q63 146 63 128Z', boot),
      P('M37 126 H59 V133 H37Z', cream, ' stroke-width="1.8"'), P('M61 126 H83 V133 H61Z', cream, ' stroke-width="1.8"'),
      // doublet, peplum and gold trim
      P('M42 68 Q59 60 77 68 L77 98 L83 116 Q60 124 37 116 L42 98Z', coat), Pn('M62 64 Q72 65 77 68 L77 98 L83 116 Q74 119 64 120Z', coatD, ' opacity=".4"'),
      L_('M38 114 Q60 122 82 114', gold, 2.4), L_('M59 70 V96', gold, 1.4), C(59, 76, 1.6, gold), C(59, 84, 1.6, gold), C(59, 92, 1.6, gold),
      P('M41 97 H78 V103 H41Z', boot), P('M55 96 H64 V104 H55Z', gold),
      // far arm up to the lute's neck
      P('M74 68 Q88 66 92 76 Q92 86 82 86 Q74 82 72 76Z', coat), L_('M80 69 Q84 76 82 85', '#ff9fc4', 1.6, ' opacity=".7"'), P('M84 78 L96 68 L101 75 L90 86Z', cream, ' stroke-width="1.8"'),
      // the lute: a round body, a long neck and pegs
      G(P('M-3.4 -58 H3.4 V-14 H-3.4Z', neck) + P('M-4 -58 L-5 -74 L5 -74 L4 -58Z', neck) + L_('M-8 -70 H-5 M-8 -64 H-5 M5 -70 H8 M5 -64 H8', '#f5c242', 3) +
        P('M0 -22 Q17 -14 18 6 Q17 24 0 25 Q-17 24 -18 6 Q-17 -14 0 -22Z', lute) + L_('M-13 -2 Q-11 -12 -4 -16', '#fff0d0', 1.6, ' opacity=".8"') +
        C(0, 1, 6.4, '#3a2010', ' stroke="#f5c242" stroke-width="1.8"') + P('M-8 14 H8 V17.6 H-8Z', '#4a2a16', ' stroke-width="1.2"') + L_('M-2 -72 V15 M0 -72 V15 M2 -72 V15', '#fff6e0', 0.7), 'translate(59 99) rotate(48)'),
      Eo(95, 70, 5, 4.8, skin),
      // near arm strumming across the strings
      P('M44 66 Q30 68 27 80 Q30 92 40 90 Q48 84 50 74Z', coat), L_('M37 69 Q33 78 36 89 M44 68 Q41 78 43 86', '#ff9fc4', 1.6, ' opacity=".7"'), P('M31 86 L41 90 L56 100 L52 107 L34 98Z', cream, ' stroke-width="1.8"'), Eo(58, 103, 5.2, 4.8, skin),
      // ruff collar
      P('M43 64 L48 60 L53 64 L59 60 L65 64 L71 60 L76 64 L73 72 Q59 77 46 72Z', cream, ' stroke-width="1.8"'),
      // hair and face
      P('M42 38 Q40 58 47 63 Q43 48 50 38Z', hair), P('M77 38 Q79 58 72 63 Q76 48 70 38Z', hair),
      P('M46 40 Q46 26 60 25 Q74 26 74 40 Q74 57 60 62 Q46 57 46 40Z', skin),
      E(54.5, 42, 2, 2.6, '#2a2018'), E(66.5, 42, 2, 2.6, '#2a2018'), C(55.2, 41, 0.7, '#ffffff'), C(67.2, 41, 0.7, '#ffffff'),
      L_('M51 37 Q54.5 35 57.5 37 M63.5 37 Q66.5 35 70 37', '#3a2010', 1.3), P('M54.5 50 Q61 56.5 67 50 Q61 52.5 54.5 50Z', '#a83a3a', ' stroke-width="1.1"'),
      E(50.5, 48, 3, 1.8, '#ff8a7a', ' opacity=".4"'), E(70, 48, 3, 1.8, '#ff8a7a', ' opacity=".4"'), P('M59 57.5 L61 63 L63 57.5Z', hair, ' stroke-width="1"'),
      // wide hat, gold band and a long feather
      P('M30 32 Q44 22 60 22 Q80 22 92 26 Q88 36 74 34 Q58 30 44 36 Q34 38 30 32Z', coat), P('M43 27 Q42 9 58 6 Q76 6 77 25 Q60 20 43 27Z', coat), L_('M43 26 Q60 19 77 24', gold, 3),
      L_('M47 21 Q48 12 57 10', '#ffc0d8', 1.4, ' opacity=".7"'),
      P('M46 24 Q30 14 20 -2 Q34 -4 44 6 Q50 14 50 23Z', c.lg(['#e8fbff', '#7ad0e8', '#3a8aa8']), ' stroke-width="1.8"'), L_('M47 22 Q36 12 25 1', '#ffffff', 1.1), C(49, 23, 3, gold, ' stroke="' + OUT + '" stroke-width="1.3"'),
      note(103, 38, '#ffd45a', 1), note(110, 100, '#ff9fc4', 0.85), note(14, 58, '#9fe0f4', 0.85),
    ].join('');
  } };

  ART.healer = { w: 120, h: 160, draw(c) {
    const robe = c.mat('#5aa04e'), robeD = c.t('#2e5a2c'), trim = c.lg(['#fff7dc', '#e8d6a0', '#b8a066']), wood = c.lg(['#b78a52', '#7a5530', '#4a321c'], 0, 0, 1, 0);
    const skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), hair = c.lg(['#e3b46a', '#a8742e']);
    return [
      // staff with lantern-star
      G(P('M-2.5 0 H2.5 V132 H-2.5Z', wood) + L_('M-1 4 V128', '#e6c08a', 0.8, ' opacity=".6"') + P('M-4 26 H4 V30 H-4Z', trim) +
        C(0, -8, 22, c.rg([['#fff6cf', 0.9], ['#f5c242', 0.35], ['#f5c242', 0]]), '') +
        P('M0 -22 L4 -12 L14 -8 L4 -4 L0 6 L-4 -4 L-14 -8 L-4 -12Z', c.lg(['#ffffff', '#ffe58a', '#e0a628'])) + C(0, -8, 3, '#ffffff'), 'translate(90 26)'),
      // robe body (bell shape)
      P('M38 70 Q30 110 26 152 Q58 160 90 152 Q86 110 80 70 Q60 62 38 70Z', robe),
      Pn('M60 70 Q66 110 70 154 Q80 156 90 152 Q86 110 80 70Z', robeD, ' opacity=".35"'),
      L_('M44 90 Q42 120 38 150 M52 96 Q52 124 50 154', '#ffffff', 1, ' opacity=".18"'),
      // front panel and hem trim
      P('M53 72 H65 L70 154 Q59 157 48 154Z', trim), L_('M59 80 V150', '#b8a066', 1),
      P('M26 148 Q58 158 90 148 L90 154 Q58 162 26 154Z', trim),
      // sash and pouch
      P('M38 100 Q60 108 82 100 L82 107 Q60 115 38 107Z', c.mat('#8a2f6a')), Eo(42, 112, 6, 7, c.lg(['#9a6a3a', '#5a3a1c']), ''),
      // sleeves and hands
      P('M38 72 Q26 90 28 112 L40 112 Q40 92 46 80Z', robe), Eo(34, 114, 5, 4.5, skin),
      P('M78 72 Q92 82 92 98 L84 104 Q80 90 72 84Z', robe), Eo(90, 100, 5, 4.5, skin),
      // hood and face
      P('M36 52 Q34 18 59 14 Q84 18 82 52 Q80 70 59 74 Q38 70 36 52Z', c.mat('#4c8c44')),
      Pn('M70 20 Q84 30 82 52 Q80 66 66 72 Q78 50 70 20Z', robeD, ' opacity=".4"'),
      P('M44 44 Q44 28 59 26 Q74 28 74 44 Q74 62 59 66 Q44 62 44 44Z', skin),
      Pn('M44 40 Q48 26 60 26 Q72 26 74 38 Q66 32 58 34 Q50 34 44 40Z', hair),
      E(53, 46, 2.2, 2.8, '#2a2018'), E(66, 46, 2.2, 2.8, '#2a2018'), C(53.7, 45, 0.8, '#ffffff'), C(66.7, 45, 0.8, '#ffffff'),
      L_('M50 41 Q53 39.5 56 41 M63 41 Q66 39.5 69 41', '#7a4a2a', 1), L_('M55 55 Q59.5 58 64 55', '#9a4a3a', 1.4),
      E(50, 52, 3, 1.8, '#ff8a7a', ' opacity=".35"'), E(69, 52, 3, 1.8, '#ff8a7a', ' opacity=".35"'),
      L_('M38 52 Q38 22 59 18', '#ffffff', 1.2, ' opacity=".25"'),
      // little Mercy cross on the hood
      P('M57 16 H61 V10 H65 V6 H61 V2 H57 V6 H53 V10 H57Z', trim, ' transform="translate(0 4) scale(1)"'),
    ].join('');
  } };

  ART.rogue = { w: 120, h: 160, draw(c) {
    const leather = c.mat('#3c4558'), leatherD = c.t('#20263a'), scarf = c.mat('#a33232'), hood = c.mat('#2e3546');
    const blade = c.lg(['#ffffff', '#c6d1dc', '#6a7889'], 0, 0, 1, 0), brass = c.lg(['#ffe3a0', '#c99a3a', '#7a5a1a']), skin = c.lg([SK.light, SK.mid]);
    const dagger = (tf, flip) => G(P('M-2.6 -34 L2.6 -34 L3 0 L-3 0Z' + (flip ? '' : ''), blade) + L_('M0 -30 V-2', '#ffffff', 0.7, ' opacity=".8"') +
      P('M-8 0 H8 V3.5 H-8Z', brass) + P('M-2 3.5 H2 V14 H-2Z', '#3a2418') + C(0, 16, 2.4, brass, ' stroke="' + OUT + '" stroke-width="1.4"'), tf);
    return [
      dagger('translate(30 98) rotate(-150)'),
      // legs in a crouch
      P('M46 110 L56 112 L50 140 L40 138Z', leatherD), P('M62 112 L72 110 L80 136 L70 140Z', leather),
      P('M36 136 H52 Q54 148 52 154 H32 Q31 144 36 136Z', c.lg(['#4a3424', '#22160e'])), P('M68 136 H82 Q88 146 88 154 H68 Q66 146 68 136Z', c.lg(['#5a4030', '#2a1a10'])),
      L_('M37 142 H51 M69 142 H83', '#6a4a30', 1),
      // torso: leather jerkin with straps
      P('M42 70 Q58 62 76 70 L78 112 Q60 118 42 112Z', leather),
      Pn('M60 66 Q70 66 76 70 L78 112 Q70 115 62 116Z', leatherD, ' opacity=".45"'),
      L_('M46 74 L74 108', '#5a3a24', 4), L_('M46 74 L74 108', '#8a5a34', 1.2),
      C(52, 81, 1.6, brass), C(60, 91, 1.6, brass), C(68, 101, 1.6, brass),
      P('M42 104 H78 V110 H42Z', '#2a1c14'), P('M56 103 H64 V111 H56Z', brass),
      L_('M45 78 V100 M75 78 V100', '#ffffff', 0.8, ' opacity=".15"'),
      // arms
      P('M42 72 Q30 82 30 98 L38 100 Q40 86 48 80Z', leather), Eo(32, 100, 5, 4.5, '#2a2a34'),
      P('M76 72 Q90 80 92 94 L84 98 Q80 86 72 82Z', leather), Eo(89, 97, 5, 4.5, '#2a2a34'),
      // scarf
      P('M44 62 Q59 70 74 62 L74 72 Q59 80 44 72Z', scarf), P('M46 68 Q38 80 34 92 L40 94 Q44 82 52 72Z', scarf),
      // hood
      P('M38 50 Q36 16 58 10 Q72 12 82 30 Q86 44 80 62 Q60 70 40 62Z', hood),
      Pn('M66 14 Q82 24 82 44 Q82 56 78 62 Q74 40 66 14Z', '#000000', ' opacity=".3"'),
      L_('M41 50 Q40 22 58 14', '#ffffff', 1.2, ' opacity=".2"'),
      // shadowed face with mask
      P('M46 46 Q47 30 60 28 Q74 30 75 46 Q74 58 60 62 Q47 58 46 46Z', '#151924'),
      Pn('M50 40 Q60 36 72 40 L72 46 Q60 43 50 46Z', skin, ' opacity=".95"'),
      eye(c, 56, 43.5, 1.6, '#f5c242'), eye(c, 67, 43.5, 1.6, '#f5c242'),
      P('M47 49 Q60 54 75 49 L74 58 Q60 64 47 58Z', scarf),
      dagger('translate(92 96) rotate(30)'),
    ].join('');
  } };

  ART.mage = { w: 120, h: 160, draw(c) { return G(ART.mage.body(c), 'translate(2.4 7) scale(0.95)'); }, body(c) {
    const robe = c.mat('#3762c4'), robeD = c.t('#1d2f6e'), trim = c.lg(['#fff0b8', '#f5c242', '#a87418']), skin = c.lg([SK.light, SK.mid]);
    const wood = c.lg(['#6a4a2c', '#3a2616'], 0, 0, 1, 0), beard = c.lg(['#ffffff', '#d4dbe6', '#9aa6b8'], 0, 0, 0, 1);
    return [
      // staff with crystal
      G(P('M-2.5 0 H2.5 V126 H-2.5Z', wood) + L_('M-1 4 V122', '#b48a5a', 0.8, ' opacity=".6"') +
        P('M-6 -2 Q0 -10 6 -2 L4 4 H-4Z', trim) +
        C(0, -16, 24, c.rg([['#e9fdff', 0.9], ['#7fd6e8', 0.4], ['#7fd6e8', 0]]), '') +
        P('M0 -32 L8 -16 L0 -2 L-8 -16Z', c.lg(['#ffffff', '#a8f0ff', '#3aa8c8'])) + L_('M0 -30 L-4 -16 L0 -4', '#ffffff', 1, ' opacity=".8"'), 'translate(24 34)'),
      // robe
      P('M40 70 Q32 112 28 152 Q60 160 92 152 Q88 112 80 70 Q60 62 40 70Z', robe),
      Pn('M62 70 Q68 112 72 154 Q82 156 92 152 Q88 112 80 70Z', robeD, ' opacity=".4"'),
      P('M28 146 Q60 156 92 146 L92 153 Q60 162 28 153Z', trim),
      L_('M44 94 Q40 124 36 150', '#ffffff', 1, ' opacity=".18"'),
      // stars on the robe
      ...[[48, 120], [70, 132], [56, 140], [76, 110]].map(([x, y]) => P('M' + x + ' ' + (y - 4) + ' L' + (x + 1.2) + ' ' + (y - 1.2) + ' L' + (x + 4) + ' ' + y + ' L' + (x + 1.2) + ' ' + (y + 1.2) + ' L' + x + ' ' + (y + 4) + ' L' + (x - 1.2) + ' ' + (y + 1.2) + ' L' + (x - 4) + ' ' + y + ' L' + (x - 1.2) + ' ' + (y - 1.2) + 'Z', '#f5c242', ' stroke-width="0.6"')),
      // belt with gem
      P('M40 98 Q60 106 80 98 L80 105 Q60 113 40 105Z', trim), Eo(60, 106, 4, 4, c.lg(['#ff9ad0', '#c02a7a'])),
      // sleeves and hands
      P('M40 72 Q26 84 22 100 L34 104 Q38 90 48 82Z', robe), Eo(26, 103, 5, 4.5, skin),
      P('M78 72 Q94 82 94 98 L84 102 Q80 88 72 82Z', robe), Eo(90, 100, 5, 4.5, skin),
      // spell spark in the free hand
      C(96, 92, 10, c.rg([['#ffffff', 0.9], ['#7fd6e8', 0.5], ['#7fd6e8', 0]])),
      // head: face and long beard
      P('M46 46 Q46 32 60 30 Q74 32 74 46 Q74 58 60 62 Q46 58 46 46Z', skin),
      E(54, 46, 2, 2.4, '#1a2440'), E(66, 46, 2, 2.4, '#1a2440'), C(54.6, 45.2, 0.7, '#ffffff'), C(66.6, 45.2, 0.7, '#ffffff'),
      L_('M50 41 Q54 39 57 41 M63 41 Q66 39 70 41', '#e8eef6', 2),
      P('M46 50 Q48 60 52 56 Q56 62 60 58 Q64 62 68 56 Q72 60 74 50 Q76 72 66 88 Q60 96 54 88 Q44 72 46 50Z', beard),
      L_('M56 66 Q58 78 60 88 M64 66 Q63 76 62 84', '#9aa6b8', 0.9),
      P('M52 54 Q60 50 68 54 Q60 58 52 54Z', '#e8eef6'),
      // wide hat (a festive hat takes its place)
      ...(c.nohat ? [P('M45 46 Q42 28 60 26 Q78 28 75 46 Q72 36 60 36 Q48 36 45 46Z', beard)] : [
      P('M28 34 Q60 22 94 34 Q86 40 60 38 Q34 40 28 34Z', c.lg([lit(c.t('#2a4ea6'), 0.05), c.t('#16285c')])),
      P('M44 34 Q44 14 56 4 Q66 -6 78 -4 Q66 4 68 14 L74 34 Q60 38 44 34Z', robe),
      Pn('M62 6 Q70 10 70 20 L74 34 Q68 36 64 36 Q66 18 62 6Z', robeD, ' opacity=".45"'),
      P('M44 28 Q60 34 74 28 L75 34 Q60 40 44 34Z', trim),
      P('M58 16 L59.4 19.6 L63 21 L59.4 22.4 L58 26 L56.6 22.4 L53 21 L56.6 19.6Z', '#fff0b8', ' stroke-width="0.8"'),]),
    ].join('');
  } };

  // The Enchanter (John, 2026-11-24): the old shopkeeper behind the counter, hooded, half-moon spectacles,
  // a long braided beard, a rune stole and a crystal held in both hands. Faces right like the heroes; the shop flips him.
  ART.enchanter = { w: 120, h: 160, draw(c) {
    const robe = c.mat('#5b2f8f'), robeD = c.t('#2a1450'), lining = c.mat('#1f8a86'), trim = c.lg(['#fff0b8', '#f5c242', '#a87418']);
    const skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), beard = c.lg(['#ffffff', '#dfe5ee', '#a3aec0'], 0, 0, 0, 1);
    const star = (x, y, r, col) => P('M' + x + ' ' + (y - r) + ' L' + (x + r * 0.3) + ' ' + (y - r * 0.3) + ' L' + (x + r) + ' ' + y + ' L' + (x + r * 0.3) + ' ' + (y + r * 0.3) + ' L' + x + ' ' + (y + r) + ' L' + (x - r * 0.3) + ' ' + (y + r * 0.3) + ' L' + (x - r) + ' ' + y + ' L' + (x - r * 0.3) + ' ' + (y - r * 0.3) + 'Z', col, ' stroke-width="0.6"');
    return [
      // robe, wide at the hem
      P('M36 66 Q26 110 20 152 Q60 162 100 152 Q94 110 84 66 Q60 56 36 66Z', robe),
      Pn('M64 66 Q72 110 78 156 Q90 156 100 152 Q94 110 84 66Z', robeD, ' opacity=".45"'),
      L_('M42 84 Q36 120 30 150', '#ffffff', 1.2, ' opacity=".16"'),
      P('M20 146 Q60 157 100 146 L100 153 Q60 164 20 153Z', trim),
      ...[[34, 138], [52, 146], [72, 146], [88, 138]].map(([x, y]) => star(x, y, 3, '#fff0b8')),
      // rune stole hanging from the shoulders
      P('M46 66 L52 66 L54 140 L44 142Z', lining), P('M68 66 L74 66 L76 142 L66 140Z', lining),
      ...[[49, 92], [49, 112], [49, 130], [71, 92], [71, 112], [71, 130]].map(([x, y]) => L_('M' + (x - 2) + ' ' + (y - 3) + ' L' + (x + 2) + ' ' + (y - 3) + ' L' + x + ' ' + (y + 3) + 'Z', '#a8fff4', 1, ' opacity=".9"')),
      P('M43 140 L55 138 L56 146 L42 148Z', trim), P('M65 138 L77 140 L78 148 L64 146Z', trim),
      // belt of little vials
      P('M36 100 Q60 108 84 100 L84 107 Q60 115 36 107Z', c.mat('#6a3f1e')),
      ...[[40, '#f472b6'], [79, '#34d399'], [85, '#60a5fa']].map(([x, col]) => P('M' + (x - 2.5) + ' 106 H' + (x + 2.5) + ' V114 Q' + x + ' 118 ' + (x - 2.5) + ' 114Z', col, ' stroke-width="1.2"')),
      // the crystal, held out in both hands
      C(86, 84, 26, c.rg([['#f5e9ff', 0.85], ['#c084fc', 0.45], ['#7c3aed', 0]]), ''),
      P('M36 70 Q22 82 30 96 Q50 102 76 94 L72 86 Q52 90 44 84Z', robe),
      P('M82 70 Q98 80 92 96 L78 98 Q80 88 74 82Z', robe),
      Eo(78, 96, 5.5, 4.5, skin), Eo(93, 95, 5, 4.5, skin),
      P('M86 66 L97 84 L86 100 L75 84Z', c.lg(['#ffffff', '#e9d5ff', '#a855f7', '#6d28d9'], 0, 0, 1, 1), ' stroke-width="1.6"'),
      L_('M86 70 L80 84 L86 96', '#ffffff', 1.1, ' opacity=".85"'), L_('M86 66 V100 M75 84 H97', '#f5e9ff', 0.6, ' opacity=".6"'),
      // hood: violet outside, teal lining around the face
      P('M32 62 Q28 30 46 12 Q58 0 70 4 Q90 12 90 46 Q92 62 84 70 Q60 60 36 70Z', robe),
      Pn('M72 8 Q90 16 90 46 Q90 60 84 70 Q80 40 72 8Z', robeD, ' opacity=".5"'),
      P('M42 60 Q40 32 60 24 Q80 30 78 60 Q60 68 42 60Z', lining),
      // face, bushy brows, half-moon spectacles
      P('M47 44 Q47 31 60 30 Q73 31 73 44 Q73 56 60 60 Q47 56 47 44Z', skin),
      E(55, 45, 1.9, 2.2, '#1a2440'), E(66, 45, 1.9, 2.2, '#1a2440'), C(55.6, 44.3, 0.7, '#ffffff'), C(66.6, 44.3, 0.7, '#ffffff'),
      P('M49 40 Q54 36 58 39 Q54 39 49 41Z', '#eef2f7', ' stroke-width="1"'), P('M63 39 Q67 36 72 40 L72 41 Q67 39 63 39Z', '#eef2f7', ' stroke-width="1"'),
      L_('M51 46 Q55 50 59 46 M62 46 Q66 50 70 46 M59 46 H62', '#f5c242', 1.1),
      E(52, 51, 2.6, 1.5, '#ff8a7a', ' opacity=".3"'), E(69, 51, 2.6, 1.5, '#ff8a7a', ' opacity=".3"'),
      // long beard, braided at the tip with a gold ring
      P('M47 48 Q49 58 54 55 Q57 60 60 57 Q63 60 66 55 Q71 58 73 48 Q76 66 68 80 Q64 86 62 96 L58 96 Q56 86 52 80 Q44 66 47 48Z', beard),
      P('M56.5 52 Q60 49 63.5 52 Q60 55 56.5 52Z', '#eef2f7', ' stroke-width="1"'),
      L_('M56 64 Q58 74 59 86 M64 64 Q63 74 61 86', '#a3aec0', 0.9),
      P('M57 94 H63 V99 H57Z', trim, ' stroke-width="1.2"'), P('M58 99 Q60 108 62 99Z', beard, ' stroke-width="1.2"'),
      // a gold rim on the hood
      
      L_('M42 60 Q40 32 60 24 Q80 30 78 60', '#f5c242', 1.2, ' opacity=".75"'),
    ].join('');
  } };
  // The Armorer (John, 2026-11-24): a broad smith with a braided red beard, leather apron and a hammer on his shoulder.
  ART.armorer = { w: 120, h: 160, draw(c) {
    const shirt = c.mat('#c8b48a'), apron = c.mat('#6b4426'), apronD = c.t('#3a2414'), skin = c.lg([SK.mid, SK.dark], 0, 0, 1, 1);
    const beard = c.lg(['#e0703a', '#b8461e', '#7a2a10'], 0, 0, 0, 1), iron = c.lg(['#e6edf5', '#9aa6b8', '#5a6478'], 0, 0, 1, 1), wood = c.lg(['#9a6a3a', '#5a3a1c'], 0, 0, 1, 0);
    return [
      // legs and boots
      P('M44 120 H58 V150 H44Z', c.mat('#4a3a2a')), P('M62 120 H76 V150 H62Z', c.mat('#4a3a2a')),
      P('M40 146 H60 V156 H38Z', c.mat('#2a1e14')), P('M60 146 H80 L82 156 H60Z', c.mat('#2a1e14')),
      // broad torso in a work shirt
      P('M30 70 Q28 100 36 124 H84 Q92 100 90 70 Q60 58 30 70Z', shirt),
      // leather apron with a pocket and rivets
      P('M38 78 H82 L86 140 Q60 146 34 140Z', apron), Pn('M62 78 H82 L86 140 Q74 144 64 144Z', apronD, ' opacity=".4"'),
      P('M48 108 H72 V122 H48Z', c.mat('#5a3820'), ' stroke-width="1.6"'), C(50, 110, 1.2, '#f5c242'), C(70, 110, 1.2, '#f5c242'),
      L_('M38 80 Q60 72 82 80', '#3a2414', 2.2),
      // big forearms, sleeves rolled
      P('M30 72 Q18 86 20 104 L32 106 Q34 92 40 84Z', shirt), Eo(24, 108, 7, 6, skin),
      P('M90 72 Q102 80 100 96 L90 100 Q88 88 82 82Z', shirt), Eo(96, 98, 7, 6, skin),
      L_('M20 98 Q26 96 32 99 M90 92 Q96 90 100 93', '#a8946a', 1.4),
      // a hammer in his fist
      G(P('M-2 0 H2 V38 H-2Z', wood) + P('M-10 36 H10 V48 H-10Z', iron) + L_('M-8 38 H8', '#ffffff', 1, ' opacity=".6"'), 'translate(97 100) rotate(-12)'),
      // head: bald, bushy brows, a braided red beard
      P('M44 42 Q44 24 60 22 Q76 24 76 42 Q76 56 60 60 Q44 56 44 42Z', skin),
      Pn('M50 26 Q60 22 70 26 Q66 24 60 24 Q54 24 50 26Z', '#ffffff', ' opacity=".35"'),
      Eo(43, 44, 3.4, 4.6, skin, ' stroke-width="1.6"'), Eo(77, 44, 3.4, 4.6, skin, ' stroke-width="1.6"'),
      P('M48 36 Q53 32 58 35 L58 37 Q53 35 48 38Z', '#b8461e', ' stroke-width="1"'), P('M62 35 Q67 32 72 36 L72 38 Q67 35 62 37Z', '#b8461e', ' stroke-width="1"'),
      E(53, 41, 1.9, 2.2, '#1a2440'), E(67, 41, 1.9, 2.2, '#1a2440'), C(53.6, 40.3, 0.7, '#ffffff'), C(67.6, 40.3, 0.7, '#ffffff'),
      P('M57 44 Q60 50 63 44Z', SK.dark, ' stroke-width="1"'),
      P('M44 44 Q46 56 52 54 Q56 58 60 55 Q64 58 68 54 Q74 56 76 44 Q80 62 72 76 Q66 84 62 98 L58 98 Q54 84 48 76 Q40 62 44 44Z', beard),
      P('M52 50 Q60 46 68 50 Q60 55 52 50Z', '#e0703a', ' stroke-width="1"'),
      L_('M54 62 Q58 70 59 80 M66 62 Q63 70 61 80', '#7a2a10', 1),
      P('M57 82 H63 V86 H57Z', iron, ' stroke-width="1"'), P('M57 90 H63 V94 H57Z', iron, ' stroke-width="1"'),
      // soot smudge
      E(70, 48, 3, 1.6, '#3a2a20', ' opacity=".35"'),
    ].join('');
  } };
  // The Quartermaster, Old Thessaly (John, 2026-11-24, v107): keeps the Store. Grey hair in a bun, a green shawl over a
  // russet dress, an apron with a ledger pencil, and a tonic held up for the party to see.
  ART.quartermaster = { w: 120, h: 160, draw(c) {
    const dress = c.mat('#8a3b2a'), dressD = c.t('#4a1a12'), shawl = c.mat('#2f7d55'), shawlD = c.t('#14432c'), apron = c.lg(['#f6efe0', '#d9cdb4'], 0, 0, 1, 1);
    const skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), hair = c.lg(['#f4f4f6', '#c9ccd6', '#8e93a3'], 0, 0, 0, 1), glass = c.lg(['#ffffff', '#bff3d4', '#22c55e'], 0, 0, 1, 1);
    return [
      // long dress to the floor
      P('M38 70 Q30 110 26 152 Q60 160 94 152 Q90 110 82 70 Q60 60 38 70Z', dress),
      Pn('M64 70 Q72 110 76 156 Q86 156 94 152 Q90 110 82 70Z', dressD, ' opacity=".45"'),
      // apron with a pocket and a pencil
      P('M44 84 H76 L80 146 Q60 152 40 146Z', apron),
      P('M50 112 H70 V126 H50Z', c.mat('#e8dcc0'), ' stroke-width="1.4"'), P('M64 104 L66 104 L66 116 L64 116Z', '#f5c242', ' stroke-width="0.8"'),
      L_('M44 86 Q60 80 76 86', '#a8946a', 1.6),
      // shawl over the shoulders, knotted at the chest
      P('M30 72 Q60 56 90 72 Q86 92 60 96 Q34 92 30 72Z', shawl), Pn('M60 60 Q86 64 90 72 Q86 90 64 95Z', shawlD, ' opacity=".4"'),
      ...[[36, 86], [44, 91], [52, 94], [68, 94], [76, 91], [84, 86]].map(([x, y]) => L_('M' + x + ' ' + y + ' L' + x + ' ' + (y + 6), '#1f5c3c', 1.2)),
      P('M56 88 Q60 84 64 88 Q60 92 56 88Z', shawlD),
      // arms: one at her side, one raising a green tonic
      P('M30 74 Q22 96 28 112 L38 110 Q36 96 40 86Z', dress), Eo(32, 114, 5.5, 5, skin),
      P('M86 74 Q100 78 98 92 L90 96 Q88 86 82 82Z', dress), Eo(95, 92, 5.5, 5, skin),
      C(96, 78, 16, c.rg([['#d9ffe9', 0.7], ['#4ade80', 0.3], ['#16a34a', 0]]), ''),
      P('M92 66 H100 V72 Q106 76 106 82 Q106 90 96 90 Q86 90 86 82 Q86 76 92 72Z', glass, ' stroke-width="1.4"'),
      P('M91 62 H101 V66 H91Z', c.mat('#8a5a2a'), ' stroke-width="1"'), L_('M90 80 Q96 84 102 80', '#ffffff', 1, ' opacity=".7"'),
      // head, grey bun, kind face, round spectacles
      C(60, 22, 9, hair), L_('M53 20 Q60 16 67 20', '#8e93a3', 1),
      P('M46 42 Q46 26 60 25 Q74 26 74 42 Q74 56 60 60 Q46 56 46 42Z', skin),
      P('M45 42 Q44 24 60 23 Q76 24 75 42 Q72 32 60 31 Q48 32 45 42Z', hair),
      E(54, 44, 1.8, 2.1, '#1a2440'), E(66, 44, 1.8, 2.1, '#1a2440'), C(54.6, 43.3, 0.7, '#ffffff'), C(66.6, 43.3, 0.7, '#ffffff'),
      L_('M50.5 44 A3.6 3.6 0 1 0 57.5 44 A3.6 3.6 0 1 0 50.5 44 M62.5 44 A3.6 3.6 0 1 0 69.5 44 A3.6 3.6 0 1 0 62.5 44 M57.5 43.5 H62.5', '#b08a3a', 1),
      P('M55 51 Q60 55 65 51', 'none', ' stroke-width="1.3"'),
      E(51, 50, 2.6, 1.5, '#ff8a7a', ' opacity=".35"'), E(69, 50, 2.6, 1.5, '#ff8a7a', ' opacity=".35"'),
      L_('M49 38 Q53 36 57 38 M63 38 Q67 36 71 38', '#a3a8b6', 1.1),
    ].join('');
  } };
  // The Rift Gate's keeper, Warden Sable (John, 2026-11-25, v120): stands outside by the portal and trades Rift tokens
  // for world boss Legendaries. A tall hooded warden in deep violet with silver stars, a crystal-topped staff and a
  // silver beard under the hood.
  ART.riftkeeper = { w: 120, h: 160, draw(c) {
    const robe = c.lg(['#4c2a8a', '#2a1650', '#160b2e'], 0, 0, 1, 1), robeD = '#120826', trim = c.lg(['#f4f4f6', '#b9bfd0'], 0, 0, 0, 1);
    const skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), beard = c.lg(['#f4f4f6', '#c9ccd6', '#9aa0b2'], 0, 0, 0, 1), staff = c.mat('#6a4426');
    const gem = c.lg(['#ffffff', '#e9d5ff', '#a855f7', '#6d28d9'], 0, 0, 1, 1);
    return [
      // long robe to the ground with a silver hem
      P('M36 66 Q26 108 22 154 Q60 162 98 154 Q94 108 84 66 Q60 56 36 66Z', robe),
      Pn('M64 64 Q74 108 80 158 Q90 157 98 154 Q94 108 84 66Z', robeD, ' opacity=".45"'),
      P('M22 148 Q60 158 98 148 L98 154 Q60 162 22 154Z', trim, ' stroke-width="1"'),
      // silver stars stitched on the robe
      ...[[42, 104], [74, 92], [52, 132], [82, 126], [36, 128]].map(([x, y]) => P('M' + x + ' ' + (y - 4) + ' L' + (x + 1.2) + ' ' + (y - 1.2) + ' L' + (x + 4) + ' ' + y + ' L' + (x + 1.2) + ' ' + (y + 1.2) + ' L' + x + ' ' + (y + 4) + ' L' + (x - 1.2) + ' ' + (y + 1.2) + ' L' + (x - 4) + ' ' + y + ' L' + (x - 1.2) + ' ' + (y - 1.2) + 'Z', '#e6e8f0', ' stroke-width=".6"')),
      // a belt with a token pouch
      P('M38 92 Q60 98 82 92 L82 98 Q60 104 38 98Z', c.mat('#8a6a2a'), ' stroke-width="1"'), P('M66 98 H76 V110 Q71 113 66 110Z', c.mat('#6a3a8a'), ' stroke-width="1"'), C(71, 104, 1.8, '#f5c242'),
      // left arm at the side, right arm holding the staff
      P('M30 70 Q20 96 26 114 L36 112 Q34 96 40 82Z', robe), Eo(30, 116, 5.5, 5, skin),
      L_('M100 26 L94 156', '#3a2614', 5), L_('M100 26 L94 156', '#8a5a2a', 3),
      P('M86 70 Q100 74 100 92 L92 96 Q90 84 82 80Z', robe), Eo(96, 94, 5.5, 5, skin),
      // the staff's rift crystal, glowing
      C(101, 18, 16, c.rg([['#f0e0ff', 0.8], ['#a855f7', 0.35], ['#6d28d9', 0]]), ''),
      P('M101 4 L108 16 L101 30 L94 16Z', gem, ' stroke-width="1.4"'), L_('M98 12 L101 7', '#ffffff', 1, ' opacity=".8"'),
      P('M94 30 Q101 26 108 30 L106 34 Q101 31 96 34Z', staff, ' stroke-width="1"'),
      // hood over the head
      P('M38 50 Q36 16 60 12 Q84 16 82 50 Q84 68 60 72 Q36 68 38 50Z', robe),
      Pn('M60 14 Q82 18 82 50 Q82 66 64 71Z', robeD, ' opacity=".4"'),
      // face in the hood's shadow, silver beard
      P('M48 40 Q48 28 60 27 Q72 28 72 40 Q72 52 60 56 Q48 52 48 40Z', skin),
      Pn('M48 36 Q60 26 72 36 Q66 30 60 30 Q54 30 48 36Z', '#1a0e30', ' opacity=".5"'),
      E(55, 40, 1.8, 2, '#1a2440'), E(65, 40, 1.8, 2, '#1a2440'), C(55.6, 39.3, 0.7, '#ffffff'), C(65.6, 39.3, 0.7, '#ffffff'),
      L_('M51 35 Q55 33 58 35 M62 35 Q65 33 69 35', '#c9ccd6', 1.2),
      P('M48 44 Q50 52 55 50 Q60 54 65 50 Q70 52 72 44 Q76 60 68 74 Q62 82 60 88 Q58 82 52 74 Q44 60 48 44Z', beard),
      P('M54 47 Q60 44 66 47 Q60 50 54 47Z', '#e6e8f0', ' stroke-width=".8"'),
      L_('M56 58 Q58 66 59 74 M64 58 Q62 66 61 74', '#9aa0b2', 0.9),
      // silver clasp at the neck
      C(60, 66, 3, trim, ' stroke-width="1"'),
    ].join('');
  } };
  // Pip the Dicer (v125, NP+ gold sinks; redrawn at John's ask): a lean travelling gambler in a wide-brimmed hat with a
  // long feather, an oxblood greatcoat with gold filigree, a teal waistcoat and watch chain, a monocle and a sly smile.
  // A golden die hovers over his open palm. Sells Lucky Crates for gold.
  ART.dicer = { w: 120, h: 160, draw(c) {
    const coat = c.lg(['#7a2a40', '#4a1626', '#260a14'], 0, 0, 1, 1), coatD = '#1a060e', lining = c.lg(['#2a7a6e', '#164a44'], 0, 0, 1, 1);
    const vest = c.lg(['#2f7a6c', '#1a4a42', '#0e2a26'], 0, 0, 1, 1), shirt = c.lg(['#f4ead2', '#cdbf9c'], 0, 0, 0, 1);
    const pants = c.lg(['#2a2a38', '#14141e'], 0, 0, 0, 1), boot = c.lg(['#4a3020', '#1e120a'], 0, 0, 0, 1), skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1);
    const hat = c.lg(['#33303e', '#1a1822', '#0c0b12'], 0, 0, 1, 1), gold = c.lg(['#fff0b8', '#f5c242', '#a87418'], 0, 0, 1, 1), hair = c.lg(['#4a3426', '#2a1a10']);
    const feather = c.lg(['#e8c27a', '#b0532e', '#6a1e1e'], 0, 0, 1, 0);
    return [
      E(60, 156, 30, 4, '#000', ' opacity=".4"'),
      // boots and trousers under the coat
      P('M48 126 L46 148 L54 148 L56 128Z', pants), P('M64 128 L66 148 L74 148 L72 126Z', pants),
      P('M40 147 H56 V156 H38 Q38 150 40 147Z', boot, ' stroke-width="1.8"'), P('M64 147 H80 Q82 150 82 156 H64Z', boot, ' stroke-width="1.8"'),
      P('M48 150 H52 V153 H48Z', gold, ' stroke-width=".6"'), P('M72 150 H76 V153 H72Z', gold, ' stroke-width=".6"'),
      // the greatcoat: open at the front, long tails behind
      P('M38 66 Q30 104 26 142 Q34 148 46 144 L54 92 L58 70Z', coat), P('M82 66 Q92 104 96 142 Q88 148 76 144 L66 92 L62 70Z', coat),
      Pn('M82 66 Q92 104 96 142 Q90 146 84 146 Q86 104 76 72Z', coatD, ' opacity=".45"'),
      Pn('M54 92 L46 144 Q42 145 40 144 L50 96Z', lining), Pn('M66 92 L76 144 Q80 145 82 144 L70 96Z', lining),
      L_('M26 142 Q34 148 46 144 M96 142 Q88 148 76 144', '#e0b04a', 1.4),
      L_('M38 66 Q30 104 26 142 M82 66 Q92 104 96 142', '#e0b04a', 1, ' opacity=".55"'),
      ...[[34, 128], [88, 128]].map(([x, y]) => L_('M' + (x - 4) + ' ' + y + ' q4 -6 8 0 q-4 6 -8 0', '#e0b04a', 0.9, ' opacity=".8"')),
      // waistcoat, buttons and the watch chain
      P('M50 72 Q60 68 70 72 L70 120 Q60 126 50 120Z', vest),
      ...[82, 94, 106].map(y => C(60, y, 1.6, gold, ' stroke="#5a3a08" stroke-width=".5"')),
      L_('M52 100 Q58 108 66 100', '#f5c242', 1.1), C(66.5, 100, 1.8, gold, ' stroke="#5a3a08" stroke-width=".5"'),
      P('M50 116 Q60 120 70 116 L70 121 Q60 125 50 121Z', c.mat('#3a2414'), ' stroke-width="1"'), P('M57 116 H63 V122 H57Z', gold, ' stroke-width=".7"'),
      // cravat
      P('M54 66 Q60 64 66 66 L64 74 Q60 82 56 74Z', shirt, ' stroke-width="1.2"'), C(60, 72, 1.5, '#b33a3a', ' stroke="#3a0a0a" stroke-width=".5"'),
      // back arm: hand resting on a coin purse at the hip
      P('M40 68 Q30 84 32 104 L40 106 Q40 90 46 78Z', coat), P('M30 102 L42 102 L42 106 L30 106Z', '#e0b04a', ' stroke-width=".8"'),
      P('M36 108 Q44 106 46 114 Q44 122 36 120 Q32 114 36 108Z', c.mat('#6a4426'), ' stroke-width="1.2"'), C(41, 107, 1.4, gold),
      Eo(36, 110, 5, 4.5, skin),
      // front arm: forearm out, palm up, the golden die floating above it
      P('M80 68 Q92 78 90 92 L98 96 L96 102 L84 100 Q78 88 74 78Z', coat), P('M94 94 L100 96 L98 103 L92 101Z', '#e0b04a', ' stroke-width=".8"'),
      P('M98 98 Q108 96 110 100 Q108 104 98 104Z', skin, ' stroke-width="1.4"'),
      C(104, 82, 14, c.rg([['#fff3c0', 0.75], ['#f5c242', 0.3], ['#f5c242', 0]]), ''),
      G([P('M-6 -6 H6 V6 H-6Z', gold, ' stroke-width="1.4"'), C(-3, -3, 1.1, '#5a3a08'), C(0, 0, 1.1, '#5a3a08'), C(3, 3, 1.1, '#5a3a08'), L_('M-4.5 -4.5 H2', '#ffffff', 0.8, ' opacity=".8"')].join(''), 'translate(104 82) rotate(18)'),
      ...[[96, 76], [112, 88], [100, 92]].map(([x, y]) => C(x, y, 0.9, '#fff3c0', ' opacity=".9"')),
      // high collar behind the head
      P('M42 70 Q38 54 46 50 L52 66Z', coat), P('M78 70 Q82 54 74 50 L68 66Z', coat),
      // head: lean face, dark hair at the temples, sly half-smile, curled moustache and a small pointed beard
      P('M48 44 Q48 30 60 29 Q72 30 72 44 Q72 58 60 64 Q48 58 48 44Z', skin),
      P('M47 40 Q46 32 52 30 L52 44 Q48 44 47 40Z', hair, ' stroke-width="1"'), P('M73 40 Q74 32 68 30 L68 44 Q72 44 73 40Z', hair, ' stroke-width="1"'),
      E(55, 44, 1.8, 1.3, '#1a2440'), P('M52.5 42.6 Q55 41.4 57.5 42.6', 'none', ' stroke-width="1"'),
      E(66, 44, 1.9, 2.1, '#1a2440'), C(66.6, 43.4, 0.6, '#ffffff'),
      C(66, 44, 4, 'rgba(220,240,255,.25)', ' stroke="#f5c242" stroke-width="1.1"'), L_('M70 45 Q74 56 70 64', '#f5c242', 0.6),
      L_('M51.5 39.5 Q55 38.4 58 40 M63 38 Q66.5 36.4 70 38.6', '#2a1a10', 1.3),
      L_('M59 46 Q60 50 58.5 52', '#a8684a', 0.9),
      P('M53 54 Q57 52 60 54 Q63 52 67 54 Q69 51 70 52 Q68 56 64 55.5 Q60 55 56 55.5 Q52 56 50 52 Q51 51 53 54Z', hair, ' stroke-width=".8"'),
      L_('M55 57.5 Q60 59.5 66 56.5', '#7a3a2a', 1.1),
      P('M58 60 Q60 59 62 60 L60 67Z', hair, ' stroke-width=".8"'),
      E(53, 50, 2.4, 1.3, '#ff8a7a', ' opacity=".22"'), E(68, 50, 2.4, 1.3, '#ff8a7a', ' opacity=".22"'),
      // wide-brimmed hat, tipped at a rakish angle, gold band with a tiny die and a long feather
      G([
        P('M-15 -4 Q-16 -20 -8 -22 Q0 -19 8 -22 Q16 -20 15 -4Z', hat),
        P('M-36 0 Q-20 -10 0 -8 Q20 -10 36 0 Q20 6 0 4 Q-20 6 -36 0Z', hat, ' stroke-width="2"'),
        Pn('M8 -21 Q15 -19 15 -4 L8 -5Z', '#000', ' opacity=".3"'),
        P('M-15.5 -10 Q0 -14 15.5 -10 L16 -5 Q0 -9 -16 -5Z', gold, ' stroke-width="1"'),
        P('M-3 -11.5 H2 V-6.5 H-3Z', '#fffaf0', ' stroke-width=".6"'), C(-0.5, -9, 0.7, '#1a1a24'),
        P('M-12 -10 Q-30 -34 -46 -30 Q-34 -24 -26 -18 Q-20 -12 -12 -8Z', feather, ' stroke-width="1.2"'),
        L_('M-12 -9 Q-28 -26 -44 -29', '#fff0d0', 0.7, ' opacity=".7"'),
      ].join(''), 'translate(60 31) rotate(-5)'),
    ].join('');
  } };
  // Gulp the Hoard Mimic (v125, NP+ only): a fat treasure chest with too many teeth, googly eyes on the lid, a long pink
  // tongue and stubby feet. Everyone who has started NP+ feeds the same Gulp gold.
  ART.gulp = { w: 160, h: 140, draw(c) {
    const wood = c.lg(['#a8723e', '#7a4a22', '#4a2a10'], 0, 0, 1, 1), woodD = '#3a1e08', band = c.lg(['#fff0b8', '#f5c242', '#a87418'], 0, 0, 0, 1);
    const mouth = c.lg(['#4a0e1e', '#1e0408'], 0, 0, 0, 1), tongue = c.lg(['#ff9ab0', '#e0527a', '#a8264e'], 0, 0, 1, 1), tooth = c.lg(['#ffffff', '#ece4cc'], 0, 0, 0, 1);
    const teeth = (y, up) => { let d = ''; for (let x = 30; x < 130; x += 10) d += P(up ? 'M' + x + ' ' + y + ' L' + (x + 5) + ' ' + (y + 10) + ' L' + (x + 10) + ' ' + y + 'Z' : 'M' + x + ' ' + y + ' L' + (x + 5) + ' ' + (y - 10) + ' L' + (x + 10) + ' ' + y + 'Z', tooth, ' stroke-width="1.2"'); return d; };
    return [
      E(80, 134, 62, 6, '#000', ' opacity=".4"'),
      // stubby feet
      ...[36, 62, 98, 124].map(x => P('M' + (x - 7) + ' 120 Q' + (x - 9) + ' 134 ' + x + ' 134 Q' + (x + 9) + ' 134 ' + (x + 7) + ' 120Z', wood, ' stroke-width="1.8"')),
      // the box
      P('M22 72 H138 V124 Q80 130 22 124Z', wood), Pn('M110 72 H138 V124 Q124 126 110 127Z', woodD, ' opacity=".35"'),
      ...[86, 102].map(y => L_('M24 ' + y + ' H136', '#3a1e08', 1.4, ' opacity=".6"')),
      P('M22 72 H138 V78 H22Z', band, ' stroke-width="1.4"'), P('M36 72 H44 V126 H36Z', band, ' stroke-width="1.4"'), P('M116 72 H124 V126 H116Z', band, ' stroke-width="1.4"'),
      // the open mouth, coins inside, teeth top and bottom, the tongue lolling over the front
      P('M26 72 Q80 52 134 72 Q80 80 26 72Z', mouth, ' stroke-width="1.6"'),
      ...[[60, 68], [72, 64], [86, 66], [98, 68], [78, 70]].map(([x, y]) => Eo(x, y, 5, 2.4, band, ' stroke-width="1"')),
      teeth(72, false),
      P('M70 74 Q66 96 74 110 Q82 118 90 108 Q96 94 90 74Z', tongue, ' stroke-width="1.8"'), L_('M80 78 Q80 94 81 106', '#a8264e', 1.4),
      // the lid, tipped open, with teeth along its edge and a lock plate
      P('M20 66 Q80 50 140 66 L134 28 Q80 4 26 28Z', wood), Pn('M112 30 Q130 34 134 28 L140 66 Q126 62 114 60Z', woodD, ' opacity=".35"'),
      P('M20 66 Q80 50 140 66 L139 60 Q80 44 21 60Z', band, ' stroke-width="1.2"'), P('M74 10 H86 V54 H74Z', band, ' stroke-width="1.4"'),
      ...(() => { let d = []; for (let x = 28; x < 132; x += 10) d.push(P('M' + x + ' ' + (62 - Math.abs(x - 80) * 0.0) + ' L' + (x + 5) + ' ' + (71 - Math.abs(x + 5 - 80) * 0.12) + ' L' + (x + 10) + ' ' + 62 + 'Z', tooth, ' stroke-width="1.2"')); return d; })(),
      P('M74 34 H86 V46 H74Z', c.mat('#c9a040'), ' stroke-width="1.2"'), C(80, 39, 2, '#3a1e08'),
      // googly eyes on top of the lid, looking at the party
      Eo(54, 22, 11, 11, '#ffffff', ' stroke-width="2"'), Eo(106, 22, 11, 11, '#ffffff', ' stroke-width="2"'),
      C(50, 24, 5, '#1a1a24'), C(102, 24, 5, '#1a1a24'), C(48.5, 22.5, 1.6, '#ffffff'), C(100.5, 22.5, 1.6, '#ffffff'),
      L_('M42 8 Q54 2 64 8 M96 8 Q106 2 118 8', '#3a1e08', 2.2),
    ].join('');
  } };
  // Mercy Corps wounded (v117, John: "needs better art"): a field medic slumped against a boulder on a bedroll,
  // head bandaged, arm in a sling, the Corps' green heart on tabard and satchel, a dimmed lantern at their side.
  // Faces left, toward the party. 200x130 so it reads as a scene, not another party healer.
  ART.wounded = { w: 200, h: 130, draw(c) {
    const rock = c.lg(['#6b6475', '#4a4452', '#2c2832'], 0, 0, 1, 1), moss = c.lg(['#4f8a46', '#2f5a2a']);
    const roll = c.mat('#3f7a5a'), rollD = c.t('#1f4a34'), tab = c.lg(['#fbf8f0', '#e4dccb', '#bfb39a'], 0, 0, 1, 1), tabD = c.t('#8a7f68');
    const pants = c.mat('#5b4a3a'), boot = c.lg(['#4a3424', '#22160e']), skin = c.lg([SK.light, SK.mid], 0, 0, 1, 1), hair = c.lg(['#7a4a26', '#4a2a14']);
    const bag = c.lg(['#a87a46', '#6e4a26'], 0, 0, 1, 1), white = c.lg(['#ffffff', '#e8e8ea']), heart = '#22c55e', heartD = '#15803d';
    const hrt = (x, y, k) => P('M' + x + ' ' + (y + 3 * k) + ' C' + (x - 7 * k) + ' ' + (y - 3 * k) + ' ' + (x - 3 * k) + ' ' + (y - 8 * k) + ' ' + x + ' ' + (y - 4 * k) + ' C' + (x + 3 * k) + ' ' + (y - 8 * k) + ' ' + (x + 7 * k) + ' ' + (y - 3 * k) + ' ' + x + ' ' + (y + 3 * k) + 'Z', heart, ' stroke="' + heartD + '" stroke-width="1"');
    return [
      E(104, 122, 92, 7, '#000000', ' opacity=".35"'),
      // boulder and moss
      P('M118 122 Q112 70 134 46 Q160 26 184 44 Q198 66 194 122Z', rock), Pn('M160 34 Q190 46 194 80 Q194 104 190 122 L176 122 Q184 80 160 34Z', '#1e1b24', ' opacity=".35"'),
      Pn('M132 50 Q150 36 170 38 Q150 44 140 56Z', '#8a8496', ' opacity=".6"'), P('M120 120 Q126 108 140 112 Q150 104 164 112 Q176 108 192 120Z', moss, ' stroke-width="1.6"'),
      // bedroll
      P('M30 112 Q30 102 44 102 H150 Q162 104 160 114 Q158 122 146 122 H42 Q30 122 30 112Z', roll), Pn('M44 114 H150 Q158 116 156 120 H42Z', rollD, ' opacity=".5"'),
      L_('M60 103 V121 M120 103 V121', '#e6c08a', 1.6),
      // legs stretched toward the party, boots up
      P('M110 98 Q80 96 54 100 L54 110 Q82 110 112 110Z', pants), P('M108 88 Q84 90 62 92 L62 101 Q86 101 112 100Z', pants),
      P('M44 92 Q40 92 40 100 L40 112 Q46 116 56 112 L56 98 Q52 92 44 92Z', boot), P('M52 82 Q48 82 48 90 L48 101 Q54 104 64 101 L64 88 Q60 82 52 82Z', boot),
      // torso leaning back on the boulder: Mercy Corps tabard over a dark undershirt
      P('M104 106 Q98 80 110 58 Q122 46 138 54 Q146 72 140 106Z', c.mat('#3a4a5a')),
      P('M108 104 Q104 82 114 62 Q124 54 134 60 Q140 78 136 104Z', tab), Pn('M126 58 Q136 62 136 104 L128 104 Q132 80 126 58Z', tabD, ' opacity=".35"'),
      hrt(122, 80, 1.3), L_('M108 104 H136', '#bfb39a', 1.4),
      // right arm in a white sling across the chest
      P('M110 66 Q100 76 104 88 Q112 92 126 86 L124 80 Q114 82 112 78Z', c.mat('#3a4a5a')), P('M102 84 Q112 94 130 84 L132 90 Q114 100 100 90Z', white, ' stroke-width="1.6"'),
      L_('M114 62 L132 88', '#d4d4d8', 2.4), Eo(102, 87, 4.6, 4.2, skin),
      // left arm down to the ground, resting by a dim lantern
      P('M136 64 Q146 80 140 104 L132 104 Q136 86 130 72Z', c.mat('#3a4a5a')), Eo(136, 107, 4.6, 4.2, skin),
      // head tipped back against the rock, eyes closed, bandage with a red mark
      P('M116 40 Q114 22 130 20 Q146 22 146 38 Q146 54 132 56 Q116 54 116 40Z', skin),
      P('M115 36 Q114 16 132 16 Q150 18 147 38 Q142 26 132 26 Q120 26 115 36Z', hair),
      P('M114 30 Q130 24 148 30 L148 37 Q130 31 114 37Z', white, ' stroke-width="1.6"'), E(122, 33, 3, 2, '#e5484d', ' opacity=".85"'), L_('M146 33 L154 38 M146 35 L152 42', '#e8e8ea', 1.8),
      L_('M121 42 Q124 44 127 42 M133 42 Q136 44 139 42', '#2a2030', 1.3), L_('M127 49 Q130 47 133 49', '#a0604a', 1.2),
      E(122, 47, 2.4, 1.4, '#ff8a7a', ' opacity=".3"'), Pn('M140 44 Q144 46 142 50', 'none', ' stroke="#9ad7ff" stroke-width="1"'),
      // satchel with the green heart, bandage roll spilling out
      G(P('M60 74 Q58 66 66 64 H90 Q98 66 96 74 L98 94 Q78 100 58 94Z', bag) + L_('M64 66 Q78 50 92 66', '#5a3a1a', 2.2) +
        P('M60 72 Q78 64 96 72 L94 84 Q78 90 62 84Z', c.t('#7a5430')) + C(78, 85, 2, '#f5c242') + hrt(78, 78, 1) +
        P('M94 92 Q104 92 110 98 L102 102 Q96 98 92 98Z', white, ' stroke-width="1.4"') + Eo(94, 96, 4, 4, white, ' stroke-width="1.4"'), 'translate(-44 34) scale(.82)'),
      // dimmed lantern beside the hand
      P('M150 112 H164 V96 Q164 90 157 90 Q150 90 150 96Z', c.lg(['#ffe9a8', '#f5c242', '#a8742e'], 0, 0, 1, 1), ' stroke-width="1.8" opacity=".9"'),
      L_('M150 98 H164 M157 90 V86 M152 86 Q157 80 162 86', '#3a2a1a', 1.6), C(157, 104, 9, c.rg([['#fff3c0', 0.5], ['#f5c242', 0.15], ['#f5c242', 0]]), ''),
    ].join('');
  } };
  ART.necro = { w: 120, h: 160, draw(c) {
    const robe = c.mat('#4c3280'), robeD = c.t('#1e1236'), trim = c.lg(['#c9c2d8', '#8a7fa8']), bone = c.lg(['#fffaf0', '#e8dfc8', '#a89c80']);
    const wood = c.lg(['#4a3a2a', '#1e140c'], 0, 0, 1, 0), green = '#7affc8';
    return [
      // scythe-staff with skull
      G(P('M-2.5 0 H2.5 V132 H-2.5Z', wood) + L_('M-1 6 V126', '#6a5a48', 0.8) +
        P('M2 6 Q36 -4 52 22 Q34 8 4 16Z', c.lg(['#e6edf5', '#8a98aa', '#3a4454'], 0, 0, 1, 1)) + L_('M6 9 Q32 2 48 18', '#ffffff', 0.8, ' opacity=".7"') +
        C(0, -6, 20, c.rg([[green, 0.55], [green, 0.15], [green, 0]])) +
        P('M-9 -6 Q-10 -20 0 -21 Q10 -20 9 -6 Q9 0 5 2 L5 5 H-5 L-5 2 Q-9 0 -9 -6Z', bone) +
        E(-3.6, -9, 2.6, 3, '#14101c') + E(3.6, -9, 2.6, 3, '#14101c') + C(-3.6, -9, 1.1, green) + C(3.6, -9, 1.1, green) +
        L_('M-3 3 V5 M0 3 V5 M3 3 V5', '#14101c', 0.9), 'translate(88 26)'),
      // robe with tattered hem
      P('M38 70 Q30 112 26 148 L32 154 L38 148 L44 156 L52 150 L60 158 L68 150 L76 156 L84 148 L90 154 Q88 112 80 70 Q60 62 38 70Z', robe),
      Pn('M62 70 Q68 112 72 152 L76 156 L84 148 L90 154 Q88 112 80 70Z', robeD, ' opacity=".5"'),
      L_('M44 92 Q40 120 36 146', '#ffffff', 1, ' opacity=".14"'),
      // bone clasp chain and rune belt
      P('M40 100 Q60 108 80 100 L80 106 Q60 114 40 106Z', '#20142e'),
      ...[46, 54, 62, 70, 76].map((x, i) => E(x, 104 + (i % 2), 2.4, 1.8, '#e8dfc8', ' stroke="' + OUT + '" stroke-width="0.8"')),
      L_('M52 118 L56 126 L52 134 M66 120 L62 128 L66 136', green, 1.2, ' opacity=".65"'),
      // sleeves with bony hands
      P('M40 72 Q28 86 30 104 L40 104 Q40 90 48 80Z', robe), P('M30 102 L28 110 M33 104 L32 112 M36 104 L37 111', 'none', ' stroke="#e8dfc8" stroke-width="2" stroke-linecap="round"'),
      P('M78 72 Q92 82 92 96 L84 100 Q80 88 72 82Z', robe), Eo(88, 98, 4.5, 4, '#cfc6b0'),
      // cowl with skull mantle
      P('M34 54 Q32 14 59 8 Q86 14 84 54 Q80 72 59 76 Q38 72 34 54Z', c.mat('#3b2563')),
      Pn('M68 14 Q86 24 84 52 Q80 68 68 74 Q80 48 68 14Z', '#000000', ' opacity=".3"'),
      L_('M37 52 Q36 20 59 12', '#ffffff', 1.2, ' opacity=".18"'),
      P('M44 46 Q44 28 59 26 Q74 28 74 46 Q72 62 59 66 Q46 62 44 46Z', '#0e0a18'),
      eye(c, 53, 44, 2.2, green), eye(c, 66, 44, 2.2, green),
      // shoulder skull mantle
      P('M30 64 Q38 58 46 64 Q44 74 36 74 Q28 72 30 64Z', bone), E(35, 66, 1.6, 2, '#14101c'), E(41, 66, 1.6, 2, '#14101c'),
      P('M72 64 Q80 58 88 64 Q90 72 82 74 Q74 74 72 64Z', bone), E(77, 66, 1.6, 2, '#14101c'), E(83, 66, 1.6, 2, '#14101c'),
      // floating souls
      C(22, 70, 4, c.rg([[green, 0.8], [green, 0]])), C(100, 60, 3, c.rg([[green, 0.8], [green, 0]])),
    ].join('');
  } };

  // skeleton raised by the necromancer: 80 x 90, standing on y = 88, facing right
  ART.minion = { w: 80, h: 90, draw(c) {
    const bone = c.lg(['#fffaf0', '#e2d8c0', '#9c9078']), green = '#7affc8';
    return [
      C(40, 50, 34, c.rg([[green, 0.18], [green, 0]])),
      L_('M34 64 L30 86 M46 64 L50 86', '#e2d8c0', 4.5), L_('M34 64 L30 86 M46 64 L50 86', OUT, 0.8, ' opacity=".5"'),
      E(28, 87, 6, 2.5, '#d8cfb8', ' stroke="' + OUT + '" stroke-width="1.6"'), E(52, 87, 6, 2.5, '#d8cfb8', ' stroke="' + OUT + '" stroke-width="1.6"'),
      P('M32 60 Q40 56 48 60 L46 68 H34Z', bone),
      L_('M40 34 V60', '#d8cfb8', 3.5),
      ...[38, 44, 50].map(y => L_('M30 ' + y + ' Q40 ' + (y + 4) + ' 50 ' + y, '#e2d8c0', 2.6)),
      L_('M30 36 L22 50 L28 60 M50 36 L60 46 L68 40', '#e2d8c0', 3.4),
      P('M66 30 L72 42 L64 40Z', c.lg(['#ffffff', '#8a98aa']), ''),
      P('M28 22 Q26 6 40 4 Q54 6 52 22 Q52 28 46 30 L46 34 H34 L34 30 Q28 28 28 22Z', bone),
      E(34, 18, 4, 4.6, '#14101c'), E(46, 18, 4, 4.6, '#14101c'), eye(c, 34, 18, 1.6, green), eye(c, 46, 18, 1.6, green),
      L_('M36 30 V33 M40 30 V33 M44 30 V33', '#14101c', 1),
      Pn('M30 12 Q34 6 40 6', 'none', ' stroke="#ffffff" stroke-width="1.4" opacity=".7"'),
    ].join('');
  } };
  // ---------------- monsters: 160 x 160 on y = 156, facing right (the arena flips them) ----------------
  const F = (draw, w, h) => ({ w: w || 160, h: h || 160, draw });
  const spikes = (cx, cy, r, n, len, fill) => { let d = ''; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.35, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; d += P('M' + (x - 3) + ' ' + (y + 2) + ' L' + (cx + Math.cos(a) * (r + len)) + ' ' + (cy + Math.sin(a) * (r + len)) + ' L' + (x + 3) + ' ' + (y + 2) + 'Z', fill); } return d; };

  ART.slime = F(c => {
    const g = c.t('#5fbf5a'), body = c.rg([[lit(g, 0.25), 0.95], [g, 0.92], [lit(g, -0.22), 0.95]], 0.38, 0.32, 0.75);
    return [
      E(80, 152, 54, 6, lit(g, -0.3), ' opacity=".5"'),
      P('M24 150 Q14 120 34 96 Q50 70 80 66 Q112 68 128 96 Q146 122 136 150 Q122 158 108 150 Q100 158 92 151 Q82 158 70 151 Q58 158 48 150 Q36 158 24 150Z', body),
      C(56, 120, 6, lit(g, 0.3), ' opacity=".45"'), C(104, 128, 4, lit(g, 0.3), ' opacity=".45"'), C(90, 140, 3, lit(g, 0.35), ' opacity=".5"'), C(66, 138, 2.5, lit(g, 0.35), ' opacity=".5"'),
      C(118, 108, 7, c.rg([['#fff6c0', 0.9], ['#d8a83a', 0.6]]), ' stroke="' + OUT + '" stroke-width="1.2" opacity=".85"'),
      Pn('M40 96 Q52 74 76 72 Q56 82 48 100Z', '#ffffff', ' opacity=".55"'), E(46, 106, 3, 4, '#ffffff', ' opacity=".6"'),
      Eo(66, 102, 11, 13, '#f4fbe8'), Eo(98, 102, 11, 13, '#f4fbe8'),
      E(70, 104, 5.5, 7, '#14200f'), E(102, 104, 5.5, 7, '#14200f'), C(72, 101, 2, '#ffffff'), C(104, 101, 2, '#ffffff'),
      P('M68 124 Q84 136 100 124 Q96 132 84 134 Q72 132 68 124Z', lit(g, -0.35)),
      Pn('M120 148 Q122 156 120 160 Q118 156 118 150Z', g, ' opacity=".9"'),
    ].join('');
  });

  ART.shard = F(c => {
    const cr = c.t('#7fd6e8'), face = (d, k) => P(d, c.lg([lit(cr, 0.3 - k), lit(cr, -k), lit(cr, -0.25 - k)], 0, 0, 1, 1));
    const leg = (x, y, dx, flip) => P('M' + x + ' ' + y + ' L' + (x + dx * 0.6) + ' ' + (y - 22) + ' L' + (x + dx) + ' ' + (y + 30) + ' L' + (x + dx * 0.9) + ' ' + (y + 31) + ' L' + (x + dx * 0.45) + ' ' + (y - 14) + ' L' + (x + (flip ? -4 : 4)) + ' ' + (y + 4) + 'Z', c.lg([lit(cr, 0.15), lit(cr, -0.3)]));
    return [
      E(80, 152, 60, 6, '#000', ' opacity=".35"'),
      leg(52, 116, -30, 1), leg(60, 120, -18, 1), leg(104, 116, 30), leg(96, 120, 18),
      face('M80 60 L118 92 L106 132 L80 140 L54 132 L42 92Z', 0),
      face('M80 60 L118 92 L92 100Z', -0.12), face('M80 60 L42 92 L68 100Z', 0.08), face('M68 100 L92 100 L80 140Z', 0.14),
      face('M42 92 L54 132 L68 100Z', 0.2), face('M118 92 L106 132 L92 100Z', 0.05),
      L_('M80 64 L80 96 M50 94 L76 98', '#ffffff', 1.2, ' opacity=".7"'),
      face('M66 60 L72 34 L78 62Z', -0.1), face('M86 58 L96 28 L98 64Z', 0.02), face('M104 72 L122 50 L114 82Z', 0.08),
      eye(c, 72, 108, 3.5, '#ff5ad0'), eye(c, 92, 106, 4.5, '#ff5ad0'), eye(c, 82, 120, 2.6, '#ff5ad0'),
      C(80, 100, 44, c.rg([['#d6fbff', 0.15], ['#d6fbff', 0]])),
    ].join('');
  });

  ART.sentinel = F(c => {
    const iron = c.lg(['#c2ad8e', '#8a7458', '#4a3c2c'], 0, 0, 1, 1), ironD = c.lg(['#8a7458', '#3a2e22']), rust = c.t('#9a4a2a');
    const rivet = (x, y) => C(x, y, 1.8, '#e0caa0', ' stroke="' + OUT + '" stroke-width=".8"');
    return [
      E(80, 152, 50, 6, '#000', ' opacity=".4"'),
      P('M56 118 H72 V150 H52Z', ironD), P('M88 118 H104 L108 150 H88Z', iron),
      P('M48 146 H76 V156 H46Z', ironD), P('M86 146 H112 L114 156 H86Z', ironD),
      P('M46 60 Q80 46 114 60 L110 120 Q80 130 50 120Z', iron),
      Pn('M86 52 Q104 54 114 60 L110 120 Q98 125 86 126Z', '#000', ' opacity=".25"'),
      L_('M50 76 H110 M52 100 H108', OUT, 1.6), ...[56, 70, 90, 104].map(x => rivet(x, 70) + rivet(x, 94) + rivet(x, 116)),
      Pn('M60 104 Q66 98 74 106 Q68 112 60 104Z', rust, ' opacity=".7"'), Pn('M96 80 Q104 76 106 86 Q100 90 96 80Z', rust, ' opacity=".7"'),
      C(80, 88, 12, '#1a120c', ' stroke="' + OUT + '" stroke-width="2"'), C(80, 88, 7, c.rg([['#fff0b0'], ['#ff8a3d'], ['#a8300c']])), C(80, 88, 20, c.rg([['#ff8a3d', 0.5], ['#ff8a3d', 0]])),
      // arms
      P('M44 62 Q28 70 26 96 L32 118 L44 114 L40 94 Q48 80 52 70Z', iron), P('M22 114 H46 L44 130 H24Z', ironD),
      P('M116 62 Q132 70 134 96 L128 118 L116 114 L120 94 Q112 80 108 70Z', iron), P('M114 114 H138 L136 130 H116Z', ironD),
      // head
      P('M62 34 Q80 20 98 34 L96 56 Q80 62 64 56Z', iron), P('M66 40 H94 V48 H66Z', '#1a120c'),
      eye(c, 82, 44, 3.2, '#ff8a3d'), rivet(68, 52), rivet(92, 52), L_('M70 30 L66 18 M90 30 L94 18', '#4a3c2c', 2.4),
      L_('M50 64 Q80 52 110 64', '#ffffff', 1.2, ' opacity=".35"'),
    ].join('');
  });

  ART.eel = F(c => {
    const sk = c.t('#3a8aa8'), body = c.lg([lit(sk, 0.18), sk, lit(sk, -0.25)], 0, 0, 1, 0), belly = c.lg(['#f0e6c0', '#c0b088']);
    return [
      E(80, 148, 66, 10, c.t('#1a4a5a'), ' opacity=".8" stroke="' + OUT + '" stroke-width="2"'), E(80, 146, 56, 6, c.t('#4aa8c0'), ' opacity=".5"'),
      L_('M34 146 Q44 142 52 146 M100 148 Q110 144 120 148', '#d6fbff', 1.2, ' opacity=".7"'),
      P('M54 148 Q40 110 60 84 Q80 58 104 52 Q124 50 130 64 Q120 60 108 66 Q86 80 80 104 Q76 126 92 148Z', body),
      Pn('M60 144 Q52 110 66 88 Q76 76 86 72 Q72 92 70 110 Q68 128 76 146Z', belly, ' opacity=".9"'),
      P('M84 66 L90 44 L98 58 L104 40 L110 54 L118 42 L120 58Z', c.lg([lit(sk, 0.3), c.t('#e8604a')], 0, 0, 0, 1)),
      // head
      P('M96 54 Q118 40 142 52 Q152 60 148 70 Q132 82 112 80 Q100 76 96 54Z', body),
      P('M118 70 Q132 78 148 70 Q144 82 126 84 Q116 82 118 70Z', '#3a0e14'),
      ...[122, 128, 134, 140].map(x => P('M' + x + ' 71 L' + (x + 2) + ' 77 L' + (x + 4) + ' 71Z', '#ffffff', ' stroke-width="1"')),
      eye(c, 124, 58, 3.4, '#ffd84a'), L_('M114 52 Q124 48 132 52', '#ffffff', 1.4, ' opacity=".5"'),
      ...[[70, 100], [78, 88], [66, 120]].map(([x, y]) => E(x, y, 3, 2, lit(sk, 0.3), ' opacity=".6"')),
    ].join('');
  });

  ART.thorn = F(c => {
    const vine = c.lg([c.t('#6a9a3a'), c.t('#2e4a1a')], 0, 0, 1, 1), bark = c.lg([c.t('#7a5a34'), c.t('#3a2614')]), leaf = c.mat('#5aa83a');
    const thorn = (x, y, a) => P('M' + x + ' ' + y + ' l' + (Math.cos(a) * 12) + ' ' + (Math.sin(a) * 12) + ' l' + (Math.cos(a + 1.6) * 5) + ' ' + (Math.sin(a + 1.6) * 5) + 'Z', '#e8d8a8', ' stroke-width="1.2"');
    return [
      E(80, 152, 54, 6, '#000', ' opacity=".4"'),
      P('M46 150 Q44 120 56 104 L62 112 Q56 130 60 150Z', bark), P('M104 150 Q110 124 100 104 L94 112 Q100 130 96 150Z', bark),
      P('M36 106 Q30 70 56 52 Q80 38 104 52 Q130 70 124 106 Q110 126 80 128 Q50 126 36 106Z', vine),
      L_('M44 90 Q64 70 84 80 Q104 90 118 72 M46 108 Q70 96 92 108 Q108 116 120 104 M60 60 Q74 74 70 96', c.t('#2a3e14'), 4),
      L_('M44 90 Q64 70 84 80 Q104 90 118 72', lit(c.t('#8aba4a'), 0.05), 1.4),
      thorn(40, 80, -2.6), thorn(56, 54, -2), thorn(100, 50, -1.1), thorn(124, 86, -0.4), thorn(116, 114, 0.5), thorn(44, 116, 2.6), thorn(80, 44, -1.6),
      P('M70 40 Q60 20 74 10 Q78 26 76 40Z', leaf), P('M88 40 Q104 22 118 28 Q104 36 92 44Z', leaf),
      P('M60 88 Q80 80 100 88 Q98 106 80 108 Q62 106 60 88Z', '#1a2410'),
      eye(c, 70, 94, 3.4, '#ff4a3a'), eye(c, 92, 94, 3.4, '#ff4a3a'),
      P('M68 104 L72 100 L76 104 L80 100 L84 104 L88 100 L92 104', 'none', ' stroke="#e8d8a8" stroke-width="1.6"'),
      ...[[52, 72], [112, 98]].map(([x, y]) => C(x, y, 5, c.lg(['#ff9ac0', '#c02a6a']), ' stroke="' + OUT + '" stroke-width="1.4"')),
    ].join('');
  });

  ART.prism = F(c => {
    const gl = c.t('#9fb4ff'), facet = k => c.lg([lit(gl, 0.25 - k), lit(gl, -k), lit(gl, -0.3 - k)], 0, 0, 1, 1);
    return [
      E(80, 150, 34, 4, '#000', ' opacity=".35"'),
      C(80, 78, 64, c.rg([[lit(gl, 0.2), 0.35], [gl, 0]])),
      L_('M40 40 L52 60 L44 66 L58 86 M122 34 L110 56 L120 60 L104 84 M36 118 L54 108 L50 98 L66 94 M126 120 L110 108 L114 98 L98 92', '#e9fdff', 2.2, ' filter="' + c.glowF(1.6) + '"'),
      L_('M40 40 L52 60 L44 66 L58 86 M122 34 L110 56 L120 60 L104 84', '#ffffff', 1),
      P('M80 26 L116 66 L102 118 L80 132 L58 118 L44 66Z', facet(0)),
      P('M80 26 L116 66 L80 74Z', facet(-0.1)), P('M80 26 L44 66 L80 74Z', facet(0.08)), P('M44 66 L58 118 L80 74Z', facet(0.18)), P('M116 66 L102 118 L80 74Z', facet(0.04)), P('M58 118 L80 132 L102 118 L80 74Z', facet(0.12)),
      C(80, 80, 16, '#0e1430', ' stroke="' + OUT + '" stroke-width="2"'), C(80, 80, 11, c.rg([['#ffffff'], ['#bfe8ff'], ['#4a78ff']])), C(80, 80, 4, '#0a0e20'), C(77, 77, 2, '#ffffff'),
      L_('M78 30 L60 64', '#ffffff', 1.4, ' opacity=".8"'),
      ...[[34, 74], [128, 82], [80, 14]].map(([x, y]) => P('M' + x + ' ' + (y - 7) + ' L' + (x + 4) + ' ' + y + ' L' + x + ' ' + (y + 7) + ' L' + (x - 4) + ' ' + y + 'Z', facet(0.05))),
    ].join('');
  });

  ART.hound = F(c => {
    const fur = c.lg([c.t('#4a4a66'), c.t('#24243a'), c.t('#12121e')], 0, 0, 1, 1), rift = '#c07aff';
    return [
      E(80, 152, 62, 6, '#000', ' opacity=".45"'),
      P('M34 104 Q20 96 14 76 Q26 86 38 88Z', fur),
      P('M44 120 L40 150 L52 150 L56 122Z', fur), P('M64 122 L64 150 L76 150 L74 120Z', fur),
      P('M30 96 Q40 74 76 72 Q104 70 112 84 L108 112 Q90 126 60 124 Q36 122 30 96Z', fur),
      P('M98 118 L100 150 L112 150 L110 116Z', fur), P('M112 112 L120 150 L132 150 L122 108Z', fur),
      ...[[38, 150], [62, 150], [98, 150], [118, 150]].map(([x, y]) => L_('M' + (x + 2) + ' ' + y + ' l-2 4 M' + (x + 7) + ' ' + y + ' l-1 4 M' + (x + 12) + ' ' + y + ' l0 4', '#e8e0d0', 1.4)),
      L_('M50 84 L58 96 L52 104 L62 112 M80 80 L76 94 L86 100', rift, 2.2, ' filter="' + c.glowF(1.4) + '"'), L_('M50 84 L58 96 L52 104 L62 112 M80 80 L76 94 L86 100', '#f3d0ff', 1),
      P('M44 78 L48 62 L56 76 L62 60 L68 74 L74 58 L80 72Z', fur),
      // head
      P('M100 70 Q112 52 132 56 Q150 62 154 76 Q150 88 136 90 Q118 98 104 92Z', fur),
      P('M108 58 L106 36 L120 54Z', fur), P('M120 56 L124 34 L132 56Z', fur), Pn('M110 54 L108 42 L117 53Z', '#6a3a8a'),
      P('M132 84 Q144 92 154 78 Q150 96 136 98 Q126 96 132 84Z', '#2a0a18'),
      ...[136, 142, 148].map(x => P('M' + x + ' 84 L' + (x + 2) + ' 90 L' + (x + 4) + ' 83Z', '#ffffff', ' stroke-width="1"')),
      C(154, 75, 2.4, '#0a0a12'), eye(c, 128, 68, 3.6, '#d06bff'),
      L_('M104 64 Q118 54 136 58', '#9a9ac0', 1.2, ' opacity=".5"'),
    ].join('');
  });

  ART.riftling = F(c => {
    const v = c.t('#6a3ab0'), body = c.rg([[lit(v, 0.2)], [v], [lit(v, -0.3)]], 0.4, 0.35, 0.7);
    return [
      E(80, 152, 40, 5, '#000', ' opacity=".4"'),
      C(80, 96, 58, c.rg([['#c07aff', 0.35], ['#c07aff', 0]])),
      P('M58 120 L52 150 L64 150 L68 124Z', body), P('M92 124 L96 150 L108 150 L102 120Z', body),
      P('M48 96 Q44 64 80 58 Q116 64 112 96 Q110 126 80 130 Q50 126 48 96Z', body),
      P('M52 66 Q36 46 40 26 Q50 46 62 58Z', c.lg(['#2a1a3a', '#0a0612'])), P('M108 66 Q124 46 120 26 Q110 46 98 58Z', c.lg(['#2a1a3a', '#0a0612'])),
      P('M48 92 Q30 96 22 114 L32 116 Q38 104 50 102Z', body), P('M112 92 Q130 96 138 114 L128 116 Q122 104 110 102Z', body),
      L_('M22 114 l-4 6 M26 116 l-1 7 M30 116 l2 6 M138 114 l4 6 M134 116 l1 7 M130 116 l-2 6', '#e8d8ff', 1.6),
      Pn('M60 70 Q74 62 90 64 Q70 70 62 84Z', '#ffffff', ' opacity=".3"'),
      eye(c, 68, 88, 4.2, '#ffe14a'), eye(c, 92, 88, 4.2, '#ffe14a'),
      P('M66 106 Q80 116 94 106 Q90 114 80 116 Q70 114 66 106Z', '#14081e'),
      P('M70 108 L72 112 L74 108Z M86 108 L88 112 L90 108Z', '#ffffff', ' stroke-width=".8"'),
      L_('M64 96 L58 110 L66 118 M98 98 L104 112', '#e9c8ff', 1.4, ' opacity=".8"'),
      P('M108 120 Q130 130 128 150 Q122 136 104 130Z', body),
    ].join('');
  });

  ART.rat = F(c => {
    const fur = c.lg([c.t('#8a7a6a'), c.t('#5a4a3a'), c.t('#2e241a')], 0, 0, 1, 1), pink = '#e89a9a';
    return [
      E(80, 152, 58, 6, '#000', ' opacity=".4"'),
      L_('M30 130 Q4 120 10 96 Q14 84 24 82', pink, 4), L_('M30 130 Q4 120 10 96 Q14 84 24 82', OUT, 0.8, ' opacity=".4"'),
      P('M28 128 Q22 100 46 86 Q74 72 104 82 Q124 92 124 116 Q118 140 84 142 Q46 144 28 128Z', fur),
      L_('M44 96 Q48 104 44 112 M58 90 Q62 100 58 108 M72 88 Q76 98 72 106', OUT, 1, ' opacity=".4"'),
      P('M44 136 L40 150 L56 150 L56 138Z', fur), P('M96 136 L96 150 L112 150 L108 134Z', fur),
      L_('M40 150 l-2 4 M46 150 l0 4 M52 150 l2 4 M96 150 l-2 4 M102 150 l0 4 M108 150 l2 4', pink, 1.6),
      // head
      P('M100 84 Q116 70 136 82 Q154 96 154 108 Q148 116 132 116 Q112 116 100 104Z', fur),
      Eo(108, 76, 10, 12, fur), E(108, 77, 6, 8, pink),
      C(154, 106, 4, '#2a1214', ' stroke="' + OUT + '" stroke-width="1.6"'),
      P('M140 114 H146 V124 H140Z', '#fff6d8', ' stroke-width="1.4"'), L_('M143 114 V123', '#d8c8a0', 0.8),
      L_('M146 104 L164 98 M146 108 L166 108 M146 112 L162 118', '#e8e0d0', 0.9),
      eye(c, 128, 94, 3.2, '#ff3a3a'),
      L_('M104 86 Q118 76 134 84', '#c8b8a8', 1.2, ' opacity=".5"'),
    ].join('');
  });

  ART.bat = F(c => {
    const wing = c.lg([c.t('#5a3a6a'), c.t('#2a1638')], 0, 0, 0, 1), fur = c.mat('#4a3a5a');
    const membrane = (s) => '<g transform="translate(80 0) scale(' + s + ' 1) translate(-80 0)">' +
      P('M76 84 Q60 50 20 44 Q26 58 18 66 Q32 66 30 80 Q44 76 46 90 Q58 86 62 100 Q70 92 76 98Z', wing) +
      L_('M74 86 L24 48 M70 88 L28 74 M68 92 L46 88', '#7a5a8a', 1.4) + '</g>';
    return [
      E(80, 150, 30, 4, '#000', ' opacity=".3"'),
      membrane(1), membrane(-1),
      Eo(80, 92, 20, 24, fur), Pn('M68 80 Q76 72 86 74 Q74 80 70 94Z', '#ffffff', ' opacity=".25"'),
      P('M64 74 L60 52 L74 68Z', fur), P('M96 74 L100 52 L86 68Z', fur), Pn('M65 68 L63 58 L70 66Z', '#c07a9a'), Pn('M95 68 L97 58 L90 66Z', '#c07a9a'),
      eye(c, 72, 88, 3.4, '#ff4a4a'), eye(c, 88, 88, 3.4, '#ff4a4a'),
      P('M74 100 Q80 106 86 100', 'none'), P('M74 100 L76 107 L78 100Z M82 100 L84 107 L86 100Z', '#ffffff', ' stroke-width="1"'),
      L_('M72 114 l-3 8 M88 114 l3 8', '#2a1638', 2.4),
    ].join('');
  });

  ART.skeleton = F(c => {
    const bone = c.lg(['#fffaf0', '#e2d8c0', '#9c9078']), rustS = c.lg(['#d8dee6', '#8a96a6', '#5a4a3a'], 0, 0, 1, 0), wood = c.lg([c.t('#8a5a34'), c.t('#4a2e18')]);
    return [
      E(80, 152, 44, 5, '#000', ' opacity=".4"'),
      L_('M70 112 L64 150 M90 112 L96 150', '#e2d8c0', 5), L_('M70 112 L64 150 M90 112 L96 150', OUT, 1, ' opacity=".35"'),
      E(60, 152, 9, 3.5, '#d8cfb8', ' stroke="' + OUT + '" stroke-width="1.6"'), E(100, 152, 9, 3.5, '#d8cfb8', ' stroke="' + OUT + '" stroke-width="1.6"'),
      P('M64 106 Q80 100 96 106 L94 118 H66Z', bone), L_('M80 62 V106', '#d8cfb8', 4.5),
      ...[70, 78, 86, 94].map(y => L_('M64 ' + y + ' Q80 ' + (y + 6) + ' 96 ' + y, '#e2d8c0', 3)),
      P('M60 64 Q80 56 100 64 L98 70 Q80 64 62 70Z', bone),
      // rusty sword arm
      L_('M98 66 L112 84 L120 70', '#e2d8c0', 4.5), G(P('M-3 -46 L3 -46 L3.5 0 L-3.5 0Z', rustS) + P('M-9 0 H9 V4 H-9Z', '#6a4a2a') + P('M-2 4 H2 V14 H-2Z', '#3a2418'), 'translate(122 68) rotate(20)'),
      Pn('M120 40 Q124 46 122 52', '#9a4a2a', ' opacity=".8"'),
      // shield arm
      L_('M62 66 L50 84 L56 98', '#e2d8c0', 4.5),
      G(Eo(0, 0, 20, 22, wood) + L_('M-14 -10 H14 M-16 6 H16', '#2a1a0e', 1.4) + Eo(0, -2, 6, 6, '#9aa6b4') + Pn('M-10 12 Q0 22 10 12', '#000', ' opacity=".25"'), 'translate(44 94)'),
      // skull with helm
      P('M64 40 Q62 18 80 16 Q98 18 96 40 Q96 50 88 52 L88 58 H72 L72 52 Q64 50 64 40Z', bone),
      P('M62 30 Q64 10 80 10 Q96 10 98 30 Q80 22 62 30Z', c.lg(['#b8c2ce', '#6a7686']), ''), L_('M80 10 V26', OUT, 1.2),
      E(73, 36, 5, 6, '#14101c'), E(88, 36, 5, 6, '#14101c'), eye(c, 74, 37, 1.6, '#ff6a3a'), eye(c, 88, 37, 1.6, '#ff6a3a'),
      L_('M74 52 V56 M78 52 V56 M82 52 V56 M86 52 V56', '#14101c', 1.1),
    ].join('');
  });

  ART.eye = F(c => {
    const fl = c.t('#a84a6a'), flesh = c.rg([[lit(fl, 0.2)], [fl], [lit(fl, -0.28)]], 0.4, 0.35, 0.7);
    const tent = (d) => L_(d, c.t('#7a2a4a'), 6) + L_(d, lit(fl, 0.1), 2.4);
    return [
      E(80, 150, 32, 4, '#000', ' opacity=".3"'),
      tent('M64 104 Q56 126 66 140 Q72 148 64 154'), tent('M80 108 Q84 130 76 146'), tent('M96 104 Q108 124 98 138 Q92 146 100 152'), tent('M54 96 Q36 110 34 130'), tent('M106 96 Q124 108 128 128'),
      C(80, 76, 38, flesh, ' stroke="' + OUT + '" stroke-width="2.4"'),
      L_('M50 66 Q58 70 60 78 M110 64 Q100 70 102 80 M70 106 Q74 98 80 100', c.t('#e86a8a'), 1.2, ' opacity=".8"'),
      Eo(84, 74, 24, 22, c.rg([['#ffffff'], ['#f0e6e0'], ['#c8b0b0']], 0.4, 0.4, 0.7)),
      L_('M62 70 Q66 74 64 80 M104 66 Q100 72 104 76 M70 88 Q74 86 76 90', '#d04a5a', 0.9),
      C(88, 74, 12, c.rg([['#ffe14a'], ['#e8a028'], ['#8a4a10']])), E(89, 74, 3.4, 10, '#0a0608'),
      C(84, 68, 3.6, '#ffffff', ' opacity=".9"'),
      Pn('M50 54 Q64 40 84 40 Q62 48 54 64Z', '#ffffff', ' opacity=".3"'),
    ].join('');
  });

  ART.shroom = F(c => {
    const cap = c.mat('#c0402e'), stem = c.lg(['#fff6e0', '#e8d8b0', '#b0a078']);
    return [
      E(80, 152, 46, 5, '#000', ' opacity=".4"'),
      P('M60 150 Q56 132 62 112 H98 Q104 132 100 150 Q80 156 60 150Z', stem),
      P('M62 112 Q80 118 98 112 L98 118 Q80 126 62 118Z', '#d8c8a0'),
      L_('M66 120 Q64 136 66 148 M76 122 V150', '#c8b890', 1),
      P('M58 128 Q44 130 40 142 L48 144 Q52 136 62 134Z', stem), P('M102 128 Q116 130 120 142 L112 144 Q108 136 98 134Z', stem),
      P('M24 100 Q20 58 80 46 Q140 58 136 100 Q120 116 80 116 Q40 116 24 100Z', cap),
      Pn('M30 100 Q40 112 80 112 Q120 112 130 100 Q118 120 80 120 Q42 120 30 100Z', '#3a1010', ' opacity=".35"'),
      ...[[48, 74, 8], [80, 60, 7], [110, 72, 9], [64, 94, 6], [100, 98, 5], [124, 90, 4]].map(([x, y, r]) => Eo(x, y, r, r * 0.8, '#fff4dc')),
      Pn('M40 74 Q54 54 78 50 Q56 62 48 80Z', '#ffffff', ' opacity=".35"'),
      E(72, 132, 3, 4, '#1a120c'), E(90, 132, 3, 4, '#1a120c'), C(73, 131, 1, '#ffffff'), C(91, 131, 1, '#ffffff'),
      L_('M76 140 Q81 144 86 140', '#7a4a3a', 1.6),
      ...[[30, 136], [130, 130], [118, 56]].map(([x, y]) => C(x, y, 2.4, c.rg([['#fff6c0', 0.9], ['#ffd84a', 0]]))),
    ].join('');
  });

  ART.ghost = F(c => {
    const gh = c.t('#a8d8ff'), body = c.lg([[lit(gh, 0.15), 0.95], [gh, 0.75], [lit(gh, -0.2), 0.25]], 0, 0, 0.4, 1);
    return [
      C(80, 80, 66, c.rg([[gh, 0.3], [gh, 0]])),
      P('M40 80 Q40 30 80 28 Q120 30 120 80 L122 124 Q112 116 106 132 Q98 118 90 140 Q82 120 74 138 Q66 118 58 134 Q50 116 38 128Z', body, ' stroke="' + lit(gh, -0.3) + '" stroke-width="2"'),
      Pn('M50 60 Q56 38 78 34 Q60 46 56 70Z', '#ffffff', ' opacity=".55"'),
      E(66, 72, 8, 11, '#10182a'), E(94, 72, 8, 11, '#10182a'), eye(c, 67, 74, 2.6, '#e9fdff'), eye(c, 95, 74, 2.6, '#e9fdff'),
      E(80, 98, 7, 9, '#10182a', ' opacity=".9"'),
      P('M40 88 Q26 94 20 108 Q32 104 40 104Z', body), P('M120 88 Q134 92 140 106 Q128 102 120 104Z', body),
      ...[[30, 44], [132, 60], [26, 130], [134, 136]].map(([x, y]) => C(x, y, 2.2, '#e9fdff', ' opacity=".8"')),
    ].join('');
  });

  // ---------- home-zone creatures (27 Nov 2026): three new bodies and the overlays that make each kind its own ----------
  ART.beetle = F(c => {
    const shell = c.mat('#b0602a'), dark = lit(c.t('#b0602a'), -0.3), leg = '#2a1a12';
    return [
      E(80, 152, 54, 5, '#000', ' opacity=".4"'),
      L_('M52 132 L40 150 M72 136 L66 152 M96 134 L104 152', leg, 4), L_('M58 130 L44 146 M84 136 L82 152 M108 130 L120 148', leg, 4, ' opacity=".7"'),
      P('M30 124 Q28 82 74 76 Q116 76 122 120 Q120 140 76 142 Q34 142 30 124Z', shell),
      L_('M76 78 Q74 110 76 142', dark, 2.4),
      Pn('M40 100 Q50 84 70 82 Q54 92 48 108Z', '#ffffff', ' opacity=".45"'), Pn('M86 84 Q100 86 108 96 Q98 92 90 92Z', '#ffffff', ' opacity=".3"'),
      ...[[52, 104], [62, 122], [96, 104], [100, 124]].map(([x, y]) => E(x, y, 4, 3, dark, ' opacity=".55"')),
      Eo(130, 120, 17, 15, c.t('#5a3020')),
      L_('M138 108 Q150 90 160 88 M132 106 Q138 86 146 80', leg, 2),
      P('M142 126 Q156 124 158 134 Q150 130 142 132Z', '#2a1a12'), P('M140 132 Q152 138 150 146 Q146 138 138 136Z', '#2a1a12'),
      eye(c, 136, 116, 2.6, '#ffd36a'),
    ].join('');
  });
  ART.moth = F(c => {
    const wing = c.t('#c8a070'), w1 = c.lg([lit(wing, 0.18), wing, lit(wing, -0.2)], 0, 0, 1, 1), body = c.mat('#6a4a30'), spot = c.t('#5a3a8a');
    return [
      E(80, 154, 30, 3, '#000', ' opacity=".3"'),
      P('M78 80 Q40 30 14 46 Q6 78 36 96 Q56 102 78 92Z', w1), P('M82 80 Q120 30 146 46 Q154 78 124 96 Q104 102 82 92Z', w1),
      P('M78 96 Q50 104 40 128 Q56 138 76 116Z', w1), P('M82 96 Q110 104 120 128 Q104 138 84 116Z', w1),
      Eo(44, 66, 10, 9, '#f4e6c8', ' stroke-width="1.6"'), E(44, 66, 5, 5, spot), Eo(116, 66, 10, 9, '#f4e6c8', ' stroke-width="1.6"'), E(116, 66, 5, 5, spot),
      L_('M30 60 Q50 72 70 84 M130 60 Q110 72 90 84', lit(wing, -0.25), 1.2, ' opacity=".7"'),
      Eo(80, 98, 11, 30, body),
      ...[86, 98, 110].map(y => L_('M71 ' + y + ' Q80 ' + (y + 4) + ' 89 ' + y, lit(c.t('#6a4a30'), -0.25), 1.4)),
      E(80, 70, 14, 8, '#f0e2c4'),
      L_('M76 64 Q66 44 56 40 M84 64 Q94 44 104 40', '#3a2a1a', 1.8), L_('M60 44 l-3 -4 M64 48 l-4 -3 M100 44 l3 -4 M96 48 l4 -3', '#3a2a1a', 1.2),
      eye(c, 74, 74, 2.2, '#ffe08a'), eye(c, 86, 74, 2.2, '#ffe08a'),
    ].join('');
  });
  ART.crab = F(c => {
    const shell = c.mat('#d0603a'), claw = c.mat('#e0704a'), dk = lit(c.t('#d0603a'), -0.3);
    return [
      E(80, 152, 56, 5, '#000', ' opacity=".4"'),
      L_('M44 128 Q26 136 22 152 M50 134 Q36 144 36 154 M56 138 Q50 146 50 154 M116 128 Q134 136 138 152 M110 134 Q124 144 124 154 M104 138 Q110 146 110 154', dk, 4),
      P('M34 116 Q34 86 80 84 Q126 86 126 116 Q120 140 80 142 Q40 140 34 116Z', shell),
      Pn('M44 100 Q56 88 76 88 Q58 96 52 110Z', '#ffffff', ' opacity=".4"'),
      L_('M50 124 Q80 132 110 124', dk, 1.6, ' opacity=".7"'),
      L_('M40 104 Q26 92 26 74 M120 104 Q134 92 134 74', dk, 5),
      P('M14 74 Q12 52 28 50 Q40 54 36 66 Q30 60 26 64 Q34 70 32 78 Q22 84 14 74Z', claw),
      P('M146 74 Q148 52 132 50 Q120 54 124 66 Q130 60 134 64 Q126 70 128 78 Q138 84 146 74Z', claw),
      L_('M68 86 V70 M92 86 V70', dk, 3), Eo(68, 66, 6, 6, '#f8f2e4', ' stroke-width="1.8"'), Eo(92, 66, 6, 6, '#f8f2e4', ' stroke-width="1.8"'),
      C(69, 66, 3, '#14101c'), C(93, 66, 3, '#14101c'), C(70, 65, 1, '#ffffff'), C(94, 65, 1, '#ffffff'),
      L_('M72 118 Q80 124 88 118', '#3a1a10', 1.8),
    ].join('');
  });
  // ---------------- Acts Two to Four (v146): story families with their own bodies ----------------
  // Wickling: a walking candle with a carved, lit-from-inside face.
  ART.wick = F(c => {
    const wax = c.t('#ecd9b2'), body = c.lg([lit(wax, 0.12), wax, lit(wax, -0.22)], 0, 0, 1, 0), drip = lit(wax, 0.08), flame = c.lg(['#fffbe0', '#ffd04a', '#ff6a1f'], 0, 0, 0, 1);
    return [
      E(80, 152, 40, 6, '#000', ' opacity=".4"'),
      C(80, 36, 48, c.rg([['#ffcf6a', 0.4], ['#ffcf6a', 0]])),
      P('M58 138 Q50 156 64 156 H74 V138Z', lit(wax, -0.18)), P('M88 138 V156 H98 Q112 156 102 138Z', lit(wax, -0.18)),
      P('M52 98 Q38 100 34 116 Q40 122 46 114 Q50 108 54 108Z', body), P('M108 98 Q122 100 126 116 Q120 122 114 114 Q110 108 106 108Z', body),
      P('M54 70 Q54 60 62 58 Q80 54 98 58 Q106 60 106 70 L104 140 Q80 148 56 140Z', body),
      Eo(80, 62, 23, 6, lit(wax, 0.16), ' stroke-width="2"'), E(80, 62, 13, 3, lit(wax, -0.12)),
      P('M58 64 Q55 82 59 92 Q64 96 64 86 L64 64Z', drip, ' stroke-width="1.6"'), P('M95 64 V98 Q99 106 102 98 Q104 80 102 64Z', drip, ' stroke-width="1.6"'), P('M76 66 V78 Q80 84 83 78 L84 66Z', drip, ' stroke-width="1.4"'),
      L_('M80 60 Q79 52 81 46', '#2a1a10', 2.6),
      P('M81 6 Q100 28 96 40 Q92 52 80 52 Q68 52 66 40 Q64 26 81 6Z', flame, ' stroke="#a83a0c" stroke-width="1.6"'),
      Pn('M80 22 Q89 35 86 43 Q80 49 74 43 Q72 35 80 22Z', '#fffbe8', ' opacity=".9"'),
      P('M64 96 L72 88 L78 98Z', '#4a1e08', ' stroke-width="1.4"'), P('M96 96 L88 88 L82 98Z', '#4a1e08', ' stroke-width="1.4"'),
      eye(c, 72, 94, 2.6, '#ffb020'), eye(c, 88, 94, 2.6, '#ffb020'),
      P('M66 112 L72 116 L76 112 L80 117 L84 112 L88 116 L94 112 Q90 124 80 125 Q70 124 66 112Z', '#4a1e08', ' stroke-width="1.4"'),
      Pn('M70 116 Q80 122 90 116 Q86 121 80 121 Q74 121 70 116Z', '#ffb020', ' opacity=".7"'),
      L_('M60 74 V134', '#ffffff', 2, ' opacity=".4"'),
    ].join('');
  });

  // Cantor Bell: a floating bronze bell that sings, its clapper swinging below.
  ART.bell = F(c => {
    const br = c.t('#d6a24a'), metal = c.lg([lit(br, 0.25), br, lit(br, -0.28)], 0, 0, 1, 0.3), dark = lit(br, -0.42), note = c.t('#ffe9a8');
    const nt = (x, y, k) => G(E(0, 0, 4, 3, note, ' transform="rotate(-20)"') + L_('M3.5 -1 V-14 L9 -11', note, 1.8), 'translate(' + x + ' ' + y + ') scale(' + k + ')', ' opacity=".85"');
    return [
      E(80, 152, 36, 5, '#000', ' opacity=".3"'),
      L_('M24 70 Q16 90 24 110 M136 70 Q144 90 136 110', note, 2.4, ' opacity=".6"'), L_('M12 62 Q2 90 12 118 M148 62 Q158 90 148 118', note, 1.8, ' opacity=".35"'),
      nt(26, 46, 1.1), nt(134, 40, 0.9),
      P('M62 20 H98 L94 32 H66Z', c.lg(['#8a5a2a', '#4a2a12']), ' stroke-width="2"'), L_('M72 20 Q80 6 88 20', OUT, 3.4),
      P('M80 30 Q56 30 52 58 L46 108 Q40 118 30 124 H130 Q120 118 114 108 L108 58 Q104 30 80 30Z', metal),
      P('M28 122 Q80 136 132 122 V128 Q80 142 28 128Z', lit(br, -0.08), ' stroke-width="2"'),
      P('M38 129 Q80 141 122 129 Q80 150 38 129Z', '#1a1008', ' stroke-width="1.6"'),
      L_('M80 134 V142', OUT, 3.6), Eo(80, 146, 7, 7, c.lg([lit(br, 0.1), dark]), ' stroke-width="1.8"'),
      L_('M53 60 Q80 54 107 60', dark, 2.4), L_('M48 104 Q80 98 112 104', dark, 2.4), L_('M50 110 Q80 104 110 110', dark, 1.4),
      eye(c, 68, 78, 3.4, '#7fe6ff'), eye(c, 92, 78, 3.4, '#7fe6ff'), L_('M62 70 Q68 66 74 70 M86 70 Q92 66 98 70', dark, 2),
      Eo(80, 92, 5, 6, '#2a1408', ' stroke-width="1.4"'),
      L_('M62 44 Q56 70 54 100', '#ffffff', 2.4, ' opacity=".5"'),
    ].join('');
  });

  // Tomeling: a sealed book that learned to fly, page-teeth and a bookmark tongue.
  ART.tome = F(c => {
    const cov = c.t('#8a3a3a'), coverG = c.lg([lit(cov, 0.15), cov, lit(cov, -0.25)], 0, 0, 1, 1), page = c.lg(['#fffaf0', '#efe2c2', '#c8b48a'], 0, 0, 0, 1), gold = c.lg(['#fff1a8', '#e0b040', '#8a6418']);
    const ink = '#6a5a4a';
    return [
      E(80, 152, 40, 5, '#000', ' opacity=".3"'),
      P('M80 70 Q56 38 16 44 Q12 74 20 106 Q50 98 80 118Z', coverG), P('M80 70 Q104 38 144 44 Q148 74 140 106 Q110 98 80 118Z', coverG),
      P('M16 44 L30 44 L18 56Z', gold, ' stroke-width="1.4"'), P('M144 44 L130 44 L142 56Z', gold, ' stroke-width="1.4"'),
      P('M80 74 Q58 50 26 54 Q22 76 28 98 Q54 94 80 112Z', page, ' stroke-width="1.8"'), P('M80 74 Q102 50 134 54 Q138 76 132 98 Q106 94 80 112Z', page, ' stroke-width="1.8"'),
      L_('M34 62 Q54 60 70 72 M32 72 Q52 70 68 82 M32 82 Q50 80 64 92', ink, 1.3, ' opacity=".5"'), L_('M126 62 Q106 60 90 72 M128 72 Q108 70 92 82 M128 82 Q110 80 96 92', ink, 1.3, ' opacity=".5"'),
      P('M30 98 L36 92 L40 100 L46 94 L50 102 L56 96 L60 104 L66 100 L70 108 L80 112 L90 108 L94 100 L100 104 L104 96 L110 102 L114 94 L120 100 L124 92 L130 98', 'none', ' stroke-width="1.6"'),
      P('M72 72 Q80 66 88 72 V118 Q80 124 72 118Z', c.lg([lit(cov, 0.05), lit(cov, -0.32)])), L_('M72 84 H88 M72 106 H88', gold, 2),
      Eo(60, 80, 7, 6, '#fff6d8', ' stroke-width="1.6"'), Eo(100, 80, 7, 6, '#fff6d8', ' stroke-width="1.6"'),
      eye(c, 61, 80, 2.8, '#ffb020'), eye(c, 99, 80, 2.8, '#ffb020'), L_('M52 70 L66 74 M108 70 L94 74', '#3a2410', 2.2),
      P('M78 118 Q84 134 76 148 L84 148 Q92 132 86 118Z', c.t('#d84a4a'), ' stroke-width="1.6"'),
      ...[[28, 30, -24], [134, 24, 18], [146, 116, 30]].map(([x, y, a]) => P('M-5 -6 H5 V6 H-5Z', '#f4ead2', ' stroke-width="1.2" transform="translate(' + x + ' ' + y + ') rotate(' + a + ')"')),
      L_('M22 50 Q20 74 24 100', '#ffffff', 1.6, ' opacity=".35"'),
    ].join('');
  });

  // Warbanner: a war standard that marches on its own, helm on the pole and iron boots below.
  ART.banner = F(c => {
    const cl = c.t('#b83a3a'), cloth = c.lg([lit(cl, 0.16), cl, lit(cl, -0.24)], 0, 0, 1, 0.4), iron = c.lg(['#d8dde6', '#8a93a3', '#4a5060'], 0, 0, 1, 1), wood = c.lg(['#9a6a3a', '#5a3a1a']);
    const gold = c.lg(['#fff1a8', '#e0b040', '#8a6418']);
    return [
      E(80, 152, 44, 6, '#000', ' opacity=".4"'),
      P('M66 124 L62 146 H74 L76 124Z', iron, ' stroke-width="2"'), P('M86 124 L88 146 H100 L96 124Z', iron, ' stroke-width="2"'),
      P('M56 144 H76 V156 H52Z', iron, ' stroke-width="2"'), P('M86 144 H106 L110 156 H86Z', iron, ' stroke-width="2"'),
      P('M77 30 H83 V132 H77Z', wood, ' stroke-width="2"'),
      P('M40 40 H120 V44 H40Z', wood, ' stroke-width="2"'), C(40, 42, 4, gold, ' stroke="' + OUT + '" stroke-width="1.4"'), C(120, 42, 4, gold, ' stroke="' + OUT + '" stroke-width="1.4"'),
      P('M44 44 H116 Q118 80 114 118 L98 104 L80 124 L62 104 L46 118 Q42 80 44 44Z', cloth),
      Pn('M100 44 H116 Q118 80 114 118 L98 104 Q104 74 100 44Z', '#000', ' opacity=".2"'),
      L_('M52 52 V108 M108 52 V108', gold, 2.2, ' opacity=".9"'),
      C(80, 76, 14, gold, ' stroke="' + OUT + '" stroke-width="2"'),
      P('M80 64 L84 72 L93 72 L86 78 L89 87 L80 82 L71 87 L74 78 L67 72 L76 72Z', lit(cl, -0.1), ' stroke-width="1.2"'),
      P('M64 14 Q80 2 96 14 L94 32 Q80 38 66 32Z', iron), P('M68 20 H92 V26 H68Z', '#14161c'), eye(c, 74, 23, 2.6, '#ff8a3d'), eye(c, 86, 23, 2.6, '#ff8a3d'),
      P('M80 2 Q74 -6 84 -10 Q82 -2 88 0Z', cloth, ' stroke-width="1.6"'),
      P('M44 70 Q30 76 30 92 L38 96 Q40 84 46 80Z', cloth, ' stroke-width="1.6"'), P('M116 70 Q130 76 130 92 L122 96 Q120 84 114 80Z', cloth, ' stroke-width="1.6"'),
      L_('M50 50 Q48 80 50 108', '#ffffff', 1.6, ' opacity=".35"'),
    ].join('');
  });

  // Tidemaw: a deep-water hunter, all mouth, with a lure on a stalk.
  ART.maw = F(c => {
    const sk = c.t('#3a5a7a'), body = c.rg([[lit(sk, 0.2)], [sk], [lit(sk, -0.3)]], 0.4, 0.35, 0.7), fin = lit(sk, -0.08), lure = c.t('#7affe0');
    const up = [0.12, 0.34, 0.56, 0.78].map(k => { const x = 140 - 26 * k, y = 70 + 20 * k; return P('M' + (x - 3.5) + ' ' + (y - 2) + ' L' + (x + 3.5) + ' ' + (y + 1) + ' L' + (x + 2) + ' ' + (y + 10) + 'Z', '#f4f0e0', ' stroke-width="1"'); }).join('');
    const dn = [0.18, 0.42, 0.66, 0.88].map(k => { const x = 114 + 28 * k, y = 90 + 18 * k; return P('M' + (x - 3.5) + ' ' + (y + 1) + ' L' + (x + 3.5) + ' ' + (y - 1) + ' L' + (x + 1) + ' ' + (y - 10) + 'Z', '#f4f0e0', ' stroke-width="1"'); }).join('');
    return [
      E(80, 152, 50, 6, '#000', ' opacity=".35"'),
      P('M38 94 Q16 70 8 76 Q14 94 8 114 Q18 118 38 102Z', fin), L_('M14 84 L32 96 M14 106 L32 100', lit(sk, -0.3), 1.4),
      P('M70 56 Q76 32 98 40 Q92 50 90 58Z', fin), P('M66 124 Q58 142 74 148 Q78 134 84 126Z', fin),
      P('M140 70 Q120 48 84 50 Q38 54 34 96 Q36 136 88 138 Q128 138 142 108 L114 90Z', body),
      P('M140 70 L114 90 L142 108 Q152 88 140 70Z', '#2a0a12', ' stroke-width="2"'), Pn('M126 86 Q136 90 140 100 Q130 98 124 92Z', '#7a2a3a', ' opacity=".8"'),
      up, dn,
      Pn('M60 120 Q80 134 110 126 Q96 136 80 134 Q66 132 60 120Z', c.t('#8aa8b8'), ' opacity=".55"'),
      ...[[56, 80, 4], [70, 70, 3], [62, 98, 3], [86, 112, 2.5], [48, 104, 2.5]].map(([x, y, r]) => C(x, y, r, lure, ' opacity=".55"')),
      L_('M96 52 Q104 16 136 20 Q148 24 148 34', OUT, 5), L_('M96 52 Q104 16 136 20 Q148 24 148 34', lit(sk, -0.15), 2.6),
      C(148, 40, 16, lure, ' opacity=".45" filter="' + c.glowF(5) + '"'), Eo(148, 40, 6, 6, lit(lure, 0.25), ' stroke-width="1.6"'), C(146, 38, 2, '#ffffff'),
      Eo(112, 70, 7, 7, '#f4f0e0', ' stroke-width="1.8"'), eye(c, 113, 70, 3, '#ffd84a'),
      L_('M54 62 Q70 52 92 52', '#ffffff', 1.6, ' opacity=".35"'),
    ].join('');
  });

  // Foundry Golem: brass and Rift-glass, a great ground lens for a heart.
  ART.foundry = F(c => {
    const br = c.lg(['#f0d090', '#c08a3a', '#6a4418'], 0, 0, 1, 1), brD = c.lg(['#a8742a', '#4a2c10']), gl = c.t('#8ad8f0'), glass = c.lg([lit(gl, 0.3), [gl, 0.85], [lit(gl, -0.25), 0.9]], 0, 0, 1, 1);
    const bolt = (x, y) => C(x, y, 1.8, '#ffe6a8', ' stroke="' + OUT + '" stroke-width=".8"');
    return [
      E(80, 152, 52, 6, '#000', ' opacity=".4"'),
      P('M58 118 L54 146 H74 L74 118Z', brD), P('M88 118 V146 H108 L104 118Z', brD), P('M48 144 H76 V156 H46Z', br), P('M86 144 H114 L116 156 H86Z', br),
      P('M40 66 L28 38 L46 50 L52 30 L62 60Z', glass), P('M120 66 L132 38 L114 50 L108 30 L98 60Z', glass),
      P('M44 64 Q80 50 116 64 L112 122 Q80 132 48 122Z', br),
      L_('M48 112 Q80 120 112 112', OUT, 1.4), ...[54, 66, 94, 106].map(x => bolt(x, 116)),
      P('M44 70 Q26 80 24 106 L38 110 Q40 92 50 84Z', br), Eo(30, 116, 11, 9, brD), L_('M24 112 H36 M24 118 H36', '#2a1808', 1.2),
      P('M116 70 Q134 80 136 106 L122 110 Q120 92 110 84Z', br), Eo(130, 116, 11, 9, brD), L_('M124 112 H136 M124 118 H136', '#2a1808', 1.2),
      P('M66 54 Q80 34 94 54Z', br), P('M90 36 H98 V50 H90Z', brD), C(96, 26, 5, '#b8b0a8', ' opacity=".55"'), C(102, 16, 6.5, '#b8b0a8', ' opacity=".4"'),
      L_('M70 46 H90', '#2a1808', 3), eye(c, 80, 46, 2.2, lit(gl, 0.2)),
      C(80, 90, 32, c.rg([[gl, 0.45], [gl, 0]])),
      Eo(80, 90, 22, 22, brD, ' stroke-width="2.4"'), ...Array.from({ length: 8 }, (_, i) => bolt(80 + Math.cos(i * Math.PI / 4) * 19, 90 + Math.sin(i * Math.PI / 4) * 19)),
      Eo(80, 90, 15, 15, glass, ' stroke-width="1.8"'), C(80, 90, 8, c.rg([['#ffffff'], [lit(gl, 0.2)], [gl]])), C(76, 86, 2.6, '#ffffff'),
      L_('M50 70 Q80 58 110 70', '#ffffff', 1.4, ' opacity=".4"'),
    ].join('');
  });

  // Nyxling: a drifting piece of the dark between stars, with the stars still inside.
  ART.nyxling = F(c => {
    const v = c.t('#3a2a6a'), body = c.rg([[lit(v, 0.15)], [v], [lit(v, -0.22)]], 0.4, 0.35, 0.7), rim = c.t('#c8b0ff'), halo = c.t('#8a6aff');
    const stars = [[56, 60, 1.6], [96, 52, 1.2], [110, 92, 1.8], [52, 98, 1.3], [70, 108, 1], [104, 108, 1.2], [88, 60, 0.9], [46, 80, 1], [114, 70, 1]];
    const spark = (x, y, r) => Pn('M' + x + ' ' + (y - r * 3) + ' Q' + x + ' ' + y + ' ' + (x + r * 3) + ' ' + y + ' Q' + x + ' ' + y + ' ' + x + ' ' + (y + r * 3) + ' Q' + x + ' ' + y + ' ' + (x - r * 3) + ' ' + y + ' Q' + x + ' ' + y + ' ' + x + ' ' + (y - r * 3) + 'Z', '#ffffff');
    return [
      E(80, 152, 40, 5, '#000', ' opacity=".3"'),
      C(80, 84, 64, c.rg([[halo, 0.35], [halo, 0]])),
      P('M52 110 Q40 132 50 150 Q56 136 64 118Z', body), P('M74 116 Q70 138 82 154 Q86 138 88 118Z', body), P('M100 110 Q114 130 110 148 Q102 134 94 118Z', body),
      P('M54 46 Q40 26 46 12 Q54 30 66 40Z', body), P('M106 46 Q120 26 114 12 Q106 30 94 40Z', body),
      P('M80 34 Q118 36 124 74 Q128 110 98 120 Q80 126 62 120 Q32 110 36 74 Q42 36 80 34Z', body),
      ...stars.map(([x, y, r]) => C(x, y, r, '#ffffff', ' opacity=".85"')), spark(62, 88, 1.6), spark(100, 64, 1.2),
      L_('M46 62 Q56 42 78 38', rim, 2, ' opacity=".7"'), L_('M118 92 Q112 112 96 118', rim, 1.6, ' opacity=".45"'),
      eye(c, 70, 76, 4, '#f0e0ff'), eye(c, 94, 74, 5, '#f0e0ff'), eye(c, 82, 96, 3, '#ff8ad8'),
      ...[[24, 66, 3], [140, 58, 2.4], [136, 112, 3]].map(([x, y, r]) => C(x, y, r * 2.4, halo, ' opacity=".5" filter="' + c.glowF(2) + '"') + C(x, y, r, '#ffffff')),
    ].join('');
  });

  // Fen Croaker: a fat toad with a nightbloom flower growing from its head.
  ART.toad = F(c => {
    const sk = c.t('#5a9a5a'), body = c.rg([[lit(sk, 0.2)], [sk], [lit(sk, -0.25)]], 0.4, 0.3, 0.75), belly = c.lg(['#f4f0cc', '#c8c890'], 0, 0, 0, 1), petal = c.lg(['#f8d0ff', '#c070e0', '#7a3aa0'], 0, 0, 0, 1);
    const gold = (x, y, r) => Eo(x, y, r, r, '#ffd84a', ' stroke-width="1.6"') + E(x, y, r * 0.28, r * 0.75, '#1a1408') + C(x - r * 0.35, y - r * 0.35, r * 0.22, '#ffffff');
    return [
      E(80, 152, 58, 6, '#000', ' opacity=".4"'),
      P('M36 140 Q20 120 36 104 Q52 100 60 120 Q58 140 42 150 L24 154 Q22 146 36 140Z', body),
      P('M30 128 Q26 88 60 76 Q90 68 116 80 Q140 92 138 122 Q136 146 100 150 Q60 152 30 128Z', body),
      P('M80 146 Q72 120 94 106 Q122 100 132 120 Q130 142 100 148Z', belly, ' stroke-width="1.6"'),
      ...[[48, 104, 6], [62, 92, 4], [44, 124, 4], [72, 112, 3.4]].map(([x, y, r]) => E(x, y, r, r * 0.8, lit(sk, -0.22))),
      P('M104 128 Q100 146 106 154 H124 Q126 148 116 146 Q114 134 112 128Z', body), L_('M112 150 V154 M118 150 V154', OUT, 1.2),
      Eo(94, 78, 13, 12, body), Eo(121, 84, 11, 10, body), gold(94, 76, 7.5), gold(121, 82, 6.5),
      L_('M98 100 Q120 108 138 98', OUT, 2.4), C(134, 94, 1.4, OUT),
      L_('M66 80 Q64 70 66 62', '#3a6a22', 2.6),
      ...[0, 72, 144, 216, 288].map(a => E(0, -11, 6, 11, petal, ' stroke="' + OUT + '" stroke-width="1.4" transform="translate(66 56) rotate(' + a + ')"')),
      C(66, 56, 9, '#fff0a0', ' opacity=".5" filter="' + c.glowF(3) + '"'), C(66, 56, 4.5, '#ffe060', ' stroke="' + OUT + '" stroke-width="1.2"'),
      L_('M40 100 Q50 84 70 78', '#ffffff', 1.6, ' opacity=".35"'),
    ].join('');
  });

  // Coffer: an iron strongbox that grew teeth guarding its gold.
  ART.coffer = F(c => {
    const w = c.t('#5a6a8a'), box = c.lg([lit(w, 0.14), w, lit(w, -0.25)], 0, 0, 1, 1), band = c.lg(['#fff1a8', '#e0b040', '#8a6418']), feet = lit(w, -0.22);
    const coin = (x, y) => Eo(x, y, 5, 3.4, band, ' stroke-width="1.2"');
    return [
      E(80, 152, 54, 6, '#000', ' opacity=".45"'),
      ...[44, 64, 92, 112].map(x => P('M' + x + ' 136 L' + (x - 4) + ' 150 L' + (x - 8) + ' 156 H' + (x + 8) + ' L' + (x + 8) + ' 136Z', feet)),
      P('M34 70 Q80 56 126 70 L124 94 H36Z', '#14101a'),
      coin(56, 88), coin(68, 84), coin(96, 86), coin(108, 89), coin(82, 82), C(78, 76, 3, c.lg(['#c8f0ff', '#3aa0e8']), ' stroke="' + OUT + '" stroke-width="1"'),
      P('M34 92 H126 L122 140 H38Z', box),
      ...[44, 58, 72, 88, 102, 116].map(x => P('M' + (x - 4) + ' 93 L' + x + ' 82 L' + (x + 4) + ' 93Z', '#f4f0e0', ' stroke-width="1"')),
      P('M54 93 H62 L61 140 H53Z', band, ' stroke-width="1.6"'), P('M98 93 H106 L107 140 H99Z', band, ' stroke-width="1.6"'),
      P('M73 104 H87 V122 H73Z', band, ' stroke-width="1.6"'), P('M80 108 Q83 108 83 111 Q83 113 81 114 L82 119 H78 L79 114 Q77 113 77 111 Q77 108 80 108Z', '#14101a'),
      P('M66 94 Q80 88 94 94 Q100 108 88 116 Q80 120 74 114Z', c.t('#d84a6a'), ' stroke-width="1.6" transform="rotate(8 80 100)"'),
      P('M26 72 Q28 36 80 28 Q132 36 134 72 Q80 60 26 72Z', box),
      ...[40, 54, 68, 92, 106, 120].map(x => P('M' + (x - 4) + ' ' + (68 - Math.abs(x - 80) * 0.02) + ' L' + x + ' 79 L' + (x + 4) + ' ' + (68 - Math.abs(x - 80) * 0.02) + 'Z', '#f4f0e0', ' stroke-width="1"')),
      P('M50 36 Q54 52 54 68 L62 66 Q62 48 58 33Z', band, ' stroke-width="1.6"'), P('M110 36 Q106 52 106 68 L98 66 Q98 48 102 33Z', band, ' stroke-width="1.6"'),
      eye(c, 70, 50, 3.6, '#ff5a3a'), eye(c, 90, 50, 3.6, '#ff5a3a'), L_('M62 42 L74 46 M98 42 L86 46', '#14101a', 2.4),
      L_('M40 100 V134', '#ffffff', 1.6, ' opacity=".3"'), L_('M34 64 Q50 44 76 38', '#ffffff', 1.6, ' opacity=".35"'),
    ].join('');
  });

  // Hollow Cloak: an empty hooded cloak still carrying its lantern.
  ART.cloak = F(c => {
    const cl = c.t('#4a5a8a'), cloth = c.lg([lit(cl, 0.15), cl, lit(cl, -0.25)], 0, 0, 1, 1), gold = c.lg(['#fff1a8', '#e0b040', '#8a6418']);
    return [
      E(80, 152, 36, 5, '#000', ' opacity=".3"'),
      C(80, 136, 30, c.rg([['#ffe08a', 0.25], ['#ffe08a', 0]])),
      L_('M126 46 L116 150', OUT, 6), L_('M126 46 L116 150', '#6a4422', 3.4),
      P('M80 26 Q104 28 108 58 Q116 100 122 132 L112 126 L104 140 L94 128 L84 144 L74 128 L64 142 L56 126 L46 136 L38 124 Q48 96 52 58 Q56 28 80 26Z', cloth),
      Pn('M96 40 Q106 52 108 70 Q114 100 120 130 L112 126 L104 140 Q104 100 96 40Z', '#000', ' opacity=".2"'),
      P('M80 38 Q98 40 98 60 Q96 76 80 78 Q64 76 62 60 Q62 40 80 38Z', '#0c0a14'),
      eye(c, 72, 60, 3, '#ffe08a'), eye(c, 88, 60, 3, '#ffe08a'),
      L_('M66 86 Q62 108 60 124 M80 86 V136 M94 86 Q100 108 100 124', lit(cl, -0.3), 2),
      P('M98 82 Q114 82 122 94 L116 102 Q106 94 96 96Z', cloth), C(120, 98, 7, '#ffe08a', ' opacity=".4" filter="' + c.glowF(2) + '"'),
      C(80, 82, 4.5, gold, ' stroke="' + OUT + '" stroke-width="1.4"'),
      L_('M128 40 V48', OUT, 1.6), P('M122 48 H134 L132 52 H124Z', gold, ' stroke-width="1.4"'),
      C(128, 60, 14, c.rg([['#ffe08a', 0.6], ['#ffe08a', 0]])),
      P('M123 52 H133 L134 68 H122Z', c.lg([['#fff6d0', 0.9], ['#ffb347', 0.7]], 0, 0, 0, 1), ' stroke-width="1.6"'), Pn('M128 56 Q131 61 129 64 Q127 66 126 63 Q125 60 128 56Z', '#ffffff'),
      P('M121 68 H135 L133 72 H123Z', gold, ' stroke-width="1.4"'),
      L_('M58 60 Q54 90 50 118', '#ffffff', 1.6, ' opacity=".3"'),
    ].join('');
  });

  // Rootstag: a stag of living root with branch antlers and a heart that glows like sap.
  ART.stag = F(c => {
    const bk = c.t('#7a5a34'), bark = c.lg([lit(bk, 0.15), bk, lit(bk, -0.25)], 0, 0, 1, 1), barkF = lit(bk, -0.18), barkD = lit(bk, -0.32), glow = c.t('#c8ff6a'), leaf = c.lg(['#a8e070', '#4a8a2a']);
    const ant = 'M122 38 Q116 20 104 10 M117 24 Q122 14 118 4 M110 16 Q100 16 96 8 M130 36 Q140 18 152 12 M138 24 Q146 24 150 16 M144 16 Q148 8 146 2';
    return [
      E(80, 152, 58, 6, '#000', ' opacity=".4"'),
      P('M44 110 L40 150 H50 L54 116Z', barkF), P('M106 110 L112 150 H122 L114 108Z', barkF),
      P('M56 114 L54 150 H64 L68 116Z', bark), P('M96 114 L98 150 H108 L106 112Z', bark),
      L_('M40 150 Q34 154 30 152 M108 150 Q102 155 98 154 M64 150 Q70 155 74 153', barkD, 2),
      P('M34 88 Q22 80 22 92 Q26 98 34 96Z', bark),
      P('M32 96 Q34 76 60 76 L104 74 Q124 74 126 94 Q124 116 104 118 L56 120 Q32 118 32 96Z', bark),
      L_('M40 90 Q70 84 100 88 M42 104 Q70 98 108 102 M56 80 Q62 92 58 112', barkD, 1.6),
      P('M104 82 Q110 58 120 44 L134 50 Q126 70 124 94Z', bark),
      P('M120 40 Q110 30 112 22 Q122 28 128 36Z', bark),
      L_(ant, OUT, 5.4), L_(ant, barkD, 3),
      ...[[104, 10, -30], [118, 4, 10], [96, 8, -60], [152, 12, 40], [146, 2, 0]].map(([x, y, a]) => E(0, 0, 5, 3, leaf, ' stroke="' + OUT + '" stroke-width="1" transform="translate(' + x + ' ' + y + ') rotate(' + a + ')"')),
      P('M116 40 Q130 30 142 38 L154 54 Q155 62 146 62 L132 58 Q118 56 116 40Z', bark),
      C(152, 57, 2.4, '#2a1a10'), eye(c, 136, 45, 3, glow),
      C(84, 96, 18, c.rg([[glow, 0.7], [glow, 0]])), L_('M80 86 L86 93 L81 99 L88 106', lit(glow, 0.2), 2.4), C(84, 96, 4, lit(glow, 0.3)),
      ...[[60, 76], [96, 74], [118, 52]].map(([x, y]) => E(x, y, 6, 3, '#5f9a3a', ' stroke="' + OUT + '" stroke-width="1.2"')),
      L_('M40 84 Q56 76 80 76', '#ffffff', 1.4, ' opacity=".35"'),
    ].join('');
  });
  // Fit the tall ones inside the frame: scale about the feet (80, 156), or shift sideways.
  const fitArt = (fam, k, dx) => { const d = ART[fam].draw; ART[fam].draw = c => G(d(c), 'translate(' + (80 * (1 - k) + (dx || 0)) + ' ' + 156 * (1 - k) + ') scale(' + k + ')'); };
  fitArt('banner', 0.92); fitArt('stag', 0.9); fitArt('maw', 1, -6);
  // Where overlays sit on each body: [top x, top y, middle x, middle y, middle radius].
  const ANCH = { slime: [80, 70, 80, 114, 40], rat: [116, 70, 84, 112, 30], bat: [80, 64, 80, 92, 18], skeleton: [81, 12, 80, 86, 16],
    eye: [80, 40, 80, 72, 30], shroom: [80, 48, 80, 82, 40], ghost: [80, 30, 80, 82, 30], shard: [80, 48, 80, 104, 28], sentinel: [80, 22, 80, 96, 30],
    eel: [124, 44, 104, 96, 16], thorn: [80, 44, 80, 96, 36], prism: [80, 22, 80, 86, 26], hound: [124, 44, 76, 110, 26], riftling: [80, 58, 80, 86, 28],
    beetle: [76, 78, 76, 110, 34], moth: [80, 64, 80, 98, 14], crab: [80, 86, 80, 112, 34],
    wick: [80, 58, 80, 120, 22], bell: [80, 22, 80, 96, 26], tome: [80, 68, 80, 96, 26], banner: [80, 22, 80, 101, 22], maw: [66, 52, 70, 100, 30], foundry: [80, 38, 80, 110, 26],
    nyxling: [80, 34, 80, 84, 30], toad: [104, 66, 70, 116, 28], coffer: [80, 32, 80, 120, 30], cloak: [80, 28, 80, 104, 24], stag: [136, 46, 76, 104, 25] };
  const OVL = {
    crown(c, [tx, ty]) { const g = c.lg(['#fff3b0', '#f5c242', '#a87418']), y = ty + 4;
      return G(P('M-15 0 L-17 -18 L-8 -9 L0 -22 L8 -9 L17 -18 L15 0Z', g, ' stroke-width="1.8"') + C(0, -22, 2.6, '#ff5a6a') + C(-17, -18, 2, '#7fd6ff') + C(17, -18, 2, '#7fd6ff') + Pn('M-14 -3 H14', 'none', ' stroke="#fff6d0" stroke-width="1.4" opacity=".7"'), 'translate(' + tx + ' ' + y + ') scale(1.3)'); },
    moss(c, [tx, ty, mx, my, mr]) { const g = '#5f9a3a', gl = '#8fcf6a';
      return [[-14, 2, 9], [-4, -2, 11], [9, 1, 9], [18, 5, 6]].map(([dx, dy, r]) => E(tx + dx, ty + dy + 4, r, r * 0.6, g, ' stroke="' + OUT + '" stroke-width="1.4"') + E(tx + dx - 2, ty + dy + 2, r * 0.5, r * 0.25, gl, ' opacity=".8"')).join('') +
        Pn('M' + (mx - mr * 0.6) + ' ' + (my - 4) + ' q3 10 0 16 q-3 -6 0 -16Z', g, ' opacity=".85"') + Pn('M' + (mx + mr * 0.5) + ' ' + (my - 8) + ' q3 8 0 13 q-3 -5 0 -13Z', g, ' opacity=".85"'); },
    crystal(c, [tx, ty]) { const g = c.lg(['#e6fbff', '#7fd6e8', '#3a8aa8']);
      return [[-12, 2, 14, -12], [0, 0, 22, 0], [12, 2, 15, 12]].map(([dx, dy, h, tilt]) => G(P('M-5 0 L0 ' + -h + ' L5 0Z', g, ' stroke-width="1.6"') + Pn('M-2 -2 L0 ' + (-h + 4) + ' L1 -2Z', '#ffffff', ' opacity=".7"'), 'translate(' + (tx + dx) + ' ' + (ty + dy + 6) + ') rotate(' + tilt + ')')).join(''); },
    plate(c, [tx, ty, mx, my, mr]) { const g = c.lg(['#d8dde6', '#8a93a3', '#4a5060'], 0, 0, 0, 1), w = mr * 1.5;
      return P('M' + (mx - w / 2) + ' ' + (my - 7) + ' H' + (mx + w / 2) + ' V' + (my + 7) + ' H' + (mx - w / 2) + 'Z', g, ' stroke-width="1.8"') +
        [-0.38, -0.13, 0.13, 0.38].map(k => C(mx + w * k, my, 1.8, '#3a3f4a') + C(mx + w * k - 0.6, my - 0.6, 0.7, '#ffffff')).join(''); },
    spots(c, [tx, ty, mx, my, mr]) { const col = c.t('#9af0ff');
      return [[-0.5, -0.3], [0.4, -0.5], [0.1, 0.2], [-0.3, 0.55], [0.55, 0.35]].map(([kx, ky], i) => { const x = mx + kx * mr, y = my + ky * mr, r = i % 2 ? 2.2 : 3;
        return C(x, y, r * 2.4, col, ' opacity=".35" filter="' + c.glowF(2) + '"') + C(x, y, r, lit(col, 0.2)) + C(x - 0.6, y - 0.6, r * 0.35, '#ffffff'); }).join(''); },
    chain(c, [tx, ty, mx, my, mr]) { let d = ''; for (let i = 0; i < 6; i++) { const k = i / 5, x = mx - mr + k * mr * 2, y = my - mr * 0.5 + Math.sin(k * Math.PI) * mr * 0.6 + k * mr * 0.4;
        d += E(x, y, 8, 5, 'none', ' stroke="' + OUT + '" stroke-width="5" transform="rotate(' + (i % 2 ? 70 : -15) + ' ' + x + ' ' + y + ')"') + E(x, y, 8, 5, 'none', ' stroke="#c8cfd8" stroke-width="2.6" transform="rotate(' + (i % 2 ? 70 : -15) + ' ' + x + ' ' + y + ')"'); } return d; },
    barnacle(c, [tx, ty, mx, my, mr]) { const g = c.lg(['#f4efe4', '#c8bfa8', '#8a8070']);
      return [[-0.7, 0.3, 9], [-0.4, 0.62, 7], [0.6, 0.45, 8.5], [0.2, -0.55, 6.5]].map(([kx, ky, r]) => { const x = mx + kx * mr, y = my + ky * mr;
        return P('M' + (x - r) + ' ' + (y + r * 0.6) + ' L' + (x - r * 0.4) + ' ' + (y - r * 0.6) + ' H' + (x + r * 0.4) + ' L' + (x + r) + ' ' + (y + r * 0.6) + 'Z', g, ' stroke-width="1.4"') + E(x, y - r * 0.55, r * 0.35, r * 0.18, '#3a3428'); }).join(''); },
    ember(c, [tx, ty, mx, my, mr]) { const hot = c.lg(['#fff3c0', '#ffb347', '#ff5a1f'], 0, 0, 0, 1);
      return L_('M' + (mx - mr * 0.6) + ' ' + (my - mr * 0.2) + ' l' + mr * 0.3 + ' ' + mr * 0.2 + ' l' + mr * 0.2 + ' -' + mr * 0.25 + ' l' + mr * 0.3 + ' ' + mr * 0.3 + ' M' + (mx - mr * 0.2) + ' ' + (my + mr * 0.4) + ' l' + mr * 0.25 + ' -' + mr * 0.15 + ' l' + mr * 0.3 + ' ' + mr * 0.15, '#ff8a2a', 2.4, ' opacity=".9"') +
        [[-10, 0, 10], [2, -4, 14], [12, 0, 9]].map(([dx, dy, h]) => { const x = tx + dx, y = ty + dy + 6; return Pn('M' + (x - 4) + ' ' + y + ' Q' + (x - 5) + ' ' + (y - h * 0.6) + ' ' + x + ' ' + (y - h) + ' Q' + (x + 5) + ' ' + (y - h * 0.6) + ' ' + (x + 4) + ' ' + y + 'Z', hot, ' opacity=".9"'); }).join(''); },
    leaf(c, [tx, ty]) { const g = c.lg(['#a8e070', '#5f9a3a', '#3a6a22']);
      return G(L_('M0 4 Q0 -4 2 -10', '#4a3a1a', 2.4) + P('M2 -10 Q-16 -22 -20 -8 Q-8 -4 2 -10Z', g, ' stroke-width="1.6"') + P('M2 -10 Q16 -26 22 -12 Q12 -6 2 -10Z', g, ' stroke-width="1.6"') + L_('M2 -10 Q-8 -12 -16 -9 M2 -10 Q10 -16 18 -13', '#3a6a22', 1), 'translate(' + tx + ' ' + (ty + 4) + ')'); },
  };
  ART.chest = F(c => {
    const wood = c.lg(['#a8703a', '#7a4a22', '#4a2c12'], 0, 0, 0, 1), gold = c.lg(['#fff0b8', '#f5c242', '#a87418']), dark = '#2a1608';
    return [
      E(80, 152, 60, 6, '#000', ' opacity=".45"'),
      C(80, 96, 70, c.rg([['#f5c242', 0.28], ['#f5c242', 0]])),
      P('M30 96 H130 V146 Q80 152 30 146Z', wood),
      L_('M30 112 H130 M30 128 H130', dark, 1.4, ' opacity=".7"'), L_('M34 100 Q50 98 60 100', '#d89a5a', 1.2, ' opacity=".6"'),
      P('M24 96 Q24 56 80 52 Q136 56 136 96Z', wood), L_('M28 84 Q80 72 132 84 M30 70 Q80 58 130 70', dark, 1.4, ' opacity=".7"'),
      Pn('M32 88 Q36 62 72 56 Q48 66 42 86Z', '#ffd090', ' opacity=".35"'),
      P('M22 92 H138 V102 H22Z', gold),
      P('M38 54 Q40 52 46 54 V148 H38Z', gold), P('M114 54 Q120 52 122 54 V148 H114Z', gold),
      ...[[42, 62], [42, 120], [42, 140], [118, 62], [118, 120], [118, 140]].map(([x, y]) => C(x, y, 1.8, '#fff6d0', ' stroke="' + OUT + '" stroke-width=".8"')),
      P('M70 92 H90 V116 Q80 122 70 116Z', gold), C(80, 102, 4, dark), P('M78 104 H82 L83 112 H77Z', dark),
      L_('M28 94 H132', '#ffffff', 1, ' opacity=".55"'),
      ...[[64, 50, 3], [100, 46, 2.2], [84, 40, 2.6]].map(([x, y, r]) => P('M' + x + ' ' + (y - r * 2) + ' L' + (x + r * 0.6) + ' ' + (y - r * 0.6) + ' L' + (x + r * 2) + ' ' + y + ' L' + (x + r * 0.6) + ' ' + (y + r * 0.6) + ' L' + x + ' ' + (y + r * 2) + ' L' + (x - r * 0.6) + ' ' + (y + r * 0.6) + ' L' + (x - r * 2) + ' ' + y + ' L' + (x - r * 0.6) + ' ' + (y - r * 0.6) + 'Z', '#fff6d0', ' stroke-width=".6"')),
    ].join('');
  });

  // ---------------- guardians: 200 x 200 ----------------
  ART.goblin = F(c => {
    const skin = c.lg(['#8fd16a', '#5aa042', '#2f6a2a'], 0.1, 0, 0.9, 1), sack = c.lg(['#c9a36a', '#8c6a3a', '#5a4022'], 0.1, 0, 0.9, 1),
      vest = c.lg(['#7a4a3a', '#53302a', '#321a16'], 0, 0, 1, 1), gold = c.lg(['#fff1a8', '#f2c14e', '#a8761e']), steel = c.lg(['#ffffff', '#b8c4d4', '#5a6578']);
    return [
      E(80, 152, 56, 6, '#000', ' opacity=".45"'),
      // loot sack slung over the back, coins spilling out
      P('M22 100 Q10 70 34 52 Q54 40 70 56 Q82 72 74 98 Q66 120 44 120 Q28 118 22 100Z', sack),
      L_('M30 62 Q40 70 36 86 M50 54 Q58 66 56 82', '#4a3218', 1.4, ' opacity=".6"'),
      P('M58 52 Q66 44 74 46 L70 56Z', sack), L_('M60 54 Q66 52 72 52', '#3a2410', 2.2),
      Eo(66, 44, 5, 3.4, gold, ' stroke-width="1.4"'), Eo(74, 40, 4.4, 3, gold, ' stroke-width="1.4"'), Eo(60, 40, 4, 2.8, gold, ' stroke-width="1.4"'),
      C(68, 34, 3, c.lg(['#c8f0ff', '#3aa0e8']), ' stroke="' + OUT + '" stroke-width="1.2"'),
      Pn('M28 70 Q32 58 44 54', 'none', ' stroke="#ffffff" stroke-width="1.6" opacity=".35"'),
      // legs and big feet
      P('M70 124 L64 146 L52 150 L54 156 L76 156 L80 128Z', skin), P('M98 124 L104 146 L116 150 L116 156 L94 156 L90 128Z', skin),
      // body and vest
      P('M62 128 Q56 98 72 84 Q88 74 104 84 Q118 98 110 128 Q86 138 62 128Z', skin),
      P('M64 124 Q60 100 74 88 Q86 82 98 86 L94 126 Q80 132 64 124Z', vest),
      P('M62 122 Q86 134 110 122 L110 130 Q86 140 62 130Z', '#3a2410', ' stroke-width="1.6"'), Eo(86, 129, 4, 3.4, gold, ' stroke-width="1.2"'),
      // strap of the sack across the chest
      L_('M66 88 L104 122', '#3a2410', 4.5), L_('M66 88 L104 122', '#8c6a3a', 2.4),
      // arm holding the sack strap
      P('M70 92 Q58 96 54 84 Q52 74 60 70 L66 78 Q64 86 72 86Z', skin),
      // arm with dagger, reaching forward
      P('M104 94 Q118 98 126 108 L120 114 Q112 106 102 104Z', skin),
      G(P('M0 -2 L26 -4 L30 0 L26 4 L0 2Z', steel, ' stroke-width="1.6"') + P('M-3 -6 H2 V6 H-3Z', '#3a2410', ' stroke-width="1.4"') + P('M-12 -2.5 H-3 V2.5 H-12Z', '#6a4a2a', ' stroke-width="1.4"'), 'translate(126 112) rotate(-28)'),
      Eo(124, 111, 6, 6, skin, ' stroke-width="2"'),
      // head
      P('M78 52 L50 34 L58 52 L66 58Z', skin), P('M60 42 L70 52', '#2f6a2a', ' stroke-width="1"'),
      P('M118 50 L148 30 L140 52 L128 58Z', skin), P('M140 38 L130 50', '#2f6a2a', ' stroke-width="1"'),
      P('M70 60 Q68 34 96 32 Q124 34 124 60 Q124 80 98 84 Q72 82 70 60Z', skin),
      P('M72 52 Q74 30 98 28 Q122 30 124 50 Q112 40 98 40 Q82 40 72 52Z', vest),
      Eo(88, 58, 7, 6, '#fff6c0', ' stroke-width="1.6"'), Eo(110, 58, 7, 6, '#fff6c0', ' stroke-width="1.6"'),
      eye(c, 90, 58, 2.6, '#ffb020'), eye(c, 112, 58, 2.6, '#ffb020'),
      L_('M80 49 L94 53 M118 49 L104 53', '#1d3a1a', 2.6),
      P('M110 64 Q116 66 114 72 Q108 70 106 66Z', '#4a8a34', ' stroke-width="1.4"'),
      P('M82 72 Q98 82 116 72 Q112 80 98 82 Q86 80 82 72Z', '#2a0e12', ' stroke-width="1.6"'),
      P('M86 73 L89 78 L92 74.5 L95 79 L98 75 L101 79 L104 74.5 L107 78 L110 73.5Z', '#fff6d8', ' stroke-width="0.9"'),
      Pn('M78 56 Q80 42 94 38', 'none', ' stroke="#ffffff" stroke-width="1.5" opacity=".4"'),
    ].join('');
  });
  // The Golden Loot Goblin (v125): the Loot Goblin in gold, with a royal purple vest.
  ART.goldgoblin = F(c => {
    const lg = c.lg.bind(c), map = { '#8fd16a': '#fff3b0', '#5aa042': '#f2c14e', '#2f6a2a': '#a8761e', '#7a4a3a': '#6b2fa0', '#53302a': '#47206e', '#321a16': '#2a1046', '#c9a36a': '#fff1a8', '#8c6a3a': '#e0a93a', '#5a4022': '#8a5a14' };
    c.lg = (st, ...a) => lg(st.map(x => typeof x === 'string' ? map[x] || x : [map[x[0]] || x[0], x[1]]), ...a);
    try { return ART.goblin.draw(c); } finally { c.lg = lg; }
  }, ART.goblin.w, ART.goblin.h);
  // World boss: the Rift Colossus, a giant of void crystal with the Nyx Rift burning through its chest.
  ART.colossus = F(c => {
    const body = c.lg(['#4a3a6e', '#2a1f45', '#150f26'], 0.1, 0, 0.9, 1), plate = c.lg(['#6a58a0', '#3c2f66', '#1f1838'], 0.15, 0, 0.85, 1),
      xtal = c.lg(['#ffd6ff', '#d76bff', '#7a2ab8'], 0.2, 0, 0.8, 1), rift = '#ff5ad0', glow = c.glowF(3);
    const shard = (x, y, h, r) => G(P('M0 0 L' + (h * 0.22) + ' ' + (-h * 0.75) + ' L0 ' + (-h) + ' L' + (-h * 0.22) + ' ' + (-h * 0.75) + 'Z', xtal, ' stroke-width="1.8"') + Pn('M0 -2 L0 ' + (-h * 0.9), 'none', ' stroke="#ffffff" stroke-width="1.2" opacity=".6"'), 'translate(' + x + ' ' + y + ') rotate(' + r + ')');
    return [
      E(120, 234, 92, 7, '#000', ' opacity=".5"'),
      E(120, 120, 100, 96, '#b44aff', ' opacity=".12" filter="' + c.glowF(14) + '"'),
      // floating shards
      shard(26, 70, 18, -20), shard(210, 52, 16, 18), shard(40, 150, 12, -40), shard(222, 140, 14, 30),
      // legs
      P('M78 168 L68 222 L52 232 L98 234 L102 172Z', body), P('M138 172 L142 232 L188 234 L172 222 L162 168Z', body),
      P('M62 216 L100 216 L100 234 L52 234Z', plate), P('M140 216 L178 216 L188 234 L140 234Z', plate),
      // torso
      P('M60 92 Q56 60 92 50 L148 50 Q184 60 180 92 L172 168 Q120 186 68 168Z', body),
      P('M74 70 Q120 58 166 70 L160 100 Q120 92 80 100Z', plate),
      // the rift in the chest
      Pn('M120 96 L112 116 L124 124 L108 150 L132 128 L120 120 L130 102Z', rift, ' filter="' + glow + '"'),
      P('M120 96 L112 116 L124 124 L108 150 L132 128 L120 120 L130 102Z', '#ffe0f6', ' stroke="' + rift + '" stroke-width="1.6"'),
      L_('M86 120 L100 128 L94 144 M154 118 L142 128 L150 146', rift, 1.6, ' opacity=".8"'),
      // shoulders with crystal growths
      P('M40 74 Q44 50 72 50 L84 60 L76 96 Q52 100 40 88Z', plate), P('M200 74 Q196 50 168 50 L156 60 L164 96 Q188 100 200 88Z', plate),
      shard(52, 56, 30, -18), shard(66, 52, 22, 6), shard(188, 56, 30, 18), shard(174, 52, 22, -6),
      // arms and fists
      P('M44 90 L30 150 L40 156 L62 100Z', body), P('M196 90 L210 150 L200 156 L178 100Z', body),
      P('M20 148 Q18 132 34 130 L50 134 Q58 150 48 166 L28 168 Q18 162 20 148Z', plate),
      P('M220 148 Q222 132 206 130 L190 134 Q182 150 192 166 L212 168 Q222 162 220 148Z', plate),
      shard(30, 132, 12, -30), shard(212, 132, 12, 30),
      // hooded head and the single eye
      P('M92 52 Q90 20 120 14 Q150 20 148 52 Q136 60 120 60 Q104 60 92 52Z', body),
      P('M98 46 Q120 30 142 46 Q132 54 120 54 Q108 54 98 46Z', '#0a0614', ' stroke-width="1.6"'),
      E(120, 45, 9, 6, rift, ' opacity=".7" filter="' + c.glowF(4) + '"'), E(120, 45, 5, 3.6, '#ffe8fb'), E(121, 45, 2, 2.6, '#3a0a30'),
      shard(108, 20, 16, -14), shard(120, 16, 20, 0), shard(132, 20, 16, 14),
      Pn('M70 66 Q90 56 110 56', 'none', ' stroke="#ffffff" stroke-width="1.5" opacity=".25"'),
    ].join('');
  }, 240, 240);
  ART.golem = F(c => {
    const st = c.t('#7b8698'), stone = c.lg([lit(st, 0.2), st, lit(st, -0.25)], 0.1, 0, 0.9, 1), stoneD = c.lg([lit(st, 0.02), lit(st, -0.3)]);
    const moss = c.t('#4a7a3a'), rune = '#7fd6e8';
    const crack = d => L_(d, '#20262f', 2.4) + L_(d, rune, 1, ' opacity=".8"');
    return [
      E(100, 194, 80, 7, '#000', ' opacity=".5"'),
      P('M62 160 L58 194 H90 L88 158Z', stoneD), P('M112 158 L110 194 H142 L138 160Z', stoneD),
      L_('M62 178 H88 M112 178 H140', '#20262f', 1.6),
      P('M42 92 Q36 44 100 32 Q164 44 158 92 L150 150 Q100 172 50 150Z', stone),
      Pn('M110 34 Q160 48 158 92 L150 150 Q130 160 112 164 Q130 100 110 34Z', '#000', ' opacity=".2"'),
      crack('M70 60 L84 84 L76 104 L90 124 M128 56 L118 80 L132 100 L122 126'), crack('M84 84 L100 92 L118 80'),
      C(100, 92, 10, c.rg([['#ffffff'], [rune], [rune, 0]])), C(100, 92, 24, c.rg([[rune, 0.4], [rune, 0]])),
      Pn('M48 74 Q60 64 76 70 Q64 78 52 86Z', moss, ' opacity=".85"'), Pn('M130 140 Q144 136 150 128 Q148 146 132 150Z', moss, ' opacity=".8"'),
      L_('M48 68 Q100 40 152 68', '#ffffff', 1.4, ' opacity=".35"'),
      // arms
      P('M42 60 Q14 70 12 112 Q12 140 22 152 L46 148 Q40 122 46 98 Q54 76 60 66Z', stoneD), Eo(32, 156, 24, 18, stone), L_('M18 152 Q32 146 46 152', '#20262f', 1.4),
      P('M158 60 Q186 70 188 112 Q188 140 178 152 L154 148 Q160 122 154 98 Q146 76 140 66Z', stoneD), Eo(168, 156, 24, 18, stone), L_('M154 152 Q168 146 182 152', '#20262f', 1.4),
      Eo(40, 58, 30, 22, stone), Eo(160, 58, 30, 22, stone), Pn('M22 54 Q34 40 54 44 Q38 48 30 60Z', '#ffffff', ' opacity=".3"'),
      // head
      P('M74 34 Q70 4 100 0 Q130 4 126 34 Q100 46 74 34Z', stone), P('M80 16 H96 L94 24 H82Z M104 16 H120 L118 24 H106Z', '#0d1420'),
      eye(c, 89, 20, 3.4, '#bff6ff'), eye(c, 111, 20, 3.4, '#bff6ff'), L_('M84 32 Q100 38 116 32', '#20262f', 2),
      ...[[60, 110], [140, 80], [96, 140]].map(([x, y]) => P('M' + x + ' ' + y + ' l5 -9 l4 11Z', '#b56bff', ' stroke-width="1"')),
    ].join('');
  }, 200, 200);

  ART.wyrm = F(c => {
    const sc = c.t('#8a5a3a'), plate = c.lg([lit(sc, 0.18), sc, lit(sc, -0.25)], 0, 0, 1, 1), bellyC = c.lg(['#e8d0a0', '#a88a5a']);
    const seg = (x, y, r) => Eo(x, y, r, r * 0.9, plate) + L_('M' + (x - r * 0.7) + ' ' + (y - r * 0.4) + ' Q' + x + ' ' + (y - r) + ' ' + (x + r * 0.7) + ' ' + (y - r * 0.4), '#ffffff', 1.2, ' opacity=".35"') + P('M' + (x - 4) + ' ' + (y - r * 0.85) + ' L' + x + ' ' + (y - r - 10) + ' L' + (x + 4) + ' ' + (y - r * 0.85) + 'Z', c.lg(['#f0e0c0', '#8a7a5a']), ' stroke-width="1.4"');
    return [
      E(100, 192, 90, 8, '#000', ' opacity=".5"'),
      P('M10 194 Q30 170 60 176 Q90 170 120 180 Q160 170 190 194Z', c.lg(['#4a3a2a', '#1e160e'])),
      ...[[18, 186], [44, 178], [150, 182], [176, 188]].map(([x, y]) => Eo(x, y, 8, 5, '#5a4a3a')),
      seg(40, 168, 20), seg(62, 150, 22), seg(84, 128, 24), seg(104, 104, 25),
      Pn('M56 162 Q74 144 92 120 Q100 112 108 110 Q96 130 80 150 Q66 166 58 170Z', bellyC, ' opacity=".7"'),
      // head with jaw open
      P('M106 92 Q118 56 152 50 Q184 52 194 76 Q186 88 168 88 Q150 90 130 106Z', plate),
      P('M130 104 Q156 100 170 92 Q186 92 192 100 Q184 120 160 122 Q140 122 130 104Z', plate),
      P('M140 90 Q164 86 190 82 Q186 96 168 98 Q150 102 140 98Z', '#3a0a0a'),
      ...[150, 160, 170, 180].map(x => P('M' + x + ' 86 L' + (x + 3) + ' 94 L' + (x + 6) + ' 85Z', '#fffaf0', ' stroke-width="1"') + P('M' + (x - 2) + ' 99 L' + (x + 1) + ' 91 L' + (x + 4) + ' 99Z', '#fffaf0', ' stroke-width="1"')),
      C(176, 92, 16, c.rg([['#ff8a3d', 0.55], ['#ff8a3d', 0]])),
      P('M128 58 L118 30 L140 52Z', c.lg(['#f0e0c0', '#8a7a5a'])), P('M146 52 L146 22 L160 50Z', c.lg(['#f0e0c0', '#8a7a5a'])),
      eye(c, 160, 66, 4.6, '#ffb03a'), L_('M140 58 Q160 50 182 60', '#ffffff', 1.4, ' opacity=".4"'),
    ].join('');
  }, 200, 200);

  ART.lich = F(c => {
    const robe = c.mat('#3a2a5a'), robeD = c.t('#160e26'), bone = c.lg(['#fffaf0', '#e2d8c0', '#9c9078']), gold = c.lg(['#fff0b8', '#f5c242', '#a87418']), soul = '#7affc8';
    return [
      E(100, 194, 66, 7, '#000', ' opacity=".5"'),
      C(100, 100, 96, c.rg([[soul, 0.18], [soul, 0]])),
      // staff
      G(P('M-3 0 H3 V170 H-3Z', c.lg(['#3a2a1a', '#140c06'], 0, 0, 1, 0)) + C(0, -16, 30, c.rg([[soul, 0.7], [soul, 0.2], [soul, 0]])) +
        P('M-14 -4 Q-18 -30 0 -40 Q18 -30 14 -4 L8 -10 L0 0 L-8 -10Z', gold) + C(0, -20, 7, c.rg([['#ffffff'], [soul]])), 'translate(166 30)'),
      // robe
      P('M58 92 Q44 150 36 192 L56 186 L70 194 L86 186 L100 194 L114 186 L130 194 L146 186 L164 192 Q156 150 142 92 Q100 80 58 92Z', robe),
      Pn('M108 86 Q140 90 142 92 Q156 150 164 192 L146 186 L130 194 Q128 140 108 86Z', robeD, ' opacity=".5"'),
      P('M90 92 H110 L116 190 Q100 194 84 190Z', c.lg(['#5a3a8a', '#2a1a46'])), L_('M100 100 V186', gold, 1.4),
      ...[120, 140, 160].map(y => L_('M92 ' + y + ' L100 ' + (y + 6) + ' L108 ' + y, soul, 1.2, ' opacity=".7"')),
      // ribcage peeking
      ...[100, 108, 116].map(y => L_('M78 ' + y + ' Q90 ' + (y + 4) + ' 94 ' + y + ' M106 ' + y + ' Q110 ' + (y + 4) + ' 122 ' + y, '#e2d8c0', 2)),
      // mantle and arms
      P('M50 86 Q100 66 150 86 L146 104 Q100 92 54 104Z', gold),
      P('M54 94 Q34 110 32 134 L46 136 Q50 116 64 106Z', robe), L_('M34 136 l-2 8 M38 137 l0 8 M42 137 l2 7', '#e2d8c0', 2.2),
      P('M146 94 Q160 104 162 120 L152 124 Q148 110 138 106Z', robe), Eo(160, 124, 6, 5, '#d8cfb8'),
      // skull and crown
      P('M80 58 Q78 30 100 28 Q122 30 120 58 Q120 70 110 72 L110 80 H90 L90 72 Q80 70 80 58Z', bone),
      E(91, 52, 6, 7, '#14101c'), E(109, 52, 6, 7, '#14101c'), eye(c, 91, 53, 2.4, soul), eye(c, 109, 53, 2.4, soul),
      P('M97 62 L100 56 L103 62Z', '#14101c'), L_('M92 72 V77 M97 72 V78 M103 72 V78 M108 72 V77', '#14101c', 1.2),
      P('M78 34 L80 12 L88 24 L94 6 L100 20 L106 6 L112 24 L120 12 L122 34 Q100 26 78 34Z', gold),
      C(100, 22, 3, c.lg(['#ff9ad0', '#c02a7a']), ' stroke="' + OUT + '" stroke-width="1"'),
      Pn('M84 40 Q90 32 100 31', 'none', ' stroke="#ffffff" stroke-width="1.4" opacity=".6"'),
    ].join('');
  }, 200, 200);
  // ---------------- wardrobe: outfits and lantern styles (looks only, bought with Sigils) ----------------
  // An outfit recolours a hero sprite by material: metal (low saturation), trim (gold), main cloth (cool hues)
  // and accent cloth (warm hues). Skin, hair, eyes and outlines keep their colours. Some outfits add an aura.
  // Each part is [hue, saturation, lightness scale, lightness shift]; hue null keeps the original hue.
  const OUTFITS = {
    ember:    { m: [22, 0.1, 0.95, 0], g: [38, 0.9, 1, 0.02], p: [6, 0.72, 0.95, 0], a: [28, 0.85, 1, 0.04] },
    frost:    { m: [205, 0.22, 1.02, 0.04], g: [200, 0.25, 1.05, 0.08], p: [204, 0.6, 1, 0.04], a: [186, 0.55, 1.05, 0.06] },
    wild:     { m: [95, 0.1, 0.92, 0], g: [32, 0.62, 0.9, -0.02], p: [118, 0.45, 0.88, 0], a: [42, 0.6, 0.95, 0] },
    dusk:     { m: [262, 0.14, 0.9, 0], g: [220, 0.18, 1.05, 0.06], p: [272, 0.5, 0.9, 0], a: [318, 0.55, 0.95, 0] },
    ivory:    { m: [42, 0.18, 1.08, 0.1], g: [42, 0.86, 1, 0.02], p: [40, 0.32, 1.25, 0.12], a: [8, 0.6, 0.95, 0] },
    obsidian: { m: [240, 0.1, 0.5, -0.02], g: [44, 0.9, 1, 0.02], p: [356, 0.7, 0.8, 0], a: [356, 0.75, 0.85, 0], aura: 'smoke' },
    gilded:   { m: [44, 0.75, 1, 0.02], g: [0, 0, 1.12, 0.1], p: [44, 0.2, 1.3, 0.12], a: [200, 0.55, 1, 0.02], aura: 'gold' },
    rift:     { m: [268, 0.3, 0.75, 0], g: [178, 0.8, 1, 0.06], p: [272, 0.62, 0.85, 0], a: [180, 0.7, 0.95, 0.04], aura: 'rift' },
    sworn:    { m: [40, 0.28, 1.1, 0.1], g: [46, 1, 1.05, 0.06], p: [28, 0.82, 1, 0.04], a: [10, 0.8, 1, 0.02], aura: 'lantern' },
    // v139 cosmetics
    verdant:  { m: [120, 0.12, 1.02, 0.04], g: [40, 0.7, 1, 0.04], p: [140, 0.5, 1.05, 0.04], a: [340, 0.6, 1.05, 0.06] },
    scout:    { m: [150, 0.2, 0.75, 0], g: [24, 0.75, 0.95, 0], p: [140, 0.45, 0.7, 0], a: [26, 0.7, 0.95, 0] },
    dawn:     { m: [42, 0.12, 1.15, 0.12], g: [44, 0.9, 1.08, 0.06], p: [200, 0.45, 1.2, 0.1], a: [32, 0.85, 1.05, 0.04], aura: 'gold' },
  };
  function recolor(svg, o) {
    const memo = {};
    return svg.replace(/#[0-9a-fA-F]{6}\b/g, x => {
      x = x.toLowerCase(); if (memo[x]) return memo[x];
      const [h, s, l] = hsl(x); let part = null;
      if (l < 0.13 || l > 0.97) part = null;                                  // outlines, eyes, highlights
      else if (h >= 12 && h <= 36 && s > 0.35 && s < 0.8 && l > 0.5 && l < 0.9) part = null; // skin and hair
      else if (s < 0.3) part = o.m;
      else if (h >= 36 && h <= 56 && s > 0.5 && l > 0.3) part = o.g;
      else if (h >= 70 && h < 300) part = o.p;
      else part = o.a;
      if (!part) return memo[x] = x;
      const [th, ts, k, dl] = part, nl = Math.max(0.04, Math.min(0.96, l * k + dl));
      return memo[x] = hex(th == null ? h : th, ts, nl);
    });
  }
  // Aura layers drawn behind (under) and in front of (over) the sprite, inside the 120 x 160 hero frame.
  function aura(kind, c) {
    const A = { smoke: ['#3a2c3e', '#c23a3a'], gold: ['#ffe9a0', '#fff6d8'], rift: ['#7a3cff', '#7affe8'], lantern: ['#ffb64a', '#fff1b8'] }[kind];
    if (!A) return ['', ''];
    const glow = c.glowF(6), soft = c.glowF(2.2);
    const under = E(60, 150, 46, 9, A[0], ' opacity=".55" filter="' + glow + '"') + E(60, 92, 44, 64, c.rg([[A[0], 0.42], [A[0], 0.12], [A[0], 0]]), '');
    const pts = [[18, 120, 2.2], [100, 104, 1.8], [26, 62, 1.6], [96, 46, 2.4], [12, 88, 1.4], [106, 136, 1.6], [40, 24, 1.3], [84, 22, 1.5]];
    let over = '';
    if (kind === 'smoke') over = L_('M16 150 Q8 120 20 96 Q30 76 18 56', A[0], 3, ' opacity=".35" filter="' + soft + '"') + L_('M104 150 Q112 124 100 100 Q92 80 104 60', A[0], 3, ' opacity=".35" filter="' + soft + '"') + pts.slice(0, 5).map(p => C(p[0], p[1], p[2] * 0.8, A[1], ' opacity=".8"')).join('');
    else over = pts.map(p => C(p[0], p[1], p[2] * 2.4, A[1], ' opacity=".45" filter="' + soft + '"') + C(p[0], p[1], p[2], '#ffffff', ' opacity=".9"')).join('') +
      (kind === 'gold' || kind === 'lantern' ? Pn('M60 2 L62 8 L68 10 L62 12 L60 18 L58 12 L52 10 L58 8Z', A[1], ' opacity=".85"') : '') +
      (kind === 'rift' ? L_('M8 70 Q20 66 24 76 M98 30 Q108 26 112 36 M92 130 Q104 126 108 136', A[1], 1.4, ' opacity=".7"') : '');
    return [under, over];
  }
  // Lantern styles: the colour of the party's carried lantern and its light in the Deep.
  const LANTERNS = {
    ember: { flame: ['#fff3c4', '#ffb347', '#e0622a'], glow: [255, 180, 90], metal: '#8a6a3a', name: 'Hearth Ember' },
    moon:  { flame: ['#ffffff', '#cfe2ff', '#7a9ad8'], glow: [170, 200, 255], metal: '#9aa6b8', name: 'Moonlit' },
    wisp:  { flame: ['#f4ffe0', '#9cf27a', '#3aa84a'], glow: [140, 240, 140], metal: '#5a6a3a', name: 'Marsh Wisp' },
    rose:  { flame: ['#fff0f4', '#ff8fb4', '#d03a6a'], glow: [255, 140, 180], metal: '#8a4a5a', name: 'Rosefire' },
    rift:  { flame: ['#f4eaff', '#b98aff', '#6a3ae0'], glow: [180, 130, 255], metal: '#4a3a6a', name: 'Riftglass' },
    sun:   { flame: ['#ffffff', '#fff1a0', '#f5c242'], glow: [255, 236, 160], metal: '#c99a3a', name: 'Sunforged' },
    soul:  { flame: ['#eafffb', '#7affe0', '#2aa89a'], glow: [120, 255, 225], metal: '#3a5a5a', name: 'Soulflame' },
    void:  { flame: ['#ffffff', '#9aa6ff', '#2a2266'], glow: [140, 150, 255], metal: '#2a2a3a', name: 'Starless' },
    hearth: { flame: ['#fffbe8', '#ffd47a', '#d98a2a'], glow: [255, 210, 130], metal: '#6a4a2a', name: 'Hearthstar' },
    aurora: { flame: ['#ffffff', '#9affe6', '#ff7ac8'], glow: [200, 170, 255], metal: '#5a6a8a', name: 'Aurora' },
  };
  ART.lantern = { w: 40, h: 60, draw(c) {
    const L0 = LANTERNS[c.lant] || LANTERNS.ember, mt = c.lg([lit(L0.metal, 0.25), L0.metal, lit(L0.metal, -0.2)], 0, 0, 1, 1);
    return [
      C(20, 34, 19, c.rg([[L0.flame[1], 0.5], [L0.flame[1], 0.15], [L0.flame[1], 0]]), ''),
      L_('M14 6 Q20 -2 26 6', L0.metal, 2.4), P('M10 10 H30 L28 16 H12Z', mt, ' stroke-width="1.8"'),
      P('M12 16 H28 L30 46 H10Z', c.lg([[L0.flame[0], 0.55], [L0.flame[1], 0.4], [L0.flame[2], 0.5]], 0, 0, 0, 1), ' stroke-width="1.8"'),
      P('M20 22 Q27 32 24 40 Q20 44 16 40 Q13 32 20 22Z', c.lg([L0.flame[0], L0.flame[1], L0.flame[2]], 0, 0, 0, 1), ' stroke="none"'),
      E(20, 37, 2.4, 3, '#ffffff', ' opacity=".9"'),
      L_('M15 17 V45 M25 17 V45', L0.metal, 1.6), P('M8 46 H32 L30 52 H10Z', mt, ' stroke-width="1.8"'),
      L_('M13 19 L13 40', '#ffffff', 1, ' opacity=".5"'),
    ].join('');
  } };
  // ---------------- build, load and draw ----------------
  // hue is a number, or 'hue~outfit' for a hero in an outfit; the lantern sprite takes '~style'.
  // ---------------- Hatchery pets (v162): 100 x 100 on y = 96, facing right ----------------
  const PF = draw => ({ w: 100, h: 100, draw });
  const clipD = (c, d) => { const id = 'cp' + (++gid); c.defs.push('<clipPath id="' + id + '"><path d="' + d + '"/></clipPath>'); return 'url(#' + id + ')'; };
  const inClip = (c, d, inner) => '<g clip-path="' + clipD(c, d) + '">' + inner + '</g>';
  // Rows of overlapping scale arcs over a box, for clipping into a body.
  const scaleRows = (x0, y0, x1, y1, st, col, w, op) => { let d = ''; for (let y = y0, row = 0; y < y1; y += st * 0.62, row++) for (let x = x0 + (row % 2 ? st / 2 : 0); x < x1; x += st) d += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' q' + (st / 2) + ' ' + (st * 0.7) + ' ' + st + ' 0'; return '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (w || 0.8) + '" opacity="' + (op || 0.5) + '"/>'; };
  const featherRows = (x0, y0, x1, y1, st, fill, edge) => { let d = ''; for (let y = y0, row = 0; y < y1; y += st * 0.55, row++) for (let x = x0 + (row % 2 ? st / 2 : 0); x < x1; x += st) d += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' q' + (st / 2) + ' ' + (st * 0.9) + ' ' + st + ' 0Z'; return '<path d="' + d + '" fill="' + fill + '" stroke="' + edge + '" stroke-width=".6"/>'; };
  // Detailed eye: iris ring, pupil (slit or round), two catch-lights.
  const petEye = (c, x, y, r, iris, slit) => [
    Eo(x, y, r, r * 0.92, '#0c0a12', ' stroke-width="1.1"'),
    E(x, y, r * 0.82, r * 0.76, c.rg([[lit(iris, 0.3), 1], [iris, 1], [lit(iris, -0.3), 1]], 0.45, 0.4, 0.6)),
    slit ? E(x + r * 0.05, y, r * 0.18, r * 0.66, '#08060c') : C(x + r * 0.05, y + r * 0.04, r * 0.42, '#08060c'),
    E(x - r * 0.34, y - r * 0.36, r * 0.3, r * 0.24, '#ffffff', ' opacity=".95"'), C(x + r * 0.34, y + r * 0.34, r * 0.12, '#ffffff', ' opacity=".8"'),
  ].join('');
  const rim = (d, col, w) => L_(d, col || '#ffffff', w || 1.2, ' opacity=".45"');
  const occl = (c, d) => Pn(d, '#05060c', ' opacity=".28"');
  const claw = (x, y, n, sp, col) => { let o = ''; for (let i = 0; i < n; i++) o += P('M' + (x + i * sp) + ' ' + y + ' q1.6 2.4 0.4 4.2 q-1 -1.6 -1.8 -3.6Z', col || '#efe6d2', ' stroke-width=".8"'); return o; };

  ART.pet_ember = PF(c => {
    const red = c.t('#d8482a'), sc = c.lg([lit(red, 0.14), red, lit(red, -0.24)], 0.2, 0, 0.8, 1), belly = c.lg(['#ffe3a8', '#f2b062', '#c9783a'], 0, 0, 0, 1);
    const wing = c.lg([c.t('#ff9a52'), c.t('#c8401e'), c.t('#7a1e10')], 0, 0, 1, 1), bone = c.t('#8a2414'), horn = c.lg(['#fff6dc', '#d8c49a', '#8a7448'], 0, 0, 1, 1);
    const body = 'M18 80 Q14 62 30 54 Q46 46 62 52 Q74 58 74 72 Q72 88 54 90 Q30 92 18 80Z';
    const head = 'M58 54 Q54 40 62 32 Q70 24 82 26 Q92 28 96 36 Q99 42 96 46 Q90 50 82 50 Q76 56 68 58Z';
    return [E(48, 96, 36, 3.6, '#000', ' opacity=".4"'),
      // tail with flame tip
      P('M22 76 Q8 76 6 64 Q5 56 10 50 Q12 58 18 62 Q22 66 26 66Z', sc), P('M3 52 Q2 42 9 36 Q9 42 14 44 Q12 48 13 54 Q8 56 3 52Z', c.rg([['#fffbd0', 1], ['#ffc040', 1], ['#e8501a', 1]], 0.6, 0.6, 0.7), ' stroke-width="1.4"'),
      C(9, 46, 7, '#ffb040', ' opacity=".35" filter="' + c.glowF(3) + '"'),
      // far wing
      P('M44 52 Q40 30 30 18 Q24 26 22 34 Q16 32 12 36 Q20 44 28 48Z', c.lg([c.t('#b8401e'), c.t('#5a160c')], 0, 0, 1, 1), ' stroke-width="1.6"'),
      // far legs
      P('M58 84 Q62 92 60 96 H52 Q54 90 52 86Z', c.t('#9a2e1a'), ' stroke-width="1.6"'), P('M24 84 Q22 92 24 96 H16 Q16 90 18 84Z', c.t('#9a2e1a'), ' stroke-width="1.6"'),
      // body + scales + belly plates
      P(body, sc), inClip(c, body, scaleRows(14, 50, 76, 90, 5, lit(red, -0.35), 0.8, 0.55) + Pn('M18 84 Q40 92 74 74 L76 92 L16 92Z', '#3a0808', ' opacity=".28"')),
      P('M34 88 Q30 72 42 64 Q54 58 64 66 Q68 76 62 86 Q50 92 34 88Z', belly, ' stroke-width="1.4"'),
      L_('M36 70 Q50 64 62 70 M35 76 Q50 70 64 76 M36 82 Q50 77 63 82', '#b06a2a', 1, ' opacity=".7"'),
      // back spines
      ...[[26, 56], [34, 51], [42, 48], [50, 48]].map(([x, y]) => P('M' + x + ' ' + (y + 2) + ' L' + (x + 2) + ' ' + (y - 6) + ' L' + (x + 5) + ' ' + (y + 1) + 'Z', horn, ' stroke-width="1.1"')),
      rim('M24 60 Q40 48 60 52', '#ffd0a0', 1.3),
      // near wing: bones + membranes
      P('M50 56 Q52 32 46 14 Q54 18 60 26 Q66 22 72 26 Q66 30 66 38 Q70 40 72 46 Q62 46 56 58Z', wing),
      L_('M51 55 Q52 34 47 16 M52 50 Q60 36 70 27 M54 54 Q62 46 71 45', bone, 1.6), C(47, 15, 1.6, horn),
      Pn('M52 30 Q56 22 60 26 Q56 30 54 36Z', '#ffd8a8', ' opacity=".35"'),
      // near legs with claws
      Eo(32, 78, 9, 8, sc), P('M28 82 Q27 90 29 94 H38 Q37 88 38 84Z', sc, ' stroke-width="1.8"'), claw(29.5, 93, 3, 3),
      Eo(64, 76, 9, 9, sc), P('M62 82 Q66 88 66 94 H75 Q74 87 70 80Z', sc, ' stroke-width="1.8"'), claw(66.5, 93, 3, 3),
      // neck + head
      P('M56 64 Q54 50 62 44 L72 50 Q68 58 66 66Z', sc), inClip(c, 'M56 64 Q54 50 62 44 L72 50 Q68 58 66 66Z', scaleRows(52, 42, 74, 68, 4.4, lit(red, -0.35), 0.7, 0.5)),
      P(head, sc), inClip(c, head, scaleRows(56, 24, 100, 58, 4, lit(red, -0.35), 0.6, 0.45) + Pn('M60 50 Q78 56 98 42 L100 60 L56 60Z', '#3a0808', ' opacity=".3"')),
      P('M84 46 Q90 48 95 45', 'none', ' stroke-width="1.2"'), L_('M86 44 l1 3 M90 44 l1 3', '#fff6dc', 1.1),
      E(93, 37, 1.3, 0.9, '#3a0808'),
      P('M66 30 Q62 18 56 12 Q66 16 72 26Z', horn, ' stroke-width="1.3"'), P('M74 26 Q74 14 70 6 Q80 12 80 25Z', horn, ' stroke-width="1.3"'),
      L_('M62 22 l3 -1 M60 17 l3 -1 M74 18 l3 0 M73 13 l3 0', '#8a7448', 0.8),
      petEye(c, 78, 36, 4.6, '#ffc83a', true), L_('M72 31 Q78 28 84 31', '#5a1208', 1.6),
      rim('M62 32 Q70 24 84 26', '#ffd0a0', 1.3),
    ].join('');
  });

  ART.pet_stone = PF(c => {
    const skin = c.lg([c.t('#9aba78'), c.t('#6a8a4a'), c.t('#3e5a2a')], 0, 0, 1, 1), sk2 = lit(c.t('#6a8a4a'), -0.25), rune = '#7ff0c8';
    const shell = 'M10 82 Q8 52 34 40 Q58 32 74 50 Q82 62 80 82Z';
    const scute = (d, k) => P(d, c.lg([c.t(lit('#a8b2a0', 0.12 - k)), c.t(lit('#6a7466', -k)), c.t(lit('#3a4238', -k))], 0.2, 0, 0.8, 1), ' stroke="#1e241c" stroke-width="1.4"');
    return [E(46, 96, 40, 3.6, '#000', ' opacity=".4"'),
      // far legs
      P('M22 84 Q18 92 20 96 H30 Q30 90 30 84Z', lit(c.t('#6a8a4a'), -0.15), ' stroke-width="1.6"'), P('M62 84 Q60 92 62 96 H72 Q72 90 70 84Z', lit(c.t('#6a8a4a'), -0.15), ' stroke-width="1.6"'),
      // head + neck
      P('M72 74 Q74 60 84 56 Q96 54 99 64 Q100 72 92 76 Q82 80 72 74Z', skin),
      inClip(c, 'M72 74 Q74 60 84 56 Q96 54 99 64 Q100 72 92 76 Q82 80 72 74Z', scaleRows(70, 54, 100, 80, 3.6, sk2, 0.7, 0.55)),
      P('M92 68 Q97 68 99 64 Q99 70 94 72Z', '#c9b98a', ' stroke-width="1"'), L_('M88 70 Q93 72 98 68', '#1e241c', 1.2),
      petEye(c, 88, 62, 3.6, '#c88a3a'), L_('M84 58 Q88 56 92 58', '#2a3a1a', 1.2),
      // shell
      P(shell, c.mat('#7a8472')),
      inClip(c, shell, [
        scute('M30 52 L44 44 L58 50 L56 64 L42 68 L30 62Z', 0),
        scute('M10 70 Q12 56 22 48 L30 52 L30 62 L22 72Z', 0.06), scute('M58 50 L68 46 Q76 54 78 64 L68 70 L56 64Z', 0.06),
        scute('M22 72 L30 62 L42 68 L40 84 L18 84Z', 0.1), scute('M42 68 L56 64 L68 70 L66 84 L40 84Z', 0.1), scute('M68 70 L78 64 Q82 74 80 84 L66 84Z', 0.14),
        scute('M22 48 Q30 40 44 38 L44 44 L30 52Z', 0.02), scute('M44 38 Q58 36 68 46 L58 50 L44 44Z', 0.02),
        L_('M34 55 L44 49 L54 53 L53 62 L43 65 L34 60Z M37 57 L44 53 L51 56 L50 60 L43 62 L37 59Z', '#2a3226', 0.7, ' opacity=".6"'),
        L_('M14 70 Q16 60 24 52 M24 74 L30 66 M46 72 L56 68 M70 72 L76 68', '#2a3226', 0.7, ' opacity=".5"'),
        Pn('M8 76 Q40 90 82 72 L84 90 L6 90Z', '#000', ' opacity=".28"'),
      ].join('')),
      // glowing crystal growth + rune
      L_('M38 58 L44 53 L50 58 L46 63', rune, 2.6, ' filter="' + c.glowF(1.4) + '"'), L_('M38 58 L44 53 L50 58 L46 63', '#effffa', 0.9),
      P('M60 46 L62 34 L66 44Z', c.lg(['#e8fff6', rune, '#2a9a7a']), ' stroke-width="1.1"'), P('M64 46 L68 38 L69 47Z', c.lg(['#e8fff6', rune, '#2a9a7a']), ' stroke-width="1"'),
      C(64, 40, 6, rune, ' opacity=".25" filter="' + c.glowF(3) + '"'),
      // moss
      Pn('M18 50 Q24 42 34 42 Q30 46 32 48 Q24 48 20 54Z', c.t('#5f9a3a'), ' stroke="#2a4a1a" stroke-width=".8"'), C(26, 44, 1.6, '#f4a0c0'), C(31, 43, 1.2, '#fff0a0'),
      P('M10 82 H80 Q80 88 74 88 H16 Q10 88 10 82Z', c.lg(['#d8c99a', '#a8946a']), ' stroke-width="1.6"'), L_('M20 85 H70', '#7a6a48', 0.7, ' opacity=".6"'),
      // near legs
      P('M13 82 Q9 90 11 95 Q18 98 24 95 Q26 88 25 82Z', skin), inClip(c, 'M13 82 Q9 90 11 95 Q18 98 24 95 Q26 88 25 82Z', scaleRows(8, 82, 26, 98, 3, sk2, 0.6, 0.6)), claw(13, 95, 3, 3.4, '#e8dcc0'),
      P('M51 82 Q49 90 51 95 Q58 98 64 95 Q65 88 63 82Z', skin), inClip(c, 'M51 82 Q49 90 51 95 Q58 98 64 95 Q65 88 63 82Z', scaleRows(48, 82, 66, 98, 3, sk2, 0.6, 0.6)), claw(53, 95, 3, 3.4, '#e8dcc0'),
      rim('M16 58 Q30 42 52 40', '#e8f0e0', 1.2),
    ].join('');
  });

  ART.pet_bloom = PF(c => {
    const pink = c.t('#e86aa8'), green = c.t('#5ab86a');
    const fw = c.lg([lit(pink, 0.3), pink, lit(pink, -0.25)], 0.2, 0, 0.9, 1), hw = c.lg([lit(green, 0.25), green, lit(green, -0.25)], 0, 0, 1, 1), fur = c.lg(['#fff4dc', '#e8cfa0', '#b8935a'], 0, 0, 1, 1);
    const wingF = s => 'M' + (50 + s * 4) + ' 50 Q' + (50 + s * 22) + ' 14 ' + (50 + s * 44) + ' 18 Q' + (50 + s * 50) + ' 26 ' + (50 + s * 46) + ' 40 Q' + (50 + s * 38) + ' 54 ' + (50 + s * 6) + ' 58Z';
    const wingH = s => 'M' + (50 + s * 5) + ' 60 Q' + (50 + s * 30) + ' 60 ' + (50 + s * 36) + ' 76 Q' + (50 + s * 30) + ' 88 ' + (50 + s * 18) + ' 84 Q' + (50 + s * 8) + ' 76 ' + (50 + s * 4) + ' 64Z';
    const veins = s => L_('M' + (50 + s * 6) + ' 52 Q' + (50 + s * 24) + ' 30 ' + (50 + s * 42) + ' 22 M' + (50 + s * 6) + ' 54 Q' + (50 + s * 28) + ' 42 ' + (50 + s * 46) + ' 36 M' + (50 + s * 6) + ' 56 Q' + (50 + s * 26) + ' 54 ' + (50 + s * 40) + ' 48', lit(pink, -0.35), 0.8, ' opacity=".7"');
    const wings = s => [P(wingH(s), hw), L_('M' + (50 + s * 6) + ' 62 Q' + (50 + s * 22) + ' 66 ' + (50 + s * 32) + ' 78', lit(green, -0.35), 0.8, ' opacity=".7"'),
      P(wingF(s), fw), veins(s),
      Pn('M' + (50 + s * 44) + ' 18 Q' + (50 + s * 50) + ' 26 ' + (50 + s * 46) + ' 40 Q' + (50 + s * 44) + ' 30 ' + (50 + s * 38) + ' 22Z', lit(pink, -0.3), ' opacity=".6"'),
      Eo(50 + s * 30, 32, 6.4, 6, '#fff3d0', ' stroke-width="1.2"'), C(50 + s * 30, 32, 3.8, c.rg([['#ffe07a', 1], [lit(pink, -0.2), 1]])), C(50 + s * 30, 32, 1.6, '#2a0a1a'), C(50 + s * 29, 31, 0.8, '#ffffff'),
      C(50 + s * 22, 74, 2.6, '#fff3d0', ' stroke="#2a3a1a" stroke-width=".8"')].join('');
    return [E(50, 96, 22, 3, '#000', ' opacity=".35"'),
      E(50, 56, 40, 34, '#ffe9a8', ' opacity=".28" filter="' + c.glowF(7) + '"'),
      wings(-1), wings(1),
      // abdomen with glowing lantern tip
      C(50, 88, 7, '#ffe27a', ' opacity=".55" filter="' + c.glowF(3) + '"'),
      Eo(50, 72, 7.5, 16, fur), inClip(c, 'M42.5 72 a7.5 16 0 1 0 15 0 a7.5 16 0 1 0 -15 0Z', [64, 69, 74, 79, 84].map(y => L_('M42 ' + y + ' Q50 ' + (y + 3) + ' 58 ' + y, '#a8844a', 1)).join('') + Pn('M50 56 Q58 70 54 88 L58 90 L58 56Z', '#000', ' opacity=".18"')),
      Eo(50, 86, 4.4, 3.6, c.rg([['#fffbe0', 1], ['#ffd84a', 1]]), ' stroke-width="1"'),
      // fuzzy thorax + head
      Eo(50, 52, 10, 9, fur), L_('M42 50 l-2 -2 M44 46 l-1 -3 M48 44 l0 -3 M53 44 l1 -3 M57 47 l2 -2 M58 52 l2 0 M42 55 l-2 1', '#fff8e8', 1.2),
      Eo(50, 40, 8, 7, fur),
      L_('M46 35 Q40 22 30 18 M54 35 Q60 22 70 18', '#3a2a1a', 1.3),
      ...[-1, 1].map(s => L_([0, 1, 2, 3, 4, 5].map(i => { const t = i / 6, x = 50 + s * (6 + 18 * t), y = 33 - 14 * t; return 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' l' + (s * -2.4) + ' -2.4'; }).join(' '), '#3a2a1a', 0.9)),
      petEye(c, 45.6, 40, 3.2, '#5a8ad8'), petEye(c, 54.4, 40, 3.2, '#5a8ad8'),
      L_('M48 46 Q50 47.4 52 46', '#5a3a1a', 1),
      C(24, 80, 1.4, '#fff6a0', ' opacity=".9"'), C(78, 70, 1.2, '#fff6a0', ' opacity=".9"'), C(66, 90, 1.1, '#fff6a0', ' opacity=".8"'), C(32, 12, 1, '#fff6a0', ' opacity=".8"'),
    ].join('');
  });

  ART.pet_shade = PF(c => {
    const blue = c.t('#4a56a8'), body = c.rg([[lit(blue, 0.18), 1], [blue, 1], [lit(blue, -0.28), 1]], 0.42, 0.35, 0.75);
    const chestF = c.lg([c.t('#dfe4fa'), c.t('#a6b0e4')], 0, 0, 0, 1), disc = c.rg([[c.t('#c8cff2'), 1], [c.t('#8a96d8'), 1], [lit(blue, -0.1), 1]], 0.5, 0.5, 0.6);
    const bodyD = 'M26 88 Q16 62 26 40 Q38 22 50 22 Q62 22 74 40 Q84 62 74 88 Q50 96 26 88Z';
    return [E(50, 96, 28, 3.4, '#000', ' opacity=".4"'),
      // branch
      P('M4 92 Q30 88 60 90 Q84 92 98 88 L98 94 Q70 98 40 96 Q18 96 4 98Z', c.lg(['#7a5a3a', '#4a321c'], 0, 0, 0, 1), ' stroke-width="1.6"'), L_('M12 94 Q30 92 46 94 M60 93 Q74 94 90 92', '#2e1e10', 0.8, ' opacity=".6"'),
      Pn('M84 90 Q90 82 98 82 Q92 86 90 90Z', c.t('#5a9a4a'), ' stroke="#2a4a1a" stroke-width=".8"'),
      P(bodyD, body),
      inClip(c, bodyD, featherRows(20, 30, 84, 92, 6, lit(blue, -0.06), lit(blue, -0.35)) + Pn('M20 70 Q50 98 82 70 L86 96 L16 96Z', '#05061a', ' opacity=".3"')),
      // chest feathers
      P('M34 86 Q30 66 50 58 Q70 66 66 86 Q50 92 34 86Z', chestF, ' stroke-width="1.4"'),
      inClip(c, 'M34 86 Q30 66 50 58 Q70 66 66 86 Q50 92 34 86Z', [[40, 66], [50, 64], [60, 66], [36, 72], [45, 71], [55, 71], [64, 72], [40, 78], [50, 77], [60, 78], [45, 84], [55, 84]].map(([x, y]) => L_('M' + (x - 2.4) + ' ' + y + ' l2.4 2.8 l2.4 -2.8', lit(blue, 0.05), 1)).join('')),
      // ear tufts
      P('M28 36 L20 12 Q30 18 36 28Z', body), L_('M26 30 L22 16 M30 30 L26 18', lit(blue, -0.35), 0.8), P('M72 36 L80 12 Q70 18 64 28Z', body), L_('M74 30 L78 16 M70 30 L74 18', lit(blue, -0.35), 0.8),
      // wings
      P('M24 50 Q10 66 18 86 Q26 82 32 66Z', c.lg([lit(blue, -0.05), lit(blue, -0.32)], 0, 0, 1, 1), ' stroke-width="1.8"'), L_('M20 60 Q18 72 20 82 M24 58 Q22 70 24 80 M28 56 Q26 66 28 74', lit(blue, -0.45), 0.9),
      P('M76 50 Q90 66 82 86 Q74 82 68 66Z', c.lg([lit(blue, -0.05), lit(blue, -0.32)], 1, 0, 0, 1), ' stroke-width="1.8"'), L_('M80 60 Q82 72 80 82 M76 58 Q78 70 76 80 M72 56 Q74 66 72 74', lit(blue, -0.45), 0.9),
      // facial disc + eyes
      Eo(39, 42, 13, 12, disc, ' stroke-width="1.4"'), Eo(61, 42, 13, 12, disc, ' stroke-width="1.4"'),
      L_('M30 36 Q39 30 48 36 M52 36 Q61 30 70 36', '#f2f4ff', 1.1, ' opacity=".6"'),
      petEye(c, 39, 43, 7.4, '#ffb22a'), petEye(c, 61, 43, 7.4, '#ffb22a'),
      P('M46 50 Q50 47 54 50 L50 59Z', c.lg(['#ffe08a', '#c8861a']), ' stroke-width="1.3"'),
      // talons
      ...[40, 56].map(x => P('M' + x + ' 88 l1 4 M' + (x + 3) + ' 88 l1 4 M' + (x + 6) + ' 88 l1 4', 'none', ' stroke="#d89a2a" stroke-width="2.4"') + claw(x, 91, 3, 3, '#2a1e10')),
      rim('M32 30 Q50 18 68 30', '#c8d0ff', 1.3),
      C(14, 12, 1.4, '#e8e8ff', ' opacity=".85"'), C(88, 22, 1.2, '#e8e8ff', ' opacity=".85"'), C(92, 8, 0.9, '#e8e8ff', ' opacity=".7"'),
    ].join('');
  });

  ART.pet_gild = PF(c => {
    const ink = c.lg(['#2e3048', '#16172a', '#0a0b14'], 0, 0, 1, 1), sheen = c.lg([c.t('#3ad0c0'), c.t('#3a5ad8'), c.t('#7a3ad0')], 0, 0, 1, 1);
    const gold = c.rg([['#fffbe0', 1], ['#f6cc4a', 1], ['#a8701a', 1]], 0.4, 0.35, 0.7), white = c.lg(['#ffffff', '#dfe2ee', '#a8acc0'], 0, 0, 0, 1);
    const bodyD = 'M28 70 Q24 50 42 42 Q62 36 72 50 Q78 64 66 76 Q48 84 28 70Z';
    return [E(50, 96, 26, 3.2, '#000', ' opacity=".4"'),
      // long tail
      P('M32 66 Q14 70 2 86 Q6 90 12 88 Q22 80 36 74Z', ink), L_('M30 70 Q16 76 6 86 M32 72 Q20 80 10 88', sheen, 1.4, ' opacity=".8"'), L_('M8 84 l4 2 M14 80 l4 2 M20 76 l4 2', '#000', 0.7, ' opacity=".6"'),
      // legs
      L_('M48 78 L46 94 M58 78 L60 94', '#3a3a48', 2.6), L_('M42 95 h8 M47 95 l-1 -2 M56 95 h8 M61 95 l1 -2', '#3a3a48', 1.8),
      // body
      P(bodyD, ink), inClip(c, bodyD, featherRows(24, 42, 80, 82, 5, '#20223a', '#0a0b14')),
      P('M46 72 Q52 60 68 60 Q76 66 70 76 Q60 82 46 72Z', white, ' stroke-width="1.4"'), inClip(c, 'M46 72 Q52 60 68 60 Q76 66 70 76 Q60 82 46 72Z', featherRows(44, 60, 76, 80, 4, 'none', '#b8bcd0')),
      // wing: layered feathers with sheen
      P('M30 54 Q44 44 60 50 Q64 60 56 66 Q40 70 30 62Z', sheen, ' stroke-width="1.6"'),
      P('M30 60 Q44 64 56 64 Q50 70 40 72 Q30 70 26 66Z', '#f4f4fa', ' stroke-width="1.2"'),
      ...[0, 1, 2, 3, 4].map(i => P('M' + (26 - i * 3) + ' ' + (62 + i * 1.2) + ' Q' + (34 - i * 2) + ' ' + (70 + i) + ' ' + (44 - i * 1) + ' ' + (68 + i * 0.6) + ' Q' + (34 - i * 2) + ' ' + (66 + i) + ' ' + (26 - i * 3) + ' ' + (62 + i * 1.2) + 'Z', c.lg([c.t('#3a5ad8'), '#14152a']), ' stroke-width=".8"')),
      L_('M34 54 Q46 48 58 52', '#bff4ff', 1.1, ' opacity=".6"'),
      // head
      P('M62 50 Q60 30 76 28 Q92 28 92 42 Q90 52 78 54 Q68 56 62 50Z', ink), inClip(c, 'M62 50 Q60 30 76 28 Q92 28 92 42 Q90 52 78 54 Q68 56 62 50Z', Pn('M64 32 Q80 24 92 36 L92 30 L62 28Z', sheen, ' opacity=".35"')),
      petEye(c, 80, 38, 3.4, '#2a2a3a'), C(80, 38, 4.6, 'none', ' stroke="#3ad0c0" stroke-width=".6" opacity=".7"'),
      P('M89 38 L99 41 Q96 44 89 44Z', c.lg(['#4a4a58', '#14141c']), ' stroke-width="1.2"'),
      // coin in beak
      Eo(95, 50, 6.6, 6.6, gold, ' stroke-width="1.4"'), C(95, 50, 4.4, 'none', ' stroke="#a8701a" stroke-width=".8"'), L_('M93 47 Q95 46 97 48', '#fffbe0', 1),
      C(95, 50, 10, '#ffd84a', ' opacity=".25" filter="' + c.glowF(3) + '"'),
      C(86, 62, 1.3, '#fff6b0'), C(99, 60, 1, '#fff6b0'), C(88, 22, 1, '#fff6b0', ' opacity=".7"'),
    ].join('').replace(/^/, '<g transform="translate(2 5.6) scale(0.94)">') + '</g>';
  });

  ART.pet_glow = PF(c => {
    const teal = c.t('#2fa59a'), skin = c.lg([lit(teal, 0.16), teal, lit(teal, -0.26)], 0.2, 0, 0.8, 1), belly = c.lg(['#fff2b8', '#f0c45a'], 0, 0, 0, 1), spot = '#ffe45a';
    const bodyD = 'M14 76 Q16 62 34 60 Q56 58 70 64 Q80 70 76 80 Q60 88 36 86 Q18 86 14 76Z';
    const spotG = (x, y, r) => C(x, y, r * 2.2, spot, ' opacity=".35" filter="' + c.glowF(1.6) + '"') + C(x, y, r, c.rg([['#fffbe0', 1], [spot, 1], ['#e0a020', 1]], 0.4, 0.4, 0.7), ' stroke="#0c1a18" stroke-width=".8"');
    return [E(48, 96, 40, 3.4, '#000', ' opacity=".4"'),
      // tail curling up to a glowing bulb
      P('M18 74 Q6 72 4 60 Q3 50 10 44 Q10 54 14 60 Q18 66 24 66Z', skin),
      C(9, 41, 9, '#fff3a0', ' opacity=".5" filter="' + c.glowF(4) + '"'), Eo(9, 41, 5, 5.6, c.rg([['#ffffff', 1], ['#fff0a0', 1], ['#ffc83a', 1]], 0.45, 0.4, 0.7), ' stroke-width="1.3"'),
      // far legs
      P('M30 82 Q26 90 22 94 H32 Q34 88 36 84Z', lit(teal, -0.2), ' stroke-width="1.5"'), P('M66 80 Q72 88 74 94 H82 Q78 86 74 78Z', lit(teal, -0.2), ' stroke-width="1.5"'),
      // body + speckles
      P(bodyD, skin),
      inClip(c, bodyD, [[24, 66], [30, 72], [42, 64], [50, 70], [62, 66], [70, 72], [36, 78], [56, 78], [20, 74], [46, 82]].map(([x, y]) => C(x, y, 0.8, lit(teal, -0.4), ' opacity=".6"')).join('') + Pn('M12 80 Q44 92 78 76 L80 92 L10 92Z', '#03100e', ' opacity=".3"')),
      P('M24 84 Q40 80 60 82 Q70 82 74 80 Q64 90 40 89 Q28 89 24 84Z', belly, ' stroke-width="1.2"'),
      ...[[26, 66, 2.6], [37, 63, 2], [48, 65, 2.8], [60, 64, 2.2], [69, 69, 2], [32, 74, 1.8], [54, 74, 1.6]].map(([x, y, r]) => spotG(x, y, r)),
      rim('M20 64 Q40 58 66 62', '#b8fff0', 1.3),
      // near legs, splayed toes
      P('M22 82 Q16 88 12 94 H22 Q26 88 30 84Z', skin), L_('M12 95 l-2 1 M15 95 l-1 2 M18 95 l0 2 M21 95 l1 2', lit(teal, -0.3), 1.4),
      P('M58 82 Q62 90 60 94 H70 Q68 88 66 80Z', skin), L_('M60 95 l-2 1 M63 95 l-1 2 M66 95 l0 2 M69 95 l1 2', lit(teal, -0.3), 1.4),
      // head with frilly gills
      ...[[-1, 0], [0, 1], [1, 2]].map(([i]) => P('M' + (72 + i * 1) + ' ' + (52 + i * 4) + ' Q' + (66 + i * 2) + ' ' + (44 + i * 4) + ' ' + (62 + i * 3) + ' ' + (46 + i * 6) + ' Q' + (66 + i * 2) + ' ' + (52 + i * 4) + ' ' + (70 + i * 1) + ' ' + (56 + i * 4) + 'Z', c.lg(['#ff9ac0', '#d8508a']), ' stroke-width="1"')),
      P('M68 66 Q66 48 82 46 Q98 46 99 58 Q99 70 86 72 Q74 74 68 66Z', skin),
      inClip(c, 'M68 66 Q66 48 82 46 Q98 46 99 58 Q99 70 86 72 Q74 74 68 66Z', Pn('M68 66 Q84 76 99 62 L100 76 L66 76Z', '#03100e', ' opacity=".3"') + C(78, 52, 0.8, lit(teal, -0.4)) + C(92, 52, 0.7, lit(teal, -0.4))),
      spotG(76, 50, 1.6), spotG(90, 49, 1.3),
      petEye(c, 86, 57, 4.2, '#ffd84a'), L_('M88 67 Q93 68 97 64', '#0c1a18', 1.2), E(80, 64, 2.6, 1.6, '#ff9ab0', ' opacity=".45"'),
      rim('M72 52 Q82 46 94 48', '#b8fff0', 1.2),
    ].join('');
  });

  // Eggs: 70 x 90, one look per kind. Rarity shows as the ring and glow the UI draws around it.
  const EGG = (base, deco) => ({ w: 70, h: 90, draw(c) {
    const shellD = 'M35 6 Q60 8 62 52 Q62 84 35 84 Q8 84 8 52 Q10 8 35 6Z';
    const sh = c.rg([[lit(c.t(base), 0.24), 1], [c.t(base), 1], [lit(c.t(base), -0.28), 1]], 0.36, 0.28, 0.85);
    return [E(35, 86, 22, 3.5, '#000', ' opacity=".4"'), P(shellD, sh),
      inClip(c, shellD, deco(c) + [[20, 64], [30, 70], [46, 60], [40, 40], [24, 36], [50, 74]].map(([x, y]) => C(x, y, 0.7, '#000', ' opacity=".25"')).join('') + Pn('M6 60 Q30 92 64 58 L66 90 L4 90Z', '#000', ' opacity=".22"')),
      Pn('M18 28 Q24 12 36 11 Q26 18 21 36Z', '#ffffff', ' opacity=".5"'), C(46, 20, 1.6, '#ffffff', ' opacity=".55"')].join('');
  } });
  ART.egg_ember = EGG('#d8482a', c => scaleRows(4, 4, 68, 90, 7, lit(c.t('#d8482a'), -0.35), 0.9, 0.55) + P('M2 52 Q14 42 24 52 Q35 40 46 52 Q56 42 68 52 L68 64 Q50 56 35 64 Q20 56 2 64Z', c.lg(['#ffd060', '#ff8a2a']), ' stroke-width="1.2"'));
  ART.egg_stone = EGG('#7d8a76', c => L_('M14 34 L26 42 L24 58 L36 66 L34 84 M44 22 L48 36 L60 40 M26 42 L40 36 M48 36 L44 50 L56 60', '#1e241c', 1.3) + L_('M26 42 L40 36 L44 50', '#7ff0c8', 2.2, ' filter="' + c.glowF(1.2) + '"') + L_('M26 42 L40 36 L44 50', '#effffa', 0.7) + Pn('M8 70 Q18 64 28 72 Q20 74 10 78Z', c.t('#5f9a3a'), ' stroke="#2a4a1a" stroke-width=".7"'));
  ART.egg_bloom = EGG('#f6d0e2', c => [[20, 36], [44, 26], [36, 56], [54, 58], [16, 64], [48, 76]].map(([x, y]) => [0, 72, 144, 216, 288].map(a => E(x + Math.cos(a * Math.PI / 180) * 3, y + Math.sin(a * Math.PI / 180) * 3, 2.6, 1.6, c.t('#e86aa8'), ' transform="rotate(' + a + ' ' + (x + Math.cos(a * Math.PI / 180) * 3) + ' ' + (y + Math.sin(a * Math.PI / 180) * 3) + ')"')).join('') + C(x, y, 1.6, '#ffe07a')).join('') + L_('M10 46 Q30 40 60 48', c.t('#5ab86a'), 1.2, ' opacity=".7"'));
  ART.egg_shade = EGG('#3a4488', c => [[22, 28, 1.5], [44, 22, 1.1], [52, 46, 1.7], [18, 54, 1.2], [40, 70, 1.5], [30, 44, 0.9], [56, 66, 1], [26, 76, 0.8]].map(([x, y, r]) => C(x, y, r * 2.6, '#e8e8ff', ' opacity=".3"') + C(x, y, r, '#ffffff')).join('') + P('M38 54 Q46 50 45 42 Q52 50 46 58 Q38 62 38 54Z', '#ffe8a0', ' stroke-width=".9"') + L_('M22 28 L30 44 L52 46 M18 54 L30 44', '#c8d0ff', 0.5, ' opacity=".5"'));
  ART.egg_gild = EGG('#25263a', c => featherRows(4, 6, 68, 90, 8, 'none', '#3a3c58') + L_('M4 44 Q35 58 66 44', '#f0c040', 3.6) + L_('M6 62 Q35 76 64 62', '#f0c040', 2.6) + Eo(35, 30, 5.4, 5.4, c.rg([['#fffbe0', 1], ['#f6cc4a', 1], ['#a8701a', 1]]), ' stroke-width="1.1"') + C(35, 30, 3.4, 'none', ' stroke="#a8701a" stroke-width=".7"'));
  ART.egg_glow = EGG('#2fa59a', c => [[22, 32, 3.6], [42, 24, 2.8], [48, 50, 4.2], [22, 58, 3.2], [38, 72, 2.8], [56, 70, 2]].map(([x, y, r]) => C(x, y, r * 2.2, '#ffe45a', ' opacity=".35" filter="' + c.glowF(1.6) + '"') + C(x, y, r, c.rg([['#fffbe0', 1], ['#ffe45a', 1], ['#e0a020', 1]]), ' stroke="#0c1a18" stroke-width=".8"')).join(''));

  // ---------- The Christmas Road (v176): festive foes, the Loot Grump, the Reindeer Calf and wear for over any gear ----------
  // The rift that leads to the Christmas Road: a glowing tear with a snowy night on the other side.
  ART.xrift = F(c => { const d = 'M82 6 Q96 34 112 44 Q104 58 124 82 Q110 96 116 116 Q98 128 88 156 Q74 134 54 124 Q60 104 42 84 Q58 66 50 48 Q72 36 82 6Z';
    return C(82, 82, 72, '#9a6aff', ' opacity=".35" filter="' + c.glowF(10) + '"') + P(d, c.lg(['#0e1a3a', '#2a4a80', '#6a9ad0'], 0, 0, 0, 1), ' stroke="#d8c0ff" stroke-width="5"') + inClip(c, d, Pn('M30 112 Q60 96 84 108 Q110 98 134 112 V160 H30Z', '#eef6ff') + C(98, 46, 7, '#fff6d0') +
      [[66, 112, 1], [102, 114, 0.8], [84, 106, 0.6]].map(([x, y, k]) => G(Pn('M0 -40 L12 -20 H6 L16 -4 H-16 L-6 -20 H-12Z', '#1c5a3a') + Pn('M0 -40 L5 -31 Q0 -34 -5 -31Z', '#ffffff'), 'translate(' + x + ' ' + y + ') scale(' + k + ')')).join('') + [[74, 40], [90, 66], [62, 72], [104, 78], [80, 86], [70, 56], [94, 32], [78, 134]].map(([x, y]) => C(x, y, 1.9, '#ffffff')).join('')) +
      Pn(d, 'none', ' stroke="#ffffff" stroke-width="1.6"') + [[26, 40, 5], [138, 56, 4], [30, 120, 4], [134, 124, 5], [120, 22, 3.5]].map(([x, y, r]) => L_('M' + (x - r) + ' ' + y + 'h' + 2 * r + 'M' + x + ' ' + (y - r) + 'v' + 2 * r, '#e8dcff', 1.8)).join(''); });
  // The Loot Grump: our own grumpy present thief. Plum skin, striped pyjamas, a droopy nightcap and a sack of gifts.
  const giftBox = (c, x, y, w, h, col, rib, r) => G(P('M' + (-w / 2) + ' ' + (-h / 2) + ' H' + w / 2 + ' V' + h / 2 + ' H' + (-w / 2) + 'Z', c.lg([lit(col, 0.12), col, lit(col, -0.16)]), ' stroke-width="1.8"') +
    Pn('M-2.4 ' + (-h / 2 + 1) + ' H2.4 V' + (h / 2 - 1) + ' H-2.4Z M' + (-w / 2 + 1) + ' -2 H' + (w / 2 - 1) + ' V2 H' + (-w / 2 + 1) + 'Z', rib) +
    P('M0 ' + (-h / 2) + ' q-9 -9 -10 -2 q0 4 10 2 q9 -9 10 -2 q0 4 -10 2Z', rib, ' stroke-width="1.4"'), 'translate(' + x + ' ' + y + ') rotate(' + (r || 0) + ')');
  ART.grump = F(c => {
    const skin = c.lg(['#c59ad8', '#8a5aa8', '#5a3476'], 0.1, 0, 0.9, 1), sack = c.lg(['#d8b98a', '#a07a4a', '#6a4a28'], 0.1, 0, 0.9, 1), pj = c.lg(['#8fd0e8', '#4a94b8', '#2a5f80']), cream = '#f4ecd8', cap = c.lg(['#f0b04a', '#c87a24', '#8a4c14']);
    const top = 'M62 128 Q54 100 70 84 Q88 74 106 84 Q120 100 112 128 Q86 138 62 128Z';
    return [E(80, 152, 56, 6, '#000', ' opacity=".45"'),
      giftBox(c, 34, 46, 20, 18, '#d8423a', '#fff1c0', -14), giftBox(c, 56, 40, 18, 16, '#3a9a5a', '#ffe08a', 12), giftBox(c, 45, 30, 14, 12, '#5a7ad8', '#ffffff', 4),
      P('M18 104 Q8 72 26 54 Q46 46 66 54 Q82 72 74 102 Q66 124 42 124 Q24 122 18 104Z', sack), P('M24 58 Q44 48 68 56 L66 62 Q44 56 26 64Z', sack, ' stroke-width="1.8"'), L_('M30 70 Q38 80 34 100 M56 68 Q60 84 54 104', '#5a3c1e', 1.4, ' opacity=".6"'),
      P('M66 122 L62 144 L82 144 L84 126Z', pj), P('M106 122 L110 144 L90 144 L88 126Z', pj), P('M64 142 Q48 146 48 156 H82 V142Z', cream), P('M108 142 Q124 146 124 156 H90 V142Z', cream), C(54, 147, 3.4, '#d8423a'), C(118, 147, 3.4, '#d8423a'),
      P(top, pj), inClip(c, top, [66, 78, 90, 102, 114].map(x => L_('M' + x + ' 78 Q' + (x - 4) + ' 108 ' + x + ' 138', cream, 4, ' opacity=".85"')).join('')),
      C(88, 98, 2.6, '#f0b04a', ' stroke="' + OUT + '" stroke-width="1"'), C(87, 110, 2.6, '#f0b04a', ' stroke="' + OUT + '" stroke-width="1"'), C(88, 122, 2.6, '#f0b04a', ' stroke="' + OUT + '" stroke-width="1"'),
      P('M70 92 Q56 96 52 82 Q50 72 58 66 L66 74 Q62 84 72 86Z', pj), Eo(60, 66, 6.5, 6, skin, ' stroke-width="2"'),
      P('M106 92 Q120 94 128 104 L122 112 Q112 104 104 104Z', pj), giftBox(c, 136, 104, 24, 22, '#d8423a', '#fff1c0', 8), Eo(125, 109, 6.5, 6, skin, ' stroke-width="2"'),
      P('M74 60 L46 50 L58 66 L70 68Z', skin), P('M118 58 L146 46 L134 64 L122 66Z', skin),
      P('M68 62 Q66 38 96 36 Q126 38 126 62 Q126 84 98 87 Q70 85 68 62Z', skin),
      P('M66 54 Q62 28 92 22 Q118 20 128 50 Q96 38 66 54Z', cap), P('M92 22 Q62 8 38 24 Q30 32 36 42 Q46 32 68 42Z', cap), C(36, 44, 6.5, cream, ' stroke="' + OUT + '" stroke-width="2"'), L_('M66 54 Q96 38 128 50', cream, 6), L_('M78 30 Q98 24 114 34', '#ffe0a0', 1.6, ' opacity=".6"'),
      Eo(88, 62, 7, 5.6, '#fff6c0', ' stroke-width="1.6"'), Eo(111, 62, 7, 5.6, '#fff6c0', ' stroke-width="1.6"'), C(91, 63, 2.8, '#3a1a4a'), C(113, 63, 2.8, '#3a1a4a'),
      L_('M78 54 L96 61 M121 53 L104 61', '#3a1a4a', 4), P('M99 64 Q108 66 107 73 Q100 75 96 70Z', c.lg(['#d8a8e8', '#8a5aa8']), ' stroke-width="1.4"'),
      L_('M84 80 Q98 71 114 79', '#2a0e36', 3), P('M88 77.5 L90 72 L93 75.5Z', '#fff6d8', ' stroke-width="1"'), P('M107 75.6 L109.5 71 L112 77Z', '#fff6d8', ' stroke-width="1"'),
      L_('M20 84 Q18 66 32 60', '#ffffff', 1.6, ' opacity=".35"')].join('');
  });
  const snowMat = c => c.rg([['#ffffff', 1], ['#e6f2fb', 1], ['#a9c6de', 1]], 0.38, 0.3, 0.8);
  ART.snowling = F(c => { const sn = snowMat(c), st = c.lg(['#9a6a3e', '#5a3a20']);
    return [E(80, 153, 46, 5, '#000', ' opacity=".4"'), L_('M46 104 L20 84 M28 90 L18 96 M26 88 L24 76', '#5a3a20', 5), Eo(80, 122, 40, 33, sn), Eo(82, 72, 30, 28, sn),
      L_('M112 104 L138 92', '#5a3a20', 5), Eo(142, 84, 12, 12, sn), P('M56 92 Q82 106 110 92 L112 100 Q82 114 54 100Z', c.lg(['#5ab0e0', '#2a6a9a'])), P('M60 100 L52 124 L64 126 L70 104Z', c.lg(['#5ab0e0', '#2a6a9a'])),
      P('M56 56 Q58 40 84 38 Q108 40 110 58 Q84 48 56 56Z', c.lg(['#5ab0e0', '#2a6a9a'])), C(82, 36, 6, '#ffffff', ' stroke="' + OUT + '" stroke-width="2"'), L_('M56 56 Q84 47 110 58', '#dff2ff', 5),
      C(78, 70, 4.4, '#141824'), C(98, 70, 4.4, '#141824'), C(79.4, 68.6, 1.4, '#ffffff'), C(99.4, 68.6, 1.4, '#ffffff'), L_('M70 61 L83 66 M106 61 L94 66', '#141824', 3), P('M88 74 L118 80 L88 82Z', c.lg(['#ffb35a', '#d8641a'])), L_('M76 88 Q88 82 100 89', '#141824', 2.6),
      C(84, 118, 3.4, '#141824'), C(84, 132, 3.4, '#141824'), L_('M50 112 Q52 98 62 94', '#ffffff', 2.4, ' opacity=".9"')].join(''); });
  ART.snowman = F(c => { const sn = snowMat(c), coat = c.lg(['#3a3f55', '#1c2032']), red = c.lg(['#f0564a', '#a8241e']);
    return [E(80, 153, 62, 6, '#000', ' opacity=".45"'), Eo(80, 116, 56, 40, sn), L_('M34 92 L8 66 M18 76 L6 82 M16 72 L16 60', '#5a3a20', 6), Eo(82, 74, 38, 30, sn), L_('M116 74 L142 56', '#5a3a20', 6),
      G(P('M-3 -34 H3 V46 H-3Z', c.lg(['#9a6a3e', '#5a3a20'])) + P('M-12 -36 H12 L15 -62 H-15Z', c.lg(['#e0b060', '#a87428'])) + L_('M-8 -40 L-9 -60 M0 -40 V-60 M8 -40 L9 -60', '#6a4416', 1.6), 'translate(128 72) rotate(8) scale(.95)'),
      P('M48 88 Q82 106 118 86 L120 96 Q82 116 46 98Z', red), P('M54 98 L46 128 L60 132 L68 104Z', red), L_('M49 120 L63 123 M52 110 L65 113', '#ffd8d0', 2.4), Eo(84, 44, 27, 25, sn),
      P('M54 28 Q84 18 116 30 L116 36 Q84 26 54 35Z', coat), P('M64 27 L66 2 Q86 -4 106 4 L106 30 Q84 22 64 27Z', coat), P('M64.6 20 Q84 14 106 22 L106 30 Q84 22 64 27Z', red, ' stroke-width="1.6"'), Pn('M70 6 L69 18', 'none', ' stroke="#ffffff" stroke-width="2" opacity=".3"'), P('M100 16 q8 -8 14 -4 q-3 8 -14 4Z', '#3a9a5a', ' stroke-width="1.2"'), C(100, 18, 2.6, '#e0342c'),
      C(80, 42, 4, '#141824'), C(100, 42, 4, '#141824'), C(81.4, 40.6, 1.3, '#ffffff'), C(101.4, 40.6, 1.3, '#ffffff'), L_('M72 33 L86 38 M108 33 L95 38', '#141824', 3.6), P('M88 46 L126 52 L88 56Z', c.lg(['#ffb35a', '#d8641a'])),
      ...[[74, 57], [80, 61], [87, 62.5], [94, 61.5], [100, 58]].map(([x, y]) => C(x, y, 2.3, '#141824')), C(84, 112, 4.4, '#141824'), C(84, 128, 4.4, '#141824'),
      L_('M34 114 Q36 94 50 88', '#ffffff', 3, ' opacity=".9"'), P('M32 138 q4 12 8 2 q4 14 9 3 q5 14 10 2', '#dcefff', ' stroke-width="1.4"')].join(''); });
  ART.gingerbread = F(c => { const g = c.lg(['#e0a060', '#b87434', '#7a4418'], 0.1, 0, 0.9, 1), ic = '#fff4e6';
    return [E(80, 153, 44, 5, '#000', ' opacity=".4"'),
      P('M66 112 Q52 126 46 146 Q44 156 58 156 Q70 156 72 146 L82 126 L94 146 Q96 156 108 156 Q122 154 116 144 Q112 126 98 112 Q98 96 104 88 L126 98 Q140 100 141 88 Q140 78 128 76 L104 70 Q112 60 110 46 Q104 22 80 22 Q56 24 54 48 Q54 60 60 70 L36 80 Q22 86 26 96 Q32 106 44 100 L62 90 Q68 98 66 112Z', g),
      L_('M32 88 l5 7 l4 -9 l5 7 M126 82 l4 8 l5 -8 l2 6 M50 142 l6 6 l5 -7 l6 6 M96 144 l6 5 l5 -7 l6 5', ic, 2.6), L_('M60 40 Q62 28 80 27 Q100 28 104 42', ic, 3), P('M104 40 Q112 34 110 46 Q110 58 104 64 Q106 50 104 40Z', '#5a3010', ' stroke-width="1.6"'),
      C(76, 48, 5, ic), C(96, 48, 5, ic), C(78, 49, 2.6, '#2a1206'), C(98, 49, 2.6, '#2a1206'), L_('M66 38 L82 43 M106 39 L92 43', '#5a3010', 3.6), L_('M72 63 l5 -4 l5 4 l5 -4 l5 4 l5 -4', ic, 2.8),
      C(82, 84, 4.6, '#e0342c', ' stroke="' + OUT + '" stroke-width="1.4"'), C(82, 98, 4.6, '#3a9a5a', ' stroke="' + OUT + '" stroke-width="1.4"'), C(82, 112, 4.6, '#f2c14e', ' stroke="' + OUT + '" stroke-width="1.4"'),
      G(P('M-3 26 V-20 Q-3 -34 10 -34 Q22 -33 21 -20 L15 -20 Q15 -28 9 -28 Q3 -27 3 -20 V26Z', '#ffffff', ' stroke-width="2"') + L_('M-2 20 L2 14 M-2 8 L2 2 M-2 -4 L2 -10 M-1 -20 L4 -24 M8 -33 L10 -28 M19 -27 L15 -24', '#e0342c', 3.4), 'translate(134 84) rotate(8)'),
      L_('M60 34 Q56 46 60 60', '#ffe0b0', 1.8, ' opacity=".5"')].join(''); });
  ART.nutcracker = F(c => { const red = c.lg(['#f0564a', '#c02a24', '#7a1614']), wood = c.lg(['#ffe0b8', '#e8b888', '#b07a4c']), blue = c.lg(['#4a6ac0', '#22367a']), gold = c.lg(['#fff1a8', '#f2c14e', '#a8761e']), blk = c.lg(['#4a4e60', '#171a26']);
    return [E(80, 153, 42, 5, '#000', ' opacity=".4"'), P('M62 116 L60 144 H78 L80 116Z', blue), P('M82 116 L84 144 H102 L98 116Z', blue), P('M58 138 H79 V156 H54 Q54 146 58 138Z', blk), P('M83 138 H104 Q112 146 112 156 H83Z', blk),
      P('M56 78 Q80 70 106 78 L104 120 Q80 128 58 120Z', red), P('M56 108 Q80 116 105 108 V116 Q80 124 57 116Z', '#ffffff', ' stroke-width="1.6"'), P('M75 108 H88 V120 H75Z', gold, ' stroke-width="1.6"'), L_('M62 82 L101 108 M101 82 L62 108', '#ffffff', 3.4), ...[86, 96, 104].map(y => C(81, y, 2.6, gold, ' stroke="' + OUT + '" stroke-width="1"')),
      P('M58 80 Q44 86 42 104 L52 110 Q56 98 64 92Z', red), Eo(47, 110, 6.5, 6.5, '#ffffff', ' stroke-width="2"'), P('M102 80 Q118 84 124 96 L116 104 Q108 96 100 94Z', red),
      G(P('M-2.6 0 L-1.6 -58 L0 -66 L1.6 -58 L2.6 0Z', c.lg(['#ffffff', '#b8c4d4'], 0, 0, 1, 0), ' stroke-width="1.8"') + P('M-9 -2 H9 V4 H-9Z', gold, ' stroke-width="1.6"') + P('M-2.4 4 H2.4 V16 H-2.4Z', blk, ' stroke-width="1.6"'), 'translate(122 100) rotate(24)'), Eo(120, 102, 6.5, 6.5, '#ffffff', ' stroke-width="2"'),
      P('M50 76 Q56 66 70 72 L66 82 Q56 80 48 86Z', gold), P('M112 76 Q106 66 92 72 L96 82 Q106 80 114 86Z', gold), P('M60 36 H102 V66 Q100 78 81 80 Q62 78 60 66Z', wood), Pn('M61 38 Q58 60 64 74 L56 70 Q52 50 58 36Z M101 38 Q106 58 98 74 L107 68 Q110 50 104 36Z', '#f4f6fa', ' stroke="' + OUT + '" stroke-width="1.6"'),
      P('M66 60 H98 V72 Q82 76 66 72Z', '#ffffff', ' stroke-width="1.8"'), L_('M74 61 V73 M82 61 V74 M90 61 V73 M66 66.5 H98', '#3a2a20', 1.4), P('M66 57 Q76 50 82 56 Q90 50 100 57 Q90 62 82 59 Q74 62 66 57Z', '#f4f6fa', ' stroke-width="1.4"'),
      C(75, 46, 4.4, '#ffffff', ' stroke="' + OUT + '" stroke-width="1.4"'), C(93, 46, 4.4, '#ffffff', ' stroke="' + OUT + '" stroke-width="1.4"'), C(76.4, 46.4, 2.2, '#1a2440'), C(94.4, 46.4, 2.2, '#1a2440'), L_('M68 39 L80 42 M100 39 L88 42', '#f4f6fa', 3.4), C(68, 54, 3.4, '#f08a7a', ' opacity=".7"'), C(98, 54, 3.4, '#f08a7a', ' opacity=".7"'),
      P('M56 38 L58 6 Q80 0 104 6 L106 38 Q80 30 56 38Z', blk), P('M56.4 30 Q80 22 105.4 30 L106 38 Q80 30 56 38Z', gold, ' stroke-width="1.6"'), P('M81 10 L84 17 L91 18 L86 23 L87 30 L81 26 L75 30 L76 23 L71 18 L78 17Z', gold, ' stroke-width="1.4"'), P('M81 6 Q74 -6 81 -2 Q88 -6 82 6Z', red, ' stroke-width="1.6"')].join(''); });
  ART.giftmimic = F(c => { const g = c.lg(['#5ac07a', '#2a8a4a', '#145a2c']), r = c.lg(['#f0564a', '#a8241e']), dk = '#200a12';
    return [E(80, 153, 50, 5, '#000', ' opacity=".4"'), P('M44 148 l-6 8 h14 l2 -8Z M104 148 l-2 8 h16 l-4 -8Z', r), P('M34 96 H128 L122 150 H40Z', g), P('M72 97 H90 V150 H73Z', r, ' stroke-width="1.6"'),
      P('M34 96 L30 70 L132 58 L128 96Z', dk), Pn('M60 94 Q86 74 104 92 Q112 100 122 112 Q110 118 100 106 Q80 96 60 94Z', '#e8627a', ' stroke="' + OUT + '" stroke-width="2"'),
      P('M35 97 L41 84 L48 97 L55 84 L62 97 L69 85 L76 97 L83 85 L90 97 L97 85 L104 97 L111 84 L118 97 L124 85 L128 97Z', '#fff6e0', ' stroke-width="1.4"'),
      G(P('M-52 0 H52 V-24 H-52Z', g) + P('M-9 0 H9 V-24 H-9Z', r, ' stroke-width="1.6"') + P('M-50 0 L-43 12 L-36 0 L-29 12 L-22 0 L-15 12 L-8 0 L-1 12 L6 0 L13 12 L20 0 L27 12 L34 0 L41 12 L50 0Z', '#fff6e0', ' stroke-width="1.4"') +
        P('M0 -24 Q-32 -52 -36 -32 Q-34 -20 0 -24 Q32 -52 36 -32 Q34 -20 0 -24Z', r) + Eo(0, -25, 7, 6, r, ' stroke-width="2"') + L_('M-28 -32 Q-18 -34 -8 -26 M28 -32 Q18 -34 8 -26', '#7a1614', 1.6), 'translate(80 62) rotate(-8)'),
      eye(c, 62, 54, 5, '#ffe45a'), eye(c, 102, 49, 5, '#ffe45a'), C(63.5, 54, 2, dk), C(103.5, 49, 2, dk)].join(''); });
  const coalBody = (c, d) => c.rg([['#5a566a', 1], ['#2c2a38', 1], ['#12111a', 1]], 0.35, 0.28, 0.85);
  ART.coalimp = F(c => { const b = coalBody(c), h = '#ff8a2a', g = c.glowF(2.4);
    return [E(80, 153, 42, 5, '#000', ' opacity=".45"'), C(82, 96, 56, h, ' opacity=".12" filter="' + c.glowF(10) + '"'), P('M62 128 L56 150 L50 156 H74 L76 132Z', b), P('M98 128 L102 150 L112 156 H88 L86 132Z', b),
      P('M44 92 L30 104 L24 122 L34 126 L42 112 L54 108Z', b), P('M42 84 L52 56 L74 46 L100 48 L118 66 L122 96 L110 126 L82 136 L56 128Z', b), L_('M58 60 L68 78 L60 96 M104 60 L98 78 L112 90 M70 126 L78 112', h, 2.6, ' filter="' + g + '"'), L_('M58 60 L68 78 L60 96 M104 60 L98 78 L112 90 M70 126 L78 112', '#ffd27a', 1.2),
      P('M52 58 L42 34 L62 50Z', b), P('M104 52 L120 30 L114 60Z', b), eye(c, 74, 80, 5.4, h), eye(c, 100, 80, 5.4, h), L_('M64 70 L82 76 M110 70 L93 76', '#0b0a10', 4), P('M66 98 Q86 112 108 96 Q104 116 86 116 Q70 114 66 98Z', '#ff6a1a', ' stroke-width="1.8"'), P('M70 101 L75 108 L80 103.5 L86 110 L92 103 L98 108 L104 99Z', '#ffe8a0', ' stroke-width="1"'),
      P('M112 92 L128 96 L136 108 L128 116 L118 106 L108 106Z', b), P('M124 104 L136 96 L146 102 L146 114 L134 120 L124 114Z', b), L_('M132 104 L138 110 L136 116', h, 1.8), L_('M50 78 L58 62 L72 54', '#a8a4ba', 1.8, ' opacity=".6"')].join(''); });
  ART.coalking = F(c => { const b = coalBody(c), h = '#ff8a2a', g = c.glowF(3), red = c.lg(['#c83a34', '#8a1e1c', '#4e0f10']), fur = c.lg(['#ffffff', '#dfe6f0', '#aab6c8']), tin = c.lg(['#f4f0d8', '#c8a850', '#7a5a1a']);
    const crack = 'M74 96 L92 114 L82 136 M150 92 L140 112 L156 130 M108 168 L118 150 L132 160 M98 62 L104 74 M146 60 L140 72';
    return [E(120, 233, 92, 8, '#000', ' opacity=".5"'), C(120, 120, 96, h, ' opacity=".12" filter="' + c.glowF(14) + '"'),
      P('M64 92 Q18 150 26 230 Q120 244 212 230 Q218 150 176 92Z', red), P('M26 216 Q120 234 213 216 L213 232 Q120 246 26 232Z', fur), L_('M50 130 Q40 170 44 214 M190 130 Q200 170 196 214', '#4e0f10', 2, ' opacity=".7"'), G(P('M0 0 H14 V20 Q26 22 26 30 H0Z', c.lg(['#5ac07a', '#2a8a4a']), ' stroke-width="1.6"') + P('M-2 -4 H16 V4 H-2Z', fur, ' stroke-width="1.4"'), 'translate(44 150) rotate(8)'),
      P('M84 192 L76 222 L66 234 H112 L114 196Z', b), P('M130 196 L132 234 H180 L168 222 L160 192Z', b),
      P('M58 116 L72 86 L104 74 L144 74 L174 90 L184 126 L172 172 L128 200 L90 194 L64 164Z', b),
      P('M66 98 L40 116 L28 148 L42 160 L56 144 L70 132Z', b), P('M174 98 L200 108 L216 128 L206 142 L190 134 L174 134Z', b),
      P('M54 96 Q120 56 188 96 Q194 112 180 114 Q120 82 62 114 Q48 110 54 96Z', fur), ...[[80, 96], [104, 86], [136, 86], [162, 96]].map(([x, y]) => P('M' + x + ' ' + y + ' q3 5 0 9 q-3 -4 0 -9Z', '#1a1822', ' stroke-width="0"')),
      P('M80 62 L88 34 L112 22 L142 26 L160 46 L158 74 L138 92 L104 92 L86 80Z', b), L_(crack, h, 4, ' filter="' + g + '"'), L_(crack, '#ffd27a', 1.6),
      eye(c, 110, 58, 6.4, h), eye(c, 142, 58, 6.4, h), L_('M96 45 L120 53 M156 45 L134 53', '#07060a', 5.5), P('M104 74 Q126 86 150 72 Q144 90 126 90 Q108 88 104 74Z', '#ff6a1a', ' stroke-width="2"'), P('M108 77 L114 84 L120 79.5 L127 86 L134 79.5 L140 84 L146 75Z', '#ffe8a0', ' stroke-width="1.1"'),
      P('M84 38 L76 6 L96 20 L106 -2 L122 16 L138 -2 L146 18 L166 8 L158 38 Q122 24 84 38Z', tin), L_('M86 34 Q122 20 156 34', '#7a5a1a', 2), C(122, 22, 4.4, '#e0342c', ' stroke="' + OUT + '" stroke-width="1.6"'), C(98, 27, 3, '#3a9a5a', ' stroke="' + OUT + '" stroke-width="1.4"'), C(145, 27, 3, '#3a9a5a', ' stroke="' + OUT + '" stroke-width="1.4"'),
      G(P('M-5 74 V-40 Q-5 -66 18 -66 Q42 -64 40 -40 L30 -40 Q30 -55 18 -55 Q6 -54 6 -40 V74Z', '#ffffff') + L_('M-3 66 L4 56 M-3 46 L4 36 M-3 26 L4 16 M-3 6 L4 -4 M-3 -14 L4 -24 M-2 -40 L6 -44 M8 -62 L12 -55 M26 -64 L25 -55 M38 -52 L31 -48', '#d8322a', 6), 'translate(202 138) rotate(2) scale(.85)'), Eo(202, 134, 13, 12, b), L_('M194 130 H210 M195 137 H209', '#0b0a10', 1.6),
      L_('M66 116 L78 92 L104 80', '#b8b4ca', 2, ' opacity=".5"')].join(''); }, 240, 240);
  ART.pet_deer = PF(c => { const fur = c.lg(['#d8a066', '#b0743c', '#7a4a22'], 0.1, 0, 0.9, 1), cr = '#f8ead0', horn = c.lg(['#a87848', '#6a4422']);
    return [E(50, 96, 30, 3.4, '#000', ' opacity=".4"'), ...[[28, 74], [38, 76], [58, 76], [68, 74]].map(([x, y]) => P('M' + x + ' ' + y + ' h8 l-1 16 h-6Z', fur, ' stroke-width="1.8"') + P('M' + (x + 0.6) + ' 89 h7 l.6 7 h-8.2Z', '#3a2416', ' stroke-width="1.4"')).join(''),
      P('M20 62 Q12 56 14 48 Q22 48 26 56Z', cr, ' stroke-width="1.6"'), P('M20 66 Q22 50 44 50 L66 52 Q80 56 78 72 Q74 84 50 84 Q22 84 20 66Z', fur), C(34, 60, 2, cr), C(44, 57, 2, cr), C(38, 68, 1.8, cr), Pn('M60 80 Q74 78 74 62 Q64 60 58 68Z', cr, ' opacity=".8"'),
      P('M50 24 L44 8 L38 6 M46 14 L38 16', 'none', ' stroke="#6a4422" stroke-width="4"'), P('M72 22 L78 6 L85 5 M76 13 L85 14', 'none', ' stroke="#6a4422" stroke-width="4"'), P('M46 30 Q30 22 28 32 Q32 42 46 40Z', fur, ' stroke-width="1.8"'), P('M78 30 Q92 20 96 30 Q92 40 80 40Z', fur, ' stroke-width="1.8"'),
      P('M44 34 Q46 20 62 20 Q80 20 82 36 Q90 44 88 52 Q82 62 66 60 Q44 58 44 34Z', fur), P('M66 46 Q84 40 88 50 Q84 61 70 60 Q62 54 66 46Z', cr, ' stroke-width="1.4"'), petEye(c, 56, 38, 5.6, '#6a3a1a'), petEye(c, 75, 37, 5.6, '#6a3a1a'),
      C(82, 47, 8, '#ff5a4a', ' opacity=".35" filter="' + c.glowF(2.4) + '"'), Eo(82, 47, 4.6, 4, c.rg([['#ff9a8a', 1], ['#e0342c', 1], ['#a01a16', 1]], 0.4, 0.3, 0.7), ' stroke-width="1.4"'), L_('M72 56 Q78 58 82 55', '#5a2e14', 1.6),
      P('M46 56 Q60 66 78 60 L78 66 Q60 72 44 62Z', c.lg(['#f0564a', '#a8241e']), ' stroke-width="1.6"'), C(62, 69, 4.4, c.lg(['#fff1a8', '#f2c14e', '#a8761e']), ' stroke="' + OUT + '" stroke-width="1.4"'), L_('M59.5 70 H64.5', '#5a3a10', 1.1)].join(''); });
  ART.egg_deer = EGG('#c8322c', c => L_('M3 38 Q35 52 67 38', '#ffffff', 5) + L_('M4 60 Q35 74 66 60', '#ffffff', 5) + [[18, 24], [48, 22], [34, 32]].map(([x, y]) => L_('M' + (x - 4) + ' ' + y + ' h8 M' + x + ' ' + (y - 4) + ' v8 M' + (x - 3) + ' ' + (y - 3) + ' l6 6 M' + (x + 3) + ' ' + (y - 3) + ' l-6 6', '#fff0e6', 1.3)).join('') +
    [14, 26, 38, 50].map((x, i) => C(x + 4, 54 + (i % 3 ? 3 : 1), 3.2, ['#f2c14e', '#5ac07a', '#6ab8f0', '#f2c14e'][i], ' stroke="#0b0d14" stroke-width="1"')).join('') + C(35, 78, 5, '#f2c14e', ' stroke="#0b0d14" stroke-width="1.4"') + L_('M32 79 H38', '#5a3a10', 1.2));

  // Festive wear, drawn over (or behind) a hero in any outfit. head: [x, brim y, scale, top of head]; neck: [x, y, scale].
  const WEAR_AT = { tank: [59, 27, 1, 12, 59, 68], paladin: [59, 25, 0.95, 10, 59, 68], ranger: [60, 34.6, 1.1, 18.5, 60, 73.5], bard: [60, 31.8, 1, 15.6, 59, 73.5], healer: [59, 31, 1.12, 14, 59, 71], rogue: [61, 30, 1.18, 12, 61, 70], mage: [59.4, 38, 0.92, 30, 59, 72], necro: [59, 30, 1.18, 10, 59, 72] };
  const bell = (c, x, y, r) => Eo(x, y, r, r, c.rg([['#fff6c8', 1], ['#f2c14e', 1], ['#a8761e', 1]], 0.35, 0.3, 0.8), ' stroke-width="1.3"') + L_('M' + (x - r * 0.6) + ' ' + (y + r * 0.25) + ' H' + (x + r * 0.6), '#5a3a10', 1.1);
  const star5 = (r, q) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * (q || 0.45) : r; d += (i ? 'L' : 'M') + (Math.cos(a) * k).toFixed(1) + ' ' + (Math.sin(a) * k).toFixed(1); } return d + 'Z'; };
  const furM = c => c.lg(['#ffffff', '#eef2f8', '#b4c0d0'], 0, 0, 0, 1), redM = c => c.lg(['#f4584c', '#c82a24', '#8a1816']);
  const WEAR = {
    santa: { at: 'head', hat: 1, d: c => P('M-18 -3 Q-17 -22 0 -25 Q-20 -28 -29 -12 L-25 -8 Q-21 -13 -18 -3 Q0 -10 18 -3 Q17 -20 0 -25Z', redM(c)) + L_('M4 -20 Q12 -16 14 -9', '#ffb0a4', 1.6, ' opacity=".7"') + P('M-20 -4 Q0 -13 20 -4 Q23 0 20 4 Q0 -4 -20 4 Q-23 0 -20 -4Z', furM(c), ' stroke-width="2"') + C(-28, -8, 5, '#ffffff', ' stroke="' + OUT + '" stroke-width="1.8"') },
    elf: { at: 'head', hat: 1, d: c => { const gr = c.lg(['#6ad08a', '#2f9a52', '#1a6232']); return P('M-18 -2 Q-16 -18 -4 -23 Q-12 -27 -26 -21 Q-10 -30 6 -24 Q17 -17 18 -2 Q0 -9 -18 -2Z', gr) + P('M-20 -5 L20 -5 L20 1 L14 8 L8 0 L2 7 L-4 -1 L-9 7 L-14 0 L-20 7Z', redM(c), ' stroke-width="1.8"') + bell(c, -27, -20, 3.8); } },
    antlers: { at: 'head', d: c => { const a = s => L_('M' + 9 * s + ' -6 Q' + 13 * s + ' -16 ' + 21 * s + ' -21 M' + 14 * s + ' -15 L' + 11 * s + ' -23 M' + 18 * s + ' -19 L' + 27 * s + ' -15', OUT, 7) + L_('M' + 9 * s + ' -6 Q' + 13 * s + ' -16 ' + 21 * s + ' -21 M' + 14 * s + ' -15 L' + 11 * s + ' -23 M' + 18 * s + ' -19 L' + 27 * s + ' -15', '#b07c48', 3.6) + P('M' + 13 * s + ' -4 Q' + 25 * s + ' -10 ' + 27 * s + ' -3 Q' + 23 * s + ' 4 ' + 15 * s + ' 1Z', c.lg(['#d8a066', '#8a5a2c']), ' stroke-width="1.8"');
      return a(-1) + a(1) + L_('M-17 0 Q0 -13 17 0', OUT, 6) + L_('M-17 0 Q0 -13 17 0', '#d8322a', 3.2) + bell(c, 0, -5, 3.4); } },
    holly: { at: 'head', d: c => { const gr = c.lg(['#5ac07a', '#2a8a4a', '#145a2c']), lf = (x, y, r) => G(P('M-7 0 Q-5 -4 -3 -3 Q-1 -6 1 -3 Q4 -5 7 0 Q4 4 1 3 Q-1 6 -3 3 Q-5 4 -7 0Z', gr, ' stroke-width="1.5"') + L_('M-5 0 H5', '#a8e8b8', 0.8), 'translate(' + x + ' ' + y + ') rotate(' + r + ')'); return lf(-18, 0, -60) + lf(18, 0, 60) + lf(-13, -5, -30) + lf(13, -5, 30) + lf(-5, -8, -14) + lf(6, -8, 14) + [[-2, -6], [2.6, -9], [3, -4.6], [-16, -4], [16, -4]].map(([x, y]) => C(x, y, 2.5, '#e0342c', ' stroke="' + OUT + '" stroke-width="1"')).join(''); } },
    halo: { at: 'top', d: c => C(0, 0, 15, c.rg([['#fff3b0', 0.9], ['#ffd45a', 0.35], ['#ffd45a', 0]])) + P(star5(11), c.lg(['#fffbe0', '#f8d050', '#c8881a']), ' stroke-width="1.8"') + Pn('M0 -11 L0 0 L2.9 -4Z M0 0 L-10.4 -3.4 L-4.7 1.5Z M0 0 L6.5 8.9 L4.7 1.5Z', '#ffffff', ' opacity=".45"') },
    scarf: { at: 'neck', d: c => { const t = 'M-15 -1 L-21 30 L-9 32 L-5 3Z', w = 'M-20 -6 Q0 4 20 -6 Q23 0 20 5 Q0 14 -20 5 Q-23 0 -20 -6Z'; return P(t, '#fff6ee') + inClip(c, t, L_('M-24 10 L-2 14 M-25 20 L-4 24 M-26 29 L-6 33', '#d8322a', 5)) + P(t, 'none') + L_('M-20 31 v4 M-16.5 31.5 v4 M-13 32 v4', '#d8322a', 1.6) + P(w, '#fff6ee') + inClip(c, w, L_('M-16 -8 L-19 8 M-7 -6 L-9 13 M3 -5 L1 14 M13 -7 L12 13', '#d8322a', 5)) + P(w, 'none'); } },
    bells: { at: 'neck', d: c => P('M-19 -5 Q0 6 19 -5 L20 0 Q0 12 -20 0Z', redM(c), ' stroke-width="1.8"') + bell(c, -12, 6, 4) + bell(c, 0, 10, 4.8) + bell(c, 12, 6, 4) },
    lights: { at: 'neck', d: c => { const cols = ['#ff5a4a', '#ffd45a', '#5ae08a', '#5ab8ff', '#ff8ad8'], pts = [[-17, 2], [-8, 9], [2, 12], [12, 8], [19, 0], [-16, 26], [-5, 33], [8, 33], [18, 25]]; return L_('M-20 -4 Q0 22 21 -5 M-19 14 Q0 44 21 13', '#1c4a2c', 2) + pts.map(([x, y], i) => C(x, y + 2, 6, cols[i % 5], ' opacity=".4" filter="' + c.glowF(2) + '"') + E(x, y + 2.4, 2.5, 3.3, cols[i % 5], ' stroke="' + OUT + '" stroke-width="1"') + C(x - 0.7, y + 1.2, 0.8, '#ffffff')).join(''); } },
    sack: { at: 'back', d: c => giftBox(c, 20, 60, 18, 16, '#3a8ad8', '#ffffff', -12) + giftBox(c, 36, 54, 16, 14, '#3a9a5a', '#ffe08a', 10) + P('M6 112 Q-2 84 12 70 Q28 62 46 68 Q58 84 54 112 Q46 130 28 130 Q12 128 6 112Z', redM(c)) + P('M10 72 Q28 62 48 69 L46 75 Q28 69 12 78Z', furM(c), ' stroke-width="1.8"') + L_('M18 84 Q22 98 18 114', '#7a1614', 1.6, ' opacity=".6"') },
    cape: { at: 'back', d: c => P('M40 66 Q14 104 12 150 Q60 162 108 150 Q104 104 80 66Z', redM(c)) + L_('M30 100 Q22 126 24 148 M90 100 Q98 126 96 148', '#6a1210', 2, ' opacity=".6"') + P('M11 145 Q60 158 109 145 L110 153 Q60 166 10 153Z', furM(c), ' stroke-width="1.8"'), front: c => P('M39 66 Q60 78 80 66 Q86 71 80 76 Q60 87 39 76 Q33 71 39 66Z', furM(c), ' stroke-width="1.8"') + bell(c, 60, 80, 3.6) },
    wings: { at: 'back', d: c => { const w = c.lg(['#ffffff', '#dcf0ff', '#9cc8ea']), one = P('M56 74 Q30 40 4 44 Q0 54 6 62 Q0 68 5 77 Q1 85 8 92 Q6 101 16 105 Q18 114 30 112 Q50 108 58 96Z', w) + L_('M10 60 Q28 60 48 78 M10 76 Q28 74 48 84 M13 91 Q30 88 50 90 M22 104 Q36 98 52 96', '#7ab0d8', 1.4); return C(60, 80, 56, '#cfeaff', ' opacity=".16" filter="' + c.glowF(6) + '"') + one + G(one, 'translate(119 0) scale(-1 1)') + [[8, 38], [112, 38], [2, 98], [118, 98]].map(([x, y]) => L_('M' + (x - 3) + ' ' + y + ' h6 M' + x + ' ' + (y - 3) + ' v6', '#e8f8ff', 1.2)).join(''); } },
  };
  Object.assign(WEAR, {
    snowhead: { at: 'head', hat: 1, d: c => Eo(1, 10, 21, 20, snowMat(c)) + L_('M-6 -9 L-10 -20 M-8 -15 L-14 -17 M5 -10 L8 -21 M7 -16 L13 -18', OUT, 4.4) + L_('M-6 -9 L-10 -20 M-8 -15 L-14 -17 M5 -10 L8 -21 M7 -16 L13 -18', '#8a5c34', 2.2) + C(-3, 5, 2.9, '#141824') + C(11, 5, 2.9, '#141824') + C(-2.2, 4, 0.9, '#ffffff') + C(11.8, 4, 0.9, '#ffffff') + P('M4 9 L24 13 L4 15Z', c.lg(['#ffb35a', '#d8641a']), ' stroke-width="1.6"') + [[-6, 18], [-1, 21.5], [5, 22.5], [11, 20.5]].map(([x, y]) => C(x, y, 1.6, '#141824')).join('') },
    gold: { at: 'head', hat: 1, d: c => { const g = c.lg(['#fff6c0', '#f5c842', '#a8701a']); return C(0, -10, 26, c.rg([['#ffe88a', 0.5], ['#ffd45a', 0.15], ['#ffd45a', 0]])) + P('M-18 -3 Q-17 -22 0 -25 Q-20 -28 -29 -12 L-25 -8 Q-21 -13 -18 -3 Q0 -10 18 -3 Q17 -20 0 -25Z', g) + L_('M4 -20 Q12 -16 14 -9', '#ffffff', 1.8, ' opacity=".8"') + P('M-20 -4 Q0 -13 20 -4 Q23 0 20 4 Q0 -4 -20 4 Q-23 0 -20 -4Z', furM(c), ' stroke-width="2"') + G(P(star5(6), g, ' stroke-width="1.4"'), 'translate(-28 -8)') + L_('M8 -22 v5 M5.5 -19.5 h5', '#ffffff', 1.1); } },
    candles: { at: 'head', d: c => { const cn = (x, y) => C(x, y - 13, 6, '#ffd45a', ' opacity=".4" filter="' + c.glowF(2) + '"') + P('M' + (x - 2.2) + ' ' + y + ' V' + (y - 9) + ' H' + (x + 2.2) + ' V' + y + 'Z', '#fff8ea', ' stroke-width="1.3"') + P('M' + x + ' ' + (y - 16) + ' q3.4 4.4 0 6.6 q-3.4 -2.2 0 -6.6Z', '#ffb52a', ' stroke="#d8641a" stroke-width=".8"'); return cn(-13, -2) + cn(-5, -5) + cn(5, -5) + cn(13, -2) + L_('M-18 1 Q0 -11 18 1', OUT, 7) + L_('M-18 1 Q0 -11 18 1', '#2f9a52', 4.2) + [[-11, -2.6], [0, -5], [11, -2.6]].map(([x, y]) => C(x, y, 2, '#e0342c')).join(''); } },
    horns: { at: 'head', d: c => { const b = coalBody(c), h = s => P('M' + 7 * s + ' -6 Q' + 9 * s + ' -18 ' + 21 * s + ' -22 Q' + 23 * s + ' -8 ' + 15 * s + ' -1Z', b, ' stroke-width="2"') + L_('M' + 12 * s + ' -8 L' + 15 * s + ' -12 L' + 14 * s + ' -15 L' + 18 * s + ' -18', '#ff8a2a', 1.6); return C(0, -12, 20, '#ff8a2a', ' opacity=".18" filter="' + c.glowF(4) + '"') + h(-1) + h(1) + L_('M-17 1 Q0 -12 17 1', OUT, 5.4) + L_('M-17 1 Q0 -12 17 1', '#4a4658', 2.8); } },
    nose: { at: 'face', d: c => C(0, 0, 9, '#ff4a3a', ' opacity=".5" filter="' + c.glowF(2.6) + '"') + Eo(0, 0, 4.4, 4.2, c.rg([['#ffb0a4', 1], ['#f03a30', 1], ['#a8181a', 1]], 0.35, 0.3, 0.75), ' stroke-width="1.3"') + C(-1.4, -1.4, 1.1, '#ffffff') },
    ginger: { at: 'back', d: c => { const g = c.lg(['#e0a060', '#b87434', '#7a4418']); return G(P('M0 -40 L34 -14 L30 34 Q0 52 -30 34 L-34 -14Z', g) + L_('M-29 -11 L0 -33 L29 -11 M-26 30 Q0 45 26 30', '#fff4e6', 3) + L_('M-29 -9 l4 6 l-5 6 l5 6 l-4 6 l5 6 l-3 6 M29 -9 l-4 6 l5 6 l-5 6 l4 6 l-5 6 l3 6', '#fff4e6', 2.2) + C(-24, -20, 3.4, '#e0342c', ' stroke="' + OUT + '" stroke-width="1"') + C(24, -20, 3.4, '#3a9a5a', ' stroke="' + OUT + '" stroke-width="1"') + C(0, -34, 3.6, '#f2c14e', ' stroke="' + OUT + '" stroke-width="1"'), 'translate(48 92) rotate(-14) scale(1.2)'); } },
    // Season 2's track: a waxed yellow cloak with a turned-down hood and a brass clasp.
    oilskin: { at: 'back', d: c => { const k = c.lg(['#f2c14e', '#c98a1e', '#7a4c0e'], 0.1, 0, 0.9, 1); return P('M40 66 Q14 104 12 150 Q32 160 46 153 Q60 163 76 153 Q92 160 108 150 Q104 104 80 66Z', k) + L_('M32 98 Q22 126 22 150 M88 98 Q98 126 98 150 M60 90 Q58 126 60 155', '#6a420c', 2, ' opacity=".55"') + L_('M38 84 Q28 106 26 128', '#fff0b8', 2.4, ' opacity=".7"') + L_('M15 143 Q32 153 46 146 Q60 156 76 146 Q92 153 106 143', '#fff0b8', 1.8, ' opacity=".8"'); }, front: c => P('M36 66 Q60 82 83 66 Q91 72 83 79 Q60 94 36 79 Q29 72 36 66Z', c.lg(['#f2c14e', '#b87a18']), ' stroke-width="1.8"') + L_('M39 71 Q60 86 81 71', '#fff0b8', 1.5, ' opacity=".8"') + Eo(60, 84, 4.4, 4.4, c.rg([['#fff6c8', 1], ['#d8a030', 1], ['#7a4c0e', 1]], 0.35, 0.3, 0.75), ' stroke-width="1.4"') },
  });
  const NOSE_AT = { tank: [64, 42], paladin: [63, 41], ranger: [61.9, 54], bard: [61, 52], healer: [61, 47], rogue: [63, 45], mage: [59.5, 55], necro: [60, 53] };
  ART.pet_snow = PF(c => { const sn = snowMat(c), bl = c.lg(['#5ab0e0', '#2a6a9a']); return [E(50, 96, 28, 3.4, '#000', ' opacity=".4"'), P('M22 74 Q8 70 10 56 Q18 58 28 66Z', sn, ' stroke-width="1.8"'), Eo(48, 76, 29, 19, sn), Eo(34, 92, 7, 5, sn, ' stroke-width="1.8"'), Eo(62, 92, 7, 5, sn, ' stroke-width="1.8"'),
    P('M36 34 Q24 26 24 44 Q28 54 40 48Z', sn, ' stroke-width="2"'), P('M76 32 Q90 26 88 44 Q82 54 72 46Z', sn, ' stroke-width="2"'), Eo(57, 44, 25, 22, sn), P('M38 60 Q58 70 78 58 L79 65 Q58 77 37 67Z', bl, ' stroke-width="1.8"'), P('M42 66 L37 82 L46 84 L50 69Z', bl, ' stroke-width="1.8"'),
    P('M36 30 Q38 16 57 15 Q76 16 77 30 Q56 22 36 30Z', bl, ' stroke-width="2"'), C(57, 13, 4.6, '#ffffff', ' stroke="' + OUT + '" stroke-width="1.6"'), petEye(c, 50, 42, 5.6, '#2a5a8a'), petEye(c, 70, 42, 5.6, '#2a5a8a'), P('M59 48 L74 52 L59 54Z', c.lg(['#ffb35a', '#d8641a']), ' stroke-width="1.4"'), L_('M52 58 Q58 62 65 58', '#141824', 1.6), C(46, 78, 2, '#141824'), C(56, 80, 2, '#141824')].join(''); });
  ART.egg_snow = EGG('#9cc8ea', c => [[18, 26, 6], [48, 24, 5], [34, 46, 7], [14, 62, 5], [54, 60, 6], [34, 74, 4.5]].map(([x, y, r]) => L_('M' + (x - r) + ' ' + y + ' h' + 2 * r + ' M' + (x - r / 2) + ' ' + (y - r * 0.87) + ' l' + r + ' ' + r * 1.74 + ' M' + (x + r / 2) + ' ' + (y - r * 0.87) + ' l' + -r + ' ' + r * 1.74, '#ffffff', 1.8)).join(''));
  // Season 2: the Meltwater Otter and its egg.
  ART.pet_otter = PF(c => { const f = c.lg(['#a8754a', '#7a4c2c', '#4a2a16'], 0.1, 0, 0.9, 1), cr = '#f2e0c4'; return [E(50, 96, 27, 3.4, '#000', ' opacity=".4"'), P('M36 88 Q12 96 5 78 Q3 68 11 68 Q18 80 38 74Z', f, ' stroke-width="1.8"'), P('M31 92 Q26 66 40 54 H66 Q78 68 72 92 Q52 98 31 92Z', f), Eo(53, 77, 13.5, 16, cr, ' stroke-width="0"'), Eo(38, 93, 8, 4.6, f, ' stroke-width="1.8"'), Eo(66, 93, 8, 4.6, f, ' stroke-width="1.8"'),
    Eo(34, 26, 5.6, 5.6, f, ' stroke-width="1.8"'), Eo(77, 26, 5.6, 5.6, f, ' stroke-width="1.8"'), Eo(56, 38, 26, 21, f), Eo(58, 48, 16, 10.5, cr, ' stroke-width="0"'), petEye(c, 45, 36, 5.2, '#3a2416'), petEye(c, 70, 36, 5.2, '#3a2416'), P('M52.5 42.6 Q58 39.6 63.5 42.6 Q62 48.6 58 48.6 Q54 48.6 52.5 42.6Z', '#2a1a14', ' stroke-width="1"'), L_('M58 48 V51 Q53 55.6 49 52 M58 51 Q63 55.6 67 52', '#4a2a16', 1.5), L_('M43 47 L31 45 M43 50 L32 52 M73 47 L85 45 M73 50 L84 52', '#f2e0c4', 1.2, ' opacity=".8"'),
    P('M43 74 Q53 64 64 74 Q66 83 54 85 Q42 83 43 74Z', c.lg(['#dff6ff', '#8accea', '#3a7ab0']), ' stroke-width="1.6"'), L_('M53.6 84 L48 73 M53.6 84 V70 M53.6 84 L59.6 73', '#2a5a8a', 1.1), Eo(41, 79, 5, 4.2, f, ' stroke-width="1.6"'), Eo(66, 79, 5, 4.2, f, ' stroke-width="1.6"')].join(''); });
  ART.egg_otter = EGG('#3a9ab8', c => [18, 38, 58, 78].map((y, i) => L_('M' + (i % 2 ? 0 : 4) + ' ' + y + ' q8 -7 16 0 t16 0 t16 0 t16 0', i % 2 ? '#dff6ff' : '#8ad8f0', 3.4)).join('') + [[22, 28, 2.6], [46, 48, 3.2], [26, 68, 2.4]].map(([x, y, r]) => C(x, y, r, '#ffffff', ' opacity=".8"')).join(''));
  // [behind, in front] for a hero wearing these ids.
  function festive(name, ids, c) {
    const a = WEAR_AT[name], out = ['', '']; if (!a) return out;
    for (const id of ids) { const w = WEAR[id]; if (!w) continue;
      if (w.at === 'back') { out[0] += w.d(c); if (w.front) out[1] = G(w.front(c), 'translate(0 ' + (a[5] - 70) + ')') + out[1]; }
      else out[1] += w.at === 'head' ? G(w.d(c), 'translate(' + a[0] + ' ' + a[1] + ') scale(' + a[2] + ')') : w.at === 'face' ? G(w.d(c), 'translate(' + NOSE_AT[name].join(' ') + ')') : w.at === 'top' ? G(w.d(c), 'translate(' + a[0] + ' ' + a[3] + ')') : G(w.d(c), 'translate(' + a[4] + ' ' + a[5] + ')'); }
    return out;
  }

  // hue: a number, or 'hue~outfit~overlay' (creatures) or 'hue~outfit~wear+wear' (heroes, festive wear).
  function svgOf(name, hue) {
    const a = ART[name]; if (!a) return null;
    const sp = String(hue || 0).split('~'), o = OUTFITS[sp[1]];
    const c = new Ctx(o ? 0 : +sp[0] || 0); c.lant = sp[1];
    const wear = sp[2] && WEAR_AT[name] ? sp[2].split('+').filter(w => WEAR[w]) : []; c.nohat = wear.some(w => WEAR[w].at === 'head' || WEAR[w].at === 'top');
    let inner = '<defs>' + c.defs.join('') + '</defs>', body = a.draw(c);
    if (sp[2] && OVL[sp[2]] && ANCH[name]) body += OVL[sp[2]](c, ANCH[name]);
    inner = '<defs>' + c.defs.join('') + '</defs>' + body;
    if (o) {
      inner = recolor(inner, o);
      if (o.aura && a.w === 120) { const c2 = new Ctx(0), au = aura(o.aura, c2); inner = '<defs>' + c2.defs.join('') + '</defs>' + au[0] + inner + au[1]; }
    }
    if (wear.length) { const c3 = new Ctx(0), fw = festive(name, wear, c3); inner = '<defs>' + c3.defs.join('') + '</defs>' + fw[0] + inner + fw[1]; }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + a.w + ' ' + a.h + '" width="' + a.w * 4 + '" height="' + a.h * 4 + '">' + inner + '</svg>';
  }
  const imgs = {}, pend = {};
  let waiting = 0;
  function load(name, hue) {
    const k = name + '|' + (hue || 0);
    if (imgs[k] || pend[k] || !ART[name] || typeof Image === 'undefined') return;
    const im = new Image(); pend[k] = 1; waiting++;
    im.onload = () => { imgs[k] = im; delete pend[k]; if (--waiting === 0) setTimeout(() => { try { root.dispatchEvent(new Event('lhsprites')); } catch (e) {} }, 0); };
    im.onerror = () => { delete pend[k]; waiting--; };
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgOf(name, hue));
  }
  const pxRender = PX.render;
  // Same footprint as the pixel sprite (grid units x scale), so the game's layout code is unchanged.
  function render(name, scale, hue) {
    const a = ART[name]; if (!a) return pxRender(name, scale, +String(hue || 0).split('~')[0] || 0);
    const k = name + '|' + (hue || 0), im = imgs[k];
    if (!im) {
      load(name, hue);
      const pc = pxRender(name, scale, +String(hue || 0).split('~')[0] || 0); if (pc) return pc;
      const e = document.createElement('canvas'); e.width = Math.max(1, Math.round(a.w / 10 * scale)); e.height = Math.max(1, Math.round(a.h / 10 * scale)); return e;
    }
    const gw = a.w / 10 * (a.unit || 1), gh = a.h / 10 * (a.unit || 1);
    const cv = document.createElement('canvas'); cv.width = Math.round(gw * scale); cv.height = Math.round(gh * scale);
    const x = cv.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(im, 0, 0, cv.width, cv.height); cv.vector = true;
    return cv;
  }
  const urlCache = {};
  function spriteURL(name, scale, hue) {
    const k = name + scale + '|' + (hue || 0);
    if (urlCache[k]) return urlCache[k];
    const c = render(name, scale * 3, hue); if (!c) return '';
    if (c.vector) urlCache[k] = c.toDataURL();
    return c.toDataURL();
  }
  for (const n in ART) load(n, 0);

  // ---------- Item icons v2 (v117, John: "make the art a little better... hard to tell what items are") ----------
  // Detailed outlined vector icons per item type. The type comes from the item (it.ty, see core ITYPES); older callers
  // that pass no type get the class default. The rarity colour tints the gem and glow.
  const ICON2 = (function () {
  const K = '#120d0a';
  const P = (d, f, w) => `<path d="${d}" fill="${f}" stroke="${K}" stroke-width="${w || 2.2}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const Pn = (d, f, x) => `<path d="${d}" fill="${f}"${x || ''}/>`;
  const L = (d, c, w, x) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w || 1.2}" stroke-linecap="round"${x || ''}/>`;
  const C = (x, y, r, f, w) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${w === 0 ? '' : ` stroke="${K}" stroke-width="${w || 2}"`}/>`;
  let gid = 0;
  function defs(r) {
    const id = 'g' + (++gid);
    return { id, d: `<defs>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7fa"/><stop offset=".45" stop-color="#b9c4cf"/><stop offset="1" stop-color="#5d6b7a"/></linearGradient>
      <linearGradient id="${id}w" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b07a44"/><stop offset=".5" stop-color="#8a5a2e"/><stop offset="1" stop-color="#4e3018"/></linearGradient>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".5" stop-color="#f5c242"/><stop offset="1" stop-color="#a87418"/></linearGradient>
      <radialGradient id="${id}r" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="${r}"/><stop offset="1" stop-color="${shade(r)}"/></radialGradient>
      <radialGradient id="${id}h"><stop offset="0" stop-color="${r}" stop-opacity=".55"/><stop offset="1" stop-color="${r}" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9824e"/><stop offset="1" stop-color="#5a3a1e"/></linearGradient>
      <linearGradient id="${id}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="CLOTHL"/><stop offset="1" stop-color="CLOTHD"/></linearGradient>
    </defs>` };
  }
  function shade(h) { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.round(v * 0.45)); return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join(''); }
  const steel = g => `url(#${g}s)`, wood = g => `url(#${g}w)`, gold = g => `url(#${g}g)`, gem = g => `url(#${g}r)`, halo = g => `url(#${g}h)`, leather = g => `url(#${g}l)`, cloth = g => `url(#${g}c)`;
  const diag = s => `<g transform="rotate(45 32 32)">${s}</g>`;
  const ART = {
    sword: g => diag(P('M32 3 L36.5 10 V40 H27.5 V10Z', steel(g)) + L('M32 9 V38', '#ffffff', 1.1, ' opacity=".8"') + L('M33.6 11 V38', '#5d6b7a', .8) +
      P('M20 40 H44 Q45 44 41 44 H23 Q19 44 20 40Z', gold(g)) + P('M29.5 44 H34.5 V55 H29.5Z', leather(g)) + L('M29.5 47 L34.5 49 M29.5 50 L34.5 52', '#2a1a0c', 1) + C(32, 58, 3.6, gem(g))),
    dagger: g => diag(P('M32 12 Q37 18 36 26 L36 40 H28 L28 26 Q27 18 32 12Z', steel(g)) + L('M31 17 Q30 28 31 38', '#ffffff', 1.1, ' opacity=".8"') +
      P('M22 40 Q32 36 42 40 Q42 44 38 44 H26 Q22 44 22 40Z', gold(g)) + P('M29.5 44 H34.5 V53 H29.5Z', leather(g)) + C(32, 56, 3.2, gem(g))),
    mace: g => diag(P('M30 26 H34 V58 H30Z', wood(g)) + L('M30 50 L34 52 M30 54 L34 56', '#2a1a0c', 1) +
      P('M32 4 L39 12 L39 22 L32 28 L25 22 L25 12Z', steel(g)) + P('M32 4 L36 13 L32 28 L28 13Z', '#dfe6ec', 1.2) + P('M24 14 L18 17 L24 20Z', steel(g), 1.6) + P('M40 14 L46 17 L40 20Z', steel(g), 1.6) +
      P('M27 26 H37 V30 H27Z', gold(g), 1.6) + C(32, 16, 2.6, gem(g), 1.4)),
    morningstar: g => diag(P('M30 28 H34 V58 H30Z', wood(g)) + P('M28 28 H36 V32 H28Z', gold(g), 1.6) +
      [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<g transform="rotate(${a} 32 15)">${P('M30 6 L32 -1 L34 6Z', steel(g), 1.4)}</g>`).join('') +
      C(32, 15, 10, steel(g)) + Pn('M25 11 Q29 7 34 7', 'none', ' stroke="#ffffff" stroke-width="1.6" opacity=".8" stroke-linecap="round"') + C(32, 15, 2.6, gem(g), 1.4)),
    staff: g => P('M33 60 Q30 40 33 22 Q34 16 31 12', 'none', 3) + L('M33 60 Q30 40 33 22 Q34 16 31 12', '#8a5a2e', 3.6) + L('M32 58 Q29.6 40 32.4 24', '#c79a62', 1) +
      C(31, 12, 12, halo(g), 0) + P('M24 14 Q22 4 31 3 Q40 3 39 12 Q38 18 33 18', 'none') + L('M24 14 Q22 4 31 3 Q40 3 39 12 Q38 18 33 18', '#8a5a2e', 3) +
      P('M31 6 L35 11 L31 17 L27 11Z', gem(g), 1.6) + P('M27 30 H37 V34 H27Z', gold(g), 1.4),
    wand: g => diag(P('M30.5 22 L33.5 22 L35 58 H29Z', wood(g), 1.8) + P('M29 50 H35 V54 H29Z', gold(g), 1.4) + C(32, 14, 11, halo(g), 0) +
      P('M32 4 L34.5 11 L42 11 L36 15.5 L38.5 23 L32 18.5 L25.5 23 L28 15.5 L22 11 L29.5 11Z', gem(g), 1.6) + C(32, 13.5, 1.8, '#ffffff', 0)),
    scepter: g => diag(P('M30 24 H34 V58 H30Z', gold(g), 1.8) + L('M30 34 H34 M30 44 H34', '#8a6420', 1.2) + P('M23 20 Q32 26 41 20 L39 26 Q32 30 25 26Z', gold(g), 1.8) +
      P('M24 20 L25 8 L29 13 L32 5 L35 13 L39 8 L40 20Z', gold(g)) + C(32, 16, 3.6, gem(g), 1.6) + C(32, 60, 2.6, gem(g), 1.4)),
    shield: g => P('M32 4 L54 11 Q55 38 32 60 Q9 38 10 11Z', steel(g)) + P('M32 9 L49 14 Q49 36 32 54 Q15 36 15 14Z', `url(#${g}c)`, 1.4) +
      L('M32 9 V54 M17 26 H47', '#120d0a', 1.4, ' opacity=".35"') + C(32, 28, 6, gold(g)) + C(32, 28, 2.6, gem(g), 1.2) + L('M14 13 Q32 6 50 13', '#ffffff', 1.2, ' opacity=".6"'),
    parry: g => diag(P('M32 8 L35.5 14 V40 H28.5 V14Z', steel(g)) + L('M32 13 V38', '#ffffff', 1, ' opacity=".8"') +
      P('M18 38 Q24 42 32 40 Q40 42 46 38 L44 45 Q32 42 20 45Z', gold(g), 1.8) + P('M29.5 44 H34.5 V54 H29.5Z', leather(g)) + C(32, 57, 3, gem(g))),
    tome: g => P('M12 12 Q12 8 16 8 H50 V54 H16 Q12 54 12 50Z', `url(#${g}c)`) + P('M16 50 H50 V56 H16 Q12 56 12 52 Q12 50 16 50Z', '#efe6cf', 1.8) +
      P('M18 8 H22 V50 H18Z', gold(g), 1.4) + C(36, 28, 10, halo(g), 0) + P('M36 18 L42 28 L36 38 L30 28Z', gem(g), 1.6) + P('M48 24 H54 V34 H48Z', gold(g), 1.6),
    orb: g => C(32, 25, 17, halo(g), 0) + P('M20 52 Q32 44 44 52 L46 58 H18Z', gold(g)) + L('M22 46 Q18 36 24 30 M42 46 Q46 36 40 30 M32 44 V40', '#a87418', 2.4) +
      C(32, 26, 13, gem(g)) + Pn('M24 20 Q28 14 35 15', 'none', ' stroke="#ffffff" stroke-width="2.4" opacity=".85" stroke-linecap="round"') + C(30, 30, 2, '#ffffff', 0),
    // v199: Ranger and Bard
    bow: g => L('M20 6 L20 58', '#f4efe0', 1.6) + P('M20 5 Q48 14 48 32 Q48 50 20 59', 'none', 8.6) + L('M20 5 Q48 14 48 32 Q48 50 20 59', '#8a5a2e', 5) + L('M22 8 Q45 16 46.4 30', '#e0b070', 1.4) +
      P('M44 25 H52 V39 H44Z', leather(g), 1.8) + C(20, 5, 3, gold(g), 1.5) + C(20, 59, 3, gold(g), 1.5) + C(48, 32, 3, gem(g), 1.3) + L('M8 32 H56', K, 4) + L('M8 32 H56', '#e8c48a', 1.8) + P('M55 27 L63 32 L55 37Z', steel(g), 1.6) + P('M4 27 L12 29 V35 L4 37 L7 32Z', gem(g), 1.4),
    crossbow: g => diag(P('M29 12 H35 L37 60 H27Z', wood(g)) + P('M8 26 Q18 10 32 10 Q46 10 56 26 L52 28 Q44 17 32 17 Q20 17 12 28Z', steel(g)) + L('M10 27 L32 36 L54 27', '#f4efe0', 1.6) + P('M32 0 L36 8 H28Z', steel(g), 1.6) + L('M32 8 V34', '#e8c48a', 2) +
      P('M27 34 H37 V39 H27Z', gold(g), 1.5) + L('M37 46 Q42 48 40 53', '#f5c242', 2) + C(32, 52, 3, gem(g), 1.3)),
    quiver: g => `<g transform="rotate(16 32 32)">` + [[24, 0], [32, -3], [40, 0]].map(([x, y]) => L(`M${x} ${y + 6} V22`, K, 4) + L(`M${x} ${y + 6} V22`, '#e8c48a', 2) + P(`M${x} ${y} L${x + 4.4} ${y + 5} V${y + 13} L${x} ${y + 10} L${x - 4.4} ${y + 13} V${y + 5}Z`, gem(g), 1.5)).join('') +
      P('M18 18 H46 L42 58 Q32 63 22 58Z', leather(g)) + P('M16 16 H48 V24 H16Z', gold(g), 1.8) + P('M20 42 H44 L43.4 48 H20.6Z', '#3a2414', 1.5) + C(32, 33, 3.6, gem(g), 1.4) + `</g>`,
    lute: g => diag(P('M29.5 2 H34.5 V32 H29.5Z', wood(g), 1.8) + P('M28 -4 H36 L35 7 H29Z', wood(g), 1.8) + L('M25 -1 H28 M25 4 H28 M36 -1 H39 M36 4 H39', '#f5c242', 2.6) + P('M32 24 Q47 31 48 45 Q47 60 32 61 Q17 60 16 45 Q17 31 32 24Z', leather(g)) +
      L('M20 41 Q22 33 28 30', '#ffe0b0', 1.8, ' opacity=".8"') + C(32, 42, 5.6, '#1d120a', 1.6) + C(32, 42, 2.4, gem(g), 0) + P('M25 52 H39 V55 H25Z', gold(g), 1.2) + L('M30.6 0 V53 M33.4 0 V53', '#fff6e0', .8)),
    drum: g => P('M10 22 L14 52 Q32 62 50 52 L54 22Z', cloth(g)) + L('M12 26 L22 55 L30 30 L40 57 L46 30 L52 48', '#efe6cf', 1.8) + `<ellipse cx="32" cy="21" rx="22" ry="9" fill="#f4ead0" stroke="${K}" stroke-width="2.4"/>` + L('M16 19 Q32 12 48 19', '#ffffff', 1.4) +
      L('M10.5 25 Q32 41 53.5 25', gold(g), 3) + L('M14 51 Q32 61 50 51', gold(g), 3) + L('M40 18 L58 4', K, 5) + L('M40 18 L58 4', '#b07a44', 2.6) + C(39, 18.6, 3.4, '#efe6cf', 1.5) + C(32, 45, 3.6, gem(g), 1.4),
    songbook: g => P('M6 14 Q20 8 32 15 Q44 8 58 14 V52 Q44 47 32 54 Q20 47 6 52Z', cloth(g)) + P('M10 14 Q22 9 32 17 V50 Q22 43 10 47Z', '#f4ead0', 1.5) + P('M54 14 Q42 9 32 17 V50 Q42 43 54 47Z', '#efe2c0', 1.5) +
      L('M14 21 Q22 18 29 23 M14 27 Q22 24 29 29 M14 33 Q22 30 29 35 M50 21 Q42 18 35 23 M50 27 Q42 24 35 29 M50 33 Q42 30 35 35', '#8a6a44', 1) + C(19, 33, 2.4, '#3a2010', 0) + L('M21 33 V22 L26 24', '#3a2010', 1.4) + C(41, 36, 2.4, '#3a2010', 0) + L('M43 36 V25 L48 23', '#3a2010', 1.4) + P('M29 50 L32 47 L35 50 V62 L32 58 L29 62Z', gem(g), 1.4),
    // armour by weight
    helm: g => P('M14 30 Q14 8 32 8 Q50 8 50 30 V50 Q50 54 46 54 H18 Q14 54 14 50Z', steel(g)) + P('M20 30 H44 V35 H20Z', '#1a2030', 1.6) + L('M32 36 V52 M26 40 V48 M38 40 V48', '#2a3440', 1.4) +
      L('M32 8 V28', '#ffffff', 1.4, ' opacity=".55"') + P('M29 2 Q32 -1 35 2 L34 9 H30Z', gem(g), 1.4),
    hood: g => P('M10 54 Q10 18 32 8 Q54 18 54 54 Q44 48 32 48 Q20 48 10 54Z', leather(g)) + P('M20 50 Q20 26 32 20 Q44 26 44 50 Q38 44 32 44 Q26 44 20 50Z', '#120d0a', 1.2) +
      C(27, 36, 1.6, '#ffd36a', 0) + C(37, 36, 1.6, '#ffd36a', 0) + L('M16 48 Q14 30 26 16', '#d9a46a', 1.2, ' opacity=".6"') + C(32, 52, 3, gem(g), 1.4),
    circlet: g => P('M10 38 Q32 26 54 38 L52 44 Q32 34 12 44Z', gold(g)) + P('M27 32 L32 18 L37 32Z', gold(g), 1.8) + C(32, 26, 4.4, gem(g), 1.6) + C(18, 37, 2.2, gem(g), 1.2) + C(46, 37, 2.2, gem(g), 1.2),
    chest: g => P('M16 10 L26 8 Q32 14 38 8 L48 10 L54 20 L48 26 V54 Q32 60 16 54 V26 L10 20Z', steel(g)) + L('M32 16 V54', '#5d6b7a', 1.4) + L('M20 30 Q32 36 44 30 M20 42 Q32 48 44 42', '#5d6b7a', 1.3) +
      P('M10 20 L16 10 L22 14 L16 26Z', steel(g), 1.8) + P('M54 20 L48 10 L42 14 L48 26Z', steel(g), 1.8) + C(32, 22, 3.2, gem(g), 1.4),
    jerkin: g => P('M18 10 L27 8 Q32 13 37 8 L46 10 L52 22 L46 26 V54 Q32 58 18 54 V26 L12 22Z', leather(g)) + L('M32 14 V54', '#2a1a0c', 1.4) +
      L('M28 18 L36 22 M28 24 L36 28 M28 30 L36 34', '#e8c48a', 1.2) + P('M18 44 H46 V49 H18Z', '#3a2414', 1.4) + P('M29 43 H35 V50 H29Z', gold(g), 1.2) + C(41, 18, 2.2, gem(g), 1.2),
    robe: g => P('M20 8 L28 6 Q32 11 36 6 L44 8 L48 22 L44 24 L50 58 H14 L20 24 L16 22Z', `url(#${g}c)`) + P('M28 6 Q32 11 36 6 L34 58 H30Z', '#efe6cf', 1.4) +
      L('M14 58 H50', gold(g), 3) + L('M24 26 L20 56 M40 26 L44 56', '#120d0a', 1, ' opacity=".3"') + C(32, 18, 2.8, gem(g), 1.3),
    greaves: g => P('M18 8 H46 V20 L42 56 H34 L32 28 L30 56 H22 L18 20Z', steel(g)) + P('M18 8 H46 V14 H18Z', gold(g), 1.6) + P('M21 32 Q26 28 30 32 Q26 38 21 32Z M34 32 Q38 28 43 32 Q38 38 34 32Z', '#dfe6ec', 1.4),
    boots: g => P('M14 10 H30 V40 L46 44 Q54 46 54 54 V56 H14Z', leather(g)) + P('M14 10 H30 V16 H14Z', '#3a2414', 1.4) + P('M14 52 H54 V58 H14Z', '#2a1a0c', 1.6) + L('M18 24 H28 M18 30 H28', '#e8c48a', 1.2) + C(22, 13, 2, gem(g), 1),
    ring: g => C(32, 22, 18, halo(g), 0) + `<ellipse cx="32" cy="38" rx="17" ry="16" fill="none" stroke="${K}" stroke-width="9"/><ellipse cx="32" cy="38" rx="17" ry="16" fill="none" stroke="${gold(g)}" stroke-width="5.4"/>` +
      Pn('M18 32 Q22 26 28 24', 'none', ' stroke="#fff6cf" stroke-width="1.6" stroke-linecap="round"') + P('M24 22 L28 14 H36 L40 22 L32 30Z', gold(g), 1.8) + P('M26 21 L29 15 H35 L38 21 L32 27Z', gem(g), 1.4),
    trinket: g => L('M14 4 Q32 26 50 4', '#a87418', 2.4) + C(32, 38, 20, halo(g), 0) + P('M32 18 Q44 22 46 36 Q44 52 32 58 Q20 52 18 36 Q20 22 32 18Z', gold(g)) +
      P('M32 25 Q40 28 40 37 Q39 47 32 51 Q25 47 24 37 Q24 28 32 25Z', gem(g), 1.6) + C(29, 32, 2.2, '#ffffff', 0) + C(32, 16, 3, gold(g), 1.6),
    sabaton: g => P('M16 8 H32 V36 L48 40 Q56 42 56 52 V56 H14 V40Z', steel(g)) + P('M16 8 H32 V14 H16Z', gold(g), 1.6) + L('M16 22 H32 M16 30 H32', '#5d6b7a', 1.3) + L('M34 40 Q44 44 50 50', '#ffffff', 1.2, ' opacity=".6"') + C(24, 11, 2, gem(g), 1),
    breeches: g => P('M18 8 H46 V18 L43 56 H34 L32 26 L30 56 H21 L18 18Z', leather(g)) + P('M18 8 H46 V13 H18Z', '#3a2414', 1.4) + P('M29 7 H35 V14 H29Z', gold(g), 1.2) + L('M23 30 L26 50 M41 30 L38 50', '#e8c48a', 1.1, ' stroke-dasharray="2 2.5"'),
    leggings: g => P('M19 8 H45 V18 L42 56 H34 L32 24 L30 56 H22 L19 18Z', cloth(g)) + P('M19 8 H45 V13 H19Z', gold(g), 1.4) + L('M22 50 H30 M34 50 H42', gold(g), 2) + C(32, 10.5, 1.8, gem(g), 1),
    slippers: g => P('M10 40 Q10 30 22 30 H34 Q40 30 46 36 Q56 40 56 48 Q56 54 48 54 H16 Q10 54 10 48Z', cloth(g)) + P('M10 48 H56 V54 Q56 56 52 56 H14 Q10 56 10 52Z', '#2a1a0c', 1.4) + L('M24 32 Q30 40 40 34', gold(g), 1.8) + C(52, 40, 3, gem(g), 1.3),
  };
  const CLOTHS = { dawn: ['#e8d8a0', '#a8873a'], wild: ['#7a9a4a', '#33481f'], motley: ['#c8527e', '#5e1c3c'], plate: ['#3a5fa8', '#22396b'], leather: ['#6b4a2a', '#3a2414'], cloth: ['#5aa04e', '#2e5a2c'], arcane: ['#c2552a', '#6a2414'], grave: ['#6c4aa8', '#2e1e52'] };
  function icon(type, rar, cl, size) {
    const g = defs(rar); const cc = CLOTHS[cl] || CLOTHS.plate;
    const inner = g.d.replace('CLOTHL', cc[0]).replace('CLOTHD', cc[1]) + ART[type](g.id);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 68 68" width="${size || 64}" height="${size || 64}">${inner}</svg>`;
  }

  const RAR2 = { common: '#9aa4ae', fine: '#4ade80', rare: '#60a5fa', epic: '#c084fc', set: '#34d399', goblin: '#f5c242', legend: '#f97316' };
  const CL2 = { tank: 'plate', rogue: 'leather', healer: 'cloth', mage: 'arcane', necro: 'grave', paladin: 'dawn', ranger: 'wild', bard: 'motley' };
  const MAIN0 = { tank: 'mace', healer: 'staff', rogue: 'dagger', mage: 'wand', necro: 'scepter', paladin: 'mace', ranger: 'bow', bard: 'lute' }, OFF0 = { tank: 'shield', healer: 'tome', rogue: 'parry', mage: 'orb', necro: 'tome', paladin: 'shield', ranger: 'quiver', bard: 'songbook' };
  const WEIGHT0 = { tank: 'plate', rogue: 'leather', paladin: 'plate', ranger: 'leather', bard: 'leather' };
  const ARMOR = { plate: { head: 'helm', chest: 'chest', robe: 'chest', legs: 'greaves', feet: 'sabaton' }, leather: { head: 'hood', chest: 'jerkin', robe: 'jerkin', legs: 'breeches', feet: 'boots' }, cloth: { head: 'circlet', chest: 'robe', robe: 'robe', legs: 'leggings', feet: 'slippers' } };
  function artOf(cls, slot, ty) {
    if (slot === 'ring') return 'ring'; if (slot === 'neck') return 'trinket';
    if (slot === 'main') return ART[ty] && ty !== 'shield' ? ty : MAIN0[cls] || 'sword';
    if (slot === 'off') return ART[ty] ? ty : OFF0[cls] || 'shield';
    const w = ty === 'plate' || ty === 'leather' || ty === 'cloth' ? ty : WEIGHT0[cls] || 'cloth';
    return (ARMOR[w] || ARMOR.cloth)[slot] || 'chest';
  }
  const cache = {};
  function itemIcon(cls, slot, rar, scale, ty) {
    const k = cls + slot + rar + (ty || ''); if (cache[k]) return cache[k];
    const r = RAR2[rar] || RAR2.common, g = defs(r), cc = CLOTHS[CL2[cls]] || CLOTHS.plate;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 68 68" width="128" height="128">' + g.d.replace('CLOTHL', cc[0]).replace('CLOTHD', cc[1]) + ART[artOf(cls, slot, ty)](g.id) + '</svg>';
    return (cache[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  return { itemIcon, artOf };
  })();
  root.LHSprites = Object.assign({}, PX, { render, spriteURL, svgOf, OUTFITS, LANTERNS, vector: true, itemIcon: ICON2.itemIcon, itemArt: ICON2.artOf, ready: () => waiting === 0,
    // what rig.js needs to dress its layered heroes the same way (v204)
    kit: { rot, recolor, aura, Ctx, OUTFITS, WEAR, OVL, ANCH } });
})(this);
