// Market: list an item for gold, browse by class, buy, cancel. Listings live under mkt#<cls> with a
// pointer under sell#<seller>, written and removed together in transactions. Gold is paid into the
// seller's mailbox (inbox#<seller>) as a 'sale' letter they claim. v125 (John, 25 Nov 2026, NP+ gold sinks): NP+ market
// sales pay the seller 95%; the 5% leaves the game.
// Open Market (John, 1 Jan 2027): a hero also sees and buys gear listed by heroes on LATER Riftfall tiers (gear from an
// earlier tier can never be worn, so it is neither shown nor sold). Those sales pay a seller at most opencap.js dayCap a
// UTC day in total: each listing keeps the cap its seller had (cap), and mcap#<seller>/<day> counts what was paid.
// Listings stay in their own tier's partition, so switching it off (an admin, row cfg#market) is the old Market again.
// A game that does not ask for it (?all=1, and t when buying) gets its own tier only, as before.
const { DynamoDBClient, GetItemCommand, QueryCommand, TransactWriteItemsCommand } = require('@aws-sdk/client-dynamodb'), crypto = require('crypto');
const db = new DynamoDBClient({}), T = process.env.TABLE, H = process.env.HEROES, SAVES = process.env.SAVES;
const trust = require('./trust'); // v140: a buyer pays with gold the server trusts (trust.js)
const { dayCap } = require('./opencap');
const CLS = ['tank', 'healer', 'rogue', 'mage', 'necro', 'paladin', 'ranger', 'bard'], SLOT = 'main off head neck chest robe legs feet ring'.split(' '), RAR = ['common', 'fine', 'rare', 'epic', 'set'], JOB = 'forage smith herb armor prospect lamp'.split(' ');
const SET = { vigil: 'tank', grace: 'healer', night: 'rogue', regalia: 'mage', crown: 'necro', dawn: 'paladin', trail: 'ranger', troupe: 'bard' };
const BAD = /(fuck|shit|cunt|nigg|fag|rape|nazi|hitler|bitch|whore|dick|cock|puss|slut|porn|retard)/i;
const WEEK = 7 * 864e5, LOCK = 864e5, TIERS = 10;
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
const row = i => ({ id: i.sk.S, cls: i.cls.S, seller: i.seller.S, name: i.name.S, item: JSON.parse(i.item.S), price: +i.price.S, at: +i.at.N, cap: i.cap ? +i.cap.N : undefined });
const get = (pk, sk) => db.send(new GetItemCommand({ TableName: T, Key: { pk: S(pk), sk: S(sk) } })).then(r => r.Item);
const dayOf = t => new Date(t).toISOString().slice(0, 10);
const paid = (pid, now) => get('mcap#' + pid, dayOf(now)).then(i => i ? +i.n.N : 0);
async function capOf(sub, now, np) {
  if (!np || !SAVES) return 0; // nobody is on a tier below a first playthrough
  try { const r = (await db.send(new GetItemCommand({ TableName: SAVES, Key: { userId: S(sub) }, ProjectionExpression: 'ck' }))).Item; return dayCap(r && r.ck ? JSON.parse(r.ck.S) : null, now, np); }
  catch (e) { console.log('cap', e.name || e); return 0; }
}
exports.handler = async (e) => {
  const cl = e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  if (!cl || !cl.sub) return res(401, E);
  // v142 Hardcore (?hc=1): its own seller id and its own markets (mkt#<cls>#hc), so nothing trades across the wall.
  const q = e.queryStringParameters || {}, hc = q.hc === '1', sub = hc ? cl.sub + '#hc' : cl.sub;
  const me = pidOf(sub), op = e.routeKey.split('/').pop(), now = Date.now(), NM = { error: 'name' };
  let b = {}; if (e.body) { try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body, 'base64').toString() : e.body); } catch (x) { return res(400, E); } }
  // NP+ (docs/NP-PLUS.md): each tier has its own market (mkt#<cls>#<tier>), and trading locks for 24 h after a new playthrough.
  const h = (await db.send(new GetItemCommand({ TableName: H, Key: { pid: S(me) } }))).Item || {}, np = h.np ? +h.np.N : 0, lock = h.npAt && +h.npAt.N > now - LOCK;
  const mk = (c, t = np) => 'mkt#' + c + (hc ? '#hc' : '') + (t ? '#' + t : ''); // v143: Hardcore NP+ tiers have their own markets too
  if (lock && (op === 'list' || op === 'buy')) return res(403, { error: 'lock' });
  const isOpen = async () => !(await get('cfg#market', '0'));
  // The off switch (Admin tab): POST /market/list { open: true | false }, admins only.
  if (op === 'list' && typeof b.open === 'boolean') {
    if (!String(cl['cognito:groups'] || '').includes('admins')) return res(403, E);
    const K = { pk: S('cfg#market'), sk: S('0') };
    await db.send(new TransactWriteItemsCommand({ TransactItems: [
      b.open ? { Delete: { TableName: T, Key: K } } : { Put: { TableName: T, Item: { ...K, at: { N: '' + now } } } },
      { Put: { TableName: T, Item: { pk: S('audit#'), sk: S(newId()), at: { N: '' + now }, by: S(cl.email || cl.sub), act: S(b.open ? 'market-open' : 'market-split'), ttl: { N: '' + Math.floor(now / 1000 + 365 * 86400) } } } }] }));
    return res(200, { ok: true, open: b.open });
  }
  if (op === 'market') {
    if (q.mine) {
      const [r, open, cap, used] = await Promise.all([Q('sell#' + me), isOpen(), capOf(sub, now, np), paid(me, now)]);
      return res(200, { me, hs: 1, open, cap, used, listings: (r.Items || []).map(row) });
    }
    if (!CLS.includes(q.cls)) return res(400, E);
    const cut = now - WEEK, page = (t, n) => Q(mk(q.cls, t), { ScanIndexForward: false, Limit: n }).then(r => (r.Items || []).map(row).filter(x => x.at > cut));
    const open = q.all === '1' && await isOpen(), later = [];
    if (open) for (let t = np + 1; t <= TIERS; t++) later.push(page(t, 40).then(l => l.map(x => ({ ...x, tier: t })).filter(x => x.price <= x.cap)));
    const [own, ...rest] = await Promise.all([page(np, 80), ...later]), far = rest.flat(), left = {};
    await Promise.all([...new Set(far.map(x => x.seller))].map(async p => { left[p] = await paid(p, now); }));
    return res(200, { me, hs: 1, open: open || undefined, listings: own.concat(far.filter(x => left[x.seller] + x.price <= x.cap)).map(x => ({ ...x, cap: undefined })) });
  }
  if (op === 'list') {
    const it = item(b.item), p = price(b.price);
    if (!it || !p || (it.t | 0) < np) return res(400, E);
    if (it.ilvl > ilvlCap(h, it)) return res(400, { error: 'ilvl' });
    if (!okName(String(b.name || ''))) return res(400, NM);
    const [mine, cap] = await Promise.all([Q('sell#' + me, { Select: 'COUNT' }), capOf(sub, now, np)]);
    if (mine.Count >= 25) return res(400, { error: 'full' });
    const id = newId(), body = { cls: S(it.cls), seller: S(me), name: S(b.name), item: S(JSON.stringify(it)), price: S(p), at: { N: '' + now }, ...(cap && { cap: { N: '' + cap } }) };
    await db.send(new TransactWriteItemsCommand({ TransactItems: [
      { Put: { TableName: T, Item: Object.assign({ pk: S(mk(it.cls)), sk: S(id) }, body) } },
      { Put: { TableName: T, Item: Object.assign({ pk: S('sell#' + me), sk: S(id) }, body) } }] }));
    return res(200, { ok: true, id, cap });
  }
  if (op === 'buy' || op === 'cancel') {
    const id = String(b.id || ''), cls = String(b.cls || '');
    if (!/^[0-9a-z]{15}$/.test(id) || !CLS.includes(cls)) return res(400, E);
    const buy = op === 'buy', t = buy && b.t != null ? b.t | 0 : np, far = t !== np; // t: the tier it is listed on
    if (far && (t < np || t > TIERS || !(await isOpen()))) return res(403, { error: 'tier' });
    const g = await get(mk(cls, t), id);
    if (!g) return res(404, { error: 'gone' });
    const L = row(g);
    if (buy ? L.seller === me || L.at < now - WEEK : L.seller !== me) return res(403, E);
    if (buy && !okName(String(b.name || ''))) return res(400, NM);
    if (buy && !(await trust.canPay(db, SAVES, sub, L.price, 'market'))) return res(402, { error: 'gold' });
    const ops = [
      { Delete: { TableName: T, Key: { pk: S(mk(cls, t)), sk: S(id) }, ConditionExpression: 'attribute_exists(sk)' } },
      { Delete: { TableName: T, Key: { pk: S('sell#' + L.seller), sk: S(id) } } }];
    if (buy) ops.push({ Put: { TableName: T, Item: { pk: S('inbox#' + L.seller), sk: S(newId()), type: S('sale'), from: S(me), fromName: S(b.name), item: S(JSON.stringify(L.item)), gold: S(t ? Math.floor(L.price * .95) : L.price), at: { N: '' + now } } } });
    if (far) {
      const K = { pk: S('mcap#' + L.seller), sk: S(dayOf(now)) }, o = await get(K.pk.S, K.sk.S), n = (o ? +o.n.N : 0) + L.price;
      if (!(n <= L.cap)) return res(409, { error: 'cap' });
      // written only if nobody else bought from this seller meanwhile, so two buyers can't both use the same room
      ops.push({ Put: { TableName: T, Item: { ...K, n: { N: '' + n }, ttl: { N: '' + Math.floor(now / 1000 + 3 * 86400) } }, ...(o ? { ConditionExpression: 'n = :o', ExpressionAttributeValues: { ':o': o.n } } : { ConditionExpression: 'attribute_not_exists(pk)' }) } });
    }
    try { await db.send(new TransactWriteItemsCommand({ TransactItems: ops })); }
    catch (x) {
      if (x.name !== 'TransactionCanceledException') throw x;
      const c = (x.CancellationReasons || [])[0];
      return far && c && c.Code === 'None' ? res(409, { error: 'busy' }) : res(404, { error: 'gone' });
    }
    return res(200, { ok: true, item: L.item, price: L.price });
  }
  return res(404, E);
};
