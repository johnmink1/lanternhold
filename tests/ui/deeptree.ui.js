// node tests/ui/deeptree.ui.js   (SHOTS=dir to save screenshots)
// v173: the deep skill tree on the Skills tab (forks, bridges, Ascend lock, ability bar toggle) and the Armorer's Temper
// tab, on desktop and phone, with no sideways scroll and no page errors.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('deep tree + temper');
const SAVE = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Test', 'unsworn');
  s.maxFloor = s.maxFloorEver = s.floor = 200; s.np = 2; s.heroRar = 'epic'; s.kindling = 120; s.gold = 1e15; s.levels.you = 300;
  for (const br of L.SKILL_TREES.rogue) for (const k of br.s) for (let r = 0; r < k.r; r++) L.learnSkill(s, k.id);
  for (const id of ['rogue.0.b0', 'rogue.0.b1', 'rogue.0.b2', 'rogue.0.b3', 'rogue.2.a0', 'rogue.x.0']) L.learnSkill(s, id);
  const it = L.rollGear(s, 120, {}, Math.random); it.uid = 'tempme'; it.cls = 'rogue'; it.ilvl = 150; s.bag.push(it);
  return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, SAVE); await pg.waitForTimeout(800); await clear(pg);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="rekindle"]').click()); await pg.waitForTimeout(300); await pg.evaluate(() => document.querySelector('.subseg [data-v="tree"]').click()); await pg.waitForTimeout(400);
    const m = await pg.evaluate(() => ({ forks: document.querySelectorAll('#skills .kfork').length, paths: document.querySelectorAll('#skills .kpath').length, bridges: document.querySelectorAll('#skills .kbrow .knode').length,
      asc: [...document.querySelectorAll('#skills .klock')].filter(e => /Ascend/.test(e.textContent)).length, foot: (document.querySelector('#skills .kfoot span') || {}).textContent,
      w: document.documentElement.scrollWidth, vw: innerWidth, bar: document.querySelectorAll('[data-specbar]').length, txt: document.getElementById('skills').textContent }));
    T.ok(m.forks === 3 && m.paths === 6, `${size}: three branches fork into six paths (${m.forks}/${m.paths})`);
    T.ok(m.bridges === 3, `${size}: three bridges`);
    T.ok(/of 99/.test(m.foot), `${size}: footer counts the full tree (${m.foot})`);
    T.ok(m.bar >= 4, `${size}: learned abilities have a bar button (${m.bar})`);
    T.ok(!/undefined|NaN/.test(m.txt), `${size}: no broken text`);
    T.ok(m.w <= m.vw, `${size}: no sideways scroll (${m.w} > ${m.vw})`);
    if (process.env.SHOTS) { await pg.evaluate(() => document.querySelector('#skills .ktree').scrollIntoView()); await pg.waitForTimeout(200); await pg.screenshot({ path: process.env.SHOTS + '/tree-' + size + '.png', fullPage: size === 'desktop' }); }
    // learn a keystone with a click (Epic hero)
    await pg.evaluate(() => { document.querySelector('[data-learn="rogue.2.a1"]').click(); });
    await pg.evaluate(() => { const b = document.querySelector('[data-learn="rogue.2.a2"]'); if (b) b.click(); });
    const k = await pg.evaluate(() => ({ got: !!window.LHDebug.S.skills['rogue.2.a2'], dps: window.LH.sk(window.LHDebug.S, 'dps') }));
    T.ok(k.got, `${size}: Lone Wolf learned by tapping`);
    // bench Shadow Flurry, Shadowstep takes its place on the bar
    await pg.evaluate(() => document.querySelector('[data-specbar="flurry"]').click()); await pg.waitForTimeout(200);
    const bar = await pg.evaluate(() => [...document.querySelectorAll('#abilities [data-spec]')].map(b => b.dataset.spec));
    T.ok(bar.length === 3 && !bar.includes('flurry') && bar.includes('shadowstep'), `${size}: bar swaps abilities (${bar.join(',')})`);
    // Temper at the Armorer
    await pg.evaluate(() => { window.LHDebug.visitEnch('arm'); }); await pg.waitForTimeout(600);
    await pg.evaluate(() => { const b = document.querySelector('[data-awmode="tp"]'); if (b) b.click(); }); await pg.waitForTimeout(300);
    const tp = await pg.evaluate(() => ({ tab: !!document.querySelector('[data-awmode="tp"]'), row: !!document.querySelector('[data-awa="tempme"]'), w: document.documentElement.scrollWidth, vw: innerWidth }));
    T.ok(tp.tab && tp.row, `${size}: Temper tab lists the item level 150 piece (${JSON.stringify(tp)})`);
    await pg.evaluate(() => document.querySelector('[data-awa="tempme"]').click()); await pg.waitForTimeout(300);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/temper-' + size + '.png' });
    await pg.evaluate(() => document.querySelector('[data-awgo="tp"]').click()); await pg.waitForTimeout(300);
    const after = await pg.evaluate(() => ({ ilvl: window.LH.itemOf(window.LHDebug.S, 'tempme').ilvl, done: (document.querySelector('.ewdone') || {}).textContent }));
    T.ok(after.ilvl === 240, `${size}: tempered to item level 240 (${after.ilvl}, ${after.done})`);
    T.ok(tp.w <= tp.vw, `${size}: Armorer fits`);
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 3).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
