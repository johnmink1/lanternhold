// node tests/ui/rkfree.ui.js   (SHOTS=dir to save screenshots)
// Chipplin, 7 Dec 2026: all 9 hires walked off unpaid the moment he Rekindled (a wage-debt bug). His save then showed
// an empty party and a blank Guild tab. Hires who left that way show "Hire back · free" on the Guild bench and come back
// with no gold. A story companion on the bench (Moss) used to blank the whole Guild tab. Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('rekindle free rehire');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 146; s.hxp = 2e6;
  s.maxFloor = 56; s.maxFloorEver = 190; s.floor = 1; // hiring happens at the main camp s.gold = 5205; s.np = 1; s.stats.rekindles = 36;
  const now = Date.now(), ids = L.LEGENDS.slice(0, 6);
  s.hires = {}; s.party = [null, null, null, null, 'you'];
  s.hall = { at: now, offers: [], rr: 0, bench: ids.map(id => ({ id, rar: 'legendary', kind: 'sign', lv: 1, why: 'unpaid', until: now + 3 * 86400e3, c: { gold: 16987418779, dust: 0, dustAlt: 0 }, cr: 1 }))
    // a story companion sent back to the Guild Hall (v141) and hired again, as Chipplin's Moss: no name on the bench entry
    .concat([{ id: 'moss', rar: 'rare', kind: 'sign', lv: 1, why: 'unpaid', until: now + 3 * 86400e3, c: { gold: 2123427348, dust: 0, dustAlt: 0 }, cr: 1 }]) };
  s.unlocked = s.unlocked.filter(id => id !== 'moss'); s.gone = { moss: now - 864e5 };
  s.npcV = 1; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    await pg.evaluate(() => { const b = document.querySelector('.tabs [data-tab="guild"]'); if (b) b.click(); else document.querySelector('[data-tab="guild"]').click(); });
    await pg.waitForTimeout(500);
    const g = await pg.evaluate(() => { const t = [...document.querySelectorAll('[data-hire^="b:"]')]; const p = document.querySelector('.tab-panel:not([hidden]), section.panel:not([hidden])');
      return { n: t.length, free: t.filter(b => /free/i.test(b.textContent) && !b.disabled).length, text: (document.body.innerText.match(/Hire back[^\n]*/) || [''])[0] }; });
    if (g.n === 0) { // the Guild opened on another view: switch to Hire
      await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /^\s*Hire\s*$/.test(x.textContent)); if (b) b.click(); }); await pg.waitForTimeout(400);
      Object.assign(g, await pg.evaluate(() => { const t = [...document.querySelectorAll('[data-hire^="b:"]')]; return { n: t.length, free: t.filter(b => /free/i.test(b.textContent) && !b.disabled).length }; }));
    }
    T.ok(g.n === 7, `${size}: the Guild shows the 7 hires who left on the bench (${g.n})`);
    T.ok(g.free === 7, `${size}: each one says Hire back · free and can be pressed (${g.free})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/bench-' + size + '.png' });
    const g0 = await pg.evaluate(() => LHDebug.S.npcGold || 0);
    const id = await pg.evaluate(() => { const b = [...document.querySelectorAll('[data-hire^="b:"]')].find(x => !LHDebug.S.unlocked.includes(x.dataset.hire.slice(2).split('|')[0])); b.click(); return b.dataset.hire.slice(2).split('|')[0]; }); await pg.waitForTimeout(500);
    const after = await pg.evaluate(id => ({ back: LHDebug.S.unlocked.includes(id), hired: !!(LHDebug.S.hires || {})[id], gold: LHDebug.S.npcGold || 0 }), id);
    T.ok(after.back && after.hired && after.gold === g0, `${size}: hiring one back costs no gold (back ${after.back}, hire gold spent ${after.gold - g0})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
