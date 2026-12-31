// node tests/ranger-bard.test.js
// v199: the Ranger and the Bard (Sigil classes). The mark, the Bard's three songs and Crescendo, saves, and that the
// Skill Web kept every older node, price and link when the two classes were added.
const { holdFoe, L, rng, COMP, party, run, badNumbers, suite } = require('./lib');
const T = suite('ranger + bard'), NOW = 1e12, near = (a, b, d) => Math.abs(a - b) <= (d || 1e-6);
const all = cls => { const s = party(cls, [COMP.tank, COMP.healer, COMP.rogue, COMP.mage], { floor: 60, lv: 100 }); holdFoe(s, NOW, f => { f.boss = 1; }); s.foe.hp = s.foe.max = 1e12; s.foe.ward = 0; s.foe.shield = 0; s.fx = {}; s.abil = {}; s.res = { you: 100 }; s.clock = NOW; return s; };
{ // both are paid classes, and no story companion has one (hires can since v201, tests/hireclass.test.js)
  for (const c of ['ranger', 'bard']) T.ok(L.PAID_CLASS[c] === 500 && L.HERO_CLASSES.includes(c) && !L.CLASS_ORDER.includes(c) && !L.MEMBERS.some(m => m.cls === c), `${c}: 500 Sigils to play`);
}
{ // the mark: everybody deals more, it ends, and a stronger mark already up stays
  const s = all('ranger'), a = L.memberDps(s, COMP.rogue, NOW + 1); const hp = s.foe.hp;
  T.ok(L.castAbility(s, 'you', NOW, []), 'Marked Volley casts'); T.ok(s.foe.hp < hp, 'the volley hits');
  T.ok(near(s.fx.vuln.v, L.VOLLEY_MARK) && s.fx.vuln.until === NOW + 6000, 'the foe is marked for 6 seconds');
  const h1 = s.foe.hp; L.damageFoe(s, 1000, NOW + 1, null, [], COMP.rogue); const m = h1 - s.foe.hp; s.fx = {}; const h2 = s.foe.hp; L.damageFoe(s, 1000, NOW + 1, null, [], COMP.rogue);
  T.ok(near(m / (h2 - s.foe.hp), 1 + L.VOLLEY_MARK, 0.01), 'a marked foe takes 15% more from the others (' + (m / (h2 - s.foe.hp)).toFixed(3) + ')'); T.ok(a > 0, 'party fights');
  const b = all('ranger'); b.fx.vuln = { v: 0.25, until: NOW + 9000 }; L.castAbility(b, 'you', NOW, []); T.ok(b.fx.vuln.v === 0.25 && b.fx.vuln.until === NOW + 9000, 'a stronger mark is not replaced');
}
{ // songs
  const s = all('bard'); T.ok(L.songOf(s).id === 'valor', 'a new Bard plays Valor');
  const v = L.memberDps(s, COMP.rogue, NOW); L.setSong(s, 'shelter'); const p = L.memberDps(s, COMP.rogue, NOW);
  T.ok(near(v / p, 1.1, 1e-3), 'Valor: +10% for a companion (' + (v / p).toFixed(3) + ')'); T.ok(near(L.songNow(s, 'guard', NOW), 0.08), 'Shelter: 8% less damage');
  L.setSong(s, 'valor'); const before = L.memberDps(s, COMP.rogue, NOW); L.castAbility(s, 'you', NOW, []);
  T.ok(near(L.memberDps(s, COMP.rogue, NOW + 1) / before, 1.3 / 1.1, 1e-3), 'Crescendo: the song is three times as strong'); T.ok(near(L.memberDps(s, COMP.rogue, NOW + 9000) / before, 1, 1e-3), 'and ends after 8 seconds');
  s.down.you = 1; T.ok(!L.singing(s) && L.songVal(s, 'pdps') === 0, 'the song stops when the Bard falls'); s.down = {};
  T.ok(!L.setSong(s, 'nope') && L.songOf(s).id === 'valor', 'an unknown song is refused'); s.song = 'junk'; T.ok(L.songOf(s).id === 'valor', 'a broken save falls back to Valor');
  s.song = 'solace'; const t = L.migrate(JSON.parse(JSON.stringify(s))); T.ok(t.song === 'solace', 'the song is saved');
  const m = all('mage'); m.song = 'valor'; T.ok(!L.singing(m) && L.songVal(m, 'pdps') === 0, 'no other class sings');
}
{ // solace heals, shelter protects, in a real tick
  const s = all('bard'); L.setSong(s, 'solace'); s.foe.atk = 0; s.autoCast = false; for (const id of s.party) if (id) s.hp[id] = L.maxHpOf(s, id) * 0.3; const id = COMP.tank, h = s.hp[id];
  const m = JSON.parse(JSON.stringify(s)); L.setSong(m, 'valor'); let now = NOW; for (let i = 0; i < 20; i++) { now += 100; L.tick(s, 0.1, now, rng(1), []); } now = NOW; for (let i = 0; i < 20; i++) { now += 100; L.tick(m, 0.1, now, rng(1), []); }
  T.ok(s.hp[id] - m.hp[id] > L.maxHpOf(s, id) * 0.006 && h > 0, 'Solace heals the party on top of the healer');
}
{ // a borrowed Bard: the build card leaves the song and Rallying Light out, so neither counts twice
  const s = all('bard'); L.setSong(s, 'valor'); const a = L.buildCard(s); L.setSong(s, 'shelter'); const b = L.buildCard(s); T.ok(a.d > 0 && near(a.d / b.d, 1) && near(a.h / b.h, 1), 'the build card is the same whatever the song');
}
{ // away income counts the song and Crescendo, and nothing breaks in a long fight
  const s = all('bard'); L.setSong(s, 'shelter'); const a = L.steadyPartyDps(s); L.setSong(s, 'valor'); const b = L.steadyPartyDps(s); T.ok(b / a > 1.1 && b / a < 1.3, 'time away counts Valor and Crescendo (' + (b / a).toFixed(3) + ')');
  for (const c of ['ranger', 'bard']) for (const song of ['valor', 'shelter', 'solace']) { const q = party(c, [COMP.tank, COMP.healer], { floor: 11, lv: 60 }); q.song = song; run(q, 120, { t0: NOW }); T.ok(!badNumbers(q).length && q.stats.kills > 0, `${c}, ${song}: two minutes of fights`); }
}
{ // the web: the six older classes kept every node in place, and the new ones only hang off two crossroads
  const old = L.WEB_LIST.filter(k => !/ranger|bard/.test(k.id)); T.ok(old.length === 313, 'the older web still has its 313 nodes (' + old.length + ')');
  T.ok(old.reduce((a, k) => a + (k.cost || 0), 0) === 619, 'at the same total price'); const out = L.WEB_EDGES.filter(([a, b]) => /ranger|bard/.test(a) !== /ranger|bard/.test(b)).map(e => e.join('>')).sort();
  T.ok(out.length === 2, 'one link in for each new class (' + out + ')');
}
process.exit(T.done() ? 1 : 0);
