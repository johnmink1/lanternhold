// node tests/ui/firsthour.ui.js   (SHOTS=dir to save screenshots)
// What a new player meets first (playthrough 24 Dec 2026): a readable start screen, a tutorial that leaves them on Gear,
// a Next hint that clears once the gear is on, and an item card for a hero who can wear the piece.
const { chromium, serve, boot, clear, SIZES } = require('./lib');
const { suite } = require('../lib');
const T = suite('first hour');
// The hero and Oduya (power level 18) can wear the ring; Moss (power level 1) can't. Once the hero wears it, Oduya's open
// ring slot must not bring the hint back.
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'covenant'); s.hxp = 400; s.levels.you = 18; s.maxFloor = s.maxFloorEver = 13; s.floor = 12; s.gold = 0;
  for (const [i, id] of ['oduya', 'moss'].entries()) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = id === 'moss' ? 1 : 18; L.seat(s, id, i + 1); }
  let it; for (let i = 0; i < 4000 && !(it && it.slot === 'ring' && !it.set && L.reqLevel(it) > 5 && L.reqLevel(it) <= 18); i++) it = L.rollGear(s, 10);
  s.bag = [it]; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/firsthour-' + n + '-' + size + '.png' }); };
    // start screen
    const c0 = await br.newContext(Object.assign({}, SIZES[size])); await c0.route(/execute-api|cognito|war\.born2game|googleapis|gstatic|wixapis|discord/, r => r.abort());
    const p0 = await c0.newPage(); await p0.goto(url); await p0.waitForSelector('#h-go', { state: 'attached' });
    const st = await p0.evaluate(() => { const i = document.getElementById('lh-intro'); if (i) i.remove(); const g = document.querySelector('#h-go'), lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const s = document.querySelector('[data-side=covenant]'), t = s.querySelector('.newtag').getBoundingClientRect(), b = s.querySelector('b').getBoundingClientRect(), a = lum(getComputedStyle(g).color), m = lum('rgb(216, 151, 58)');
      g.scrollIntoView({ block: 'end' }); return { cr: (Math.max(a, m) + 0.05) / (Math.min(a, m) + 0.05), clear: t.bottom <= b.top + 1 || t.left >= b.right, over: document.documentElement.scrollWidth - innerWidth }; });
    T.ok(st.cr >= 4.5, `${size}: Begin the descent is readable (contrast ${st.cr.toFixed(1)}, was 1.5)`); T.ok(st.clear, `${size}: the new-player tag does not cover Iron Covenant`); T.ok(st.over <= 0, `${size}: start screen fits`); await shot(p0, 'start'); await c0.close();
    const { ctx, pg, errs } = await boot(br, url, size, mk); pg.setDefaultTimeout(4000); await pg.waitForTimeout(1200); await clear(pg);
    const w = t => pg.waitForTimeout(t), hint = () => pg.evaluate(() => { const e = document.getElementById('nextstep'); return e.hidden ? '' : e.textContent; });
    const stats = () => pg.evaluate(() => { const S = window.LHDebug.S, L = window.LHDebug.L; while (L.heroPoints(S) > 0 && L.addStat(S, 'str', 1) !== false) ; });
    // item card and hint
    await stats(); await w(2800); T.ok(/Equip an upgrade/.test(await hint()), `${size}: the hint offers the ring (${await hint()})`);
    await pg.click('.tabs [data-tab=gear]'); await w(300); await pg.click('#tab-gear [data-who=moss]'); await w(200); await pg.click('#tab-gear .subseg [data-v=pack]'); await w(200); await pg.click('#invgrid [data-item]'); await w(300);
    const card = await pg.textContent('#modal'); T.ok(/Equip on (Testa|Oduya)/.test(card), `${size}: the card offers it to a hero who can wear it (${(card.match(/Equip on \w+|\w+ needs power level \d+/) || [card.slice(0, 80)])[0]})`); await shot(pg, 'card');
    await clear(pg); await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LHDebug.L; S.campUntil = Date.now() + 6e4; L.equipBest(S, 'you'); S.campUntil = 0; S.gold = 0; }); await w(2800);
    // the fight goes on, and a fresh drop can be a real upgrade too: put that on as well, then look again
    for (let i = 0; i < 3 && /Equip/.test(await hint()); i++) { await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LHDebug.L; S.campUntil = Date.now() + 6e4; S.party.filter(Boolean).forEach(id => L.equipBest(S, id)); }); await w(2800); }
    T.ok(!/Equip/.test(await hint()), `${size}: the hint clears once the ring is on (${await hint() || 'none'})`);
    // tutorial: opening Gear keeps the player there; the next step shows once they leave
    if (size === 'phone') await pg.click('#fstrip'); await pg.evaluate(() => { document.querySelector('.tabs [data-tab=party]').click(); window.LHDebug.S.tut = { i: 6, done: false }; }); await w(1600); await clear(pg);
    await pg.click('.tabs [data-tab=gear]'); await w(2600);
    T.ok(await pg.locator('#tab-gear').isVisible() && !(await pg.locator('#coach').isVisible()), `${size}: the tutorial leaves the player on Gear`);
    T.ok(await pg.evaluate(() => window.LHDebug.S.tut.i) === 7, `${size}: the Gear step is done`);
    await clear(pg); await pg.click('.tabs [data-tab=party]'); await w(1800); T.ok(/Camp/.test(await pg.textContent('#coachtitle')) && await pg.locator('#coach').isVisible(), `${size}: the Camp step follows on Party`);
    // the Abilities card does not cover the abilities
    await pg.evaluate(() => { window.LHDebug.S.tut = { i: 3, done: false }; }); await w(2600);
    const ov = await pg.evaluate(() => { const a = document.getElementById('abilities').getBoundingClientRect(), c = document.getElementById('coach').getBoundingClientRect(); return c.height && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); }); T.ok(ov !== 0 && ov <= 0, `${size}: the Abilities card stays clear of the abilities (${Math.round(ov)}px)`); await shot(pg, 'abil');
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
