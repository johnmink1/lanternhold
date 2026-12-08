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
T.ok(!ev.some(e => e.type === 'npcleft' || e.type === 'npcout') && legs.every(id => s.hires[id] && s.unlocked.includes(id)), 'nobody walks off right after a Rekindle');
// A real hour unpaid after the Rekindle still makes the priciest hire sit out (v171: they no longer leave).
const ev2 = []; L.payWages(s, 3600 * 1.5, now + 2000, ev2, false);
T.ok(ev2.some(e => e.type === 'npcout'), 'an hour and more unpaid still makes a hire sit out');
// Saves hit by the bug: bench entries that left unpaid at power level 1 rehire free, once.
const o = party('rogue', [], { floor: 60, lv: 80 });
o.hall = { at: 0, offers: [], rr: 0, bench: [
  { id: legs[0], rar: 'legendary', kind: 'sign', lv: 1, why: 'unpaid', until: now + 1000, c: { gold: 16987418779, dust: 0, dustAlt: 0 }, cr: 1 },
  { id: legs[1], rar: 'legendary', kind: 'sign', lv: 140, why: 'unpaid', until: now + 1000, c: { gold: 5e9, dust: 0, dustAlt: 0 }, cr: 1 },
  { id: legs[2], rar: 'legendary', kind: 'sign', lv: 1, why: 'sent', until: now + 1000, c: { gold: 5e9, dust: 0, dustAlt: 0 }, cr: 1 }] };
o.npcV = 1; o.casFree = 1; delete o.rkFree;
const m = L.migrate(JSON.parse(JSON.stringify(o)));
const b = id => m.hall.bench.find(x => x.id === id);
T.ok(b(legs[0]).c.free && b(legs[0]).c.gold === 0 && b(legs[0]).until > now + 2 * 86400e3, 'a hire that left unpaid at power level 1 is free to rehire, for 3 more days');
T.ok(!b(legs[1]).c.free, 'a hire that left unpaid at a real power level still costs gold');
T.ok(!b(legs[2]).c.free, 'a hire you sent back still costs gold');
m.gold = 0; const r = L.npcHire(m, 'b:' + legs[0], 'sign', 'gold', now);
T.ok(r.ok && m.unlocked.includes(legs[0]) && m.gold === 0, 'free rehire works with no gold');
const again = L.migrate(JSON.parse(JSON.stringify(Object.assign({}, o, { rkFree: 1, casFree: 1 }))));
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
// John, 8 Dec 2026: an hour of unpaid wages sent 8 hires away in one tick (each walker took only their share of the
// debt, so the rest was still over an hour of the remaining wages). Now one leaves at a time.
const c = party('mage', [], { floor: 226, lv: 600 }); c.hires = {};
const crew = ['pell', 'ashe', 'oracle', 'bramble', 'corra', 'ilse', 'thistle', 'grimsby'];
for (const id of crew) { c.unlocked.push(id); c.levels[id] = 450; c.hires[id] = { rar: 'legendary', kind: 'sign', at: 0, until: 0, m: null }; }
c.gold = 0; c.owed = L.wagesPerHour(c) * 1.01;
const ce = []; L.payWages(c, 0.1, now, ce, false);
T.ok(ce.length === 1 && crew.filter(id => L.sittingOut(c, id)).length === 1 && Object.keys(c.hires).length === 8, 'an hour of unpaid wages makes one hire sit out, not all of them (' + ce.length + ')');
T.ok(c.owed <= L.wagesPerHour(c) * 0.5 + 1e-6, 'the debt left is at most half an hour of the remaining wages');
let tt = 0, firstNext = 0; while (!firstNext && tt < 3 * 3600) { const e = []; L.payWages(c, 60, now + tt * 1000, e, false); tt += 60; if (e.length) firstNext = tt; }
T.ok(firstNext >= 25 * 60, 'with no gold coming in, the next one leaves about half an hour later (' + Math.round(firstNext / 60) + ' min)');
// Saves hit by the walk-off bug: hires who left unpaid together come back free; one who left alone still costs gold.
const j = party('mage', [], { floor: 226, lv: 600 }); j.npcV = 1; j.rkFree = 1;
const at = now + 3 * 86400e3 - 6 * 3600e3;
j.hall = { at: 0, offers: [], rr: 0, bench: [
  { id: 'pell', rar: 'legendary', kind: 'sign', lv: 546, why: 'unpaid', until: at, c: { gold: 199e9, dust: 0, dustAlt: 0 }, cr: 1 },
  { id: 'ashe', rar: 'legendary', kind: 'sign', lv: 578, why: 'unpaid', until: at + 22, c: { gold: 199e9, dust: 0, dustAlt: 0 }, cr: 1 },
  { id: 'ilse', rar: 'legendary', kind: 'sign', lv: 419, why: 'unpaid', until: at - 86400e3, c: { gold: 199e9, dust: 0, dustAlt: 0 }, cr: 1 }] };
const jm = L.migrate(JSON.parse(JSON.stringify(j)));
const jb = id => jm.hall.bench.find(x => x.id === id);
T.ok(jb('pell').c.free && jb('ashe').c.free && jb('ashe').lv === 578, 'hires who walked off together are free to hire back, at the level they left');
T.ok(!jb('ilse').c.free, 'a hire who left on their own still costs gold');
process.exit(T.done() ? 1 : 0);
