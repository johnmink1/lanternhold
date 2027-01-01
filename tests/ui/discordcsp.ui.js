// node tests/ui/discordcsp.ui.js
// Discord's Activity frame serves the game with a Content-Security-Policy that allows only same-origin script files
// (script-src 'self' 'unsafe-eval' 'nonce-…'): every inline <script> is blocked there. On 1 Jan 2027 that silently turned
// off the Discord loader, the account settings and the build id, so John's Activity showed the website sign-in
// ("Could not reach the Born 2 Game store"). This loads the game in ?discord=mock under the same policy (the mock skips
// Discord's URL rewriting, so the four mapped hosts are allowed here as they are through the proxy).
const { chromium, serve } = require('./lib');
const { suite } = require('../lib');
const fs = require('fs'), path = require('path');
const T = suite('discord csp');
const CSP = "default-src 'self'; script-src 'self' 'unsafe-eval' 'nonce-TEST'; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data: https://war.born2gamellc.com; font-src 'self' data:; connect-src 'self' data: blob: https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com https://cognito-idp.us-east-1.amazonaws.com https://war.born2gamellc.com; media-src 'self' blob: data:";
(async () => {
  const html = fs.readFileSync(path.join(__dirname, '../../lanternhold/index.html'), 'utf8');
  T.ok(!/<script>(?!\s*<\/script>)/.test(html) && !/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'index.html has no inline script (Discord blocks them)');
  const { srv, url } = await serve(); const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1152, height: 648 } }), blocked = [], errs = [];
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => /\/discord\/login$/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ link: 1, access_token: 't', name: 'Testa' }) }) : r.fulfill({ status: 404, body: '' }));
  await ctx.route(/\/index\.html/, async r => { const res = await r.fetch(); r.fulfill({ response: res, headers: Object.assign({}, res.headers(), { 'content-security-policy': CSP }) }); });
  const pg = await ctx.newPage();
  pg.on('console', m => { if (/Content Security Policy/.test(m.text())) blocked.push(m.text().slice(0, 140)); });
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(url + '?discord=mock'); await pg.waitForTimeout(3000);
  const st = await pg.evaluate(() => ({ dc: !!window.LH_DISCORD, cloud: !!(window.LH_CLOUD && window.LH_CLOUD.clientId), build: window.LH_BUILD || '', welcome: !!document.getElementById('dc-new') }));
  T.ok(st.dc, 'the Discord glue loads under Discord\'s policy');
  T.ok(st.cloud, 'account settings load (sign-in and cloud saves work)');
  T.ok(/^\d{12}$/.test(st.build), 'the build id loads (updates can reload the game)');
  T.ok(st.welcome, 'a new Discord player gets the Discord welcome, not the website sign-in');
  T.ok(!blocked.length, 'nothing blocked by the policy (' + (blocked[0] || 'none') + ')');
  T.ok(!errs.length, 'no page errors (' + errs.slice(0, 2).join('; ') + ')');
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
