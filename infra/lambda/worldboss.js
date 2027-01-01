// World boss weekends: one huge Rift boss every player fights together, Friday 00:00 to Monday 00:00 UTC
// (plus a first preview event). Players send 2-minute assaults; scores count "monsters' worth" of damage at
// their own depth, so new and veteran delvers both matter. After the event each player claims Sigils once:
// 3 for taking part, +1 per phase the server broke (up to 5), +5 for the top three.
// v120 (John, 25 Nov 2026): after the preview, scores are real damage. Phase 1 needs HR, each phase doubles, and one
// assault counts at most CEIL monsters' worth of the hero's deepest floor + 10 (fh = the game's foeHp).
// v137 (John, 27 Nov 2026): every assault hits the shared bar in full, but a player's score (rank, Sigils, loot)
// is the sum of their best BEST assaults (b: JSON list, best first).
// v143 Hardcore (John, 27 Nov 2026: "Hardcore should have all of the abilities as normal, so World Bosses"): ?hc=1 is the
// account's Hardcore hero (pid of '<sub>#hc'), its own row (flag hc) on the same shared bar. Sigils are account-bound,
// so an account is paid Sigils once per event: the second hero's claim gets its gold and loot but no Sigils (row 'a#<pid>').
// v144 rhythm watch (John, 27 Nov 2026: "people setting up scripts... every 15 min to join the boss fight"): each
// player's row keeps its assault times (ts: [end time, ms after the cooldown ended, Nexus drop, score / ceiling]), and
// rhythm.js boss() looks for assaults always started the moment the cooldown ends, a fixed beat, no sleep, machine-even
// strikes and scores over the ceiling the game itself can reach. Flags go to the Admin Watch list (TRADE, pk flagidx).
// Flag only: the assault still counts as before.
// v164 personal best (John, 5 Dec 2026, Kyvia's idea): each hero's best single assault ever, on row w='pb' s=<pid>
// { pb, at, ev, nm, c, hc }. Shown beside the weekly board (GET /boss: top[].pb, me.pb) so moving up an NP+ tier never
// wipes a record. It never counts toward the shared bar, rank, Sigils or loot: those stay on this weekend's best 12.
const D = require('@aws-sdk/client-dynamodb');
const crypto = require('crypto');
const RH = require('./rhythm');
const SG = require('./siege'); // the Siege of the Hold: routes /siege, rows w='siege#<id>'
const DV = require('./delve');
const db = new D.DynamoDBClient({}), { BOSS: T, HEROES: H, WALLETS: W, TRADE } = process.env;
const res = (c, b) => ({ statusCode: c, body: JSON.stringify(b) }), CF = 'ConditionalCheckFailedException';
const S = v => ({ S: String(v) }), N = v => ({ N: String(v) });
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const DAY = 864e5, P = Date.parse('2026-11-23T00:00:00Z'), PE = Date.parse('2026-11-27T00:00:00Z');
const COOL = 15 * 6e4, HP1 = 1000, HR = 1e9, CEIL = 600, BEST = 12, old = id => id === '2026-11-23';
const M = Math.max, mn = Math.min, fh = f => 10 * (1.22 ** (f - 1) * 1.03 ** M(0, f - 60) * 1.04 ** M(0, f - 140)) ** .4 * 1.0108 ** (M(0, f - 15) + M(0, f - 40));
// The event window that contains (or most recently started before) time t.
function win(t) {
  if (t >= P && t < PE) return { id: '2026-11-23', start: P, end: PE };
  const d = new Date(t), mid = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), fri = mid - ((d.getUTCDay() + 2) % 7) * DAY;
  return { id: new Date(fri).toISOString().slice(0, 10), start: fri, end: fri + 3 * DAY };
}
// Phases broken: phase k needs HP1 * 2^(k-1) more.
const phases = (t, id) => { let k = 0, need = old(id) ? HP1 : HR; while (t >= need && k < 30) { t -= need; need *= 2; k++; } return k; };
const all = async id => (await db.send(new D.QueryCommand({ TableName: T, KeyConditionExpression: 'w=:w', ExpressionAttributeValues: { ':w': S(id) } }))).Items || [];
// The event's total row (g) and its players, best score first (ps).
const ranks = async id => { const rows = await all(id); return { g: rows.find(i => i.s.S === '#'), ps: rows.filter(i => i.s.S !== '#' && i.score).sort((x, y) => y.score.N - x.score.N) }; };
const row = async (id, s) => (await db.send(new D.GetItemCommand({ TableName: T, Key: { w: S(id), s: S(s) } }))).Item;
const mine = i => i ? { score: +i.score.N, last: +i.last?.N || 0, cl: !!i.cl } : { score: 0, last: 0, cl: false };
// Personal bests for these pids (at most 100 per BatchGet; the board asks for 11). Best effort: {} on any error.
const pbs = async ids => { try { const k = [...new Set(ids)].slice(0, 100); if (!k.length) return {};
  const r = await db.send(new D.BatchGetItemCommand({ RequestItems: { [T]: { Keys: k.map(s => ({ w: S('pb'), s: S(s) })), ProjectionExpression: 's, pb' } } }));
  const o = {}; for (const i of (r.Responses || {})[T] || []) o[i.s.S] = +i.pb.N; return o; } catch (x) { console.log('pb', x.name || x); return {}; } };
exports.handler = async (e) => {
  const cl = e.requestContext.authorizer?.jwt?.claims;
  if (!cl?.sub) return res(401, { error: 1 });
  const hc = (e.queryStringParameters || {}).hc === '1', me = pidOf(hc ? cl.sub + '#hc' : cl.sub), now = Date.now(), w = win(now), live = now < w.end, pw = win(w.start - 1);
  let b = {}; try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body || '', 'base64').toString() : e.body || '{}'); } catch (x) { return res(400, { error: 1 }); }
  // v211: the Daily Delve lives in this function too (delve.js).
  if (/ \/delve$/.test(e.routeKey)) return DV.handle(e.routeKey, { db, T, H, me: pidOf(cl.sub), hero: me, hc, body: b, q: e.queryStringParameters, now, res });
  if (/ \/siege/.test(e.routeKey)) return SG.handle(e, { db, T, H, W, sub: cl.sub, pidOf, hc, body: b || {} });
  if (e.routeKey === 'GET /boss') {
    const { g, ps } = await ranks(w.id);
    const pr = await row(pw.id, me), t10 = ps.slice(0, 10), pb = await pbs(t10.map(i => i.s.S).concat([me]));
    return res(200, { w: { ...w, live, next: live ? 0 : w.start + 7 * DAY }, total: g ? +g.total.N : 0, n: ps.length,
      top: t10.map(i => Object.assign({ name: i.nm.S, cls: i.c.S, score: +i.score.N }, i.hc ? { hc: 1 } : {}, pb[i.s.S] ? { pb: pb[i.s.S] } : {})),
      me: { ...mine(ps.find(i => i.s.S === me)), pb: pb[me] || 0 }, prev: { id: pw.id, ...mine(pr) } });
  }
  if (e.routeKey === 'POST /boss/hit') {
    if (!live) return res(409, { error: 1 });
    const h = (await db.send(new D.GetItemCommand({ TableName: H, Key: { pid: S(me) } }))).Item;
    if (!h?.name || h.ban || !!h.hc !== hc) return res(403, { error: 'hero' });
    // Only weekend bosses are live now (the preview's monsters'-worth CAP scoring ended 27 Nov 2026).
    const top = CEIL * fh(mn(1500, (+h.fl?.N || 1) + 10)), ask = Math.floor(b.score) || 0;
    let sc = M(0, mn(top, ask));
    // The Nexus check, server side: strike gaps (ms) that are too fast or machine-even lose the strikes' share.
    const iv = (b.iv || []).slice(0, 3e3).map(Number).filter(x => x < 1e3), n = iv.length, m = iv.reduce((a, x) => a + x, 0) / n;
    const nd = n > 99 && (m < 60 || iv.reduce((a, x) => a + (x - m) ** 2, 0) / n * 625 < m * m);
    if (nd) sc = M(0, sc - (+b.ck || 0));
    // Rows from before v137 have no list: their score so far counts as one entry.
    const r0 = (await row(w.id, me)) || {}, bs = [sc].concat(r0.b ? JSON.parse(r0.b.S) : r0.score ? [+r0.score.N] : []).sort((x, y) => y - x).slice(0, BEST);
    let tot = 0; bs.map(v => tot += v);
    let ts = []; try { ts = r0.ts ? JSON.parse(r0.ts.S) : []; } catch (x) {}
    const lt = +r0.last?.N || 0;
    ts = ts.concat([[now, lt && now - lt - COOL < 2 * 36e5 ? now - lt - COOL : -1, nd ? 1 : 0, Math.round(ask / top * 100) / 100]]).slice(-RH.R.WB_KEEP);
    try {
      await db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S(w.id), s: S(me) }, UpdateExpression: 'SET #l=:t,nm=:n,c=:c,score=:v,b=:b,ts=:ts' + (hc ? ',hc=:h' : ''),
        ConditionExpression: 'attribute_not_exists(#l) OR #l<:cut', ExpressionAttributeNames: { '#l': 'last' },
        ExpressionAttributeValues: { ':t': N(now), ':n': h.name, ':c': h.cls, ':v': N(tot), ':b': S(JSON.stringify(bs)), ':ts': S(JSON.stringify(ts)), ':cut': N(now - COOL + 5000), ...(hc ? { ':h': N(1) } : {}) } }));
    } catch (x) { if (x.name === CF) return res(429, { error: 1 }); throw x; }
    // Rhythm watch: flag only, best effort.
    if (TRADE) try {
      const fl = RH.boss(ts, COOL).filter(f => f.lv !== 'info');
      if (fl.length) await db.send(new D.PutItemCommand({ TableName: TRADE, Item: { pk: S('flagidx'), sk: S(me + '#b'), at: N(now), n: N(ts.length), ev: S(w.id),
        flags: S(JSON.stringify(fl).slice(0, 3000)), ttl: N(Math.floor(now / 1000) + 30 * 86400) } }));
    } catch (x) { console.log('rhythm', x.name || x); }
    // Personal best: only ever goes up (the condition makes a lower assault a no-op).
    let up = 0;
    if (sc > 0) try {
      await db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S('pb'), s: S(me) }, UpdateExpression: 'SET pb=:v, #a=:t, ev=:e, nm=:n, c=:c' + (hc ? ', hc=:h' : ''),
        ConditionExpression: 'attribute_not_exists(pb) OR pb < :v', ExpressionAttributeNames: { '#a': 'at' },
        ExpressionAttributeValues: { ':v': N(sc), ':t': N(now), ':e': S(w.id), ':n': h.name, ':c': h.cls, ...(hc ? { ':h': N(1) } : {}) } }));
      up = 1;
    } catch (x) { if (x.name !== CF) console.log('pb', x.name || x); }
    const g = await db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S(w.id), s: S('#') }, UpdateExpression: 'ADD #t :s', ExpressionAttributeNames: { '#t': 'total' }, ExpressionAttributeValues: { ':s': N(sc) }, ReturnValues: 'ALL_NEW' }));
    return res(200, { ok: true, add: sc, score: tot, total: +g.Attributes.total.N, ...(up ? { pb: sc } : {}) });
  }
  if (e.routeKey === 'POST /boss/claim') {
    const id = String(b.id || ''), cw = [w, pw].find(x => x.id === id);
    if (!cw || now < cw.end) return res(409, { error: 'open' });
    const { g, ps } = await ranks(id);
    const rank = ps.findIndex(i => i.s.S === me) + 1, my = ps[rank - 1];
    if (!rank || !(+my.score.N > 0)) return res(404, { error: 'none' });
    const ph = phases(g ? +g.total.N : 0, id);
    let sig = 3 + mn(5, ph) + (rank <= 3 ? 5 : 0);
    try {
      await db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S(id), s: S(me) }, UpdateExpression: 'SET cl=:t', ConditionExpression: 'attribute_not_exists(cl)', ExpressionAttributeValues: { ':t': N(now) } }));
    } catch (x) { if (x.name === CF) return res(409, { error: 'claimed' }); throw x; }
    // Sigils once per account per event (Normal and Hardcore heroes share one wallet).
    try {
      await db.send(new D.UpdateItemCommand({ TableName: T, Key: { w: S(id), s: S('a#' + pidOf(cl.sub)) }, UpdateExpression: 'SET #a=:t', ConditionExpression: 'attribute_not_exists(#a)', ExpressionAttributeNames: { '#a': 'at' }, ExpressionAttributeValues: { ':t': N(now) } }));
    } catch (x) { if (x.name !== CF) throw x; sig = 0; }
    const r = await db.send(new D.UpdateItemCommand({ TableName: W, Key: { userId: S(cl.sub) }, UpdateExpression: 'SET bal=if_not_exists(bal,:g)+:a', ExpressionAttributeValues: { ':g': N(100), ':a': N(sig) }, ReturnValues: 'UPDATED_NEW' }));
    return res(200, { ok: true, sig, bal: +r.Attributes.bal.N, rank, n: ps.length, phases: ph });
  }
  return res(404, { error: 1 });
};
