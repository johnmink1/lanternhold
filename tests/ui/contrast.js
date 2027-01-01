// Finds text that is hard to read against what is painted behind it. CONTRAST=file on any tests/ui check runs it over every
// screen that check opens and adds what it finds to the file; tests/ui/paper.ui.js runs it over the main screens.
// Runs in the page. Pictures behind text can't be judged and are skipped; so is text that is switched off or fading.
module.exports = function scan() {
  const PAPER = [214, 193, 147], WOOD = [62, 41, 25], found = {};
  const cx = window.__cx = window.__cx || Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), memo = window.__cm = window.__cm || {};
  const rgba = c => { if (memo[c]) return memo[c]; cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return memo[c] = [d[0], d[1], d[2], d[3] / 255]; };
  const nums = s => (s.match(/(?:rgba?|color|oklch|oklab)\([^)]*\)/g) || []).map(rgba);
  const lum = c => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
  const layer = cs => { // what one element paints, or 'art'
    const im = cs.backgroundImage; if (/paper\/parch/.test(im)) return document.documentElement.classList.contains('dark') ? [40, 30, 21, 1] : [...PAPER, 1]; if (/paper\/sign/.test(im)) return [...WOOD, 1];
    if (/url\(/.test(im) && !/data:image\/svg/.test(im)) return 'art';
    const g = nums(im).filter(c => c[3] > 0), bc = nums(cs.backgroundColor)[0] || [0, 0, 0, 0]; if (!g.length) return bc;
    if (/radial/.test(im) && !/linear/.test(im)) return bc; // spots of light
    const a = g.reduce((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2], s[3] + c[3]], [0, 0, 0, 0]).map(v => v / g.length), base = over(a, bc[3] ? bc : a); return [...base, Math.max(a[3], bc[3])];
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    const t = n.data.trim(), e = n.parentElement; if (!t || !e || /^(SCRIPT|STYLE|OPTION|TITLE)$/.test(e.tagName) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (e.closest('[disabled],.arena,.coach,.toasts,#toasts,svg')) continue;
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const cs = getComputedStyle(e), fg = nums(cs.color)[0]; if (!fg || fg[3] < .2 || /text/.test(cs.webkitBackgroundClip || '')) continue;
    const ls = []; let art = false; for (let x = e; x; x = x.parentElement) { const l = layer(getComputedStyle(x)); if (l === 'art') { art = true; break; } if (l[3] > 0) ls.push(l); if (l[3] > .97) break; }
    if (art) continue; let bg = [20, 14, 10]; for (const l of ls.reverse()) bg = over(l, bg);
    let op = 1; for (let x = e; x; x = x.parentElement) op *= +getComputedStyle(x).opacity; if (op < .35) continue; // on its way in or out
    const f = over([fg[0], fg[1], fg[2], fg[3] * op], bg), a = lum(f), b = lum(bg), c = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.6 && +cs.fontWeight >= 700);
    if (c >= (big || op < .97 ? 3 : 4)) continue;
    const nm = x => x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + [...x.classList].slice(0, 4).map(k => '.' + k).join(''), p = []; for (let x = e; x && x !== document.body && p.length < 4; x = x.parentElement) p.unshift(nm(x));
    const k = p.join(' > ').replace(/\d+/g, '#'); if (!found[k]) found[k] = { k, c: +c.toFixed(2), fg: f.map(Math.round).join(), bg: bg.map(Math.round).join(), s: getComputedStyle(e).colorScheme, t: t.slice(0, 40) };
  }
  return Object.values(found);
};
