// node tests/ui/reroll.ui.js   (SHOTS=dir to save screenshots)
// Kyvia, 29 Dec 2026: story Legendaries sat among the rolled hires, so a reroll looked like it skipped them. They now
// have their own "Waiting for you" list, and New faces now changes everyone in the list above it.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('guild hall reroll UI');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 500; s.hxp = 2e6;
  s.maxFloor = 234; s.maxFloorEver = 234; s.floor = 1; s.gold = 1e30; s.dust = 1e15; s.npV = 1; s.npcV = 1; s.casFree = 1; s.rkFree = 1;
  s.unlocked = s.unlocked.filter(id => !L.LORE_LEGENDS.includes(id)); L.hallState(s);
  s.hall.offers = s.hall.offers.filter(o => !o.keep && !o.legend).concat(L.LORE_LEGENDS.slice(0, 3).map(id => ({ id, rar: 'legendary', legend: 1, keep: 1 }))); return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk, { ls: { lh_guildv: 'hire' } }); await pg.waitForTimeout(1200); await clear(pg);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="guild"]').click()); await pg.waitForTimeout(700); await clear(pg);
    const read = () => pg.evaluate(() => { const n = q => [...document.querySelectorAll(q + ' .npcard')].map(c => c.querySelector('.nm').textContent + c.querySelector('.lv').textContent); return { roll: n('.npcoffers'), wait: n('.npcwait'), ids: LHDebug.S.hall.offers.filter(o => !o.keep).map(o => o.id), note: (document.querySelector('.npcwait') || {}).previousElementSibling?.textContent, wide: document.documentElement.scrollWidth - innerWidth }; });
    const a = await read(); T.ok(a.wait.length === 3 && a.roll.length >= 5, `${size}: three wait in their own list (${a.roll.length} + ${a.wait.length})`);
    T.ok(/never replace them/.test(a.note || ''), `${size}: the list says rerolls leave them`);
    await pg.evaluate(() => document.querySelector('[data-npcreroll]').click()); await pg.waitForTimeout(400);
    const b = await read(); T.ok(b.roll.length === 6 && !b.ids.some(id => a.ids.includes(id)), `${size}: New faces now changes all six above`);
    T.ok(JSON.stringify(a.wait) === JSON.stringify(b.wait), `${size}: the three still wait`);
    T.ok(b.wide <= 0, `${size}: nothing runs off the side (${b.wide})`);
    if (process.env.SHOTS) { await pg.evaluate(() => document.querySelector('.npcwait').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(300); await pg.screenshot({ path: process.env.SHOTS + '/reroll-' + size + '.png' }); }
    await pg.evaluate(() => document.querySelector('.npcwait [data-npchire], .npcwait button').click()); await pg.waitForTimeout(500);
    T.ok((await read()).wait.length === 2, `${size}: hiring one takes them off the list`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
