// node tests/ui/profileview.ui.js [shots-dir]
// v184 (John, 25 Dec 2026: "the option of viewing another players profile"): names on the leaderboards, the Hall of Fame,
// the world boss list, the Ember Ring and in chat open that player's public profile. The boards look heroes up by name,
// chat and the Ring by id; an older server still answers ids and says the boards open soon; signed out asks to sign in.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('player profiles');
const shots = process.argv[2], ME = '00000000000000aa', KY = '00000000000000bb';
const sess = { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' };
const KYVIA = { id: KY, name: 'Kyvia', cls: 'rogue', level: 812, floor: 366, side: 'radiant', on: true, np: 2, w: '', wd: null, bp: null, ni: 0, pf: { b: 'Deeper than yesterday.', t: 'delver', f: '', c: 'gold', g: '', e: [] },
  ps: { s: { d: 4.2e12, h: 8.8e9, hl: 0 }, g: [['main', 'Lamplighter Knives', 'legend', 9], ['head', 'Hood of the Quiet Stair', 'epic', 4]], r: { k: 912000, b: 5400, c: 8800, t: 2.1e6, f: 74, rk: 26 }, pa: [['Moss', 'healer'], ['Greaves', 'tank']], pt: ['ember', 'epic', 2] } };
const row = (name, cls, floor) => ({ name, cls, level: floor * 2, floor, side: 'radiant' });
const ringRow = (id, n, c, r) => ({ id, n, c, r, w: 9, l: 2, k: [0, 0, 0, 0], m: 0, s: {}, sk: {}, lo: { a: [], p: [] } });
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.grand = Object.assign({}, s.grand, { ring: 1, boss: 1 }); s.floor = 51; s.maxFloor = s.maxFloorEver = 121; s.hiredEver = 5; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const [size, mode] of [['desktop', 'new'], ['phone', 'new'], ['phone', 'old'], ['desktop', 'out']]) {
    const asked = []; let hold = 0;
    const api = async (r, u) => {
      const p = new URL(u).pathname, q = new URL(u).searchParams, ok = b => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }).then(() => 1);
      if (/\/leaderboard$/.test(p)) return ok({ top: [row('Kyvia', 'rogue', 366), row('Chipplin', 'tank', 231), row('Test', 'mage', 121)], online: 2, keeper: null });
      if (/\/hof$/.test(p)) return ok({ n: 2, rich: [{ name: 'Kyvia', cls: 'rogue', v: 1e12 }], boss: [], embers: [{ name: 'Kyvia', cls: 'rogue', v: 11500 }], cls: { rogue: { name: 'Kyvia', lv: 812, gr: 90 } } });
      if (/\/parties$/.test(p)) return ok({ me: ME, parties: [] });
      if (/\/chat$/.test(p)) return ok({ me: ME, msgs: q.get('ch') === 'dm' ? [{ id: '2', from: KY, name: 'Kyvia', cls: 'rogue', text: 'psst', to: ME, toName: 'Test' }] : q.get('ch') === 'global' ? [{ id: '1', from: KY, name: 'Kyvia', cls: 'rogue', text: 'hello all' }] : [] });
      if (/\/boss$/.test(p)) { const now = Date.now(); return ok({ w: { id: '2026-12-25', start: now - 864e5, end: now + 864e5, live: true, next: 0 }, total: 5e9, n: 2, top: [{ name: 'Kyvia', cls: 'rogue', score: 4e9 }], me: { score: 0, last: 0, cl: false, pb: 0 }, prev: { id: '2026-12-18', score: 0, last: 0, cl: false } }); }
      if (/\/arena$/.test(p)) return ok({ me: Object.assign(ringRow(ME, 'Test', 'mage', 1000), { ms: 0, pk: 1000, ll: 0, en: 5, rc: {}, rep: [3], tr: 1000 }), rank: 2, n: 2, top: [ringRow(KY, 'Kyvia', 'rogue', 1240), ringRow(ME, 'Test', 'mage', 1000)], foes: [ringRow(KY, 'Kyvia', 'rogue', 1240)], skills: [], skcost: [], slots: [2, 2], tfoes: [], ttop: [], gear: { fam: {}, sig: {}, order: {} } });
      if (/\/heroes$/.test(p)) { asked.push(q.toString()); if (hold) await new Promise(r => setTimeout(r, hold)); const hit = q.get('v') === KY || q.get('n') === 'Kyvia'; 
        if (q.get('n') === 'Ashfall') return ok({ hero: q.get('m') === 'hc' ? Object.assign({}, KYVIA, { name: 'Ashfall', cls: 'tank', hc: 1 }) : null });
        if (q.get('n') === 'Test') return ok({ hero: Object.assign({}, KYVIA, { name: 'Test', cls: 'tank' }) });
        return ok(mode === 'old' ? { heroes: [], party: q.get('ids') === KY ? [KYVIA] : [] } : { hero: hit ? KYVIA : null }); }
    };
    const { ctx, pg, errs } = await boot(br, url, size, mk, { api, ls: mode === 'out' ? {} : { 'lanternhold.session.v1': sess } });
    const tag = size + ' ' + mode + ': ';
    await pg.waitForTimeout(1500); await clear(pg);
    const text = () => pg.evaluate(() => document.getElementById('modal').hidden ? '' : document.getElementById('modalbody').innerText);
    const profile = async (what, want = /Deeper than yesterday/) => { await pg.waitForFunction(re => new RegExp(re).test(document.getElementById('modalbody').innerText) && !document.getElementById('modal').hidden, want.source, { timeout: 6000 }).catch(() => {}); const t = await text(); T.ok(want.test(t), tag + what + ' (' + t.slice(0, 90).replace(/\n/g, ' ') + ')'); };
    const shot = async n => { if (shots && mode === 'new') await pg.screenshot({ path: `${shots}/${n}-${size}.png` }); };
    const board = v => pg.evaluate(v => { document.querySelector('[data-tab="codex"]').click(); document.querySelector('[data-cx="board"]').click(); document.querySelector('#lbseg [data-lb="' + v + '"]').click(); }, v);
    await board('deep'); await pg.waitForSelector('#boardtop .plink');
    await shot('board');
    const byName = mode === 'new' ? /Deeper than yesterday/ : mode === 'old' ? /open soon/ : /Sign in to see/;
    // The whole row is the target, so tap its far end, not the name.
    const rowBox = await pg.locator('#boardtop li').first(); await rowBox.scrollIntoViewIfNeeded(); const b = await rowBox.boundingBox();
    await rowBox.click({ position: { x: b.width - 20, y: b.height / 2 } }); await profile('leaderboard row opens the profile', byName);
    await shot('profile');
    if (mode === 'new') { const gb = await pg.locator('#bp-gift').boundingBox(); T.ok(gb && gb.height < 70, tag + 'gift button is button sized (' + (gb && Math.round(gb.height)) + ')'); }
    await clear(pg);
    if (mode === 'new') {
      T.ok(/n=Kyvia/.test(asked.join()) && /m=n/.test(asked.join()), tag + 'board looks up by name in the right mode');
      await pg.locator('#boardtop li').nth(1).click(); await profile('a hero the server will not show says so', /can.t be shown/); await clear(pg);
      await pg.locator('#boardtop li.me').click(); await profile('own row opens your own profile', /Test[\s\S]*Power level/); T.ok(!/Gift/.test(await text()), tag + 'no gift button on your own'); await clear(pg);
      // Gulp's list has no Hardcore flag; and an old namesake of yours on a board is not you.
      const link = o => pg.evaluate(o => { const b = document.createElement('button'); b.dataset.seepf = JSON.stringify(o); document.body.appendChild(b); b.click(); b.remove(); }, o);
      await link({ n: 'Ashfall', c: 'tank', any: 1 }); await profile('a Hardcore Gulp feeder is found', /Ashfall[\s\S]*HC/); await clear(pg);
      await link({ n: 'Test', c: 'tank', hc: 0 }); await profile('a namesake of another class is looked up, not taken for you'); await clear(pg);
      await board('hof'); await pg.waitForSelector('#hoftop .hofd');
      await pg.evaluate(() => document.querySelectorAll('#hoftop details').forEach(d => { d.open = true; }));
      for (const sel of ['#hoftop ol .plink', '#hoftop .hofb .plink']) { await pg.locator(sel).first().click(); await profile('Hall of Fame name ' + sel); await clear(pg); }
      await pg.evaluate(async () => { const D = window.LHDebug, w = D.L.wbWindow(Date.now()); D.boss.wb.st = { w: { id: w.id, start: w.start, end: w.end, live: Date.now() < w.end }, total: 5e9, n: 2, top: [{ name: 'Kyvia', cls: 'rogue', score: 4e9 }], me: { score: 0, last: 0, cl: false, pb: 0 }, prev: { id: '2026-12-18', score: 0, last: 0, cl: false } }; D.boss.open(); });
      if (await pg.locator('#modalbody .wbtop .plink').count()) { await pg.locator('#modalbody .wbtop').scrollIntoViewIfNeeded(); await shot('boss'); await pg.locator('#modalbody .wbtop .plink').first().click(); await profile('world boss list opens the profile'); await pg.locator('#bp-x').click(); T.ok(/World boss/.test(await text()), tag + 'Back returns to the world boss'); }
      else T.ok(false, tag + 'world boss list has names');
      await clear(pg);
    }
    if (mode === 'new') {
      await pg.evaluate(() => document.querySelector('[data-tab="ring"]').click()); await pg.waitForTimeout(400);
      await pg.evaluate(() => { document.querySelector('[data-rv="top"]').click(); document.querySelector('[data-rtop="duel"]').click(); }); await pg.waitForSelector('.ringtop .plink'); await shot('ring');
      await pg.locator('.ringtop li').first().click(); await profile('Ember Ring name opens the profile'); await clear(pg);
      // A window closed while the profile loads must not pop back open.
      hold = 700; await pg.locator('.ringtop li').first().click(); await clear(pg); await pg.waitForTimeout(1300); T.ok(!(await text()), tag + 'closing while it loads keeps it closed'); hold = 0;
    }
    if (mode !== 'out') {
      // chat
      if (size === 'phone') { await pg.evaluate(() => document.getElementById('btn-chat').click()); }
      else await pg.locator('[data-dock="global"]').click();
      await pg.locator('.msg .who:visible').first().waitFor(); await pg.locator('.msg .who:visible').first().click();
      if (mode === 'new') { // v209: their hero and pet stand in the window, and filling it in moves nothing
        const at = () => pg.evaluate(() => ['#c-prof', '#c-dm', '#c-mute', '#c-rep'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }));
        const early = await at(); await pg.waitForFunction(() => /floor 366/.test(document.getElementById('c-meta').textContent), null, { timeout: 6000 }).catch(() => {}); await pg.waitForTimeout(900);
        T.ok(/Delver[\s\S]*Online now[\s\S]*floor 366/i.test(await text()), tag + 'name menu shows title, online and floor');
        T.ok(JSON.stringify(early) === JSON.stringify(await at()), tag + 'buttons stay put while it loads'); T.ok(early.every(r => r[3] >= 44), tag + 'buttons are big enough to tap');
        const ink = await pg.evaluate(() => { const c = document.querySelector('.whoscene canvas'), x = c.getContext('2d'), n = (a, b) => { const d = x.getImageData(c.width * a, 0, c.width * (b - a), c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) k++; return k; }; return [n(0.2, 0.55), n(0.6, 0.9)]; });
        T.ok(ink[0] > 2000 && ink[1] > 1000, tag + 'hero and pet are drawn (' + ink + ')');
      }
      await shot('chatmenu');
      if (shots && mode === 'new') { await pg.evaluate(() => document.documentElement.classList.add('dark')); await shot('chatmenu-dark'); await pg.evaluate(() => document.documentElement.classList.remove('dark')); }
      const fit = await pg.evaluate(() => { const m = document.getElementById('modalbody'); return m.scrollWidth <= m.clientWidth + 1; }); T.ok(fit, tag + 'name menu fits');
      await pg.locator('#c-prof').click(); await profile('chat name opens the profile by id'); T.ok(new RegExp('v=' + KY).test(asked.join()), tag + 'asked by id'); await clear(pg);
      if (size === 'desktop') { await pg.locator('[data-dockdm]').first().click(); await pg.locator('.cpop.dm header .plink').waitFor(); await shot('whisper'); await pg.locator('.cpop.dm header .plink').click(); await profile('whisper window opens the profile'); T.ok(!(await pg.evaluate(() => document.querySelector('.cpop.dm').classList.contains('min'))), tag + 'and stays open'); }
      else { await pg.locator('#chatch [data-ch="dm"]').click(); await pg.locator('.bubname .plink').first().click(); await profile('whisper name opens the profile'); }
      await clear(pg);
    }
    T.ok(!errs.length, tag + 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
