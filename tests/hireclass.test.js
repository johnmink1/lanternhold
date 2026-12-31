// node tests/hireclass.test.js
// v201: Paladins, Rangers and Bards for hire at the Guild Hall, for everyone. Playing as one still takes the Sigil unlock.
const { holdFoe, L, rng, party, run, badNumbers, suite } = require('./lib');
const T = suite('Sigil class hires'), NOW = 1e12, near = (a, b, d) => Math.abs(a - b) <= (d || 1e-6), NEW = ['paladin', 'ranger', 'bard'];
// a party with hired companions of these classes
const mk = (hero, cls, o) => { const s = party(hero, [], Object.assign({ floor: 60, lv: 100 }, o)); s.hires = {}; cls.forEach((c, i) => { const id = 'nh' + i; s.hires[id] = { rar: 'rare', kind: 'sign', at: 0, until: 0, m: { id, name: 'H' + i, cls: c, side: 'mercy', rar: 'rare', hue: 0 } }; s.unlocked.push(id); s.levels[id] = 100; });
  L.registerHero(s); cls.forEach((c, i) => { s.traits = s.traits || {}; s.traits['nh' + i] = { pos: { k: '-', v: 0, at: 9 }, kin: { k: '-', v: 0, cls: '-' }, camp: { k: '-', v: 0 } }; L.seat(s, 'nh' + i, i + 1); }); for (const id of s.party) if (id) s.hp[id] = L.maxHpOf(s, id); return s; };
const still = s => { holdFoe(s, NOW, f => { f.boss = 1; }); s.fx = {}; s.abil = {}; s.res = {}; return s; };
{ // the pool: every class turns up about equally often
  const s = L.newState(), r = rng(5), n = {}; let tot = 0; const mr = Math.random; Math.random = r; L.hallState(s); for (let i = 0; i < 1500; i++) for (const o of (s.dust = 1e18, s.hall.rr = 0, L.npcReroll(s), s.hall.offers)) if (!o.legend) { n[o.cls] = (n[o.cls] || 0) + 1; tot++; }
  Math.random = mr; T.ok(L.HERO_CLASSES.length === 8 && L.HERO_CLASSES.every(c => near(n[c] / tot, 1 / 8, 0.012)), 'all eight classes, about 1 in 8 each');
  T.ok(['tank', 'healer', 'rogue', 'mage', 'necro'].every((c, i) => near(L.TRAIN_K[c], 1 + i * 0.6)) && NEW.every(c => L.TRAIN_K[c] >= 1.6), 'training prices of the first five unchanged, the new three priced');
}
for (const c of NEW) { // hire one for real, seat them, fight, save and load
  const s = party('mage', [], { floor: 11, lv: 60 }); s.maxFloorEver = 61; s.gold = 1e30; s.dust = 1e12; L.hallState(s); s.hall.offers = [{ id: 'nx' + c, name: 'Tamsin', cls: c, side: 'mercy', rar: 'rare', hue: 0 }];
  const h = L.npcHire(s, 'nx' + c, 'sign', 'gold'); T.ok(h.ok && L.memberById(h.id).cls === c, `${c}: can be hired without any unlock`); L.seat(s, h.id, 1); s.hp[h.id] = L.maxHpOf(s, h.id);
  T.ok(L.heroCls(s) === 'mage' && L.PAID_CLASS[c] > 0, `${c}: your hero stays a Mage and the class stays paid`);
  run(s, 60); T.ok(!badNumbers(s).length && s.stats.kills > 0, `${c}: fights without bad numbers`);
  const t = L.migrate(JSON.parse(JSON.stringify(s))); T.ok(t.hires[h.id].m.cls === c && t.unlocked.includes(h.id), `${c}: kept in the save`);
  T.ok(L.npcRelease(s, h.id, 'sent') && s.hall.bench.some(b => b.id === h.id && b.cls === c), `${c}: can be let go to the bench`);
  const q = still(mk('mage', [c])); T.ok(L.castAbility(q, 'nh0', NOW, []) && L.abilityText(q, 'nh0').length > 20, `${c}: casts its ability`);
}
{ // songs of hired Bards
  const s = still(mk('mage', ['bard', 'bard', 'rogue'])), d = () => L.memberDps(s, 'nh2', NOW + 1); T.ok(L.singerOf(s) === 'nh0', 'the first Bard sings');
  const a = d(); L.setSong(s, 'shelter'); const b = d(); T.ok(near(a / b, 1.06, 1e-3), 'two Bards: still +6%, songs do not add up'); T.ok(near(L.songNow(s, 'guard', NOW), 0.048), 'the song can be switched'); L.setSong(s, 'valor');
  L.castAbility(s, 'nh1', NOW, []); T.ok(near(d(), a, a * 1e-6), 'the second Bard’s Crescendo leaves the song alone'); T.ok(/Another Bard/.test(L.abilityText(s, 'nh1')) && !/Another Bard/.test(L.abilityText(s, 'nh0')), 'and the ability text says so');
  L.castAbility(s, 'nh0', NOW, []); T.ok(near(d() / a, 1.18 / 1.06, 1e-3), 'the singer’s Crescendo makes it three times as strong');
  s.abil = {}; s.down.nh0 = NOW + 1e6; T.ok(L.singerOf(s) === 'nh1' && near(d(), a, a * 1e-6), 'if the singer falls the next Bard takes the song up'); s.down.nh1 = NOW + 1e6; T.ok(!L.singing(s) && near(d(), b, b * 1e-6), 'and with none standing it stops');
  const y = still(mk('bard', ['bard'])); T.ok(L.singerOf(y) === 'you', 'your own Bard hero leads'); T.ok(near(L.songVal(y, 'pdps'), 0.1), 'at full strength'); y.down.you = NOW + 1e6; T.ok(L.singerOf(y) === 'nh0', 'a hired Bard stands in when the hero falls');
  const g = still(mk('mage', ['bard'])); L.setSong(g, 'valor'); const c1 = L.buildCard(g); L.setSong(g, 'shelter'); T.ok(near(c1.d / L.buildCard(g).d, 1), 'the build card leaves a hired Bard’s song out');
}
{ // hire prices don't move with the song, and a hired Paladin brings the aura
  const s = mk('mage', ['bard', 'tank']), t = JSON.parse(JSON.stringify(s)); L.setSong(s, 'valor'); L.setSong(t, 'shelter'); T.ok(near(L.npcIncomeMin(s) / L.npcIncomeMin(t), 1, 1e-6), 'hire prices ignore the song');
  T.ok(L.hazAura(mk('mage', ['paladin'])) === L.HAZ_AURA && L.hazAura(mk('mage', ['ranger'])) === 0, 'a hired Paladin shields the party in hazard rooms');
  // hires are registered globally, so each party is measured before the next one is made
  const hit = q => L.soak(q, 'nh1', 1000, NOW, () => 0.99), G = 1000 * (1 - L.PAL_GUARD), at = (h, c) => hit(still(mk(h, c)));
  T.ok(near(at('mage', ['healer', 'mage']), 1000), 'no Paladin, no aura'); T.ok(near(at('mage', ['paladin', 'mage']), G) && near(at('paladin', ['healer', 'mage']), G), 'the aura cuts hits on everyone by 10% in any fight, hired or played');
  T.ok(near(at('mage', ['paladin', 'mage', 'paladin']), G), 'two Paladins do not add up'); const one = still(mk('mage', ['paladin', 'mage'])); one.down.nh0 = NOW + 1e6; T.ok(near(hit(one), 1000), 'the aura ends when the Paladin falls');
  const x = mk('ranger', ['tank']); T.ok(!L.singing(x), 'no Bard, no song');
}
process.exit(T.done() ? 1 : 0);
