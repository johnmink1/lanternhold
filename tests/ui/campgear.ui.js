// node tests/ui/campgear.ui.js
// Gear for companions resting at the campfire (not in the party), on desktop and iPhone 13.
// (John, 30 Nov 2026: "i cant seem to equip npc's in camp" — Grimsby, freed at power level 1, could wear nothing in the
// pack and the Gear tab said "Best gear on" with every slot empty.) Checks: a camp companion can be picked in Gear, a
// slot tap equips a piece, Equip best works, and when nothing fits the tab says why instead of "Best gear on".
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('camp gear');
// rogue hero + party, Grimsby (Necromancer) resting at the campfire, at the main camp, with Necromancer gear in the pack
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 1e9; s.maxFloor = s.maxFloorEver = 160; s.floor = 1;
  s.unlocked.push('grimsby'); s.levels.grimsby = 200; s.bag = []; s.party.forEach((id, i) => { if (id === 'grimsby') s.party[i] = null; });
  for (let i = 0; i < 2000 && s.bag.length < 8; i++) { const it = L.rollGear(s, 101); it.cls = 'necro'; if (L.usable('necro', it)) s.bag.push(it); } return s; };
const pick = async pg => { await pg.click('[data-tab=gear]'); await pg.waitForTimeout(250);
  await pg.evaluate(() => { const d = document.querySelector('#gearwho details'); if (d && !d.open) d.querySelector('summary').click(); }); await pg.waitForTimeout(150);
  await pg.click('#gearwho [data-who=grimsby]'); await pg.waitForTimeout(250); };
const state = pg => pg.evaluate(() => { const S = window.LHDebug.S, b = document.getElementById('g-best'), w = document.querySelector('.gearwhy');
  return { worn: Object.keys(S.gear.grimsby || {}).length, inParty: S.party.includes('grimsby'), best: b && b.textContent, why: w && w.textContent, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    // 1. Grimsby can wear the pack's pieces: a slot tap equips one, then Equip best fills the rest
    { const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(1200); await clear(pg); await pick(pg);
      const s0 = await state(pg);
      T.ok(!s0.inParty && /Equip best/.test(s0.best || ''), `${size}: camp companion shows Equip best (${s0.best})`);
      const pos = await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH; return L.openPos(S, 'grimsby').find(p => L.fitsPos(S.bag[0].slot, p)); });
      await pg.click('#gearslots [data-pos=' + pos + ']'); await pg.waitForTimeout(250);
      await pg.click('#modal [data-pick]:not([disabled])'); await pg.waitForTimeout(250);
      const s1 = await state(pg); T.ok(s1.worn === 1, `${size}: slot tap equips a piece on a camp companion (${s1.worn} worn)`);
      await clear(pg); await pg.click('#g-best'); await pg.waitForTimeout(250);
      const s2 = await state(pg); T.ok(s2.worn > 1, `${size}: Equip best works on a camp companion (${s2.worn} worn)`);
      T.ok(s2.pageW <= s2.vw, `${size}: no sideways scroll`); T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
    // 2. Grimsby at power level 1 (how freed companions join): the tab says why and what to do
    // 3. no Necromancer pieces in the pack at all
    { const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(1200); await clear(pg);
      await pg.evaluate(() => { window.LHDebug.S.levels.grimsby = 1; }); await pick(pg);
      const a = await state(pg);
      if (process.env.SHOTS) await pg.evaluate(() => document.querySelector('.gearwhy').scrollIntoView({ block: 'center' })).then(() => pg.screenshot({ path: process.env.SHOTS + '/gearwhy-' + size + '.png' }));
      T.ok(a.best === 'Nothing to wear' && /power level 1\b/.test(a.why || '') && /Train them on the Camp tab/.test(a.why || ''), `${size}: power level too low is explained (${a.best} / ${a.why})`);
      const pos = await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH; return L.openPos(S, 'grimsby').find(p => L.fitsPos(S.bag[0].slot, p)); });
      await pg.click('#gearslots [data-pos=' + pos + ']'); await pg.waitForTimeout(250);
      const tag = await pg.evaluate(() => document.querySelector('#modal .pkrow .cmp').textContent);
      T.ok(/Needs power level/.test(tag), `${size}: picker row says what power level it needs (${tag})`);
      await clear(pg);
      await pg.evaluate(() => { window.LHDebug.S.bag.forEach(it => { it.cls = 'tank'; it.ty = 'sword'; }); });
      await pg.click('#gearwho [data-who=grimsby]'); await pg.waitForTimeout(250);
      const b = await state(pg);
      T.ok(/No spare Necromancer gear/.test(b.why || ''), `${size}: no class gear is explained (${b.why})`);
      T.ok(b.pageW <= b.vw, `${size}: no sideways scroll with the note`); T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
