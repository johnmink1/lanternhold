// node tests/lead.test.js
// v182 Rallying Light (John, 25 Dec 2026): a Tank, Healer or Paladin hero lifts party damage, growing from floor 25 to 75.
const { L, COMP, party, badNumbers, suite } = require('./lib');
const T = suite('rallying light');
const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
const comps = [COMP.tank, COMP.healer, COMP.rogue, COMP.necro];
for (const c of L.HERO_CLASSES) {
  const s = party(c, comps, { floor: 51, lv: 200 }), at = f => { s.maxFloorEver = f; return L.leadBonus(s); }, full = L.LEAD[c] || 0;
  T.ok(at(1) === 0 && at(25) === 0 && near(at(50), full / 2) && near(at(75), full) && near(at(400), full), `${c}: 0 to floor 25, half at 50, +${full * 100}% from 75`);
  s.maxFloorEver = 25; const d0 = L.memberDps(s, COMP.rogue, 1e12), a0 = L.steadyPartyDps(s), h0 = L.maxHpOf(s, 'you'), b0 = L.buildCard(s);
  s.maxFloorEver = 75; const d1 = L.memberDps(s, COMP.rogue, 1e12), a1 = L.steadyPartyDps(s), h1 = L.maxHpOf(s, 'you'), b1 = L.buildCard(s);
  T.ok(near(d1, d0 * (1 + full)) && near(a1, a0 * (1 + full)), `${c}: companions and away income use it once`);
  T.ok(near(h0, h1) && near(b0.d, b1.d) && near(b0.hl, b1.hl), `${c}: health and the borrowed-hero card stay the same`);
  T.ok(L.perkList(s).some(g => g.id === 'lead') === !!full, `${c}: listed under Perks only when it does something`);
  T.ok(!badNumbers(L.perkList(s)).length, `${c}: no broken numbers`);
}
{ // skeletons get it at the moment they are raised, like every other party bonus
  const go = f => { const s = party('healer', comps, { floor: 51, lv: 200 }); s.maxFloorEver = f; s.foe = { hp: 1e12, max: 1e12, atk: 0, name: 'D', sprite: 'rat', boss: true }; L.castAbility(s, COMP.necro, 1e12, []); return s.minions[0].dps; };
  T.ok(near(go(75), go(25) * 1.4), 'skeletons hit 40% harder with a Healer hero');
}
{ // a Tank, Healer or Paladin companion gives nothing
  const s = party('mage', comps, { floor: 100, lv: 200 }); T.ok(L.leadBonus(s) === 0, 'a Mage hero with a Tank and a Healer companion gets nothing');
}
{ const s = party('healer', comps, { floor: 100, lv: 200 }); L.registerHero(s); s.kindling = 99; T.ok(L.changeClass(s, 'mage') && L.leadBonus(s) === 0, 'changing class to Mage ends it at once'); }
process.exit(T.done() ? 1 : 0);
