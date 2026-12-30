// node tests/foegap.test.js
// John, 29 Dec 2026: "creatures aren't loading for me". His save said the next foe was 19 minutes away (stamped while a
// clock ran ahead), so floor 40 stood empty. A wait that long is a clock mistake and is dropped; real gaps still hold.
const { L, party, suite } = require('./lib');
const T = suite('empty floor after a clock ran ahead');
const now = Date.now();
for (const f of [40, 41]) {
  const s = party('mage', [], { floor: f, lv: 300 }); s.foe = null; s.foeGap = now + 19 * 60e3;
  L.tick(s, 0.1, now, null, []); T.ok(!!s.foe, `floor ${f}: a foe steps up at once`);
}
for (const gap of [750, 900, 3000]) {
  const s = party('mage', [], { floor: 41, lv: 300 }); s.foe = null; s.foeGap = now + gap;
  L.tick(s, 0.1, now + gap - 100, null, []); T.ok(!s.foe, `a real ${gap} ms gap still holds`);
  L.tick(s, 0.1, now + gap + 1, null, []); T.ok(!!s.foe, `and ends on time`);
}
process.exit(T.done() ? 1 : 0);
