// node tests/ui/forge.ui.js   (SHOTS=dir to save screenshots)
// v179 the Forge (John, 24 Dec 2026): the Forge tab at the Armorer breaks gear down, sells recipes and forges; the satchel
// slot sits on the hero's gear page; forged gear shows its power. Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('forge');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.hxp = 3e9; s.levels.you = 700; s.maxFloor = s.maxFloorEver = 121; s.floor = 120; s.gold = 4e13; s.dust = 5200;
  const by = {}; L.MEMBERS.forEach(m => { if (!m.uniq && !by[m.cls]) by[m.cls] = m.id; }); ['tank', 'healer', 'rogue', 'necro'].forEach((c, i) => { if (!s.unlocked.includes(by[c])) s.unlocked.push(by[c]); s.levels[by[c]] = 700; L.seat(s, by[c], i + 1); });
  let q = 77; const R = () => { q ^= q << 13; q >>>= 0; q ^= q >>> 17; q ^= q << 5; q >>>= 0; return q / 4294967296; };
  for (let i = 0; i < 70; i++) s.bag.push(Object.assign(L.rollGear(s, 120, null, R), { fp: 1 })); for (const id of s.party) L.equipBest(s, id); s.bag = s.bag.filter((x, i) => L.wearer(s, x.uid) || i % 2);
  const f = L.forgeOf(s); f.own.runed = 1; f.k.mage1 = f.k.healer2 = f.k.tinker = 1; f.p = 12; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); pg.setDefaultTimeout(4000); await pg.waitForTimeout(1500); await clear(pg);
    const w = t => pg.waitForTimeout(t), ck = async (q, t = 300) => { await pg.locator(q).first().click(); await w(t); }, S = f => pg.evaluate(f), txt = q => pg.locator(q).first().innerText();
    const shot = async n => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/forge-' + n + '-' + size + '.png' }); };
    const fits = async n => { const o = await pg.evaluate(() => { const m = document.getElementById('modal'), bad = [...document.querySelectorAll(m.hidden ? '.fgrow' : '#modal .fgrow')].filter(e => e.offsetParent).filter(e => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || [...e.children].some((c, i, a) => i && c.getBoundingClientRect().left < a[i - 1].getBoundingClientRect().right - 1); }); return Math.max(0, document.documentElement.scrollWidth - innerWidth) + bad.length; }); T.ok(o === 0, `${size}: ${n} fits with nothing overlapping (${o})`); };
    // satchel slot
    await ck('.tabs [data-tab=gear]'); T.ok(/Worn Pouch[\s\S]*12 of 50 parts/.test(await txt('#g-satchel')), `${size}: the gear page shows the satchel`); await S(() => document.querySelector('#g-satchel').scrollIntoView({ block: 'center' })); await fits('the gear page'); await shot('slot');
    await ck('#g-satchel'); T.ok(await pg.locator('#modal .fgrow').count() === 5, `${size}: all five satchels are listed`); await fits('the satchel list'); await shot('satchels');
    await ck('[data-stwear=runed]'); T.ok(await S(() => window.LHDebug.S.forge.on) === 'runed', `${size}: wearing the Runed Satchel`); await ck('#st-x');
    // the Forge
    await ck('.tabs [data-town]', 500); await pg.locator('#townbox .tplace', { hasText: 'Armorer' }).click(); await w(500);
    { const c = pg.locator('button:visible', { hasText: /^Compact$/ }); if (await c.count()) { await c.first().click(); await w(300); } }
    await ck('[data-awmode=fg]'); await pg.mouse.move(2, 2); await fits('the Forge'); const tabs = await pg.evaluate(() => new Set([...document.querySelectorAll('.ewtabs button')].map(b => Math.round(b.getBoundingClientRect().height))).size); T.ok(tabs <= 2, `${size}: the shop tabs line up`);
    T.ok(await pg.locator('[data-fgmake=mage1]').isDisabled(), `${size}: Forge is off without the parts`);
    if (size === 'phone') await pg.evaluate(() => { document.getElementById('enchpanel').scrollIntoView(); scrollBy(0, -6); }); await shot('tab');
    for (const r of ['rare', 'epic']) await ck('[data-fgrar=' + r + ']'); const n0 = await S(() => window.LHDebug.S.bag.length); await ck('[data-fg=break]');
    const p1 = await S(() => ({ p: window.LHDebug.S.forge.p, n: window.LHDebug.S.bag.length })); T.ok(p1.p > 12 && p1.n < n0, `${size}: breaking down ${n0 - p1.n} pieces filled the satchel to ${p1.p}`);
    const buys = await pg.locator('[data-fgbuy]').count(); await ck('[data-fgbuy=wick]'); T.ok(await S(() => !!window.LHDebug.S.forge.k.wick) && await pg.locator('[data-fgbuy]').count() === buys - 1, `${size}: a Fine recipe can be bought`);
    await S(() => { window.LHDebug.S.forge.p = 160; }); await ck('[data-fg=all]'); await S(() => { window.LHDebug.S.dust = 150; }); await ck('[data-fg=all]'); T.ok(await pg.locator('[data-fgmake=mage1]').isDisabled() && await pg.locator('.fgrow .short').count() > 0, `${size}: Forge is off without the Dust`); await S(() => { window.LHDebug.S.dust = 5200; }); await ck('[data-fg=all]'); await ck('[data-fgmake=mage1]', 500);
    T.ok(/Staff of Twin Embers/i.test(await txt('#modal h2')) && /Ember Storm burns 25% longer/.test(await txt('#modal .pwfx')), `${size}: the forged staff opens with its power`); T.ok(!(await pg.locator('#i-mkt').count()) && !(await pg.locator('#i-break').count()), `${size}: forged gear is bound`); await shot('item');
    await ck('#i-close'); await fits('the long Forge list'); await shot('long'); T.ok(await S(() => window.LHDebug.S.dust) === 5000, `${size}: forging spent 200 Dust`); T.ok(await S(() => Math.round(window.LHDebug.S.forge.p)) === 10, `${size}: forging spent 150 parts`);
    // Mass scrap can pay in parts (Kyvia, 24 Dec 2026)
    await S(() => { const s = window.LHDebug.S, L = window.LHDebug.L; s.forge.p = 0; for (let i = 0; i < 12; i++) s.bag.push(Object.assign(L.rollGear(s, 120), { fp: 2 })); s.bag.push(Object.assign(L.rollGear(s, 120), { uid: 'keepset', rar: 'set', rset: 3 })); });
    await ck('.tabs [data-tab=gear]', 500); for (const re of [/^Pack/, /Tidy up/, /Bulk actions/, /^Mass scrap/]) { const b = pg.locator('button:visible', { hasText: re }).first(); await b.click(); await w(350); }
    await ck('[data-sfor=parts]'); for (const k of ['common', 'fine', 'rare', 'epic']) if (!(await pg.locator('[data-opt=' + k + ']').isChecked())) await pg.locator('[data-opt=' + k + ']').click(); await fits('Mass scrap for parts'); await shot('mass');
    { const b0 = await S(() => window.LHDebug.S.bag.length); await ck('#s-go'); const r = await S(() => ({ p: window.LHDebug.S.forge.p, n: window.LHDebug.S.bag.length, set: window.LHDebug.S.bag.some(x => x.uid === 'keepset') })); T.ok(r.p > 0 && r.n < b0 && r.set, `${size}: Mass scrap broke ${b0 - r.n} pieces into ${r.p} parts and kept the set piece`); }
    // v181: the Forge set on the gear page and the item card, and recipes by class
    await S(() => { const s = window.LHDebug.S, L = window.LHDebug.L, f = L.forgeOf(s); ['wick', 'hood', 'miser', 'mage1', 'rogue1', 'tank1', 'healer2', 'necro1'].forEach(k => { f.k[k] = 1; }); [['wick', 'ring'], ['hood', 'head'], ['miser', 'neck']].forEach(([pw, slot]) => { s.bag.push({ uid: 'fs' + pw, cls: 'mage', slot, rar: 'fine', pw, ilvl: 120, up: 0, t: 0, en: '', fp: 2 }); }); L.equip(s, 'you', 'fswick'); L.equip(s, 'you', 'fshood'); });
    await ck('.tabs [data-tab=gear]'); await ck('.subseg [data-v=kit]', 600);
    const fset = () => pg.locator('.setinfo.fset').first(); T.ok(/Forgebound/i.test(await fset().innerText()) && await fset().locator('i.on').count() === 2, `${size}: the gear page counts two forged pieces`); await fset().scrollIntoViewIfNeeded(); await shot('set');
    T.ok(await S(() => { const s = window.LHDebug.S, L = window.LHDebug.L; L.equip(s, 'you', 'fsmiser'); return L.forgeCount(s, 'you'); }) === 3, `${size}: three forged pieces worn`);
    await ck('.tabs [data-town]', 500); await pg.locator('#townbox .tplace', { hasText: 'Armorer' }).click(); await w(500); await ck('[data-awmode=fg]');
    { const n = await pg.locator('[data-fgmake]').count(); await ck('[data-fgcls=rogue]'); const ids = await pg.evaluate(() => [...document.querySelectorAll('[data-fgmake]')].map(b => b.dataset.fgmake)); T.ok(ids.length < n && ids.includes('rogue1') && ids.includes('hood') && !ids.includes('tank1'), `${size}: the class filter keeps that class and the any-class recipes`); await fits('the filtered list'); await shot('filter'); await ck('[data-fgcls=""]'); T.ok(await pg.locator('[data-fgmake]').count() === n, `${size}: All shows them again`); }
    // v181: the ability tip shows the real number, and follows a gear change (John, 25 Dec 2026)
    { const tip = () => pg.locator('.skill[data-cast=you]').getAttribute('data-tip'); await S(() => { const s = window.LHDebug.S, L = window.LHDebug.L; ['main', 'neck', 'robe'].forEach(slot => { s.bag.push({ uid: 'as' + slot, cls: 'mage', slot, rar: 'set', set: 'regalia', ilvl: 120, up: 0, t: 0, en: '', fp: 2 }); }); });
      const seen = []; for (const on of [0, 1]) { await S(on ? () => ['main', 'neck', 'robe'].forEach(x => window.LHDebug.L.equip(window.LHDebug.S, 'you', 'as' + x)) : () => {}); await w(1400); seen.push(await tip()); }
      T.ok(!/deals 6x/.test(seen[0]) && /deals 6x damage/.test(seen[1]) && seen[1] === await S(() => window.LHDebug.L.abilityText(window.LHDebug.S, 'you')), `${size}: Ember Storm's tip goes to 6x with the class set (${seen.join(' | ')})`); await S(() => window.LHDebug.L.equip(window.LHDebug.S, 'you', 'fsmiser')); }
    // v197: upgrading forged gear takes gold and parts, on the item card and at the Armorer (John, 30 Dec 2026)
    { const st = () => S(() => { const s = window.LHDebug.S, it = s.bag.find(x => x.pw === 'mage1'); return { up: it.up, p: s.forge.p, g: s.gold, uid: it.uid }; }); await S(() => { window.LHDebug.S.forge.p = 2; window.LHDebug.S.gold = 4e13; }); await ck('.tabs [data-town]', 500); await pg.locator('#townbox .tplace', { hasText: 'Armorer' }).click(); await w(500); await ck('[data-awmode=up]');
      const a = await st(), row = '[data-awa="' + a.uid + '"]'; T.ok(/3 parts/.test(await txt(row)) && await pg.locator(row + ' .short').count() === 1, `${size}: the upgrade list shows the parts in red when short`); await pg.locator(row).scrollIntoViewIfNeeded(); await shot('uplist');
      await ck(row); T.ok(await pg.locator('[data-awgo=up]').isDisabled() && /Not enough parts/.test(await txt('[data-awgo=up]')), `${size}: no upgrade without the parts`); await shot('upshort');
      await S(() => { window.LHDebug.S.forge.p = 40; }); await ck('[data-ewundo=a]'); await ck(row); T.ok(/gold and .*3 forge parts/.test((await txt('.ewsum')).replace(/\s+/g, ' ')), `${size}: the price names both`); await shot('up'); await ck('[data-awgo=up]', 500);
      const b = await st(); T.ok(b.up === a.up + 1 && b.p === 37 && b.g < 4e13, `${size}: the upgrade took gold and 3 parts`);
      await pg.evaluate(() => window.scrollTo(0, 0)); await ck('.tabs [data-tab=gear]', 500); await pg.locator('.subseg button:visible', { hasText: /^Pack/ }).first().click(); await w(400); await ck('[data-item="' + a.uid + '"]'); await w(500); T.ok(/6 forge parts \(you have 37\)/.test(await txt('#i-up')), `${size}: the item card shows the next step's parts`); await pg.locator('#i-up').scrollIntoViewIfNeeded(); await shot('upcard'); await S(() => { window.LHDebug.S.campUntil = Date.now() + 6e5; }); await ck("#i-up"); const c = await st(); T.ok(c.up === b.up + 1 && c.p === 31, `${size}: the card's upgrade takes them too`); await ck("#i-close"); await S(() => { window.LHDebug.S.campUntil = 0; }); }
    // it survives a reload, and the board says when something can be forged
    await S(() => { window.LHDebug.S.forge.p = 200; window.LHDebug.save(); }); await pg.reload(); await w(2500); await clear(pg); T.ok(await S(() => { const s = window.LHDebug.S; return s.forge.k.mage1 && s.bag.some(x => x.pw === 'mage1'); }), `${size}: kept after a reload`);
    await ck('#btn-todo'); T.ok(await pg.locator('#modal .notice', { hasText: 'Ready to forge' }).count() === 1, `${size}: the Notice Board says a piece is ready to forge`); await pg.locator('#modal .notice', { hasText: 'Ready to forge' }).click(); await w(600); T.ok(await pg.locator('[data-fg=break]').isVisible(), `${size}: and it opens the Forge`);
    T.ok(!errs.length, `${size}: no page errors ${errs.join(' | ').slice(0, 300)}`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
