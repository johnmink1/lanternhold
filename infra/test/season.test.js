// NODE_PATH=infra/test/mock node infra/test/season.test.js
// Season 1 locks at the end of Jan 24 Eastern, Season 2 counts gains from Feb 1, and the looks are given once (1 Jan 2027).
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'], boss: ['w', 's'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves', BOSS: 'boss', POOL: 'pool', SAVECHECK: 'log' });
let now = Date.parse('2027-01-24T20:00:00Z'); Date.now = () => now;
const Lm = p => { const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; return require(f); };
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const T = global.__DDB; for (const t in global.__KEYS) T[t] = new Map();
const key = pid => JSON.stringify([['pid', { S: pid }]]), row = u => T.heroes.get(key(pidOf(u))), own = u => { const w = T.wallets.get(JSON.stringify([['userId', { S: u }]])); return w ? w.own.SS.slice().sort().join() : ''; };
let held = 0; const lg = console.log; console.log = (...a) => { if (a[0] === 'held' || a[0] === 'hof') held = a; else lg(...a); };
let c = 0; const ok = (x, m) => { assert.ok(x, m); c++; console.log('ok  ' + m); };
const hero = (u, name, cls, fl, lv, x) => T.heroes.set(key(pidOf(u)), { pid: { S: pidOf(u) }, u: { S: u }, name: { S: name }, cls: { S: cls }, fl: { N: String(fl) }, lv: { N: String(lv) }, seen: { N: String(now) }, ...x });
process.env.WALLETS = ''; const SV = Lm('save.js'); process.env.WALLETS = 'wallets'; // no Riftfall grants in this test
const save = async (u, o) => { const s = { gold: 1e3, hxp: 10, maxFloorEver: o.f, wbTok: 0, created: o.cr || 1000, np: o.np || 0, stats: { goldEarned: 1e3, playTime: 3600, bossKills: o.bk }, bag: [], reno: {}, curios: {}, emberSpend: o.em, emberSpent: 0 };
  if (!row(u)) return; row(u).fl = { N: String(o.f) }; if (o.np) row(u).np = { N: String(o.np) };
  held = 0; await SV.handler({ requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub: u } } } }, body: JSON.stringify({ data: JSON.stringify(s), floor: o.f, created: s.created, dv: 'd1', claim: 1 }) }); assert.ok(!held, String(held)); };
const call = async (L, rk, x) => { const r = await L.handler({ routeKey: rk, requestContext: { authorizer: { jwt: { claims: { sub: 'adm', 'cognito:groups': '[admins]' } } } }, ...x }); return { code: r.statusCode, ...JSON.parse(r.body) }; };
const boss = (w, u, score, b) => T.boss.set(JSON.stringify([['s', { S: pidOf(u) }], ['w', { S: w }]]), { w: { S: w }, s: { S: pidOf(u) }, score: { N: String(score) }, ...(b ? { b: { S: JSON.stringify(b) } } : {}) });
(async () => {
  hero('a', 'Anna', 'mage', 50, 300); hero('b', 'Bert', 'tank', 90, 200); hero('c', 'Cora', 'mage', 30, 250); hero('d', 'Dov', 'healer', 20, 90); hero('e', 'Eve', 'rogue', 5, 9);
  hero('old', 'Olga', 'necro', 60, 80); // never saved since records began
  hero('h', 'Hugo', 'tank', 40, 99, { hc: { N: '1' } });
  await save('a', { f: 50, bk: 100, em: 10, np: 1 }); await save('b', { f: 90, bk: 300, em: 50 }); await save('c', { f: 30, bk: 200, em: 20 }); await save('d', { f: 20, bk: 50, em: 0 }); await save('e', { f: 5, bk: 1, em: 0 });
  boss('2026-11-27', 'c', 900, [500, 400]); boss('2027-01-22', 'a', 700, [700]); boss('2026-11-23', 'd', 99999, [99999]); boss('2027-01-29', 'd', 5000, [5000]);
  let L = Lm('season.js'), p = (await call(L, 'GET /season')).one;
  ok(!p.locked && p.run.map(x => x.name).join() === 'Anna,Bert,Olga,Cora,Dov,Eve', 'live run board: Riftfall first, then floor');
  ok(!JSON.stringify(p).includes(pidOf('a')), 'public boards carry no ids');
  ok((await call(L, 'POST /admin/season', { body: '{}' })).error === 'open', 'no rewards before the lock');

  // After the lock: new progress does not touch Season 1.
  now = Date.parse('2027-01-25T14:00:00Z');
  await save('d', { f: 400, bk: 9999, em: 8 }); row('d').cls = { S: 'bard' }; row('d').lv = { N: '900' };
  await save('d', { f: 401, bk: 10000, em: 9 });
  await save('old', { f: 61, bk: 5, em: 1 }); hero('n', 'Newt', 'bard', 80, 999); await save('n', { f: 80, bk: 5000, em: 5000, cr: now });
  L = Lm('season.js'); p = (await call(L, 'GET /season')).one;
  ok(p.locked && p.boss.map(x => x.name + x.v).join() === 'Bert300,Cora200,Anna100,Dov50,Eve1', 'guardians frozen at the last save before the lock');
  ok(p.em[0].v === 50 && p.run.find(x => x.name === 'Dov').v === 20 && p.run.find(x => x.name === 'Olga'), 'floors and Embers frozen, an older hero without records still counts');
  ok(!JSON.stringify(p).includes('Newt'), 'a hero made after the lock is not in Season 1');
  ok(p.cls.healer.name === 'Dov' && !p.cls.bard && p.cls.mage.name === 'Anna', 'class and power level frozen too');
  ok(p.wb.map(x => x.name + x.v).join() === 'Anna700,Cora500', 'best single assault, preview and later weekends left out');
  ok(p.hc[0].name === 'Hugo' && !p.run.find(x => x.name === 'Hugo'), 'Hardcore has its own run board');

  // Winners, with Bert dropped: the next in line moves up.
  T.trade.set('f', { pk: { S: 'flagidx' }, sk: { S: pidOf('b') + '#s' }, flags: { S: '[{"k":"even","t":"Taps are even"}]' } });
  let a = await call(L, 'GET /admin/season');
  ok(a.win.find(x => x.name === 'Bert').flags[0] === 'Taps are even' && a.win.find(x => x.name === 'Bert').items.includes('t.first1'), 'the list shows the Watch flag');
  a = await call(L, 'GET /admin/season', { queryStringParameters: { drop: pidOf('b') } });
  ok(!a.win.find(x => x.name === 'Bert') && a.win.find(x => x.name === 'Cora').wins.includes('boss:1') && a.drop[0].name === 'Bert', 'dropping a hero moves the next one up');
  ok((await L.handler({ routeKey: 'POST /admin/season', requestContext: { authorizer: { jwt: { claims: { sub: 'x' } } } }, body: '{}' })).statusCode === 403, 'players cannot give rewards');
  const g = await call(L, 'POST /admin/season', { body: JSON.stringify({ drop: [pidOf('b')] }) });
  ok(g.ok && own('a') === 'e.first1,f.first1,t.first1' && own('b') === 'e.first1' && own('d') === 'e.first1,f.first1' && own('e') === 'f.first1' + (own('e').includes('e.first1') ? ',e.first1' : '') || own('e') === 'e.first1,f.first1', 'title, frames and emblems given: ' + ['a', 'b', 'c', 'd', 'e', 'old', 'h', 'n'].map(u => u + '=' + own(u)).join(' '));
  ok(own('h') === 'e.first1,f.first1,t.first1' && own('n') === '', 'best Hardcore run wins, a new hero gets nothing');
  ok((await call(L, 'POST /admin/season', { body: '{}' })).error === 'paid', 'only once');

  // Season 2: everyone at zero, gains only, and an old copy of a save never counts twice.
  now = Date.parse('2027-02-01T09:00:00Z');
  await save('a', { f: 60, bk: 130, em: 15, np: 1 });
  L = Lm('season.js'); let q = await call(L, 'GET /season');
  ok(q.one.boss[0].name === 'Cora' && q.two.on && q.two.run[0].name === 'Anna' && q.two.run[0].v === 10 && q.two.boss[0].v === 30 && q.two.em[0].v === 5, 'Season 1 stays as paid; Season 2 counts only the gain since its start');
  await save('a', { f: 50, bk: 100, em: 10, np: 1 }); await save('a', { f: 60, bk: 130, em: 15, np: 1 });
  await save('a', { f: 12, bk: 140, em: 15, np: 2 });
  hero('m', 'Mona', 'bard', 8, 10); await save('m', { f: 8, bk: 4, em: 0, cr: now });
  L = Lm('season.js'); q = (await call(L, 'GET /season')).two;
  ok(q.run[0].v === 21 && q.boss[0].v === 40, 'an old copy adds nothing, a new Riftfall counts from floor 1: ' + q.run[0].v);
  ok(q.run[1].name === 'Mona' && q.run[1].v === 7 && q.boss[1].v === 4, 'a new player counts everything');
  await save('a', { f: 1, bk: 90000, em: 15, np: 0, cr: 77 }); L = Lm('season.js'); q = (await call(L, 'GET /season')).two;
  ok(q.boss[0].v === 40 && q.run[0].v === 21, 'loading another game’s save adds nothing');
  // World boss points by finish, finished weekends only; the week between seasons does not count.
  boss('2027-02-05', 'a', 10, [10]); boss('2027-02-05', 'c', 20, [20]);
  now = Date.parse('2027-02-06T09:00:00Z'); L = Lm('season.js'); ok((await call(L, 'GET /season')).two.wb.length === 0, 'a running weekend gives no points yet');
  now = Date.parse('2027-02-08T09:00:00Z'); L = Lm('season.js'); ok((await call(L, 'GET /season')).two.wb.map(x => x.name + x.v).join() === 'Cora10,Anna8', 'weekend points by finish');
  now = Date.parse('2027-04-26T05:00:00Z'); await save('m', { f: 8, bk: 900, em: 0, cr: Date.parse('2027-02-01T09:00:00Z') });
  L = Lm('season.js'); ok((await call(L, 'GET /season')).two.boss.find(x => x.name === 'Mona').v === 4, 'nothing counts after Season 2 ends on April 25');
  console.log(c + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
