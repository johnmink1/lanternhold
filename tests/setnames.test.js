// node tests/setnames.test.js
// Set pieces that any class can wear (job sets, region sets) must not name an armor material, because a cloth class
// can get them too (Kyvia, Discord 2 Dec 2026: a Necromancer's cloth helmet was called "Armorer's Leather Cap").
const { L, suite } = require('./lib');
const T = suite('set names');
const MAT = /\b(leather|cloth|plate|silk|robe|mail|chain|hide|linen|velvet|scale)\b/i;
let n = 0;
for (const cls of Object.keys(L.CLASSES)) for (const slot of L.SLOTS) {
  for (const k in L.JOB_SETS) { const name = L.gearName({ cls, slot, rar: 'set', jset: k, ilvl: 10, up: 0 }); n++; T.ok(!MAT.test(name), `job set ${k} ${cls} ${slot}: "${name}" names no armor material`); }
  for (let i = 0; i < L.REGION_SETS.length; i++) { const name = L.gearName({ cls, slot, rar: 'set', rset: i, ilvl: 10, up: 0 }); n++; T.ok(!MAT.test(name), `region set ${i} ${cls} ${slot}: "${name}" names no armor material`); }
}
T.ok(L.gearName({ cls: 'necro', slot: 'head', rar: 'set', jset: 'armor', ilvl: 165, up: 0 }) === 'Armorer’s Work Cap', 'the Armorer job set helmet is the Armorer’s Work Cap');
process.exit(T.done() ? 1 : 0);
