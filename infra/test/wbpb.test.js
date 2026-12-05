// NODE_PATH=infra/test/mock node infra/test/wbpb.test.js
// v164 world boss personal best (John, 5 Dec 2026, Kyvia's idea): each hero's best single assault ever is kept on row
// w='pb' and shown on the weekly board, so moving up an NP+ tier (weaker assaults) never wipes the record. The shared
// bar, weekly rank, Sigils and loot stay on this weekend's best 12 assaults.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
let mock = true; try { require.resolve('@aws-sdk/client-dynamodb'); } catch (e) { mock = false; }
if (!mock) { console.log('(skipped: run with NODE_PATH=infra/test/mock)'); process.exit(0); }
global.__DDB = {}; global.__KEYS = { heroes: ['pid'], boss: ['w', 's'], wallets: ['userId'] };
Object.assign(process.env, { BOSS: 'boss', HEROES: 'heroes', WALLETS: 'wallets' }); delete process.env.TRADE;
const wb = require(path.join(__dirname, '../lambda/worldboss.js'));
const pid = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const ev = (sub, rk, body, hc) => ({ routeKey: rk, queryStringParameters: hc ? { hc: '1' } : {}, requestContext: { authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify(body || {}) });
const hero = (sub, name, fl) => global.__DDB.heroes = (global.__DDB.heroes || new Map()).set(JSON.stringify([['pid', { S: pid(sub) }]]), { pid: { S: pid(sub) }, name: { S: name }, cls: { S: 'rogue' }, fl: { N: String(fl) } });
const realNow = Date.now; let t = 0; const at = iso => { t = Date.parse(iso); Date.now = () => t; }, later = () => { t += 16 * 6e4; };
(async () => {
  hero('kyv', 'Kyv', 300); hero('bob', 'Bob', 300);
  const hit = async (sub, score) => { later(); return JSON.parse((await wb.handler(ev(sub, 'POST /boss/hit', { score }))).body); };
  const get = async sub => JSON.parse((await wb.handler(ev(sub, 'GET /boss'))).body);
  at('2026-11-27T12:00:00Z');
  let r = await hit('kyv', 9e9); assert.equal(r.pb, 9e9, 'first assault sets the personal best');
  r = await hit('kyv', 4e9); assert.ok(!('pb' in r), 'a weaker assault leaves it alone');
  await hit('bob', 2e9);
  let g = await get('kyv');
  assert.equal(g.me.pb, 9e9, 'GET me.pb'); assert.equal(g.me.score, 13e9, 'weekly score is still the best-12 sum');
  assert.equal(g.top.find(x => x.name === 'Kyv').pb, 9e9, 'top row carries pb'); assert.equal(g.top.find(x => x.name === 'Bob').pb, 2e9);
  assert.equal(g.total, 15e9, 'shared bar is real damage only');
  console.log('ok  personal best set on the first assault, kept over a weaker one');
  // Next weekend Kyv moved up an NP+ tier: her assaults are weaker. Her record stays; the weekly board starts fresh.
  at('2026-12-04T12:00:00Z');
  await hit('kyv', 1e9); g = await get('kyv');
  assert.equal(g.me.score, 1e9, 'new weekend: only this weekend counts for rank'); assert.equal(g.me.pb, 9e9, 'personal best survives the new weekend');
  assert.equal(g.top[0].pb, 9e9);
  await hit('kyv', 12e9); g = await get('kyv'); assert.equal(g.me.pb, 12e9, 'a bigger assault raises it');
  console.log('ok  personal best carries across weekends and only goes up');
  g = await get('nobody'); assert.equal(g.me.pb, 0, 'a hero who never fought has pb 0');
  // The capped score is what counts (server ceiling), never the raw number the client sent.
  hero('low', 'Low', 1); await hit('low', 1e15); const lp = (await get('low')).me.pb; assert.ok(lp > 0 && lp < 1e9, 'pb uses the capped score: ' + lp);
  // Hardcore heroes keep their own record.
  global.__DDB.heroes.set(JSON.stringify([['pid', { S: pid('kyv#hc') }]]), { pid: { S: pid('kyv#hc') }, name: { S: 'KyvHC' }, cls: { S: 'mage' }, fl: { N: '300' }, hc: { N: '1' } });
  later(); await wb.handler(ev('kyv', 'POST /boss/hit', { score: 3e9 }, true));
  const gh = JSON.parse((await wb.handler(ev('kyv', 'GET /boss', null, true))).body); assert.equal(gh.me.pb, 3e9, 'Hardcore hero has its own pb');
  assert.equal((await get('kyv')).me.pb, 12e9, 'Normal hero pb unchanged');
  console.log('ok  capped score, Hardcore kept apart');
  Date.now = realNow;
})().catch(e => { console.error(e); process.exit(1); });
