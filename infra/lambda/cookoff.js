// v214 Hesper's Cook-Off and the cooking boards (John, 1 Jan 2027: cooking gets the same monthly contest as Marlow's Cup). Pure
// functions, used by save.js (read a save) and hof.js (rank). The contest runs from the 5th to the 11th of each month, UTC
// (core.js offAt). Like the Cup: os<month> = score, oe<month> = { v, e, t } on the hero row, worked out here from the plates
// [dish, 0 to 100 perfect, seasoned, stars]. Unknown dishes, dishes above the cooking level and a second plate of the same dish
// are dropped. What an edited save can still do is claim five perfect plates.
'use strict';
const D = require('./cookdata');
const FROM = 5, DAYS = 7, BEST = 5, BASE = [100, 104, 108, 114, 120], SPICE = 0.05, STAR = 0.02, STARS = 3, LATE = 3600e3, MAX = 30;
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0), cap = (v, m) => Math.max(0, Math.min(m, num(v)));
const need = lv => Math.round(3.3 * lv * lv + 8); // core.js cookNeed
function level(x) { let lv = 1; x = num(x); while (lv < MAX && x >= need(lv)) { x -= need(lv); lv++; } return lv; }
const pts = e => Math.round(BASE[D[e[0]][0]] * (0.5 + 0.5 * cap(e[1], 100) / 100) * (1 + (e[2] ? SPICE : 0) + STAR * Math.floor(cap(e[3], STARS))));
function open(now) {
  const d = new Date(now), a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), FROM);
  return now >= a && now < a + DAYS * 864e5 + LATE ? d.toISOString().slice(0, 7) : '';
}
function entry(s, now) {
  const m = open(now), f = s && s.fish, r = m && f && f.off && typeof f.off === 'object' && f.off[m]; if (!r || !Array.isArray(r.e)) return null;
  const lv = level(f.cx), e = r.e.slice(0, 20).filter(x => Array.isArray(x) && Object.prototype.hasOwnProperty.call(D, x[0]) && lv >= D[x[0]][1]).map(x => [x[0], Math.round(cap(x[1], 100)), x[2] ? 1 : 0, Math.floor(cap(x[3], STARS))])
    .sort((a, b) => pts(b) - pts(a)).filter((x, i, l) => l.findIndex(y => y[0] === x[0]) === i).slice(0, BEST);
  return e.length ? { m, v: e.reduce((a, x) => a + pts(x), 0), e } : null;
}
// All-time number for hf: kx cooking XP.
const records = s => { const f = s && s.fish; return f && typeof f === 'object' && num(f.cx) > 0 ? { kx: Math.round(f.cx) } : {}; };
function offs(i) {
  const o = {};
  for (const k of Object.keys(i)) if (/^oe\d{4}-\d\d$/.test(k)) try { o[k.slice(2)] = JSON.parse(i[k].S); } catch (x) {}
  return o;
}
module.exports = { entry, records, offs, level, pts, open, D };
