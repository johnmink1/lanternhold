// node tests/wagecap.test.js
// John, 8 Dec 2026: his 10 hires cost ~10% more than floor 234 earned, gold ran out overnight and all but one left.
// v171 (John picked "Both"): all wages together never pass half of steady income, and unpaid hires sit out instead of
// quitting, then come back on their own once the debt is paid.
const { L, party, suite } = require('./lib');
const T = suite('wage cap and sit out');
const now = Date.now();
const s = party('mage', [], { floor: 234, lv: 600 }); s.hires = {};
const crew = ['pell', 'ashe', 'oracle', 'bramble', 'corra', 'ilse', 'thistle', 'grimsby', 'greaves'];
for (const id of crew) { s.unlocked.push(id); s.levels[id] = 500; s.hires[id] = { rar: 'legendary', kind: 'sign', at: 0, until: 0, m: null }; }
crew.slice(0, 4).forEach((id, i) => L.seat(s, id, i + 1));
const inc = L.npcIncomeMin(s) * 60, raw = crew.reduce((a, id) => a + L.wageRaw(s, id), 0), tot = L.wagesPerHour(s);
T.ok(raw > inc, 'before: 9 legendary hires cost more than income (' + (raw / inc).toFixed(2) + 'x income)');
T.ok(tot <= inc * L.WAGE_TOTAL_CAP * 1.0001, 'after: all wages together are at most income (' + (tot / inc).toFixed(2) + 'x)');
T.ok(Math.abs(crew.reduce((a, id) => a + L.wagePerHour(s, id), 0) - tot) < tot * 1e-9, 'each hire’s wage adds up to the total');
T.ok(L.npcWageParts(s, 'pell').some(p => /All wages capped/.test(p[0])), 'the wage tooltip names the total cap');
// a small roster is not touched by the cap
const m = party('mage', [], { floor: 234, lv: 600 }); m.hires = {}; m.unlocked.push('pell'); m.levels.pell = 500; m.hires.pell = { rar: 'legendary', kind: 'sign', at: 0, until: 0, m: null };
T.ok(L.wageScale(m) === 1 && L.wagePerHour(m, 'pell') === L.wageRaw(m, 'pell'), 'one hire under the cap pays their full wage');
// sit out: an hour unpaid, the priciest seated or idle hire sits out, keeps their place on the roster
s.gold = 0; s.owed = L.wagesPerHour(s) * 1.01;
const ev = []; L.payWages(s, 0.1, now, ev, false);
const out = crew.filter(id => L.sittingOut(s, id));
T.ok(ev.length === 1 && ev[0].type === 'npcout' && out.length === 1, 'one hire sits out unpaid');
T.ok(s.hires[out[0]] && s.unlocked.includes(out[0]) && !(s.hall && (s.hall.bench || []).some(b => b.id === out[0])), 'they stay on your roster, not on the bench');
T.ok(!s.party.includes(out[0]) && L.wagePerHour(s, out[0]) === 0, 'they leave the party and draw no wage');
T.ok(!L.seat(s, out[0], 4) && !L.assignJob(s, out[0], L.JOBS[0].id), 'they can’t be seated or given a camp job');
// come back once the debt is paid and an hour of wages is in hand
s.owed = 0; s.gold = 0; const e0 = []; L.hiresBack(s, now, e0);
T.ok(!e0.length && L.sittingOut(s, out[0]), 'no gold: they keep sitting out');
s.gold = L.wagesPerHour(s) * 3; s.party[4] = null; s.hires[out[0]].seat = 4; const e1 = []; L.hiresBack(s, now, e1);
T.ok(e1.length === 1 && e1[0].type === 'npcback' && !L.sittingOut(s, out[0]) && s.party.includes(out[0]), 'gold back: they return and take a free seat');
T.ok(L.wagePerHour(s, out[0]) > 0, 'and draw a wage again');
// a long night unpaid never empties the roster
const n = party('mage', [], { floor: 234, lv: 600 }); n.hires = {};
for (const id of crew) { n.unlocked.push(id); n.levels[id] = 500; n.hires[id] = { rar: 'legendary', kind: 'sign', at: 0, until: 0, m: null }; }
n.gold = 0; for (let t = 0; t < 10 * 3600; t += 60) L.payWages(n, 60, now + t * 1000, [], false);
T.ok(crew.every(id => n.hires[id] && n.unlocked.includes(id)), '10 hours unpaid: nobody quits (' + crew.filter(id => L.sittingOut(n, id)).length + ' sitting out)');
// v172: relief comes off after the cap, so on a capped roster relief still lowers the bill
const before = L.wagesPerHour(s); s.attr = Object.assign(s.attr || {}, { cha: 50 });
T.ok(L.wageScale(s) < 1 && L.wagesPerHour(s) < before * 0.9, 'relief lowers a capped bill (' + (L.wagesPerHour(s) / before).toFixed(2) + 'x)');
const pp = L.npcWageParts(s, 'pell'), ps = pp.reduce((a, x) => a + x[1], 0);
T.ok(Math.abs(ps - L.wagePerHour(s, 'pell')) < L.wagePerHour(s, 'pell') * 1e-6, 'the wage tooltip parts add up to the wage');
// an offer shows the wage they would draw once on a capped bill
const o = { id: 'nzz', rar: 'legendary', lv: 500, name: 'Test', cls: 'tank' };
T.ok(L.npcOfferWage(s, o) < L.wageOf(s, 'legendary', 500, 0, 0).wage, 'an offer on a capped roster shows the capped wage');
process.exit(T.done() ? 1 : 0);
