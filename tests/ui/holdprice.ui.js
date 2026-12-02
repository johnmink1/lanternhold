// node tests/ui/holdprice.ui.js   (SHOTS=dir to save screenshots)
// v158 Hold works price fix: the Hold works window prices renovations off the best daily income of the last week and
// says so; the v158 What's new opens once for a player on v157.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hold works price ui');
const np = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.maxFloor = 1; s.maxFloorEver = 160; s.floor = 1; s.np = 1;
  const t = L.npTier(s), d = new Date().toISOString().slice(0, 10), y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  s.pip = { n: 0, spent: 0, opened: 0, avg: { k: 2, t, v: 1e6, at: Date.now(), n: 3600e3 }, lock: { k: 2, d, t, v: 1e6 }, best: [{ d: y, t, v: 7e6 }, { d, t, v: 1e6 }] };
  s.gold = 1e9; s.reno = {}; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, np); await pg.waitForTimeout(1000); await clear(pg);
    await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(600);
    await pg.evaluate(() => document.getElementById('hold-works').click()); await pg.waitForTimeout(500);
    const r = await pg.evaluate(() => { const L = window.LH, S = window.LHDebug.S, row = [...document.querySelectorAll('#modal .rgrow')].find(x => /Watchtower|tower/i.test(x.textContent));
      return { txt: document.getElementById('modal').textContent, cost: L.renoCost(S, 'tower'), want: Math.round(7e6 * 3600 * 24), crate: L.crateCost(S, 'pouch') }; });
    T.ok(r.cost === r.want, `${size}: renovation priced off yesterday's best income (${r.cost} vs ${r.want})`);
    T.ok(r.crate === Math.round(1e6 * 3600 * 0.5), `${size}: Pip crate still at today's income (${r.crate})`);
    T.ok(/of your best daily income/.test(r.txt), `${size}: Hold works rows say "of your best daily income"`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/holdprice-' + size + '.png' });
    // What's new for a v157 player
    await pg.evaluate(() => { const S = window.LHDebug.S; S.notesShown = 157; S.seenNotes = 157; window.LHDebug.save(); });
    await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
    await pg.waitForTimeout(6000);
    const w = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent }));
    T.ok(w.open && /Hold works price fix/.test(w.txt), `${size}: v158 What's new opens (${w.open}, ${w.txt.slice(0, 60)})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
