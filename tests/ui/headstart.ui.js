// node tests/ui/headstart.ui.js   (SHOTS=dir to save screenshots)
// v175 (John, 23 Dec 2026): the Rekindle window offers a head start for Kindling, the Quests window shows weekly goals,
// and the v175 What's new opens once for a v174 player.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('head start and weekly goals ui');
const vet = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 300; s.maxFloor = s.maxFloorEver = 231; s.floor = 221; s.autoAdvance = false;
  s.embers = 900; s.emberSpend = 300; s.kindling = 0; s.hxp = 3e6; s.grand = { rekindle: 1 }; s.stats.rekindles = 5; for (let i = 0; i < 30; i++) { s.mast[i] = 7; s.mastE[i] = 20; } return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, vet); await pg.waitForTimeout(1000); await clear(pg);
    const shot = n => process.env.SHOTS ? pg.screenshot({ path: process.env.SHOTS + '/' + n + '-' + size + '.png' }) : null;
    // weekly goals
    await pg.evaluate(() => { const S = window.LHDebug.S; document.getElementById('quests').click(); S.weekly.q[0].have = S.weekly.q[0].n; S.weekly.q[1].have = Math.floor(S.weekly.q[1].n / 2); document.getElementById('quests').click(); }); await pg.waitForTimeout(400);
    let r = await pg.evaluate(() => ({ txt: document.getElementById('modal').textContent, n: document.querySelectorAll('#modal [data-wk]').length, over: document.documentElement.scrollWidth > innerWidth + 1, chip: document.getElementById('questct').textContent }));
    T.ok(/Weekly goals/.test(r.txt) && /8 Kindling/.test(r.txt) && r.n === 1 && !r.over, `${size}: weekly goals show with one Claim (${r.n})`);
    await pg.evaluate(() => { const h = [...document.querySelectorAll('#modal h3')].find(x => /Weekly/.test(x.textContent)); h.scrollIntoView({ block: 'start' }); }); await shot('weekly');
    r = await pg.evaluate(() => { const S = window.LHDebug.S, g = S.gold; document.querySelector('#modal [data-wk]').click(); return { up: S.gold > g, got: S.weekly.q[0].got, left: document.querySelectorAll('#modal [data-wk]').length }; });
    T.ok(r.up && r.got && !r.left, `${size}: claiming a goal pays once`);
    // head start
    await clear(pg); await pg.evaluate(() => { document.querySelector('.tabs [data-tab="rekindle"]').click(); const v = document.querySelector('[data-rkv="rekindle"]'); if (v) v.click(); }); await pg.waitForTimeout(1200); await pg.evaluate(() => document.getElementById('btn-rekindle').click()); await pg.waitForTimeout(400);
    r = await pg.evaluate(() => ({ open: !document.getElementById('modal').hidden, o: [...document.querySelectorAll('#modal .hstart')].map(x => x.textContent), on: (document.querySelector('#modal input[name=hstart]:checked') || {}).value, txt: document.getElementById('modal').textContent }));
    T.ok(r.open && r.on === '1' && r.o.join('|') === 'Floor 1Free|Floor 51' + '5 Kindling|Floor 111' + '11 Kindling', `${size}: three starts, floor 1 picked (${r.o.join(' | ')})`);
    T.ok(/full Embers from floor 162/.test(r.txt), `${size}: says where full Embers begin`);
    await pg.evaluate(() => document.querySelector('#modal input[value="111"]').click()); await shot('rekindle');
    r = await pg.evaluate(() => { const S = window.LHDebug.S; document.getElementById('m-yes').click(); document.getElementById('m-nopath').click(); document.getElementById('m-path').click(); return { f: S.floor, m: S.maxFloor, e: S.maxFloorEver, k: S.kindling }; });
    T.ok(r.f === 111 && r.m === 111 && r.e === 231 && r.k === 6, `${size}: the descent begins at 111 for 11 of 17 Kindling (${JSON.stringify(r)})`);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="rekindle"]').click()); await pg.waitForTimeout(1500); r = await pg.evaluate(() => ({ n: document.getElementById('rekindlenote').textContent, f: window.LHDebug.S.floor }));
    T.ok(/began at floor 111.*from floor 162/.test(r.n), `${size}: the Rekindle panel explains the run (${r.n})`);
    await pg.evaluate(() => { const S = window.LHDebug.S; S.notesShown = 174; S.seenNotes = 174; window.LHDebug.save(); }); await pg.reload();
    await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 });
    const w = await pg.waitForFunction(() => !document.getElementById('modal').hidden && /Head start and weekly goals/.test(document.getElementById('modal').textContent), null, { timeout: 12000 }).then(() => 1, () => 0);
    T.ok(w, `${size}: v175 What's new opens`); await shot('whats-new');
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
