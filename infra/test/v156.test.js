// NODE_PATH=infra/test/mock node infra/test/v156.test.js
// v156 dev-tools audit fixes (John, 1 Dec 2026: "ok fix it"):
//  A. PUT /hero can no longer claim a floor the save check never trusted (it opened NP+ and raised trade/boss caps).
//  B. Erase progress keeps the save check's history, so an edited upload after it is still measured.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves', SAVECHECK: 'on' });
delete process.env.CHAT;
const L = (p, env) => { const keep = {}; for (const k in env) { keep[k] = process.env[k]; process.env[k] = env[k]; } const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; const m = require(f); Object.assign(process.env, keep); return m; };
const SC = require('../lambda/savecheck');
const T = global.__DDB, sub = 'user-1', pidOf = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16);
const key = (t, o) => JSON.stringify(Object.keys(o).sort().map(n => [n, o[n]]));
const saveRow = u => T.saves && T.saves.get(key('saves', { userId: { S: u } }));
const heroRow = u => T.heroes && T.heroes.get(key('heroes', { pid: { S: pidOf(u) } }));
const ev = (method, body, q, routeKey, who) => ({ routeKey, requestContext: { http: { method }, authorizer: { jwt: { claims: { sub: who || sub } } } }, body: body && JSON.stringify(body), queryStringParameters: q || null });
let now = Date.parse('2026-12-02T12:00:00Z'); Date.now = () => now;

(async () => {
  // ---------- A. hero floor ----------
  const heroes = L('heroes.js', { TABLE: 'heroes' });
  const pub = async (floor, q, who) => { const r = await heroes.handler(ev('PUT', { name: 'Tester', cls: 'mage', side: 'unsworn', level: 300, floor }, q, 'PUT /hero', who)); assert.equal(r.statusCode, 200, r.body); return +heroRow((who || sub) + (q && q.hc ? '#hc' : '')).fl.N; };
  assert.equal(await pub(401), 40, 'no trusted save yet: at most floor 40');
  assert.equal(await pub(12), 12, 'a low floor is kept as sent');
  console.log('ok  a hero with no trusted save cannot claim more than floor 40');

  // an honest player syncs up to floor 120 (NP+0)
  const save = L('save.js');
  let s = { gold: 1e6, hxp: 5e6, maxFloorEver: 120, wbTok: 0, created: 1, np: 0, stats: { goldEarned: 1e9, playTime: 3600 }, bag: [], reno: {}, curios: {} };
  const put = async (sv, extra, q) => (await save.handler(ev('PUT', Object.assign({ data: JSON.stringify(sv), floor: sv.maxFloorEver, created: sv.created, dv: 'devA' }, extra), q))).statusCode;
  const step = () => { now += 75e3; const g = 50 * SC.foeGold(120) * 75; s = JSON.parse(JSON.stringify(s)); s.gold += g; s.stats.goldEarned += g; s.stats.playTime += 75; };
  assert.equal(await put(s, { claim: 1 }), 200);
  for (let i = 0; i < 35; i++) { step(); assert.equal(await put(s), 200, 'honest ' + i); }
  assert.equal(await pub(401), 120, 'console claim of floor 401 capped at the trusted 120');
  assert.equal(await pub(118), 118, 'a lower floor than trusted is fine');
  assert.equal(await pub(120), 120);
  console.log('ok  PUT /hero with floor 401 is capped at the trusted floor 120');

  // NP+ needs floor 151 before 4 Dec: the faked floor no longer opens it
  T.wallets = T.wallets || new Map();
  const np = L('np.js', { TABLE: 'trade' });
  let r = await np.handler(ev('POST', {}, null, 'POST /np'));
  assert.equal(r.statusCode, 400); assert.equal(JSON.parse(r.body).error, 'floor');
  console.log('ok  NP+ stays shut for a hero that only claimed floor 401');
  // a real floor 151 clear: the save reaches 151, then the hero row, then NP+ opens
  step(); s.maxFloorEver = 151; assert.equal(await put(s), 200);
  assert.equal(await pub(151), 151);
  r = await np.handler(ev('POST', {}, null, 'POST /np')); assert.equal(r.statusCode, 200, r.body); assert.equal(JSON.parse(r.body).np, 1);
  console.log('ok  a real floor 151 save, then the hero row, opens NP+1');

  // a save the check holds never raises the trusted floor (log mode too)
  const save2 = L('save.js', { SAVECHECK: 'log' });
  step(); const held = JSON.parse(JSON.stringify(s)); held.maxFloorEver = 400;
  assert.equal((await save2.handler(ev('PUT', { data: JSON.stringify(held), floor: 400, created: 1, dv: 'devA' }))).statusCode, 200, 'log mode keeps it');
  assert.equal(await pub(400), 151, 'held save did not move the trusted floor');
  console.log('ok  a held save (log mode) does not raise the hero floor');

  // Hardcore reads its own save row; without SAVES nothing changes; a saves-table error keeps the row's floor
  assert.equal(await pub(90, { hc: '1' }), 40, 'Hardcore hero with no Hardcore save: 40');
  const old = L('heroes.js', { TABLE: 'heroes', SAVES: '' });
  assert.equal((await old.handler(ev('PUT', { name: 'Other', cls: 'tank', floor: 401 }, null, 'PUT /hero', 'user-2'))).statusCode, 200);
  assert.equal(+heroRow('user-2').fl.N, 401, 'SAVES unset: old behaviour');
  console.log('ok  Hardcore uses its own trusted save; without SAVES the old rule stands');

  // ---------- B. Erase progress keeps the history ----------
  T.saves.clear(); T.trade.clear(); s = { gold: 1e6, hxp: 5e6, maxFloorEver: 120, wbTok: 0, created: 1, np: 0, stats: { goldEarned: 1e9, playTime: 3600 }, bag: [], reno: {}, curios: {} };
  assert.equal(await put(s, { claim: 1 }), 200);
  for (let i = 0; i < 35; i++) { step(); assert.equal(await put(s), 200); }
  const ck0 = saveRow(sub).ck.S;
  r = await save.handler(ev('DELETE')); assert.equal(r.statusCode, 200);
  const er = saveRow(sub);
  assert.ok(er && er.ck && er.ck.S === ck0, 'trusted history kept'); assert.ok(!er.data && !er.dv, 'game and device gone');
  assert.equal((await save.handler(ev('GET'))).statusCode, 404, 'no save to load after an erase');
  const copy = [...T.trade.values()].find(i => i.pk.S === 'snap#' + pidOf(sub) && i.sk.S[0] === 'b');
  assert.ok(copy && /Erase/.test(JSON.parse(copy.sum.S).why), 'erased game copied for an admin');
  assert.ok(/^b[\dT:-]{19}$/.test(copy.sk.S), 'admin restore accepts the copy name');
  console.log('ok  Erase progress removes the game but keeps the save check history and a copy');

  // the cheat: edited copy of the same game uploaded after the erase is held
  now += 60e3; const edited = JSON.parse(JSON.stringify(s)); edited.gold *= 1e6; edited.maxFloorEver = 400;
  assert.equal(await put(edited, { claim: 1 }), 409, 'edited upload after erase held');
  // a brand-new edited game (new created) is measured from zero: held too
  const fake = { gold: 1e30, hxp: 1e9, maxFloorEver: 400, wbTok: 0, created: 2, np: 0, stats: { goldEarned: 1e30, playTime: 60 }, bag: [], reno: {}, curios: {} };
  assert.equal(await put(fake, { claim: 1 }), 409, 'edited new game held');
  // an honest restart goes through
  const fresh = { gold: 20, hxp: 0, maxFloorEver: 1, wbTok: 0, created: 3, np: 0, stats: { goldEarned: 20, playTime: 30 }, bag: [], reno: {}, curios: {} };
  assert.equal(await put(fresh, { claim: 1 }), 200, 'honest restart accepted');
  console.log('ok  after an erase, edited uploads are held and an honest new game is accepted');

  // Hardcore start over: rst stamp, run record gone, history kept
  const hk = { userId: { S: sub + '#hc' } };
  T.saves.set(key('saves', hk), Object.assign({}, hk, { data: { S: '{"hc":{}}' }, updated: { N: '1' }, hcd: { S: '{}' }, ck: { S: ck0 }, dv: { S: 'devA' } }));
  r = await save.handler(ev('DELETE', null, { hc: '1' })); assert.equal(r.statusCode, 200);
  const hr = saveRow(sub + '#hc'); assert.ok(hr.rst && hr.ck && !hr.hcd && !hr.dv && hr.data.S === '', 'Hardcore start over keeps ck only');
  console.log('ok  Hardcore start over keeps the save check history, drops the run');
  console.log('all v156 tests passed');
})().catch(e => { console.error(e); process.exit(1); });
