// NODE_PATH=infra/test/mock node infra/test/cookoff.test.js
// v214: save.js copies cooking XP and the Cook-Off entry to the hero row, hof.js ranks them.
const assert = require('assert'), crypto = require('crypto'), path = require('path'), fs = require('fs');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves', POOL: 'pool', SAVECHECK: 'log' });
const Lm = p => { const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; return require(f); };
const L = require('../../lanternhold/core.js'), FC = Lm('cookoff.js'), pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16), key = pid => JSON.stringify([['pid', { S: pid }]]);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const real = Date.now, at = t => { Date.now = () => Date.parse(t); }, CO = FC;
(async () => {
  ok(fs.readFileSync(path.join(__dirname, '../lambda/cookdata.js'), 'utf8') === require('../tools/cookdata.js')(), 'the server recipe table matches the game');
  const es = L.DISHES.flatMap(r => [0, 37, 100].flatMap(q => [0, 1].flatMap(p => [0, 2, 3].map(s => [r.id, q, p, s])))); ok(es.every(e => CO.pts(e) === L.offPts(e)), 'same points as the game for every plate');
  let x = 0; for (let i = 1; i <= 30; i++) { assert.ok(CO.level(x) === i); x += L.cookNeed(i); } n++;
  for (const t of ['2027-03-04T23:59:59Z', '2027-03-05T00:00:00Z', '2027-03-11T23:59:59Z', '2027-03-12T02:00:00Z']) ok((CO.open(Date.parse(t)) !== '') === L.offAt(Date.parse(t)).live, 'open when the game says so: ' + t);
  ok(CO.open(Date.parse('2027-03-12T00:59:00Z')) === '2027-03', 'late syncs count for an hour');
  const T = global.__DDB; T.heroes = new Map();
  const hero = (sub, name, extra) => T.heroes.set(key(pidOf(sub)), Object.assign({ pid: { S: pidOf(sub) }, u: { S: sub }, name: { S: name }, cls: { S: 'mage' }, seen: { N: String(Date.now()) } }, extra));
  const sv = fish => ({ gold: 1, hxp: 5e4, maxFloorEver: 60, created: 1, np: 0, stats: { playTime: 10 }, bag: [], reno: {}, curios: {}, fish }), off = e => ({ '2027-03': { e } });
  const put = async (sub, s) => { const r = await Lm('save.js').handler({ requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify({ data: JSON.stringify(s), floor: 60, created: 1, dv: 'd1', claim: 1 }) }); assert.ok(r.statusCode === 200); return T.heroes.get(key(pidOf(sub))); };
  at('2027-03-06T12:00:00Z'); hero('a', 'Anna'); hero('b', 'Bert'); hero('c', 'Cheat'); hero('d', 'Banned', { ban: { N: '1' } });
  let h = await put('a', sv({ cx: 5000, off: off([['d2', 90, 0, 1], ['h0', 100, 1, 0]]) })); ok(+h['os2027-03'].N === L.offPts(['d2', 90, 0, 1]) + L.offPts(['h0', 100, 1, 0]) && JSON.parse(h.hf.S).kx === 5000, 'the entry is scored on the server, cooking XP is kept');
  h = await put('a', sv({ cx: 5000, off: off([['h0', 10, 0, 0]]) })); ok(JSON.parse(h['oe2027-03'].S).e.length === 2, 'an older copy of the game does not lower it');
  h = await put('c', sv({ cx: 1, off: off([['long', 100, 1, 3], ['zz', 100], ['__proto__', 1, 1], null, 5]) })); ok(!h['os2027-03'], 'unknown dishes and dishes above the cooking level are dropped');
  h = await put('b', sv({ cx: 1e6, off: off([...Array(4).fill(['d3', 900, 1, 99]), ['d2', 100, 0, 0], ['h2', 100, 0, 0], ['m2', 100, 0, 0], ['x2', 100, 0, 0], ['l2', 100, 0, 0]]) })); const e = JSON.parse(h['oe2027-03'].S).e; ok(e.length === 5 && new Set(e.map(x => x[0])).size === 5 && e[0][1] === 100 && e[0][3] === 3, 'five different dishes at most, numbers capped');
  await put('d', sv({ cx: 5000, off: off([['d2', 90, 0, 1]]) }));
  for (const bad of [null, 5, 'x', [], { off: 5 }, { off: { '2027-03': { e: 'x' } } }]) await put('a', sv(bad)); await put('a', sv({ cx: 5000 })); ok(true, 'broken cooking data does not break a save');
  at('2027-03-16T12:00:00Z'); h = await put('b', sv({ cx: 1e6, x: 5000, cup: { '2027-03': { e: [['cis7', 40, 28]] } }, off: off([['long', 100, 1, 3]]) })); ok(h['fs2027-03'] && +h['os2027-03'].N === e.reduce((a, x) => a + L.offPts(x), 0), 'during Marlow’s Cup only the Cup is taken');
  let j = JSON.parse((await Lm('hof.js').handler()).body); const c = j.cook.offs['2027-03']; ok(c.n === 2 && c.top[0].name === 'Bert' && c.top[1].name === 'Anna' && j.cook.lv[0].v === 30 && j.fish.cups['2027-03'].n === 1, 'the table, the cooking board, and the Cup still there'); ok(!j.hc.cook.lv.length && !Object.keys(j.hc.cook.offs).length, 'Hardcore has its own');
  Date.now = real; console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
