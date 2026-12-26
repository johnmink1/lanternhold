// NODE_PATH=infra/test/mock node infra/test/ring.refund.test.js
// The PvP overhaul refund: every Laurel spent on Ring kits and Mastery comes back once, kits of lost hires included.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { arena: ['pid'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { ARENA: 'arena', HEROES: 'heroes', WALLETS: 'wallets' });
const D = require('@aws-sdk/client-dynamodb'), ring = require(path.join(__dirname, '../ring/index.js')), R = ring._test, T = global.__DDB;
const pid = crypto.createHash('sha256').update('lh:a').digest('hex').slice(0, 16), key = JSON.stringify([['pid', { S: pid }]]);
const db = new D.DynamoDBClient({}), send = c => db.send(c), row = () => T.arena.get(key), ll = () => +row().ll.N;
const call = async (routeKey, body) => { const r = await ring.handler({ routeKey, requestContext: { authorizer: { jwt: { claims: { sub: 'a' } } } }, body: JSON.stringify(body || {}) }); assert.equal(r.statusCode, 200, routeKey + ' ' + r.body); return JSON.parse(r.body); };
const lineup = b => call('PUT /arena', { tl: [{ id: 'moss', n: 'Moss', c: 'healer' }, { id: 'you' }, { id: b, n: 'Mirela', c: 'rogue' }] });
(async () => {
  const START = 100000;
  T.heroes = new Map([[key, { pid: { S: pid }, name: { S: 'Test' }, cls: { S: 'tank' }, lv: { N: '9' } }]]);
  T.arena = new Map([[key, { pid: { S: pid }, n: { S: 'Test' }, c: { S: 'tank' }, sd: { S: 'x' }, pk: { N: '1700' }, tp: { N: '1400' }, ll: { N: '' + START } }]]);
  // spend through the real routes: hero kit to 15, two Mastery ranks, a story companion and a hire, one Ring skill
  await lineup('nblntfk');
  for (let p = 0; p < 5; p++) for (let i = 0; i < 15; i++) await call('POST /arena/kit', { p });
  await call('POST /arena/kit', { p: 'm' }); await call('POST /arena/kit', { p: 'm' });
  for (let p = 0; p < 3; p++) for (let i = 0; i < 10; i++) await call('POST /arena/kit', { cid: 'nblntfk', p });
  for (let i = 0; i < 4; i++) await call('POST /arena/kit', { cid: 'moss', p: 1 });
  const kits = START - ll();
  await call('POST /arena/skill', { id: 'bulwark' }); const skill = START - ll() - kits;
  await lineup('nother1'); // the hire is gone (New Playthrough); their kit stays on the row
  const v = R.refundOf(R.row0(row()));
  assert.equal(v.all, kits); assert.equal(v.hero, 20250); assert.equal(v.mastery, 1000); assert.equal(v.team, 3900 + 280);
  console.log('ok  the refund equals what was spent (' + kits + '), a lost hire’s 3,900 included');
  const stale = JSON.parse(JSON.stringify(row())), before = ll();
  const got = await R.refund(send, 'arena', stale);
  assert.equal(+got.ll.N, before + kits); assert.equal(ll(), START - skill);
  assert.equal(row().k.S, '0.0.0.0.0'); assert.ok(!row().ck && !row().ms); assert.equal(JSON.parse(row().sk.S).bulwark, 1);
  assert.equal(row().pk.N, '1700'); assert.ok(row().tl);
  console.log('ok  paid, old kit cleared; Ring skills, rating and lineup stay');
  assert.equal(await R.refund(send, 'arena', stale), null); assert.equal(await R.refund(send, 'arena', row()), null); assert.equal(ll(), START - skill);
  console.log('ok  never pays twice, even from two devices at once');
  // a kit bought between the read and the write: nothing is paid until the next load reads it again
  T.arena.set(key, { pid: { S: pid }, n: { S: 'Test' }, c: { S: 'tank' }, sd: { S: 'x' }, ll: { N: '500' }, k: { S: '1.0.0.0.0' } });
  const old = JSON.parse(JSON.stringify(row())); await call('POST /arena/kit', { p: 1 });
  assert.equal(await R.refund(send, 'arena', old), null); assert.equal(ll(), 440);
  assert.ok(await R.refund(send, 'arena', row())); assert.equal(ll(), 560);
  console.log('ok  a purchase at the same moment is not lost');
  // a hero who never bought anything
  T.arena.set(key, { pid: { S: pid }, n: { S: 'New' }, c: { S: 'mage' }, sd: { S: 'x' } });
  await R.refund(send, 'arena', row()); assert.equal(ll(), 0); console.log('ok  nothing spent, nothing paid');
})().catch(e => { console.error(e); process.exit(1); });
