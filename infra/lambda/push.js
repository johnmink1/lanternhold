// Lanternhold phone alerts (John, 1 Jan 2027: "Install and alerts ... optional alerts such as 'your expedition is back'").
// Two ways in:
// 1. The game, signed in: GET /push -> { key, devs }; POST /push { act }:
//    on { sub, at }   remember this device (a browser push subscription) and the hero's coming alerts
//    plan { at }      replace the coming alerts of this save slot
//    off { ep }       forget this device; with the last device gone the alerts go too
//    clear            forget every device and alert (Erase progress)
//    test { ep }      send this device a test alert (one every 20 s)
//    at = up to 12 [kind, ms from now, count]: the game knows when its own timers end, so the server never reads a save.
//    Only the fixed kinds below go out and the words live in the game's sw.js, so nobody can send anybody their own text.
// 2. EventBridge every 2 minutes (no requestContext): sends what is due.
// Rows in lanternhold-trade: push#<pid> / d#<hash> = a device; pushdue / <pid>#<slot> = coming alerts, nx = the first one.
// All alerts stop by themselves: a device row lasts 90 days from the last visit and a plan never looks more than 8 days
// ahead, so someone who stops playing gets a few alerts and then silence.
const D = require('@aws-sdk/client-dynamodb'), crypto = require('crypto'), https = require('https');
const db = new D.DynamoDBClient({}), T = process.env.TRADE;
const KINDS = ['exp', 'egg', 'away', 'boss', 'siege', 'cup', 'fest'], DAY = 864e5, AHEAD = 8 * DAY, MAX_AT = 12, MAX_DEV = 5, LATE = 2 * 36e5;
// Alerts only ever go to the browser makers' own push services, so a made-up address can't point this server elsewhere.
const HOST = /^(fcm\.googleapis\.com|(.+\.)?push\.services\.mozilla\.com|.+\.notify\.windows\.com|(.+\.)?push\.apple\.com)$/;
const res = (c, b) => ({ statusCode: c, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const b64 = b => Buffer.from(b).toString('base64url'), un = s => Buffer.from(String(s), 'base64url');
const idOf = ep => 'd#' + crypto.createHash('sha256').update(ep).digest('hex').slice(0, 20);
const sec = ms => String(Math.floor(ms / 1000));
const hkdf = (salt, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n));
let vk = null; // VAPID, made once by the deploy script: { x, y, d } as a JWK
const vapid = () => vk || (vk = JSON.parse(process.env.VAPID));
const pubKey = () => b64(Buffer.concat([Buffer.from([4]), un(vapid().x), un(vapid().y)]));

// RFC 8291 (aes128gcm). eph and salt are only passed by the test, which checks the RFC's own example.
function seal(text, p, a, eph, salt) {
  const e = crypto.createECDH('prime256v1'); if (eph) e.setPrivateKey(eph); else e.generateKeys();
  const pub = e.getPublicKey(), s = salt || crypto.randomBytes(16);
  const ikm = hkdf(a, e.computeSecret(p), Buffer.concat([Buffer.from('WebPush: info\0'), p, pub]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(s, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(s, ikm, 'Content-Encoding: nonce\0', 12));
  return Buffer.concat([s, Buffer.from([0, 0, 16, 0, 65]), pub, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}
// RFC 8292
function auth(ep, now) {
  const t = b64('{"typ":"JWT","alg":"ES256"}') + '.' + b64(JSON.stringify({ aud: new URL(ep).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://lanternhold.born2gamellc.com' }));
  const key = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: vapid().x, y: vapid().y, d: vapid().d }, format: 'jwk' });
  return 'vapid t=' + t + '.' + b64(crypto.sign('sha256', Buffer.from(t), { key, dsaEncoding: 'ieee-p1363' })) + ', k=' + pubKey();
}
function goodEp(ep) { try { const u = new URL(ep); return ep.length < 1000 && u.protocol === 'https:' && !u.port && !u.username && HOST.test(u.hostname); } catch (e) { return false; } }
// Sends one alert; answers the push service's status (0 = could not reach it).
const post = (ep, headers, body) => new Promise(ok => {
  const q = https.request(ep, { method: 'POST', headers, timeout: 5000 }, r => { r.resume(); r.on('end', () => ok(r.statusCode)); r.on('error', () => ok(0)); });
  q.on('timeout', () => q.destroy()); q.on('error', () => ok(0)); q.end(body);
});
async function send(dev, m) {
  const ep = dev.ep.S; if (!goodEp(ep)) return 410;
  let body; try { body = seal(JSON.stringify(m), un(dev.p.S), un(dev.a.S)); } catch (e) { return 410; }
  return (exports.post || post)(ep, { TTL: '21600', Urgency: 'normal', Topic: 'lh-' + m.k + (m.hc ? '-hc' : ''), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, Authorization: auth(ep, Date.now()) }, body);
}
async function rows(pk) {
  const out = []; let k;
  do { const r = await db.send(new D.QueryCommand({ TableName: T, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': { S: pk } }, ExclusiveStartKey: k })); out.push(...(r.Items || [])); k = r.LastEvaluatedKey; } while (k);
  return out;
}
const del = (pk, sk) => db.send(new D.DeleteItemCommand({ TableName: T, Key: { pk: { S: pk }, sk: { S: sk } } }));
// The coming alerts, cleaned: known kinds only, soonest first.
function plan(at, now) {
  return (Array.isArray(at) ? at : []).slice(0, 40).map(x => Array.isArray(x) ? [String(x[0]), Number(x[1]), Math.round(Number(x[2])) || 1] : ['', NaN, 1])
    .filter(x => KINDS.includes(x[0]) && x[1] > 0 && x[1] <= AHEAD).map(x => [x[0], Math.round(now + x[1]), Math.max(1, Math.min(9, x[2]))]).sort((a, b) => a[1] - b[1]).slice(0, MAX_AT);
}
async function setPlan(pid, hc, at, now) {
  const l = plan(at, now), sk = pid + (hc ? '#h' : '#n');
  if (!l.length) return del('pushdue', sk);
  await db.send(new D.PutItemCommand({ TableName: T, Item: { pk: { S: 'pushdue' }, sk: { S: sk }, at: { S: JSON.stringify(l) }, nx: { N: String(l[0][1]) }, u: { S: crypto.randomBytes(6).toString('hex') }, ttl: { N: sec(now + AHEAD + DAY) } } }));
}
async function sweep(now) {
  const due = (await rows('pushdue')).filter(r => Number(r.nx.N) <= now), c = { due: 0, sent: 0, gone: 0, fail: 0 };
  for (const r of due) try {
    const sk = r.sk.S, [pid, slot] = sk.split('#'), at = JSON.parse(r.at.S), left = at.filter(x => x[1] > now), n = {};
    for (const x of at) if (x[1] <= now && x[1] > now - LATE) n[x[0]] = (n[x[0]] || 0) + x[2];
    // Taken off the list before it is sent, and only if the game did not just replace it: an alert can be lost, never doubled.
    await db.send(new D.PutItemCommand({ TableName: T, Item: Object.assign({}, r, { at: { S: JSON.stringify(left) }, nx: { N: String(left.length ? left[0][1] : 9e15) } }), ConditionExpression: 'u = :u', ExpressionAttributeValues: { ':u': r.u } }));
    const devs = (await rows('push#' + pid)).filter(d => d.sk.S.startsWith('d#'));
    for (const k of Object.keys(n)) {
      c.due++;
      await Promise.all(devs.map(async d => {
        const s = await send(d, { k, n: Math.min(9, n[k]), hc: slot === 'h' ? 1 : 0 });
        if (s === 404 || s === 410) { c.gone++; await del('push#' + pid, d.sk.S); } else if (s >= 200 && s < 300) c.sent++; else { c.fail++; console.log('push refused', s); }
      }));
    }
  } catch (e) { if (e.name !== 'ConditionalCheckFailedException') console.log('sweep', e.name || e.message); }
  if (c.due) console.log('alerts', JSON.stringify(c));
  return c;
}
exports.seal = seal; exports.auth = auth; exports.pubKey = pubKey; exports.plan = plan; exports.goodEp = goodEp;
exports.handler = async event => {
  if (!event.requestContext) return sweep(Date.now());
  const sub = event.requestContext.authorizer && event.requestContext.authorizer.jwt && event.requestContext.authorizer.jwt.claims.sub;
  if (!sub) return res(401, { error: 'not signed in' });
  const pid = pidOf(sub), pk = 'push#' + pid, now = Date.now(), hc = !!(event.queryStringParameters && event.queryStringParameters.hc === '1');
  if (event.requestContext.http.method === 'GET') return res(200, { key: pubKey(), devs: (await rows(pk)).length });
  let b; try { b = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString() : event.body || ''); } catch (e) { b = null; }
  if (!b || typeof b !== 'object') return res(400, { error: 'bad json' });
  if (b.act === 'plan') {
    if (!(await rows(pk)).length) return res(200, { ok: true, devs: 0 });
    await setPlan(pid, hc, b.at, now); return res(200, { ok: true });
  }
  if (b.act === 'on') {
    const s = b.sub || {}, k = s.keys || {}, ep = String(s.endpoint || '');
    let fine = goodEp(ep) && un(k.auth || '').length === 16; try { const e = crypto.createECDH('prime256v1'); e.generateKeys(); e.computeSecret(un(k.p256dh || '')); } catch (e) { fine = false; }
    if (!fine) return res(400, { error: 'bad subscription' });
    const old = (await rows(pk)).filter(d => d.sk.S !== idOf(ep)).sort((x, y) => Number(y.t.N) - Number(x.t.N));
    for (const d of old.slice(MAX_DEV - 1)) await del(pk, d.sk.S);
    await db.send(new D.PutItemCommand({ TableName: T, Item: { pk: { S: pk }, sk: { S: idOf(ep) }, ep: { S: ep }, p: { S: k.p256dh }, a: { S: k.auth }, t: { N: String(now) }, ttl: { N: sec(now + 90 * DAY) } } }));
    await setPlan(pid, hc, b.at, now);
    return res(200, { ok: true, devs: Math.min(MAX_DEV, old.length + 1) });
  }
  if (b.act === 'off' || b.act === 'clear') {
    const all = await rows(pk), go = b.act === 'clear' ? all : all.filter(d => d.sk.S === idOf(String(b.ep || '')));
    for (const d of go) await del(pk, d.sk.S);
    if (go.length === all.length) for (const s of ['#n', '#h']) await del('pushdue', pid + s);
    return res(200, { ok: true, devs: all.length - go.length });
  }
  if (b.act === 'test') {
    const d = (await rows(pk)).find(x => x.sk.S === idOf(String(b.ep || ''))); if (!d) return res(404, { error: 'not on' });
    if (d.ts && now - Number(d.ts.N) < 20e3) return res(429, { error: 'wait' });
    await db.send(new D.PutItemCommand({ TableName: T, Item: Object.assign({}, d, { ts: { N: String(now) } }) }));
    const s = await send(d, { k: 'test', n: 1, hc: 0 });
    if (s === 404 || s === 410) await del(pk, d.sk.S);
    return res(200, { ok: s >= 200 && s < 300, s });
  }
  return res(400, { error: 'bad act' });
};
