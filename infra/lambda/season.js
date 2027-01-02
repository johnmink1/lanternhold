// Lanternhold season boards and rewards (John, 1 Jan 2027). Dates and counting rules: seasons.js.
// POST /season/claim { step } (signed in, ?hc=1 from the Hardcore hero): a look or Sigils from the season's reward track, once an account.
// Seasons after the first are rows in seasons.js; /admin/season takes n (the season, 1 when left out).
// GET /season (public): Season 1's four boards and the best hero of each class, live until the lock and final after it, and
// each later season's boards from its first day. Admins and banned heroes are left out, Hardcore heroes have their own deepest-run board.
// GET /admin/season?drop=<pid,pid>: who would win what, with Watch list flags; a dropped hero leaves the boards and the next moves up.
// POST /admin/season { drop: [pid] }: after the lock, once. Gives the looks (wallet items, like the Ember Ring's) and keeps the
// final boards in the world boss table (w 'season', s '1'), so they never change again. A dropped hero still gets the emblem.
const D = require('@aws-sdk/client-dynamodb'), crypto = require('crypto');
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
  const ns = [1, ...X.SEASONS.map(x => x.n)], [items, adm, ...got] = await Promise.all([pages(D.ScanCommand, { TableName: H }),
    idp.send(new ListUsersInGroupCommand({ UserPoolId: POOL, GroupName: 'admins' })).then(r => new Set((r.Users || []).map(u => u.Username))),
    ...ns.map(n => db.send(new D.GetItemCommand({ TableName: B, Key: { w: S('season'), s: S(n) } })).then(r => r.Item))]);
  const best = {}, pts = {}, paid = {}; ns.forEach((n, i) => { if (got[i]) paid[n] = { at: +got[i].at.N, boards: X.js(got[i].boards, null) }; });
  for (const w of X.weekends(X.S1_WB, X.S1_END, now)) for (const i of await weekend(w, now)) {
    const l = X.js(i.b, [+i.score.N]); best[i.s.S] = Math.max(best[i.s.S] || 0, ...l);
  }
  const heroes = items.filter(i => i.name && !i.ban).map(i => ({ id: i.pid.S, name: i.name.S, u: i.u ? i.u.S : '', hc: !!i.hc, adm: !!(i.u && adm.has(i.u.S)), cls: i.cls ? i.cls.S : '',
    one: X.one(i, now), race: Object.fromEntries(X.SEASONS.map(x => [x.n, X.js(i['s' + x.n], null)])), c0: X.nOf(i, 'c0') || now }));
  const ok = new Set(heroes.filter(h => !h.hc && !h.adm).map(h => h.id));
  for (const x of X.SEASONS) { const p = pts[x.n] = {}; if (now >= x.from) for (const w of X.weekends(x.from, x.to, now)) if (now > w.end)
    (await weekend(w, now)).filter(i => ok.has(i.s.S)).sort((a, b) => b.score.N - a.score.N).forEach((i, k) => { p[i.s.S] = (p[i.s.S] || 0) + X.wbPts(k); }); }
  return { heroes, best, pts, paid };
}
const rank = (l, v, k) => l.map(h => [h, v(h)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || a[0].c0 - b[0].c0).slice(0, k || 10).map(([h, n]) => ({ id: h.id, name: h.name, cls: h.cls1 || h.cls, v: n }));
function first(d, drop) {
  const inn = d.heroes.filter(h => h.one && !h.adm && !drop.has(h.id)).map(h => ({ ...h, cls1: h.one.cls })), nm = inn.filter(h => !h.hc), cls = {};
  const run = l => rank(l.filter(h => h.one.f > 1 || h.one.np), h => h.one.np * 1e6 + h.one.f).map(p => ({ ...p, np: Math.floor(p.v / 1e6), v: p.v % 1e6 }));
  for (const c of CLS) { const b = nm.filter(h => h.one.cls === c && h.one.lv > 1).sort((a, z) => z.one.lv - a.one.lv || z.one.gr - a.one.gr || a.c0 - z.c0)[0]; if (b) cls[c] = { id: b.id, name: b.name, cls: c, v: b.one.lv }; }
  return { run: run(nm), boss: rank(nm, h => h.one.bk), em: rank(nm, h => h.one.em), wb: rank(nm, h => d.best[h.id] || 0), cls, hc: run(inn.filter(h => h.hc)).slice(0, 3) };
}
// The boards of season n (2 and later): gains only.
function later(d, n, drop) {
  const l = d.heroes.filter(h => h.race[n] && !h.adm && !drop.has(h.id)).map(h => ({ ...h, two: h.race[n] })), nm = l.filter(h => !h.hc);
  return { run: rank(nm, h => X.floors(h.two)), boss: rank(nm, h => h.two.g[0]), em: rank(nm, h => h.two.g[1]),
    wb: rank(d.heroes.filter(h => !h.adm && !h.hc && !drop.has(h.id)), h => d.pts[n][h.id] || 0), cls: {}, hc: rank(l.filter(h => h.hc), h => X.floors(h.two), 3) };
}
// pid -> { id, name, wins: ['run:1', 'cls:mage'], items }. First on a board: title and frame. Top 3 and best of class: frame.
// The best Hardcore run: title and frame in Season 1, the frame after that.
function winners(b, TITLE, FRAME, hc) {
  const out = {}, add = (p, win, items) => { const w = out[p.id] = out[p.id] || { id: p.id, name: p.name, cls: p.cls, wins: [], items: [] }; w.wins.push(win); for (const i of items) if (!w.items.includes(i)) w.items.push(i); };
  for (const k of ['run', 'boss', 'em', 'wb']) b[k].slice(0, 3).forEach((p, n) => add(p, k + ':' + (n + 1), n ? [FRAME] : [TITLE, FRAME]));
  for (const c in b.cls) add(b.cls[c], 'cls:' + c, [FRAME]);
  if (b.hc[0]) add(b.hc[0], 'hc:1', hc);
  return Object.values(out);
}
const emblems = d => d.heroes.filter(h => h.u && h.one && (h.one.np > 0 || h.one.f > 10));
const bare = b => JSON.parse(JSON.stringify(b, (k, v) => (k === 'id' ? undefined : v))); // public boards carry no ids
// One step of the reward track. Stars live in the save, so the server checks what it can: the season's own dates, that this many
// stars can exist by now, and that the hero has played in it. An admin may try the next season before it opens. The marker
// x.s<n>.<step> in the wallet makes it once an account (a Normal and a Hardcore hero share a wallet).
async function claim(sub, hc, step, now, adm) {
  const x = X.open(now) || (adm && X.SEASONS.find(s => now < s.from)), early = x && now < x.from, give = x && x.track[step]; if (!x) return res(409, { error: 'closed' }); if (!give) return res(400, { error: 'step' });
  if (!early) {
    if (step * 4 > X.most(x, now)) return res(409, { error: 'early' });
    const pid = crypto.createHash('sha256').update('lh:' + (hc ? sub + '#hc' : sub)).digest('hex').slice(0, 16), h = (await db.send(new D.GetItemCommand({ TableName: H, Key: { pid: S(pid) } }))).Item;
    if (!h || h.ban || !h['s' + x.n]) return res(409, { error: 'hero' });
  }
  const mark = 'x.s' + x.n + '.' + step, sig = typeof give === 'number' ? give : 0;
  try {
    const r = await db.send(new D.UpdateItemCommand({ TableName: W, Key: { userId: S(sub) }, ReturnValues: 'ALL_NEW', UpdateExpression: 'SET bal = if_not_exists(bal, :g) + :n ADD own :o', ConditionExpression: 'attribute_not_exists(own) OR NOT contains(own, :m)',
      ExpressionAttributeValues: { ':g': { N: '100' }, ':n': { N: String(sig) }, ':o': { SS: sig ? [mark] : [mark, give] }, ':m': S(mark) } }));
    return res(200, { ok: true, step, sig, item: sig ? '' : give, bal: +r.Attributes.bal.N });
  } catch (err) { if (err.name === 'ConditionalCheckFailedException') return res(409, { error: 'claimed' }); throw err; }
}
let body = '', bodyAt = 0;
exports.handler = async (e) => {
  const rk = e.routeKey, now = Date.now();
  if (rk === 'GET /season') {
    if (!body || now - bodyAt > 120000) {
      const d = await load(now), none = new Set(), p1 = d.paid[1];
      // list: every season that has begun, newest first, and the next one. two is for games older than the list.
      const list = X.SEASONS.filter((x, i) => now >= x.from || !i || now >= X.SEASONS[i - 1].to).map(x => { const on = now >= x.from, p = d.paid[x.n]; return { n: x.n, start: x.from, end: x.to, on, locked: now >= x.to, paid: !!p, ...(on ? (p && p.boards) || bare(later(d, x.n, none)) : {}) }; }).reverse();
      body = JSON.stringify({ one: { end: X.S1_END, locked: now >= X.S1_END, paid: !!p1, ...((p1 && p1.boards) || bare(first(d, none))) }, two: list.find(x => x.n === 2), list });
      bodyAt = now;
    }
    return res(200, JSON.parse(body), { 'cache-control': 'public, max-age=120' });
  }
  const cl = e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  const adm = !!cl && String(cl['cognito:groups'] || '').includes('admins'); let b = {}; if (e.body) try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body, 'base64').toString() : e.body); } catch (x) { return res(400, { error: 'json' }); }
  if (rk === 'POST /season/claim') return cl && cl.sub ? claim(cl.sub, (e.queryStringParameters || {}).hc === '1', Math.floor(+b.step) || 0, now, adm) : res(401, { error: 'auth' });
  if (!adm) return res(403, { error: 'admin only' });
  const n = Math.floor(+(b.n || (e.queryStringParameters || {}).n)) || 1, x = n === 1 ? null : X.by(n); if (n !== 1 && !x) return res(400, { error: 'season' });
  const ids = (Array.isArray(b.drop) ? b.drop : String((e.queryStringParameters || {}).drop || '').split(',')).map(String).filter(x => /^[0-9a-f]{16}$/.test(x)), drop = new Set(ids);
  const d = await load(now), end = x ? x.to : X.S1_END, paid = d.paid[n], boards = x ? later(d, n, drop) : first(d, drop), win = x ? winners(boards, x.title, x.frame, [x.frame]) : winners(boards, TITLE, FRAME, [TITLE, FRAME]), em = x ? [] : emblems(d);
  if (rk === 'GET /admin/season') {
    const fl = {}; for (const i of await part(TRADE, 'pk', 'flagidx')) { const p = i.sk.S.split('#')[0]; (fl[p] = fl[p] || []).push(...X.js(i.flags, []).map(f => f.t || f.k)); }
    return res(200, { n, title: x ? x.title : TITLE, end, locked: now >= end, paid: paid ? paid.at : 0, emblems: em.length, boards,
      win: win.map(w => ({ ...w, flags: (fl[w.id] || []).slice(0, 5) })), drop: d.heroes.filter(h => drop.has(h.id)).map(h => ({ id: h.id, name: h.name })) });
  }
  if (rk === 'POST /admin/season') {
    if (now < end) return res(409, { error: 'open' });
    if (paid) return res(409, { error: 'paid' });
    // One write per account (a Normal and a Hardcore hero share a wallet). Adding an item twice changes nothing, so a run
    // that stopped halfway can simply be pressed again: it only counts as paid once everyone has theirs.
    const give = {}, u = Object.fromEntries(d.heroes.map(h => [h.id, h.u])), put = (w, l) => { if (w) give[w] = [...new Set([...(give[w] || []), ...l])]; };
    for (const h of em) put(h.u, [EMBLEM]);
    for (const w of win) put(u[w.id], x ? w.items : [...w.items, EMBLEM]);
    for (const w in give) await db.send(new D.UpdateItemCommand({ TableName: W, Key: { userId: S(w) }, UpdateExpression: 'ADD own :o', ExpressionAttributeValues: { ':o': { SS: give[w] } } }));
    await db.send(new D.PutItemCommand({ TableName: B, Item: { w: S('season'), s: S(n), at: { N: String(now) }, boards: S(JSON.stringify(bare(boards))), drop: S(ids.join(',')) } }));
    body = '';
    return res(200, { ok: true, n: Object.keys(give).length, win: win.length });
  }
  return res(404, { error: 'not found' });
};
