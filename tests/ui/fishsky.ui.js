// node tests/ui/fishsky.ui.js   (SHOTS=dir to save screenshots)
// v209 weather, orders and boats in the Fishing window: the weather bar and picture in every weather, pools and boat waters,
// handing fish over, a boat earned, wild fish in the Fish Log, the Notice Board row. Desktop and phone.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('fishsky ui');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 160; s.floor = 51; let x = 0; for (let i = 1; i < 34; i++) x += L.fishNeed(i);
  const log = {}; L.FISH.forEach((q, i) => { if (i % 3 && !q.w || q.id === 'fun8') log[q.id] = [i + 1, (q.a + q.b) / 2, 1.2]; }); s.fish = { at: Date.now(), x: x + 900, sc: 5200, pr: 14, pole: 'cane', poles: { willow: [], cane: [] }, box: 1, pool: 'fun', log, bag: [], st: 14 }; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); };
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk), S = (f, a) => pg.evaluate(f, a);
    await ctx.addInitScript(() => { const off = +localStorage.getItem('testoff') || 0, R = Date, now = () => R.now() + off; window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }; });
    const go = async t => { await S(t => { localStorage.setItem('testoff', String(t - (performance.timeOrigin + performance.now()))); }, t); await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 }); await pg.waitForTimeout(1500); await clear(pg); };
    const open = async () => { await S(() => { const b = document.createElement('button'); b.dataset.hold = 'fish'; document.getElementById('townbox').appendChild(b); b.click(); }); await pg.waitForTimeout(500); };
    const fits = () => S(() => { const b = document.getElementById('fishbody'), R = b.getBoundingClientRect(), bad = [...b.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > R.right + 2 || r.left < R.left - 2); }); return b.scrollWidth <= b.clientWidth + 2 && !bad.length && ![...b.querySelectorAll('img')].some(i => !i.naturalWidth) && !/undefined|NaN|\[object/.test(b.textContent); });
    const txt = q => S(q => document.querySelector(q).textContent, q);
    for (const [w, night] of [['clear', false], ['rain', false], ['fog', true], ['storm', true]]) {
      const t = await S(([w, n]) => { for (let t = Date.parse('2027-02-02T00:30:00Z'); ; t += 18e5) { const k = window.LH.fishSky('fun', t); if (k.w === w && k.night === n && k.end - t > 6e5 && k.flip - t > 6e5) return t; } }, [w, night]);
      await go(t); await S(() => { const f = window.LHDebug.S.fish; delete f.log.fun9; f.at = Date.now(); f.bag = []; }); await open(); const b = await txt('.fsky'); T.ok(new RegExp(w, 'i').test(b) && new RegExp(night ? 'night' : 'day').test(b) && await S(() => document.querySelectorAll('.fpond .fbg').length) === (w === 'clear' ? 1 : 2) && await fits(), size + ': ' + w + (night ? ' night' : ' day') + ' (' + b.slice(0, 90) + ')'); if (w === 'rain') T.ok(/a kind you have not caught/.test(b), size + ': names no fish you have not caught'); if (night) T.ok(/Nightcap Sunny/.test(b), size + ': names the night fish you know');
      await shot(pg, 'sky-' + w + '-' + size); }
    T.ok(/Patched Rowboat.*14 of 15 stamps/.test(await txt('#fishbody')) && !/The Still Lake/.test(await txt('#fishbody')), size + ': the lake is hidden until the boat'); await S(() => document.querySelectorAll('.fpools')[1].scrollIntoView({ block: 'end' })); await shot(pg, 'sky-pools-' + size);
    await S(() => { const S = window.LHDebug.S, L = window.LH, a = L.fishOrders(S), x = L.FISH_BY[a.d.l[0].id], y = L.FISH_BY[a.d.l[1].id]; S.fish.bag = [[x.id, x.b - 0.1, 1], [x.id, x.a + 0.1, 1], [y.id, y.a + 0.1, 1]]; }); await pg.waitForTimeout(1300);
    T.ok(/You have fish he wants/.test(await txt('.fordstrip')), size + ': the strip says so'); await pg.click('#fi-x'); await pg.click('#btn-todo'); await pg.waitForTimeout(300); T.ok(/Marlow’s orders/.test(await txt('#modal')), size + ': on the Notice Board'); await clear(pg); await open(); await pg.click('.fordstrip'); await pg.waitForTimeout(300); T.ok(await S(() => document.querySelectorAll('.ford').length) === 6 && await fits(), size + ': six orders, nothing cut off'); await shot(pg, 'orders-' + size);
    await pg.click('[data-forder="d:0"]'); await pg.waitForTimeout(200); T.ok(/Handed over 2 fish/.test(await txt('#fishbody')) && /2 of 3 handed in/.test(await txt('#fishbody')), size + ': part of an order'); const sc = await S(() => window.LHDebug.S.fish.sc); await pg.click('[data-forder="d:1"]'); await pg.waitForTimeout(300);
    T.ok(/Order filled/.test(await txt('#fishbody')) && /Next boat: Lantern Skiff/.test(await txt('.fboat')) && await S(() => window.LHDebug.S.fish.st) === 15 && await S(() => window.LHDebug.S.fish.sc) > sc && await fits(), size + ': filled, and the last stamp brings the rowboat'); await shot(pg, 'orders-boat-' + size);
    await pg.click('[data-fv="water"]'); await S(() => document.querySelector('[data-fpool="lak"]').click()); await pg.waitForTimeout(300); T.ok(/The Still Lake/.test(await txt('.fplace')) && await fits(), size + ': rowing to the lake'); await S(() => { document.getElementById('modalbody').scrollTop = 0; }); await shot(pg, 'lake-' + size);
    await pg.click('[data-fv="log"]'); await pg.click('[data-fsp="fun9"]'); await pg.waitForTimeout(200); T.ok(/bites only in rain/.test(await txt('#fishbody')) && await S(() => document.querySelectorAll('.ftile .fwx').length) >= 10 && await fits(), size + ': the Fish Log says when a wild fish bites'); await S(() => document.querySelector('[data-fsp="fun9"]').scrollIntoView({ block: 'center' })); await shot(pg, 'log-wild-' + size);
    T.ok(!errs.length, size + ': no page errors (' + errs.join('; ') + ')'); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
