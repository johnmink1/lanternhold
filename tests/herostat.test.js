// node tests/herostat.test.js
// Hero stats on rings and trinkets (John, 1 Jan 2027): +2 on Rare, +4 on Epic, at most +20 a stat, your own hero only.
const { L, COMP, party, suite, rng } = require('./lib');
const T = suite('hero stats on gear'), near = (a, b) => Math.abs(a - b) < 1e-9;
let n = 0;
const mk = () => { const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro], { floor: 100, lv: 600 }); s.bag = []; s.gear = {}; s.attr = {}; s.foe = null; s.unlocks = { you: { rings: 4, neck2: 1 } }; return s; };
const add = (s, o) => { const it = L.normItem(Object.assign({ uid: 'h' + n++, cls: 'mage', slot: 'ring', rar: 'epic', ilvl: 10, up: 0, t: 0, en: '' }, o)); s.bag.push(it); return it; };
{ // the points, the limit, and who they help
  const s = mk(), a = add(s, { hs: 'lck' }), base = L.lootBonus(s).total; T.ok(L.gearPts(s, 'lck') === 0, 'nothing from the pack');
  T.ok(L.equip(s, 'you', a.uid) && L.gearPts(s, 'lck') === 4 && near(L.lootBonus(s).total, base + 0.02) && near(L.recipeLuck(s), 0.02), 'an Epic Luck ring: +4 Luck, 2% more gear and recipe finds');
  const b = add(s, { rar: 'rare', slot: 'neck', hs: 'lck' }); L.equip(s, 'you', b.uid); T.ok(L.gearPts(s, 'lck') === 6, 'a Rare trinket adds 2');
  for (let i = 0; i < 4; i++) L.equip(s, 'you', add(s, { hs: 'lck' }).uid); T.ok(L.gearPts(s, 'lck') === L.HS_CAP && L.HS_CAP === 20, 'never more than +20 a stat');
  s.attr = { lck: 89 }; T.ok(near(L.recipeLuck(s), 109 * 0.005), 'it counts past 99'); T.ok(L.statScore(s, 'lck') === 99 && !L.addStat(s, 'lck', 1), 'placed points still stop at 99');
  s.party[s.party.indexOf('you')] = null; T.ok(near(L.recipeLuck(s), 0), 'only while the hero is in the party');
}
{ const s = mk(), a = add(s, { hs: 'str' }), d = L.steadyDps(s, COMP.rogue); L.equip(s, COMP.tank, a.uid); T.ok(L.gearPts(s, 'str') === 0 && near(L.steadyDps(s, COMP.rogue), d), 'on a companion the stat does nothing');
  L.unequip(s, COMP.tank, 'ring1'); L.equip(s, 'you', a.uid); T.ok(L.steadyDps(s, COMP.rogue) > d * 1.005, 'on the hero Strength lifts the party'); }
{ const s = mk(), a = add(s, { hs: 'dex', cls: 'rogue' }); L.equip(s, 'you', a.uid); s.attr = {}; const c0 = L.statVal(s, 'crit'); T.ok(near(c0, 0.004), 'any class can wear it, and Dexterity gives crits'); }
{ // swapping with a Draught just before the kill (the same guardian waits while gear changes)
  const s = mk(), lk = add(s, { hs: 'lck' }), st = add(s, { hs: 'str' }); L.equip(s, 'you', st.uid, 'ring1');
  s.foe = { hp: 1e30, max: 1e30, atk: 0, name: 'Dummy', sprite: 'rat', boss: true, mods: [] }; let now = 1e12; const tick = () => L.tick(s, 0.1, now += 100, rng(3), []); tick();
  L.equip(s, 'you', lk.uid, 'ring1'); tick(); T.ok(L.gearPts(s, 'lck') === 4 && L.gearPtsOn(s, 'lck') === 0 && near(L.recipeLuck(s), 0), 'a ring put on mid-fight waits for the next foe'); T.ok(near(L.statVal(s, 'pdps'), 0), 'the one taken off stops at once');
  s.foe = Object.assign({}, s.foe, { hs: undefined }); tick(); T.ok(near(L.recipeLuck(s), 0.02), 'the next foe counts it');
}
{ // the whole kill: recipe misses show the Luck used
  const kill = swap => { const s = mk(), lk = add(s, { hs: 'lck' }); s.floor = s.maxFloor = 100; s.foeIdx = 0; s.lantern = 0; if (!swap) L.equip(s, 'you', lk.uid); let now = 1e12; s.foe = L.makeFoe(s, rng(5)); if (!s.foe.boss) return null; L.tick(s, 0.01, now += 10, () => 0.999, []); if (swap) L.equip(s, 'you', lk.uid); s.foe.hp = 1; for (let i = 0; i < 50 && !Object.keys(L.forgeOf(s).mi).length; i++) L.tick(s, 0.1, now += 100, () => 0.999, []); return L.forgeOf(s).mi.epic; };
  const fair = kill(false), cheat = kill(true); T.ok(fair === 1.02 && cheat === 1, `a guardian kill counts Luck worn from the start (${fair}), not a last-second swap (${cheat})`);
}
{ // merge risk and wages use placed points
  const s = mk(), x = add(s, { slot: 'head' }), y = add(s, { slot: 'head' }), m = L.mergeRisk(s, x, y).risk, w = L.wageRelief(s).total; for (const h of ['lck', 'int', 'cha']) L.equip(s, 'you', add(s, { hs: h }).uid); T.ok(L.mergeRisk(s, x, y).risk === m && L.wageRelief(s).total === w, 'swapping rings at the shop changes no merge risk and no wages'); }
{ // merging, and bulk tools
  const s = mk(), a = add(s, { hs: 'lck' }), b = add(s), c = add(s, { hs: 'str' }); T.ok(!L.mergeable(a, c), 'two different stats do not merge'); const q = L.mergeItems(s, b.uid, a.uid, () => 0.999, []); T.ok(q.ok && q.item.hs === 'lck' && L.hsPts(q.item) === 4, 'merging keeps the stat and never raises it');
  const t = mk(); for (let i = 0; i < 4; i++) add(t, { hs: 'lck' }); T.ok(!L.massMergePlan(t, 10).length && !L.breakList(t, ['rare', 'epic']).length, 'mass merge and mass break-down leave them alone'); }
{ // the player can let bulk tools take them (Kyvia, 1 Jan 2027); worn, locked and loadout pieces still stay
  const s = mk(), mkr = o => add(s, Object.assign({ rar: 'rare', ilvl: 5, hs: 'lck' }, o)), spare = mkr(), lock = mkr({ lk: 1 }), lo = mkr(), worn = mkr(); lock.lk = true;
  L.equip(s, 'you', lo.uid); L.saveLoadout(s, 0, 'A'); L.equip(s, 'you', worn.uid); for (const p in s.gear.you) if (s.gear.you[p] === lo.uid) delete s.gear.you[p];
  s.autoScrap = { on: true, r: ['rare'], up: true }; T.ok(!L.autoScrapPack(s).length && !L.autoScrapHit(s, spare), 'auto-scrap leaves stat pieces alone by default');
  s.autoScrap.hs = true; T.ok(L.autoScrapPack(s).map(x => x.uid).join() === spare.uid && L.autoScrapHit(s, spare), 'ticked, auto-scrap takes only the spare one');
  s.party = [null]; T.ok(!L.breakList(s, ['rare']).length && L.breakList(s, ['rare'], true).map(x => x.uid).join() === spare.uid, 'the Forge takes only the spare one, when asked');
  T.ok(L.migrate(JSON.parse(JSON.stringify(s))).autoScrap.hs === true, 'the choice is kept in the save'); }
{ // only found Rare and Epic rings and trinkets may carry one; anything else loses it on load
  for (const o of [{ rar: 'common' }, { rar: 'legend' }, { rar: 'mythic' }, { slot: 'head' }, { hs: 'xxx' }, { pw: 'mage4' }, { cu: 'hat' }]) { const s = mk(), it = add(s, Object.assign({ hs: 'lck' }, o)); T.ok(!it.hs && L.hsPts(it) === 0, 'no stat on ' + JSON.stringify(o)); } }
{ // drops: one in three, Luck twice as often
  const s = mk(), r = rng(11), c = {}; let j = 0, h = 0, bad = 0; for (let i = 0; i < 150000; i++) { const it = L.rollGear(s, 100, { boost: 1 }, r), can = (it.slot === 'ring' || it.slot === 'neck') && (it.rar === 'rare' || it.rar === 'epic'); if (can) j++; if (it.hs) { h++; c[it.hs] = (c[it.hs] || 0) + 1; if (!can) bad++; } }
  T.ok(!bad && Math.abs(h / j - 1 / 3) < 0.03 && Object.keys(c).length === 7, `${(h / j * 100).toFixed(1)}% of Rare and Epic rings and trinkets carry a stat`); T.ok(c.lck / h > 0.21 && c.lck / h < 0.29, `Luck is ${(c.lck / h * 100).toFixed(0)}% of them`); }
process.exit(T.done() ? 1 : 0);
