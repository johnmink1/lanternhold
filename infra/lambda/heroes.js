const { DynamoDBClient, UpdateItemCommand, ScanCommand, PutItemCommand, GetItemCommand } = require('@aws-sdk/client-dynamodb');
const crypto = require('crypto');
const db = new DynamoDBClient({});
const T = process.env.TABLE, CH = process.env.CHAT, W = process.env.WALLETS, SAVES = process.env.SAVES;
// v156 (John, 1 Dec 2026, dev-tools audit: "ok fix it"): the floor on the hero row came straight from the game, so one
// console call could claim floor 401. np.js opens NP+ from that number, and Market/Mail item caps and the world boss
// and Loot Goblin caps grow with it. The row's floor is now at most the deepest floor of the last save the save check
// trusted (ck on the save row, savecheck.js). With no trusted save yet it is at most FL_NEW; if the saves table can't
// be read, the row keeps the floor it already had. Without SAVES set, nothing changes (older deploys).
const FL_NEW = 40;
async function trustedFloor(sub, had) {
  if (!SAVES) return Infinity;
  try {
    const r = (await db.send(new GetItemCommand({ TableName: SAVES, Key: { userId: { S: sub } }, ProjectionExpression: 'ck' }))).Item;
    const ck = r && r.ck ? JSON.parse(r.ck.S) : null, p = ck && Array.isArray(ck.pts) && ck.pts[ck.pts.length - 1];
    return p && p.f >= 1 ? Math.floor(p.f) : FL_NEW;
  } catch (x) { console.log('trusted floor', x.name || x); return Math.max(FL_NEW, had || 0); }
}
const SIDE_NAME = { covenant: 'the Iron Covenant', radiant: 'the Radiant Ascendancy', tide: 'the Devouring Tide', mercy: 'the Mercy Corps', unsworn: 'the Unsworn' };
const CLS_NAME = { tank: 'tank', healer: 'healer', rogue: 'rogue', mage: 'mage', necro: 'necromancer', paladin: 'paladin', ranger: 'ranger', bard: 'bard' };
const CLS = ['tank', 'healer', 'rogue', 'mage', 'necro', 'paladin', 'ranger', 'bard'];
const PAID = ['paladin', 'ranger', 'bard'];
const SIDES = ['covenant', 'radiant', 'tide', 'mercy', 'unsworn'];
const BAD = /(fuck|shit|cunt|nigg|fag|rape|nazi|hitler|bitch|whore|dick|cock|puss|slut|porn|retard|jizz|dildo|penis|vagin|cumsh|cumsl)/i;
// Short words that are rude alone but sit inside real names (Cumberland), so only whole words count (v125).
const BADW = /(^|[ '\-])(cum+s?|cumming|tits?|boobs?|anal|sexy?)([ '\-]|$)/i;
const res = (c, b) => ({ statusCode: c, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
// Build card (v130, John 26 Nov 2026): a hero's steady damage, health, healing and Piercing, so a borrowed copy fights
// like the real hero. Saves live on the player's device, so only finite numbers are kept; the borrowing game also caps
// a card at 2x its own hero (GUEST_CAP in core.js), so a faked card can't carry anyone.
const num = v => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.min(v, 1e300) : 0);
const cardOf = b => { if (!b || typeof b !== 'object') return null; const c = { d: num(b.d), h: num(b.h), hl: num(b.hl), pc: Math.min(1, num(b.pc)), t: Math.min(10, num(b.t) | 0) }; return c.h > 0 ? JSON.stringify(c) : null; };
const heroOut = i => ({ id: i.pid.S, name: i.name.S, cls: i.cls.S, level: Number(i.lv.N), floor: Number(i.fl.N), side: i.sd ? i.sd.S : 'unsworn', on: Date.now() - Number(i.seen.N) < 18e4, pf: i.pf ? JSON.parse(i.pf.S) : null, wd: i.wd ? JSON.parse(i.wd.S) : null, w: i.wv && i.wv.N === '1' ? i.wl.S : '', np: i.np ? +i.np.N : 0, bp: i.bp ? JSON.parse(i.bp.S) : null, ni: i.noinv ? 1 : 0 });
// Unique names (John, 26 Nov 2026): one hero per name, ignoring case, spaces, hyphens and apostrophes
// ("Pak-Tusjet" = "paktusjet"). Banned players keep their name reserved. Checked only when a player takes a new name,
// so a name already held by two players (from before this rule) keeps syncing until an admin renames one.
const nkey = n => String(n || '').toLowerCase().replace(/[^a-z]/g, '');
async function nameTaken(name, mine) { // mine: this account's own pids (Normal + Hardcore), which may share a name
  const k = nkey(name); let x;
  do {
    const r = await db.send(new ScanCommand({ TableName: T, ProjectionExpression: 'pid, #n, bn', ExpressionAttributeNames: { '#n': 'name' }, ExclusiveStartKey: x }));
    if ((r.Items || []).some(i => !mine.includes(i.pid.S) && nkey((i.name || i.bn || {}).S) === k)) return true;
    x = r.LastEvaluatedKey;
  } while (x);
  return false;
}
// Hardcore record shown on the Hardcore board: deaths, hero falls, wipes, best floor of the current run, best ever.
const hxOf = x => { x = x && typeof x === 'object' ? x : {}; const k = v => Math.min(1e7, num(v) | 0); return JSON.stringify({ n: k(x.n), hf: k(x.hf), w: k(x.w), run: k(x.run), best: k(x.best) }); };
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
// Public profile (v132, John 26 Nov 2026): ps is the showcase the game sends (combat stats, worn gear, records, party).
// Owners hide parts of their profile with pf.h (set through PUT /profile); hidden parts never leave the server.
const str = (v, n) => String(v == null ? '' : v).replace(/[<>"\u0000-\u001f]/g, '').slice(0, n);
const RAR = ['common', 'fine', 'rare', 'epic', 'set', 'legend', 'mythic'];
function showOf(p) {
  if (!p || typeof p !== 'object') return null;
  const o = {}, s = p.s, r = p.r;
  if (s && typeof s === 'object') o.s = { d: Math.round(num(s.d)), h: Math.round(num(s.h)), hl: Math.round(num(s.hl)) };
  if (Array.isArray(p.g)) o.g = p.g.slice(0, 14).filter(Array.isArray).map(x => [str(x[0], 8), str(x[1], 40), RAR.includes(x[2]) ? x[2] : 'common', Math.min(99, num(x[3]) | 0)]);
  if (r && typeof r === 'object') o.r = { k: Math.floor(num(r.k)), b: Math.floor(num(r.b)), c: Math.floor(num(r.c)), t: Math.floor(num(r.t)), f: Math.min(999, num(r.f) | 0), rk: Math.floor(num(r.rk)) };
  if (Array.isArray(p.pa)) o.pa = p.pa.slice(0, 4).filter(Array.isArray).map(x => [str(x[0], 20), CLS.includes(x[1]) ? x[1] : 'tank']);
  // v209: the walking pet as [kind, rarity, growth 0-2], for the window behind a name in chat. Hidden along with the party.
  if (Array.isArray(p.pt) && /^[a-z]{2,12}$/.test(p.pt[0]) && RAR.includes(p.pt[1])) o.pt = [p.pt[0], p.pt[1], Math.min(2, num(p.pt[2]) | 0)];
  const j = JSON.stringify(o); return j.length > 2 && j.length < 2500 ? j : null;
}
function pub(i, o, party) {
  const h = o.pf && Array.isArray(o.pf.h) ? o.pf.h : [], x = k => h.includes(k);
  let ps = null; try { ps = i.ps ? JSON.parse(i.ps.S) : null; } catch (e) {}
  if (ps) { if (x('st')) delete ps.s; if (x('gr')) delete ps.g; if (x('rc')) delete ps.r; if (x('pa')) { delete ps.pa; delete ps.pt; } }
  o.ps = ps;
  if (x('fl')) o.floor = 0; if (x('np')) o.np = 0; if (x('on')) o.on = false; if (x('w')) o.w = '';
  if (o.pf) { if (x('b')) o.pf.b = ''; if (x('e')) o.pf.e = []; delete o.pf.h; }
  if (x('st') && !party) o.bp = null; // borrowed heroes in your own party still get their build card to fight with
  return o;
}
exports.handler = async (e) => {
  const cl = e.requestContext.authorizer && e.requestContext.authorizer.jwt && e.requestContext.authorizer.jwt.claims;
  if (!cl || !cl.sub) return res(401, { error: 'not signed in' });
  // v142 Hardcore: ?hc=1 is the account's Hardcore slot, its own hero (pid of '<sub>#hc', row flag hc). Hardcore and
  // Normal heroes never see each other on the Guild board, so nobody borrows across the wall.
  const hc = (e.queryStringParameters || {}).hc === '1', me = pidOf(hc ? cl.sub + '#hc' : cl.sub), rk = e.routeKey;
  const sameMode = i => !!(i.hc && i.hc.N === '1') === hc;
  let b = {};
  if (e.body) { try { b = JSON.parse(e.isBase64Encoded ? Buffer.from(e.body, 'base64').toString() : e.body); } catch (x) { return res(400, { error: 'bad json' }); } }
  if (rk === 'PUT /hero') {
    // rf: the channel tag (?ref=) the player first arrived with, kept once, to count players per channel.
    const name = String(b.name || '').trim();
    if (!/^[A-Za-z][A-Za-z '\-]{1,15}$/.test(name) || BAD.test(name.replace(/[^a-z]/gi, '')) || BADW.test(name)) return res(400, { error: 'name' });
    if (!CLS.includes(b.cls)) return res(400, { error: 'class' });
    // v140 (John 27 Nov): a Sigil class (Paladin; v199 Ranger and Bard) is bought once per account; a hero shows as one only if the wallet owns it.
    if (PAID.includes(b.cls) && W) { const w = (await db.send(new GetItemCommand({ TableName: W, Key: { userId: { S: cl.sub } }, ProjectionExpression: '#o', ExpressionAttributeNames: { '#o': 'own' } }))).Item; if (!(w && w.own && w.own.SS.includes('c.' + b.cls))) return res(403, { error: b.cls }); }
    const cur = (await db.send(new GetItemCommand({ TableName: T, Key: { pid: { S: me } }, ProjectionExpression: '#n, fl', ExpressionAttributeNames: { '#n': 'name' } }))).Item;
    if (!(cur && cur.name && nkey(cur.name.S) === nkey(name)) && await nameTaken(name, [pidOf(cl.sub), pidOf(cl.sub + '#hc')])) return res(409, { error: 'taken' });
    const floor = Math.max(1, Math.min(100000, Math.floor(Number(b.floor) || 1), await trustedFloor(hc ? cl.sub + '#hc' : cl.sub, cur && cur.fl ? Number(cur.fl.N) : 0)));
    const level = Math.max(1, Math.min(50 + floor * 8, Math.floor(Number(b.level) || 1)));
    const side = SIDES.includes(b.side) ? b.side : 'unsworn', card = cardOf(b.bp), show = showOf(b.ps);
    let r;
    try {
      r = await db.send(new UpdateItemCommand({ TableName: T, Key: { pid: { S: me } },
        UpdateExpression: 'SET #n = :n, cls = :c, lv = :l, fl = :f, sd = :s, seen = :t, recruits = :z, u = :u, rf = if_not_exists(rf, :r)' + (card ? ', bp = :bp' : '') + (show ? ', ps = :ps' : '') + (hc ? ', hc = :hc, hx = :hx' : ''),
        ConditionExpression: 'attribute_not_exists(ban)',
        ExpressionAttributeNames: { '#n': 'name' },
        ExpressionAttributeValues: Object.assign(card ? { ':bp': { S: card } } : {}, show ? { ':ps': { S: show } } : {}, hc ? { ':hc': { N: '1' }, ':hx': { S: hxOf(b.hx) } } : {}, { ':n': { S: name }, ':c': { S: b.cls }, ':l': { N: String(level) }, ':f': { N: String(floor) }, ':s': { S: side }, ':t': { N: String(Date.now()) }, ':z': { N: '0' }, ':u': { S: cl.sub }, ':r': { S: /^[a-z0-9_-]{1,24}$/.test(b.ref || '') ? b.ref : '-' } }),
        ReturnValues: 'UPDATED_OLD' }));
    } catch (x) { if (x.name === 'ConditionalCheckFailedException') return res(403, { error: 'banned' }); throw x; }
    // A brand-new hero is announced in Global chat with their alliance.
    if (CH && !(r.Attributes && r.Attributes.name)) {
      const now = Date.now();
      try { await db.send(new PutItemCommand({ TableName: CH, Item: { pk: { S: 'global' }, sk: { S: now.toString(36).padStart(9, '0') + crypto.randomBytes(3).toString('hex') }, from: { S: 'sys' }, name: { S: 'Lanternhold' }, cls: { S: 'sys-' + side },
        text: { S: name + ' took up the lantern for ' + SIDE_NAME[side] + ' as a ' + (hc ? 'Hardcore ' : '') + CLS_NAME[b.cls] + '. Welcome to the deep!' }, ttl: { N: String(Math.floor(now / 1000) + 7 * 86400) } } })); } catch (x) {}
    }
    const old = r.Attributes && r.Attributes.recruits;
    return res(200, { ok: true, id: me, recruits: old ? Number(old.N) : 0 });
  }
  if (rk === 'GET /heroes') {
    const qs = e.queryStringParameters || {};
    // v184 (John, 25 Dec 2026: "the option of viewing another players profile"): one hero's public profile, by id (?v=,
    // from chat and the Ember Ring) or by name (?n=&m=hc|n&c=class, from the boards, which only list names). It goes
    // through pub() as a stranger, so whatever the owner hides stays hidden, build card included. {hero: null} = not found.
    if (qs.v || qs.n) {
      let i = null;
      if (/^[0-9a-f]{16}$/.test(qs.v || '')) i = (await db.send(new GetItemCommand({ TableName: T, Key: { pid: { S: qs.v } } }))).Item;
      else if (nkey(qs.n)) {
        const k = nkey(qs.n), hit = []; let x;
        do {
          const r = await db.send(new ScanCommand({ TableName: T, ExclusiveStartKey: x }));
          hit.push(...(r.Items || []).filter(i => i.name && !i.ban && nkey(i.name.S) === k && !!(i.hc && i.hc.N === '1') === (qs.m === 'hc')));
          x = r.LastEvaluatedKey;
        } while (x);
        // Two heroes can share a name from before names were unique: the class decides, and if it can't, show nobody.
        const same = hit.length > 1 ? hit.filter(i => i.cls && i.cls.S === qs.c) : hit;
        i = same.length === 1 ? same[0] : null;
      }
      if (!i || !i.name || !i.cls || !i.lv || !i.fl || !i.seen || i.ban) return res(200, { hero: null });
      const o = pub(i, heroOut(i)); o.bp = null; if (i.hc && i.hc.N === '1') o.hc = 1;
      return res(200, { hero: o });
    }
    // ?p=1: only the party's own rows, for the game's timed card refresh (v132), so it never scans the board.
    const r = qs.p === '1' ? { Items: [] } : await db.send(new ScanCommand({ TableName: T, Limit: 300 }));
    const cut = Date.now() - 30 * 864e5;
    let list = (r.Items || []).filter(i => i.pid.S !== me && i.name && i.seen && Number(i.seen.N) > cut && sameMode(i))
      .map(i => pub(i, heroOut(i)));
    for (let k = list.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [list[k], list[j]] = [list[j], list[k]]; }
    list.sort((a, c) => c.on - a.on);
    // ?ids=a,b: fresh cards for heroes already in the asker's party, even if the scan missed them.
    const ids = String(qs.ids || '').split(',').filter(x => /^[0-9a-f]{16}$/.test(x) && x !== me).slice(0, 4);
    const party = [];
    for (const id of ids) { try { const g = await db.send(new GetItemCommand({ TableName: T, Key: { pid: { S: id } } })); if (g.Item && g.Item.name && sameMode(g.Item)) party.push(pub(g.Item, heroOut(g.Item), true)); } catch (x) {} }
    return res(200, { heroes: list.slice(0, 10), party });
  }
  if (rk === 'POST /recruit') {
    const id = String(b.heroId || '');
    if (!/^[0-9a-f]{16}$/.test(id) || id === me) return res(400, { error: 'hero' });
    const t = (await db.send(new GetItemCommand({ TableName: T, Key: { pid: { S: id } }, ProjectionExpression: 'hc' }))).Item;
    if (t && !sameMode(t)) return res(403, { error: 'hc' });
    try {
      await db.send(new UpdateItemCommand({ TableName: T, Key: { pid: { S: id } }, UpdateExpression: 'ADD recruits :one',
        ConditionExpression: 'attribute_exists(pid)', ExpressionAttributeValues: { ':one': { N: '1' } } }));
    } catch (x) { if (x.name === 'ConditionalCheckFailedException') return res(404, { error: 'no hero' }); throw x; }
    // party ties for party chat: the leader's room admits the hero's owner, and the owner can find the room
    await db.send(new UpdateItemCommand({ TableName: T, Key: { pid: { S: id } }, UpdateExpression: 'ADD pin :me', ExpressionAttributeValues: { ':me': { SS: [me] } } }));
    await db.send(new UpdateItemCommand({ TableName: T, Key: { pid: { S: me } }, UpdateExpression: 'ADD inv :id', ExpressionAttributeValues: { ':id': { SS: [id] } } }));
    return res(200, { ok: true });
  }
  return res(404, { error: 'not found' });
};