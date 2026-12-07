// node tests/rekindlewage.test.js
// Chipplin, 7 Dec 2026: he Rekindled with a few minutes of unpaid deep-floor wages. Rekindle cuts wages hundreds of
// times (power level 1, floor-1 income) and sets gold to 0, so that small debt counted as more than an hour unpaid and
// all 9 hires walked off at once. Fix: Rekindle forgives the debt. Hires who already left that way come back free.
const { L, party, suite } = require('./lib');
const T = suite('rekindle wages');
const now = Date.now();
const s = party('rogue', [], { floor: 190, lv: 270 });
const legs = L.LEGENDS.slice(0, 6);
s.hires = {};
for (const id of legs) { s.unlocked.push(id); s.levels[id] = 250; s.hires[id] = { rar: 'legendary', kind: 'sign', at: 0, until: 0, m: null }; }
legs.slice(0, 4).forEach((id, i) => L.seat(s, id, i + 1));
s.grand = Object.assign(s.grand || {}, { rekindle: 1 }); s.embers = 569; // his Ember bonus
const deep = L.wagesPerHour(s);
s.owed = deep * 0.05; s.gold = 0; // three minutes of unpaid wages at floor 190
T.ok(L.rekindle(s) > 0, 'Rekindle runs');
T.ok(L.wagesPerHour(s) < deep * 0.05, 'three minutes of old wages is more than an hour of new ones after a Rekindle (' + Math.round(deep) + ' -> ' + Math.round(L.wagesPerHour(s)) + ' an hour)');
T.ok(!s.owed, 'Rekindle forgives unpaid wages');
const ev = []; L.payWages(s, 1, now + 1000, ev, false);
T.ok(!ev.some(e => e.type === 'npcleft') && legs.every(id => s.hires[id] && s.unlocked.includes(id)), 'nobody walks off right after a Rekindle');
// A real hour unpaid after the Rekindle still sends the priciest hire away.
const ev2 = []; L.payWages(s, 3600 * 1.5, now + 2000, ev2, false);
T.ok(ev2.some(e => e.type === 'npcleft' && e.why === 'unpaid'), 'an hour and more unpaid still makes a hire leave');
// Saves hit by the bug: bench entries that left unpaid at power level 1 rehire free, once.
const o = party('rogue', [], { floor: 60, lv: 80 });
o.hall = { at: 0, offers: [], rr: 0, bench: [
  { id: legs[0], rar: 'legendary', kind: 'sign', lv: 1, why: 'unpaid', until: now + 1000, c: { gold: 16987418779, dust: 0, dustAlt: 0 }, cr: 1 },
  { id: legs[1], rar: 'legendary', kind: 'sign', lv: 140, why: 'unpaid', until: now + 1000, c: { gold: 5e9, dust: 0, dustAlt: 0 }, cr: 1 },
  { id: legs[2], rar: 'legendary', kind: 'sign', lv: 1, why: 'sent', until: now + 1000, c: { gold: 5e9, dust: 0, dustAlt: 0 }, cr: 1 }] };
o.npcV = 1; delete o.rkFree;
const m = L.migrate(JSON.parse(JSON.stringify(o)));
const b = id => m.hall.bench.find(x => x.id === id);
T.ok(b(legs[0]).c.free && b(legs[0]).c.gold === 0 && b(legs[0]).until > now + 2 * 86400e3, 'a hire that left unpaid at power level 1 is free to rehire, for 3 more days');
T.ok(!b(legs[1]).c.free, 'a hire that left unpaid at a real power level still costs gold');
T.ok(!b(legs[2]).c.free, 'a hire you sent back still costs gold');
m.gold = 0; const r = L.npcHire(m, 'b:' + legs[0], 'sign', 'gold', now);
T.ok(r.ok && m.unlocked.includes(legs[0]) && m.gold === 0, 'free rehire works with no gold');
const again = L.migrate(JSON.parse(JSON.stringify(Object.assign({}, o, { rkFree: 1 }))));
T.ok(!again.hall.bench.find(x => x.id === legs[0]).c.free, 'the free rehire is given only once per save');
// A story companion sent back to the Hall (v141) and hired again: leaving put a nameless bench entry (Chipplin's Moss)
// that blanked the Guild tab and would have come back as a nameless NPC.
const st = party('rogue', [], { floor: 60, lv: 80 });
st.unlocked.push('moss'); st.levels.moss = 40; st.hires = { moss: { rar: 'rare', kind: 'sign', at: 0, until: 0, m: null } };
L.npcRelease(st, 'moss', 'unpaid', now);
const mb = st.hall.bench.find(x => x.id === 'moss');
T.ok(mb && mb.story && mb.legend, 'a story companion who leaves is marked as one on the bench');
const old = party('rogue', [], { floor: 60, lv: 80 }); old.npcV = 1; old.rkFree = 1;
old.hall = { at: 0, offers: [], rr: 0, bench: [{ id: 'moss', rar: 'rare', kind: 'sign', lv: 1, why: 'unpaid', until: now + 1000, c: { gold: 0, dust: 0, dustAlt: 0, free: 1 }, cr: 1 }] };
const om = L.migrate(JSON.parse(JSON.stringify(old)));
T.ok(om.hall.bench[0].story, 'old saves: a nameless story companion on the bench gets the story mark');
om.gold = 0; const rh = L.npcHire(om, 'b:moss', 'sign', 'gold', now);
T.ok(rh.ok && L.memberById('moss').name === 'Moss' && om.hires.moss.m === null, 'Moss comes back as Moss (' + L.memberById('moss').name + ')');
process.exit(T.done() ? 1 : 0);
