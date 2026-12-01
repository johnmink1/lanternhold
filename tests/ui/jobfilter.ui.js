// node tests/ui/jobfilter.ui.js   (SHOTS=<dir> also saves screenshots)
// Job filter in the slot picker, on desktop and iPhone 13 (John, 1 Dec 2026: "filter out gear that has a job specific
// role on it so I dont have to dig through gear"). Checks: chips for each job found in the list plus All / No job with
// counts, the companion's own camp job is picked first, each chip shows only matching pieces, the choice survives
// Take off, and nothing scrolls sideways.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('job filter');
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 1e9; s.maxFloor = s.maxFloorEver = 160; s.floor = 1; s.autoAdvance = false;
  s.unlocked.push('bramble'); s.levels.bramble = 200; s.party.forEach((id, i) => { if (id === 'bramble') s.party[i] = null; }); s.bag = [];
  const ring = j => { let it; for (let i = 0; i < 5000; i++) { it = L.rollGear(s, 101); if (it.slot === 'ring' && !it.jset) break; } it.cls = 'rogue'; it.rar = 'epic'; if (j) it.aff = { j, v: 0.2 }; else delete it.aff; it.up = 0; s.bag.push(it); return it; };
  const worn = ring('prospect'); L.equip(s, 'bramble', worn.uid, 'ring1');
  ['prospect', 'prospect', 'herb', null, null, null, 'forage'].forEach(ring);
  s.jobs = { prospect: 'bramble' }; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch(); const shots = process.env.SHOTS;
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(1200); await clear(pg);
    await pg.click('[data-tab=gear]'); await pg.waitForTimeout(250);
    await pg.evaluate(() => { const d = document.querySelector('#gearwho details'); if (d && !d.open) d.querySelector('summary').click(); }); await pg.waitForTimeout(150);
    await pg.click('#gearwho [data-who=bramble]'); await pg.waitForTimeout(300);
    await pg.click('#gearslots [data-pos=ring1]'); await pg.waitForTimeout(300);
    if (shots) await pg.screenshot({ path: shots + '/picker-' + size + '.png' });
    const st = () => pg.evaluate(() => { const S = window.LHDebug.S, L = window.LH, rows = [...document.querySelectorAll('#modal .pklist [data-pick]')].map(b => L.itemOf(S, b.dataset.pick));
      return { chips: [...document.querySelectorAll('#modal .pkjobs [data-jf]')].map(b => b.dataset.jf + ':' + b.querySelector('em').textContent), on: (document.querySelector('#modal .pkjobs .on') || {}).dataset?.jf,
        jobs: rows.map(it => (it.aff && it.aff.j) || it.jset || 'none'), note: (document.querySelector('#modal .picker > .note') || {}).textContent, pageW: document.documentElement.scrollWidth, vw: innerWidth }; });
    const a = await st();
    T.ok(a.chips.join(',') === 'all:7,forage:1,herb:1,prospect:2,none:3', `${size}: chips with counts (${a.chips})`);
    T.ok(a.on === 'prospect' && a.jobs.length === 2 && a.jobs.every(j => j === 'prospect'), `${size}: starts on Bramble's own job, Prospector (${a.on}: ${a.jobs})`);
    await pg.click('#modal [data-jf=none]'); await pg.waitForTimeout(200);
    const b = await st(); T.ok(b.on === 'none' && b.jobs.length === 3 && b.jobs.every(j => j === 'none'), `${size}: No job shows only plain pieces (${b.jobs})`);
    await pg.click('#modal [data-jf=all]'); await pg.waitForTimeout(200);
    const c = await st(); T.ok(c.on === 'all' && c.jobs.length === 7, `${size}: All shows every piece (${c.jobs.length})`);
    await pg.click('#modal [data-jf=herb]'); await pg.waitForTimeout(200);
    if (shots) await pg.screenshot({ path: shots + '/picker-herb-' + size + '.png' });
    const d = await st(); T.ok(d.jobs.join() === 'herb', `${size}: Herbalist shows the Herbalist piece (${d.jobs})`);
    await pg.click('#modal #pk-off'); await pg.waitForTimeout(250);
    const e = await st(); T.ok(e.on === 'herb' && e.chips.includes('prospect:3'), `${size}: filter kept after Take off, worn ring back in the list (${e.on}, ${e.chips})`);
    T.ok(a.pageW <= a.vw && e.pageW <= e.vw, `${size}: no sideways scroll`);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
