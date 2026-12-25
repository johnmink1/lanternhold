// node tests/ui/festegg.ui.js   (SHOTS=dir to save screenshots)
// Kyvia, 25 Dec 2026: "Keeper of the Endless Night says the reward is cosmetic only, but I can't find a cosmetic from it."
// A save that lost its Frost egg gets it back and sees it in the Hatchery; keepsake feats say they carry no bonus.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('festival egg');
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Testa', 'unsworn'); s.hxp = 5e4; s.levels.you = 56; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; L.petsOf(s).first = 1; s.feats.fest_night = 1; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(2000);
    T.ok(/Festival gift: Frost egg/.test(await pg.evaluate(() => document.getElementById('toasts').textContent + JSON.stringify(localStorage))), `${size}: a pop-up says the Frost egg came`);
    await clear(pg);
    const f = await pg.evaluate(() => { document.querySelector('[data-tab=codex]').click(); document.querySelector('[data-cx=stats]').click(); const c = [...document.querySelectorAll('#feats .feat')], g = n => c.find(x => x.querySelector('b').textContent === n).textContent; return { night: g('Keeper of the Longest Night'), plain: g('First Steps') }; });
    T.ok(/keepsake, no damage bonus/.test(f.night) && !/keepsake/.test(f.plain), `${size}: the feat card says it is a keepsake (${f.night})`);
    await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(500);
    await pg.evaluate(() => document.querySelector('#townbox [data-hold=hatch]').click()); await pg.waitForTimeout(500);
    T.ok(/Frost egg/.test(await pg.evaluate(() => document.getElementById('hatchbody').innerHTML)), `${size}: the Frost egg is in the Hatchery`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/festegg-' + size + '.png' });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); T.done();
})();
