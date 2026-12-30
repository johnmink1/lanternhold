// node tests/reroll.test.js
// Kyvia, 29 Dec 2026: "Rerolling hires never seems to change the three Legendary heroes on hire." Legendaries the story
// sends stay on offer until hired, by design, but a reroll could also deal a second copy of one that was waiting.
const { L, party, suite } = require('./lib');
const T = suite('guild hall rerolls');
const keep = L.LORE_LEGENDS.slice(0, 3);
const mk = () => { const s = party('tank', [], { floor: 120, lv: 100 }); s.unlocked = s.unlocked.filter(id => !L.LORE_LEGENDS.includes(id)); L.hallState(s);
  s.hall.offers = s.hall.offers.filter(o => !o.legend).concat(keep.map(id => ({ id, rar: 'legendary', legend: 1, keep: 1 }))); s.dust = 1e15; return s; };
const ids = s => s.hall.offers.map(o => o.id), dup = s => new Set(ids(s)).size !== ids(s).length;
let dups = 0, lost = 0, short = 0, same = 0, other = 0;
const s = mk();
for (let i = 0; i < 3000; i++) {
  const was = s.hall.offers.filter(o => !o.keep).map(o => o.id); s.hall.rr = 0; s.dust = 1e15; L.npcReroll(s);
  if (dup(s)) dups++; if (!keep.every(id => ids(s).includes(id))) lost++;
  const now = s.hall.offers.filter(o => !o.keep); if (now.length !== 6) short++;
  if (now.some(o => !o.legend && was.includes(o.id))) same++; if (now.some(o => o.legend)) other++;
}
T.ok(!dups, `no second copy of a waiting Legendary (${dups} of 3000 rerolls)`);
T.ok(!lost, 'waiting Legendaries stay through every reroll');
T.ok(!short && !same, `the other six are all new each time (${short} short, ${same} repeated)`);
T.ok(other > 0, `Legendaries who are not waiting still turn up (${other} of 3000)`);
// The 4 hour rotation deals six new faces beside them too.
let rot = 0; const s2 = mk();
for (let i = 1; i <= 1500; i++) { L.hallState(s2, Date.now() + i * L.NPC_ROTATE); if (dup(s2) || s2.hall.offers.filter(o => !o.keep).length !== 6) rot++; }
T.ok(!rot, `the rotation always deals six beside them (${rot} of 1500 wrong)`);
// A save that already holds two copies is cleaned up by the next reroll.
const s3 = mk(); s3.hall.offers.push({ id: keep[0], rar: 'legendary', legend: 1 }); L.npcReroll(s3);
T.ok(!dup(s3), 'an old double is gone after one reroll');
process.exit(T.done() ? 1 : 0);
