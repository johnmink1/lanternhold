// node tests/ui/discord.ui.js   (SHOTS=dir to save screenshots)
// The game inside Discord (Activity frame), run with ?discord=mock: a new Discord player gets the welcome choices and can
// start a hero; a linked player signs in by themselves, nothing asks for a host Discord's frame would block, every main
// tab fits the frame on a computer and on a phone, and friends see the floor and hero under the player's name.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const { devices } = require('playwright');
const T = suite('discord');
const SIZES = { computer: { viewport: { width: 1152, height: 648 } }, phone: Object.assign({}, devices['iPhone 13'], { viewport: { width: 390, height: 700 } }) };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const JWT = 'x.' + b64({ sub: 'abcd-1234-ef', email: 'discord-1@players.born2gamellc.com' }) + '.y';
const AUTH = { AuthenticationResult: { IdToken: JWT, AccessToken: 'a', RefreshToken: 'r', ExpiresIn: 3600 }, access_token: 't', name: 'Testa' };
// Inside Discord only these hosts are reachable (URL mappings in the developer portal, see discord/boot.js).
const MAPPED = /^(127\.0\.0\.1|nyu3u8gc73\.execute-api\.us-east-1\.amazonaws\.com|cognito-idp\.us-east-1\.amazonaws\.com|war\.born2gamellc\.com)(:\d+)?$/;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'covenant'); s.levels.you = 60; s.maxFloor = s.maxFloorEver = 80; s.floor = 78; s.gold = 1e7;
  for (const [i, id] of ['oduya', 'moss'].entries()) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 50; L.seat(s, id, i + 1); } return s; };
const fake = linked => async (r, u) => {
  const p = new URL(u).pathname, m = r.request().method(), body = r.request().postData() || '';
  if (p === '/discord/login') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(linked || /create/.test(body) ? AUTH : { link: 1, access_token: 't', name: 'Testa' }) }), 1;
  if (p === '/save' && m === 'PUT') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ updated: Date.now() }) }), 1;
};
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of Object.keys(SIZES)) {
    const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/discord-' + n + '-' + size + '.png' }); };
    // a new Discord player: welcome choices, then the new-hero screen signed in
    { const ctx = await br.newContext(Object.assign({ deviceScaleFactor: 1 }, SIZES[size])), hosts = new Set(), errs = [], api = fake(false);
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, async r => { const u = new URL(r.request().url()); hosts.add(u.host); if (/execute-api/.test(u.host) && await api(r, r.request().url())) return; r.fulfill({ status: 404, body: '' }); });
      const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto(url + '?discord=mock'); await pg.waitForSelector('#dc-new', { state: 'attached', timeout: 15000 });
      const txt = await pg.textContent('#modal'); T.ok(/Start a new hero/.test(txt) && /I already play/.test(txt) && /Born 2 Game/.test(txt), `${size}: a new Discord player gets the three welcome choices`);
      await pg.evaluate(() => { const i = document.getElementById('lh-intro'); if (i) i.remove(); }); await shot(pg, 'welcome');
      await pg.evaluate(() => document.getElementById('dc-new').click()); await pg.waitForTimeout(1500);
      T.ok(/no hero yet/.test(await pg.textContent('#modal')), `${size}: Start a new hero signs in and opens the new-hero screen`);
      const bad = [...hosts].filter(h => !MAPPED.test(h)); T.ok(!bad.length, `${size}: no request to a host Discord blocks (${bad.join(', ') || 'none'})`);
      T.ok(!errs.length, `${size}: no page errors for a new player (${errs.slice(0, 2).join('; ')})`); await ctx.close(); }
    // a linked player: signed in by Discord, tabs fit, presence shows
    { const { ctx, pg, errs } = await boot(br, url, size, mk, { api: fake(true) }); const hosts = new Set();
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, async r => { hosts.add(new URL(r.request().url()).host); return r.fallback(); });
      await ctx.route(/^http:\/\/127\.0\.0\.1/, r => r.continue()); // the boot() route would answer 404 to any local file named discord
      await pg.goto(url + '?discord=mock'); await pg.waitForFunction(() => window.LHDebug && LHDebug.S && LHDebug.S.hero, null, { timeout: 15000 }); await pg.waitForTimeout(6500);
      T.ok(await pg.evaluate(() => !!localStorage.getItem('lanternhold.session.v1')), `${size}: a linked Discord player is signed in without a form`);
      const pres = await pg.evaluate(() => (window.LH_DISCORD_CALLS || []).filter(c => c[0] === 'setActivity').map(c => c[1]));
      T.ok(pres.length >= 1 && /^Floor \d+ · /.test(pres[0].details) && /power level \d+/.test(pres[0].state), `${size}: friends see the floor and hero in Discord (${pres[0] ? pres[0].details + ' / ' + pres[0].state : 'nothing sent'})`);
      await clear(pg); await shot(pg, 'main');
      const tabs = await pg.evaluate(() => [...document.querySelectorAll('.tabs [data-tab]')].filter(b => b.offsetParent).map(b => b.dataset.tab));
      for (const t of tabs) { await pg.evaluate(t => document.querySelector('.tabs [data-tab=' + t + ']').click(), t); await pg.waitForTimeout(400); await clear(pg);
        const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); T.ok(over <= 0, `${size}: the ${t} tab fits Discord's frame (${over}px over)`); }
      T.ok(!(await pg.evaluate(() => { const b = document.getElementById('btn-full'); return b && !b.hidden; })), `${size}: no Full screen button (Discord has its own)`);
      const bad = [...hosts].filter(h => !MAPPED.test(h)); T.ok(!bad.length, `${size}: no request to a host Discord blocks while playing (${bad.join(', ') || 'none'})`);
      T.ok(!errs.length, `${size}: no page errors while playing (${errs.slice(0, 2).join('; ')})`); await ctx.close(); }
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
