// node tests/ui/enchanter.ui.js   (SHOTS=dir to save screenshots)
// v190 (Kyvia, Discord 28 Dec 2026): the Enchanter lists every tier IX enchant for Rift-glass in one tab, and
// "Enchant an item" and "Disenchant" are one tab, Move an enchant, that can start from either end.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('enchanter counter');
const make = (glass, deep) => 'L => { const s = L.newState(); L.startGame(s, "multi", "rogue", "Testa", "unsworn"); s.levels.you = 400; s.hxp = 3e9; s.maxFloor = s.maxFloorEver = ' + deep + '; s.floor = 171; s.dust = 5000; s.rglass = ' + glass + '; s.bag = [];' +
  '["a9m9", "a3", "k9", "m2", "a0"].forEach((en, i) => { const it = L.rollGear(s, 201); it.rar = "epic"; it.en = en; it.uid = "e" + i; it.lk = 0; s.bag.push(it); }); L.equip(s, "you", "e2"); return s; }';
const shot = async (pg, n) => { if (process.env.SHOTS) { await pg.waitForTimeout(250); await pg.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
const tap = (pg, sel) => pg.evaluate(q => { const b = document.querySelector(q); if (!b) throw new Error('missing ' + q); b.click(); }, sel);
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const open = async src => { const o = await boot(br, url, size, { toString: () => src }); await o.pg.waitForTimeout(1200); await clear(o.pg); await tap(o.pg, '[data-camp="ench"]'); await o.pg.waitForTimeout(400); return o; };
    const inView = pg => pg.evaluate(() => { const r = document.querySelector('[data-rift]').getBoundingClientRect(), p = document.getElementById('enchpanel').getBoundingClientRect(); return r.bottom <= p.bottom && r.top >= p.top; });
    const see = pg => pg.evaluate(() => { const p = document.getElementById('enchpanel'); return { txt: p.textContent, tabs: [...p.querySelectorAll('.ewtabs button')].map(b => b.textContent).join('|'), rows: [...p.querySelectorAll('[data-rift]')].map(b => b.dataset.rift).join(), off: p.querySelectorAll('[data-rift][disabled]').length, wide: p.scrollWidth > p.clientWidth + 1 }; });
    let { ctx, pg, errs } = await open(make(17, 260));
    let v = await see(pg); T.ok(v.tabs === 'Move an enchant|Rift-glass|Scrap for Dust', `${size}: tabs (${v.tabs})`);
    await shot(pg, 'move-' + size);
    // both ends of one move
    await tap(pg, '.ewstart [data-ewmode="dis"]'); T.ok(/Which spare item/.test((await see(pg)).txt), `${size}: can start from the spare`);
    await tap(pg, '[data-ewsrcitem="e3"]'); await tap(pg, '[data-ewdst="e1"]');
    T.ok(await pg.evaluate(() => /Move it for/.test(document.querySelector('[data-ewgo="move"]').textContent) && !document.querySelector('.ewstart')), `${size}: the move is ready to confirm`);
    await tap(pg, '[data-ewgo="move"]'); const en = await pg.evaluate(() => { const S = window.LHDebug.S, f = u => S.bag.find(x => x.uid === u); return [f('e1').en, !!f('e3')]; });
    T.ok(/^a3m[23]$/.test(en[0]) && !en[1], `${size}: the enchant moved and the spare is gone (${en})`);
    // Rift-glass tab
    await tap(pg, '.ewtabs [data-ewmode="rift"]'); v = await see(pg);
    T.ok(v.rows === 'e2:0,e0:0,e0:1' && !v.off && !v.wide, `${size}: every tier IX enchant is listed, worn first (${v.rows})`);
    T.ok(/17 Rift-glass/.test(v.txt), `${size}: it shows how much Rift-glass you have`);
    T.ok(await inView(pg), `${size}: the first enchant shows without scrolling the counter (no filters on a short list)`);
    await shot(pg, 'rift-' + size);
    await tap(pg, '[data-rift="e0:1"]'); await pg.waitForTimeout(200); await tap(pg, '#rg-yes'); await pg.waitForTimeout(300); v = await see(pg);
    const st = await pg.evaluate(() => { const S = window.LHDebug.S; return [S.bag.find(x => x.uid === 'e0').en, S.rglass]; });
    T.ok(st[0] === 'a9m0' && st[1] === 9 && v.rows === 'e2:0,e0:0' && /9 Rift-glass/.test(v.txt) && /Piercing X is now on/.test(v.txt), `${size}: fusing raises it and the list updates (${st}, ${v.rows})`);
    await tap(pg, '[data-rift="e2:0"]'); await pg.waitForTimeout(200); await tap(pg, '#rg-yes'); await pg.waitForTimeout(300); v = await see(pg);
    T.ok(v.rows === 'e0:0' && v.off === 1 && /need 7 more Rift-glass/.test(v.txt), `${size}: without enough Rift-glass it says how much is missing`);
    await shot(pg, 'short-' + size);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
    // hidden until Act Three
    ({ ctx, pg, errs } = await open(make(0, 200))); v = await see(pg);
    T.ok(v.tabs === 'Move an enchant|Scrap for Dust' && !errs.length, `${size}: no Rift-glass tab before floor 231 (${v.tabs})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
