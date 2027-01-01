// Sigil packs, the Starter pack and the Lanternholder membership bought inside Discord (Discord Premium Apps).
// Discord's Developer Policy (read 1 Jan 2027): anything the website sells must also be sold through Discord at no
// higher price once the Activity is public. John chose to sell everything there too (1 Jan 2027).
//   POST /discord/claim { token, shout }   with the game's sign-in. token = the player's Discord access token (the
//     Activity already holds it). We ask Discord who that is, check that this Discord id is linked to the signed-in
//     account (dc#<id>/link, or the v132 supn/discord#<id> row), then list that user's entitlements with the bot token.
//     Nothing the client says about purchases is trusted.
// Each entitlement is credited once: row dcent#<entitlement id> is written in the same transaction as the wallet
// change, like wixord#<order> in store.js. Packs are consumables: after crediting we tell Discord to consume them so
// the player can buy the same pack again. A failed consume is retried on the next claim, and the dcent# row stops a
// second credit. The membership goes in wallet field dsub (store.js rewrites sub on every website sync); profile.js
// and store.js answer max(sub, dsub).
// SKUs are found by name, so nothing needs copying from the portal: "500 Sigils", "1100 Sigils", "2400 Sigils",
// "6500 Sigils", "Starter pack", "Lanternholder".
const D = require('@aws-sdk/client-dynamodb'), crypto = require('crypto');
const db = new D.DynamoDBClient({}), { TABLE: T, WALLETS: W, HEROES: H, DC_ID, DC_BOT } = process.env;
const API = 'https://discord.com/api/v10';
const PACK_N = [500, 1100, 2400, 6500];            // the website's packs (ui.js PACKS), same Sigils, same price
const ST_N = 300, ST_PASS = 7 * 864e5, FP_BONUS = 0.5, GRACE = 864e5, SUB_ROLL = 3 * 864e5;
const res = (c, b) => ({ statusCode: c, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const S = v => ({ S: String(v) }), N = v => ({ N: String(v) });
const pidOf = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16);
const get = (t, k) => db.send(new D.GetItemCommand({ TableName: t, Key: k, ConsistentRead: true })).then(r => r.Item);
const dc = async (path, opt) => {
  const r = await fetch(API + path, Object.assign({ signal: AbortSignal.timeout(6000) }, opt));
  if (!r.ok && r.status !== 204) throw Object.assign(new Error('discord ' + r.status), { st: r.status });
  return r.status === 204 ? null : r.json();
};
const bot = { Authorization: 'Bot ' + DC_BOT };
// What each SKU is, from its name. Cached for the life of the Lambda.
let skuMap = null;
exports.kindOf = name => {
  const s = String(name || '').trim(), m = s.match(/^([\d,]+)\s+Sigils$/i), n = m ? +m[1].replace(/,/g, '') : 0;
  if (PACK_N.includes(n)) return { k: 'pack', n };
  if (/^starter pack$/i.test(s)) return { k: 'starter', n: ST_N };
  if (/^lanternholder$/i.test(s)) return { k: 'sub' };
  return null;
};
async function skus() {
  if (skuMap) return skuMap;
  const list = await dc('/applications/' + DC_ID + '/skus', { headers: bot }), m = {};
  for (const s of list || []) { const k = exports.kindOf(s.name); if (k) m[s.id] = k; }
  return (skuMap = m);
}
async function who(tok) {
  const u = await dc('/users/@me', { headers: { Authorization: 'Bearer ' + tok } }).catch(() => null);
  return u && /^\d{5,25}$/.test(String(u.id)) ? String(u.id) : null;
}
async function linked(id) {
  const a = await get(T, { pk: S('dc#' + id), sk: S('link') }); if (a) return a.u.S;
  const b = await get(T, { pk: S('supn'), sk: S('discord#' + id) }); return b ? b.uid.S : null;
}
const consume = e => dc('/applications/' + DC_ID + '/entitlements/' + e.id + '/consume', { method: 'POST', headers: bot })
  .catch(x => console.log('consume', e.id, x.st || x.message));

exports.handler = async (e) => {
  const cl = e.requestContext && e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  if (!cl || !cl.sub) return res(401, { error: 'auth' });
  if (e.routeKey !== 'POST /discord/claim') return res(404, { error: 1 });
  let b = {}; try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body || '', 'base64').toString() : e.body || '{}'); } catch (x) { return res(400, { error: 'json' }); }
  const tok = String(b.token || '');
  if (tok.length < 10 || tok.length > 200) return res(400, { error: 'token' });
  const id = await who(tok);
  if (!id) return res(401, { error: 'token' });
  if ((await linked(id)) !== cl.sub) return res(403, { error: 'link' });
  let map, ents;
  try {
    map = await skus();
    ents = await dc('/applications/' + DC_ID + '/entitlements?exclude_deleted=true&limit=100&user_id=' + id, { headers: bot });
  } catch (x) { console.log('discord', x.st || x.message); return res(502, { error: 'discord' }); }
  const uk = { userId: S(cl.sub) }, now = Date.now();
  let added = 0, first = 0, old = 0, dsub = 0;
  for (const en of ents || []) {
    const k = map[en.sku_id];
    if (!k || String(en.user_id) !== id || en.deleted) continue;
    if (k.k === 'sub') {
      // Active while Discord keeps the entitlement. ends_at is set once the player cancels (or per billing period);
      // without one, each claim moves the date a few days ahead, so a lapsed membership runs out by itself.
      const st = Date.parse(en.starts_at || '') || 0, end = en.ends_at ? Date.parse(en.ends_at) + GRACE : now + SUB_ROLL;
      if (st <= now + 6e4 && end > now) dsub = Math.max(dsub, end);
      continue;
    }
    if (en.consumed) continue;
    const row = { Put: { TableName: T, Item: { pk: S('dcent#' + en.id), sk: S('-'), u: S(cl.sub), d: S(id), sku: S(en.sku_id), n: N(k.n), ty: N(en.type || 0), at: N(now) }, ConditionExpression: 'attribute_not_exists(pk)' } };
    const packUp = { Update: { TableName: W, Key: uk, UpdateExpression: 'SET bal = if_not_exists(bal, :g) + :n, own = if_not_exists(own, :o) ADD pb :n',
      ExpressionAttributeValues: { ':g': N(100), ':n': N(k.n), ':o': { SS: ['f.plain'] } } } };
    let done = false, starter = false;
    try {
      if (k.k === 'starter') {
        try {
          await db.send(new D.TransactWriteItemsCommand({ TransactItems: [row, { Update: { TableName: W, Key: uk,
            UpdateExpression: 'SET bal = if_not_exists(bal, :g) + :n, stp = :t ADD own :k, pb :n', ConditionExpression: 'attribute_not_exists(stp)',
            ExpressionAttributeValues: { ':g': N(100), ':n': N(k.n), ':t': N(now), ':k': { SS: ['f.plain', 'k.scout'] } } } }] }));
          done = starter = true;
        } catch (x) {
          if (x.name !== 'TransactionCanceledException') throw x;
          const why = (x.CancellationReasons || []).map(r => r && r.Code);
          if (why[0] === 'ConditionalCheckFailed') throw x;   // this entitlement was credited before
          // The account already had a Starter pack (bought on the website first): the Sigils still land.
          console.log('starter again', cl.sub.slice(0, 8), en.id);
          await db.send(new D.TransactWriteItemsCommand({ TransactItems: [row, packUp] })); done = true;
        }
      } else { await db.send(new D.TransactWriteItemsCommand({ TransactItems: [row, packUp] })); done = true; }
    } catch (x) { if (x.name !== 'TransactionCanceledException') throw x; old++; }
    if (done) {
      if (starter) { const w0 = await get(W, uk), was = w0 && w0.pass ? +w0.pass.N : 0;
        await db.send(new D.UpdateItemCommand({ TableName: W, Key: uk, UpdateExpression: 'SET pass = :p', ExpressionAttributeValues: { ':p': N(Math.max(now, was) + ST_PASS) } })); }
      added += k.n; if (!first && k.k === 'pack') first = k.n;
      console.log('credit', cl.sub.slice(0, 8), en.id, k.k, k.n, 'type', en.type);
    }
    // Packs are consumables: consume once credited (also retries one that failed last time). The Starter pack is durable.
    if (k.k === 'pack') await consume(en);
  }
  // First purchase bonus, the same rule as the website: once per game account, only if no earlier purchase was credited.
  let bonus = 0;
  if (added) {
    const w0 = await get(W, uk);
    if (!old && first && !(w0 && w0.fp)) {
      bonus = Math.round(first * FP_BONUS);
      try { await db.send(new D.UpdateItemCommand({ TableName: W, Key: uk, UpdateExpression: 'SET fp = :t ADD bal :b', ConditionExpression: 'attribute_not_exists(fp)', ExpressionAttributeValues: { ':t': N(now), ':b': N(bonus) } })); }
      catch (x) { if (x.name !== 'ConditionalCheckFailedException') throw x; bonus = 0; }
    } else if (!(w0 && w0.fp)) {
      try { await db.send(new D.UpdateItemCommand({ TableName: W, Key: uk, UpdateExpression: 'SET fp = :t', ConditionExpression: 'attribute_not_exists(fp)', ExpressionAttributeValues: { ':t': N(now) } })); } catch (x) { if (x.name !== 'ConditionalCheckFailedException') throw x; }
    }
    // Lantern Surge, as in store.js: 30 minutes per 500 Sigils, capped at 24 hours ahead.
    const sk = { userId: S('#surge') }, r = await get(W, sk), until = Math.min(Math.max(now, r ? +r.until.N : 0) + added * 3600, now + 864e5);
    let by = '';
    if (b.shout === true && H) { try { const h = (await db.send(new D.GetItemCommand({ TableName: H, Key: { pid: S(pidOf(cl.sub)) }, ProjectionExpression: '#n, ban', ExpressionAttributeNames: { '#n': 'name' } }))).Item; if (h && h.name && !h.ban) by = h.name.S; } catch (x) {} }
    await db.send(new D.PutItemCommand({ TableName: W, Item: Object.assign({ userId: S('#surge'), until: N(until), at: N(now) }, by ? { by: S(by) } : {}) }));
  }
  const w = (await db.send(new D.UpdateItemCommand({ TableName: W, Key: uk, ReturnValues: 'ALL_NEW',
    UpdateExpression: 'SET bal = if_not_exists(bal, :g), dsub = :s', ExpressionAttributeValues: { ':g': N(100), ':s': N(dsub) } }))).Attributes;
  // Also lift sub itself, so the website and phones see the membership even before profile.js reads dsub. A date, so it
  // runs out by itself when Discord stops renewing. (store.js resets sub on a website store sync; dsub keeps it.)
  let sub = w.sub ? +w.sub.N : 0;
  if (dsub > sub) {
    try { await db.send(new D.UpdateItemCommand({ TableName: W, Key: uk, UpdateExpression: 'SET #s = :s', ConditionExpression: 'attribute_not_exists(#s) OR #s < :s',
      ExpressionAttributeNames: { '#s': 'sub' }, ExpressionAttributeValues: { ':s': N(dsub) } })); sub = dsub; }
    catch (x) { if (x.name !== 'ConditionalCheckFailedException') throw x; }
  }
  return res(200, { ok: true, added: added + bonus, bonus, bal: +w.bal.N, sub, dsub, starter: !!w.stp });
};
