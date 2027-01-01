// node tests/ui/dcstore.ui.js
// The shop inside Discord (?discord=mock): the website's packs, Starter pack and membership are offered at the same
// prices and bought through Discord (startPurchase with the matching SKU); the server claim credits them; phones get a
// "buy on a computer" note instead of a purchase; nothing points at the website store.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('discord store');
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const JWT = 'x.' + b64({ sub: 'abcd-1234-ef', email: 'discord-1@players.born2gamellc.com' }) + '.y';
const AUTH = { AuthenticationResult: { IdToken: JWT, AccessToken: 'a', RefreshToken: 'r', ExpiresIn: 3600 }, access_token: 'dc-token-1', name: 'Testa' };
const SKUS = [['d500', '500 Sigils'], ['d1100', '1100 Sigils'], ['d2400', '2400 Sigils'], ['d6500', '6500 Sigils'], ['dst', 'Starter pack'], ['dsub', 'Lanternholder']].map(([id, name]) => ({ id, name }));
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'covenant'); s.maxFloor = s.maxFloorEver = 20; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const phone of [false, true]) {
    const claims = [], wix = []; let bal = 100, sub = 0;
    const api = async (r, u, body) => {
      const p = new URL(u).pathname, m = r.request().method(), j = o => (r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) }), 1);
      if (/wixapis/.test(u)) { wix.push(u); return; }
      if (p === '/discord/login') return j(AUTH);
      if (p === '/profile' && m === 'GET') return j({ bal, own: ['f.plain'], pass: 0, sub, fp: false });
      if (p === '/discord/claim') { claims.push(JSON.parse(body || '{}')); const bought = await r.request().frame().page().evaluate(() => (window.LH_DISCORD_CALLS || []).filter(c => c[0] === 'startPurchase').map(c => c[1]));
        let added = 0; for (const k of bought.slice(claims.filter(c => c.n).length)) { if (k === 'd500') added += 500; if (k === 'dsub') sub = Date.now() + 3 * 864e5; }
        if (added) claims[claims.length - 1].n = 1; bal += added; return j({ ok: true, added, bonus: 0, bal, sub, dsub: sub }); }
      if (p === '/save' && m === 'PUT') return j({ updated: Date.now() });
    };
    const { ctx, pg, errs } = await boot(br, url, 'computer', mk, { api });
    await ctx.route(/^http:\/\/127\.0\.0\.1/, r => r.continue());
    await pg.addInitScript(s => { window.LH_MOCK_SKUS = s; }, SKUS);
    await pg.goto(url + '?discord=mock' + (phone ? '&mobile=1' : '')); await pg.waitForFunction(() => window.LHDebug && LHDebug.S && LHDebug.S.hero, null, { timeout: 15000 });
    await pg.waitForTimeout(5500); await clear(pg);
    const who = phone ? 'phone' : 'computer';
    T.ok(claims.length >= 1 && claims[0].token === 'dc-token-1', `${who}: after Discord sign-in the game asks the server for Discord purchases (${claims.length})`);
    await pg.evaluate(() => LHDebug.getSigils ? LHDebug.getSigils() : document.querySelector('[data-open=sigils], #sigilbtn, .sigilbtn') && document.querySelector('[data-open=sigils], #sigilbtn, .sigilbtn').click());
    await pg.waitForSelector('#gs-x', { timeout: 5000 }).catch(() => {});
    const shop = await pg.evaluate(() => { const m = document.getElementById('modal'); return { txt: m ? m.textContent : '', packs: [...document.querySelectorAll('#modal [data-pack]')].map(b => b.textContent) }; });
    T.ok(shop.packs.length >= 4 && shop.packs.some(t => /\$4\.99/.test(t)) && shop.packs.some(t => /\$49\.99/.test(t)), `${who}: the website's packs show at the same prices (${shop.packs.length})`);
    T.ok(!/not sold in the Discord version/.test(shop.txt) && !/Sign in with Born 2 Game/.test(shop.txt), `${who}: no "not sold here" note and no website store sign-in`);
    T.ok(/Discord handles the payment/.test(shop.txt), `${who}: says Discord takes the payment`);
    await pg.evaluate(() => { const b = [...document.querySelectorAll('#modal [data-pack]')].find(b => /\$4\.99/.test(b.textContent) && /500/.test(b.textContent)); b.click(); });
    await pg.waitForTimeout(1500);
    const bought = await pg.evaluate(() => (window.LH_DISCORD_CALLS || []).filter(c => c[0] === 'startPurchase').map(c => c[1]));
    if (!phone) {
      T.ok(bought.join() === 'd500', `computer: buying 500 Sigils opens Discord's purchase for the "500 Sigils" SKU (${bought.join() || 'none'})`);
      T.ok(claims.length >= 2 && await pg.evaluate(() => /\+500/.test(document.getElementById('toasts') ? document.getElementById('toasts').textContent : document.body.textContent)), 'computer: after paying, the server claim lands +500 Sigils');
      await pg.evaluate(() => { if (!document.querySelector('#gs-sub')) LHDebug.getSigils && LHDebug.getSigils(); });
      await pg.waitForSelector('#gs-sub', { timeout: 3000 }).catch(() => {});
      await pg.evaluate(() => { const b = document.querySelector('#gs-sub'); if (b) b.click(); }); await pg.waitForTimeout(1500);
      T.ok(await pg.evaluate(() => (window.LH_DISCORD_CALLS || []).some(c => c[0] === 'startPurchase' && c[1] === 'dsub')), 'computer: Subscribe opens Discord\'s purchase for "Lanternholder"');
      T.ok(await pg.evaluate(() => LHDebug.S.sub > Date.now()), 'computer: the Discord membership switches Lanternholder on');
    } else {
      T.ok(!bought.length, 'phone: no purchase is started (Discord sells only on desktop and web)');
      T.ok(/Buy on a computer/.test(await pg.textContent('body')), 'phone: says to buy on a computer');
    }
    T.ok(!wix.length, `${who}: nothing calls the website store (${wix.length})`);
    T.ok(!errs.length, `${who}: no page errors (${errs.slice(0, 2).join('; ')})`);
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
