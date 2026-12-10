// node tests/ui/pettap.ui.js   (SHOTS=dir to save screenshots)
// Tapping your walking pet in the arena (John, 6 Dec 2026: "clicking on your pet does something like going to the
// hatchery"): the pet hops and the Hatchery opens, and the tap does not also strike the foe. Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('pet tap');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 51;
  const now = Date.now();
  s.pets = { first: now, n: 2, got: {}, walk: 'p1', eggs: [], nest: [],
    list: [{ id: 'p1', k: 'ember', r: 'rare', name: 'Cinder', g: 9e4, at: now }, { id: 'p2', k: 'bloom', r: 'fine', name: 'Petal', g: 600, at: now }] };
  return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1500); await clear(pg);
    const st = await pg.evaluate(() => { const e = document.getElementById('petwalk'), r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return { shown: !e.hidden && r.width > 10, pe: cs.pointerEvents, cur: cs.cursor, label: e.getAttribute('aria-label') || e.title }; });
    T.ok(st.shown, `${size}: the walking pet shows in the arena`);
    T.ok(st.pe !== 'none' && st.cur === 'pointer', `${size}: the pet can be tapped (pointer-events ${st.pe}, cursor ${st.cur})`);
    T.ok(/Cinder/.test(st.label) && /Hatchery/.test(st.label), `${size}: the pet says what tapping it does (${st.label})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/arena-' + size + '.png' });
    // Every strike logs its time in s.nx.t (the tap-rate check), so its length counts strikes.
    const taps = () => pg.evaluate(() => ((LHDebug.S.nx || {}).t || []).length);
    const t0 = await taps();
    const box = await pg.evaluate(() => { const r = document.getElementById('petwalk').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (size === 'phone') await pg.touchscreen.tap(box.x, box.y); else await pg.mouse.click(box.x, box.y);
    await pg.waitForTimeout(150);
    const hop = await pg.evaluate(() => document.getElementById('petwalk').classList.contains('pethop'));
    T.ok(hop, `${size}: the pet hops when tapped`);
    await pg.waitForTimeout(700);
    const m = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, hatch: !!document.getElementById('hatchbody'), strikes: ((LHDebug.S.nx || {}).t || []).length }));
    T.ok(m.open && m.hatch, `${size}: tapping the pet opens the Hatchery`);
    T.ok(m.strikes === t0, `${size}: tapping the pet does not strike the foe (${m.strikes - t0} strikes)`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/tapped-' + size + '.png' });
    // The rest of the arena still strikes.
    await pg.evaluate(() => { const m = document.getElementById('modal'); delete m.dataset.lock; m.hidden = true; });
    const a = await pg.evaluate(() => { const r = document.getElementById('arena').getBoundingClientRect(); return { x: r.x + r.width * 0.6, y: r.y + r.height * 0.45 }; });
    await pg.mouse.click(a.x, a.y); await pg.waitForTimeout(150);
    T.ok(await taps() > t0, `${size}: tapping the arena away from the pet still strikes`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
