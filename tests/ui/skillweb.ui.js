// node tests/ui/skillweb.ui.js   (SHOTS=dir to save screenshots)
// v174: the Skill Web on the Skills tab (an old v173 tree moved onto the web, tap a node, Learn path, keystone, bar
// chips, zoom) and the Armorer's Temper tab, on desktop and phone, with no sideways scroll and no page errors.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('skill web + temper');
const NODES = require('../../lanternhold/core.js').WEB_LIST.length;
const SAVE = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Test', 'unsworn');
  s.maxFloor = s.maxFloorEver = s.floor = 200; s.np = 2; s.heroRar = 'epic'; s.kindling = 120; s.gold = 1e15; s.levels.you = 300;
  // a full v173 rogue tree plus six deep nodes, saved the old way (loading it moves it onto the web)
  s.skills = {}; for (const br of L.SKILL_TREES.rogue) for (const k of br.s) s.skills[k.id] = k.r;
  for (const id of ['rogue.0.b0', 'rogue.0.b1', 'rogue.0.b2', 'rogue.0.b3', 'rogue.2.a0', 'rogue.x.0']) s.skills[id] = 1;
  const it = L.rollGear(s, 120, {}, Math.random); it.uid = 'tempme'; it.cls = 'rogue'; it.ilvl = 150; s.bag.push(it);
  return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, SAVE); await pg.waitForTimeout(800); await clear(pg);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="rekindle"]').click()); await pg.waitForTimeout(300); await pg.evaluate(() => document.querySelector('.subseg [data-v="tree"]').click()); await pg.waitForTimeout(400);
    const tap = id => pg.evaluate(id => { const g = document.querySelector('[data-wn="' + id + '"] .hit'), o = { bubbles: true, pointerId: 7, clientX: 5, clientY: 5 };
      g.dispatchEvent(new PointerEvent('pointerdown', o)); g.dispatchEvent(new PointerEvent('pointerup', o)); }, id);
    const m = await pg.evaluate(() => ({ nodes: document.querySelectorAll('#wsvg [data-wn]').length, got: document.querySelectorAll('#wsvg .wn.got').length, open: document.querySelectorAll('#wsvg .wn.open').length,
      old: Object.keys(window.LHDebug.S.skills).filter(id => !id.startsWith('w.')).length, spent: window.LH.skillSpent(window.LHDebug.S), k: window.LHDebug.S.kindling,
      map: (() => { const r = document.getElementById('wmap').getBoundingClientRect(); return [r.width, r.height]; })(),
      w: document.documentElement.scrollWidth, vw: innerWidth, txt: document.getElementById('skills').textContent }));
    T.ok(m.nodes === NODES, `${size}: the whole web is drawn (${m.nodes})`);
    T.ok(m.old === 0 && m.got === 31 && m.spent === 48 + 11 && m.k === 120, `${size}: the old tree moved onto the web at the same cost (${m.got} nodes, ${m.spent} spent, ${m.k} left)`);
    T.ok(m.open > 3, `${size}: nodes next to learned ones glow (${m.open})`);
    T.ok(m.map[0] > 280 && m.map[1] >= 300, `${size}: the map is a usable size (${m.map})`);
    T.ok(!/undefined|NaN/.test(m.txt), `${size}: no broken text`);
    T.ok(m.w <= m.vw, `${size}: no sideways scroll (${m.w} > ${m.vw})`);
    if (process.env.SHOTS) { await pg.evaluate(() => document.getElementById('wmap').scrollIntoView()); await pg.waitForTimeout(200); await pg.screenshot({ path: process.env.SHOTS + '/web-' + size + '.png' }); }
    // tap a far node in the mage's ground: info panel with Learn path
    await tap('w.mage.0.2'); await pg.waitForTimeout(200);
    const info = await pg.evaluate(() => ({ t: document.querySelector('.winfo').textContent, btn: (document.querySelector('[data-learnpath]') || {}).textContent, pth: document.querySelectorAll('#wsvg .wn.pth').length }));
    T.ok(/Kindle III/.test(info.t) && /Learn path/.test(info.btn || '') && info.pth >= 2, `${size}: tapping a far node shows its path (${info.btn}, ${info.pth} on path)`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/web-path-' + size + '.png' });
    await pg.evaluate(() => document.querySelector('[data-learnpath]').click()); await pg.waitForTimeout(200);
    T.ok(await pg.evaluate(() => !!window.LHDebug.S.skills['w.mage.0.2'] && window.LH.sk(window.LHDebug.S, 'dps') > 0), `${size}: Learn path walks a rogue into the mage’s Fire`);
    // keystone on the Epic hero
    await tap('w.rogue.2.a1'); await pg.waitForTimeout(150); await pg.evaluate(() => { const b = document.querySelector('[data-learn="w.rogue.2.a1"]'); b && b.click(); });
    await tap('w.rogue.2.a2'); await pg.waitForTimeout(150); await pg.evaluate(() => { const b = document.querySelector('[data-learn="w.rogue.2.a2"]'); b && b.click(); });
    T.ok(await pg.evaluate(() => !!window.LHDebug.S.skills['w.rogue.2.a2']), `${size}: Lone Wolf learned by tapping`);
    // bench Shadow Flurry with its chip, Shadowstep takes its place
    await pg.evaluate(() => document.querySelector('.wbar [data-specbar="flurry"]').click()); await pg.waitForTimeout(200);
    const bar = await pg.evaluate(() => [...document.querySelectorAll('#abilities [data-spec]')].map(b => b.dataset.spec));
    T.ok(bar.length === 3 && !bar.includes('flurry') && bar.includes('shadowstep'), `${size}: bar swaps abilities (${bar.join(',')})`);
    await pg.evaluate(() => document.querySelector('[data-wz="out"]').click()); await pg.evaluate(() => document.querySelector('[data-wz="out"]').click());
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/web-far-' + size + '.png' });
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
