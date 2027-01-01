// v209 fishing boards and Marlow's Cup (John, 1 Jan 2027: a monthly fishing contest with a top 3, townsfolk when too few
// people play, and a fishing leaderboard / Hall of Fame). Pure functions, used by save.js (read a save) and hof.js (rank).
// The contest runs from the 15th to the 21st of each month, UTC (core.js cupAt). save.js copies a hero's entry onto the
// hero row while it runs and for an hour after: fs<month> = score, fe<month> = { v, e, t }. The score is worked out here from
// the fish, never read from the save. A fish that could not exist (unknown kind, longer than its kind grows, a pool above the
// fishing level) is dropped. What an edited save can still do is claim five real, very lucky fish.
'use strict';
const F = require('./fishdata');
const FROM = 15, DAYS = 7, BEST = 5, BASE = [100, 160, 260, 450, 900], LATE = 3600e3, MAX = 60;
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const need = lv => Math.round(38 * lv * lv + 40); // core.js fishNeed
function level(x) { let lv = 1; x = num(x); while (lv < MAX && x >= need(lv)) { x -= need(lv); lv++; } return lv; }
const pts = e => { const f = F[e[0]]; return Math.round(BASE[f[0]] * (0.5 + 0.5 * Math.max(0, Math.min(1, (e[1] - f[1]) / (f[2] - f[1]))))); };
const real = (e, lv) => Array.isArray(e) && Object.prototype.hasOwnProperty.call(F, e[0]) && lv >= F[e[0]][4] && num(e[1]) >= F[e[0]][1] - 0.1 && e[1] <= F[e[0]][2] + 0.1 && num(e[2]) > 0 && e[2] <= F[e[0]][3] + 0.01;
// The contest whose entries are being taken at `now`: '2027-01', or '' between contests.
function open(now) {
  const d = new Date(now), a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), FROM);
  return now >= a && now < a + DAYS * 864e5 + LATE ? d.toISOString().slice(0, 7) : '';
}
// This hero's entry right now, { m, v, e }, or null.
function entry(s, now) {
  const m = open(now), f = s && s.fish, r = m && f && f.cup && typeof f.cup === 'object' && f.cup[m]; if (!r || !Array.isArray(r.e)) return null;
  const lv = level(f.x), e = r.e.slice(0, BEST).filter(x => real(x, lv)).map(x => [x[0], x[1], x[2]]).sort((a, b) => pts(b) - pts(a));
  return e.length ? { m, v: e.reduce((a, x) => a + pts(x), 0), e } : null;
}
// All-time numbers for hf: fx fishing XP, fk kinds caught, fw the heaviest fish [kind, inches, pounds].
function records(s) {
  const f = s && s.fish; if (!f || typeof f !== 'object') return {};
  const lv = level(f.x), log = f.log && typeof f.log === 'object' ? f.log : {}; let w = null, k = 0;
  for (const id of Object.keys(log)) { const l = log[id], e = Array.isArray(l) ? [id, l[1], l[2]] : 0; if (e && real(e, lv)) { k++; if (!w || e[2] > w[2]) w = e; } }
  return { fx: Math.round(num(f.x)), fk: k, ...(w ? { fw: w } : {}) };
}
// Every contest on one hero row: { '2027-01': { v, e, t } }.
function cups(i) {
  const o = {};
  for (const k of Object.keys(i)) if (/^fe\d{4}-\d\d$/.test(k)) try { o[k.slice(2)] = JSON.parse(i[k].S); } catch (x) {}
  return o;
}
module.exports = { entry, records, cups, level, pts, open, F };
