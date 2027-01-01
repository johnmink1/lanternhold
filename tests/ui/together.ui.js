// node tests/ui/together.ui.js   (SHOTS=dir to save screenshots)
// v211: everything that can happen at once, on the busiest day there could be. A signed-in player comes back after a day away
// on a Siege and world boss weekend, with a new update, a Season 1 reward, an unfinished Delve, eggs and expeditions. Windows
// must open one at a time, and Town, the Notice Board and Settings must stay readable on a phone.
process.env.NODE_PATH = [process.env.NODE_PATH, require('path').join(__dirname, '../../infra/test/mock')].filter(Boolean).join(':'); require('module').Module._initPaths();
Object.assign(process.env, { BOSS: 'boss', HEROES: 'heroes', WALLETS: 'wallets' });
const { chromium, serve, boot, clear } = require('./lib'), { suite } = require('../lib');
const T = suite('busiest day'), NOW = Date.parse('2027-01-30T12:30:00Z'), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sess = { refresh: 'r', id: 'x.' + b64({ sub: 'u1', email: 'a@example.com', exp: 9e9 }) + '.y', exp: 9e12, email: 'a@example.com' };
const realNow = Date.now, T0 = realNow(); Date.now = () => NOW + realNow() - T0; // the real Siege and Delve server code, on the busy day
global.__DDB = {}; const wb = require('../../infra/lambda/worldboss.js'), put = (t, k, v) => (global.__DDB[t] = global.__DDB[t] || new Map()).set(JSON.stringify(Object.keys(k).sort().map(n => [n, k[n]])), Object.assign({}, k, v)), S_ = v => ({ S: String(v) }), N_ = v => ({ N: String(v) });
for (let w = 0; w < 3; w++) put('boss', { w: S_('siege#2027-01-29'), s: S_('#w' + w) }, { g0: N_(500), g1: N_(420), g2: N_(60), pl: N_(8) });
const KEY = require('crypto').createECDH('prime256v1').generateKeys('base64url');
const mk = L => { L.setEarly(true); const H = 36e5, now = Date.parse('2027-01-30T12:30:00Z'), s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Returna', 'unsworn'); s.np = 3; s.levels.you = 900; s.hxp = 5e6; s.maxFloor = s.maxFloorEver = 160; s.floor = 150; s.gold = 1e6; s.dust = 500; s.hold = { barracks: 1, forge: 1, tower: 1, gate: 1, maproom: 1 };
  s.stats.playTime = 5000; s.created = 1; s.lastSeen = now - 20 * H; s.srvAt = s.lastSeen; s.srvPt = 5000; s.hw = { at: now - 2 * H, br: {}, gd: [] };
  let x = 0; for (let i = 1; i < 12; i++) x += L.fishNeed(i); s.fish = { at: now - 9 * H, x, sc: 900, pr: 4, pole: 'willow', poles: { willow: [] }, box: 0, pool: L.FISH_POOLS[0].id, log: {}, bag: [] };
  const ids = L.MEMBERS.filter(m => !m.uniq && !m.player && !m.guest).map(m => m.id).slice(0, 3); for (const id of ids) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 300; }
  const e = L.expState(s), o = e.offers[0], o2 = e.offers[1]; e.offers = e.offers.slice(2); e.runs.push({ o, team: [ids[0]], at: now - 8 * H, end: now - 3 * H, ok: true, fell: [], p: 0.9 }, { o: o2, team: [ids[1]], at: now - H, end: now + 5 * H, ok: true, fell: [], p: 0.9 });
  const p = L.petsOf(s); p.first = 1; p.nest.push({ id: 'e1', k: 'ember', r: 'common', src: 'chest', warm: now - 9 * H, done: now - H }); s.loadouts = []; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch({ channel: 'chromium' });
  await Promise.all(['desktop', 'phone'].map(async size => {
    const ok = (c, m) => T.ok(c, size + ': ' + m); let n = null;
    const api = async (r, u, body) => { const q = new URL(u), m = r.request().method(), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, J = o => r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify(o) }).then(() => 1); if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: H }).then(() => 1);
      if (q.pathname === '/save') { if (m === 'PUT') { const b = JSON.parse(body); n = { data: b.data, dv: b.dv, updated: NOW }; return J({ updated: NOW }); } if (n) return J(Object.assign({ hc: 1 }, n)); return 0; }
      if (q.pathname === '/push') return m === 'GET' ? J({ key: KEY, devs: 0 }) : J({ ok: true });
      if (q.pathname === '/profile' && m === 'GET') return J({ bal: 5, own: ['f.plain', 't.first1', 'f.first1', 'e.first1'], pf: null, wl: '', wv: false });
      if (/^\/(siege|delve)/.test(q.pathname)) { const o = await wb.handler({ routeKey: m + ' ' + q.pathname, queryStringParameters: Object.fromEntries(q.searchParams), requestContext: { authorizer: { jwt: { claims: { sub: 'u1' } } } }, body: body || '{}' }); return r.fulfill({ status: o.statusCode, headers: H, contentType: 'application/json', body: o.body }).then(() => 1); }
      return 0; };
    const { ctx, pg, errs } = await boot(br, url, size, mk, { api, ls: { 'lanternhold.session.v1': sess, lh_dark: process.env.DARK ? 'on' : 'off' } });
    const shot = async k => { if (process.env.SHOTS) await pg.screenshot({ path: `${process.env.SHOTS}/${k}-${size}${process.env.DARK ? '-dark' : ''}.png` }); }, S = (f, a) => pg.evaluate(f, a);
    // the same save, loaded on the busy day: older patch notes seen, so the update window is due too
    const sv = await S(src => { const s = (0, eval)('(' + src + ')')(window.LH); s.tut = { i: 99, done: true }; s.seenNotes = s.notesShown = 210; s.story = { seen: {}, queue: [] }; (window.LH.STORY || []).forEach(b => s.story.seen[b.id] = 1); return JSON.stringify(s); }, mk.toString());
    n = null; await ctx.addInitScript(([sv, now]) => { const R = Date, off = now - R.now(); window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }; if (!sessionStorage.getItem('busy')) { sessionStorage.setItem('busy', '1'); localStorage.setItem('lanternhold.save.v1', sv); } window.__seen = []; }, [sv, NOW]);
    const pg2 = await ctx.newPage(); pg2.on('pageerror', e => errs.push(e.message)); await pg.close(); const P = pg2; await P.goto(url); await P.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
    return { size, ok, P, ctx, errs };
  })).then(async all => {
    await Promise.all(all.map(async ({ size, ok, P, ctx, errs }) => {
      const S = (f, a) => P.evaluate(f, a), shot = async k => { if (process.env.SHOTS) await P.screenshot({ path: `${process.env.SHOTS}/${k}-${size}${process.env.DARK ? '-dark' : ''}.png` }); };
      const head = () => S(() => document.getElementById('modal').hidden ? '' : (document.querySelector('#modalbody h2') || {}).textContent || '?'), fits = () => S(() => { const m = document.getElementById('modalbody'); return document.documentElement.scrollWidth <= innerWidth && m.scrollWidth <= m.clientWidth + 1; });
      // 1. windows, one at a time, each closed like a player would
      const seen = []; let quiet = 0;
      for (let i = 0; i < 90 && quiet < 24; i++) { const h = await head(); if (!h) { quiet++; await P.waitForTimeout(500); continue; } quiet = 0; await P.waitForTimeout(700); seen.push(await head()); ok(await fits(), 'the window "' + h + '" fits'); await shot('open' + seen.length);
        if (/Welcome back/.test(h)) ok(await S(() => /Siege/.test(document.getElementById('modalbody').textContent)), 'the welcome page knows the Siege is on');
        await S(() => { const b = [...document.querySelectorAll('#modalbody .btn, #modalbody .iconbtn')].find(x => /^(Collect|Got it|Close|Continue|Not now|×|To the .*)$/i.test(x.textContent.trim())); if (b) b.click(); else document.getElementById('modal').click(); }); await P.waitForTimeout(300); if (await head() === h) await clear(P); }
      console.log(size, 'opened:', seen.join(' | ')); ok(seen.length <= 3 && /Welcome back/.test(seen[0] || ''), 'at most three windows, Welcome back first (' + seen.join(', ') + ')');
      const ts = await S(() => [...document.querySelectorAll('#toasts .toast b')].map(b => b.textContent)); ok(ts.length <= 3, 'few corner pop-ups (' + ts.join(', ') + ')');
      // 2. Town
      await S(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await P.waitForTimeout(2200); await shot('town');
      ok(await S(() => !!document.querySelector('.dvstrip') && !!document.querySelector('.sgstrip') && document.documentElement.scrollWidth <= innerWidth), 'Town shows both strips');
      const map = await S(() => { const m = document.querySelector('.tmap').getBoundingClientRect(), p = document.getElementById('townbox').getBoundingClientRect(); return Math.round(m.top - p.top); }); ok(map < 260, 'the map starts ' + map + ' px down');
      await S(() => document.querySelector('.tmap').scrollIntoView({ block: 'start' })); await shot('townmap');
      // 3. Notice Board, Settings, Leaderboard, Expeditions, Gear
      await S(() => document.getElementById('btn-todo').click()); await P.waitForTimeout(400); ok(await fits(), 'the Notice Board fits'); await shot('notice'); await clear(P);
      await S(() => document.getElementById('btn-settings').click()); await P.waitForTimeout(400); ok(await fits(), 'Settings fits'); await shot('settings'); await clear(P);
      await S(() => { document.querySelector('[data-tab="codex"]').click(); document.querySelector('#codexseg [data-cx="board"]').click(); document.querySelector('#lbseg [data-lb="season"]').click(); }); await P.waitForTimeout(600); ok(await S(() => { const g = document.getElementById('lbseg'); return g.scrollWidth <= g.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth; }), 'the Leaderboard buttons fit'); await shot('board');
      await S(() => document.querySelector('.tabs [data-tab="guild"]').click()); await P.waitForTimeout(600); await shot('guild');
      await S(() => document.querySelector('.tabs [data-tab="gear"]').click()); await P.waitForTimeout(600); await shot('gear');
      await S(() => document.getElementById('btn-menu') && document.getElementById('btn-menu').click()); await P.waitForTimeout(400); await shot('menu');
      ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | ')); await ctx.close();
    }));
  });
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
