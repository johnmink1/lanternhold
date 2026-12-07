// node tests/ui/cleanup.ui.js   (SHOTS=dir to save screenshots)
// v167 cleanup (John, 7 Dec 2026, "ok fix them" on the cleanup audit): the Hold has a door (camp card + phone Town menu),
// the Guild tab switches between Expeditions / Hire / Players, Party and Gear show a slim camp line, tapping gold opens
// the wallet, the Guide searches and folds, the chapter goal is tappable, daily quests come first.
const { chromium, serve, boot, clear, SIZES } = require('./lib');
SIZES.small = { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true };
const { suite } = require('../lib');
const T = suite('cleanup v167');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.hxp = 3e9; s.levels.you = 400; s.maxFloor = s.maxFloorEver = 205; s.floor = 171; s.gold = 4e13; s.dust = 9e6;
  s.embers = 140; s.emberSpend = 900; s.hold = { barracks: 1, forge: 1 }; const now = Date.now();
  s.pets = { first: now, n: 2, got: {}, walk: null, eggs: [], nest: [{ id: 'e8', k: 'shade', r: 'epic', at: now, warm: now - 13 * 36e5, done: now - 1000 }], list: [] }; return s; };
const shot = async (pg, n, size) => { if (process.env.SHOTS) { await pg.waitForTimeout(250); await pg.screenshot({ path: process.env.SHOTS + '/' + n + '-' + size + '.png' }); } };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1500); await clear(pg);
    const tabTo = t => pg.evaluate(t => document.querySelector('.tabs [data-tab="' + t + '"]').click(), t);
    // slim camp line on Party, full card on Camp
    await tabTo('party'); await pg.waitForTimeout(700);
    const sl = await pg.evaluate(() => { const c = document.querySelector('#campbar .campbar'); return { slim: c && c.classList.contains('slim'), h: c ? c.offsetHeight : 0, over: c ? c.scrollWidth > c.clientWidth + 1 : true, txt: c ? c.textContent : '' }; });
    T.ok(sl.slim && sl.h < 70 && !sl.over, `${size}: Party shows a slim camp line (${sl.h}px, ${sl.txt})`);
    await shot(pg, 'party', size);
    await tabTo('camp'); await pg.waitForTimeout(700);
    const fc = await pg.evaluate(() => { const c = document.querySelector('#campbar2 .campbar'); return { slim: c.classList.contains('slim'), hold: !!c.querySelector('[data-camp="hold"]'), dot: (c.querySelector('[data-camp="hold"]') || {}).textContent }; });
    T.ok(!fc.slim && fc.hold && /1/.test(fc.dot), `${size}: Camp tab keeps the full card with a Hold button and the egg count (${fc.dot})`);
    await shot(pg, 'camp', size);
    await pg.evaluate(() => document.querySelector('#campbar2 [data-camp="hold"]').click()); await pg.waitForTimeout(600);
    const hd = await pg.evaluate(() => { const m = document.getElementById('modal'); return { open: !m.hidden && /The Hold/.test(m.textContent), arm: [...m.querySelectorAll('.holdtents button')].map(b => b.textContent), works: /Hold works/.test(m.textContent) && !/Rebuild the Hold/.test(m.textContent) }; });
    T.ok(hd.open && hd.arm.some(t => /^Armorer.*The Forge/.test(t)) && hd.arm.some(t => /^Campfire.*The Barracks/.test(t)) && hd.works, `${size}: Hold opens, buttons keep job names with the building (${hd.arm.join(' | ')})`);
    await shot(pg, 'hold', size); await clear(pg);
    if (size === 'phone') {
      await pg.evaluate(() => document.querySelector('.tabs [data-town]').click()); await pg.waitForTimeout(300);
      const tm = await pg.evaluate(() => { const m = document.getElementById('townmenu'); return m ? [...m.querySelectorAll('button')].map(b => b.textContent.trim()) : []; });
      T.ok(/^The Hold/.test(tm[0] || ''), `phone: Town menu starts with The Hold (${tm.join(', ')})`);
      await shot(pg, 'town', size);
      await pg.evaluate(() => document.querySelector('#townmenu [data-tohold]').click()); await pg.waitForTimeout(500);
      T.ok(await pg.evaluate(() => !document.getElementById('modal').hidden && /The Hold/.test(document.getElementById('modal').textContent)), 'phone: Town > The Hold opens the Hold'); await clear(pg);
    }
    // Guild switch
    await tabTo('guild'); await pg.waitForTimeout(600);
    const gs = await pg.evaluate(() => ({ btn: [...document.querySelectorAll('#guildseg button')].map(b => b.textContent), h: document.getElementById('tab-guild').scrollHeight }));
    T.ok(gs.btn.join() === 'Expeditions,Hire,Players', `${size}: Guild switch (${gs.btn.join()})`);
    await pg.evaluate(() => document.querySelector('#guildseg [data-gv="hire"]').click()); await pg.waitForTimeout(300);
    T.ok(await pg.evaluate(() => !!document.getElementById('npcg') && !document.getElementById('expb') && !document.getElementById('grow')), `${size}: Hire shows only the NPC Guild`);
    await shot(pg, 'guild-hire', size);
    await tabTo('party'); await pg.waitForTimeout(300); await pg.evaluate(() => document.getElementById('f-recruit').click()); await pg.waitForTimeout(500);
    const pl = await pg.evaluate(() => { const g = document.getElementById('grow'), t = document.getElementById('tab-guild'); return g ? Math.round(g.getBoundingClientRect().top - t.getBoundingClientRect().top) : -1; });
    T.ok(pl >= 0 && pl < 200, `${size}: Recruit players lands on the Players Guild (${pl}px down, was 2,618 / 3,126)`);
    // wallet
    await pg.evaluate(() => document.querySelector('.purse .stat.gold').click()); await pg.waitForTimeout(400);
    const wl = await pg.evaluate(() => { const m = document.getElementById('modal'); return { open: !m.hidden && /Your wallet/.test(m.textContent), rows: m.querySelectorAll('.wrow').length, txt: m.textContent, wide: m.querySelector('.sheet') ? 0 : 0 }; });
    T.ok(wl.open && wl.rows === 9 && /900/.test(wl.txt) && !/NaN|undefined/.test(wl.txt), `${size}: wallet lists 9 currencies (${wl.rows})`);
    T.ok(!/\bLevel\b/.test(wl.txt), `${size}: wallet has no bare "Level"`);
    await shot(pg, 'wallet', size); await clear(pg);
    // Guide: folded cards, search, ? link
    await pg.evaluate(() => document.getElementById('btn-guide').click()); await pg.waitForTimeout(400);
    const gd = await pg.evaluate(() => ({ cards: document.querySelectorAll('.gbody details.gcard').length, open: document.querySelectorAll('.gbody details.gcard[open]').length }));
    T.ok(gd.cards > 3 && gd.open === 0, `${size}: Guide cards are folded (${gd.cards} cards, ${gd.open} open)`);
    await shot(pg, 'guide', size);
    await pg.fill('#g-find', 'ascend'); await pg.waitForTimeout(300);
    const sr = await pg.evaluate(() => [...document.querySelectorAll('.gbody details.gcard')].filter(d => !d.closest('[hidden]')).map(d => d.dataset.gt));
    T.ok(sr.includes('Hero Ascension'), `${size}: searching "ascend" finds Hero Ascension (${sr.join(', ')})`);
    await shot(pg, 'guide-search', size); await clear(pg);
    await pg.evaluate(() => { const b = document.querySelector('[data-gtopic="grow|The Eternal Crystal"]'); b.click(); }); await pg.waitForTimeout(500);
    T.ok(await pg.evaluate(() => { const d = document.querySelector('.gbody details.gcard[open]'); return !!d && d.dataset.gt === 'The Eternal Crystal'; }), `${size}: the ? on the Crystal opens its Guide card`); await clear(pg);
    // quests order
    await pg.evaluate(() => document.getElementById('quests').click()); await pg.waitForTimeout(400);
    const qo = await pg.evaluate(() => { const t = document.getElementById('modal').textContent; return { dq: t.indexOf('Daily quests'), bb: t.search(/Bounty board/i), folds: document.querySelectorAll('#modal details.qfold:not([open])').length }; });
    T.ok(qo.dq >= 0 && qo.dq < qo.bb && qo.folds === 2, `${size}: daily quests first, two folded extras (${JSON.stringify(qo)})`); await clear(pg);
    // goal is tappable
    await pg.evaluate(() => { document.getElementById('goaltext').textContent = 'Open the Eternal Crystal'; document.getElementById('goal').click(); }); await pg.waitForTimeout(500);
    T.ok(await pg.evaluate(() => !document.getElementById('tab-rekindle').hidden && document.getElementById('tab-rekindle').dataset.view === 'rekindle'), `${size}: a Crystal goal opens Skills, Rekindle and NP+`);
    await shot(pg, 'endgame', size);
    T.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no sideways scroll`);
    for (const tut of [true, false]) {
      await pg.evaluate(tut => { const S = window.LHDebug.S; S.notesShown = 166; S.seenNotes = 166; if (!tut) { S.tut = { i: 2, done: false }; S.created = Date.now() - 2 * 864e5; } window.LHDebug.save(); }, tut);
      await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
      await pg.waitForTimeout(6000);
      const w = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent }));
      T.ok(w.open && /Easier to find your way/.test(w.txt) && !/\bLevel\b/.test(w.txt), `${size}: v167 What's new opens (tutorial ${tut ? 'done' : 'unfinished'})`);
      if (tut) await shot(pg, 'v167-whats-new', size);
    }
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  // Codex review on PR 179: the slim camp line must fit a 320 px phone at the main camp and in the Deep.
  for (const fl of [1, 171]) {
    const { ctx, pg } = await boot(br, url, 'small', L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'tide'); s.hxp = 3e9; s.maxFloor = s.maxFloorEver = 205; s.floor = 1; s.campReturn = 171; return s; });
    await pg.evaluate(fl => { const S = window.LHDebug.S; S.floor = fl; }, fl); await pg.waitForTimeout(1200); await clear(pg);
    const r = await pg.evaluate(() => { const c = document.querySelector('#campbar .campbar'); return { sw: c.scrollWidth, cw: c.clientWidth, txt: c.textContent }; });
    T.ok(r.sw <= r.cw, `320px, floor ${fl}: slim camp line fits (${r.sw}/${r.cw}, ${r.txt})`); await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})();
