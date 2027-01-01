// node tests/ui/campgear.ui.js
// Gear for companions resting at the campfire (not in the party), on desktop and iPhone 13.
// (John, 30 Nov 2026: "i cant seem to equip npc's in camp" — Grimsby, freed at power level 1, could wear nothing in the
// pack and the Gear tab said "Best gear on" with every slot empty.) Checks: a camp companion can be picked in Gear, a
// slot tap equips a piece, Equip best works, and when nothing fits the tab says why instead of "Best gear on".
// v150 (John, 1 Dec 2026): gear search + In pack / Worn / Both, worn pieces carry the wearer's name, A-Z sort, and the
// expedition picker marks who is idle and who is on a camp job.
const { chromium, serve, clear, ...lib } = require('./lib');
// light and fog off: without a graphics chip they slow the phone page so much that taps come late (failed at random before v206)
const boot = async (...a) => { const r = await lib.boot(...a); await r.pg.evaluate(() => { LHLook.light = LHLook.fog = false; }); return r; };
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
      T.ok(a.best === 'Nothing to wear' && /power level 1\b/.test(a.why || '') && /Train them under Party, At camp/.test(a.why || ''), `${size}: power level too low is explained (${a.best} / ${a.why})`);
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
    // 4. search, In pack / Worn / Both, worn tags, A-Z, and idle vs camp job on the expedition picker
    { const { ctx, pg, errs } = await boot(br, url, size, L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 1e9; s.maxFloor = s.maxFloorEver = 160; s.floor = 1; s.autoAdvance = false;
        const ex = L.MEMBERS.filter(m => !m.uniq && !m.player && !s.unlocked.includes(m.id)).slice(0, 4).map(m => m.id); for (const id of ex) { s.unlocked.push(id); s.levels[id] = 150; }
        s.jobs = { prospect: ex[0] }; s.bag = []; for (let i = 0; i < 30; i++) s.bag.push(L.rollGear(s, 101)); for (const id of s.party.filter(Boolean)) { s.levels[id] = 200; L.equipBest(s, id); } return s; });
      await pg.waitForTimeout(1200); await clear(pg);
      await pg.evaluate(() => document.querySelector('.tabs [data-tab=gear]').click()); await pg.evaluate(() => document.querySelector('[data-v=pack]').click()); await pg.waitForTimeout(250);
      const g = () => pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH, t = [...document.querySelectorAll('#invgrid [data-item]')];
        return { n: t.length, worn: t.filter(e => L.wearer(S, e.dataset.item)).length, tags: t.filter(e => e.querySelector('.wtag')).length, names: t.map(e => L.gearName(L.itemOf(S, e.dataset.item))), focus: document.activeElement && document.activeElement.id, packN: L.packCount(S), all: S.bag.length, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
      await pg.evaluate(() => document.querySelector('[data-invw=pack]').click()); await pg.waitForTimeout(150);
      const p0 = await g(); T.ok(p0.n === p0.packN && p0.worn === 0, `${size}: In pack shows only unworn pieces (${p0.n}/${p0.packN}, ${p0.worn} worn)`);
      await pg.evaluate(() => document.querySelector('[data-invw=worn]').click()); await pg.waitForTimeout(150);
      const w0 = await g(); T.ok(w0.n > 0 && w0.n === w0.all - w0.packN && w0.tags === w0.n, `${size}: Worn shows every worn piece with its wearer's name (${w0.n}, ${w0.tags} tags)`);
      await pg.evaluate(() => document.querySelector('[data-invw=all]').click()); await pg.waitForTimeout(150);
      const b0 = await g(); T.ok(b0.n === b0.all && b0.tags === b0.worn, `${size}: Both shows pack and worn, worn ones tagged (${b0.n}/${b0.all})`);
      const [want, want3] = await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH; return [L.gearName(S.bag[3]).split(' ').pop(), L.gearName(S.bag[3])]; });
      await pg.click('#invq'); await pg.keyboard.type(want.slice(0, 2), { delay: 30 }); await pg.waitForTimeout(400); await pg.keyboard.type(want.slice(2), { delay: 30 }); await pg.waitForTimeout(200);
      const q = await g(); T.ok(q.n > 0 && q.n < b0.n && q.names.includes(want3) && q.focus === 'invq', `${size}: search "${want}" narrows the grid and keeps the box focused (${q.n}, focus ${q.focus})`);
      await pg.click('[data-invclear]'); await pg.waitForTimeout(150);
      await pg.click('[data-gfold=f]'); await pg.waitForTimeout(150);
      await pg.selectOption('[data-invs=sort]', 'name'); await pg.waitForTimeout(200);
      const az = await g(); T.ok(az.names.every((x, i) => !i || az.names[i - 1].localeCompare(x) <= 0) && az.n === az.all, `${size}: Name A-Z sorts by name and the clear button resets the search (${az.n})`);
      T.ok(az.pageW <= az.vw, `${size}: no sideways scroll on the pack`);
      // a rarity filter whose last piece is gone still shows in the menu, and Show all gear clears it (John, 1 Jan 2027: "0 of 546 shown" under Any)
      await pg.evaluate(() => document.querySelector('[data-invw=pack]').click()); await pg.waitForTimeout(150);
      const gone = await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH, r = S.bag.find(it => !L.wearer(S, it.uid)).rar; return r; });
      await pg.selectOption('[data-invs=rar]', gone); await pg.waitForTimeout(150);
      await pg.evaluate(r => { const S = window.LHDebug.S, L = window.LH, to = L.RARITY.find(x => x.id !== r).id; S.bag.forEach(it => { if (it.rar === r && !L.wearer(S, it.uid)) it.rar = to; }); document.querySelector('[data-invw=pack]').click(); }, gone); await pg.waitForTimeout(200);
      const e0 = await g(), sel = await pg.evaluate(() => document.querySelector('[data-invs=rar]').value);
      T.ok(e0.n === 0 && sel === gone, `${size}: a rarity with no pieces left still shows in the Rarity menu (${sel}, ${e0.n} shown)`);
      if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/packempty-' + size + '.png' });
      await pg.click('[data-invreset]', { timeout: 3000 }).catch(() => {}); await pg.waitForTimeout(200);
      const e1 = await g(), sel1 = await pg.evaluate(() => document.querySelector('[data-invs=rar]').value);
      T.ok(e1.n === e1.packN && e1.n > 0 && sel1 === 'all', `${size}: Show all gear brings the whole pack back (${e1.n}/${e1.packN})`);
      await pg.evaluate(() => document.querySelector('.tabs [data-tab=guild]').click()); await pg.waitForTimeout(300);
      await pg.evaluate(() => document.querySelector('[data-expgo]').click()); await pg.waitForTimeout(300);
      const ex = await pg.evaluate(() => [...document.querySelectorAll('#expteam [data-pk]')].map(b => b.querySelector('.expst') ? b.querySelector('.expst').textContent : ''));
      const jobAt = ex.findIndex(x => x && x !== 'Idle');
      T.ok(jobAt > 0 && ex.slice(0, jobAt).every(x => x === 'Idle') && /Prospector/.test(ex[jobAt]), `${size}: expedition picker lists idle first, then who is on a camp job (${ex.join(', ')})`);
      T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close(); }
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
