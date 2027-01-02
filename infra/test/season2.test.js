// NODE_PATH=infra/test/mock node infra/test/season2.test.js
// Season 2's reward track and board prizes (John, 1 Jan 2027), and that the game and the server agree about the season.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { heroes: ['pid'], wallets: ['userId'], boss: ['w', 's'], trade: ['pk', 'sk'] };
Object.assign(process.env, { HEROES: 'heroes', WALLETS: 'wallets', BOSS: 'boss', TRADE: 'trade', POOL: 'pool' });
const G = require('../../lanternhold/core.js'), X = require('../lambda/seasons.js');
let now = Date.parse('2027-02-10T12:00:00Z'); Date.now = () => now;
const Lm = () => { const f = path.join(__dirname, '../lambda/season.js'); delete require.cache[require.resolve(f)]; return require(f); };
const T = global.__DDB; for (const t in global.__KEYS) T[t] = new Map();
const pidOf = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16);
const hero = (u, name, g, h, x) => { const sub = u.replace(/#hc$/, ''); T.heroes.set(JSON.stringify([['pid', { S: pidOf(u) }]]), { pid: { S: pidOf(u) }, u: { S: sub }, name: { S: name }, cls: { S: 'mage' }, ...(g ? { s2: { S: JSON.stringify({ b: {}, g, n: 0, f: 1, h }) } } : {}), ...x }); };
const wal = u => T.wallets.get(JSON.stringify([['userId', { S: u }]]));
const call = async (L, rk, sub, x, adm) => { const r = await L.handler({ routeKey: rk, requestContext: { authorizer: { jwt: { claims: { sub, ...(adm ? { 'cognito:groups': '[admins]' } : {}) } } } }, ...x }); return { code: r.statusCode, ...JSON.parse(r.body) }; };
const take = (L, sub, step, hc, adm) => call(L, 'POST /season/claim', sub, { body: JSON.stringify({ step }), queryStringParameters: hc ? { hc: '1' } : {} }, adm);
let c = 0; const ok = (x, m) => { assert.ok(x, m); c++; console.log('ok  ' + m); };
(async () => {
  for (const s of X.SEASONS) { const g = G.seaBy(s.n); ok(g && g.from === s.from && g.to === s.to && g.title === s.title && g.frame === s.frame, 'season ' + s.n + ': same dates and prizes in the game and on the server');
    const mine = {}; g.track.forEach((r, i) => { if (r.k === 'look') mine[i + 1] = r.id; if (r.k === 'sig') mine[i + 1] = r.n; }); ok(JSON.stringify(mine) === JSON.stringify(s.track) && G.FESTIVALS.find(f => f.id === g.fest).from === s.fest, 'and the same track'); }
  const D2 = X.by(2), w = k => D2.from + k * 7 * 864e5 - 6 * 3600e3; ok(X.most(D2, D2.from + 1) === 10 && X.most(D2, w(3)) === 30 && X.most(D2, D2.to) === 145, 'the most stars possible: ' + X.most(D2, D2.to));
  hero('a', 'Anna', [30, 5], { 0: 40 }); hero('b', 'Bert', [20, 9], { 0: 90 }); hero('a#hc', 'Hugo', [3, 0], { 0: 14 }, { hc: { N: '1' } }); hero('n', 'Newt', null);
  let L = Lm(), r = await take(L, 'a', 1); ok(r.ok && r.item === 'e.snowmelt' && wal('a').own.SS.includes('e.snowmelt'), 'the emblem');
  ok((await take(L, 'a', 1)).error === 'claimed' && (await take(L, 'a', 1, true)).error === 'claimed', 'once an account, Hardcore hero included');
  const b0 = +wal('a').bal.N; r = await take(L, 'a', 3, true); ok(r.sig === 5 && r.bal === b0 + 5, 'five Sigils, from the Hardcore hero too');
  ok((await take(L, 'a', 18)).error === 'early', 'a step nobody can have reached yet is refused'); ok((await take(L, 'a', 2)).error === 'step' && (await take(L, 'a', 99)).error === 'step', 'steps the game gives itself are not the server’s');
  ok((await take(L, 'n', 1)).error === 'hero' && (await take(L, 'zz', 1)).error === 'hero', 'only a hero who has played in the season');
  ok((await L.handler({ routeKey: 'POST /season/claim', requestContext: {}, body: '{"step":1}' })).statusCode === 401, 'signed in only');
  now = Date.parse('2027-04-28T12:00:00Z'); L = Lm(); ok((await take(L, 'b', 18)).sig === 5, 'still open after the season');
  // board prizes
  let p = await call(L, 'GET /admin/season', 'adm', { queryStringParameters: { n: '2' } }, 1);
  ok(p.n === 2 && p.locked && p.win.find(x => x.name === 'Bert').items.join() === 't.champ2,f.first2' && p.win.find(x => x.name === 'Hugo').items.join() === 'f.first2' && p.emblems === 0, 'first: title and frame, best Hardcore run: frame');
  ok((await call(L, 'GET /admin/season', 'adm', {}, 1)).n === 1, 'Season 1 when no season is named'); ok((await call(L, 'POST /admin/season', 'a', { body: '{"n":2}' })).code === 403, 'players cannot give prizes');
  const g = await call(L, 'POST /admin/season', 'adm', { body: JSON.stringify({ n: 2, drop: [pidOf('b')] }) }, 1); ok(g.ok && wal('a').own.SS.includes('t.champ2') && !wal('b').own.SS.includes('f.first2'), 'given, without the hero left out'); ok((await call(L, 'POST /admin/season', 'adm', { body: '{"n":2}' }, 1)).error === 'paid', 'once');
  L = Lm(); const pub = await call(L, 'GET /season', 'a'); ok(pub.list.length === 1 && pub.list[0].paid && pub.list[0].run[0].name === 'Anna' && pub.two.n === 2 && !pub.one.paid, 'the boards stay as paid, Season 1’s are their own');
  now = Date.parse('2027-01-20T12:00:00Z'); L = Lm(); ok((await take(L, 'adm', 5, false, 1)).item === 't.icebreaker' && (await take(L, 'b', 5)).error === 'closed', 'before the season only an admin can try it');
  const q = await call(L, 'GET /season', 'a'); ok(q.list.length === 1 && !q.list[0].on && !q.list[0].run && q.two.start === D2.from, 'and the boards say when it opens');
  console.log(c + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
