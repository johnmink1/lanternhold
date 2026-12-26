// NODE_PATH=infra/test/mock node infra/test/ring.refund.test.js
// The PvP overhaul refund (v185): every Laurel spent on Ring kits and Mastery comes back once, kits of lost hires included.
const assert = require('assert'), path = require('path');
global.__DDB = {}; global.__KEYS = { arena: ['pid'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { ARENA: 'arena', HEROES: 'heroes', WALLETS: 'wallets' });
const D = require('@aws-sdk/client-dynamodb'), R = require(path.join(__dirname, '../ring/index.js'))._test, T = global.__DDB;
const pid = '0123456789abcdef', key = JSON.stringify([['pid', { S: pid }]]), db = new D.DynamoDBClient({}), send = c => db.send(c), row = () => T.arena.get(key), ll = () => +row().ll.N;
const put = o => { T.arena = new Map([[key, Object.assign({ pid: { S: pid }, n: { S: 'Test' }, c: { S: 'tank' }, sd: { S: 'x' } }, o)]]); };
const copy = x => JSON.parse(JSON.stringify(x));
(async () => {
  // full hero kit (5 x 15 ranks), two Mastery ranks, a full kit on a hire who is gone, four ranks on a story companion, a Ring skill
  put({ pk: { N: '1700' }, ll: { N: '100' }, k: { S: '15.15.15.15.15' }, ms: { N: '2' }, ck: { S: '{"nblntfk":"10.10.10","moss":"0.4.0"}' }, sk: { S: '{"bulwark":1}' }, tl: { S: '[{"id":"moss","n":"Moss","c":"healer"},{"id":"you"},{"id":"nother1","n":"Mirela","c":"rogue"}]' } });
  const v = R.refundOf(R.row0(row()));
  // the old prices, added up by hand: 60 + 30 a rank for the hero, 40 + 20 a rank for companions, 500 a Mastery rank
  const sum = (n, a, b) => { let t = 0; for (let i = 0; i < n; i++) t += a + b * i; return t; };
  assert.equal(v.hero, 5 * sum(15, 60, 30)); assert.equal(v.hero, 20250); assert.equal(v.mastery, 1000); assert.equal(v.team, 3 * sum(10, 40, 20) + sum(4, 40, 20)); assert.equal(v.all, 25430);
  console.log('ok  the refund equals what was spent (' + v.all + '), a lost hire’s 3,900 included');
  const stale = copy(row()), got = await R.refund(send, 'arena', stale);
  assert.equal(+got.ll.N, 25530); assert.equal(row().k.S, '0.0.0.0.0'); assert.ok(!row().ck && !row().ms);
  assert.equal(JSON.parse(row().sk.S).bulwark, 1); assert.equal(row().pk.N, '1700');
  assert.equal(JSON.parse(row().gi.S).length, 4); assert.deepEqual(JSON.parse(row().tm.S).map(e => e.you ? 'you' : e.c), ['healer', 'you', 'rogue']);
  console.log('ok  paid, old kit cleared, starter outfit given; Ring skills, rating and lineup stay');
  assert.equal(await R.refund(send, 'arena', stale), null); assert.equal(await R.refund(send, 'arena', row()), null); assert.equal(ll(), 25530);
  console.log('ok  never pays twice, even from two devices at once');
  // the kit changed between the read and the write (an old tab): nothing is paid until the next load reads it again
  put({ ll: { N: '440' }, k: { S: '1.0.0.0.0' } }); const old = copy(row()); row().k.S = '1.1.0.0.0';
  assert.equal(await R.refund(send, 'arena', old), null); assert.equal(ll(), 440); assert.ok(await R.refund(send, 'arena', row())); assert.equal(ll(), 560);
  console.log('ok  a purchase at the same moment is not lost');
  put({ c: { S: 'mage' } }); await R.refund(send, 'arena', row()); assert.equal(ll(), 0); console.log('ok  nothing spent, nothing paid');
})().catch(e => { console.error(e); process.exit(1); });
