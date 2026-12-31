// node tests/ui/mastery.ui.js
// Region mastery (Codex, Progress) counts elites and goals while the page stays open (John, 25 Dec 2026: "is the
// region mastery updating?"; the page used to draw once and then stand still). Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('mastery ui'), SH = process.env.SHOTS;
const mk = `function (L) { const s = L.newState(); L.startGame(s, 'multi', 'tank', 'Test', 'unsworn'); s.levels.you = 60; s.hxp = 3e5; s.maxFloor = s.maxFloorEver = 45; s.floor = 25; s.autoAdvance = false;
  s.mast = { 0: 1, 1: 1, 2: 1, 3: 1 }; s.mastE = { 0: 11, 1: 10, 2: 10, 3: 10, 4: 15 }; return s; }`;
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk);
    await clear(pg);
    // Creature art that finishes loading also redraws the panel and would hide a frozen page, so that event is held back.
    await pg.evaluate(() => { window.addEventListener('lhsprites', e => e.stopImmediatePropagation(), true); document.querySelector('[data-tab="codex"]').click(); document.querySelector('[data-cx="road"]').click(); });
    await pg.waitForTimeout(400);
    const r = await pg.evaluate(async () => {
      const { L, S } = window.LHDebug, wait = () => new Promise(r => setTimeout(r, 1600)), rows = () => [...document.querySelectorAll('#roadbox .mrow')], txt = i => rows()[i].textContent;
      const row = rows()[2], other = rows()[0], a = txt(2);
      const kill = (floor, o) => { const f = S.floor, foe = S.foe; S.floor = floor; S.foe = Object.assign(L.makeFoe(S, () => 0.5), o); L.killFoe(S, Date.now(), () => 0.99, []); S.floor = f; S.foe = foe; };
      kill(22, { elite: true, side: 'iron', boss: false }); await wait(); const b = txt(2);
      for (let i = 0; i < 9; i++) kill(22, { elite: true, side: 'iron', boss: false }); await wait(); const c = txt(2), stars = rows()[2].querySelectorAll('.mg.done').length;
      return { n: rows().length, a, b, c, stars, mastE: S.mastE[2], kept: row.isConnected && other.isConnected, foot: document.querySelector('#roadbox .mastery > p:last-child').textContent };
    });
    T.ok(r.n === 5, `${size}: a row for each region reached (${r.n})`);
    T.ok(/10\/20/.test(r.a) && /11\/20/.test(r.b), `${size}: an elite kill counts while the page is open (${r.a} > ${r.b})`);
    T.ok(r.mastE === 20 && r.stars === 2 && /2\/3/.test(r.c), `${size}: the 20th lights the Warbands star (${r.c})`);
    T.ok(/\+1% health/.test(r.foot), `${size}: totals follow (${r.foot})`); T.ok(r.kept, `${size}: rows are updated in place`);
    T.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no sideways scroll`); T.ok(!errs.length, `${size}: no page errors (${errs})`);
    const look = await pg.evaluate(() => { const g = q => { const c = getComputedStyle(document.querySelector('#roadbox .mastery ' + q)); return [c.backgroundImage !== 'none', c.borderTopStyle].join(); }; return [g('.mg.done'), g('.mg:not(.done)')]; });
    T.ok(look[0] === 'true,solid' && look[1] === 'false,dashed', `${size}: finished goals are filled, the rest are outlines (${look.join(' / ')})`); // John, 31 Dec 2026: "hard to read what I've achieved"
    if (SH) { await pg.evaluate(() => document.querySelector('#roadbox .mastery').scrollIntoView()); await pg.screenshot({ path: `${SH}/mastery-${size}.png` }); }
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
