// NODE_PATH=infra/test/mock node infra/test/dcstore.test.js
// Discord store (dcstore.js): purchases inside Discord are credited once, to the linked hero only, packs are consumed,
// and a Discord membership survives the website's store sync.
const assert = require('assert'), path = require('path');
global.__DDB = {}; global.__KEYS = { trade: ['pk', 'sk'], wallets: ['userId'], heroes: ['pid'] };
Object.assign(process.env, { TABLE: 'trade', WALLETS: 'wallets', HEROES: 'heroes', DC_ID: '1575635134277886114', DC_BOT: 'bot-token' });
const D = require('@aws-sdk/client-dynamodb'), db = new D.DynamoDBClient({}), T = global.__DDB;
const SUB = 'aaaaaaaa-0000-0000-0000-000000000001', DID = '123456789012345678';
const SKUS = [{ id: 's500', name: '500 Sigils' }, { id: 's1100', name: '1100 Sigils' }, { id: 's6500', name: '6,500 Sigils' }, { id: 'sst', name: 'Starter pack' },
  { id: 'ssub', name: 'Lanternholder' }, { id: 'sodd', name: '999 Sigils' }];
let ents = [], consumed = [], me = DID, down = false;
global.fetch = async (url, o) => {
  const u = String(url), h = (o && o.headers) || {};
  const j = (st, b) => ({ ok: st < 300, status: st, json: async () => b });
  if (u.endsWith('/users/@me')) return h.Authorization === 'Bearer good-token-1' ? j(200, { id: me, username: 'x' }) : j(401, {});
  assert.equal(h.Authorization, 'Bot bot-token', 'store calls use the bot token');
  if (down) return j(500, {});
  if (/\/skus$/.test(u)) return j(200, SKUS);
  if (/\/entitlements\?/.test(u)) { assert.ok(u.includes('user_id=' + DID)); return j(200, ents.filter(e => !e.deleted)); }
  const m = u.match(/\/entitlements\/(\w+)\/consume$/); if (m) { consumed.push(m[1]); ents.find(e => e.id === m[1]).consumed = true; return { ok: true, status: 204, json: async () => null }; }
  throw new Error('unexpected ' + u);
};
const H = require(path.join(__dirname, '../lambda/dcstore.js'));
const call = (body, sub = SUB) => H.handler({ routeKey: 'POST /discord/claim', body: JSON.stringify(body), requestContext: { authorizer: { jwt: { claims: { sub } } } } })
  .then(r => Object.assign({ code: r.statusCode }, JSON.parse(r.body)));
const wal = () => { const w = T.wallets.get(JSON.stringify([['userId', { S: SUB }]])); return w; };
const ent = (id, sku, o) => Object.assign({ id, sku_id: sku, user_id: DID, type: 1, consumed: false, deleted: false }, o);
(async () => {
  assert.equal(H.kindOf('500 Sigils').n, 500); assert.equal(H.kindOf('6,500 Sigils').n, 6500); assert.equal(H.kindOf('999 Sigils'), null); assert.equal(H.kindOf('Lanternholder').k, 'sub');
  console.log('ok  SKUs are read by name; only the website\'s pack sizes count');
  await db.send(new D.PutItemCommand({ TableName: 'trade', Item: { pk: { S: 'dc#' + DID }, sk: { S: 'link' }, u: { S: SUB } } }));
  assert.equal((await call({ token: 'bad-token-12' })).code, 401);
  assert.equal((await call({ token: 'good-token-1' }, 'bbbbbbbb-0000-0000-0000-000000000002')).error, 'link');
  console.log('ok  a bad Discord token, or a Discord account linked to another hero, gets nothing');

  ents = [ent('e1', 's500'), ent('e9', 'sodd')];
  let r = await call({ token: 'good-token-1' });
  assert.equal(r.code, 200); assert.equal(r.added, 750); assert.equal(r.bonus, 250); assert.equal(r.bal, 100 + 750);
  assert.deepEqual(consumed, ['e1']); assert.ok(T.trade.has(JSON.stringify([['pk', { S: 'dcent#e1' }], ['sk', { S: '-' }]])));
  assert.ok(+T.wallets.get(JSON.stringify([['userId', { S: '#surge' }]])).until.N > Date.now());
  console.log('ok  first pack: 500 + 50% first-purchase bonus, consumed, Lantern Surge lit; unknown SKUs ignored');
  r = await call({ token: 'good-token-1' }); assert.equal(r.added, 0); assert.equal(r.bal, 850);
  console.log('ok  claiming again credits nothing');

  // consume failed last time: the pack is credited once, consumed on the next claim
  ents.push(ent('e2', 's1100')); down = false;
  const realFetch = global.fetch; let failConsume = true;
  global.fetch = async (u, o) => { if (failConsume && /consume$/.test(u)) return { ok: false, status: 500, json: async () => ({}) }; return realFetch(u, o); };
  r = await call({ token: 'good-token-1' }); assert.equal(r.added, 1100); assert.equal(r.bonus, 0); assert.ok(!ents[2].consumed);
  failConsume = false; r = await call({ token: 'good-token-1' }); assert.equal(r.added, 0); assert.ok(ents[2].consumed); assert.equal(wal().bal.N, String(850 + 1100));
  global.fetch = realFetch;
  console.log('ok  a failed consume is retried later without a second credit; the bonus is once only');

  // two claims at the same moment from two devices: one credit
  ents.push(ent('e3', 's6500'));
  const [a, b] = await Promise.all([call({ token: 'good-token-1' }), call({ token: 'good-token-1' })]);
  assert.equal(a.added + b.added, 6500); assert.equal(wal().bal.N, String(1950 + 6500));
  console.log('ok  two devices claiming together: credited once');

  // Starter pack: Sigils, the Scout outfit, 7 days of the pass; a second Starter (bought on the website first) still pays its Sigils
  ents.push(ent('e4', 'sst'));
  r = await call({ token: 'good-token-1' }); assert.equal(r.added, 300); assert.ok(wal().own.SS.includes('k.scout')); assert.ok(+wal().pass.N > Date.now() + 6 * 864e5); assert.ok(!consumed.includes('e4'));
  ents.push(ent('e5', 'sst')); const pass = wal().pass.N;
  r = await call({ token: 'good-token-1' }); assert.equal(r.added, 300); assert.equal(wal().pass.N, pass);
  console.log('ok  Starter pack once per account (a second one still lands its 300 Sigils); it is durable, not consumed');

  // membership: on while Discord keeps it, the website sync can't switch it off, and it lapses when the entitlement goes
  const now = Date.now();
  ents.push(ent('e6', 'ssub', { type: 8, starts_at: new Date(now - 864e5).toISOString(), ends_at: null }));
  r = await call({ token: 'good-token-1' }); assert.ok(r.sub > now + 2 * 864e5 && r.dsub === r.sub);
  await db.send(new D.UpdateItemCommand({ TableName: 'wallets', Key: { userId: { S: SUB } }, UpdateExpression: 'SET #s = :s', ExpressionAttributeNames: { '#s': 'sub' }, ExpressionAttributeValues: { ':s': { N: '0' } } }));
  const P = require(path.join(__dirname, '../lambda/profile.js'));
  assert.ok(P && P.handler, 'profile.js loads');
  ents[ents.length - 1].ends_at = new Date(now + 10 * 864e5).toISOString();
  r = await call({ token: 'good-token-1' }); assert.ok(Math.abs(r.sub - (now + 11 * 864e5)) < 5000);
  ents[ents.length - 1].deleted = true; r = await call({ token: 'good-token-1' }); assert.equal(r.dsub, 0); assert.ok(r.sub < now + 12 * 864e5);
  console.log('ok  membership: rolls while active, runs to the cancel date plus a day, stops renewing when Discord removes it (paid time is kept)');

  // a refunded (deleted) pack is never credited; Discord down = 502 and nothing changes
  ents.push(ent('e7', 's500', { deleted: true })); const bal = wal().bal.N;
  r = await call({ token: 'good-token-1' }); assert.equal(r.added, 0); assert.equal(wal().bal.N, bal);
  down = true; r = await call({ token: 'good-token-1' }); assert.equal(r.code, 502); assert.equal(wal().bal.N, bal); down = false;
  console.log('ok  refunded packs are skipped; Discord errors change nothing');
})().catch(e => { console.error(e); process.exit(1); });
