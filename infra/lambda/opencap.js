// The gold cap on Market sales between Riftfall tiers (John, 1 Jan 2027: "Open it, with a gold cap").
// A hero can be paid at most CAP_H hours of their own income a UTC day by heroes on other tiers, all sales together.
// Income comes from the saves the server trusts (ck on the save row, savecheck.js): gold earned on this tier over the
// kept points (one an hour, the last 72 hours played), spread over real time and never over less than a day, so a good
// hour or a fresh tier cannot inflate it. No trusted save on this tier means a cap of 0: the listing stays on its own tier.
// One daily total for gear (market.js), boss shards (loot.js) and Sigils (exchange.js), John 1 Jan 2027: "Cap both the same way".
// Sale gold counts as earned in the game, so selling can lift the cap, by a fifth at most (4 h in 24 h).
'use strict';
const CAP_H = 4, MIN_H = 24;
function dayCap(ck, now, np) {
  const p = (ck && Array.isArray(ck.pts) && ck.pts) || [], l = p[p.length - 1];
  if (!l || (l.np | 0) !== (np | 0)) return 0;
  const a = p.find(x => (x.np | 0) === (l.np | 0) && x.cr === l.cr), h = Math.max(MIN_H, (now - a.at) / 36e5);
  const c = Math.floor((l.ge - a.ge) / h * CAP_H);
  return c > 0 ? c : 0;
}
// Shards and Sigils survive a Riftfall and so do their listings, so the seller's tier and cap are read when somebody looks or
// buys, not when it was listed. Reads only: TRADE, HEROES and SAVES rows.
const S = v => ({ S: String(v) }), dayOf = t => new Date(t).toISOString().slice(0, 10);
function sellers(D, db, { trade, heroes, saves }) {
  const get = (TableName, Key, o) => db.send(new D.GetItemCommand({ TableName, Key, ...o })).then(r => r.Item);
  const count = (pid, now) => get(trade, { pk: S('mcap#' + pid), sk: S(dayOf(now)) });
  const capOf = async (sub, now, np) => { // sub: the save row's id ('#hc' at the end for a Hardcore hero)
    try { const r = await get(saves, { userId: S(sub) }, { ProjectionExpression: 'ck' }); return dayCap(r && r.ck ? JSON.parse(r.ck.S) : null, now, np); }
    catch (e) { console.log('cap', e.name || e); return 0; }
  };
  const tier = h => h && h.np ? +h.np.N : 0, hero = pid => get(heroes, { pid: S(pid) });
  // { np, cap, used } of one seller now
  const seller = async (pid, now) => { const [h, c] = await Promise.all([hero(pid), count(pid, now)]), np = tier(h);
    return { np, used: c ? +c.n.N : 0, cap: h && h.u ? await capOf(h.u.S + (h.hc && h.hc.N === '1' ? '#hc' : ''), now, np) : 0 }; };
  // The write that counts a sale. It only goes through if nobody else bought from this seller meanwhile.
  const take = async (pid, now, price, cap) => {
    const o = await count(pid, now), n = (o ? +o.n.N : 0) + price; if (!(n <= cap)) return null;
    return { Put: { TableName: trade, Item: { pk: S('mcap#' + pid), sk: S(dayOf(now)), n: { N: '' + n }, ttl: { N: '' + Math.floor(now / 1000 + 3 * 86400) } },
      ...(o ? { ConditionExpression: 'n = :o', ExpressionAttributeValues: { ':o': o.n } } : { ConditionExpression: 'attribute_not_exists(pk)' }) } };
  };
  // What `me` may buy of a list: everything from the same tier, and what still fits under the seller's cap from other tiers.
  const view = async (me, now, list) => {
    const np = tier(await hero(me)), by = {};
    await Promise.all([...new Set(list.map(l => l.seller))].filter(p => p !== me).map(async p => { by[p] = await seller(p, now); }));
    const l = list.filter(x => { const s = by[x.seller]; return !s || s.np === np || s.used + x.price <= s.cap; });
    return { l, hid: list.length - l.length };
  };
  // For a purchase: null (same tier, no cap), { op } to add to it, or { full: true }.
  const sale = async (me, pid, now, price) => {
    const [h, s] = await Promise.all([hero(me), seller(pid, now)]); if (tier(h) === s.np) return null;
    const op = await take(pid, now, price, s.cap); return op ? { op } : { full: true };
  };
  return { capOf, count, seller, take, view, sale };
}
// A cancelled purchase whose listing (the first write) was still there: the count moved under it.
const busy = x => { const c = (x.CancellationReasons || [])[0]; return !!c && c.Code === 'None'; };
module.exports = { CAP_H, MIN_H, dayCap, sellers, busy };
