// NODE_PATH=infra/test/mock node infra/test/reanchor.test.js
// Hotfix 15 Dec 2026: in log mode one gold flag froze the reference for good (Kyvia from 10 Dec, Chipplin from 5 Dec),
// so the leaderboard floor, Hall of Fame and daily snapshots stopped. A save held for gold alone now re-anchors once the
// reference is 6 h old; other flags never do, and SAVECHECK=on still refuses.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
global.__DDB = {}; global.__KEYS = { saves: ['userId'], trade: ['pk', 'sk'], heroes: ['pid'], wallets: ['userId'] };
Object.assign(process.env, { TABLE: 'saves', TRADE: 'trade', HEROES: 'heroes', WALLETS: 'wallets', SAVES: 'saves' });
const L = p => { const f = path.join(__dirname, '../lambda', p); delete require.cache[require.resolve(f)]; return require(f); };
const SC = require('../lambda/savecheck');
const sub = 'user-1', pid = crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const ev = body => ({ routeKey: 'PUT /save', requestContext: { http: { method: 'PUT' }, authorizer: { jwt: { claims: { sub } } } }, body: JSON.stringify(body) });
const T = global.__DDB, row = () => T.saves.get(JSON.stringify([['userId', { S: sub }]])), lastPt = () => { const p = JSON.parse(row().ck.S).pts; return p[p.length - 1]; };
let now = Date.parse('2026-12-10T06:00:00Z'); Date.now = () => now;
let s = { gold: 1e6, hxp: 5e6, maxFloorEver: 120, wbTok: 0, created: 1, np: 0, stats: { goldEarned: 1e9, playTime: 3600 }, bag: [], reno: {}, curios: {} };
let save;
const put = async extra => (await save.handler(ev(Object.assign({ data: JSON.stringify(s), floor: s.maxFloorEver, created: 1, dv: 'devA' }, extra)))).statusCode;
const step = (sec = 75) => { now += sec * 1e3; const g = 50 * SC.foeGold(120) * sec; s = JSON.parse(JSON.stringify(s)); s.gold += g; s.stats.goldEarned += g; s.stats.playTime += sec; };
const heldAt = () => { const h = T.trade && T.trade.get(JSON.stringify([['pk', { S: 'heldidx' }], ['sk', { S: pid }]])); return h ? +h.at.N : 0; };
(async () => {
  process.env.SAVECHECK = 'log'; save = L('save.js');
  assert.equal(await put({ claim: 1 }), 200);
  for (let i = 0; i < 40; i++) { step(); assert.equal(await put(), 200); }
  // a windfall the check can't explain (the auto bounty), then normal play
  step(); s.gold += 1e15; const t0 = now; assert.equal(await put(), 200); assert.equal(heldAt(), now, 'held');
  const ref0 = lastPt().at; assert.ok(ref0 < t0, 'reference not moved by a fresh hold');
  step(); assert.equal(await put(), 200); assert.equal(heldAt(), now, 'still held: the windfall is still above the old reference');
  assert.equal(lastPt().at, ref0);
  console.log('ok  a gold hold keeps the old reference at first');
  for (let i = 0; i < 10; i++) { step(); await put(); }
  assert.ok(lastPt().at > ref0, 'reference moved after 10 min'); const h1 = heldAt();
  step(); assert.equal(await put(), 200); assert.equal(heldAt(), h1, 'next honest save is clean');
  assert.equal(lastPt().at, now);
  console.log('ok  after 10 min a gold-only hold re-anchors; the next honest save is clean again');
  // gold plus a floor jump never re-anchors, even with an old reference
  const ref1 = lastPt().at; now += 20 * 60e3; s.maxFloorEver = 99999; s.gold += 1e18; assert.equal(await put(), 200);
  assert.equal(heldAt(), now); assert.equal(lastPt().at, ref1, 'floor flag keeps the reference');
  console.log('ok  a floor flag never re-anchors');
  // 24 Dec: income jumps 20,000x (Kyvia after v175): holds re-anchor every 10 min and teach the check, so saves turn
  // clean again within a few hours instead of being held for good.
  s.maxFloorEver = 120; s.gold = 1; now += 3600e3; await put(); now += 3600e3; await put();
  let firstClean = 0; const start = now;
  for (let i = 0; i < 48 * 6 && !firstClean; i++) { now += 75e3; const g = 50 * 2e4 * SC.foeGold(120) * 75; s = JSON.parse(JSON.stringify(s)); s.gold += g; s.stats.goldEarned += g; s.stats.playTime += 75; const h0 = heldAt(); await put(); if (heldAt() === h0 && i > 0) firstClean = now; }
  assert.ok(firstClean, 'saves turn clean again'); console.log('ok  a 20,000x income jump is learnt; clean again after ' + Math.round((firstClean - start) / 60e3) + ' min');
  // SAVECHECK=on: still refused
  process.env.SAVECHECK = 'on'; save = L('save.js'); s.maxFloorEver = 120;
  step(); s.gold += 1e18; assert.equal(await put(), 409);
  console.log('ok  SAVECHECK=on still refuses');
  console.log('all reanchor tests passed');
})().catch(e => { console.error(e); process.exit(1); });
