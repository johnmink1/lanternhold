// Lanternhold cloud save (GET/PUT/DELETE /save) plus the player activity log (John, 25 Nov 2026: "I need to see what
// they are doing so I can audit and see if they are cheating"). Every PUT also writes one small log row to the trade
// table (pk alog#<pid>, kept 30 days): a few numbers read from the save (gold, Dust, XP, floor, bag size...), the
// server's own clock, and the bell entries the game sent since its last sync. Only admins can read it (admin.js,
// GET /admin/log). No IP address, email or device details are stored; dv is a random id made by the game.
// The log is best effort: if it fails, the save still goes through.
// v131 Hall of Fame (John, 26 Nov 2026): each PUT also copies a few record numbers read from the save onto the
// player's public hero row (hf), and c0 keeps the first start time the server ever saw, so a later edit of
// "created" cannot shorten a Start to NP+1 time. Players appear once they next sync. Best effort, like the log.
// v140 save checks (John, 27 Nov 2026, after Kyvia's edited backups and Chipplin's lost 35 h save; savecheck.js):
// - Each PUT is compared with the last save the server trusted (attribute ck on the save row). A save that gained
//   more gold, floors, hero levels, bag items or Rift tokens than real time allows, built a renovation or found a Curio
//   without spending the gold, or claims an NP+ tier the server never granted, is "held": with SAVECHECK=on it is
//   refused (409 'held') and the trusted save stays; with SAVECHECK=log (the first week) it is saved anyway. Either way
//   a copy goes to held#<pid> for an admin to approve or drop (admin.js), and the activity-log row is marked.
// - Daily snapshots: the first save of each UTC day is copied to snap#<pid> (sk = the day, kept 35 days), and before
//   a save with much less play time replaces the stored one, the stored one is copied too (sk = 'b' + time). Admins
//   restore any copy (admin.js POST /admin/restore). The table also has point-in-time recovery (35 days).
// - Market and Mail sales credit the seller's crd (gold the server knows arrived), which the gold rule allows for.
// v142 Hardcore (John, 27 Nov 2026): ?hc=1 is the account's second save slot. It is stored as its own player
// (userId '<sub>#hc', so its own pid, snapshots, activity log and hero row). hccheck.js refuses a Hardcore save whose
// deaths or lost gear came undone (409 'hcback'), and any save carried between the two slots (409 'hcslot').
// DELETE on the Hardcore slot (start over) keeps the row with an rst stamp, so an old copy can't come back.
// v144 rhythm watch (John, 27 Nov 2026: scripts that click on a timer, e.g. every 15 min for the boss; rhythm.js): the
// game sends a small input summary (bh) with each PUT. Its button history and active hours are kept on the save row
// (rh); flags go on the activity-log row (rf) and, when not just info, onto the Admin Watch list (pk flagidx). Flag only:
// it never refuses a save. RHYTHM=off turns it off.
const D = require('@aws-sdk/client-dynamodb');
const zlib = require('zlib'), crypto = require('crypto');
const SC = require('./savecheck');
const HC = require('./hccheck');
const RH = require('./rhythm');
const FC = require('./fishcup'), CO = require('./cookoff');
const SE = require('./seasons');
const db = new D.DynamoDBClient({});
const { TABLE, TRADE, HEROES, WALLETS } = process.env, MODE = process.env.SAVECHECK || 'log';
const DAY = 864e5, SNAP_DAYS = 35, HELD_DAYS = 30, BACK = 1800;
// Hotfix 15 Dec 2026 (Kyvia, Discord: "Leaderboard doesn't seem to ever update anymore"): in log mode a held save is
// stored but never becomes the reference, so one false gold flag froze the reference for good. Every later save was
// measured from it with at most 73 h of income, so it was held too: Kyvia from 10 Dec 10:08 UTC (a +3.64T auto bounty
// paid at floor 47 right after a Rekindle), Chipplin from 5 Dec. Their leaderboard floor (heroes.js trusted floor),
// Hall of Fame records and daily snapshots stopped. Now, in log mode only, a save held for gold alone becomes the new
// reference once the reference is REANCHOR old. The flag is still kept (held copy, Admin Held list, activity log).
// Floor, NP+, Embers, Ascension, bag, token and buy flags never re-anchor. SAVECHECK=on is unchanged.
// Hotfix 24 Dec 2026 (Kyvia, Discord: "the leaderboard in general seems frozen"): her learned gold multiple (0.0017,
// from post-Rekindle low-floor syncs normalised by her deepest floor) sat 10,000x under her real income (18,800 at
// floor 340 after v175's power jumps), and a held save never taught the check, so every save was held and the board
// moved only once every 6 h. A re-anchor now also learns that sync's multiple, and comes after 10 minutes, so the
// check catches up with a player's real income within a couple of hours instead of never.
const REANCHOR = 10 * 60e3;
const res = (c, b) => ({ statusCode: c, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const pidOf = sub => crypto.createHash('sha256').update('lh:' + sub).digest('hex').slice(0, 16);
const n = v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : 0);
// The numbers the audit view checks. Keys stay short: one row is written per sync.
function parse(data) {
  let s;
  try { s = JSON.parse(data.slice(0, 4) === 'gz1:' ? zlib.gunzipSync(Buffer.from(data.slice(4), 'base64')).toString() : data); } catch (e) { return null; }
  return s && typeof s === 'object' ? s : null;
}
function snap(s) {
  if (!s) return null;
  const t = s.stats || {}, sh = s.shards || {};
  return { g: n(s.gold), d: n(s.dust), k: n(s.kindling), e: n(s.embers), x: n(s.hxp), f: n(s.maxFloorEver), fl: n(s.floor),
    b: Array.isArray(s.bag) ? s.bag.length : 0, ki: n(t.kills), bk: n(t.bossKills), ge: n(t.goldEarned), pt: n(t.playTime),
    ls: n(s.lastSeen), cr: n(s.created), tk: n(s.wbTok), sh: Object.values(sh).reduce((a, v) => a + n(v), 0), np: n(s.np),
    wp: n(s.wagesPaid), hr: s.hires ? Object.keys(s.hires).length : 0, rk: n(t.rekindles), ...(s.hc ? { hc: [n(s.hc.n), n(s.hc.hf), n(s.hc.w), n(s.hc.lostN)] } : {}) };
}
// Gear rating: 100 x the gear bonus of everything the player's own hero wears (core.js gearRating, same numbers).
const RAR = { common: 0.04, fine: 0.08, rare: 0.14, epic: 0.24, set: 0.18, goblin: 0.26, legend: 0.34, mythic: 0.5 };
function gearRating(s) {
  const g = (s.gear || {}).you || {}, bag = s.bag || [], of = u => bag.find(x => x.uid === u);
  const ch = of(g.chest), robe = ch && ch.slot === 'robe'; let t = 0;
  for (const p in g) {
    const it = of(g[p]); if (!it || (p === 'legs' && robe)) continue;
    t += (it.wb != null ? 0.5 : it.rset != null || it.aset ? 0.22 : RAR[it.rar] || 0) * (1 + 0.03 * (it.ilvl || 0)) * (1 + 0.2 * (it.up || 0));
  }
  return Math.round(t * 100);
}
// Feats leave out hidden ones (dawn), so the count never gives a secret away.
function hof(s) {
  const t = s.stats || {}, l = [].concat(s.npLog || []).find(x => x.t === 1);
  return { g: n(s.gold), ge: n(t.goldEarned), bk: n(t.bossKills), ki: n(t.kills), pt: n(t.playTime), gr: gearRating(s),
    ft: Object.keys(s.feats || {}).filter(k => k !== 'dawn').length,
    // v165 (Kyvia, 5 Dec 2026: a hero who ties your feat count jumped ahead of you): when the hero reached their feat
    // count, the newest feat's time (never in the future), so ties on the board go to whoever got there first.
    fa: Math.min(Date.now(), Object.entries(s.feats || {}).reduce((m, [k, v]) => k !== 'dawn' && n(v) > m ? n(v) : m, 0)), n1: l ? n(l.at) : 0, cr: n(s.created),
    // v164 Embers board (John, 5 Dec 2026): Embers earned, all time = left to spend + already spent. Both carry through
    // NP+ and spending never lowers it (the power bonus s.embers resets on each NP+ start, so it is not ranked).
    em: Math.floor(n(s.emberSpend) + n(s.emberSpent)),
    // Season boards (seasons.js): deepest floor of this Riftfall, and the Riftfall.
    f: Math.floor(n(s.maxFloorEver)), np: Math.floor(n(s.np)),
    // v209 fishing boards: fishing XP, kinds caught, heaviest fish (fishcup.js).
    ...FC.records(s), ...CO.records(s) };
}
async function putHof(sub, s) {
  // Only a named, unbanned hero row gets records (a player with no public hero fails the condition, which is fine).
  const h = hof(s), now = Date.now(), [sx, sv] = SE.stamp(now);
  const was = (await db.send(new D.UpdateItemCommand({ TableName: HEROES, Key: { pid: { S: pidOf(sub) } }, UpdateExpression: 'SET hf=:h, c0=if_not_exists(c0,:c)' + sx, ReturnValues: 'ALL_OLD',
    ConditionExpression: 'attribute_exists(#n) AND attribute_not_exists(ban)', ExpressionAttributeNames: { '#n': 'name' },
    ExpressionAttributeValues: { ':h': { S: JSON.stringify(h) }, ':c': { N: String(h.cr || Date.now()) }, ...sv } }))).Attributes;
  // v166 (review of v165): hf.fa comes from the save, so an edited feat date could win a tie. The server keeps its own
  // time instead: fas = when it first saw the hero's current feat count (ftc). Only the first sight ever (no ftc yet)
  // takes the save's time, capped at now; every later rise is stamped with the server clock.
  const up = (expr, cond, vals) => db.send(new D.UpdateItemCommand({ TableName: HEROES, Key: { pid: { S: pidOf(sub) } }, UpdateExpression: expr,
    ConditionExpression: cond, ExpressionAttributeNames: { '#n': 'name' }, ExpressionAttributeValues: vals })).catch(e => { if (e.name !== 'ConditionalCheckFailedException') throw e; });
  // The season race (seasons.js): what this hero gained since the running season opened.
  const s2 = SE.race(was, h, now);
  if (s2) await up('SET s' + SE.at(now).n + '=:x', 'attribute_exists(#n)', { ':x': { S: JSON.stringify(s2) } });
  const f = { N: String(h.ft) };
  await up('SET ftc=:f, fas=:a', 'attribute_exists(#n) AND attribute_not_exists(ftc)', { ':f': f, ':a': { N: String(Math.min(Date.now(), h.fa || Date.now())) } });
  await up('SET ftc=:f, fas=:t', 'attribute_exists(#n) AND ftc < :f', { ':f': f, ':t': { N: String(Date.now()) } });
  // v209 Marlow's Cup: this hero's entry while the contest runs. It only ever goes up, so t is when the score was reached.
  // v214 Hesper's Cook-Off works the same way (cookoff.js). The two never run on the same day.
  const fc = FC.entry(s, Date.now()), oc = fc ? null : CO.entry(s, Date.now()), c = fc || oc, pre = fc ? 'f' : 'o';
  if (c) await db.send(new D.UpdateItemCommand({ TableName: HEROES, Key: { pid: { S: pidOf(sub) } }, UpdateExpression: 'SET #s=:s, #e=:e',
    ConditionExpression: 'attribute_exists(#n) AND attribute_not_exists(ban) AND (attribute_not_exists(#s) OR #s < :s)', ExpressionAttributeNames: { '#n': 'name', '#s': pre + 's' + c.m, '#e': pre + 'e' + c.m },
    ExpressionAttributeValues: { ':s': { N: String(c.v) }, ':e': { S: JSON.stringify({ v: c.v, e: c.e, t: Date.now() }) } } })).catch(e => { if (e.name !== 'ConditionalCheckFailedException') throw e; });
}
async function logSave(sub, now, sv, b, flags, rf) {
  const sn = snap(sv); if (!sn) return;
  let a = ''; try { a = JSON.stringify(Array.isArray(b.acts) ? b.acts.slice(-30) : []).slice(0, 6000); } catch (e) {}
  await db.send(new D.PutItemCommand({ TableName: TRADE, Item: { pk: { S: 'alog#' + pidOf(sub) }, sk: { S: now.toString(36) + crypto.randomBytes(2).toString('hex') },
    at: { N: String(now) }, s: { S: JSON.stringify(sn) }, a: { S: a }, dv: { S: String(b.dv || '').slice(0, 12) }, ...(flags ? { ck: { S: JSON.stringify(flags).slice(0, 2000) } } : {}),
    ...(rf && rf.length ? { rf: { S: JSON.stringify(rf).slice(0, 2000) } } : {}), ...(b.bh && typeof b.bh === 'object' ? { bh: { S: JSON.stringify({ tp: n(b.bh.tp), ss: n(b.bh.ss), tw: n(b.bh.tw), ew: n(b.bh.ew), kr: n(b.bh.kr), ut: n(b.bh.ut), nb: Array.isArray(b.bh.btn) ? b.bh.btn.length : 0 }) } } : {}), ttl: { N: String(Math.floor(now / 1000) + 30 * 86400) } } }));
}
// The first check for a player starts from their activity log (up to 600 rows, 30 days), so it knows their income.
async function seedFrom(sub) {
  const rows = []; let k;
  do {
    const r = await db.send(new D.QueryCommand({ TableName: TRADE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': { S: 'alog#' + pidOf(sub) } }, ScanIndexForward: false, Limit: 200, ExclusiveStartKey: k }));
    for (const i of r.Items || []) { if (i.ck) continue; let x = null; try { x = JSON.parse(i.s.S); } catch (e) {} if (x) rows.push({ at: +i.at.N, s: x }); }
    k = r.LastEvaluatedKey;
  } while (k && rows.length < 600);
  return SC.seed(rows);
}
const gzip = d => (d.slice(0, 4) === 'gz1:' || d.length < 50000 ? d : 'gz1:' + zlib.gzipSync(d).toString('base64'));
const dayOf = t => new Date(t).toISOString().slice(0, 10);
async function copySave(sub, sk, data, now, sv, why) {
  const p = SC.point(sv || {}, now);
  await db.send(new D.PutItemCommand({ TableName: TRADE, Item: { pk: { S: 'snap#' + pidOf(sub) }, sk: { S: sk }, data: { S: gzip(data) }, at: { N: String(now) },
    sum: { S: JSON.stringify({ g: p.g, f: p.f, pt: p.pt, np: p.np, x: p.x, why }) }, ttl: { N: String(Math.floor(now / 1000) + SNAP_DAYS * 86400) } } }));
}
async function liveSlot(sub0, item) {
  const it = item || (await db.send(new D.GetItemCommand({ TableName: TABLE, Key: { userId: { S: sub0 } }, ProjectionExpression: 'ls', ConsistentRead: true }))).Item;
  return it && it.ls ? it.ls.S : '';
}
exports.handler = async (event) => {
  const sub0 = event.requestContext && event.requestContext.authorizer && event.requestContext.authorizer.jwt && event.requestContext.authorizer.jwt.claims.sub;
  if (!sub0) return res(401, { error: 'not signed in' });
  const hc = !!(event.queryStringParameters && event.queryStringParameters.hc === '1'), sub = hc ? sub0 + '#hc' : sub0;
  const method = event.requestContext.http.method;
  const Key = { userId: { S: sub } };
  if (method === 'GET') {
    const r = await db.send(new D.GetItemCommand({ TableName: TABLE, Key }));
    // hc: 1 tells a Hardcore game this server keeps the Hardcore slot apart (an older server would hand back the Normal save).
    if (!r.Item || !r.Item.data || !r.Item.data.S) return r.Item && r.Item.rst ? res(200, { data: '', updated: Number(r.Item.updated.N), rst: Number(r.Item.rst.N), dv: '', hc: hc ? 1 : 0 }) : res(404, { error: 'no save', hc: hc ? 1 : 0 });
    const dv = r.Item.dv ? r.Item.dv.S : '';
    // ?peek=1: only who plays and when it last saved, so a device coming back can check without downloading the save.
    if (event.queryStringParameters && event.queryStringParameters.peek) return res(200, { updated: Number(r.Item.updated.N), dv, hc: hc ? 1 : 0, ls: await liveSlot(sub0, hc ? null : r.Item) });
    // rst: an admin reset this player; games created before it start over
    return res(200, { data: r.Item.data.S, updated: Number(r.Item.updated.N), rst: r.Item.rst ? Number(r.Item.rst.N) : 0, dv, hc: hc ? 1 : 0 });
  }
  if (method === 'PUT') {
    let body = event.body || '';
    if (event.isBase64Encoded) body = Buffer.from(body, 'base64').toString('utf8');
    if (body.length > 300000) return res(413, { error: 'save too large' });
    let b; try { b = JSON.parse(body); } catch (e) { return res(400, { error: 'bad json' }); }
    if (typeof b.data !== 'string') return res(400, { error: 'missing data' });
    const now = Date.now();
    const sv = parse(b.data);
    // One slot live per account (John, 30 Nov 2026): the account row's ls says which save ('n' Normal, 'h' Hardcore)
    // was opened last. A save from the other slot that did not claim is refused with 409 'moved' ("Play here"), so
    // Normal and Hardcore never earn live at the same time on two devices or tabs.
    const mySlot = hc ? 'h' : 'n', slotDv = String(b.dv || '').slice(0, 24);
    if (hc && slotDv && !b.claim) { const ls = await liveSlot(sub0); if (ls && ls !== mySlot) return res(409, { error: 'moved', ls }); }
    // Hardcore: deaths and lost gear never come undone, and no save crosses between the slots (always on).
    let hcd = null;
    if (sv) {
      let prev = null;
      if (hc) { const h = (await db.send(new D.GetItemCommand({ TableName: TABLE, Key, ProjectionExpression: 'hcd', ConsistentRead: true }))).Item; try { prev = h && h.hcd ? JSON.parse(h.hcd.S) : null; } catch (e) {} }
      const hk = HC.check(hc, sv, prev);
      if (!hk.ok) { console.log('hc refused', pidOf(sub), hk.why); return res(409, { error: hk.why === 'hcslot' || hk.why === 'normal' ? 'hcslot' : 'hcback', why: hk.why }); }
      hcd = hc ? hk.hcd : null;
    }
    // The save check reads the trusted reference first (a small read: only ck, crd, the device and the play time).
    let ck = null, crd = 0, chk = null, row = null;
    if (MODE !== 'off' && sv && TRADE) try {
      row = (await db.send(new D.GetItemCommand({ TableName: TABLE, Key, ProjectionExpression: 'ck, crd, dv, updated, rh, ls', ConsistentRead: true }))).Item || null;
      // A save another device's claim already blocks (409 'moved' below) is not checked: the player gets "Play here".
      const moved = row && !b.claim && (row.dv && row.dv.S !== String(b.dv || '').slice(0, 24) || !hc && slotDv && row.ls && row.ls.S !== mySlot);
      if (moved) throw { name: 'moved' };
      if (row && row.ck) ck = JSON.parse(row.ck.S); else if (row) ck = await seedFrom(sub);
      crd = row && row.crd ? Number(row.crd.N) : 0;
      let np = null;
      const last = ck && ck.pts && ck.pts[ck.pts.length - 1];
      if (WALLETS && (Number(sv.np) || 0) > (last ? last.np : 0)) {
        // v143: the wallet is the account's (sub0); a Hardcore save's tier is hnp on it.
        const F = hc ? 'hnp' : 'np', w = (await db.send(new D.GetItemCommand({ TableName: WALLETS, Key: { userId: { S: sub0 } }, ProjectionExpression: F }))).Item;
        np = w && w[F] ? Number(w[F].N) : 0;
      }
      chk = SC.check(ck, sv, now, { crd, np, claim: !!b.claim, dv: String(b.dv || '') });
    } catch (e) { if (e.name !== 'moved') console.log('savecheck', e.name || e.message || e); chk = null; }
    // Rhythm watch (flag only). Reuses the row read above when there was one.
    let rz = null;
    if (sv && b.bh && typeof b.bh === 'object' && process.env.RHYTHM !== 'off') try {
      const rr = row || (await db.send(new D.GetItemCommand({ TableName: TABLE, Key, ProjectionExpression: 'rh' }))).Item;
      let st = null; try { st = rr && rr.rh ? JSON.parse(rr.rh.S) : null; } catch (e) {}
      rz = RH.absorb(st, b.bh, now);
      const big = rz.flags.filter(f => f.lv !== 'info');
      if (big.length && TRADE) {
        rz.st.f0 = rz.st.f0 || now;
        await db.send(new D.PutItemCommand({ TableName: TRADE, Item: { pk: { S: 'flagidx' }, sk: { S: pidOf(sub) + '#s' }, at: { N: String(now) }, f0: { N: String(rz.st.f0) }, n: { N: String(rz.st.n || 1) },
          flags: { S: JSON.stringify(big).slice(0, 3000) }, ...(hc ? { hc: { N: '1' } } : {}), ttl: { N: String(Math.floor(now / 1000) + 30 * 86400) } } }));
        console.log('rhythm', pidOf(sub), big.map(f => f.k).join(','));
      }
    } catch (e) { console.log('rhythm', e.name || e.message || e); rz = null; }
    if (chk && !chk.ok) {
      console.log('held', pidOf(sub), MODE, JSON.stringify(chk.flags));
      try {
        await db.send(new D.PutItemCommand({ TableName: TRADE, Item: { pk: { S: 'held#' + pidOf(sub) }, sk: { S: '0' }, data: { S: gzip(b.data) }, at: { N: String(now) },
          flags: { S: JSON.stringify(chk.flags).slice(0, 4000) }, ref: { S: JSON.stringify(chk.ref || null) }, mode: { S: MODE }, dv: { S: String(b.dv || '').slice(0, 24) },
          ttl: { N: String(Math.floor(now / 1000) + HELD_DAYS * 86400) } } }));
        // one small row per held player, so the Admin tab lists them with one query
        await db.send(new D.PutItemCommand({ TableName: TRADE, Item: { pk: { S: 'heldidx' }, sk: { S: pidOf(sub) }, at: { N: String(now) }, flags: { S: JSON.stringify(chk.flags).slice(0, 2000) },
          mode: { S: MODE }, ttl: { N: String(Math.floor(now / 1000) + HELD_DAYS * 86400) } } }));
      } catch (e) { console.log('held copy', e.name); }
      if (MODE === 'on') {
        if (TRADE) try { await logSave(sub, now, sv, b, chk.flags, rz && rz.flags); } catch (e) {}
        return res(409, { error: 'held', flags: chk.flags.map(f => f.k) });
      }
    }
    // UpdateItem keeps an admin reset stamp (rst); saves from games created before it are refused.
    // One device plays at a time (John, 26 Nov 2026: no races between web, phone and Discord). dv is the game's random
    // device id. A game claims the account when it opens (claim: 1, after it picked the newer save); from then on a save
    // from any other device is refused with 409 'moved', and that device pauses until the player presses Play here.
    const dv = String(b.dv || '').slice(0, 24), claim = !!b.claim && !!dv;
    let cond = '(attribute_not_exists(rst) OR rst <= :c)', vals = { ':d': { S: b.data }, ':u': { N: String(now) }, ':f': { N: String(Number(b.floor) || 0) }, ':c': { N: String(Number(b.created) || 0) } };
    let upd = 'SET #d = :d, updated = :u, floor = :f';
    if (hcd) { upd += ', hcd = :h'; vals[':h'] = { S: JSON.stringify(hcd) }; }
    if (rz) { upd += ', rh = :rh'; vals[':rh'] = { S: JSON.stringify(rz.st) }; }
    if (dv) { upd += ', dv = :v'; vals[':v'] = { S: dv }; if (!claim) cond += ' AND (attribute_not_exists(dv) OR dv = :v)'; }
    else cond += ' AND attribute_not_exists(dv)'; // hotfix 27 Nov 04:47 UTC: an old tab with no device id can't overwrite a newer save
    if (dv && !hc) { vals[':ls'] = { S: mySlot }; if (claim) upd += ', ls = :ls'; else cond += ' AND (attribute_not_exists(ls) OR ls = :ls)'; }
    // Trusted reference: an accepted, clean save becomes the new reference; a held save accepted in log mode does not.
    const lastRef = ck && ck.pts && ck.pts.length ? ck.pts[ck.pts.length - 1].at : now;
    const reanchor = !!(chk && !chk.ok && MODE === 'log' && chk.ck && chk.flags.every(f => f.k === 'gold') && now - lastRef >= REANCHOR);
    if (reanchor) {
      console.log('reanchor', pidOf(sub), Math.round((now - lastRef) / 60e3) + 'min', chk.mul);
      const t = Number(sv.np) || 0; if (chk.mul > 0) chk.ck.h = Object.assign({}, chk.ck.h, { [t]: ((chk.ck.h || {})[t] || []).concat([chk.mul]).slice(-SC.R.KEEP) });
    }
    const day = dayOf(now), snapToday = chk && (chk.ok || reanchor) && chk.ck.sd !== day;
    if (chk && (chk.ok || reanchor)) {
      if (snapToday) chk.ck.sd = day;
      upd += ', ck = :k'; vals[':k'] = { S: JSON.stringify(chk.ck) };
      if (crd) { upd += ' ADD crd :n'; vals[':n'] = { N: String(-crd) }; } // the credits it used; a sale claimed meanwhile stays
    }
    // Before a save with much less play time replaces the stored one (an old copy), keep the stored one.
    const hw = ck && ck.hw, back = sv && hw && (Number((sv.stats || {}).playTime) || 0) < hw.pt - BACK;
    if (back && TRADE) try {
      const old = (await db.send(new D.GetItemCommand({ TableName: TABLE, Key, ProjectionExpression: '#d', ExpressionAttributeNames: { '#d': 'data' } }))).Item;
      if (old && old.data && old.data.S) await copySave(sub, 'b' + new Date(now).toISOString().slice(0, 19), old.data.S, now, parse(old.data.S), 'before an older copy replaced it');
    } catch (e) { console.log('back copy', e.name); }
    try {
      await db.send(new D.UpdateItemCommand({ TableName: TABLE, Key, UpdateExpression: upd,
        ConditionExpression: cond, ExpressionAttributeNames: { '#d': 'data' }, ExpressionAttributeValues: vals }));
    } catch (e) {
      if (e.name !== 'ConditionalCheckFailedException') throw e;
      const r = await db.send(new D.GetItemCommand({ TableName: TABLE, Key }));
      if (r.Item && r.Item.rst && Number(r.Item.rst.N) > (Number(b.created) || 0)) return res(409, { error: 'reset', rst: Number(r.Item.rst.N) });
      return res(409, { error: 'moved', updated: r.Item ? Number(r.Item.updated.N) : 0 });
    }
    // Daily snapshot: the first accepted save of each UTC day.
    // A Hardcore claim marks the account row (only if a Normal save exists: nothing else could be live).
    if (hc && claim) try { await db.send(new D.UpdateItemCommand({ TableName: TABLE, Key: { userId: { S: sub0 } }, UpdateExpression: 'SET ls = :ls', ConditionExpression: 'attribute_exists(userId)', ExpressionAttributeValues: { ':ls': { S: 'h' } } })); } catch (e) { if (e.name !== 'ConditionalCheckFailedException') console.log('live slot', e.name); }
    if (snapToday && TRADE) try { await copySave(sub, day, b.data, now, sv, 'daily'); } catch (e) { console.log('snapshot', e.name); }
    if (TRADE) try { await logSave(sub, now, sv, b, chk && !chk.ok ? chk.flags : null, rz && rz.flags); } catch (e) { console.log('activity log', e.name || e); }
    if (HEROES && sv && !(chk && !chk.ok && !reanchor)) try { await putHof(sub, sv); } catch (e) { console.log('hof', e.name); }
    return res(200, { ok: true, updated: now });
  }
  if (method === 'DELETE') {
    // v156 (John, 1 Dec 2026, dev-tools audit): Erase progress used to delete the whole row, and with it the save
    // check's trusted history (ck). The next upload then had nothing to be measured against, so an edited save went in
    // as the new "trusted" one. Now only the game itself goes: ck, the sale credits (crd) and the rhythm history (rh)
    // stay, so a new game (another `created`) is measured from zero and an old or edited copy from its old points.
    // The erased game is copied to snap#<pid> first (sk 'b' + time, like the copy kept before an older copy replaces a save), so an admin can bring back a mistaken erase.
    const now = Date.now();
    const old = (await db.send(new D.GetItemCommand({ TableName: TABLE, Key, ProjectionExpression: '#d', ExpressionAttributeNames: { '#d': 'data' }, ConsistentRead: true }))).Item;
    if (TRADE && old && old.data && old.data.S) try { await copySave(sub, 'b' + new Date(now).toISOString().slice(0, 19), old.data.S, now, parse(old.data.S), 'before Erase progress'); } catch (e) { console.log('erase copy', e.name); }
    // Hardcore start-over: the row keeps an rst stamp, so a copy made before it is refused (409 'reset'); the deaths
    // record (hcd) goes with the run.
    if (hc) {
      await db.send(new D.UpdateItemCommand({ TableName: TABLE, Key, UpdateExpression: 'SET rst = :n, updated = :n, #d = :e REMOVE hcd, dv, floor',
        ExpressionAttributeNames: { '#d': 'data' }, ExpressionAttributeValues: { ':n': { N: String(now) }, ':e': { S: '' } } }));
      return res(200, { ok: true });
    }
    if (old) try {
      await db.send(new D.UpdateItemCommand({ TableName: TABLE, Key, UpdateExpression: 'SET updated = :n REMOVE #d, dv, ls, floor, hcd', ConditionExpression: 'attribute_exists(userId)',
        ExpressionAttributeNames: { '#d': 'data' }, ExpressionAttributeValues: { ':n': { N: String(now) } } }));
    } catch (e) { if (e.name !== 'ConditionalCheckFailedException') throw e; }
    return res(200, { ok: true });
  }
  return res(405, { error: 'method not allowed' });
};
