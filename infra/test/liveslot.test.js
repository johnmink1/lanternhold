// NODE_PATH=infra/test/mock node infra/test/liveslot.test.js
// One slot live per account (John, 30 Nov 2026): Normal and Hardcore never save live at the same time.
const assert = require('assert'), path = require('path');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', SAVECHECK: 'off' }); delete process.env.TRADE; delete process.env.HEROES;
const save = require(path.join(__dirname, '../lambda/save.js'));
const ev = (method, body, q) => ({ requestContext: { http: { method }, authorizer: { jwt: { claims: { sub: 'user-1' } } } }, body: body && JSON.stringify(body), queryStringParameters: q });
const mk = hc => JSON.stringify(Object.assign({ gold: 1, maxFloorEver: 5, created: 1, stats: { playTime: 60 }, hero: { name: 'A' } }, hc ? { hc: { n: 0 } } : {}));
const put = async (hc, dv, claim) => { const r = await save.handler(ev('PUT', { data: mk(hc), floor: 5, created: 1, dv, claim: claim ? 1 : 0 }, hc ? { hc: '1' } : undefined)); return [r.statusCode, JSON.parse(r.body).error]; };
const peek = async hc => JSON.parse((await save.handler(ev('GET', null, Object.assign({ peek: '1' }, hc ? { hc: '1' } : {})))).body);
(async () => {
  assert.deepEqual(await put(false, 'phone', true), [200, undefined], 'phone opens Normal');
  assert.deepEqual(await put(false, 'phone'), [200, undefined], 'phone keeps saving Normal');
  assert.deepEqual(await put(true, 'pc', true), [200, undefined], 'pc opens Hardcore');
  assert.equal((await peek(false)).ls, 'h', 'Normal peek sees Hardcore is live'); assert.equal((await peek(true)).ls, 'h');
  assert.deepEqual(await put(false, 'phone'), [409, 'moved'], 'phone Normal pauses');
  { const x = await put(true, 'pc'); assert.deepEqual(x, [200, undefined], 'pc keeps saving Hardcore ' + x); }
  assert.deepEqual(await put(false, 'phone', true), [200, undefined], 'Play here on the phone');
  assert.deepEqual(await put(true, 'pc'), [409, 'moved'], 'pc Hardcore pauses');
  assert.deepEqual(await put(false, 'phone'), [200, undefined]);
  console.log('ok  one slot live per account: the other slot pauses until Play here');
  // same device switching slots: the switch claims, so it just works both ways
  assert.deepEqual(await put(true, 'phone', true), [200, undefined]); assert.deepEqual(await put(true, 'phone'), [200, undefined]);
  assert.deepEqual(await put(false, 'phone', true), [200, undefined]); assert.deepEqual(await put(false, 'phone'), [200, undefined]);
  console.log('ok  one device switching slots keeps saving');
  // an old game with no device id is untouched by the slot rule (it already can't overwrite a save with a device)
  console.log('all live slot tests passed');
})().catch(e => { console.error(e); process.exit(1); });
