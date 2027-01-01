/* lh-build 202701010842 */
/* Lanternhold: the "share my hero" picture (John, 1 Jan 2027). Everything is drawn in the browser, nothing is uploaded.
   LHCard.draw(d) -> Promise of a 1200x630 canvas (the size link previews use, readable at phone width).
   d: { name, title, cls, hue, clsName, clsColor, tags: [], pet: { art, hue, size } | null, banner: svg text, stats: [[label, value]],
        head: heading over the rows, rows: [{ img, name, note, rar }] }. */
(function (root) {
  const W = 1200, H = 630, RAR = { common: '#d6cbba', fine: '#8fcf6a', rare: '#6cb6ff', epic: '#c78bff', set: '#f2c45a', legend: '#ff8a3d', mythic: '#ff5c86' };
  const pics = {};
  const pic = src => pics[src] || (pics[src] = new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => { delete pics[src]; ok(null); }; im.src = src; }));
  const until = (f, ms) => new Promise(ok => { const t0 = Date.now(), go = () => { let r = false; try { r = f(); } catch (e) {} if (r || Date.now() - t0 > ms) ok(r); else setTimeout(go, 40); }; go(); });
  const soon = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]);
  const T = '"Cinzel","Georgia",serif', B = '"Inter","Segoe UI",system-ui,sans-serif';

  async function draw(d) {
    const SP = root.LHSprites, RIG = root.LHRig, BEAST = root.LHBeast, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
    // svg text gets a size of its own: without one some browsers draw it at 0x0
    const ban = d.banner ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.banner.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="288" ')) : '';
    const [wall, lamp, flag, ...icons] = await Promise.all(['paper/wall.webp', 'paper/lantern.svg', ban, ...d.rows.map(r => r.img)].map(s => s ? pic(s) : null)
      .concat(document.fonts ? [soon(Promise.all([document.fonts.load('700 60px Cinzel'), document.fonts.load('700 20px Inter'), document.fonts.load('500 20px Inter')]).catch(() => {}), 2500)] : []));
    // Hero and pet: the jointed art the fights use; the still picture if it isn't loaded in time.
    const heroOn = RIG && RIG.has(d.cls) && await until(() => RIG.ready(d.cls, d.hue), 3000);
    const petOn = d.pet && BEAST && BEAST.has(d.pet.art) && await until(() => BEAST.ready(d.pet.art, d.pet.hue), 3000);

    c.fillStyle = '#120c08'; c.fillRect(0, 0, W, H);
    if (wall) for (let x = 0; x < W; x += 560) c.drawImage(wall, x, -20, 560, 420), c.drawImage(wall, x, 400, 560, 420);
    c.fillStyle = 'rgba(12,8,5,.42)'; c.fillRect(0, 0, W, H);
    let g = c.createRadialGradient(310, 300, 30, 310, 300, 430); g.addColorStop(0, 'rgba(255,176,80,.5)'); g.addColorStop(.6, 'rgba(255,150,60,.16)'); g.addColorStop(1, 'rgba(255,150,60,0)');
    c.fillStyle = g; c.fillRect(0, 0, 760, H);
    g = c.createLinearGradient(0, 470, 0, 560); g.addColorStop(0, 'rgba(8,5,3,.2)'); g.addColorStop(1, 'rgba(8,5,3,.85)'); c.fillStyle = g; c.fillRect(0, 470, W, H - 470);
    g = c.createLinearGradient(540, 0, 660, 0); g.addColorStop(0, 'rgba(16,10,7,0)'); g.addColorStop(1, 'rgba(16,10,7,.9)'); c.fillStyle = g; c.fillRect(540, 0, W - 540, H);

    if (flag) c.drawImage(flag, 478, 24, 84, 126);
    if (lamp) { c.save(); c.shadowColor = 'rgba(255,180,80,.9)'; c.shadowBlur = 40; c.drawImage(lamp, 56, -24, 52, 229); c.restore(); }
    const ground = 522, hx = d.pet ? 205 : 300;
    const still = (n, hue, x, h, flip) => { const im = SP.render(n, 8, hue); if (!im || !im.height) return; const w = im.width / im.height * h; c.save(); c.translate(x, ground); if (flip) c.scale(-1, 1); c.drawImage(im, -w / 2, -h, w, h); c.restore(); };
    if (!(heroOn && RIG.draw(c, d.cls, d.hue, hx, ground, 2.15, { t: .4, calm: .35 }))) still(d.cls, d.hue, hx, 325);
    if (d.pet) {
      const u = 2.3 * d.pet.size, X = petOn && BEAST.C[d.pet.art], gr = X && (X.grid || [80, 150, 1]);
      if (!(X && BEAST.draw(c, d.pet.art, d.pet.hue, 440 - (gr[0] - 50) * u, ground, u / gr[2], { t: .4, calm: .35, flip: 1, shadow: true }))) still(d.pet.art, d.pet.hue, 440, 230 * d.pet.size, true);
    }

    const X0 = 640, XW = 508, text = (s, x, y, font, col, max, sp) => { c.font = font; c.fillStyle = col; if ('letterSpacing' in c) c.letterSpacing = sp || '0px'; let t = String(s); if (max && c.measureText(t).width > max) { while (t.length > 1 && c.measureText(t + '…').width > max) t = t.slice(0, -1); t = t.trim() + '…'; } c.fillText(t, x, y); const w = c.measureText(t).width; return w; };
    c.textBaseline = 'alphabetic';
    let fs = 62; do { c.font = '700 ' + fs + 'px ' + T; } while (c.measureText(d.name).width > XW && (fs -= 2) > 30);
    text(d.name, X0, 98, '700 ' + fs + 'px ' + T, '#ffe2ad', XW);
    let y = 134;
    if (d.title) { text(d.title, X0, y, 'italic 500 23px ' + B, '#d8c6a2', XW); y += 16; } else y -= 18;
    let x = X0;
    for (const [t, col] of [[d.clsName, d.clsColor]].concat(d.tags.map(t => [t, '#ffbe55']))) {
      c.font = '700 19px ' + B; const w = c.measureText(t.toUpperCase()).width + 30; c.strokeStyle = col; c.globalAlpha = .7; c.lineWidth = 2; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, 36, 18); else c.rect(x, y, w, 36); c.stroke(); c.globalAlpha = 1;
      text(t.toUpperCase(), x + 15, y + 25, '700 19px ' + B, col); x += w + 12;
    }
    y += 62;
    const tw = (XW - 24) / 3;
    d.stats.forEach(([k, v], i) => { const tx = X0 + i * (tw + 12); c.fillStyle = 'rgba(255,214,150,.09)'; c.strokeStyle = 'rgba(168,119,56,.7)'; c.lineWidth = 1.5; c.beginPath(); c.rect(tx, y, tw, 84); c.fill(); c.stroke();
      let vs = 32; if ('letterSpacing' in c) c.letterSpacing = '0px'; do c.font = '700 ' + vs + 'px ' + B; while (c.measureText(v).width > tw - 24 && --vs > 18);
      text(v, tx + 14, y + 42, '700 ' + vs + 'px ' + B, '#fff3dc', tw - 24); text(k, tx + 14, y + 69, '500 18px ' + B, '#c9b794', tw - 24); });
    y += 118;
    if (d.rows.length) { text(d.head, X0, y, '700 20px ' + T, '#ffbe55', XW, '2px'); y += 12; }
    d.rows.forEach((r, i) => { const im = icons[i], col = RAR[r.rar] || '#fff3dc', off = r.img ? 62 : 0;
      if (r.img) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(X0, y, 50, 50); c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(X0, y, 50, 50); if (im) c.drawImage(im, X0 + 3, y + 3, 44, 44); }
      const nw = r.note ? (c.font = '700 22px ' + B, 'letterSpacing' in c && (c.letterSpacing = '0px'), c.measureText(r.note).width) : 0;
      text(r.name, X0 + off, y + 33, '600 22px ' + B, r.rar ? col : '#d8c6a2', XW - off - nw - 14); if (r.note) text(r.note, X0 + XW - nw, y + 33, '700 22px ' + B, '#fff3dc'); y += r.img ? 58 : 44; });

    // The way back to the game: the address is on the picture too, because many apps drop the link that came with it.
    c.fillStyle = 'rgba(10,6,4,.94)'; c.fillRect(0, 548, W, H - 548); c.fillStyle = '#a87738'; c.fillRect(0, 548, W, 2);
    text('LANTERNHOLD', 48, 600, '700 34px ' + T, '#ffe2ad', 0, '3px');
    c.font = '600 24px ' + B; if ('letterSpacing' in c) c.letterSpacing = '0px'; const a = 'Play free: ', b = 'lanternhold.born2gamellc.com', bw = c.measureText(b).width, aw = c.measureText(a).width;
    text(b, W - 52 - bw, 598, '600 24px ' + B, '#ffbe55'); text(a, W - 52 - bw - aw, 598, '600 24px ' + B, '#e9dcc2');
    c.strokeStyle = '#3a2413'; c.lineWidth = 16; c.strokeRect(0, 0, W, H); c.strokeStyle = '#a87738'; c.lineWidth = 3; c.strokeRect(9, 9, W - 18, H - 18);
    return cv;
  }
  root.LHCard = { draw, W, H };
})(window);
