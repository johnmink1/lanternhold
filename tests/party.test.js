// node tests/party.test.js
// Every class paired with itself and every other class. Catches state that is kept per class (or for "the" caster)
// instead of per hero: a second caster's ability must never undo or replace the first one's.
// (Kyvia, 30 Nov 2026: a second Necromancer's Raise Dead wiped the first one's skeletons.)
const { holdFoe, L, rng, COMP, COMP2, party, run, badNumbers, snap, suite } = require('./lib');
const T = suite('party');
const t0 = 1e12;
// Paths that every cast is allowed to change for everyone: shared pools, counters and the foe.
const SHARED = /^(hp|res|oom|down|dots|poison|foe|gold|stats|clock|q|qd|qb|qh|lore|feats|meter)(\.|$)/;
const names = id => (L.memberById(id) || {}).cls + ':' + id;

function castPair(s, a, b, label) {
  holdFoe(s, t0, f => { f.boss = 1; }); // a foe that lives through both casts
  for (const id of s.party) if (id) s.hp[id] = L.maxHpOf(s, id) * 0.3; // hurt, so heals do something
  s.down = {};
  const s0 = snap(s);
  const okA = L.castAbility(s, a, t0, []);
  const s1 = snap(s);
  const okB = L.castAbility(s, b, t0 + 1000, []);
  const s2 = snap(s);
  if (!T.ok(okA && okB, `${label}: both casts went off (${okA}, ${okB})`)) return;
  const mine = Object.keys(s1).filter(p => s1[p] !== s0[p] && !SHARED.test(p) && !p.startsWith('abil.' + b));
  const lost = mine.filter(p => s2[p] !== s1[p]);
  T.ok(!lost.length, `${label}: ${names(b)}'s cast left ${names(a)}'s ability alone` + (lost.length ? ' (changed ' + lost.slice(0, 4).join(', ') + ')' : ''));
  // summons: the second caster adds its own, it never replaces the first caster's
  if (L.memberById(a).cls === 'necro' && L.memberById(b).cls === 'necro') {
    const n1 = Object.keys(s1).filter(p => /^minions\.\d+\.max$/.test(p)).length;
    const n2 = Object.keys(s2).filter(p => /^minions\.\d+\.max$/.test(p)).length;
    T.ok(n2 > n1, `${label}: two Necromancers field both sets of skeletons (${n1} -> ${n2})`);
  }
  // shared buffs (Paladin's Oath shield): a weaker or equal cast must not shorten or weaken the stronger one
  const sh1 = s1['fx.shield.v'], sh2 = s2['fx.shield.v'];
  if (sh1 != null) T.ok(sh2 >= sh1 && s2['fx.shield.until'] >= s1['fx.shield.until'], `${label}: Oath shield kept its strength and length`);
}

const CL = L.HERO_CLASSES, CO = L.CLASS_ORDER;
for (const h of CL) for (const c of CO) {
  // hero + companion of class c, both directions
  let s = party(h, [COMP[c]]); castPair(s, 'you', COMP[c], `${h} hero then ${c} companion`);
  s = party(h, [COMP[c]]); castPair(s, COMP[c], 'you', `${c} companion then ${h} hero`);
}
for (const c of CO) { const s = party('tank', [COMP[c], COMP2[c]]); castPair(s, COMP[c], COMP2[c], `two ${c} companions`); }

// Fights: every hero class with two companions of the same class, 3 minutes each. Nothing may turn NaN, every
// member must deal or heal something, and every member that wants to cast must get its ability off.
for (const h of CL) for (const c of CO) {
  const s = party(h, [COMP[c], COMP2[c]], { lv: 30 }), ev = run(s, 180, { t0 });
  const bad = badNumbers(s);
  T.ok(!bad.length, `${h} + two ${c}: no NaN/Infinity in the save (${bad.slice(0, 3).join(', ')})`);
  const cast = {}; for (const e of ev) if (e.type === 'ability') cast[e.id] = 1;
  // A mage casts about twice in 3 minutes and is now and then dead for both (1 run in 9), so give a fight up to 15.
  const mute = () => s.party.some(id => id && !cast[id] && !['tank', 'paladin', 'healer'].includes(L.memberById(id).cls));
  for (let i = 0; i < 4 && mute(); i++) for (const e of run(s, 180, { seed: 11 + i })) if (e.type === 'ability') cast[e.id] = 1;
  for (const id of s.party.filter(Boolean)) {
    const cls = L.memberById(id).cls;
    if (cls === 'tank' || cls === 'paladin' || cls === 'healer') continue; // they cast only when hurt or vs guardians
    T.ok(cast[id], `${h} + two ${c}: ${names(id)} cast its ability within 15 minutes of fighting`);
  }
  T.ok(s.stats.kills > 0, `${h} + two ${c}: the party killed something in 3 minutes`);
}
// Healers: a party with two healers, both get to heal (heal-per-second keyed by healer, not by class)
{
  const s = party('healer', [COMP.healer]);
  T.ok(L.healPerSec(s, 'you') > 0 && L.healPerSec(s, COMP.healer) > 0, 'two healers both heal');
}
// Life drain heals each Necromancer itself, never the rest of the party (John, 30 Nov 2026)
{
  const s = party('necro', [COMP.tank, COMP.necro]); holdFoe(s, t0); s.foe.hp = s.foe.max = 1e30;
  for (const id of s.party) if (id) s.hp[id] = 1;
  L.damageFoe(s, 1e6, t0, rng(1), [], null);
  T.ok(s.hp.you > 1 && s.hp[COMP.necro] > 1, 'life drain heals both Necromancers');
  T.ok(s.hp[COMP.tank] === 1, 'life drain does not heal the rest of the party');
}
process.exit(T.done() ? 1 : 0);
