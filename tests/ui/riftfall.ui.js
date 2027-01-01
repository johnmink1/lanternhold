// node tests/ui/riftfall.ui.js   (SHOTS=dir to save screenshots)
// v210: the Riftfall badge is longer than NP+3 was. It stays on one line and inside its box in chat, on the Players Guild
// board, on a profile card and beside the panel's heading, and the window to start one takes the name typed any way.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('Riftfall badges'), D = process.env.SHOTS, ME = '00000000000000aa';
const sess = { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' };
const H = [['bb', 'Kyvia', 'rogue', 3], ['cc', 'Wanderer Nightsky', 'necro', 10], ['dd', 'Chipplin', 'tank', 1], ['ee', 'Nathan', 'mage', 0]].map(([i, name, cls, np]) => ({ id: '00000000000000' + i, name, cls, np, level: 812, floor: 366, side: 'radiant', on: true, w: '', wd: null, bp: null, ni: 0, pf: { b: 'Deeper than yesterday.', t: 'delver', f: '', c: 'gold', g: '', e: [] } }));
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.hxp = 5e7; s.levels.you = 900; s.floor = s.maxFloor = s.maxFloorEver = 401; s.np = 3; s.npAt = Date.now() - 30 * 864e5; s.stats.playTime = 9e5; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  const api = async (r, u) => { const q = new URL(u), p = q.pathname, ok = b => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }).then(() => 1);
    if (/\/np$/.test(p)) return ok({ np: 3, npAt: Date.now() - 30 * 864e5, next: 0, hc: 0 });
    if (/\/chat$/.test(p)) return ok({ me: ME, msgs: q.searchParams.get('ch') === 'global' ? H.map((h, i) => ({ id: String(i + 1), from: h.id, name: h.name, cls: h.cls, np: h.np || undefined, text: 'anyone up for the world boss this weekend?' })) : [] });
    if (/\/heroes$/.test(p)) { const hit = H.find(h => h.id === q.searchParams.get('v') || h.name === q.searchParams.get('n')); return ok(q.searchParams.get('v') || q.searchParams.get('n') ? { hero: hit || null } : { heroes: H, party: [] }); } };
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, make, { api, ls: { 'lanternhold.session.v1': sess } }); await pg.waitForTimeout(1500); await clear(pg);
    // every badge: one line, not past the edge of its row, the row not scrolling sideways
    const badges = sel => pg.evaluate(sel => [...document.querySelectorAll(sel)].filter(b => b.getClientRects().length).map(b => { const row = b.closest('.msg,.seat,.pfcard,.rekindle'), a = b.getBoundingClientRect(), c = row.getBoundingClientRect(); return { t: b.textContent, h: Math.round(a.height), out: Math.round(Math.max(a.right - c.right, c.left - a.left, row.scrollWidth - row.clientWidth - 1)) }; }), sel);
    const check = (what, l, n) => T.ok(l.length >= n && l.every(b => /^Riftfall \d+$/.test(b.t) && b.h < 26 && b.out <= 0), `${size}: ${what} (${JSON.stringify(l)})`);
    const shot = async (n, sel) => { if (D) await pg.locator(sel).first().screenshot({ path: `${D}/${n}-${size}.png` }); };
    await pg.evaluate(() => { const t = document.querySelector('[data-tab="guild"]'); if (t) t.click(); document.querySelector('#guildseg [data-gv="players"]').click(); document.getElementById('b-find').click(); }); await pg.waitForTimeout(1200); await pg.evaluate(() => document.querySelector('.gboard').scrollIntoView());
    check('Players Guild board', await badges('.gboard .npb'), 3); if (D) await pg.screenshot({ path: `${D}/guild-${size}.png` });
    await pg.evaluate(() => document.querySelector('.gboard [data-gprof]').click()); await pg.waitForTimeout(700);
    check('profile card', await badges('#modal .pfcard .npb'), 1); if (D) await pg.screenshot({ path: `${D}/profile-${size}.png` }); await clear(pg);
    await pg.evaluate(() => { document.querySelector('.tabs [data-tab="rekindle"]').click(); document.querySelector('#tab-rekindle .subseg [data-v="rekindle"]').click(); document.getElementById('npbox').scrollIntoView(); }); await pg.waitForTimeout(700);
    check('beside the heading', await badges('#nptier'), 1);
    T.ok(await pg.evaluate(() => { const s = document.querySelector('#tab-rekindle .subseg'); return s.scrollWidth <= s.clientWidth + 1; }), `${size}: the Rekindle & Riftfall switch fits`);
    await shot('panel', '#npbox');
    await pg.evaluate(() => { const b = document.getElementById('btn-np'); b.disabled = false; b.click(); }); await pg.waitForTimeout(400);
    if (await pg.locator('#np-type').count()) { const off = () => pg.locator('#m-yes').isDisabled(); T.ok(await off(), `${size}: shut until you type it`);
      for (const [t, want] of [['Riftfall 3', true], ['Riftfall 4', false], ['riftfall 4 ', false], ['RIFTFALL4', false], ['NP+4', true]]) { await pg.fill('#np-type', t); T.ok(await off() === want, `${size}: typing "${t}" ${want ? 'does not open' : 'opens'} the button`); }
      await shot('enter', '#modal');
    } else T.ok(false, `${size}: the window opens`);
    await clear(pg); await pg.evaluate(() => { const d = document.querySelector('[data-dock="global"]'); (d && d.getClientRects().length ? d : document.getElementById('btn-chat')).click(); }); await pg.waitForSelector('.msg .npb >> visible=true', { timeout: 8000 }).catch(() => {}); 
    check('chat', await badges('.msg .npb'), 3); T.ok(await pg.evaluate(() => [...document.querySelectorAll('.msg .npb')].every(b => getComputedStyle(b).color === 'rgb(27, 18, 6)')), `${size}: dark letters on the gold chat badge`); if (D) await pg.screenshot({ path: `${D}/chat-${size}.png` });
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
