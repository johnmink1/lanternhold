// node tests/ui/wagecap.ui.js   (SHOTS=dir to save screenshots)
// John, 8 Dec 2026: unpaid hires used to quit. v171: they sit out (tag "unpaid", can't be seated), a toast says so,
// and the Guild explains the half-of-income wage cap. Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('wage cap sit out UI');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 500; s.hxp = 2e6;
  s.maxFloor = 234; s.maxFloorEver = 234; s.floor = 1; s.gold = 0; s.npV = 1;
  const ids = ['pell', 'ashe', 'oracle', 'bramble']; s.hires = {};
  for (const id of ids) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 450; s.hires[id] = { rar: 'legendary', kind: 'sign', at: 0, until: 0, m: null }; }
  s.party = ['ashe', 'oracle', null, null, 'you']; s.hires.pell.out = Date.now(); s.hires.pell.seat = 2;
  s.npcV = 1; s.casFree = 1; s.rkFree = 1; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1200); await clear(pg);
    const tag = await pg.evaluate(() => /unpaid/.test(document.body.innerHTML) || null);
    const r = await pg.evaluate(() => { const S = LHDebug.S, L = LHDebug.L || window.LH; return { out: !!S.hires.pell.out, seated: S.party.includes('pell') }; });
    T.ok(r.out && !r.seated, `${size}: Pell sits out and is not in the party`);
    T.ok(tag, `${size}: the page marks them unpaid`);
    if (size === 'phone') await pg.waitForTimeout(9000); // phones hold toasts back for 10 s after loading
    await pg.evaluate(() => { const S = LHDebug.S; S.gold = 0; S.owed = 1e30; }); await pg.waitForTimeout(2500);
    const t = await pg.evaluate(() => [...document.querySelectorAll('.toast, .toasts *')].map(x => x.textContent).concat(JSON.parse(localStorage.getItem('lh_notes') || '[]').map(x => x.title)).join(' | ')); // phones show two pop-ups at once, so a newer one can push it to the bell
    T.ok(/sitting out unpaid/.test(t), `${size}: a toast says the next hire is sitting out (${t.slice(0, 120)})`);
    const hs = await pg.evaluate(() => Object.keys(LHDebug.S.hires)), st = await pg.evaluate(() => Object.keys(LHDebug.S.hires).filter(id => LHDebug.S.hires[id].out).length);
    T.ok(st === 2 && ['pell', 'ashe', 'oracle', 'bramble'].every(id => hs.includes(id)), `${size}: one more sat out, nobody quit (${st} out, ${hs.join(',')})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/sitout-' + size + '.png' });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
