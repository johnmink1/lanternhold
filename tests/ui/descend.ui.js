// node tests/ui/descend.ui.js   (SHOTS=dir to save screenshots)
// v160: after a failed guardian while farming (Descend off), the party rests, returns to the farmed floor and the
// Descend automatically box stays unticked. Also checks the v160 What's new opens once for a v159 player
// (tutorial done, and tutorial unfinished on a hero older than a day).
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('descend ui');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 600; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; s.autoAdvance = false; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1000); await clear(pg);
    await pg.evaluate(() => { const L = window.LH, S = window.LHDebug.S; L.gotoFloor(S, 52); S.autoAdvance = false; document.getElementById('auto').checked = false;
      L.retryLater(S, 0); L.gotoFloor(S, 51); S.retryAt = 1; });
    await pg.waitForTimeout(4000);
    const r = await pg.evaluate(() => ({ floor: window.LHDebug.S.floor, auto: window.LHDebug.S.autoAdvance, box: document.getElementById('auto').checked, body: document.body.textContent + (localStorage.getItem('lh_notes') || '') }));
    T.ok(r.floor === 52, `${size}: back on farmed floor 52 after resting (on ${r.floor})`);
    T.ok(!r.auto && !r.box, `${size}: Descend automatically stays off (state ${r.auto}, box ${r.box})`);
    T.ok(/keep farming here/.test(r.body), `${size}: toast or bell says Descend stays off`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/descend-' + size + '.png' });
    for (const tut of [true, false]) {
      await pg.evaluate(tut => { const S = window.LHDebug.S; S.notesShown = 159; S.seenNotes = 159; if (!tut) { S.tut = { i: 2, done: false }; S.created = Date.now() - 2 * 864e5; } window.LHDebug.save(); }, tut);
      await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
      await pg.waitForFunction(() => !document.getElementById('modal').hidden, null, { timeout: 20000 }).catch(() => {}); // slower when several tests run at once
      const w = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent }));
      T.ok(w.open && /Farming fix and enchant search/.test(w.txt), `${size}: v160 What's new opens (tutorial ${tut ? 'done' : 'unfinished'}) (${w.open}, ${w.txt.slice(0, 50)})`);
      if (process.env.SHOTS && tut) await pg.screenshot({ path: process.env.SHOTS + '/v160-whats-new-' + size + '.png' });
    }
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
