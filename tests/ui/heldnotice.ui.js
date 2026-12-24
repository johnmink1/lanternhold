// node tests/ui/heldnotice.ui.js   (SHOTS=dir to save screenshots)
// After three defeats in a row Descend turns off: the Next hint and the Notice Board say so and bring it back on. Rows for
// features that are still locked stay off the board, and phone pop-ups leave To do and Menu in reach (24 Dec 2026).
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('held notice');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'covenant'); s.levels.you = 400; s.maxFloor = s.maxFloorEver = 45; s.floor = 44; s.gold = 0; s.hxp = 400; s.autoAdvance = false; s.heldF = 45; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); pg.setDefaultTimeout(4000); await pg.waitForTimeout(1200); await clear(pg);
    const w = t => pg.waitForTimeout(t), shot = async n => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/held-' + n + '-' + size + '.png' }); };
    await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LHDebug.L; for (let i = 0; i < 50 && L.heroPoints(S) > 0; i++) L.addStat(S, 'str', 1); setInterval(() => { S.bag.length = 0; }, 50); }); await w(2800); // no drops, so no Equip hint
    T.ok(/Try floor 45 again/.test(await pg.textContent('#nextstep')), `${size}: the hint says floor 45 is waiting (${await pg.textContent('#nextstep')})`); await shot('hint');
    await pg.click('#btn-todo'); await w(300); const b = await pg.evaluate(() => [...document.querySelectorAll('#modal .notice b')].map(x => x.textContent).join(', '));
    T.ok(/Holding above floor 45/.test(b), `${size}: so does the Notice Board (${b})`); T.ok(!/World boss|Longest Night/.test(b), `${size}: nothing locked is on the board`); await shot('board');
    await pg.locator('#modal .notice', { hasText: 'Holding above' }).locator('button:not(.tmute)').click(); await w(400);
    T.ok(await pg.evaluate(() => window.LHDebug.S.autoAdvance && !window.LHDebug.S.heldF && document.getElementById('auto').checked), `${size}: Go down turns Descend back on`);
    // a pop-up is on screen now ("Heading back down")
    await pg.evaluate(() => { document.getElementById('toasts').style.display = ''; }); await shot('toast');
    const r = await pg.evaluate(() => { const t = document.querySelector('#toasts .toast'), free = id => { const e = document.getElementById(id), b = e.getBoundingClientRect(), h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e.contains(h); }; return { t: !!t, ok: free('btn-todo') && free('btn-menu') }; });
    T.ok(r.t && r.ok, `${size}: To do and Menu can be tapped under a pop-up`);
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
