// Market: list an item for gold, browse by class, buy, cancel. Listings live under mkt#<cls> with a
// pointer under sell#<seller>, written and removed together in transactions. Gold is paid into the
// seller's mailbox (inbox#<seller>) as a 'sale' letter they claim. v125 (John, 25 Nov 2026, NP+ gold sinks): NP+ market
// sales pay the seller 95%; the 5% leaves the game.
const { DynamoDBClient, GetItemCommand, QueryCommand, TransactWriteItemsCommand } = require('@aws-sdk/client-dynamodb'), crypto = require('crypto');
const db = new DynamoDBClient({}), T = process.env.TABLE, H = process.env.HEROES, SAVES = process.env.SAVES;
const trust = require('./trust'); // v140: a buyer pays with gold the server trusts (trust.js)
const CLS = ['tank', 'healer', 'rogue', 'mage', 'necro', 'paladin', 'ranger', 'bard'], SLOT = 'main off head neck chest robe legs feet ring'.split(' '), RAR = ['common', 'fine', 'rare', 'epic', 'set'], JOB = 'forage smith herb armor prospect lamp'.split(' ');
const SET = { vigil: 'tank', grace: 'healer', night: 'rogue', regalia: 'mage', crown: 'necro', dawn: 'paladin', trail: 'ranger', troupe: 'bard' };
const BAD = /(fuck|shit|cunt|nigg|fag|rape|nazi|hitler|bitch|whore|dick|cock|puss|slut|porn|retard)/i;
const WEEK = 7 * 864e5, LOCK = 864e5;
const res = (c, b) => ({ statusCode: c, body: JSON.stringify(b) }), E = { error: 1 };
const pidOf = s => crypto.createHash('sha256').update('lh:' + s).digest('hex').slice(0, 16);
const S = v => ({ S: String(v) });
function item(i) {
  if (!i || !CLS.includes(i.cls) || !SLOT.includes(i.slot) || !RAR.includes(i.rar)) return null;
  const set = i.set || '', js = i.jset || '', a = i.aff || 0;
  if (set ? SET[set] !== i.cls || i.rar !== 'set' : js ? !JOB.includes(js) || i.rar !== 'set' : i.rar === 'set') return null;
  const ilvl = Math.floor(+i.ilvl), up = Math.floor(+i.up || 0);
  if (!(ilvl >= 1 && ilvl <= 1e6 && up >= 0 && up <= 10)) return null;
  return { cls: i.cls, slot: i.slot, rar: i.rar, set: set || undefined, jset: js || undefined, aff: JOB.includes(a.j) && a.v > 0 && a.v <= 0.5 ? { j: a.j, v: +a.v } : undefined, en: /^([a-m][1-9]){0,4}$/.test(i.en) ? i.en : undefined, ty: /^\w{3,11}$/.test(i.ty) ? i.ty : undefined, hs: (i.slot === 'ring' || i.slot === 'neck') && (i.rar === 'rare' || i.rar === 'epic') && /^(str|dex|con|int|wis|cha|lck)$/.test(i.hs) ? i.hs : undefined, t: i.t >= 1 && i.t <= 10 ? i.t | 0 : undefined, ilvl, up };
}
// v143: no item above what the seller could have found: deepest floor + 10, raised by NP+ (core.js npIlvl, NP_ILVL 0.1).
const ilvlCap = (h, it) => Math.ceil(((h && h.fl ? +h.fl.N : 1) + 10) * (1 + 0.1 * Math.max(h && h.np ? +h.np.N : 0, it.t | 0)));
const okName = n => /^[A-Za-z][A-Za-z '\-]{1,15}$/.test(n) && !BAD.test(n.replace(/[^a-z]/gi, ''));
const price = p => { p = Math.floor(+p); return p >= 1 && p < 1e60 ? p : 0; };
const newId = () => Date.now().toString(36).padStart(9, '0') + crypto.randomBytes(3).toString('hex');
const Q = (pk, x) => db.send(new QueryCommand({ TableName: T, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': S(pk) }, ...x }));
const row = i => ({ id: i.sk.S, cls: i.cls.S, seller: i.seller.S, name: i.name.S, item: JSON.parse(i.item.S), price: +i.price.S, at: +i.at.N });
exports.handler = async (e) => {
  const cl = e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  if (!cl || !cl.sub) return res(401, E);
  // v142 Hardcore (?hc=1): its own seller id and its own markets (mkt#<cls>#hc), so nothing trades across the wall.
  const q = e.queryStringParameters || {}, hc = q.hc === '1', sub = hc ? cl.sub + '#hc' : cl.sub;
  const me = pidOf(sub), op = e.routeKey.split('/').pop(), now = Date.now(), NM = { error: 'name' };
  let b = {}; if (e.body) { try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body, 'base64').toString() : e.body); } catch (x) { return res(400, E); } }
  // NP+ (docs/NP-PLUS.md): each tier has its own market (mkt#<cls>#<tier>), and trading locks for 24 h after a new playthrough.
  const h = (await db.send(new GetItemCommand({ TableName: H, Key: { pid: S(me) } }))).Item || {}, np = h.np ? +h.np.N : 0, lock = h.npAt && +h.npAt.N > now - LOCK;
  const mk = c => 'mkt#' + c + (hc ? '#hc' : '') + (np ? '#' + np : ''); // v143: Hardcore NP+ tiers have their own markets too
  if (lock && (op === 'list' || op === 'buy')) return res(403, { error: 'lock' });
  if (op === 'market') {
    if (q.mine) {
      const r = await Q('sell#' + me);
      return res(200, { me, hs: 1, listings: (r.Items || []).map(row) });
    }
    if (!CLS.includes(q.cls)) return res(400, E);
    const r = await Q(mk(q.cls), { ScanIndexForward: false, Limit: 80 });
    const cut = now - WEEK;
    return res(200, { me, hs: 1, listings: (r.Items || []).map(row).filter(x => x.at > cut) });
  }
  if (op === 'list') {
    const it = item(b.item), p = price(b.price);
    if (!it || !p || (it.t | 0) < np || it.ilvl > ilvlCap(h, it)) return res(400, E);
    if (!okName(String(b.name || ''))) return res(400, NM);
    const mine = await Q('sell#' + me, { Select: 'COUNT' });
    if (mine.Count >= 25) return res(400, { error: 'full' });
    const id = newId(), body = { cls: S(it.cls), seller: S(me), name: S(b.name), item: S(JSON.stringify(it)), price: S(p), at: { N: '' + now } };
    await db.send(new TransactWriteItemsCommand({ TransactItems: [
      { Put: { TableName: T, Item: Object.assign({ pk: S(mk(it.cls)), sk: S(id) }, body) } },
      { Put: { TableName: T, Item: Object.assign({ pk: S('sell#' + me), sk: S(id) }, body) } }] }));
    return res(200, { ok: true, id });
  }
  if (op === 'buy' || op === 'cancel') {
    const id = String(b.id || ''), cls = String(b.cls || '');
    if (!/^[0-9a-z]{15}$/.test(id) || !CLS.includes(cls)) return res(400, E);
    const g = await db.send(new GetItemCommand({ TableName: T, Key: { pk: S(mk(cls)), sk: S(id) } }));
    if (!g.Item) return res(404, { error: 'gone' });
    const L = row(g.Item), buy = op === 'buy';
    if (buy ? L.seller === me || L.at < now - WEEK : L.seller !== me) return res(403, E);
    if (buy && !okName(String(b.name || ''))) return res(400, NM);
    if (buy && !(await trust.canPay(db, SAVES, sub, L.price, 'market'))) return res(402, { error: 'gold' });
    const ops = [
      { Delete: { TableName: T, Key: { pk: S(mk(cls)), sk: S(id) }, ConditionExpression: 'attribute_exists(sk)' } },
      { Delete: { TableName: T, Key: { pk: S('sell#' + L.seller), sk: S(id) } } }];
    if (buy) ops.push({ Put: { TableName: T, Item: { pk: S('inbox#' + L.seller), sk: S(newId()), type: S('sale'), from: S(me), fromName: S(b.name), item: S(JSON.stringify(L.item)), gold: S(np ? Math.floor(L.price * .95) : L.price), at: { N: '' + now } } } });
    try { await db.send(new TransactWriteItemsCommand({ TransactItems: ops })); }
    catch (x) { if (x.name === 'TransactionCanceledException') return res(404, { error: 'gone' }); throw x; }
    return res(200, { ok: true, item: L.item, price: L.price });
  }
  return res(404, E);
};
