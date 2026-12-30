/* lh-build 202612300209 */
/* Lanternhold: the Hold, drawn as one lit street inside the walls (v154, John chose "Lantern Street" 1 Dec 2026).
   LHHold.svg(st) returns the whole scene as an SVG string; ui.js turns it into an image and lays tap targets
   (LHHold.LOTS, in scene units 1200 x 420) over it. st = { np, holdOpen, hold: {barracks, forge, tower, gate, maproom},
   rank: {forge: 3, ...} (v193, ranks past the first), broke: {forge: 1} (night raids),
   reno: {tower, bath, fire, garden, moth, trim, fount, statue}, hero: class, party: [[class, hue], ...] }.
   Every Act Two building, renovation and decoration changes the picture. Lots keep fixed x ranges, so a building
   only ever replaces its own tent or plot. */
(function () {
  'use strict';
  // shared bits (sprites come from sprites.js)
  const K = {};
  K.rnd = s => { let q = s; return () => { q = (q * 16807) % 2147483647; return (q - 1) / 2147483646; }; };
  const sprCache = {};
  K.spr = (name, hue) => { const k = name + '|' + (hue || 0); if (!(k in sprCache)) { try { sprCache[k] = window.LHSprites.spriteURL(name, 4, hue || 0); } catch (e) { sprCache[k] = ''; } } return sprCache[k]; };
  const sizeCache = {};
  K.sprSize = name => sizeCache[name] || (sizeCache[name] = (() => { try { const c = window.LHSprites.render(name, 1, 0); return [c.width, c.height]; } catch (e) { return [16, 16]; } })());
  K.who = (name, x, y, h, f, hue) => { const [w0, h0] = K.sprSize(name), w = h * w0 / h0;
    return '<image href="' + K.spr(name, hue) + '" x="' + (f ? -x - w / 2 : x - w / 2) + '" y="' + (y - h) + '" width="' + w + '" height="' + h + '" style="image-rendering:pixelated"' + (f ? ' transform="scale(-1 1)"' : '') + '/>'; };
  // name plaque under a place (the tap target is an HTML button laid over it)
  K.plaque = (x, y, name, sub, tag) => { const w = Math.max(name.length * 7.6 + 22, sub ? sub.length * 5.4 + 16 : 0, 64);
    return '<g class="hplq"><rect x="' + (x - w / 2) + '" y="' + y + '" width="' + w + '" height="' + (sub ? 32 : 20) + '" rx="5" fill="rgba(8,10,16,.82)" stroke="' + (tag === 'new' ? '#f5c242' : 'rgba(233,201,138,.35)') + '"/>' +
      '<text x="' + x + '" y="' + (y + 14) + '" class="hpn">' + name + '</text>' + (sub ? '<text x="' + x + '" y="' + (y + 26) + '" class="hps">' + sub + '</text>' : '') + '</g>'; };
  K.css = '.hpn{font:700 12px Inter,system-ui,sans-serif;fill:#f1e4c6;text-anchor:middle;letter-spacing:.02em}.hps{font:500 9.5px Inter,system-ui,sans-serif;fill:#a99d86;text-anchor:middle}';
  K.defs = () => '';
  const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const sh = (h, f) => { const c = hx(h).map(v => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))))); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); };
  let R = Math.random; const seed = n => { R = K.rnd(n); };
  const f1 = v => v.toFixed(1);
  const DEFS = '<defs>' +
    '<filter id="tx" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="3" result="n"/><feColorMatrix in="n" type="saturate" values="0" result="g"/><feComponentTransfer in="g" result="g2"><feFuncR type="linear" slope=".55" intercept=".62"/><feFuncG type="linear" slope=".55" intercept=".62"/><feFuncB type="linear" slope=".55" intercept=".62"/></feComponentTransfer><feBlend in="SourceGraphic" in2="g2" mode="multiply" result="b"/><feComposite in="b" in2="SourceGraphic" operator="in"/></filter>' +
    '<filter id="txw" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".04 .9" numOctaves="2" seed="8" result="n"/><feColorMatrix in="n" type="saturate" values="0" result="g"/><feComponentTransfer in="g" result="g2"><feFuncR type="linear" slope=".6" intercept=".6"/><feFuncG type="linear" slope=".6" intercept=".6"/><feFuncB type="linear" slope=".6" intercept=".6"/></feComponentTransfer><feBlend in="SourceGraphic" in2="g2" mode="multiply" result="b"/><feComposite in="b" in2="SourceGraphic" operator="in"/></filter>' +
    '<filter id="blur2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2"/></filter>' +
    '<filter id="blur6" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>' +
    '<linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050816"/><stop offset=".45" stop-color="#0f1630"/><stop offset=".75" stop-color="#2a2340"/><stop offset="1" stop-color="#4a3040"/></linearGradient>' +
    '<linearGradient id="mt1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3047"/><stop offset="1" stop-color="#1a1d2e"/></linearGradient>' +
    '<linearGradient id="mt2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2134"/><stop offset="1" stop-color="#121524"/></linearGradient>' +
    '<linearGradient id="cyl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".3" stop-color="#fff" stop-opacity=".06"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>' +
    '<linearGradient id="vshade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>' +
    '<linearGradient id="eave" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>' +
    '<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3a3"/><stop offset=".6" stop-color="#f3a948"/><stop offset="1" stop-color="#b8642a"/></linearGradient>' +
    '<linearGradient id="glassv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0d9ff"/><stop offset=".6" stop-color="#b07ae8"/><stop offset="1" stop-color="#5b2d91"/></linearGradient>' +
    '<linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f2a26"/><stop offset="1" stop-color="#141110"/></linearGradient>' +
    '<linearGradient id="fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f7898" stop-opacity="0"/><stop offset=".6" stop-color="#6f7898" stop-opacity=".16"/><stop offset="1" stop-color="#6f7898" stop-opacity="0"/></linearGradient>' +
    '<radialGradient id="warm"><stop offset="0" stop-color="#ffbf6a" stop-opacity=".7"/><stop offset=".4" stop-color="#ff8a3d" stop-opacity=".22"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="lampg"><stop offset="0" stop-color="#ffd890" stop-opacity=".8"/><stop offset=".3" stop-color="#ffb860" stop-opacity=".25"/><stop offset="1" stop-color="#ffb860" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="violet"><stop offset="0" stop-color="#d9b8ff" stop-opacity=".8"/><stop offset=".35" stop-color="#9b5cf0" stop-opacity=".35"/><stop offset="1" stop-color="#6d28d9" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="riftc" cx=".5" cy=".6"><stop offset="0" stop-color="#fff5ff"/><stop offset=".18" stop-color="#e6c6ff"/><stop offset=".45" stop-color="#9d5cf0"/><stop offset=".8" stop-color="#3d1373"/><stop offset="1" stop-color="#14062a"/></radialGradient>' +
    '<radialGradient id="moonh"><stop offset="0" stop-color="#dfe6ff" stop-opacity=".35"/><stop offset="1" stop-color="#dfe6ff" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="vig2" cx=".5" cy=".42" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#02030a" stop-opacity=".7"/></radialGradient>' +
    '<linearGradient id="grade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6c7bd0"/><stop offset="1" stop-color="#c9a6a0"/></linearGradient>' +
    '</defs>';
  function stones(x, y, w, h, base, o) { o = o || {}; const rh = o.rh || 10, out = ['<rect x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '" fill="' + sh(base, -.55) + '"/>'];
    for (let yy = y; yy < y + h; yy += rh) { let xx = x - R() * 14; const hh = Math.min(rh - 1.4, y + h - yy - .6); if (hh <= 1) break;
      while (xx < x + w) { const sw = (o.sw || 16) + R() * (o.sw || 16), a = Math.max(xx, x), b = Math.min(xx + sw, x + w) - 1.4; if (b - a > 2) {
        const c = sh(base, (R() - .5) * .22 + (o.lit ? o.lit(a) : 0));
        out.push('<rect x="' + f1(a) + '" y="' + f1(yy) + '" width="' + f1(b - a) + '" height="' + f1(hh) + '" rx="1.6" fill="' + c + '"/><path d="M' + f1(a + 1) + ' ' + f1(yy + .7) + 'H' + f1(b - 1) + '" stroke="#fff" stroke-opacity=".09"/>'); }
        xx += sw; } }
    if (o.moss) for (let i = 0; i < o.moss; i++) out.push('<ellipse cx="' + f1(x + R() * w) + '" cy="' + f1(y + h - R() * 14) + '" rx="' + f1(3 + R() * 7) + '" ry="' + f1(1.5 + R() * 2) + '" fill="#3b4a2a" opacity=".55"/>');
    return '<g filter="url(#tx)">' + out.join('') + '</g>'; }
  let clipN = 0;
  function tiles(pts, base, o) { o = o || {}; const id = 'rc' + (clipN++), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), tw = o.tw || 8, th = o.th || 6;
    const d = 'M' + pts.map(p => f1(p[0]) + ' ' + f1(p[1])).join('L') + 'Z'; let t = '<clipPath id="' + id + '"><path d="' + d + '"/></clipPath><g clip-path="url(#' + id + ')"><path d="' + d + '" fill="' + sh(base, -.5) + '"/>';
    for (let r = 0, yy = y0; yy < y1 + th; r++, yy += th) for (let xx = x0 - (r % 2) * tw / 2 - 4; xx < x1 + 4; xx += tw) { const c = sh(base, (R() - .5) * .26 + (yy - y0) / (y1 - y0 + 1) * -.25);
      t += '<path d="M' + f1(xx + .5) + ' ' + f1(yy) + 'h' + f1(tw - 1) + 'v' + f1(th - 1.6) + 'q' + f1(-(tw - 1) / 2) + ' 2.4 ' + f1(-(tw - 1)) + ' 0z" fill="' + c + '"/>'; }
    return t + '<path d="' + d + '" fill="url(#cyl)" opacity=".5"/></g><path d="' + d + '" fill="none" stroke="#0b0c12" stroke-width="1.4"/>'; }
  const gable = (x, y, w, r, base, over, o) => { over = over == null ? 8 : over; return tiles([[x - over, y], [x + w / 2, y - r], [x + w + over, y]], base, o) +
    '<path d="M' + f1(x - over - 1) + ' ' + f1(y) + 'L' + f1(x + w / 2) + ' ' + f1(y - r - 1.5) + 'L' + f1(x + w + over + 1) + ' ' + f1(y) + '" fill="none" stroke="' + sh(base, -.3) + '" stroke-width="3"/>' +
    '<rect x="' + f1(x - over + 2) + '" y="' + f1(y) + '" width="' + f1(w + 2 * over - 4) + '" height="8" fill="url(#eave)"/>'; };
  const cone = (cx, y, rw, h, base) => tiles([[cx - rw, y], [cx, y - h], [cx + rw, y]], base, { tw: 6, th: 5 }) + '<path d="M' + cx + ' ' + (y - h) + 'v-10" stroke="#1a1b22" stroke-width="2"/><circle cx="' + cx + '" cy="' + (y - h - 11) + '" r="2" fill="#c8952a"/>';
  function win(x, y, w, h, o) { o = o || {}; const lit = o.lit !== false, g = o.violet ? 'url(#glassv)' : 'url(#glass)'; let s = '';
    if (lit) s += '<ellipse cx="' + f1(x + w / 2) + '" cy="' + f1(y + h / 2) + '" rx="' + f1(w * 2.2) + '" ry="' + f1(h * 1.6) + '" fill="' + (o.violet ? 'url(#violet)' : 'url(#lampg)') + '" opacity=".55"/>';
    const top = o.arch ? 'M' + f1(x) + ' ' + f1(y + h) + 'V' + f1(y + w / 2) + 'A' + f1(w / 2) + ' ' + f1(w / 2) + ' 0 0 1 ' + f1(x + w) + ' ' + f1(y + w / 2) + 'V' + f1(y + h) + 'Z' : 'M' + f1(x) + ' ' + f1(y) + 'h' + f1(w) + 'v' + f1(h) + 'h' + f1(-w) + 'Z';
    s += '<path d="' + top + '" fill="#1b130c" stroke="#1b130c" stroke-width="3"/><path d="' + top + '" fill="' + (lit ? g : '#151820') + '"/>';
    if (lit) s += '<path d="' + top + '" fill="url(#eave)" opacity=".6"/>';
    s += '<path d="M' + f1(x + w / 2) + ' ' + f1(y) + 'V' + f1(y + h) + 'M' + f1(x) + ' ' + f1(y + h * .45) + 'H' + f1(x + w) + '" stroke="#2a1a0e" stroke-width="1.3"/>';
    if (o.lead) for (let i = 1; i < 3; i++) s += '<path d="M' + f1(x) + ' ' + f1(y + h * i / 3) + 'L' + f1(x + w) + ' ' + f1(y + h * i / 3 - 4) + '" stroke="#2a1a0e" stroke-width=".6" opacity=".7"/>';
    s += '<rect x="' + f1(x - 2.5) + '" y="' + f1(y + h) + '" width="' + f1(w + 5) + '" height="2.6" fill="' + (o.sill || '#5d5a58') + '"/>';
    if (o.shut) s += '<g filter="url(#txw)"><rect x="' + f1(x - w * .55 - 2) + '" y="' + f1(y - 1) + '" width="' + f1(w * .55) + '" height="' + f1(h + 2) + '" fill="' + o.shut + '"/><rect x="' + f1(x + w + 2) + '" y="' + f1(y - 1) + '" width="' + f1(w * .55) + '" height="' + f1(h + 2) + '" fill="' + o.shut + '"/></g>' +
      '<path d="M' + f1(x - w * .55 - 2) + ' ' + f1(y + h * .3) + 'h' + f1(w * .55) + 'M' + f1(x + w + 2) + ' ' + f1(y + h * .3) + 'h' + f1(w * .55) + 'M' + f1(x - w * .55 - 2) + ' ' + f1(y + h * .7) + 'h' + f1(w * .55) + 'M' + f1(x + w + 2) + ' ' + f1(y + h * .7) + 'h' + f1(w * .55) + '" stroke="#000" stroke-opacity=".35"/>';
    if (o.box) { s += '<rect x="' + f1(x - 3) + '" y="' + f1(y + h + 2) + '" width="' + f1(w + 6) + '" height="5" fill="#4a3020"/>'; for (let i = 0; i < 5; i++) s += '<circle cx="' + f1(x - 1 + i * (w + 2) / 4) + '" cy="' + f1(y + h + 1) + '" r="2.2" fill="' + ['#3f6b35', '#c45a6a', '#4f7c3d', '#e0b04a', '#3f6b35'][i] + '"/>'; }
    return s; }
  function plaster(x, y, w, h, base) { return '<rect x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(w) + '" height="' + f1(h) + '" fill="' + base + '" filter="url(#tx)"/>' +
    Array.from({ length: 5 }, () => '<ellipse cx="' + f1(x + R() * w) + '" cy="' + f1(y + R() * h) + '" rx="' + f1(4 + R() * 10) + '" ry="' + f1(2 + R() * 6) + '" fill="#000" opacity=".07"/>').join(''); }
  const beam = (x1, y1, x2, y2, wd) => '<path d="M' + f1(x1) + ' ' + f1(y1) + 'L' + f1(x2) + ' ' + f1(y2) + '" stroke="#2a1a10" stroke-width="' + (wd || 4) + '" stroke-linecap="square"/><path d="M' + f1(x1) + ' ' + f1(y1) + 'L' + f1(x2) + ' ' + f1(y2) + '" stroke="#4a3020" stroke-width="' + ((wd || 4) - 2.2) + '" stroke-linecap="square" opacity=".8"/>';
  function door(x, y, w, h, o) { o = o || {}; let s = '<path d="M' + f1(x - 3) + ' ' + f1(y) + 'V' + f1(y - h + w / 2) + 'A' + f1(w / 2 + 3) + ' ' + f1(w / 2 + 3) + ' 0 0 1 ' + f1(x + w + 3) + ' ' + f1(y - h + w / 2) + 'V' + f1(y) + 'Z" fill="' + (o.frame || '#4b4a4f') + '" filter="url(#tx)"/>' +
      '<path d="M' + f1(x) + ' ' + f1(y) + 'V' + f1(y - h + w / 2) + 'A' + f1(w / 2) + ' ' + f1(w / 2) + ' 0 0 1 ' + f1(x + w) + ' ' + f1(y - h + w / 2) + 'V' + f1(y) + 'Z" fill="#3a2414" filter="url(#txw)"/>';
    for (let i = 1; i < 4; i++) s += '<path d="M' + f1(x + i * w / 4) + ' ' + f1(y - h + 3) + 'V' + f1(y) + '" stroke="#1d1209" stroke-width=".9"/>';
    s += '<path d="M' + f1(x + 1) + ' ' + f1(y - h * .3) + 'h' + f1(w - 2) + 'M' + f1(x + 1) + ' ' + f1(y - h * .72) + 'h' + f1(w - 2) + '" stroke="#18181c" stroke-width="2"/><circle cx="' + f1(x + w * .78) + '" cy="' + f1(y - h * .45) + '" r="1.4" fill="#c8952a"/>';
    if (o.lit) s += '<path d="M' + f1(x + w / 2 - .6) + ' ' + f1(y - h + 2) + 'V' + f1(y) + '" stroke="#ffbf6a" stroke-width="1.2" opacity=".8"/><ellipse cx="' + f1(x + w / 2) + '" cy="' + f1(y + 3) + '" rx="' + f1(w) + '" ry="4" fill="#ffbf6a" opacity=".25"/>';
    return s; }
  function sign(x, y, glyph, o) { o = o || {}; const w = o.w || 24, h = o.h || 18;
    return '<path d="M' + x + ' ' + y + 'h' + (w + 6) + 'M' + (x + 2) + ' ' + y + 'l8 -8" stroke="#16161a" stroke-width="2.2" fill="none"/><path d="M' + (x + 3) + ' ' + (y - 7) + 'c4 0 6 3 6 7" stroke="#16161a" stroke-width="1.4" fill="none"/>' +
      '<path d="M' + (x + 8) + ' ' + y + 'v4M' + (x + w + 2) + ' ' + y + 'v4" stroke="#16161a" stroke-width="1.2"/><path d="M' + (x + 4) + ' ' + (y + 4) + 'h' + w + 'v' + (h - 5) + 'q' + (-w / 2) + ' 6 ' + (-w) + ' 0z" fill="' + (o.bg || '#3b2616') + '" stroke="' + (o.col || '#b88a3e') + '" stroke-width="1.3" filter="url(#txw)"/>' +
      '<text x="' + (x + 4 + w / 2) + '" y="' + (y + 4 + h * .68) + '" font-size="' + (o.fs || 11) + '" text-anchor="middle" fill="' + (o.col || '#e9c98a') + '" font-family="Georgia,serif">' + glyph + '</text>'; }
  const lantern = (x, y, big) => { const k = big ? 1.25 : 1; return '<circle cx="' + x + '" cy="' + (y + 4) + '" r="' + 46 * k + '" fill="url(#lampg)"/><path d="M' + f1(x - 4 * k) + ' ' + f1(y - 4 * k) + 'h' + 8 * k + 'l-1 -3h' + -6 * k + 'z" fill="#1d1d22"/><path d="M' + f1(x - 4 * k) + ' ' + f1(y - 4 * k) + 'h' + 8 * k + 'l-1.2 ' + 11 * k + 'h' + -5.6 * k + 'z" fill="#ffd27a" stroke="#1d1d22" stroke-width="1.4"/><path d="M' + x + ' ' + f1(y - 4 * k) + 'v' + 11 * k + '" stroke="#1d1d22" stroke-width=".8"/><circle cx="' + x + '" cy="' + f1(y + 2 * k) + '" r="' + 2 * k + '" fill="#fff6d6"/>'; };
  const lampPost = (x, y, h) => '<rect x="' + (x - 2) + '" y="' + (y - h) + '" width="4" height="' + h + '" fill="#1c1c22"/><rect x="' + (x - 4) + '" y="' + (y - 6) + '" width="8" height="6" fill="#1c1c22"/><path d="M' + x + ' ' + (y - h + 2) + 'q10 -4 14 4" stroke="#1c1c22" stroke-width="2.2" fill="none"/>' + lantern(x + 14, y - h + 14);
  const torch = (x, y) => '<circle cx="' + x + '" cy="' + (y - 6) + '" r="26" fill="url(#warm)"/><path d="M' + x + ' ' + y + 'l-2 10h4z" fill="#2a1a10"/><path d="M' + (x - 3) + ' ' + y + 'q0 -8 3 -12q3 4 3 12z" fill="#ffb04a"/><path d="M' + (x - 1.4) + ' ' + y + 'q0 -5 1.4 -7q1.4 2 1.4 7z" fill="#fff0b0"/>';
  const barrel = (x, y, s) => { s = s || 1; return '<ellipse cx="' + (x + 7 * s) + '" cy="' + y + '" rx="' + 9 * s + '" ry="' + 2.4 * s + '" fill="#000" opacity=".4"/><path d="M' + x + ' ' + (y - 2) + 'q-2 ' + -9 * s + ' 0 ' + -18 * s + 'h' + 14 * s + 'q2 ' + 9 * s + ' 0 ' + 18 * s + 'z" fill="#6a4426" filter="url(#txw)"/><path d="M' + (x - .8) + ' ' + (y - 6 * s) + 'h' + 15.6 * s + 'M' + (x - .8) + ' ' + (y - 15 * s) + 'h' + 15.6 * s + '" stroke="#26262c" stroke-width="1.8"/><path d="M' + x + ' ' + (y - 2) + 'q-2 ' + -9 * s + ' 0 ' + -18 * s + 'h' + 14 * s + 'q2 ' + 9 * s + ' 0 ' + 18 * s + 'z" fill="url(#cyl)"/>'; };
  const crate = (x, y, s) => { s = s || 1; const w = 16 * s; return '<rect x="' + x + '" y="' + (y - w) + '" width="' + w + '" height="' + w + '" fill="#7a5532" filter="url(#txw)"/><rect x="' + x + '" y="' + (y - w) + '" width="' + w + '" height="' + w + '" fill="none" stroke="#3b2614" stroke-width="2"/><path d="M' + x + ' ' + (y - w) + 'L' + (x + w) + ' ' + y + '" stroke="#3b2614" stroke-width="2"/><rect x="' + x + '" y="' + (y - w) + '" width="' + w + '" height="' + w + '" fill="url(#vshade)"/>'; };
  function banner(x, y, w, h, col, emblem) { return '<path d="M' + x + ' ' + y + 'h' + w + 'v' + h + 'l' + (-w / 2) + ' -7l' + (-w / 2) + ' 7z" fill="' + col + '" filter="url(#txw)"/><path d="M' + x + ' ' + y + 'h' + w + 'v' + h + 'l' + (-w / 2) + ' -7l' + (-w / 2) + ' 7z" fill="url(#cyl)" opacity=".8"/><path d="M' + (x - 2) + ' ' + y + 'h' + (w + 4) + '" stroke="#1c1c22" stroke-width="2.4"/>' +
    (emblem ? '<path d="M' + (x + w / 2) + ' ' + (y + h * .25) + 'l' + w * .18 + ' ' + h * .16 + 'v' + h * .18 + 'l' + (-w * .18) + ' ' + h * .14 + 'l' + (-w * .18) + ' ' + (-h * .14) + 'v' + (-h * .18) + 'z" fill="none" stroke="#d8b25a" stroke-width="1.4"/><circle cx="' + (x + w / 2) + '" cy="' + (y + h * .48) + '" r="' + w * .06 + '" fill="#d8b25a"/>' : '') + '<path d="M' + (x + 2) + ' ' + (y + 2) + 'v' + (h - 3) + '" stroke="#d8b25a" stroke-width=".8" opacity=".7"/><path d="M' + (x + w - 2) + ' ' + (y + 2) + 'v' + (h - 3) + '" stroke="#d8b25a" stroke-width=".8" opacity=".7"/>'; }
  function smoke(x, y, n) { let s = '<g filter="url(#blur2)">'; for (let i = 0; i < (n || 6); i++) s += '<circle cx="' + f1(x + i * 3 + Math.sin(i * 1.3) * 5) + '" cy="' + f1(y - i * 9) + '" r="' + f1(3 + i * 2.2) + '" fill="#9aa0b4" opacity="' + f1(.3 - i * .04) + '"/>'; return s + '</g>'; }
  function round(cx, y, r, h, base, roofCol, rh) {
    return stones(cx - r, y - h, 2 * r, h, base, { rh: 9, sw: 10, lit: a => (cx - a) / r * .12 }) + '<rect x="' + (cx - r) + '" y="' + (y - h) + '" width="' + 2 * r + '" height="' + h + '" fill="url(#cyl)"/>' +
      '<path d="M' + (cx - r - 3) + ' ' + (y - h) + 'h' + (2 * r + 6) + 'v6h' + (-2 * r - 6) + 'z" fill="' + sh(base, -.25) + '"/>' + cone(cx, y - h, r + 7, rh || r * 2.2, roofCol); }
  function crenels(x, y, w, base) { let s = ''; for (let i = 0; i < w - 6; i += 14) s += stones(x + i, y - 9, 8, 9, base, { rh: 9, sw: 8 }); return s + '<rect x="' + x + '" y="' + (y - 1) + '" width="' + w + '" height="3" fill="' + sh(base, -.35) + '"/>'; }
  function fire(x, y, big) { const k = big ? 1.4 : 1; let s = '<circle cx="' + x + '" cy="' + (y - 8) + '" r="' + 120 * k + '" fill="url(#warm)"/><ellipse cx="' + x + '" cy="' + (y + 2) + '" rx="' + 24 * k + '" ry="' + 6 * k + '" fill="#1a0e08" opacity=".8"/>';
    for (let i = 0; i < 4; i++) { const a = i * .8 - 1.2; s += '<path d="M' + f1(x - Math.cos(a) * 16 * k) + ' ' + f1(y + 2) + 'L' + f1(x + Math.cos(a) * 16 * k) + ' ' + f1(y - 6 * k + i * 2) + '" stroke="#3b2414" stroke-width="' + 4.5 * k + '" stroke-linecap="round"/><path d="M' + f1(x - Math.cos(a) * 16 * k) + ' ' + f1(y + 2) + 'L' + f1(x + Math.cos(a) * 16 * k) + ' ' + f1(y - 6 * k + i * 2) + '" stroke="#6a4024" stroke-width="' + 1.5 * k + '" stroke-linecap="round" opacity=".7"/>'; }
    s += '<g filter="url(#blur2)" opacity=".8"><path d="M' + (x - 13 * k) + ' ' + y + 'Q' + (x - 15 * k) + ' ' + (y - 22 * k) + ' ' + (x - 2 * k) + ' ' + (y - 38 * k) + 'Q' + x + ' ' + (y - 22 * k) + ' ' + (x + 6 * k) + ' ' + (y - 30 * k) + 'Q' + (x + 16 * k) + ' ' + (y - 14 * k) + ' ' + (x + 13 * k) + ' ' + y + 'Z" fill="#ff6a1a"/></g>' +
      '<path d="M' + (x - 10 * k) + ' ' + y + 'Q' + (x - 12 * k) + ' ' + (y - 18 * k) + ' ' + (x - 2 * k) + ' ' + (y - 32 * k) + 'Q' + x + ' ' + (y - 18 * k) + ' ' + (x + 5 * k) + ' ' + (y - 25 * k) + 'Q' + (x + 13 * k) + ' ' + (y - 11 * k) + ' ' + (x + 10 * k) + ' ' + y + 'Z" fill="#ff8a2a"/>' +
      '<path d="M' + (x - 6 * k) + ' ' + y + 'Q' + (x - 7 * k) + ' ' + (y - 12 * k) + ' ' + x + ' ' + (y - 20 * k) + 'Q' + (x + 7 * k) + ' ' + (y - 10 * k) + ' ' + (x + 6 * k) + ' ' + y + 'Z" fill="#ffc94a"/><path d="M' + (x - 3 * k) + ' ' + y + 'Q' + x + ' ' + (y - 9 * k) + ' ' + (x + 3 * k) + ' ' + y + 'Z" fill="#fff4c0"/>';
    for (let i = 0; i < 9; i++) s += '<circle cx="' + f1(x + (R() - .5) * 40 * k) + '" cy="' + f1(y - 30 * k - R() * 60) + '" r="' + f1(.7 + R()) + '" fill="#ffcf7a" opacity="' + f1(.4 + R() * .5) + '"/>';
    return s; }
  function ringStones(x, y, rx) { let s = ''; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, px = x + Math.cos(a) * rx, py = y + Math.sin(a) * rx * .3; s += '<ellipse cx="' + f1(px) + '" cy="' + f1(py) + '" rx="6" ry="3.6" fill="' + sh('#6b6a70', (R() - .5) * .3 + (Math.sin(a) < 0 ? -.2 : .05)) + '" stroke="#18181e" stroke-width=".8" filter="url(#tx)"/>'; } return s; }
  const bench = (x, y, w) => '<rect x="' + x + '" y="' + (y - 7) + '" width="' + w + '" height="4.5" rx="1" fill="#6a4a2c" filter="url(#txw)"/><path d="M' + x + ' ' + (y - 7) + 'h' + w + '" stroke="#a07a4a" stroke-width=".8" opacity=".6"/><rect x="' + (x + 3) + '" y="' + (y - 2.5) + '" width="3" height="5" fill="#2a1a10"/><rect x="' + (x + w - 6) + '" y="' + (y - 2.5) + '" width="3" height="5" fill="#2a1a10"/>';
  const who = (name, x, y, h, f, hue) => '<ellipse cx="' + x + '" cy="' + (y - 1) + '" rx="' + h * .28 + '" ry="' + h * .07 + '" fill="#000" opacity=".5"/>' + K.who(name, x, y, h, f, hue);

  function scene(st) {
    const W = 1200, H = 420, G = 322; const has = id => !!st.hold[id], rn = id => !!st.reno[id]; seed(11); clipN = 0;
    let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '">' + DEFS + K.defs() + '<style>' + K.css + '</style>';
    s += '<rect width="' + W + '" height="' + H + '" fill="url(#sky2)"/>';
    for (let i = 0; i < 220; i++) { const y = Math.pow(R(), 1.6) * 200; s += '<circle cx="' + f1(R() * W) + '" cy="' + f1(y) + '" r="' + (R() < .06 ? 1.3 : R() < .3 ? .8 : .5) + '" fill="#fff" opacity="' + f1((.2 + R() * .7) * (1 - y / 260)) + '"/>'; }
    s += '<circle cx="150" cy="62" r="80" fill="url(#moonh)"/><circle cx="150" cy="62" r="19" fill="#e8e6dc"/><circle cx="144" cy="58" r="4" fill="#cfcabb"/><circle cx="156" cy="68" r="3" fill="#d4cfc0"/><circle cx="153" cy="54" r="2" fill="#d4cfc0"/>';
    s += '<g filter="url(#blur6)" opacity=".5"><ellipse cx="300" cy="78" rx="120" ry="7" fill="#46507a"/><ellipse cx="720" cy="52" rx="160" ry="6" fill="#3b4470"/><ellipse cx="1010" cy="96" rx="130" ry="8" fill="#4a3f68"/></g>';
    let m = 'M0 200'; for (let x = 0; x <= W; x += 30) m += 'L' + x + ' ' + f1(150 + Math.sin(x / 90) * 22 + Math.sin(x / 37) * 9 + R() * 8); s += '<path d="' + m + 'L' + W + ' 300H0Z" fill="url(#mt1)"/>';
    m = 'M0 210'; for (let x = 0; x <= W; x += 24) m += 'L' + x + ' ' + f1(178 + Math.sin(x / 70 + 2) * 16 + R() * 7); s += '<path d="' + m + 'L' + W + ' 300H0Z" fill="url(#mt2)"/><rect y="150" width="' + W + '" height="70" fill="url(#fog)"/>';
    if (rn('tower')) { const tx = 720; s += round(tx, 262, 22, 186, '#5a5d68', '#39404f', 44) + '<rect x="' + (tx - 15) + '" y="82" width="30" height="26" fill="#0e0c0a"/><path d="M' + (tx - 7) + ' 104a7 9 0 0 1 14 0z" fill="#c8952a"/><circle cx="' + tx + '" cy="94" r="44" fill="url(#lampg)"/>' + win(tx - 5, 150, 10, 16, { arch: 1 }) + banner(tx + 24, 120, 16, 44, '#2a3f72', 1); }
    s += stones(0, 186, W, 90, '#3f424d', { rh: 11, sw: 18, moss: 30 }) + crenels(0, 186, W, '#464a56') + '<rect y="186" width="' + W + '" height="90" fill="url(#vshade)"/>';
    for (const tx of [40, 470, 1000]) s += round(tx, 278, 30, 150, '#4a4e5a', '#343a4a', 40) + win(tx - 4, 168, 8, 14, { arch: 1 }) + banner(tx - 8, 200, 16, 40, '#2a3f72', 1);
    for (const tx of [250, 640, 860]) s += torch(tx, 206);
    if (rn('bath')) { const bx = 560; s += stones(bx, 214, 110, 76, '#6a6660', { rh: 9, sw: 12 }) + '<path d="M' + (bx + 6) + ' 216a49 32 0 0 1 98 0z" fill="#4c7a7e" filter="url(#tx)"/><path d="M' + (bx + 6) + ' 216a49 32 0 0 1 98 0z" fill="url(#cyl)"/>' + [0, 1, 2].map(i => '<path d="M' + (bx + 12 + i * 32) + ' 216a17 22 0 0 1 22 -20" stroke="#2c4a4e" stroke-width="1.2" fill="none"/>').join('') + win(bx + 18, 238, 14, 26, { arch: 1 }) + win(bx + 48, 238, 14, 26, { arch: 1 }) + win(bx + 78, 238, 14, 26, { arch: 1 }) + smoke(bx + 36, 182, 7) + smoke(bx + 72, 176, 6); }
    s += '<rect y="256" width="' + W + '" height="60" fill="url(#fog)"/>';
    s += '<rect y="' + (G - 6) + '" width="' + W + '" height="' + (H - G + 6) + '" fill="url(#road)"/>';
    for (let r = 0, y = G - 2; y < H; r++) { const ch = 3 + r * 1.3, cw = 9 + r * 2.4; for (let x = -R() * cw; x < W; x += cw) { const c = sh('#4a433c', (R() - .5) * .35); s += '<ellipse cx="' + f1(x + cw / 2) + '" cy="' + f1(y + ch / 2) + '" rx="' + f1(cw / 2 - 1) + '" ry="' + f1(ch / 2 - .4) + '" fill="' + c + '"/><path d="M' + f1(x + 2) + ' ' + f1(y + ch * .3) + 'q' + f1(cw / 2 - 2) + ' ' + f1(-ch * .3) + ' ' + f1(cw - 4) + ' 0" stroke="#fff" stroke-opacity=".07" fill="none"/>'; } y += ch + .8; }
    s += '<rect y="' + (G - 6) + '" width="' + W + '" height="' + (H - G + 6) + '" fill="url(#vshade)" opacity=".7"/><path d="M0 ' + (G - 3) + 'H' + W + '" stroke="#0e0c0a" stroke-width="3" opacity=".7"/>';
    s += '<g filter="url(#blur2)"><ellipse cx="900" cy="' + (G + 54) + '" rx="40" ry="6" fill="#4a5070" opacity=".35"/><ellipse cx="350" cy="' + (G + 70) + '" rx="34" ry="5" fill="#4a5070" opacity=".3"/></g>';
    // 1. campfire square / barracks
    if (has('barracks')) { const x = 22, w = 196, h = 104;
      s += stones(x, G - 30, w, 30, '#5e5a58', { rh: 10, sw: 14 }) + plaster(x - 4, G - h, w + 8, h - 30, '#a08b6a');
      for (let i = 0; i <= 6; i++) s += beam(x - 4 + i * (w + 8) / 6, G - h, x - 4 + i * (w + 8) / 6, G - 30, 5);
      s += beam(x - 6, G - h, x + w + 6, G - h, 6) + beam(x - 4, G - 66, x + w + 4, G - 66, 5) + beam(x - 4, G - 30, x + w + 4, G - 30, 6);
      for (let i = 0; i < 6; i++) { const bx = x - 4 + i * (w + 8) / 6; s += beam(bx + 3, G - 66, bx + (w + 8) / 6 - 3, G - h + 3, 3); }
      for (let i = 0; i < 6; i++) s += win(x + i * (w + 8) / 6 + 6, G - 60, 14, 22, { shut: '#3b4d3a', box: i % 2 === 0 });
      s += gable(x - 4, G - h, w + 8, 52, '#8a4a34', 10) + win(x + w / 2 - 8, G - h - 34, 16, 18, { arch: 1 });
      s += stones(x + 148, G - h - 66, 16, 46, '#6a4a3c', { rh: 6, sw: 6 }) + '<rect x="' + (x + 146) + '" y="' + (G - h - 68) + '" width="20" height="4" fill="#2a2a2e"/>' + smoke(x + 156, G - h - 74, 7) + door(x + 88, G, 22, 30, { lit: 1 }) + sign(x + 112, G - 92, '⚔');
    } else {
      for (const [x, c] of [[40, '#8e7c5c'], [146, '#7d6c50']]) s += '<g filter="url(#txw)"><path d="M' + x + ' ' + G + 'L' + (x + 28) + ' ' + (G - 46) + 'L' + (x + 72) + ' ' + (G - 46) + 'L' + (x + 80) + ' ' + G + 'Z" fill="' + c + '"/><path d="M' + x + ' ' + G + 'L' + (x + 28) + ' ' + (G - 46) + 'L' + (x + 36) + ' ' + G + 'Z" fill="' + sh(c, -.35) + '"/></g>' +
        [0.3, 0.55, 0.8].map(t => '<path d="M' + f1(x + 28 + t * 44) + ' ' + (G - 46) + 'L' + f1(x + 36 + t * 44) + ' ' + G + '" stroke="#000" stroke-opacity=".18"/>').join('') + '<path d="M' + (x + 28) + ' ' + (G - 50) + 'V' + G + 'M' + (x + 72) + ' ' + (G - 50) + 'V' + G + '" stroke="#3b2a1c" stroke-width="2.4"/><path d="M' + (x + 28) + ' ' + (G - 46) + 'L' + (x - 10) + ' ' + (G + 4) + 'M' + (x + 72) + ' ' + (G - 46) + 'L' + (x + 96) + ' ' + (G + 4) + '" stroke="#b8a888" stroke-width=".7" opacity=".6"/>';
      s += barrel(200, G + 4) + crate(14, G + 6) + crate(28, G + 2, .8);
    }
    { const fx = 120, fy = G + 36, big = rn('fire');
      if (big) s += ringStones(fx, fy, 34) + bench(fx - 92, fy + 10, 40) + bench(fx + 52, fy + 10, 40) + bench(fx - 24, fy + 44, 48);
      else s += '<g filter="url(#txw)"><rect x="' + (fx - 64) + '" y="' + (fy - 2) + '" width="34" height="8" rx="4" fill="#5a3a22"/><rect x="' + (fx + 32) + '" y="' + fy + '" width="34" height="8" rx="4" fill="#5a3a22"/></g>' + ringStones(fx, fy, 22);
      s += fire(fx, fy, big);
      if (rn('statue')) s += stones(fx + 68, fy - 22, 30, 22, '#77787f', { rh: 7, sw: 10 }) + '<rect x="' + (fx + 66) + '" y="' + (fy - 25) + '" width="34" height="4" fill="#8a8b92"/><g style="filter:grayscale(1) brightness(1.35) contrast(.9)">' + K.who(st.hero, fx + 83, fy - 24, 46) + '</g>';
      st.party.forEach((p, i) => { const c = p[0], px = fx + (42 + i * 15) * (i % 2 ? 1 : -1), py = fy + 12 + (i > 1 ? 6 : 0); s += who(c, px, py, 52, px > fx, p[1]); });
      s += K.plaque(fx, H - 40, has('barracks') ? 'The Barracks' : 'Campfire', (rn('fire') ? 'Great Campfire · ' : '') + 'rest, heal, gear');
    }
    // 2. armorer / forge
    { const x = 250, w = 128;
      if (has('forge')) {
        s += stones(x, G - 110, w, 110, '#666a74', { rh: 11, sw: 16, lit: a => -(a - x) / w * .12 }) + gable(x, G - 110, w, 40, '#4a5266', 8) +
          stones(x + 92, G - 182, 26, 76, '#6a4a3c', { rh: 7, sw: 8 }) + '<rect x="' + (x + 89) + '" y="' + (G - 186) + '" width="32" height="6" fill="#2a2a2e"/>' + smoke(x + 104, G - 192, 8) +
          '<path d="M' + (x + 12) + ' ' + G + 'V' + (G - 50) + 'a30 24 0 0 1 60 0V' + G + 'z" fill="#1a0904"/><ellipse cx="' + (x + 42) + '" cy="' + (G - 16) + '" rx="34" ry="24" fill="#ff7a2a" opacity=".65" filter="url(#blur6)"/><ellipse cx="' + (x + 42) + '" cy="' + (G - 10) + '" rx="16" ry="7" fill="#ffd27a" opacity=".8" filter="url(#blur2)"/>' +
          '<path d="M' + (x + 8) + ' ' + G + 'V' + (G - 50) + 'a34 28 0 0 1 68 0V' + G + '" fill="none" stroke="#3d3f47" stroke-width="7" stroke-dasharray="7 2"/><circle cx="' + (x + 42) + '" cy="' + (G + 6) + '" r="70" fill="url(#warm)"/>' +
          win(x + 88, G - 88, 18, 24, { lead: 1 }) + sign(x + 72, G - 104, '⚒') + '<g transform="translate(' + (x + 116) + ' ' + (G - 2) + ')"><path d="M-6 0v-16M6 0v-16M-9 -14h18" stroke="#2a2a30" stroke-width="2"/><path d="M-4 -16l-4 -10M4 -16l4 -10M0 -16v-12" stroke="#8a90a0" stroke-width="2"/></g>';
      } else {
        s += '<path d="M' + (x + 6) + ' ' + G + 'V' + (G - 66) + 'M' + (x + w - 6) + ' ' + G + 'V' + (G - 66) + '" stroke="#3b2a1c" stroke-width="4.5"/>' +
          '<g filter="url(#txw)"><path d="M' + (x - 6) + ' ' + (G - 60) + 'L' + (x + w / 2) + ' ' + (G - 96) + 'L' + (x + w + 6) + ' ' + (G - 60) + 'Z" fill="#9a8a6a"/><path d="M' + (x + w / 2) + ' ' + (G - 96) + 'L' + (x + w + 6) + ' ' + (G - 60) + 'H' + (x + w / 2 + 10) + 'Z" fill="#000" opacity=".22"/></g>' +
          '<path d="M' + (x - 6) + ' ' + (G - 60) + 'h' + (w + 12) + 'v8' + Array.from({ length: 8 }, () => 'l' + f1(-(w + 12) / 16) + ' 5l' + f1(-(w + 12) / 16) + ' -5').join('') + 'z" fill="#7a3a28" filter="url(#txw)"/>' +
          '<rect x="' + (x + 14) + '" y="' + (G - 44) + '" width="' + (w - 28) + '" height="5" fill="#5a3f28"/>' + [0, 1, 2, 3].map(i => '<g transform="translate(' + (x + 26 + i * 24) + ' ' + (G - 40) + ')"><path d="M-6 -16h12l-2 14h-8z" fill="#7b8494"/><path d="M-6 -16h12" stroke="#c0c6d0"/><path d="M-6 -16h12l-2 14h-8z" fill="url(#cyl)"/></g>').join('') +
          crate(x + 4, G + 2) + barrel(x + 108, G + 4);
      }
      s += '<g transform="translate(' + (x + 92) + ' ' + (G + 26) + ')"><ellipse cx="0" cy="8" rx="20" ry="3" fill="#000" opacity=".4"/><path d="M-16 -8h26q8 0 12 -4v6q-6 4 -12 4h-4l-2 4h-12l-2 -4h-6z" fill="#3a3d46"/><path d="M-16 -8h26q8 0 12 -4" stroke="#8a90a0" stroke-width="1"/><rect x="-6" y="0" width="8" height="8" fill="#2b2d34"/><rect x="-12" y="7" width="20" height="3" fill="#2b2d34"/></g>' +
        who('armorer', x + 48, G + 40, 56, true) + K.plaque(x + w / 2, H - 40, has('forge') ? 'The Forge' : 'Armorer', 'upgrade, merge, melt');
    }
    // 3. enchanter / tower
    { const x = 400, w = 110, cx = x + w / 2;
      if (has('tower')) {
        const body = [[cx - 32, G], [cx - 25, G - 206], [cx + 27, G - 202], [cx + 32, G]];
        s += '<clipPath id="tw"><path d="M' + body.map(p => p.join(' ')).join('L') + 'Z"/></clipPath><g clip-path="url(#tw)">' + stones(cx - 34, G - 210, 68, 210, '#5d5a6c', { rh: 10, sw: 12, lit: a => (cx - a) / 34 * .14 }) + '<rect x="' + (cx - 34) + '" y="' + (G - 210) + '" width="68" height="210" fill="url(#cyl)"/></g>' +
          '<path d="M' + (cx - 34) + ' ' + (G - 202) + 'h68v8h-68z" fill="#3a3748"/>' + tiles([[cx - 40, G - 200], [cx + 6, G - 274], [cx + 38, G - 196]], '#3d3360', { tw: 6, th: 5 }) +
          '<path d="M' + (cx + 6) + ' ' + (G - 274) + 'l2 -12" stroke="#2a2a30" stroke-width="2"/><circle cx="' + (cx + 8) + '" cy="' + (G - 290) + '" r="4.5" fill="#f0e0ff"/><circle cx="' + (cx + 8) + '" cy="' + (G - 290) + '" r="30" fill="url(#violet)"/>' +
          win(cx - 7, G - 184, 14, 28, { arch: 1, violet: 1, lead: 1 }) + win(cx - 9, G - 132, 14, 28, { arch: 1, violet: 1, lead: 1 }) + '<g opacity=".7">' + [0, 1, 2, 3, 4].map(() => '<circle cx="' + f1(cx - 30 + R() * 60) + '" cy="' + f1(G - 60 - R() * 130) + '" r="1.4" fill="#e9d5ff"/>').join('') + '</g>' +
          door(cx - 11, G, 22, 36, { frame: '#4a4658' }) + '<path d="M' + (cx - 30) + ' ' + (G - 90) + 'q10 20 -2 50" stroke="#2f4a2a" stroke-width="3" fill="none"/>' + [0, 1, 2, 3, 4, 5].map(i => '<circle cx="' + f1(cx - 30 + Math.sin(i) * 4) + '" cy="' + (G - 86 + i * 8) + '" r="2.4" fill="#3f6b35"/>').join('') + sign(cx + 18, G - 72, '✶', { col: '#d8b4fe', bg: '#2a1f3a' });
      } else {
        s += '<g filter="url(#txw)"><path d="M' + x + ' ' + G + 'L' + (x + 12) + ' ' + (G - 58) + 'L' + cx + ' ' + (G - 104) + 'L' + (x + w - 12) + ' ' + (G - 58) + 'L' + (x + w) + ' ' + G + 'Z" fill="#4a3c66"/><path d="M' + cx + ' ' + (G - 104) + 'L' + (x + w - 12) + ' ' + (G - 58) + 'L' + (x + w) + ' ' + G + 'H' + (cx + 8) + 'Z" fill="#000" opacity=".28"/></g>' +
          [0.2, 0.4, 0.6, 0.8].map(t => '<path d="M' + cx + ' ' + (G - 104) + 'L' + f1(x + t * w) + ' ' + G + '" stroke="#000" stroke-opacity=".15"/>').join('') + '<path d="M' + (x + 12) + ' ' + (G - 58) + 'Q' + cx + ' ' + (G - 48) + ' ' + (x + w - 12) + ' ' + (G - 58) + '" stroke="#c9a040" stroke-width="1.4" fill="none" opacity=".8"/>' +
          '<path d="M' + cx + ' ' + (G - 104) + 'V' + (G - 120) + '" stroke="#2a2a30" stroke-width="2"/><path d="M' + cx + ' ' + (G - 120) + 'l14 4-14 5" fill="#8b6fc0"/><path d="M' + (cx - 20) + ' ' + G + 'Q' + cx + ' ' + (G - 64) + ' ' + (cx + 20) + ' ' + G + 'Z" fill="#160e22"/><ellipse cx="' + cx + '" cy="' + (G - 18) + '" rx="16" ry="18" fill="#a855f7" opacity=".45" filter="url(#blur6)"/><circle cx="' + cx + '" cy="' + (G - 14) + '" r="50" fill="url(#violet)" opacity=".5"/>';
      }
      s += who('enchanter', x + w - 2, G + 40, 56, true) + K.plaque(cx, H - 40, has('tower') ? 'Enchanter’s Tower' : 'Enchanter', 'enchant, disenchant');
    }
    // 4. apothecary
    { const x = 548, w = 104, trim = rn('trim') ? '#d8a840' : '#2a1d12';
      s += '<rect x="' + (x + 4) + '" y="' + (G - 74) + '" width="' + (w - 8) + '" height="74" fill="#4a3220" filter="url(#txw)"/><rect x="' + (x + 4) + '" y="' + (G - 74) + '" width="' + (w - 8) + '" height="74" fill="url(#vshade)"/>';
      for (let r = 0; r < 2; r++) { s += '<rect x="' + (x + 8) + '" y="' + (G - 56 + r * 20) + '" width="' + (w - 16) + '" height="3" fill="#6a4a2c"/>'; for (let i = 0; i < 9; i++) { const c = ['#3fae73', '#d0473b', '#4a8fe8', '#e6b34a', '#b067e0'][(i * 3 + r) % 5], bx = x + 12 + i * 9.4, bh = 7 + (i * 7 + r * 3) % 5; s += '<rect x="' + f1(bx) + '" y="' + f1(G - 56 + r * 20 - bh) + '" width="5.5" height="' + bh + '" rx="1.6" fill="' + c + '" opacity=".9"/><rect x="' + f1(bx + 1.5) + '" y="' + f1(G - 56 + r * 20 - bh - 2.5) + '" width="2.5" height="2.5" fill="#c9b48a"/><path d="M' + f1(bx + 1.2) + ' ' + f1(G - 56 + r * 20 - bh + 1.5) + 'v' + (bh - 3) + '" stroke="#fff" stroke-opacity=".45"/>'; } }
      s += '<g filter="url(#txw)"><path d="M' + (x - 8) + ' ' + (G - 74) + 'L' + (x + 2) + ' ' + (G - 98) + 'H' + (x + w - 2) + 'L' + (x + w + 8) + ' ' + (G - 74) + 'Z" fill="#2f5a45"/>';
      for (let i = 0; i < 7; i += 2) s += '<path d="M' + f1(x - 8 + i * (w + 16) / 7) + ' ' + (G - 74) + 'L' + f1(x + 2 + i * (w - 4) / 7) + ' ' + (G - 98) + 'H' + f1(x + 2 + (i + 1) * (w - 4) / 7) + 'L' + f1(x - 8 + (i + 1) * (w + 16) / 7) + ' ' + (G - 74) + 'Z" fill="#e2d6b8"/>';
      s += '</g><path d="M' + (x - 8) + ' ' + (G - 74) + 'L' + (x + 2) + ' ' + (G - 98) + 'H' + (x + w - 2) + 'L' + (x + w + 8) + ' ' + (G - 74) + 'Z" fill="url(#vshade)" opacity=".6"/>';
      for (let i = 0; i < 7; i++) s += '<path d="M' + f1(x - 8 + i * (w + 16) / 7) + ' ' + (G - 74) + 'h' + f1((w + 16) / 7) + 'v5a' + f1((w + 16) / 14) + ' 5 0 0 1 ' + f1(-(w + 16) / 7) + ' 0z" fill="' + (i % 2 ? '#2f5a45' : '#e2d6b8') + '" stroke="' + trim + '" stroke-width=".9"/>';
      s += '<rect x="' + (x - 4) + '" y="' + (G - 28) + '" width="' + (w + 8) + '" height="28" fill="#5a3a22" filter="url(#txw)"/><path d="M' + (x - 4) + ' ' + (G - 28) + 'h' + (w + 8) + '" stroke="#8a6a44" stroke-width="2"/><rect x="' + (x - 4) + '" y="' + (G - 28) + '" width="' + (w + 8) + '" height="28" fill="url(#vshade)"/>' +
        '<g transform="translate(' + (x + 12) + ' ' + (G - 30) + ')"><rect x="0" y="-8" width="10" height="8" rx="2" fill="#3fae73"/><rect x="14" y="-11" width="7" height="11" rx="2" fill="#d0473b"/><path d="M80 0q4 -10 8 0z" fill="#c9b48a"/></g>' + lantern(x + w + 2, G - 64) + barrel(x - 22, G + 4) + crate(x + w + 10, G + 6);
      s += who('healer', x + w / 2, G - 4, 52, true) + K.plaque(x + w / 2, H - 40, 'Store', 'apothecary · tonics, oil');
    }
    // 5. Pip's wagon + Gulp (NP+)
    if (st.np) { const x = 672;
      s += '<g transform="translate(' + x + ' ' + (G + 8) + ')"><rect x="0" y="-60" width="80" height="42" fill="#6a3a22" filter="url(#txw)"/>' + [1, 2, 3, 4, 5, 6, 7].map(i => '<path d="M' + (i * 10) + ' -60v42" stroke="#3a1e10" stroke-width=".8"/>').join('') +
        '<rect x="0" y="-60" width="80" height="42" fill="none" stroke="#c9a040" stroke-width="1.6"/><path d="M-5 -60Q40 -96 85 -60Z" fill="#245a4a" filter="url(#txw)"/><path d="M-5 -60Q40 -96 85 -60" stroke="#c9a040" stroke-width="1.6" fill="none"/>' + [0, 1, 2, 3, 4].map(i => '<path d="M' + (8 + i * 16) + ' -64q0 -14 0 -20" stroke="#163a30" stroke-width="1" opacity=".7"/>').join('') +
        win(44, -52, 16, 16, { lead: 1 }) + '<path d="M8 -46h22v18h-22z" fill="#3a1e10"/><text x="19" y="-33" font-size="11" text-anchor="middle" fill="#e6c160" font-family="Georgia,serif">⚄</text>' +
        [14, 64].map(cx => '<g transform="translate(' + cx + ' -10)"><circle r="12" fill="none" stroke="#3a2412" stroke-width="3.5"/><circle r="12" fill="none" stroke="#7a5532" stroke-width="1.2"/>' + [0, 1, 2, 3, 4, 5].map(k => '<path d="M0 0L' + f1(Math.cos(k * 1.047) * 11) + ' ' + f1(Math.sin(k * 1.047) * 11) + '" stroke="#5a3a22" stroke-width="1.4"/>').join('') + '<circle r="2.4" fill="#2a2a30"/></g>').join('') + '<path d="M80 -24l24 10" stroke="#3a2412" stroke-width="3"/></g>' +
        lantern(x + 2, G - 50) + who('dicer', x + 98, G + 40, 56, true) + '<g transform="translate(' + (x + 128) + ' ' + (G + 48) + ')"><path d="M-6 0q20 -18 40 0z" fill="#c8952a"/>' + Array.from({ length: 14 }, () => '<ellipse cx="' + f1(-2 + R() * 32) + '" cy="' + f1(-2 - R() * 10) + '" rx="2.8" ry="1.4" fill="' + (R() < .5 ? '#f5c242' : '#d8a33a') + '" stroke="#7a5a1a" stroke-width=".5"/>').join('') + '</g>' +
        who('gulp', x + 142, G + 44, 40, true) + K.plaque(x + 72, H - 40, 'Pip &amp; Gulp', 'crates, curios, the mimic');
    }
    // 6. guild yard
    { const x = 830, w = 120;
      if (has('maproom')) s += stones(x, G - 36, w, 36, '#625e5a', { rh: 9, sw: 14 }) + plaster(x, G - 100, w, 64, '#9a8566') + beam(x, G - 100, x + w, G - 100, 6) + beam(x, G - 36, x + w, G - 36, 6) + beam(x, G - 100, x, G - 36, 5) + beam(x + w, G - 100, x + w, G - 36, 5) + gable(x, G - 100, w, 44, '#8a4a34', 9) + win(x + 14, G - 90, 24, 44, { arch: 1, lead: 1 }) + win(x + 82, G - 90, 24, 44, { arch: 1, lead: 1 }) + door(x + 49, G, 22, 32, { lit: 1 });
      else if (st.holdOpen) {
        s += stones(x + 4, G - 18, w - 8, 18, '#625e5a', { rh: 9, sw: 14 }) + [0, 1, 2, 3].map(i => beam(x + 6 + i * 36, G - 18, x + 6 + i * 36, G - 104 + (i % 2) * 18, 5)).join('') + beam(x - 4, G - 64, x + w + 4, G - 64, 4) + beam(x - 4, G - 96, x + w - 30, G - 96, 4) + beam(x + 6, G - 18, x + 114, G - 64, 3) + beam(x + 6, G - 64, x + 114, G - 18, 3) +
          '<path d="M' + (x + 60) + ' ' + (G - 112) + 'V' + (G - 64) + '" stroke="#b8a888" stroke-width=".8"/><rect x="' + (x + 54) + '" y="' + (G - 64) + '" width="12" height="9" fill="#7a5532"/>' + crate(x + w + 4, G + 6) + '<g transform="translate(' + (x + 8) + ' ' + (G + 8) + ')"><path d="M0 0l30 -4" stroke="#7a5532" stroke-width="3"/><path d="M4 2l30 -4" stroke="#6a4426" stroke-width="3"/></g>' +
          '<g transform="translate(' + (x + w / 2) + ' ' + (G + 16) + ')"><path d="M-2 -18v20" stroke="#3b2a1c" stroke-width="3"/><rect x="-28" y="-30" width="56" height="16" rx="2" fill="#c8952a" stroke="#4a3010"/><text y="-18.5" text-anchor="middle" font-size="9.5" fill="#1a120b" font-family="Inter,system-ui,sans-serif" font-weight="800" letter-spacing="1">BUILD</text></g>';
      }
      if (has('gate')) s += stones(x + w + 8, G - 128, 30, 128, '#666a74', { rh: 10, sw: 10 }) + gable(x + w + 8, G - 128, 30, 24, '#4a5266', 5) + '<path d="M' + (x + w + 16) + ' ' + (G - 116) + 'a7 9 0 0 1 14 0v8h-14z" fill="#0e0c0a"/><path d="M' + (x + w + 17) + ' ' + (G - 108) + 'a6 8 0 0 1 12 0z" fill="#c8952a"/>' + banner(x + w + 15, G - 90, 16, 38, '#6a2a2a', 0);
      if (has('maproom') || st.holdOpen) s += K.plaque(x + w / 2 + (has('gate') ? 10 : 0), H - 40, has('maproom') ? 'Map Room' : 'Building site', has('gate') ? 'Expedition Gate' : (has('maproom') ? '' : 'Map Room · ready to build'), has('maproom') ? '' : 'new');
      else s += barrel(x + 20, G + 4) + barrel(x + 34, G + 2, .9) + crate(x + 60, G + 6) + crate(x + 64, G - 10, .8);
    }
    // 7. gatehouse + the stair down to the Rift
    { const gx = 1080;
      s += '<circle cx="' + gx + '" cy="' + (G - 60) + '" r="170" fill="url(#violet)" opacity=".55"/>' + stones(gx - 92, 116, 184, G - 116, '#5e6270', { rh: 11, sw: 16, moss: 12 }) + crenels(gx - 98, 116, 196, '#646876') + '<rect x="' + (gx - 92) + '" y="116" width="184" height="' + (G - 116) + '" fill="url(#vshade)"/>';
      s += '<path d="M' + (gx - 48) + ' ' + G + 'V' + (G - 112) + 'a48 48 0 0 1 96 0V' + G + 'Z" fill="url(#riftc)"/>';
      for (let i = 0; i < 9; i++) { const y = G - 6 - i * 7.5, ww = 88 - i * 7; s += '<rect x="' + f1(gx - ww / 2) + '" y="' + f1(y) + '" width="' + f1(ww) + '" height="3.4" fill="#2a1450" opacity="' + f1(.9 - i * .08) + '"/><path d="M' + f1(gx - ww / 2) + ' ' + f1(y) + 'h' + f1(ww) + '" stroke="#e6c6ff" stroke-opacity="' + f1(.5 - i * .05) + '" stroke-width=".8"/>'; }
      s += '<g filter="url(#blur6)"><ellipse cx="' + gx + '" cy="' + (G - 80) + '" rx="26" ry="34" fill="#f5e8ff" opacity=".55"/></g>';
      for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI, r1 = 48, r2 = 62, c = sh('#6a6e7c', (R() - .5) * .2); s += '<path d="M' + f1(gx + Math.cos(a - .12) * r1) + ' ' + f1(G - 112 + Math.sin(a - .12) * r1) + 'L' + f1(gx + Math.cos(a - .12) * r2) + ' ' + f1(G - 112 + Math.sin(a - .12) * r2) + 'L' + f1(gx + Math.cos(a + .12) * r2) + ' ' + f1(G - 112 + Math.sin(a + .12) * r2) + 'L' + f1(gx + Math.cos(a + .12) * r1) + ' ' + f1(G - 112 + Math.sin(a + .12) * r1) + 'Z" fill="' + c + '" stroke="#24252c" stroke-width="1"/>'; }
      s += '<rect x="' + (gx - 62) + '" y="' + (G - 112) + '" width="14" height="112" fill="#4f525d" filter="url(#tx)"/><rect x="' + (gx + 48) + '" y="' + (G - 112) + '" width="14" height="112" fill="#4f525d" filter="url(#tx)"/>';
      s += '<g>' + [0, 1, 2, 3, 4, 5, 6].map(i => '<path d="M' + (gx - 40 + i * 13.3) + ' ' + (G - 160 + Math.abs(i - 3) * 3) + 'v30l-2 5h4l-2 -5" stroke="#1c1d24" stroke-width="3" fill="#1c1d24"/>').join('') + '<path d="M' + (gx - 44) + ' ' + (G - 150) + 'h88M' + (gx - 44) + ' ' + (G - 138) + 'h88" stroke="#1c1d24" stroke-width="2.4"/></g>';
      s += win(gx - 72, 142, 10, 18, { arch: 1 }) + win(gx + 62, 142, 10, 18, { arch: 1 }) + banner(gx - 30, 124, 18, 44, '#2a3f72', 1) + banner(gx + 12, 124, 18, 44, '#2a3f72', 1) +
        
        '<path d="M' + (gx - 48) + ' ' + G + 'L' + (gx - 130) + ' ' + H + 'H' + (gx + 130) + 'L' + (gx + 48) + ' ' + G + 'Z" fill="#8b5cf6" opacity=".12"/>' + torch(gx - 76, G - 70) + torch(gx + 76, G - 70) + who('riftkeeper', gx - 66, G + 42, 58, false) + K.plaque(gx, H - 40, 'The Rift Gate', 'the stair down · Mythic gear');
    }
    if (rn('garden')) { s += '<path d="M200 214Q420 256 640 222Q820 254 990 218" fill="none" stroke="#141418" stroke-width="1.4"/>';
      for (let i = 0; i < 18; i++) { const t = i / 17, x = 200 + t * 790, y = (t < .557 ? 214 + Math.sin(t / .557 * Math.PI) * 32 : 222 + Math.sin((t - .557) / .443 * Math.PI) * 28) + 8; s += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="16" fill="url(#lampg)" opacity=".7"/><path d="M' + f1(x) + ' ' + f1(y - 8) + 'v3" stroke="#141418"/><ellipse cx="' + f1(x) + '" cy="' + f1(y) + '" rx="3.4" ry="4.4" fill="' + (i % 3 ? '#ffcf7a' : '#bff5d0') + '"/>'; }
      for (const px of [232, 386, 532, 812]) { s += '<rect x="' + (px - 14) + '" y="' + (G + 2) + '" width="28" height="9" fill="#4a4a52" filter="url(#tx)"/>'; for (let i = 0; i < 6; i++) { const fx = px - 11 + i * 4.4, fy = G - 2 - R() * 6; s += '<path d="M' + f1(fx) + ' ' + (G + 2) + 'V' + f1(fy) + '" stroke="#3f6b35"/><circle cx="' + f1(fx) + '" cy="' + f1(fy) + '" r="8" fill="#bff5d0" opacity=".12"/><circle cx="' + f1(fx) + '" cy="' + f1(fy) + '" r="2.1" fill="#bff5d0"/>'; } } }
    if (rn('fount')) { const fx = 590, fy = G + 22; s += '<ellipse cx="' + fx + '" cy="' + (fy + 4) + '" rx="30" ry="6" fill="#000" opacity=".4"/><path d="M' + (fx - 28) + ' ' + fy + 'v-8h56v8a28 6 0 0 1 -56 0z" fill="#6e6c72" filter="url(#tx)"/><ellipse cx="' + fx + '" cy="' + (fy - 8) + '" rx="28" ry="6" fill="#7e7c84"/><ellipse cx="' + fx + '" cy="' + (fy - 8) + '" rx="24" ry="4.5" fill="#2f6f9e"/><ellipse cx="' + (fx - 6) + '" cy="' + (fy - 9) + '" rx="10" ry="1.4" fill="#9fd6ec" opacity=".5"/><rect x="' + (fx - 3) + '" y="' + (fy - 34) + '" width="6" height="26" fill="#7e7c84"/><ellipse cx="' + fx + '" cy="' + (fy - 34) + '" rx="10" ry="3" fill="#7e7c84"/>' + [0, 1, 2, 3, 4, 5, 6].map(q => '<circle cx="' + (fx - 12 + q * 4) + '" cy="' + (fy - 38 + Math.abs(q - 3) * 5) + '" r="1.5" fill="#f5c242"/>').join('') + '<path d="M' + (fx - 2) + ' ' + (fy - 36) + 'q-10 4 -14 22M' + (fx + 2) + ' ' + (fy - 36) + 'q10 4 14 22" stroke="#9fd6ec" stroke-width="1" fill="none" opacity=".7"/>'; }
    if (rn('moth')) s += '<circle cx="186" cy="' + (G - 8) + '" r="14" fill="url(#lampg)"/><ellipse cx="182" cy="' + (G - 8) + '" rx="5" ry="3" fill="#ead9b0" transform="rotate(-25 182 ' + (G - 8) + ')"/><ellipse cx="190" cy="' + (G - 8) + '" rx="5" ry="3" fill="#ead9b0" transform="rotate(25 190 ' + (G - 8) + ')"/><rect x="185.4" y="' + (G - 11) + '" width="1.4" height="6" fill="#5a3a22"/>';
    for (const lx of [234, 386, 532, 812]) s += lampPost(lx, G + 2, 78);
    // v193 building ranks: a line of gold pennants over the roof, one for each rank past the first
    const RANK_AT = { barracks: [70, 178, 108], forge: [276, 150, 82], tower: [424, 158, 76], gate: [954, 168, 50], maproom: [842, 176, 96] };
    for (const id in RANK_AT) { const n = ((st.rank || {})[id] || 1) - 1; if (n < 1 || (st.broke || {})[id]) continue; const [x, y, w] = RANK_AT[id];
      s += '<path d="M' + x + ' ' + y + 'Q' + (x + w / 2) + ' ' + (y + 12) + ' ' + (x + w) + ' ' + y + '" fill="none" stroke="#c9a040" stroke-width="1.4"/>';
      for (let i = 0; i < n; i++) { const t = (i + 1) / (n + 1), px = x + w * t, py = y + 24 * t * (1 - t); s += '<path d="M' + f1(px - 6) + ' ' + f1(py) + 'h12l-6 17z" fill="#f0b84a" stroke="#6a4412" stroke-width=".9"/>'; } }
    // a building broken by a night raid: fire on the roof, smoke, and boards across the door
    const FIRE_AT = { barracks: [122, 226, 122, 330], forge: [318, 222, 312, 300], tower: [460, 200, 455, 312], gate: [976, 214, 978, 316], maproom: [890, 236, 890, 312] };
    for (const id in st.broke || {}) { const f = FIRE_AT[id]; if (!f || !has(id)) continue; const [x, y, dx, dy] = f;
      s += '<circle cx="' + x + '" cy="' + y + '" r="80" fill="url(#warm)"/><g fill="#120b0a" opacity=".55"><circle cx="' + (x + 6) + '" cy="' + (y - 52) + '" r="11"/><circle cx="' + (x + 18) + '" cy="' + (y - 74) + '" r="15"/><circle cx="' + (x + 34) + '" cy="' + (y - 100) + '" r="19"/></g>' +
        [[-26, 6, .8], [0, 0, 1.15], [26, 8, .75]].map(([a, b, k]) => '<g transform="translate(' + (x + a) + ' ' + (y + b) + ') scale(' + k + ')"><path d="M0 0C-16 -4 -14 -24 -4 -34C-4 -24 4 -26 3 -44C16 -30 18 -6 0 0Z" fill="#f0642a"/><path d="M0 -2C-8 -5 -7 -15 0 -23C7 -14 8 -5 0 -2Z" fill="#ffd25e"/></g>').join('') +
        '<g stroke="#6a4526" stroke-width="6" stroke-linecap="round"><path d="M' + (dx - 26) + ' ' + (dy + 18) + 'l52 -36M' + (dx - 26) + ' ' + (dy - 18) + 'l52 36"/></g>'; }
    s += '<rect width="' + W + '" height="' + H + '" fill="url(#grade)" style="mix-blend-mode:multiply" opacity=".28" pointer-events="none"/><rect width="' + W + '" height="' + H + '" fill="url(#vig2)" pointer-events="none"/>';
    const pl = []; s = s.replace(/<g class="hplq">.*?<\/g>/g, m => { pl.push(m); return ''; });
    return s + pl.join('') + '</svg>';
  }

  // tap targets: [id, x0, x1] across the street (y covers the whole lot, roof to plaque)
  const LOTS = st => [['camp', 8, 236], ['arm', 240, 392], ['ench', 392, 528], ['store', 528, 666]]
    .concat(st.np ? [['dicer', 666, 792], ['gulp', 792, 832]] : []).concat(st.holdOpen ? [['works', 832, 990]] : []).concat([['portal', 990, 1192]]);
  window.LHHold = { svg: scene, LOTS, W: 1200, H: 420 };
})();
