// node tests/wearer.test.js
// Gear helps its wearer only, and says so, unless it says "Party buff" (John, 30 Dec 2026).
const { L, COMP, party, suite } = require('./lib');
const T = suite('wearer'), PB = /^Party buff: /, W = /wearer/;
const PARTY_K = ['parts', 'lamp', 'gold', 'loot', 'xp', 'shield', 'rally', 'mend', 'vuln', 'raise', 'mark', 'swell'];
for (const rc of L.RECIPES) {
  T.ok(PB.test(rc.fx) || W.test(rc.fx), rc.name + ' names the wearer or says Party buff: ' + rc.fx);
  if (Object.keys(rc.k).some(k => PARTY_K.includes(k))) T.ok(PB.test(rc.fx), rc.name + ' reaches the party, so it says Party buff');
}
for (const q of L.CURIOS.concat(L.GG_RINGS)) T.ok(PB.test(q.fx), q.name + ' says Party buff');
for (const x of L.SETS) for (const t of [x.two, x.three]) T.ok(PB.test(t) || W.test(t), x.name + ': ' + t);
for (const k in L.ENCH) { const t = L.enchText({ id: k, t: 3 }); T.ok(L.ENCH[k].per ? W.test(t) && !PB.test(t) : PB.test(t), L.ENCH[k].name + ': ' + t); }

// One class power on one hero, worn by `who`. A fresh party each time.
let n = 0;
const mk = (who, id) => {
  const s = party('mage', [COMP.tank, COMP.healer, COMP.rogue, COMP.necro], { floor: 100, lv: 600 }); s.bag = []; s.gear = {};
  if (id) { const rc = L.RECIPE_BY[id], it = { uid: 'w' + n++, cls: rc.cls, slot: rc.slot, rar: rc.rar, pw: id, ilvl: 1, up: 0, t: 0, en: '' }; if (rc.ty) it.ty = rc.ty; s.bag.push(it); s.gear[who] = { [rc.slot === 'ring' ? 'ring1' : rc.slot]: it.uid }; }
  L.enchDirty(); s.minions = []; s.fx = {}; s.res = {}; for (const x of s.party) if (x) { s.res[x] = 100; s.hp[x] = 1; }
  s.foe = { hp: 1e15, max: 1e15, atk: 0, name: 'Dummy', sprite: 'rat', boss: true }; return s;
};
const now = 1e12;
{ // Ring of Old Bones, from John's screenshot
  const bones = s => { L.castAbility(s, COMP.necro, now, []); return s.minions.map(m => m.hp)[0]; };
  const own = bones(mk(COMP.necro, 'necro4')), none = bones(mk(COMP.necro)), other = bones(mk(COMP.rogue, 'necro4'));
  T.ok(own > none * 1.45, `the Necromancer wearing it has tougher skeletons (${Math.round(none)} to ${Math.round(own)})`);
  T.ok(other === none, 'on a Rogue it does nothing for the Necromancer’s skeletons');
}
for (const [id, who, k] of [['healer3', COMP.rogue, 'rally'], ['rogue5', COMP.necro, 'vuln'], ['mage5', COMP.healer, 'rally'], ['healer2', COMP.necro, 'shield']]) {
  const s = mk(who, id); L.castAbility(s, who, now, []); T.ok(!s.fx[k], id + ' does not go off from another class’s ability');
}
{ const s = mk(COMP.healer, 'healer3'); L.castAbility(s, COMP.healer, now, []); T.ok(s.fx.rally && s.fx.rally.v === 0.2, 'on the Healer it still lifts the party'); }
{ const s = mk('you', 'healer5'), b = mk('you'); T.ok(L.abCd(s, 'you') === L.abCd(b, 'you'), 'a Mage in the Healer’s circlet recovers no sooner'); }
{ // every power but the party buffs leaves the other heroes alone
  for (const rc of L.RECIPES) if (rc.cls && rc.cls !== 'paladin' && !PB.test(rc.fx)) {
    const who = rc.cls === 'mage' ? 'you' : COMP[rc.cls], a = mk(who, rc.id), b = mk(who), out = s => JSON.stringify(s.party.filter(x => x && x !== who).map(x => { L.castAbility(s, x, now, []); return [L.memberDps(s, x, now + 1), L.maxHpOf(s, x), s.hp[x], L.abCd(s, x), L.abDur(s, x)]; }).concat([s.minions.filter(m => m.by !== who).map(m => [m.hp, m.dps])]));
    T.ok(out(a) === out(b), rc.name + ' changes nothing for the others');
  }
}
{ // Warding protects its wearer only (John, 30 Dec 2026)
  const s = mk('you'), on = COMP.healer; s.bag.push({ uid: 'wd', cls: 'healer', slot: 'chest', rar: 'epic', ilvl: 100, up: 0, t: 0, en: 'g9g9' }); s.gear[on] = { chest: 'wd' }; L.enchDirty();
  T.ok(Math.abs(L.wearVal(s, on, 'guard') - 0.09) < 1e-9 && !L.wearVal(s, 'you', 'guard') && !L.enchTotals(s).guard, 'Warding counts for its wearer, not the party');
  const M = Math.random; Math.random = () => 0.99;
  const hit = (st, id) => L.soak(st, id, 1000, now, () => 0.99), plain = mk('you'); L.enchDirty(); const base = hit(plain, on), baseYou = hit(plain, 'you'); L.enchDirty();
  T.ok(hit(s, on) < base * 0.95 && hit(s, 'you') === baseYou, 'only the wearer takes less from a blow'); Math.random = M;
}
{ const s = mk('you', null); s.bag.push({ uid: 'hd', cls: 'mage', slot: 'head', rar: 'fine', pw: 'miser', ilvl: 1, up: 0, t: 0, en: '' }); s.gear[COMP.rogue] = { neck: 'hd' }; T.ok(L.powParty(s, 'gold') === 0.05, 'a party buff counts whoever wears it'); }
{ // ability text already names the hero, so it drops the opening
  const s = mk(COMP.healer, 'healer3'), t = L.abilityText(s, COMP.healer); T.ok(/Lantern Hymn also lifts party damage/.test(t) && !/Party buff|wearer/.test(t), 'ability text: ' + t);
}
process.exit(T.done() ? 1 : 0);
