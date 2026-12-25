// node tests/ui/enchsearch.ui.js
// Gear search finds pieces by enchant (Kyvia, Discord 2 Dec 2026: "Adding Enchants to the gear search would be nice,
// especially with things like Piercing becoming HUGE"). Searching an enchant name ("piercing") or what it does
// ("armor piercing") shows only the pieces that carry it, on desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('enchant search');
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 400; s.maxFloor = s.maxFloorEver = 160; s.floor = 1; s.bag = [];
  for (let i = 0; i < 6; i++) { const it = L.rollGear(s, 101); it.en = i < 2 ? 'm3' : 'a3'; it.uid = 'es' + i; s.bag.push(it); } return s; };
const grid = pg => pg.evaluate(() => [...document.querySelectorAll('#invgrid [data-item]')].map(e => e.dataset.item).sort().join(','));
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(1200); await clear(pg);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab=gear]').click()); await pg.evaluate(() => document.querySelector('[data-v=pack]').click()); await pg.waitForTimeout(250);
    await pg.evaluate(() => document.querySelector('[data-invw=pack]').click()); await pg.waitForTimeout(150);
    const all = await grid(pg);
    for (const [q, want] of [['piercing', 'es0,es1'], ['armor piercing', 'es0,es1'], ['might', 'es2,es3,es4,es5'], ['enchant piercing', 'es0,es1']]) {
      await pg.fill('#invq', q); await pg.waitForTimeout(250);
      const got = await grid(pg); T.ok(got === want, `${size}: search "${q}" shows ${want} (got ${got || 'none'}; all ${all})`);
    }
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
