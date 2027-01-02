// Lanternhold Hall of Fame (v131, John, 26 Nov 2026: "a Hall of Fame section ... Start to NP+1 (time), most net worth
// (gold), best in class (power level + gear rating), boss kills"). GET /hof, public like GET /leaderboard.
// It reads the public hero rows only: name, class, power level (lv), NP+ tier and time (np/npAt, stamped by np.js),
// c0 (first start time the server saw) and hf (record numbers save.js copies from each synced save). Banned heroes
// and heroes unseen for 60 days are left out. Hidden feats are never counted (save.js drops them), and nothing here
// says who was first to NP+1. Admins' heroes are left out (John, 26 Nov 2026). Top 3 per category; the answer is
// kept for 2 minutes.
// v143 Hardcore (John, 27 Nov 2026): Hardcore heroes get their own Hall of Fame (hc: the same lists, Hardcore heroes
// only). The main lists still leave them out.
// v209 fishing (John, 1 Jan 2027): `fish` holds the fishing boards (lv: top 10 by fishing XP, big: top 10 heaviest fish) and
// Marlow's Cup: cups[month] = { n anglers, top: 10 rows with their fish, v: every score } for the last 12 contests. A
// contest keeps everyone who entered it, also heroes unseen for 60 days, so past results never change.
const { DynamoDBClient, ScanCommand } = require('@aws-sdk/client-dynamodb');
const { CognitoIdentityProviderClient, ListUsersInGroupCommand } = require('@aws-sdk/client-cognito-identity-provider');
const FC = require('./fishcup'), CO = require('./cookoff');
const db = new DynamoDBClient({}), idp = new CognitoIdentityProviderClient({});
const T = process.env.HEROES, POOL = process.env.POOL, CLS = ['tank', 'healer', 'rogue', 'mage', 'necro', 'paladin', 'ranger', 'bard'];
let body = '', at = 0;
// Ties go to whoever got there first: at(r) is when the hero reached the value (feats: hf.fa), else the hero's start.
const top = (rows, val, asc, k, at) => rows.map(r => [r, val(r), (at && at(r)) || r.ts]).filter(x => x[1] > 0)
  .sort((a, b) => (asc ? a[1] - b[1] : b[1] - a[1]) || a[2] - b[2]).slice(0, k || 3).map(([r, v]) => ({ name: r.name, cls: r.cls, v }));
exports.handler = async () => {
  if (!body || Date.now() - at > 120000) {
    const items = []; let k;
    do { const r = await db.send(new ScanCommand({ TableName: T, ExclusiveStartKey: k })); items.push(...(r.Items || [])); k = r.LastEvaluatedKey; } while (k);
    // If the admin list can't be read, show nothing rather than risk listing an admin.
    const adm = new Set(((await idp.send(new ListUsersInGroupCommand({ UserPoolId: POOL, GroupName: 'admins' }))).Users || []).map(u => u.Username));
    const cut = Date.now() - 60 * 864e5, rows = [], hrows = [], cups = {}, hcups = {}, offs = {}, hoffs = {};
    for (const i of items) {
      if (!i.name || i.ban || (i.u && adm.has(i.u.S))) continue;
      const fc = FC.cups(i), to = i.hc ? hcups : cups; for (const m in fc) (to[m] = to[m] || []).push({ name: i.name.S, cls: i.cls ? i.cls.S : '', v: fc[m].v, e: fc[m].e, t: fc[m].t });
      const oc = CO.offs(i), ot = i.hc ? hoffs : offs; for (const m in oc) (ot[m] = ot[m] || []).push({ name: i.name.S, cls: i.cls ? i.cls.S : '', v: oc[m].v, e: oc[m].e, t: oc[m].t });
      if (!i.hf || !i.seen || +i.seen.N < cut) continue;
      let h; try { h = JSON.parse(i.hf.S); } catch (e) { continue; }
      const c0 = i.c0 ? +i.c0.N : 0, np = i.np ? +i.np.N : 0;
      (i.hc ? hrows : rows).push({ name: i.name.S, cls: i.cls ? i.cls.S : '', lv: i.lv ? +i.lv.N : 0, np, ts: c0 || Date.now(), h, fas: i.fas ? +i.fas.N : 0,
        fast: np >= 1 && h.n1 > c0 && c0 > 0 ? h.n1 - c0 : 0 });
    }
    const hall = (rows, cups, offs) => {
    const out = {
      fast: top(rows, r => r.fast, true),
      rich: top(rows, r => r.h.g),
      boss: top(rows, r => r.h.bk),
      // Ties go to power level, never to who got there first, so this never points at the First Dawn.
      np: rows.filter(r => r.np > 0).sort((a, b) => b.np - a.np || b.lv - a.lv).slice(0, 3).map(r => ({ name: r.name, cls: r.cls, v: r.np })),
      kills: top(rows, r => r.h.ki),
      earned: top(rows, r => r.h.ge),
      feats: top(rows, r => r.h.ft, false, 3, r => r.fas || r.h.fa), // v166: server-stamped time (save.js fas) first
      time: top(rows, r => r.h.pt),
      // v164 (John, 5 Dec 2026: "a leaderboard for top embers"): top 10 by Embers earned, all time (save.js hf.em).
      embers: top(rows, r => r.h.em, false, 10),
      cls: {}, n: rows.length,
      fish: { lv: top(rows, r => r.h.fx, false, 10).map(p => ({ name: p.name, cls: p.cls, v: FC.level(p.v) })), big: [], cups: {} },
      // v214: cooking level top 10, and Hesper's Cook-Off in the same shape as the Cup.
      cook: { lv: top(rows, r => r.h.kx, false, 10).map(p => ({ name: p.name, cls: p.cls, v: CO.level(p.v) })), offs: {} },
    };
    for (const c of CLS) {
      const b = rows.filter(r => r.cls === c).sort((a, z) => z.lv - a.lv || (z.h.gr || 0) - (a.h.gr || 0) || a.ts - z.ts)[0];
      if (b) out.cls[c] = { name: b.name, lv: b.lv, gr: b.h.gr || 0 };
    }
    out.fish.big = rows.filter(r => Array.isArray(r.h.fw)).sort((a, b) => b.h.fw[2] - a.h.fw[2] || a.ts - b.ts).slice(0, 10).map(r => ({ name: r.name, cls: r.cls, v: r.h.fw[2], e: r.h.fw }));
    for (const [from, to] of [[cups, out.fish.cups], [offs, out.cook.offs]]) for (const m of Object.keys(from).sort().slice(-12)) {
      const l = from[m].sort((a, b) => b.v - a.v || a.t - b.t);
      to[m] = { n: l.length, top: l.slice(0, 10).map(({ name, cls, v, e }) => ({ name, cls, v, e })), v: l.slice(0, 1000).map(x => x.v) };
    }
    return out;
    };
    const out = hall(rows, cups, offs); out.hc = hall(hrows, hcups, hoffs);
    body = JSON.stringify(out); at = Date.now();
  }
  return { statusCode: 200, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=120' }, body };
};
