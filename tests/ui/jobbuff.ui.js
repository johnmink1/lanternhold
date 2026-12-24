// node tests/ui/jobbuff.ui.js   (SHOTS=<dir> also saves screenshots)
// Camp job buffs from worn gear, on desktop and iPhone 13 (John, 1 Dec 2026: Bramble wore two Prospector rings, but the
// Gear tab only showed Damage and Health; the job bonus was only in each ring's details). Checks: the gear doll shows a
// Prospector tile with the job's output and the gear boost summed over BOTH rings, the per-job and per-companion job
// pickers and the Camp card carry the same "gear +X%" tag, and nothing scrolls sideways.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('job buffs');
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 1e9; s.maxFloor = s.maxFloorEver = 160; s.floor = 1; s.autoAdvance = false;
  s.unlocked.push('bramble'); s.levels.bramble = 160; s.party.forEach((id, i) => { if (id === 'bramble') s.party[i] = null; }); s.bag = [];
  s.unlocks = s.unlocks || {}; s.unlocks.bramble = Object.assign({}, s.unlocks.bramble, { rings: 1 });
  const ring = v => { let it; for (let i = 0; i < 5000; i++) { it = L.rollGear(s, 101); if (it.slot === 'ring') break; } it.cls = 'rogue'; it.rar = 'epic'; it.aff = { j: 'prospect', v }; it.up = 0; s.bag.push(it); return it; };
  const a = ring(0.3), b = ring(0.25); L.equip(s, 'bramble', a.uid, 'ring1'); L.equip(s, 'bramble', b.uid, 'ring2');
  s.jobs = { prospect: 'bramble' }; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch(); const shots = process.env.SHOTS;
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(1200); await clear(pg);
    const want = await pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH; return { gear: Math.round(L.jobGear(S, 'bramble', 'prospect') * 100), out: Math.round(L.jobValue(S, L.JOBS.find(j => j.id === 'prospect'), 'bramble') * 100), worn: Object.keys(S.gear.bramble || {}).length }; });
    T.ok(want.worn === 2 && want.gear === 55, `${size}: Bramble wears both Prospector rings (${want.worn} worn, gear +${want.gear}%)`);
    // Gear tab doll
    await pg.click('[data-tab=gear]'); await pg.waitForTimeout(250);
    await pg.evaluate(() => { const d = document.querySelector('#gearwho details'); if (d && !d.open) d.querySelector('summary').click(); }); await pg.waitForTimeout(150);
    await pg.click('#gearwho [data-who=bramble]'); await pg.waitForTimeout(300);
    if (shots) { await pg.evaluate(() => document.querySelector('.doll').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(150); await pg.screenshot({ path: shots + '/gear-' + size + '.png' }); }
    const d = await pg.evaluate(() => { const t = document.querySelector('.doll .djob'); return { txt: t && t.textContent, now: t && t.classList.contains('now'), pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
    T.ok(d.txt && /Prospector/.test(d.txt) && d.txt.includes('+' + want.out + '%') && d.txt.includes('+' + want.gear + '% from gear') && d.now, `${size}: gear doll shows the Prospector job tile (${d.txt})`);
    T.ok(d.pageW <= d.vw, `${size}: no sideways scroll on the Gear tab`);
    // Camp tab card + job pickers
    await pg.evaluate(() => document.querySelector('.tabs [data-tab=party]').click()); await pg.click('#tab-party [data-pv=camp]'); await pg.waitForTimeout(300);
    if (shots) { await pg.evaluate(() => document.querySelector('[data-jobfor=bramble]').closest('.seat').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(150); await pg.screenshot({ path: shots + '/camp-' + size + '.png' }); }
    const c = await pg.evaluate(() => { const b = document.querySelector('[data-jobfor=bramble]'), card = b && b.closest('.seat'), g = card && card.querySelector('.jobline .gearb'); return g && g.textContent; });
    T.ok(c === 'gear +' + want.gear + '%', `${size}: Camp card job line has the gear tag (${c})`);
    await pg.evaluate(() => document.querySelector('[data-jobfor=bramble]').click()); await pg.waitForTimeout(300);
    if (shots) { await pg.evaluate(() => document.querySelector('#modal [data-pj=prospect]').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(150); await pg.screenshot({ path: shots + '/picknpc-' + size + '.png' }); }
    const p1 = await pg.evaluate(() => { const r = document.querySelector('#modal [data-pj=prospect] .gearb'), o = document.querySelector('#modal [data-pj=smith] .gearb'); return { p: r && r.textContent, other: !!o, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
    T.ok(p1.p === 'gear +' + want.gear + '%' && !p1.other, `${size}: companion's job picker tags Prospector only (${p1.p})`);
    await clear(pg);
    await pg.evaluate(() => document.querySelector('[data-job=prospect]').click()); await pg.waitForTimeout(300);
    if (shots) await pg.screenshot({ path: shots + '/pickjob-' + size + '.png' });
    const p2 = await pg.evaluate(() => { const r = document.querySelector('#modal [data-pick=bramble] .gearb'); return { p: r && r.textContent, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
    T.ok(p2.p === 'gear +' + want.gear + '%', `${size}: Prospector job picker tags Bramble (${p2.p})`);
    T.ok(p1.pageW <= p1.vw && p2.pageW <= p2.vw, `${size}: no sideways scroll in the pickers`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
