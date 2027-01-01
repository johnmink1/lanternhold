// NODE_PATH=infra/test/mock node infra/test/push.test.js
// Phone alerts (infra/lambda/push.js): encryption matches the RFC's own example, plans are cleaned, each alert goes out once.
const assert = require('assert'), crypto = require('crypto'), path = require('path');
try { require.resolve('@aws-sdk/client-dynamodb'); } catch (e) { console.log('(skipped: run with NODE_PATH=infra/test/mock)'); process.exit(0); }
global.__DDB = {}; global.__KEYS = { trade: ['pk', 'sk'] };
const jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
Object.assign(process.env, { TRADE: 'trade', VAPID: JSON.stringify({ x: jwk.x, y: jwk.y, d: jwk.d }) });
const P = require(path.join(__dirname, '../lambda/push.js')), un = s => Buffer.from(s, 'base64url');
const ev = (sub, body, o = {}) => ({ queryStringParameters: o.hc ? { hc: '1' } : undefined, requestContext: { http: { method: body ? 'POST' : 'GET' }, authorizer: sub ? { jwt: { claims: { sub } } } : undefined }, body: body && JSON.stringify(body) });
const call = async (...a) => { const r = await P.handler(ev(...a)); return Object.assign(JSON.parse(r.body), { code: r.statusCode }); };
const dev = ep => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const a = crypto.randomBytes(16); return { e, a, sub: { endpoint: ep, keys: { p256dh: e.getPublicKey('base64url'), auth: a.toString('base64url') } } }; };
// What a browser does with a push body.
function open(body, d) {
  const salt = body.subarray(0, 16), pub = body.subarray(21, 86), ct = body.subarray(86), k = (s, i, info, n) => Buffer.from(crypto.hkdfSync('sha256', i, s, info, n));
  const ikm = k(d.a, d.e.computeSecret(pub), Buffer.concat([Buffer.from('WebPush: info\0'), d.e.getPublicKey(), pub]), 32);
  const c = crypto.createDecipheriv('aes-128-gcm', k(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), k(salt, ikm, 'Content-Encoding: nonce\0', 12)); c.setAuthTag(ct.subarray(-16));
  const t = Buffer.concat([c.update(ct.subarray(0, -16)), c.final()]); assert.equal(t[t.length - 1], 2); return JSON.parse(t.subarray(0, -1));
}
const real = Date.now; let skew = 0; Date.now = () => real() + skew;
(async () => {
  // RFC 8291, section 5 / appendix A
  const got = P.seal('When I grow up, I want to be a watermelon', un('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'), un('BTBZMqHH6r4Tts7J_aSIgg'), un('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), un('DGv6ra1nlYgDCS1FRnbzlw'));
  assert.equal(got.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  console.log('ok  encryption matches the RFC 8291 example');
  const au = P.auth('https://web.push.apple.com/abc', Date.now()), [, h, b, s] = au.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/);
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + b), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, un(s))); assert.equal(JSON.parse(un(b)).aud, 'https://web.push.apple.com');
  console.log('ok  the sender signature checks out');
  for (const u of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/x', 'https://wns2-bl2p.notify.windows.com/w/?t=1', 'https://web.push.apple.com/Q']) assert.ok(P.goodEp(u), u);
  for (const u of ['http://fcm.googleapis.com/x', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/', 'https://169.254.169.254/', 'https://fcm.googleapis.com:8443/', 'https://a@fcm.googleapis.com/', 'https://notify.windows.com.evil.io/', 'nope']) assert.ok(!P.goodEp(u), u);
  console.log('ok  alerts only go to the browser makers');
  const n0 = Date.now(), pl = P.plan([['exp', 5000, 2], ['exp', -1, 1], ['hack', 5, 1], ['egg', 1000, 99], ['boss', 9 * 864e5, 1], null, ['away', 'x', 1]], n0);
  assert.deepEqual(pl, [['egg', n0 + 1000, 9], ['exp', n0 + 5000, 2]]); assert.deepEqual(P.plan('x', n0), []); assert.equal(P.plan(Array(40).fill(['exp', 5, 1]), n0).length, 12);
  console.log('ok  a plan keeps only known, coming alerts');

  const out = []; let status = 201; P.post = async (ep, h, body) => { out.push({ ep, h, body }); return status; };
  assert.equal((await call('')).code, 401);
  let r = await call('ann'); assert.equal(r.devs, 0); assert.equal(un(r.key).length, 65);
  const a = dev('https://fcm.googleapis.com/a'), a2 = dev('https://web.push.apple.com/a2');
  assert.equal((await call('ann', { act: 'plan', at: [['exp', 1000, 1]] })).devs, 0); assert.ok(!(global.__DDB.trade || new Map()).size, 'no device: nothing is kept');
  assert.equal((await call('ann', { act: 'on', sub: dev('https://evil.com/x').sub })).code, 400); assert.equal((await call('ann', { act: 'on', sub: { endpoint: a.sub.endpoint, keys: { p256dh: 'AAAA', auth: a.sub.keys.auth } } })).code, 400);
  assert.equal((await call('ann', { act: 'on', sub: a.sub, at: [['exp', 60e3, 1], ['egg', 3600e3, 1]] })).devs, 1); assert.equal((await call('ann', { act: 'on', sub: a2.sub, at: [['exp', 60e3, 2], ['egg', 3600e3, 1]] })).devs, 2);
  await P.handler({}); assert.equal(out.length, 0, 'nothing before its time');
  skew = 61e3; await P.handler({}); assert.equal(out.length, 2); const o = out.find(x => x.ep.endsWith('/a')); assert.deepEqual(open(o.body, a), { k: 'exp', n: 2, hc: 0 }); assert.equal(o.h.TTL, '21600');
  await P.handler({}); assert.equal(out.length, 2, 'and only once');
  console.log('ok  every device gets a due alert once, and can read it');
  await call('ann', { act: 'plan', at: [['exp', 1000, 1]] }, { hc: 1 }); skew = 63e3; out.length = 0; await P.handler({}); assert.equal(open(out.find(x => x.ep.endsWith('/a')).body, a).hc, 1);
  skew = 3700e3; out.length = 0; await P.handler({}); assert.equal(open(out.find(x => x.ep.endsWith('/a')).body, a).k, 'egg'); console.log('ok  the Hardcore save has its own list');
  await call('ann', { act: 'plan', at: [['exp', 1000, 1]] }); skew += 3 * 36e5; out.length = 0; await P.handler({}); assert.equal(out.length, 0); console.log('ok  after an outage, hours-old alerts are dropped');
  r = await call('ann', { act: 'test', ep: a.sub.endpoint }); assert.ok(r.ok); assert.equal(open(out[0].body, a).k, 'test'); assert.equal((await call('ann', { act: 'test', ep: a.sub.endpoint })).code, 429); assert.equal((await call('bob', { act: 'test', ep: a.sub.endpoint })).code, 404);
  console.log('ok  a test alert, and not too many');
  status = 410; await call('ann', { act: 'plan', at: [['exp', 1000, 1]] }); skew += 2000; await P.handler({}); assert.equal((await call('ann')).devs, 0); console.log('ok  a device that left is forgotten');
  status = 201; for (let i = 0; i < 7; i++) { skew += 1000; await call('cat', { act: 'on', sub: dev('https://fcm.googleapis.com/c' + i).sub, at: [['exp', 1e6, 1]] }); } assert.equal((await call('cat')).devs, 5);
  assert.equal((await call('cat', { act: 'off', ep: 'https://fcm.googleapis.com/c6' })).devs, 4); await call('cat', { act: 'clear' }); assert.equal([...global.__DDB.trade.values()].filter(x => x.ep || /cat/.test(x.sk.S)).length, 0);
  assert.equal([...global.__DDB.trade.values()].filter(x => x.pk.S === 'pushdue' && x.sk.S.startsWith(crypto.createHash('sha256').update('lh:cat').digest('hex').slice(0, 16))).length, 0); console.log('ok  five devices at most, and turning off leaves nothing behind');
})().catch(e => { console.error(e); process.exit(1); });
