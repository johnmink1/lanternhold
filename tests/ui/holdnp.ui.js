// node tests/ui/holdnp.ui.js   (SHOTS=dir to save screenshots)
// Hotfix 25 Dec 2026 (Kyvia, Discord: "Hold works seems to be missing some things in NP+3"): a New Playthrough resets the
// deepest floor, so the Buildings section vanished from Hold works until floor 151 again. Built buildings always show;
// unbuilt ones still wait for floor 151 in that playthrough, and all of them show once past it.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hold works after NP+');
const fresh = L => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Testa', 'unsworn'); s.levels.you = 56; s.maxFloor = s.maxFloorEver = 8; s.floor = 8; s.np = 3;
  s.hold = { barracks: 1, forge: 1, tower: 1 }; s.reno = { tower: 1 }; s.emberSpend = 4634; s.emberSpent = 9000; return s; };
const deep = L => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Testa', 'unsworn'); s.levels.you = 56; s.maxFloor = s.maxFloorEver = 160; s.floor = 160; s.np = 3;
  s.hold = { barracks: 1, forge: 1, tower: 1 }; s.reno = { tower: 1 }; s.emberSpend = 4634; s.emberSpent = 9000; return s; };
// v193: a built building shows its rank bar instead of a "Built" tag.
const works = async pg => { await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(600);
  await pg.evaluate(() => document.querySelector('#townbox [data-hold=workswin], #townbox [data-hold=works]').click()); await pg.waitForTimeout(500);
  return pg.evaluate(() => { const m = document.getElementById('modal'); return { txt: m.textContent, built: [...m.querySelectorAll('.rgrow')].filter(r => r.querySelector('.hwbar')).map(r => r.querySelector('b').textContent), buy: m.querySelectorAll('[data-hold]').length }; }); };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    { const { ctx, pg, errs } = await boot(br, url, size, fresh); await pg.waitForTimeout(1000); await clear(pg);
      const r = await works(pg), names = r.built.join('|');
      T.ok(/Buildings/.test(r.txt) && /Barracks/.test(names) && /Forge/.test(names) && /Tower/i.test(names), `${size}: NP+3 floor 8 still lists the 3 built buildings (${names})`);
      T.ok(r.buy === 0 && /built once you pass floor 150/.test(r.txt), `${size}: unbuilt buildings wait for floor 151 (${r.buy} buy buttons)`);
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/holdnp-' + size + '.png' });
      T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
    { const { ctx, pg, errs } = await boot(br, url, size, deep); await pg.waitForTimeout(1000); await clear(pg);
      const r = await works(pg);
      T.ok(r.buy === 2 && r.built.length >= 3, `${size}: past floor 150 all 5 show, 2 to build (${r.buy})`);
      T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
  }
  await br.close(); srv.close(); T.done();
})();
