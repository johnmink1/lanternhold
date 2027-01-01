// Lanternhold season boards and rewards (John, 1 Jan 2027). Dates and counting rules: seasons.js.
// GET /season (public): Season 1's four boards and the best hero of each class, live until the lock and final after it, and
// Season 2's boards from Feb 1. Admins and banned heroes are left out, Hardcore heroes have their own deepest-run board.
// GET /admin/season?drop=<pid,pid>: who would win what, with Watch list flags; a dropped hero leaves the boards and the next moves up.
// POST /admin/season { drop: [pid] }: after the lock, once. Gives the looks (wallet items, like the Ember Ring's) and keeps the
// final boards in the world boss table (w 'season', s '1'), so they never change again. A dropped hero still gets the emblem.
const D = require('@aws-sdk/client-dynamodb');
const { CognitoIdentityProviderClient, ListUsersInGroupCommand } = require('@aws-sdk/client-cognito-identity-provider');
const X = require('./seasons');
const db = new D.DynamoDBClient({}), idp = new CognitoIdentityProviderClient({});
const { HEROES: H, BOSS: B, TRADE, WALLETS: W, POOL } = process.env;
const CLS = ['tank', 'healer', 'rogue', 'mage', 'necro', 'paladin', 'ranger', 'bard'];
const TITLE = 't.first1', FRAME = 'f.first1', EMBLEM = 'e.first1', S = v => ({ S: String(v) });
const res = (c, b, h) => ({ statusCode: c, headers: Object.assign({ 'content-type': 'application/json' }, h), body: JSON.stringify(b) });
const pages = async (Cmd, q) => { const out = []; let k; do { const r = await db.send(new Cmd({ ...q, ExclusiveStartKey: k })); out.push(...(r.Items || [])); k = r.LastEvaluatedKey; } while (k); return out; };
const part = (T, kn, v) => pages(D.QueryCommand, { TableName: T, KeyConditionExpression: kn + ' = :p', ExpressionAttributeValues: { ':p': S(v) } });
const done = {}; // finished weekends never change, so they are read once
async function weekend(w, now) {
  if (done[w.id]) return done[w.id];
  const rows = (await part(B, 'w', w.id)).filter(i => i.s.S !== '#' && i.score && +i.score.N > 0);
  if (now > w.end + 6e5) done[w.id] = rows;
  return rows;
}
async function load(now) {
  const [items, adm, paid] = await Promise.all([pages(D.ScanCommand, { TableName: H }),
    idp.send(new ListUsersInGroupCommand({ UserPoolId: POOL, GroupName: 'admins' })).then(r => new Set((r.Users || []).map(u => u.Username))),
    db.send(new D.GetItemCommand({ TableName: B, Key: { w: S('season'), s: S('1') } })).then(r => r.Item)]);
  const best = {}, pts = {};
  for (const w of X.weekends(X.S1_WB, X.S1_END, now)) for (const i of await weekend(w, now)) {
    const l = X.js(i.b, [+i.score.N]); best[i.s.S] = Math.max(best[i.s.S] || 0, ...l);
  }
  const heroes = items.filter(i => i.name && !i.ban).map(i => ({ id: i.pid.S, name: i.name.S, u: i.u ? i.u.S : '', hc: !!i.hc, adm: !!(i.u && adm.has(i.u.S)), cls: i.cls ? i.cls.S : '',
    one: X.one(i, now), two: X.js(i.s2, null), c0: X.nOf(i, 'c0') || now }));
  const ok = new Set(heroes.filter(h => !h.hc && !h.adm).map(h => h.id));
  if (now >= X.S2_START) for (const w of X.weekends(X.S2_START, X.S2_END, now)) if (now > w.end)
    (await weekend(w, now)).filter(i => ok.has(i.s.S)).sort((a, b) => b.score.N - a.score.N).forEach((i, k) => { pts[i.s.S] = (pts[i.s.S] || 0) + X.wbPts(k); });
  return { heroes, best, pts, paid: paid ? { at: +paid.at.N, boards: X.js(paid.boards, null) } : null };
}
const rank = (l, v, k) => l.map(h => [h, v(h)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || a[0].c0 - b[0].c0).slice(0, k || 10).map(([h, n]) => ({ id: h.id, name: h.name, cls: h.cls1 || h.cls, v: n }));
function first(d, drop) {
  const inn = d.heroes.filter(h => h.one && !h.adm && !drop.has(h.id)).map(h => ({ ...h, cls1: h.one.cls })), nm = inn.filter(h => !h.hc), cls = {};
  const run = l => rank(l.filter(h => h.one.f > 1 || h.one.np), h => h.one.np * 1e6 + h.one.f).map(p => ({ ...p, np: Math.floor(p.v / 1e6), v: p.v % 1e6 }));
  for (const c of CLS) { const b = nm.filter(h => h.one.cls === c && h.one.lv > 1).sort((a, z) => z.one.lv - a.one.lv || z.one.gr - a.one.gr || a.c0 - z.c0)[0]; if (b) cls[c] = { id: b.id, name: b.name, cls: c, v: b.one.lv }; }
  return { run: run(nm), boss: rank(nm, h => h.one.bk), em: rank(nm, h => h.one.em), wb: rank(nm, h => d.best[h.id] || 0), cls, hc: run(inn.filter(h => h.hc)).slice(0, 3) };
}
function second(d) {
  const l = d.heroes.filter(h => h.two && !h.adm), nm = l.filter(h => !h.hc);
  return { run: rank(nm, h => X.floors(h.two)), boss: rank(nm, h => h.two.g[0]), em: rank(nm, h => h.two.g[1]),
    wb: rank(d.heroes.filter(h => !h.adm && !h.hc), h => d.pts[h.id] || 0), hc: rank(l.filter(h => h.hc), h => X.floors(h.two), 3) };
}
// pid -> { id, name, wins: ['run:1', 'cls:mage'], items }. First on a board: title and frame. Top 3 and best of class: frame.
function winners(b) {
  const out = {}, add = (p, win, items) => { const w = out[p.id] = out[p.id] || { id: p.id, name: p.name, cls: p.cls, wins: [], items: [] }; w.wins.push(win); for (const i of items) if (!w.items.includes(i)) w.items.push(i); };
  for (const k of ['run', 'boss', 'em', 'wb']) b[k].slice(0, 3).forEach((p, n) => add(p, k + ':' + (n + 1), n ? [FRAME] : [TITLE, FRAME]));
  for (const c in b.cls) add(b.cls[c], 'cls:' + c, [FRAME]);
  if (b.hc[0]) add(b.hc[0], 'hc:1', [TITLE, FRAME]);
  return Object.values(out);
}
const emblems = d => d.heroes.filter(h => h.u && h.one && (h.one.np > 0 || h.one.f > 10));
const bare = b => JSON.parse(JSON.stringify(b, (k, v) => (k === 'id' ? undefined : v))); // public boards carry no ids
let body = '', bodyAt = 0;
exports.handler = async (e) => {
  const rk = e.routeKey, now = Date.now();
  if (rk === 'GET /season') {
    if (!body || now - bodyAt > 120000) {
      const d = await load(now), on = now >= X.S2_START;
      body = JSON.stringify({ one: { end: X.S1_END, locked: now >= X.S1_END, paid: !!d.paid, ...((d.paid && d.paid.boards) || bare(first(d, new Set()))) }, two: { start: X.S2_START, end: X.S2_END, on, ...(on ? bare(second(d)) : {}) } });
      bodyAt = now;
    }
    return res(200, JSON.parse(body), { 'cache-control': 'public, max-age=120' });
  }
  const cl = e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  if (!cl || !String(cl['cognito:groups'] || '').includes('admins')) return res(403, { error: 'admin only' });
  let b = {}; if (e.body) try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body, 'base64').toString() : e.body); } catch (x) { return res(400, { error: 'json' }); }
  const ids = (Array.isArray(b.drop) ? b.drop : String((e.queryStringParameters || {}).drop || '').split(',')).map(String).filter(x => /^[0-9a-f]{16}$/.test(x)), drop = new Set(ids);
  const d = await load(now), boards = first(d, drop), win = winners(boards);
  if (rk === 'GET /admin/season') {
    const fl = {}; for (const i of await part(TRADE, 'pk', 'flagidx')) { const p = i.sk.S.split('#')[0]; (fl[p] = fl[p] || []).push(...X.js(i.flags, []).map(f => f.t || f.k)); }
    return res(200, { end: X.S1_END, locked: now >= X.S1_END, paid: d.paid ? d.paid.at : 0, emblems: emblems(d).length, boards,
      win: win.map(w => ({ ...w, flags: (fl[w.id] || []).slice(0, 5) })), drop: d.heroes.filter(h => drop.has(h.id)).map(h => ({ id: h.id, name: h.name })) });
  }
  if (rk === 'POST /admin/season') {
    if (now < X.S1_END) return res(409, { error: 'open' });
    if (d.paid) return res(409, { error: 'paid' });
    // One write per account (a Normal and a Hardcore hero share a wallet). Adding an item twice changes nothing, so a run
    // that stopped halfway can simply be pressed again: it only counts as paid once everyone has theirs.
    const give = {}, u = Object.fromEntries(d.heroes.map(h => [h.id, h.u])), put = (w, l) => { if (w) give[w] = [...new Set([...(give[w] || []), ...l])]; };
    for (const h of emblems(d)) put(h.u, [EMBLEM]);
    for (const w of win) put(u[w.id], [...w.items, EMBLEM]);
    for (const w in give) await db.send(new D.UpdateItemCommand({ TableName: W, Key: { userId: S(w) }, UpdateExpression: 'ADD own :o', ExpressionAttributeValues: { ':o': { SS: give[w] } } }));
    await db.send(new D.PutItemCommand({ TableName: B, Item: { w: S('season'), s: S('1'), at: { N: String(now) }, boards: S(JSON.stringify(bare(boards))), drop: S(ids.join(',')) } }));
    body = '';
    return res(200, { ok: true, n: Object.keys(give).length, win: win.length });
  }
  return res(404, { error: 'not found' });
};
