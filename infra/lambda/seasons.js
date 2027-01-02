// Grand War seasons in Lanternhold (John, 1 Jan 2027: "Build the full plan"): no wipe. Heroes carry on, only the race
// restarts. Pure functions and dates, used by save.js (stamps each hero row) and season.js (boards, winners, rewards).
// Season 1 locks at the end of Sunday Jan 24, 2027 Eastern. The first save after that copies the hero's last record numbers
// from before it (hf) to s1, with the floor, Riftfall, power level and class the row had, so nothing has to run at midnight and
// the lock is exact. A hero who has not saved since is read straight from the row: nothing on it has changed.
// Season 2 runs Feb 1 to the end of Sunday Apr 25 Eastern (John, 1 Jan 2027) and counts only gains; after it s2 just stops. s2 = { b: { <game created>: [guardians, Embers] at its first save of the season },
// g: [guardians, Embers] gained, n/f: the Riftfall and floor it started on, h: { <Riftfall>: deepest floor this season } }. Every
// number only goes up, so loading an old copy of a save never counts the same floors, guardians or Embers twice.
'use strict';
const S1_END = Date.UTC(2027, 0, 25, 5), S2_START = Date.UTC(2027, 1, 1, 5), S2_END = Date.UTC(2027, 3, 26, 4), S1_WB = Date.UTC(2026, 10, 27);
// One row per season after the first (the game's rows: SEASONS in lanternhold/core.js; infra/test/season2.test.js checks they agree).
// The race of season n is the hero row's attribute 's' + n. track: the steps of the reward track that the server gives, a wallet
// item or a number of Sigils. fest: when the season's festival opens. title and frame: the board prizes.
const SEASONS = [
  { n: 2, from: S2_START, to: S2_END, title: 't.champ2', frame: 'f.first2', fest: Date.UTC(2027, 2, 14), track: { 1: 'e.snowmelt', 3: 5, 5: 't.icebreaker', 7: 5, 10: 'f.snowmelt', 11: 5, 14: 5, 18: 5 } },
];
const at = now => SEASONS.find(x => now >= x.from && now < x.to) || null, by = n => SEASONS.find(x => x.n === n) || null;
// The season whose track can still be collected: the one running, or the last one until the next begins.
const open = now => SEASONS.filter(x => x.from <= now).pop() || null;
// The most stars anyone can have by now: 10 a week (three weekly goals, four flooded rooms), 5 for each Siege, 10 for the festival.
function most(x, now) {
  const D = 864e5, mon = x.from - ((new Date(x.from).getUTCDay() + 6) % 7) * D - (x.from % D), end = Math.min(now, x.to); let n = Math.ceil((Math.min(end, x.to - D) - mon) / (7 * D)) * 10 + (end >= x.fest ? 10 : 0);
  for (let t = new Date(x.from), y = t.getUTCFullYear(), m = t.getUTCMonth(); ; m++) { const l = Date.UTC(y, m + 1, 0), a = l - new Date(l).getUTCDay() * D - 2 * D; if (a > end) break; if (a >= x.from) n += 5; }
  return n;
}
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const js = (x, d) => { try { return (x && JSON.parse(x.S)) || d; } catch (e) { return d; } };
const nOf = (i, k) => (i && i[k] ? +i[k].N || 0 : 0);
// The extra SET parts for the record write in save.js, and their values.
function stamp(now) {
  if (now < S1_END) return ['', {}];
  return [', s1=if_not_exists(s1,if_not_exists(hf,:z)), s1f=if_not_exists(s1f,if_not_exists(fl,:one)), s1n=if_not_exists(s1n,if_not_exists(np,:zero)), s1l=if_not_exists(s1l,if_not_exists(lv,:one)), s1c=if_not_exists(s1c,if_not_exists(cls,:e))',
    { ':z': { S: '{}' }, ':one': { N: '1' }, ':zero': { N: '0' }, ':e': { S: '-' } }];
}
// The hero's record in the running season after a save with record numbers h; old = the row as it was before that save. It goes in 's' + at(now).n.
function race(old, h, now) {
  const c = at(now); if (!c) return null;
  // A hero with no record from before, but older than the season (played signed out), starts from what it has now.
  const was = js(old && old.hf, null) || (h.cr && h.cr < c.from ? h : null), cr = String(h.cr || 0);
  const x = js(old && old['s' + c.n], null) || { b: {}, g: [0, 0], n: was ? num(was.np) || nOf(old, 'np') : h.np, f: was ? num(was.f) || nOf(old, 'fl') || 1 : 1, h: {} };
  // A game the season has not seen yet starts from its last record before the season, or from what it has now.
  if (!x.b[cr]) { const from = was && String(was.cr || 0) === cr ? was : was ? h : { bk: 0, em: 0 }; x.b[cr] = [num(from.bk), num(from.em)]; }
  x.g = [Math.max(x.g[0], h.bk - x.b[cr][0]), Math.max(x.g[1], h.em - x.b[cr][1])];
  if (h.np >= x.n) x.h[h.np] = Math.max(x.h[h.np] || 0, h.f);
  return x;
}
// New floors: every floor past the one the season started on, and from floor 1 again in each later Riftfall.
const floors = x => Object.keys(x.h || {}).reduce((a, t) => a + Math.max(0, x.h[t] - (+t === x.n ? x.f : 1)), 0);
// What a hero row says about Season 1 (live before the lock, frozen after it), or null if the hero was not in it.
function one(i, now) {
  const locked = now >= S1_END;
  if (locked && i.s1) {
    if (nOf(i, 'c0') >= S1_END) return null;
    const h = js(i.s1, {}), cls = i.s1c && i.s1c.S !== '-' ? i.s1c.S : i.cls ? i.cls.S : '';
    return { np: h.np != null ? num(h.np) : nOf(i, 's1n'), f: num(h.f) || nOf(i, 's1f'), lv: nOf(i, 's1l'), cls, bk: num(h.bk), em: num(h.em), gr: num(h.gr) };
  }
  const h = js(i.hf, null);
  if (locked && !h && nOf(i, 'seen') >= S1_END) return null;
  return { np: h && h.np != null ? num(h.np) : nOf(i, 'np'), f: (h && num(h.f)) || nOf(i, 'fl'), lv: nOf(i, 'lv'), cls: i.cls ? i.cls.S : '', bk: h ? num(h.bk) : 0, em: h ? num(h.em) : 0, gr: h ? num(h.gr) : 0 };
}
// World boss weekends (id = the Friday, UTC) that started in [from, to) and have begun by now.
function weekends(from, to, now) {
  const out = [], D = 864e5; let t = from - (((new Date(from).getUTCDay() + 2) % 7) * D) - (from % D); if (t < from) t += 7 * D;
  for (; t < to && t <= now; t += 7 * D) out.push({ id: new Date(t).toISOString().slice(0, 10), end: t + 3 * D });
  return out;
}
const WB_PTS = [10, 8, 6, 5, 4, 3, 2], wbPts = place => WB_PTS[place] || 1;
module.exports = { S1_END, S2_START, S2_END, S1_WB, SEASONS, at, by, open, most, stamp, race, floors, one, weekends, wbPts, js, nOf };
