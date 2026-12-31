// node tests/ui/nextjoin.ui.js   (SHOTS=dir to save screenshots)
// Kyvia, Discord 31 Dec 2026: (1) the camp tip "Next to join the fire" named a story companion you had let go, forever;
// (2) the feat count on Codex > Records (36/37) did not match the list (38 of 46). Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('next companion and feat count');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 100; s.hxp = 2e6; s.maxFloor = s.maxFloorEver = 51; s.floor = 1;
  for (const id of ['oduya', 'moss', 'kestrel', 'wren', 'vael']) if (!s.unlocked.includes(id)) s.unlocked.push(id);
  s.feats = { f5: 1, f10: 1, xmas26: 1, dawn: 1 }; s.npcV = 1; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    const tip = async f => { await pg.evaluate(f); await pg.evaluate(() => document.querySelector('[data-tab="codex"]').click()); await pg.waitForTimeout(200); await pg.evaluate(() => document.querySelector('[data-tab="camp"]').click()); await pg.waitForTimeout(500); return pg.evaluate(() => document.getElementById("campnext").textContent); };
    let t = await tip(() => { LHDebug.L.storyRelease(LHDebug.S, 'oduya'); });
    T.ok(/You have met every companion/.test(t), `${size}: Oduya let go, the tip does not promise them again (${t})`);
    if (process.env.SHOTS) { await clear(pg); await pg.evaluate(() => document.getElementById('campnext').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: process.env.SHOTS + '/nextjoin-' + size + '.png' }); }
    t = await tip(() => { const S = LHDebug.S, L = LHDebug.L; S.maxFloor = S.maxFloorEver = 2; S.unlocked = S.unlocked.filter(x => x !== 'vael'); delete S.story.seen[L.STORY.find(b => b.join === 'vael').id]; });
    T.ok(/Next to join the fire: Vael/.test(t), `${size}: one still to come is named (${t.split('\n')[0]})`);
    t = await tip(() => { const S = LHDebug.S; S.gone.vael = 1; });
    T.ok(!/Vael/.test(t), `${size}: not once they were let go`);
    await pg.evaluate(() => { document.querySelector('[data-tab="codex"]').click(); document.querySelector('[data-cx="stats"]').click(); }); await pg.waitForTimeout(500);
    const c = await pg.evaluate(() => ({ n: document.getElementById('featcount').textContent, want: document.querySelectorAll('#feats .feat.got').length + '/' + document.querySelectorAll('#feats .feat').length }));
    T.ok(c.n === c.want && +c.n.split('/')[0] >= 4, `${size}: the feat count matches the list (${c.n}, list ${c.want})`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
