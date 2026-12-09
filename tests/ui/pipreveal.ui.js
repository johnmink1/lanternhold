// node tests/ui/pipreveal.ui.js   (SHOTS=dir to save screenshots)
// v173 Pip cache reveal (John, 8 Dec 2026: "when you buy a pip cache.. have a little popup window that shows what you
// got.. if its an item display the item and stats"). Opening a crate opens a reveal window with the item card (rarity,
// power level, item level, stats, enchants); a Curio shows as a second card; "Open another" buys the same crate again.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('pip reveal ui');
const np = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.maxFloor = 259; s.maxFloorEver = 260; s.floor = 1; s.np = 1;
  s.gold = 1e15; s.reno = {}; s.embers = 900; s.emberSpend = 900; s.emberSpent = 0; s.pip = { n: 9, spent: 0, opened: 0 }; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, np); await pg.waitForTimeout(1000); await clear(pg);
    await pg.evaluate(() => window.LHDebug.visitEnch('dicer')); await pg.waitForTimeout(800);
    const bag0 = await pg.evaluate(() => window.LHDebug.S.bag.length);
    await pg.evaluate(() => document.querySelector('#enchpanel [data-crate="pouch"]').click()); await pg.waitForTimeout(700);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/pouch-' + size + '.png' });
    const r = await pg.evaluate(() => { const m = document.getElementById('modal'), S = window.LHDebug.S, it = S.bag[S.bag.length - 1];
      return { open: !m.hidden, txt: m.textContent, name: window.LH.gearName(it), stats: m.querySelectorAll('.preveal .ist').length, again: !!m.querySelector('#pr-again'), bag: S.bag.length }; });
    T.ok(r.open && /Cloth Pouch/.test(r.txt) && r.txt.includes(r.name), `${size}: opening a Cloth Pouch shows a reveal window naming ${r.name}`);
    T.ok(r.stats > 0 && /power level/.test(r.txt) && !/\bLevel\b/.test(r.txt), `${size}: the card shows its stats (${r.stats}) and power level wording`);
    T.ok(r.again && r.bag === bag0 + 1, `${size}: Open another button is there and one piece went in the bag`);
    await pg.evaluate(() => (document.getElementById('pr-again') || { click() {} }).click()); await pg.waitForTimeout(700);
    const a = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, bag: window.LHDebug.S.bag.length }));
    T.ok(a.open && a.bag === bag0 + 2, `${size}: Open another opens a second pouch (${a.bag - bag0} pieces)`);
    // Gilded Casket at Curio pity: item card plus a Curio card
    await pg.evaluate(() => { document.getElementById('modal').hidden = true; document.querySelector('#enchpanel [data-crate="casket"]').click(); }); await pg.waitForTimeout(700);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/casket-' + size + '.png' });
    const c = await pg.evaluate(() => { const m = document.getElementById('modal'); return { open: !m.hidden, cards: m.querySelectorAll('.preveal .icard').length, txt: m.textContent, w: m.querySelector('.sheet').scrollWidth, cw: m.querySelector('.sheet').clientWidth }; });
    T.ok(c.open && c.cards === 2 && /Curio/.test(c.txt), `${size}: a Casket with a Curio shows two cards (${c.cards})`);
    T.ok(c.w <= c.cw + 1, `${size}: nothing sticks out sideways (${c.w} vs ${c.cw})`);
    await pg.evaluate(() => (document.getElementById('pr-close') || { click() {} }).click()); await pg.waitForTimeout(300);
    T.ok(await pg.evaluate(() => document.getElementById('modal').hidden), `${size}: Close shuts the window`);
    // What's new for a v172 player
    await pg.evaluate(() => { const S = window.LHDebug.S; S.notesShown = 172; S.seenNotes = 172; window.LHDebug.save(); });
    await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
    await pg.waitForTimeout(6000);
    const w = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent }));
    T.ok(w.open && /A deeper skill tree/.test(w.txt) && /crate at Pip’s wagon/.test(w.txt), `${size}: v173 What's new opens (${w.open}, ${w.txt.slice(0, 60)})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/v173-whats-new-' + size + '.png' });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
