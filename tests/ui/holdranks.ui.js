// node tests/ui/holdranks.ui.js   (SHOTS=dir to save screenshots)
// v193 building ranks and night raids: the short Hold works list, rank and repair buttons, guards, raid bars in Town, and
// the one-tap buttons the ranks open (temper all, same team, move all enchants).
const { chromium, serve, boot, clear, SIZES } = require('./lib');
const { suite } = require('../lib');
const T = suite('building ranks + night raids'), SHOTS = process.env.SHOTS;
if (SHOTS) SIZES.desktop = Object.assign({}, SIZES.desktop, { deviceScaleFactor: 2 });
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 3000; s.maxFloor = s.maxFloorEver = 260; s.floor = 48; s.np = 3; s.gold = 1e30; s.dust = 1e8; s.embers = 9000; s.emberSpend = 7420; s.emberSpent = 5000;
  { let x = 0; for (let i = 1; i < 60; i++) x += L.xpNeed(i); s.hxp = x; } let n = 0;
  for (const id of ['oduya', 'moss', 'wren', 'vael', 'ashe']) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 3000; s.gear[id] = {};
    for (const sl of ['head', 'chest', 'legs', 'feet', 'ring', 'neck']) { const it = Object.assign(L.rollGear(s, 200, {}, () => 0.5), { uid: 'g' + (++n), rar: 'rare', slot: sl, ilvl: 250, up: 0, t: 3 }); delete it.set; delete it.rset; s.bag.push(it); s.gear[id][sl] = it.uid; } }
  for (const [uid, en] of [['SRC', 'a5b4c6'], ['DST', 'd2']]) { const it = Object.assign(L.rollGear(s, 200, {}, () => 0.5), { uid, rar: 'epic', slot: 'chest', ilvl: 300, up: 0, t: 3, en }); delete it.set; delete it.rset; s.bag.push(it); }
  s.hold = { barracks: 1, forge: 1, tower: 1, gate: 1, maproom: 1 }; s.reno = { tower: 1, bath: 1, fire: 1, garden: 1, trim: 1, fount: 1, statue: 1 };
  s.hw = { r: { forge: 2, tower: 3, maproom: 2, barracks: 3 }, gd: ['moss'], br: { gate: Date.now() - 5 * 3600e3 }, at: Date.now() + 19 * 3600e3 };
  s.exp = { at: 0, offers: [], runs: [], wins: {}, rest: {}, fallen: [], last: ['oduya'] }; return s; };
const town = pg => pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); });
const wide = pg => pg.evaluate(() => { const m = document.querySelector('#modal > *') || document.getElementById('modal'); return document.documentElement.scrollWidth - innerWidth + Math.max(0, m.scrollWidth - m.clientWidth); });
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(900); await clear(pg); const t = m => size + ': ' + m, shot = n => SHOTS && pg.screenshot({ path: `${SHOTS}/${n}-${size}.png` });
    await town(pg); await pg.waitForTimeout(900);
    const bars = () => pg.evaluate(() => [...document.querySelectorAll('#townbox .raidbar')].map(b => b.innerText.replace(/\s+/g, ' ')));
    let b = await bars(); T.ok(b.length === 2 && /broke the Expedition Gate/i.test(b[0]) && /1 of 3/.test(b[1]) && /Next raid in 19h/.test(b[1]), t('Town shows the damage and the wall (' + b.join(' | ') + ')'));
    T.ok(await pg.evaluate(() => [...document.querySelectorAll('#townbox .raidbar')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.offsetHeight < 90)), t('the bars fit')); await shot('town-raid');
    // guards
    await pg.click('#townbox [data-guards]'); await pg.waitForTimeout(300);
    T.ok(await pg.locator('#gd-team .exppick.on').count() === 1, t('one guard on the wall')); const p0 = await pg.locator('#gd-odds b').innerText();
    await pg.click('#gd-team .exppick:not(.on)'); await pg.waitForTimeout(100); await pg.click('#gd-team .exppick:not(.on)'); await pg.waitForTimeout(100);
    const p1 = await pg.locator('#gd-odds b').innerText(); T.ok(parseInt(p1) > parseInt(p0) && await pg.locator('#gd-team .exppick:not(.on):not([disabled])').count() === 0, t('three guards, odds ' + p0 + ' to ' + p1 + ', the rest are locked out')); await shot('guards');
    await pg.click('#gd-x'); await pg.waitForTimeout(200); b = await bars(); T.ok(/3 of 3/.test(b[1]), t('Town follows'));
    // hold works
    await pg.evaluate(() => document.querySelector('#townbox [data-hold=workswin]').click()); await pg.waitForTimeout(600);
    T.ok(await pg.locator('#modal [data-b]').count() === 5 && await pg.locator('#modal [data-rank]').count() === 2 && await pg.locator('#modal [data-fix]').count() === 1, t('five buildings: two can rise, one needs repair'));
    T.ok(/Rank IV\s*at Riftfall 4/.test(await pg.locator('#modal [data-b=tower]').innerText()), t('rank IV waits for NP+4'));
    T.ok(await wide(pg) <= 0, t('nothing runs off the side')); await shot('works');
    await pg.click('#modal [data-b=forge] summary'); await pg.waitForTimeout(200); T.ok(await pg.locator('#modal [data-b=forge] li').count() === 5, t('the rank bar opens the list')); await shot('works-open');
    const e0 = await pg.evaluate(() => LHDebug.S.emberSpend); await pg.click('#modal [data-rank=forge]'); await pg.waitForTimeout(300);
    T.ok(await pg.evaluate(e => LHDebug.S.emberSpend === e - 720 && LHDebug.L.holdRank(LHDebug.S, 'forge') === 3, e0), t('Forge III for 720 Embers'));
    T.ok(await pg.locator('#modal [data-b=forge] details[open]').count() === 1, t('the open list stays open')); T.ok(await pg.locator('#modal [data-rank=forge]').count() === 0, t('and no second buy at NP+3'));
    await pg.click('#modal [data-fix=gate]'); await pg.waitForTimeout(300); T.ok(await pg.evaluate(() => !LHDebug.L.holdBroken(LHDebug.S, 'gate')), t('Repair works from here')); await pg.click('#wk-x'); await pg.waitForTimeout(300);
    b = await bars(); T.ok(b.length === 1, t('and the damage bar is gone'));
    // one-tap buttons
    await pg.evaluate(() => LHDebug.visitEnch('arm')); await pg.waitForTimeout(900); const all = pg.locator('[data-awgo=tpall]');
    if (!await all.count()) { await pg.locator('[data-awmode=tp]').first().click(); await pg.waitForTimeout(300); }
    T.ok(await all.count() === 1, t('the Armorer offers to temper everyone')); await shot('temper-all'); if (await all.count()) { await all.click(); await pg.waitForTimeout(400); T.ok(await pg.evaluate(() => LHDebug.L.temperList(LHDebug.S).length === 0), t('everything worn is tempered')); }
    await pg.evaluate(() => { document.querySelectorAll('button').forEach(b => { if (b.innerText.trim() === 'Leave' && b.offsetParent) b.click(); }); }); await pg.waitForTimeout(500);
    await pg.evaluate(() => { LHDebug.S.enchAt = 0; LHDebug.visitEnch('ench'); }); await pg.waitForTimeout(900);
    for (const k of ['dst', 'src']) { const pick = pg.locator(`[data-ew${k}=${k.toUpperCase()}]`).first(); if (!await pick.count()) console.log('no pick', k, (await pg.evaluate(() => document.querySelector('.ewpanel, #enchpanel, body').innerText.slice(0, 500)))); else await pick.click(); await pg.waitForTimeout(400); }
    const mv = pg.locator('[data-ewgo=moveall]'); if (await mv.count() === 0) { const i = pg.locator('[data-ewidx]').first(); if (await i.count()) await i.click(); await pg.waitForTimeout(300); const sl = pg.locator('[data-ewslot]').first(); if (await sl.count()) await sl.click(); await pg.waitForTimeout(300); }
    T.ok(await mv.count() === 1, t('the Enchanter offers to move them all')); if (await mv.count()) { await mv.scrollIntoViewIfNeeded(); await shot('move-all'); await mv.click(); await pg.waitForTimeout(400); T.ok(await pg.evaluate(() => !LHDebug.L.itemOf(LHDebug.S, 'SRC') && LHDebug.L.enchList(LHDebug.L.itemOf(LHDebug.S, 'DST')).length >= 2), t('the enchants moved')); }
    await pg.evaluate(() => { LHDebug.L.leaveEnchanter(LHDebug.S); }); await pg.waitForTimeout(500);
    await town(pg); await pg.waitForTimeout(500); await pg.evaluate(() => { const S = LHDebug.S, L = LHDebug.L; L.setGuard(S, 'oduya', false); L.expState(S).offers.forEach(o => { o.min = 0; }); document.querySelector('#townbox [data-tsign=guild]').click(); }); await pg.waitForTimeout(300); await pg.click('[data-gv=exp]'); await pg.waitForTimeout(900);
    const same = pg.locator('[data-expsame]').first(); T.ok(await same.count() === 1, t('the board offers the same team')); if (await same.count()) { await same.evaluate(e => e.scrollIntoView({ block: 'center' })); await shot('same-team'); await same.click(); await pg.waitForTimeout(400); T.ok(await pg.evaluate(() => LHDebug.S.exp.runs.length === 1 && LHDebug.S.exp.runs[0].team[0] === 'oduya'), t('one tap sends them')); }
    T.ok(!errs.length, t('no page errors (' + errs.join('; ') + ')')); await ctx.close();
  }
  { // a raid while you play: the toast, both ways
    const { ctx, pg, errs } = await boot(br, url, 'phone', mk); await pg.waitForTimeout(700); await pg.evaluate(() => { const m = document.getElementById('modal'); m.hidden = true; const S = LHDebug.S; S.hw.br = {}; S.hw.gd = []; Math.random = () => 0.9; S.hw.at = Date.now() - 1; }); await pg.waitForTimeout(1500);
    T.ok(await pg.evaluate(() => Object.keys(LHDebug.S.hw.br).length === 1 && /warband broke through/i.test(localStorage.getItem('lh_notes'))), 'a lost raid says so'); if (SHOTS) await pg.screenshot({ path: SHOTS + '/raid-toast.png' });
    await pg.evaluate(() => { Math.random = () => 0.01; LHDebug.S.hw.at = Date.now() - 1; }); await pg.waitForTimeout(1500); T.ok(await pg.evaluate(() => /The wall held/i.test(localStorage.getItem('lh_notes'))), 'so does a win');
    T.ok(!errs.length, 'no page errors (' + errs.join('; ') + ')'); await ctx.close(); }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
