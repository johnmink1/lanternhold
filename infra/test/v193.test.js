// node infra/test/v193.test.js — v193 building ranks: the save check holds ranks nobody paid for, and lets every fair save
// through: ranks bought in the game, saves from before v193, reference points kept before this check, old copies, NP+ starts.
const assert = require('assert'), SC = require('../lambda/savecheck.js'), L = require('../../lanternhold/core.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const T0 = Date.parse('2027-01-05T10:00:00Z'), H = 3600e3, J = o => JSON.parse(JSON.stringify(o));
const ids = L.HOLD_BUILD.map(x => x.id), all = Object.fromEntries(ids.map(i => [i, 1]));
const base = (np, o) => Object.assign({ gold: 1e6, hxp: 5e6, maxFloorEver: 200, wbTok: 0, created: 1, np, stats: { goldEarned: 1e9, playTime: 3600, rekindles: 10 }, bag: [],
  reno: {}, curios: {}, hold: J(all), relics: {}, embers: 2000, emberSpend: 40000, emberSpent: 1140, hero: { cls: 'mage', name: 'T' } }, o);
const at = (ck, s, t, ctx) => SC.check(ck, J(s), t, Object.assign({ dv: 'd1' }, ctx));
const later = (s, h) => { s.stats.playTime += h * 3600; return s; };
const why = r => r.flags.map(f => f.k + ': ' + f.t).join(' | ');

{ // the server's prices are the game's
  for (const id of ids) for (let r = 1; r < 5; r++) { const s = base(5, { hw: { r: { [id]: r } } }); ok(SC.rankSum({ [id]: r + 1 }) - SC.rankSum({ [id]: r }) === L.holdRankCost(s, id), id + ' rank ' + (r + 1) + ' costs the same on both sides'); }
  for (const v of [undefined, null, 0, 1, 2, 5, 99, -3, 2.7, '3', 'x', {}]) { const s = base(5, { hw: { r: { forge: v } } }); ok((SC.ranks(s).forge || 1) === L.holdRank(s, 'forge'), 'both read rank ' + JSON.stringify(v) + ' the same way'); }
}
{ // fair: bought in the game, one at a time and all at once
  for (const np of [2, 3, 4, 5]) { const s = base(np); let ck = at(null, s, T0).ck, t = T0, bought = 0, good = true;
    for (;;) { const id = ids.find(i => L.holdRankOpen(s, i)); if (!id) break; ok(L.rankHold(s, id) > 0, 'NP+' + np + ' buys ' + id); bought++; t += 90e3; later(s, 0.025); const r = at(ck, s, t); if (!r.ok) { good = false; console.log(why(r)); } ck = r.ck; }
    ok(good && bought === 5 * (np - 1), 'NP+' + np + ': all ' + bought + ' ranks bought fairly pass, synced one by one'); }
  const s = base(5), ck = at(null, s, T0).ck; while (ids.some(i => L.rankHold(s, i))); later(s, 1); ok(at(ck, s, T0 + H).ok, 'all twenty in one sync pass');
  const b = base(5, { hold: {}, maxFloorEver: 200, emberSpent: 0, act: 1 }), c0 = at(null, b, T0).ck; b.hold = J(all); b.emberSpend -= 1140; b.emberSpent += 1140; while (ids.some(i => L.rankHold(b, i))); later(b, 1); ok(at(c0, b, T0 + H).ok, 'building and ranking in one sync passes');
}
{ // before v193, and points kept by the old check
  const old = base(3); delete old.hw; const r0 = at(null, old, T0); later(old, 1); const r1 = at(r0.ck, old, T0 + H); ok(r0.ok && r1.ok, 'a save from before v193 passes');
  const pre = base(3); delete pre.hw; delete pre.emberSpend; delete pre.emberSpent; const p0 = at(null, pre, T0); later(pre, 1); ok(at(p0.ck, pre, T0 + H).ok, 'so does one from before Embers to spend');
  // the live server's points have no ranks: a rank bought days before this check runs must not look new
  const strip = ck => { ck = J(ck); ck.pts.concat(ck.hw).forEach(p => delete p.hk); return ck; };
  const s = base(4); L.rankHold(s, 'forge'); L.rankHold(s, 'forge'); const k = strip(at(null, s, T0).ck); later(s, 1); const r = at(k, s, T0 + H); ok(r.ok && r.ck.pts.slice(-1)[0].hk.forge === 3, 'ranks bought before the check was live pass, and are known from then on');
  ok(at(null, s, T0).ok, 'a first save with paid ranks passes');
  for (const hw of [null, 5, 'x', [], { r: null }, { r: 7 }]) { const q = base(3, { hw }); ok(at(null, q, T0).ok, 'odd hw ' + JSON.stringify(hw) + ' passes and does not crash'); }
}
{ // an older copy from another device, a raid, and a New Playthrough
  const s = base(4), t0 = J(s); let ck = at(null, s, T0).ck; L.rankHold(s, 'gate'); later(s, 2); ck = at(ck, s, T0 + 2 * H).ck; later(t0, 0.1); const o = at(ck, t0, T0 + 3 * H, { dv: 'd2' }); ok(o.ok, 'an older copy without the rank passes' + why(o));
  later(s, 1); const back = at(o.ck, s, T0 + 4 * H); ok(back.ok, 'and so does the main copy when it comes back' + why(back));
  s.hw.br = { gate: T0 }; later(s, 1); const br = at(back.ck, s, T0 + 5 * H); ok(br.ok, 'a broken building passes');
  const np = J(s); np.np = 5; np.embers = 0; np.maxFloorEver = 1; np.hxp = 0; np.gold = 0; np.hw = { r: np.hw.r }; later(np, 1); const nr = at(br.ck, np, T0 + 6 * H, { np: 5 }); ok(nr.ok, 'ranks carried into the next tier pass' + why(nr));
}
{ // edited saves
  const held = (s, ck, m) => { const r = at(ck, s, T0 + H); ok(!r.ok && r.flags.some(f => f.k === 'rank' || f.k === 'buy'), m + ' is held (' + why(r) + ')'); };
  const s = base(5), ck = at(null, s, T0).ck, edit = (r, o) => later(Object.assign(J(s), { hw: { r } }, o), 1);
  held(edit(Object.fromEntries(ids.map(i => [i, 5]))), ck, 'every building at V for free');
  held(edit({ forge: 2 }), ck, 'one free rank with Embers spent on other things before');
  held(edit({ forge: 5 }, { emberSpent: 1140 + 360, emberSpend: 40000 - 360 }), ck, 'rank V for the price of rank II');
  held(edit({ forge: 99 }), ck, 'rank 99');
  const low = base(2), lk = at(null, low, T0).ck, lo = later(J(low), 1); lo.hw = { r: { forge: 5 } }; lo.emberSpent += 5400; lo.emberSpend -= 5400; held(lo, lk, 'a paid rank V at NP+2');
  const first = base(5, { hw: { r: Object.fromEntries(ids.map(i => [i, 5])) } }), fr = at(null, first, T0); ok(!fr.ok, 'a first save with more ranks than Embers ever spent is held');
  const u = base(5, { hold: { forge: 1 }, emberSpent: 180 }), uk = at(null, u, T0).ck, uu = later(J(u), 1); uu.hw = { r: { gate: 5 } }; ok(at(uk, uu, T0 + H).ok, 'a rank on a building that is not built does nothing, so it passes'); 
  uu.hold.gate = 1; uu.emberSpent += 240; uu.emberSpend -= 240; held(later(uu, 0), at(uk, later(J(u), 0.5), T0 + H / 2).ck, 'building it later does not make the ranks real');
}
console.log('all ' + n + ' v193 checks passed');
