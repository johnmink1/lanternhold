// node tests/ui/ascend.ui.js
// v166 hero Ascension (John, 6 Dec 2026): the hero profile shows its rarity and an Ascend button that opens at floor 100
// with 200 Embers, asks once to confirm, then makes the hero Epic. Checked on desktop and phone.
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('ascend ui');
const MK = { 90: L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.levels.you = 400; s.maxFloor = s.maxFloorEver = 90; s.emberSpend = 260; return s; },
  120: L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.levels.you = 400; s.maxFloor = s.maxFloorEver = 120; s.emberSpend = 260; return s; } };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    for (const fl of [90, 120]) {
      const { ctx, pg, errs } = await boot(br, url, size, MK[fl]);
      const st = await pg.evaluate(() => { window.LHDebug.openProfile('you'); const d = [...document.querySelectorAll('details.psec')].find(x => /Rarity/.test(x.querySelector('summary').textContent)); if (!d) return null; d.open = true; const b = d.querySelector('#p-asc'); return { sum: d.querySelector('summary').textContent, dis: b ? b.disabled : null, txt: d.textContent }; });
      T.ok(st && /Rarity: Rare/.test(st.sum), `${size} fl${fl}: profile shows Rarity: Rare (${st && st.sum})`);
      if (fl < 100) { T.ok(st && st.dis === true && /Beat floor 100 first/.test(st.txt), `${size}: Ascend is shut before floor 100`); }
      else {
        T.ok(st && st.dis === false, `${size}: Ascend opens at floor 120 with 260 Embers`);
        await pg.click('#p-asc'); await pg.waitForSelector('#p-ascgo');
        const w = await pg.evaluate(() => { const b = document.querySelector('#p-ascgo'), r = b.getBoundingClientRect(); return { w: r.width, vw: innerWidth, rx: r.right }; });
        T.ok(w.rx <= w.vw, `${size}: confirm button fits on screen (${Math.round(w.rx)} <= ${w.vw})`);
        await pg.click('#p-ascgo');
        const after = await pg.evaluate(() => ({ r: window.LHDebug.S.heroRar, e: window.LHDebug.S.emberSpend, lv: window.LHDebug.S.levels.you, sum: [...document.querySelectorAll('details.psec summary')].map(x => x.textContent).find(x => /Rarity/.test(x)) }));
        T.ok(after.r === 'epic' && after.e === 60 && after.lv < 400, `${size}: hero is Epic, 200 Embers spent, level rebased to ${after.lv}`);
        T.ok(/Rarity: Epic/.test(after.sum || ''), `${size}: profile now says Epic (${after.sum})`);
        const pl = await pg.evaluate(() => [...document.querySelectorAll('.pkpi > *')].map(x => x.textContent).find(x => /^Power level/.test(x)));
        T.ok(pl === 'Power level' + after.lv, `${size}: Power level tile shows the new level (${pl})`);
        if (size === 'phone') await pg.screenshot({ path: '/tmp/claude-0/sp/ascend-phone.png' });
        else await pg.screenshot({ path: '/tmp/claude-0/sp/ascend-desktop.png' });
      }
      T.ok(!errs.length, `${size} fl${fl}: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
