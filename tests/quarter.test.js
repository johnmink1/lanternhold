// node tests/quarter.test.js
// The Quartermaster job's wage relief grows with the square root of the worker's power level, but a hire's wage grows
// 2.74% per power level, so past about power level 50 leveling the Quartermaster cost more in their own wage than it
// saved (John, 3 Dec 2026). Fix: whoever works the Quartermaster job draws no wage while on it.
const { L, party, suite } = require('./lib');
const T = suite('quartermaster wage');
const s = party('tank', [], { floor: 120, lv: 100 });
const ids = L.MEMBERS.filter(m => !m.uniq && !L.LEGENDS.includes(m.id)).slice(0, 5).map(m => m.id);
for (const id of ids) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 100; s.hires = s.hires || {}; s.hires[id] = { rar: 'rare', kind: 'hire', at: 0 }; }
const [qm, ...rest] = ids;
const rawTot = () => Object.keys(s.hires).reduce((a, id) => a + L.wageRaw(s, id), 0); // v171: before the whole-roster cap
const before = rawTot(), qmWage = L.wageRaw(s, qm);
T.ok(qmWage > 0, `a resting hire draws a wage (${Math.round(qmWage)}/h)`);
s.jobs = { quarter: qm }; // (assignJob also needs hero level 6)
T.ok(L.jobOf(s, qm) && L.jobOf(s, qm).id === 'quarter', 'hire holds the Quartermaster job');
T.ok(L.quarterFree(s, qm) && L.wagePerHour(s, qm) === 0, 'the Quartermaster draws no wage');
T.ok(rest.every(id => L.wagePerHour(s, id) > 0), 'other hires still pay a wage');
T.ok(rawTot() < before - qmWage, 'total wages drop by more than the Quartermaster’s old wage');
// Leveling the Quartermaster now only ever lowers the wage bill.
let last = L.wagesPerHour(s), mono = true;
for (const lv of [125, 150, 200, 300]) { s.levels[qm] = lv; const w = L.wagesPerHour(s); if (w > last + 1e-9) mono = false; last = w; }
T.ok(mono, 'every extra Quartermaster power level lowers total wages');
const parts = L.npcWageParts(s, qm), sum = parts.reduce((a, p) => a + p[1], 0);
T.ok(parts.some(p => /Quartermaster/.test(p[0])) && Math.abs(sum) < 1e-6 * Math.max(1, parts[0][1]), 'wage tooltip shows the Quartermaster line and adds up to 0');
// Seated in the party, or off the job, they pay again.
s.jobs.quarter = qm; L.seat(s, qm, 1);
T.ok(L.wagePerHour(s, qm) > 0, 'in the party (job paused) they pay a wage again');
// Unpaid wages: a wage-free Quartermaster never walks off for debt and never divides by zero.
const s2 = party('tank', [], { floor: 120, lv: 100 });
s2.unlocked.push(qm); s2.levels[qm] = 100; s2.hires = { [qm]: { rar: 'rare', kind: 'hire', at: 0 } }; s2.jobs = { quarter: qm };
s2.gold = 0; s2.owed = 1e9; L.payWages(s2, 3600, Date.now(), [], false);
T.ok(s2.hires[qm] && s2.owed === 0 && isFinite(s2.gold), 'debt with only a wage-free Quartermaster clears without anyone leaving');
process.exit(T.done() ? 1 : 0);
