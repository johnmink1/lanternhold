// NODE_PATH=infra/test/mock node infra/test/fishcup.test.js
// v209: save.js copies fishing records and the Marlow's Cup entry to the hero row, hof.js ranks them.
const assert = require('assert'), crypto = require('crypto'), path = require('path'), fs = require('fs');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves', POOL: 'pool', SAVECHECK: 'log' });
const Lm = p => { const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; return require(f); };
const L = require('../../lanternhold/core.js'), FC = Lm('fishcup.js'), pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16), key = pid => JSON.stringify([['pid', { S: pid }]]);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ' + m); };
const real = Date.now, at = t => { Date.now = () => Date.parse(t); };
(async () => {
  ok(fs.readFileSync(path.join(__dirname, '../lambda/fishdata.js'), 'utf8') === require('../tools/fishdata.js')(), 'the server fish table matches the game');
  const es = L.FISH.flatMap(f => [f.a, (f.a + f.b) / 2, f.b].map(x => [f.id, Math.round(x * 10) / 10, 0.01])); ok(es.every(e => FC.pts(e) === L.cupPts(e)), 'same points as the game for every fish');
  let x = 0; for (let i = 1; i <= 60; i++) { assert.ok(FC.level(x) === i); x += L.fishNeed(i); } n++;
  for (const t of ['2027-01-14T23:59:59Z', '2027-01-15T00:00:00Z', '2027-01-21T23:59:59Z']) ok((FC.open(Date.parse(t)) !== '') === L.cupAt(Date.parse(t)).live, 'open when the game says so: ' + t);
  ok(FC.open(Date.parse('2027-01-22T00:59:00Z')) === '2027-01' && FC.open(Date.parse('2027-01-22T01:00:00Z')) === '', 'late syncs count for an hour');
  const T = global.__DDB; T.heroes = new Map();
  const hero = (sub, name, extra) => T.heroes.set(key(pidOf(sub)), Object.assign({ pid: { S: pidOf(sub) }, u: { S: sub }, name: { S: name }, cls: { S: 'mage' }, seen: { N: String(Date.now()) } }, extra));
  const sv = (fish, pt) => ({ gold: 1, hxp: 5e4, maxFloorEver: 60, created: 1, np: 0, stats: { playTime: pt || 10 }, bag: [], reno: {}, curios: {}, fish });
  const put = async (sub, s) => { const r = await Lm('save.js').handler({ requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify({ data: JSON.stringify(s), floor: 60, created: 1, dv: 'd1', claim: 1 }) }); assert.ok(r.statusCode === 200); return T.heroes.get(key(pidOf(sub))); };
  at('2027-01-16T12:00:00Z'); hero('a', 'Anna'); hero('b', 'Bert'); hero('c', 'Cheat'); hero('d', 'Banned', { ban: { N: '1' } });
  const cup = e => ({ '2027-01': { e } });
  let h = await put('a', sv({ x: 5000, log: { cis7: [1, 40, 28], cis0: [9, 5, 0.04] }, cup: cup([['cis7', 40, 28], ['cis0', 5, 0.04]]) }));
  ok(+h['fs2027-01'].N === L.cupPts(['cis7', 40]) + L.cupPts(['cis0', 5]), 'the entry is scored on the server'); let hf = JSON.parse(h.hf.S); ok(hf.fx === 5000 && hf.fk === 2 && hf.fw[0] === 'cis7', 'records: fishing XP, kinds, heaviest fish');
  h = await put('a', sv({ x: 5000, cup: cup([['cis0', 5, 0.04]]) })); ok(JSON.parse(h['fe2027-01'].S).e.length === 2, 'an older copy of the game does not lower it');
  h = await put('c', sv({ x: 10, log: { tid7: [1, 999, 9e9] }, cup: cup([['tid7', 120, 500], ['cis7', 400, 1], ['cis7', 48, 9e9], ['__proto__', 1, 1], null, 5]) })); ok(!h['fs2027-01'] && !JSON.parse(h.hf.S).fw, 'fish that cannot exist, or from a pool above the fishing level, are dropped');
  await put('b', sv({ x: 99999, cup: cup(Array(9).fill(['mos7', 46, 50])) })); h = T.heroes.get(key(pidOf('b'))); ok(JSON.parse(h['fe2027-01'].S).e.length === 5, 'five fish at most');
  for (const bad of [null, 5, 'x', [], { cup: 5 }, { cup: { '2027-01': { e: 'x' } } }, { log: 7 }]) await put('a', sv(bad)); ok(true, 'broken fishing data does not break a save');
  await put('a', sv({ x: 5000, log: { cis7: [1, 40, 28] } }));
  at('2027-02-03T12:00:00Z'); h = await put('b', sv({ x: 99999, cup: cup([['mos7', 46, 50]]) })); ok(!h['fs2027-02'], 'nothing is taken between contests');
  let j = JSON.parse((await Lm('hof.js').handler()).body); const c = j.fish.cups['2027-01'];
  ok(c.n === 2 && c.top[0].name === 'Bert' && c.top[1].name === 'Anna' && c.v.length === 2, 'the table: best first, banned and empty left out'); ok(j.fish.lv[0].name === 'Bert' && j.fish.lv[0].v === L.fishLevel({ fish: { x: 99999 } }).lv && j.fish.big[0].name === 'Anna', 'fishing level and heaviest fish boards');
  ok(!j.hc.fish.lv.length && !Object.keys(j.hc.fish.cups).length, 'Hardcore has its own');
  at('2027-06-01T00:00:00Z'); j = JSON.parse((await Lm('hof.js').handler()).body); ok(!j.fish.lv.length && j.fish.cups['2027-01'].n === 2, 'past results stay when the players have been away');
  Date.now = real; console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
