// node tests/ui/welcome.ui.js   (SHOTS=dir to save screenshots)
// The welcome back page: after time away, one page holds the gold, the fish, the night raid, what is ready and the best next
// step, and none of it also pops up in the corner. Signed out, signed in, a phone that slept, short trips, a new hero.
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('welcome back');
const late = L => { L.setEarly(true); const H = 3600e3, now = Date.now(), s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Returna', 'unsworn'); s.np = 3; s.levels.you = 900; s.hxp = 5e6; s.maxFloor = s.maxFloorEver = 160; s.floor = 150; s.gold = 1e6; s.dust = 500; s.hold = { barracks: 1, forge: 1, tower: 1, gate: 1, maproom: 1 };
  s.stats.playTime = 5000; s.created = 1; s.lastSeen = now - 9 * H; s.srvAt = s.lastSeen; s.srvPt = 5000; s.hw = { at: now - 2 * H, br: {}, gd: [] };
  let x = 0; for (let i = 1; i < 12; i++) x += L.fishNeed(i); s.fish = { at: now - 9 * H, x, sc: 900, pr: 4, pole: 'willow', poles: { willow: [] }, box: 0, pool: L.FISH_POOLS[0].id, log: {}, bag: [] };
  const ids = L.MEMBERS.filter(m => !m.uniq && !m.player && !m.guest).map(m => m.id).slice(0, 3); for (const id of ids) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 300; }
  const e = L.expState(s), o = e.offers.find(y => y.d === 'easy') || e.offers[0]; e.offers = e.offers.filter(y => y !== o); e.runs.push({ o, team: [ids[0]], at: now - 8 * H, end: now - 3 * H, ok: true, fell: [], p: 0.9 });
  const p = L.petsOf(s); p.first = 1; p.nest.push({ id: 'e1', k: 'ember', r: 'common', src: 'chest', warm: now - 9 * H, done: now - H }); return s; };
const fresh = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Newa', 'unsworn'); s.levels.you = 5; s.maxFloor = s.maxFloorEver = 6; s.floor = 5; s.gold = 0; s.lastSeen = Date.now() - 2 * 3600e3; return s; };
const trip = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Shorta', 'unsworn'); s.levels.you = 30; s.maxFloor = s.maxFloorEver = 60; s.floor = 59; s.lastSeen = Date.now() - 120e3; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  const txt = pg => pg.evaluate(() => document.getElementById('modal').hidden ? '' : document.getElementById('modalbody').innerText);
  const up = pg => pg.waitForFunction(() => !document.getElementById('modal').hidden && /Welcome back/.test(document.getElementById('modalbody').textContent), null, { timeout: 15000 }).then(() => true, () => false);
  const toasts = pg => pg.evaluate(() => [...document.querySelectorAll('#toasts .toast b')].map(b => b.textContent));
  const fits = pg => pg.evaluate(() => { const b = document.getElementById('modalbody'), n = b.querySelector('.wbend').getBoundingClientRect(); return [...b.querySelectorAll('.notice,.wbnews li,.wbmore')].every(e => e.getBoundingClientRect().bottom <= n.top + 1) && b.scrollWidth <= b.clientWidth + 1 && !/undefined|NaN|\[object/.test(b.textContent); });
  const ok = (size, c, m) => T.ok(c, size + ': ' + m);
  for (const size of ['desktop', 'phone']) {
    const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/' + n + '-' + size + '.png' }); };
    { const { ctx, pg, errs } = await boot(br, url, size, late);
      ok(size, await up(pg), 'the page opens after nine hours away'); await pg.waitForTimeout(600); const t = await txt(pg);
      ok(size, /\+[\d.,]+\S* gold/.test(t) && /fish caught/.test(t), 'gold and fish on top'); ok(size, /Best next step/i.test(t) && /An expedition is back/.test(t) && /egg is ready/.test(t), 'what is ready');
      ok(size, /The wall held|is broken/.test(t), 'the night raid is on the page'); const ts = await toasts(pg); ok(size, !ts.some(x => /wall held|warband|basket|expedition/i.test(x)), 'nothing on the page also pops up (' + ts.join(', ') + ')');
      ok(size, await fits(pg), 'nothing cut off'); await shot(pg, 'page');
      const bell = await pg.evaluate(() => JSON.parse(localStorage.getItem('lh_notes') || '[]').map(x => x.title)); ok(size, bell.some(x => /wall held|warband/.test(x)), 'the raid is in the bell too');
      await pg.locator('#modal .notice', { hasText: 'An expedition is back' }).click(); await pg.waitForTimeout(400); ok(size, await pg.evaluate(() => document.getElementById('modal').hidden && !!document.querySelector('[data-expclaim]') && document.querySelector('[data-expclaim]').getBoundingClientRect().width > 0), 'its button goes straight to the board');
      await pg.click('#btn-todo'); await pg.waitForTimeout(300); ok(size, /An expedition is back/.test(await txt(pg)), 'the Notice Board lists the expedition'); ok(size, !errs.length, 'no page errors (' + errs.join('; ') + ')'); await ctx.close(); }
    { const { ctx, pg } = await boot(br, url, size, fresh); ok(size, await up(pg), 'a new hero gets the page'); await pg.waitForTimeout(300); const t = await txt(pg); ok(size, /Best next step/i.test(t) && await fits(pg), 'with a next step'); await shot(pg, 'new'); await pg.click('#m-ok'); ok(size, await txt(pg) === '', 'Collect closes it'); await ctx.close(); }
  }
  { const { ctx, pg } = await boot(br, url, 'desktop', trip); await pg.waitForTimeout(1200); { const ts = await pg.evaluate(() => JSON.parse(localStorage.getItem('lh_notes') || '[]').map(x => x.title)), t = await txt(pg); T.ok(ts.includes('Welcome back') && t === '', 'two minutes away: a small note, no page (' + ts.join(', ') + ' / ' + t.slice(0, 80) + ')'); }; // then the computer sleeps
    const jump = async m => { await pg.evaluate(m => { const n = Date.now; Date.now = () => n() + m * 6e4; }, m); await pg.waitForTimeout(1200); };
    await jump(10); T.ok(await txt(pg) === '', 'ten minutes asleep: no page'); await pg.evaluate(() => document.getElementById('btn-todo').click()); await jump(120); T.ok(/Notice Board/.test(await txt(pg)), 'an open window is never replaced'); await pg.click('#td-x');
    T.ok(await up(pg) && /2h/.test(await txt(pg)), 'two hours asleep: the page opens once that window is closed'); await ctx.close(); }
  { const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = 'x.' + b64({ sub: 't', email: 'test@example.com' }) + '.y'; let held = 0;
    const api = async (r, u) => { if (!/execute-api/.test(u) || new URL(u).pathname !== '/save') return false; if (r.request().method() !== 'PUT') { await r.fulfill({ status: 404, body: '' }); return true; } if (held) await new Promise(k => setTimeout(k, 1500)); held++; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ updated: Date.now() }) }); return true; };
    const { ctx, pg, errs } = await boot(br, url, 'desktop', late, { api, ls: { 'lanternhold.session.v1': { id: jwt, exp: Date.now() + 864e5, refresh: 'r', email: 'test@example.com' } } });
    T.ok(await up(pg), 'signed in: the page opens once the account settles the time away'); await pg.waitForTimeout(300); const t = await txt(pg), ts = await toasts(pg); T.ok(/fish caught/.test(t) && /wall held|is broken/.test(t) && !ts.some(x => /wall held|warband|basket/.test(x)), 'signed in: fish and raid on the page, not in the corner (' + ts.join(', ') + ')'); T.ok(!errs.length, 'signed in: no page errors ' + errs.join('; ')); await ctx.close(); }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
