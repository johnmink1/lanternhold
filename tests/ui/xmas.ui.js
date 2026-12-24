// The Christmas Road in the browser: chip, road, stall, dressing up, story, and the arena on the road.
const { chromium, serve, boot, clear } = require('./lib');
const { suite, L: C } = require('../lib');
const T = suite('christmas road ui'), clk = String(C.XMAS.from + 5 * 36e5 - Date.now()), SH = process.env.SHOTS;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 51;
  const by = {}; L.MEMBERS.forEach(m => { if (!m.uniq && !by[m.cls]) by[m.cls] = m.id; }); ['tank', 'healer', 'rogue'].forEach((c, i) => { s.unlocked.push(by[c]); s.levels[by[c]] = 200; L.seat(s, by[c], i + 1); }); return s; };
const shot2 = (pg, size) => SH && pg.screenshot({ path: SH + '/chip-' + size + '.png' });
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk, { ls: { lh_clk: clk } }); await pg.waitForTimeout(1200); await clear(pg); pg.setDefaultTimeout(4000);
    const shot = async n => { if (SH) await pg.screenshot({ path: SH + '/' + n + '-' + size + '.png' }); };
    const S = f => pg.evaluate('(() => { const S = window.LHDebug.S, L = window.LHDebug.L || window.LH; return (' + f + '); })()');
    await shot2(pg, size);
    await pg.click('#btn-todo'); await pg.waitForTimeout(300); T.ok(/Christmas Road/.test(await pg.textContent('#modalbody')), size + ': the Notice Board has the road');
    const toRoad = () => pg.locator('#modalbody .notice', { hasText: 'Christmas Road' }).first().click(); await toRoad(); await pg.waitForTimeout(400); await shot('road');
    await pg.click('[data-xm=gift]'); T.ok(await S('S.xmas.canes') === 30, size + ': today’s present');
    await S('S.xmas.canes = 900'); await pg.click('[data-xmtab=shop]'); await pg.waitForTimeout(900); await shot('stall');
    T.ok(await pg.evaluate(() => { const b = document.getElementById('modalbody'); return b.scrollWidth <= b.clientWidth + 1; }), size + ': nothing runs off the side');
    for (const id of ['cape', 'antlers', 'lights', 'x_cocoa', 'snowball', 'deer', 'present']) await pg.click('[data-xmbuy=' + id + ']');
    T.ok(await S("L.xmWorn(S, 'you').join()") === 'antlers,lights,cape', size + ': bought wear goes on');
    T.ok(await S('S.items.x_cocoa >= 1 && S.items.snowball >= 1'), size + ': treats and Snowballs bought');
    await pg.evaluate(() => { document.getElementById('modalbody').scrollTop = 1e5; }); await pg.waitForTimeout(200); await shot('stall2');
    await S('(S.xmas.own.santa = 1, S.xmas.own.scarf = 1, S.xmas.own.wings = 1, S.xmas.own.elf = 1, 1)');
    await pg.click('[data-xmtab=dress]'); await pg.waitForTimeout(700); await shot('dress'); await pg.click('[data-xm=all]'); await pg.waitForTimeout(500);
    T.ok(await S("S.party.filter(Boolean).every(id => L.xmWorn(S, id).length === 3)"), size + ': the whole party dressed');
    await S("(() => { const w = [['santa','scarf','cape'],['santa','scarf'],['elf','lights','wings'],['antlers','scarf']]; S.party.filter(Boolean).forEach((id, i) => { L.xmWorn(S, id).forEach(q => L.xmWear(S, id, q, false)); w[i % 4].forEach(q => L.xmWear(S, id, q)); }); })()");
    // tree
    await S('(L.xmOf(S), Array.from({ length: 12 }, (_, i) => S.xmas.orn[i + 1] = 1), [1,2,3,4,5,6,7,8,9,10,11].forEach(i => L.xmHang(S, i, i)), 1)'); await pg.click('[data-xmtab=tree]');
    await pg.click('[data-xmorn="12"]'); await pg.click('[data-xmplace="12"]'); await pg.waitForTimeout(400); await shot('tree'); T.ok(await S('!!S.xmas.own.gold'), size + ': a full tree wins the golden hat');
    // choice and games
    await S("(S.xmas.stop = 4, S.xmas.games = ['fight', 'chase'], 1)"); await pg.click('[data-xmtab=road]'); await pg.waitForTimeout(150); await shot('choices'); await pg.click('[data-xmpick=nice]'); T.ok(await S("S.xmas.picks[1] === 'nice'"), size + ': choice made');
    await S('window.__c = S.xmas.canes'); await pg.click('[data-xmgame=fight]'); await pg.click('#xg-go');
    for (let i = 0; i < 14; i++) { await pg.waitForTimeout(170); if (i === 9) await shot('fight'); await pg.evaluate(() => { const h = [...document.querySelectorAll('.xghole.up')].find(q => q.dataset.w && q.dataset.w !== 'pal'); h && h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }); }
    await pg.click('#xg-q'); await pg.waitForTimeout(150); T.ok(await S('S.xmas.canes > window.__c && S.xmas.games.length === 1'), size + ': snowball fight pays'); await pg.click('#xg-ok');
    await pg.click('[data-xmgame=chase]'); await pg.click('#xg-go'); for (let i = 0; i < 20; i++) { await pg.waitForTimeout(60); if (i === 10) await shot('chase'); await pg.evaluate(() => { const h = document.querySelector('.xgsled'); h && h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }); }
    await pg.waitForTimeout(200); T.ok(/knocked loose/.test(await pg.textContent('#xg')) && await S('S.xmas.games.length === 0'), size + ': the chase pays presents'); await pg.click('#xg-ok'); await S('(S.xmas.stop = 1, S.xmas.n = 0, 1)');
    await pg.click('[data-xmtab=road]'); await pg.click('[data-xm=go]'); await pg.waitForTimeout(500);
    T.ok(/A Rift in the Snow/.test(await pg.textContent('#modalbody')), size + ': the opening scene'); await pg.click('#s-next'); await pg.waitForTimeout(200); await shot('scene');
    await pg.click('#s-next'); await pg.waitForTimeout(150); await shot('rift'); for (let i = 0; i < 3; i++) await pg.click('#s-next');
    await pg.waitForTimeout(2500); T.ok(/Stop/.test(await pg.textContent('.floorname')) && /Snowfall Lane/.test(await pg.textContent('#biome')), size + ': the header names the stop'); await shot('arena1');
    const put = (stop, n) => S('(S.xmas.stop = ' + stop + ', S.xmas.n = ' + n + ", S.foe = null, S.foeGap = 0, Object.keys(S.levels).forEach(k => S.levels[k] = 40), 1)");
    for (const [stop, name] of [[4, 'Old Frostbelly'], [8, 'Captain Crackjaw'], [12, 'The Coal King']]) { await put(stop, 100); await pg.waitForTimeout(1800); T.ok((await pg.textContent('#foename')) === name, size + ': ' + name); await shot('boss' + stop); }
    await pg.click('[data-snow]'); await pg.waitForTimeout(150); T.ok(await S('S.foe && S.foe.chill > 0'), size + ': Snowball thrown');
    await S('(S.foe.hp = 1, Object.keys(S.levels).forEach(k => S.levels[k] = 400), 1)'); await pg.waitForTimeout(4500);
    T.ok(await S('!S.xmas.on && S.floor >= 51 && !!S.xmas.star'), size + ': finished and back in the Deep'); T.ok(/The Star on the Tree/.test(await pg.textContent('#modalbody')), size + ': the closing scene'); await shot('end');
    for (let i = 0; i < 5; i++) await pg.click('#s-next'); await pg.waitForTimeout(300); T.ok(/Floor/.test(await pg.textContent('.floorname')), size + ': header back to the floor');
    await clear(pg); await pg.click('#btn-todo'); await pg.waitForTimeout(300); await toRoad(); await pg.waitForTimeout(300); T.ok(/All twelve lights/.test(await pg.textContent('#modalbody')), size + ': road shows as done');
    T.ok(!errs.length, size + ': no errors ' + errs.slice(0, 2)); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
