// node tests/ui/webdrag.ui.js
// Kyvia, Discord 26 Dec 2026: dragging the Skill Web "flickers" and stops after half a second. The panel refresh rebuilt
// the whole map under the pointer. A slow drag must follow the pointer all the way, and a tap must still pick a node.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('skill web drag');
const SAVE = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Test', 'unsworn'); s.maxFloor = s.maxFloorEver = s.floor = 51; s.kindling = 40; s.levels.you = 100; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, SAVE); await pg.waitForTimeout(800); await clear(pg);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="rekindle"]').click()); await pg.waitForTimeout(300);
    await pg.evaluate(() => document.querySelector('.subseg [data-v="tree"]').click()); await pg.waitForTimeout(400);
    await pg.evaluate(() => { document.getElementById('wmap').scrollIntoView({ block: 'center' }); window.__svg = document.getElementById('wsvg'); });
    const at = () => pg.evaluate(() => document.getElementById('wg').getAttribute('transform').match(/translate\((\S+) (\S+)\)/).slice(1).map(Number));
    const box = await pg.evaluate(() => { const r = document.getElementById('wsvg').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    const x0 = box.x + box.w * 0.3, y0 = box.y + box.h * 0.4, a = await at();
    await pg.mouse.move(x0, y0); await pg.mouse.down();
    for (let i = 1; i <= 40; i++) { await pg.mouse.move(x0 + i * 3, y0 + i * 2); await pg.waitForTimeout(60);
      if (i === 20) await pg.evaluate(() => { window.LHDebug.S.kindling += 1; }); }
    const b = await at(); await pg.mouse.up();
    T.ok(Math.abs(b[0] - a[0] - 120) <= 4 && Math.abs(b[1] - a[1] - 80) <= 4, `${size}: a 2.4 s drag follows the pointer (${(b[0] - a[0]).toFixed(0)}, ${(b[1] - a[1]).toFixed(0)} of 120, 80)`);
    await pg.waitForTimeout(1500);
    const k = await pg.evaluate(() => [window.LHDebug.S.kindling, +document.querySelector('#skills .kbal b').textContent]);
    T.ok(k[0] === k[1] && k[0] > 40, `${size}: the Kindling count catches up after the drag (${k})`);
    // idle: the map is left alone when nothing changed
    await pg.evaluate(() => { window.__svg = document.getElementById('wsvg'); }); await pg.waitForTimeout(1500);
    T.ok(await pg.evaluate(() => window.__svg === document.getElementById('wsvg')), `${size}: an idle map is not rebuilt`);
    // a press that ends outside the map leaves nothing stuck
    await pg.mouse.move(x0, y0); await pg.mouse.down(); await pg.mouse.move(box.x + box.w / 2, Math.max(1, box.y - 30), { steps: 3 }); await pg.mouse.up();
    const c = await at(); await pg.mouse.move(x0 + 40, y0 + 40, { steps: 4 }); const d = await at();
    T.ok(c[0] === d[0] && c[1] === d[1], `${size}: letting go outside the map ends the drag`);
    await pg.evaluate(() => document.querySelector('[data-wz="home"]').click()); await pg.waitForTimeout(100);
    const n = await pg.evaluate(() => { const m = document.getElementById('wsvg').getBoundingClientRect(); for (const g of document.querySelectorAll('#wsvg [data-wn]')) { const r = g.querySelector('.hit').getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, e = document.elementFromPoint(x, y);
      if (x > m.left + 20 && x < m.right - 60 && y > m.top + 20 && y < m.bottom - 20 && e && e.closest('[data-wn]') === g) return { id: g.dataset.wn, x, y }; } return null; });
    await pg.mouse.click(n.x, n.y); await pg.waitForTimeout(200);
    T.ok(await pg.evaluate(id => { const g = document.querySelector('#wsvg .wn.sel'); return !!g && g.dataset.wn === id && !document.querySelector('.winfo.empty'); }, n.id), `${size}: a real tap still picks a node`);
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 3).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
