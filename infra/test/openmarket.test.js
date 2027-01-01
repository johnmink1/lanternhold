// NODE_PATH=infra/test/mock node infra/test/openmarket.test.js
// One Market for all Riftfall tiers with a daily gold cap (John, 1 Jan 2027): who sees what, the cap, the off switch.
const assert = require('assert'), crypto = require('crypto');
{ const t0 = Date.now(); Date.now = () => t0; } // a fixed clock, so the caps are round numbers
Object.assign(process.env, { TABLE: 'trade', HEROES: 'heroes', SAVES: 'saves', TRADE: 'trade', WALLETS: 'wallets', BOSS: 'boss', TRUSTCHECK: 'on' });
global.__KEYS = { trade: ['pk', 'sk'], heroes: ['pid'], saves: ['userId'], wallets: ['userId'], boss: ['w', 's'] };
const D = require('@aws-sdk/client-dynamodb'), { dayCap } = require('../lambda/opencap'), db = new D.DynamoDBClient({});
const { handler } = require('../lambda/market'), np = require('../lambda/np');
const S = v => ({ S: String(v) }), N = v => ({ N: String(v) }), H = 36e5, now = Date.now(), pid = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16);
const ge = (h0, g0, h1, g1, tier) => [{ at: now - h0 * H, ge: g0, np: tier, cr: 1, g: 1e9, f: 200, pt: 1 }, { at: now - h1 * H, ge: g1, np: tier, cr: 1, g: 1e9, f: 200, pt: 2 }];
async function hero(sub, tier, pts, o = {}) {
  await db.send(new D.PutItemCommand({ TableName: 'heroes', Item: { pid: S(pid(sub)), u: S(sub), name: S(sub), fl: N(200), ...(tier && { np: N(tier), npAt: N(o.npAt || now - 50 * H) }) } }));
  if (pts) await db.send(new D.PutItemCommand({ TableName: 'saves', Item: { userId: S(sub), ck: S(JSON.stringify({ pts, h: {} })) } }));
}
const call = async (sub, rk, body, qs, groups) => { const r = await handler({ routeKey: rk, body: body && JSON.stringify(body), queryStringParameters: qs, requestContext: { authorizer: { jwt: { claims: { sub, 'cognito:groups': groups || '' } } } } }); return { code: r.statusCode, ...JSON.parse(r.body) }; };
const ring = t => ({ cls: 'mage', slot: 'ring', rar: 'epic', ilvl: 100, up: 0, t: t || undefined });
const list = (sub, t, price, qs) => call(sub, 'POST /market/list', { item: ring(t), price, name: 'Seller' }, qs);
const see = (sub, all = '1', o) => call(sub, 'GET /market', null, { cls: 'mage', ...(all && { all }), ...o }).then(r => r.listings.map(l => l.price).sort((a, b) => a - b));
const buy = (sub, id, t, qs) => call(sub, 'POST /market/buy', { id, cls: 'mage', t, name: 'Buyer' }, qs);
(async () => {
  // the cap itself
  assert.equal(dayCap({ pts: ge(48, 0, 0, 48000, 2) }, now, 2), 4000, '1,000 an hour for two days: 4 hours');
  assert.equal(dayCap({ pts: ge(1, 0, 0, 24000, 2) }, now, 2), 4000, 'one good hour counts as a day');
  assert.equal(dayCap({ pts: ge(240, 0, 200, 240000, 2) }, now, 2), 4000, 'time away counts');
  assert.equal(dayCap({ pts: [...ge(72, 0, 60, 1e15, 1), ...ge(30, 1e15, 0, 1e15 + 30000, 2)] }, now, 2), 4000, 'gold from before the Riftfall does not count');
  for (const x of [null, {}, { pts: [] }, { pts: ge(48, 0, 1, 48000, 1) }]) assert.equal(dayCap(x, now, 2), 0);
  assert.equal(dayCap({ pts: ge(48, 48000, 0, 0, 2) }, now, 2), 0); console.log('ok  the cap is 4 hours of income on this tier');

  await hero('zero', 0, ge(48, 0, 0, 48000, 0)); await hero('zero2', 0, ge(48, 0, 0, 48000, 0)); await hero('one', 1, ge(48, 0, 0, 48000, 1)); await hero('two', 2, ge(48, 0, 0, 48000, 2)); await hero('fresh', 2, null);
  const a = await list('two', 2, 3000), b = await list('two', 2, 1500), c = await list('two', 2, 4001), d = await list('zero', 0, 77); await list('fresh', 2, 5);
  assert.deepEqual([a.cap, d.cap], [4000, 0]);
  assert.deepEqual(await see('zero2'), [77, 1500, 3000], 'a first playthrough sees its own tier and priced-in later ones'); assert.deepEqual(await see('one'), [1500, 3000]);
  assert.deepEqual(await see('two'), [5, 1500, 3000, 4001], 'gear from an earlier tier is never shown'); assert.deepEqual(await see('zero2', ''), [77], 'an old game sees its own tier only');
  console.log('ok  gear goes down the tiers only, and only under the cap');
  assert.equal((await buy('two', d.id, 0)).error, 'tier'); assert.equal((await buy('zero2', c.id, 2)).error, 'cap'); assert.equal((await buy('zero2', a.id)).error, 'gone', 'no tier sent: own tier');
  assert.equal((await buy('zero2', a.id, 99)).error, 'tier');
  const ok = await buy('zero2', a.id, 2); assert.ok(ok.ok && ok.item.t === 2 && ok.price === 3000);
  assert.deepEqual(await see('one'), [], '1,500 no longer fits in the 1,000 left today'); assert.equal((await buy('one', b.id, 2)).error, 'cap', 'the cap is for the day, over all buyers');
  const mine = await call('two', 'GET /market', null, { mine: '1' }); assert.deepEqual([mine.open, mine.cap, mine.used, mine.listings.length], [true, 4000, 3000, 2]);
  const mail = (await db.send(new D.QueryCommand({ TableName: 'trade', KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': S('inbox#' + pid('two')) } }))).Items; assert.deepEqual(mail.map(m => +m.gold.S), [2850], 'the 5% fee stays');
  await hero('two2', 2, ge(48, 0, 0, 48000, 2)); assert.ok((await buy('two2', c.id, 2)).ok, 'the own tier has no limit'); assert.equal((await call('two', 'GET /market', null, { mine: '1' })).used, 3000);
  console.log('ok  daily total, fee and own-tier sales');
  // two buyers at once: the second finds the count changed
  await hero('race', 2, ge(48, 0, 0, 48000, 2)); const r1 = await list('race', 2, 2500), r2 = await list('race', 2, 2500), real = D.DynamoDBClient.prototype.send;
  D.DynamoDBClient.prototype.send = async function (cmd) { if (cmd.op !== 'tx' || !cmd.input.TransactItems.some(x => x.Put && /^mcap/.test(x.Put.Item.pk.S))) return real.call(this, cmd);
    D.DynamoDBClient.prototype.send = real; assert.ok((await buy('one', r2.id, 2)).ok); const snap = [...global.__DDB.trade];
    try { return await real.call(this, cmd); } catch (e) { global.__DDB.trade = new Map(snap); throw Object.assign(new Error(), { name: 'TransactionCanceledException', CancellationReasons: [{ Code: 'None' }, { Code: 'None' }, { Code: 'None' }, { Code: 'ConditionalCheckFailed' }] }); } };
  assert.equal((await buy('zero2', r1.id, 2)).error, 'busy'); D.DynamoDBClient.prototype.send = real; assert.equal((await buy('zero2', r1.id, 2)).error, 'cap'); console.log('ok  two buyers at once cannot pass the cap');
  // the 24 h lock, Hardcore, item level
  await hero('locked', 2, ge(48, 0, 0, 48000, 2), { npAt: now - H }); assert.equal((await list('locked', 2, 5)).error, 'lock'); assert.equal((await buy('locked', r1.id, 2)).error, 'lock');
  assert.deepEqual(await see('zero2', '1', { hc: '1' }), [], 'Hardcore is its own Market'); assert.equal((await buy('zero2', r1.id, 2, { hc: '1' })).error, 'gone');
  assert.equal((await call('zero', 'POST /market/list', { item: { ...ring(2), ilvl: 9999 }, price: 5, name: 'Seller' })).error, 'ilvl'); console.log('ok  the 24 h lock, Hardcore and item level rules hold');
  // off switch
  assert.equal((await call('zero', 'POST /market/list', { open: false })).code, 403); assert.ok((await call('boss', 'POST /market/list', { open: false }, null, '[admins]')).ok);
  const e = await list('two2', 2, 10); assert.deepEqual(await see('zero2'), [77]); assert.equal((await buy('zero2', e.id, 2)).error, 'tier'); assert.equal((await call('two', 'GET /market', null, { mine: '1' })).open, false);
  assert.ok((await call('boss', 'POST /market/list', { open: true }, null, '[admins]')).ok); assert.deepEqual(await see('zero2'), [10, 77]); console.log('ok  the off switch closes and reopens it');
  const cn = await call('two', 'POST /market/cancel', { id: b.id, cls: 'mage' }); assert.ok(cn.ok && cn.item.t === 2); console.log('ok  taking a listing down');
  // boss shards and Sigils: any other tier, both ways, one total with gear
  const use = (file, sub, rk, body, qs) => require('../lambda/' + file).handler({ routeKey: rk, body: body && JSON.stringify(body), queryStringParameters: qs, requestContext: { authorizer: { jwt: { claims: { sub } } } } }).then(r => ({ code: r.statusCode, ...JSON.parse(r.body) }));
  await hero('deep', 3, ge(48, 0, 0, 48000, 3)); await hero('deep2', 3, ge(48, 0, 0, 48000, 3)); await hero('newbie', 0, ge(48, 0, 0, 4800, 0)); await hero('pal', 0, ge(48, 0, 0, 48000, 0));
  const sh = (sub, price, qs) => use('loot', sub, 'POST /shards/list', { k: 1, n: 1, price, name: 'Seller' }, qs), shBuy = (sub, id, qs) => use('loot', sub, 'POST /shards/buy', { id, name: 'Buyer' }, qs);
  const big = await sh('newbie', 1e8), ok1 = await sh('newbie', 300), ok2 = await sh('newbie', 200);
  let v = await use('loot', 'deep', 'GET /shards'); assert.deepEqual([v.l.map(x => x.price).sort(), v.hid], [[200, 300], 1], 'the 9 Dec sale is not on offer to a later tier');
  v = await use('loot', 'pal', 'GET /shards'); assert.deepEqual([v.l.length, v.hid], [3, 0], 'the own tier sees all of it'); assert.equal((await shBuy('deep', big.id)).error, 'cap');
  assert.ok((await shBuy('deep', ok1.id)).ok); assert.equal((await shBuy('deep2', ok2.id)).error, 'cap', 'the day has 100 left'); v = await use('loot', 'newbie', 'GET /shards', null, { mine: '1' }); assert.deepEqual([v.cap, v.used, v.l.length], [400, 300, 2]);
  assert.ok((await shBuy('pal', big.id)).ok, 'no limit in the own tier'); console.log('ok  boss shards: capped for other tiers, free in the own tier');
  for (const u of ['newbie', 'deep', 'pal']) await db.send(new D.PutItemCommand({ TableName: 'wallets', Item: { userId: S(u), bal: N(1000), own: { SS: ['f.plain'] } } }));
  const sg = (sub, price) => use('exchange', sub, 'POST /sigils/list', { n: 10, price, name: 'Seller' }), sgBuy = (sub, id) => use('exchange', sub, 'POST /sigils/buy', { id, name: 'Buyer' });
  const s1 = await sg('newbie', 100), s2 = await sg('newbie', 50), s3 = await sg('newbie', 60); v = await use('exchange', 'deep', 'GET /sigils'); assert.equal(v.listings.length, 3);
  assert.ok((await sgBuy('deep', s2.id)).ok, '300 in shards and 50 in Sigils'); assert.equal((await sgBuy('deep', s1.id)).error, 'cap'); assert.equal((await sgBuy('deep', s3.id)).error, 'cap', 'one total for shards and Sigils');
  v = await use('exchange', 'newbie', 'GET /sigils'); assert.deepEqual([v.cap, v.used, v.mine.length], [400, 350, 2]); assert.ok((await sgBuy('pal', s1.id)).ok); console.log('ok  Sigils: the same daily total');
  // gold parked with a friend: the listing outlives a Riftfall, the old income does not
  await hero('rift', 1, ge(48, 0, 0, 48e6, 1)); const old = await sh('rift', 3e6); assert.ok((await use('loot', 'pal', 'GET /shards')).l.some(x => x.price === 3e6));
  await hero('rift', 2, ge(48, 0, 1, 48e6, 1)); assert.equal((await shBuy('pal', old.id)).error, 'cap'); await hero('rift', 2, ge(25, 48e6, 0, 48e6 + 25000, 2)); assert.equal((await shBuy('pal', old.id)).error, 'cap'); console.log('ok  a listing from before a Riftfall uses the new income');
  const hp = pid('newbie#hc'); await db.send(new D.PutItemCommand({ TableName: 'heroes', Item: { pid: S(hp), u: S('newbie'), hc: N(1), name: S('Hc') } })); await db.send(new D.PutItemCommand({ TableName: 'saves', Item: { userId: S('newbie#hc'), ck: S(JSON.stringify({ pts: ge(48, 0, 0, 96000, 0) })) } }));
  assert.equal((await use('loot', 'newbie', 'GET /shards', null, { mine: '1', hc: '1' })).cap, 8000, 'a Hardcore hero has their own income'); console.log('ok  Hardcore shards use the Hardcore save');
})().catch(e => { console.error(e); process.exit(1); });
