// node tests/ui/nests.ui.js   (SHOTS=dir to save screenshots)
// Hatchery nests (John's screenshots, 30 Dec 2026): "take out" is readable, a full nest says what to do about it, and an
// egg left in the second nest always stays in sight, and the nest stays open in a New Playthrough.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('nests ui');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 51; s.dust = 5000;
  const now = Date.now();
  s.pets = { first: now, n: 20, got: {}, walk: 'p1', eggs: [{ id: 'e5', k: 'ember', r: 'common', at: now }, { id: 'e6', k: 'ember', r: 'common', at: now }],
    nest: [{ id: 'e8', k: 'ember', r: 'fine', at: now, warm: now, done: now + 3 * 36e5 }], list: [{ id: 'p1', k: 'ember', r: 'common', name: 'Drakeling', g: 7200, at: now }] };
  return s; };
const open = async pg => { await pg.evaluate(() => { const x = document.querySelector('#hx-x'); if (x) x.click(); const b = document.createElement('button'); b.dataset.hold = 'hatch'; document.getElementById('townbox').appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(500); await pg.evaluate(() => document.querySelector('[data-hxtab=eggs]').click()); };
// WCAG contrast of an element's text on the darkest-to-lightest panel colour behind it.
const contrast = pg => pg.evaluate(() => { const el = document.querySelector('[data-unnest]'), rgb = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  let b = el; while (b && !rgb(getComputedStyle(b).backgroundColor)[3]) b = b.parentElement;
  const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const a = lum(rgb(getComputedStyle(el).color)), d = lum(rgb(getComputedStyle(b).backgroundColor)); return (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05); });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg); await open(pg);
    const shot = async n => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/' + n + '-' + size + '.png' }); };
    const c = await contrast(pg); T.ok(c >= 4.5, `${size}: "take out" is readable (contrast ${c.toFixed(1)}, needs 4.5)`); await shot('nests');
    const pick = () => pg.evaluate(async () => { document.querySelector('[data-egg]').click(); await new Promise(r => setTimeout(r, 200)); const b = document.querySelector('[data-eggnest]'); return { b: b.textContent, off: b.disabled, txt: document.getElementById('hatchbody').textContent }; });
    let e = await pick(); await shot('egg');
    T.ok(e.off && e.b === 'Your nest is busy' && /free in (3h|2h 59m)/.test(e.txt) && /second nest opens in Act Two \(floor 151\)/.test(e.txt), `${size}: one nest, busy: says when it frees up and when the second opens (${e.b})`);
    await pg.evaluate(() => { window.LHDebug.S.pets.nest[0].done = Date.now() - 1000; }); await open(pg); e = await pick();
    T.ok(e.off && /ready to hatch/.test(e.txt), `${size}: a ready egg in the nest says to hatch it first`);
    await pg.evaluate(() => { const S = window.LHDebug.S, now = Date.now(); S.maxFloorEver = 160; S.pets.nest = [{ id: 'e8', k: 'ember', r: 'fine', warm: now, done: now + 3 * 36e5 }, { id: 'e9', k: 'stone', r: 'rare', warm: now, done: now + 36e5 }]; }); await open(pg); e = await pick();
    T.ok(e.b === 'Every nest is busy' && /free in (1h|59m)/.test(e.txt) && !/second nest opens/.test(e.txt), `${size}: two nests, both busy: gives the sooner one (${e.b})`);
    // More eggs warming than open nests: none may vanish.
    await pg.evaluate(() => { window.LHDebug.S.maxFloorEver = 51; }); await open(pg);
    const v = await pg.evaluate(() => ({ n: document.querySelectorAll('.nest').length, un: [...document.querySelectorAll('[data-unnest]')].map(x => x.dataset.unnest), lock: document.querySelectorAll('.nest.locked').length }));
    T.ok(v.n === 2 && v.un.join() === 'e8,e9' && !v.lock, `${size}: both warming eggs stay in sight with one nest open (${v.un})`);
    e = await pick(); T.ok(/free in (3h|2h 59m)/.test(e.txt), `${size}: two eggs and one open nest: free once both have hatched`); await open(pg);
    await pg.evaluate(() => document.querySelector('[data-unnest="e9"]').click()); await pg.waitForTimeout(200);
    const o = await pg.evaluate(() => ({ nest: window.LHDebug.S.pets.nest.length, eggs: window.LHDebug.S.pets.eggs.length, lock: document.querySelectorAll('.nest.locked').length }));
    T.ok(o.nest === 1 && o.eggs === 3 && o.lock === 1, `${size}: "take out" still works, then the nest shows as locked (${JSON.stringify(o)})`);
    await pg.evaluate(() => { const S = window.LHDebug.S; S.np = 1; S.maxFloorEver = 1; }); await open(pg);
    const n = await pg.evaluate(() => ({ lock: document.querySelectorAll('.nest.locked').length, empty: document.querySelectorAll('.nest.empty').length })); await shot('np1');
    T.ok(!n.lock && n.empty === 1, `${size}: New Playthrough 1, floor 1: the second nest is open and empty (${JSON.stringify(n)})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
