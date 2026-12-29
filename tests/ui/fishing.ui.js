// node tests/ui/fishing.ui.js   (SHOTS=dir to save screenshots)
// v191 Fishing: Town has a Fishing place, the window's four pages fit on desktop and phone, a cast by hand can be reeled in,
// selling, cooking, buying, wearing and enchanting work by tapping, and the v191 What's new opens once.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('fishing ui');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 51; s.dust = 50000;
  const now = Date.now(), log = {}; L.FISH.slice(0, 19).forEach((x, i) => { if (i % 5 !== 4) log[x.id] = [i + 1, (x.a + x.b) / 2, 1.2]; }); let x = 0; for (let i = 1; i < 16; i++) x += L.fishNeed(i);
  s.fish = { at: now, x: x + 900, sc: 5200, pr: 14, pole: 'cane', poles: { willow: [], cane: [['swift', 2]] }, box: 1, own: { hat1: 1, net1: 1, hat4: 1 }, gear: { hat: 'hat4', net: 'net1' }, lures: { spin: 12 }, lure: 'spin', pool: 'fun', log,
    bag: [['cis0', 5, 0.04], ['cis0', 6.2, 0.08], ['fun1', 7, 0.27], ['fun5', 8.4, 0.47], ['fun6', 21, 8.3], ['mos7', 41, 44.8], ['mos3', 22, 4.8]] }; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch(); const shot = async (pg, n) => { if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); };
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1500); await clear(pg);
    await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.camp = 'hold'; document.body.appendChild(b); b.click(); b.remove(); }); await pg.waitForTimeout(700);
    T.ok(await pg.evaluate(() => !!document.querySelector('#townbox [data-hold=fish]')), size + ': Town has Fishing'); await pg.evaluate(() => document.querySelector('#townbox [data-hold=fish]').scrollIntoView({ block: 'center' })); await shot(pg, 'town-' + size);
    await pg.click('#townbox [data-hold=fish]'); await pg.waitForTimeout(500);
    for (const v of ['water', 'bag', 'tackle', 'log']) {
      await pg.click('[data-fv="' + v + '"]'); await pg.waitForTimeout(200); if (v === 'tackle') { await shot(pg, 'fish-tackle-' + size); await pg.evaluate(() => document.querySelectorAll('#fishbody details').forEach(d => d.open = true)); await pg.waitForTimeout(150); }
      const h = await pg.evaluate(() => { const b = document.getElementById('fishbody'), R = b.getBoundingClientRect(); return { txt: b.textContent, bad: [...b.querySelectorAll('img')].filter(i => !i.naturalWidth).length, wide: b.scrollWidth > b.clientWidth + 2, out: [...b.querySelectorAll('button,small,b')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > R.right + 2 || r.left < R.left - 2); }).length }; });
      T.ok(!h.bad && !h.wide && !h.out, `${size} ${v}: pictures load and nothing runs off the side (${h.bad}/${h.wide}/${h.out})`); T.ok(!/undefined|NaN/.test(h.txt) && !/(^|[^g]) Level \d/.test(h.txt), `${size} ${v}: clean text`);
      if (process.env.SHOTS) { await shot(pg, 'fish-' + v + '-open-' + size); if (v === 'tackle') for (const id of ['ench', 'myth', 'pole']) { await pg.evaluate(id => document.querySelector('[data-ffold=' + id + ']').scrollIntoView(), id); await shot(pg, 'fish-' + id + '-' + size); } }
      if (v === 'tackle') await pg.evaluate(() => document.querySelectorAll('#fishbody details').forEach(d => d.open = true));
    }
    const S = f => pg.evaluate(f);
    await pg.click('[data-fsp="cis0"]'); T.ok(/caught · longest/.test(await S(() => document.getElementById('fishbody').textContent)), size + ': a fish in the log shows its records');
    // tackle
    await pg.click('[data-fv="tackle"]'); await S(() => document.querySelector('[data-fbuy="gear:boots1"]').click()); await S(() => document.querySelector('[data-fench="0:swift"]').click()); await pg.waitForTimeout(150);
    let s = await S(() => { const S = window.LHDebug.S; return { f: S.fish, d: S.dust }; }); T.ok(s.f.gear.boots === 'boots1' && s.f.sc === 4800 && s.f.poles.cane[0][1] === 3 && s.d < 50000, size + ': buys boots and raises an enchant');
    await S(() => document.querySelector('[data-fench="0:fort"]').click()); T.ok(await S(() => window.LHDebug.S.fish.poles.cane[0][0] === 'swift' && /Tap it again/.test(document.getElementById('fishbody').textContent)), size + ': replacing an enchant asks first');
    // basket
    await pg.click('[data-fv="bag"]'); await pg.click('[data-fcook="mos7"]'); await pg.waitForTimeout(150); T.ok(await S(() => window.LH.fishMeal(window.LHDebug.S).v === 0.08), size + ': cooks a Legendary meal');
    await pg.click('[data-fsell="common"]'); await pg.waitForTimeout(100); T.ok(await S(() => window.LHDebug.S.fish.bag.length === 3), size + ': sells the Commons');
    await pg.click('[data-fsell="all"]'); T.ok(await S(() => window.LHDebug.S.fish.bag.length === 3), size + ': Sell everything asks first'); await pg.click('[data-fsell="all"]'); T.ok(await S(() => !window.LHDebug.S.fish.bag.length), size + ': then sells');
    // cast by hand, reeled in at the middle
    await pg.click('[data-fv="water"]'); const n0 = await S(() => window.LHDebug.S.stats.fishBites || 0); await pg.click('[data-f="cast"]'); await pg.waitForSelector('[data-f="reel"]', { timeout: 6000 }); await pg.waitForTimeout(80); await shot(pg, 'fish-bite-' + size);
    await S(() => new Promise(ok => { const go = () => { const m = document.getElementById('fmk'); if (m && Math.abs(parseFloat(m.style.left) - 50) < 7) { document.querySelector('[data-f="reel"]').click(); ok(); } else requestAnimationFrame(go); }; go(); })); await pg.waitForTimeout(200);
    s = await S(() => ({ n: window.LHDebug.S.stats.fishBites, left: window.LH.castsLeft(window.LHDebug.S), c: !!document.querySelector('.fcatch') })); T.ok(s.n === n0 + 1 && s.left === 29 && s.c, size + ': a cast is reeled in once and shows its result ' + JSON.stringify(s)); await shot(pg, 'fish-caught-' + size);
    await pg.click('[data-f="cast"]'); await pg.waitForSelector('[data-f="reel"]', { timeout: 6000 }); await pg.waitForSelector('[data-f="cast"]', { timeout: 9000 }); T.ok(/Too slow/.test(await S(() => document.querySelector('.fcatch').textContent)), size + ': a bite left alone gets away');
    await S(() => { const S = window.LHDebug.S; S.notesShown = S.seenNotes = 190; window.LHDebug.save(); }); await pg.reload(); await pg.waitForFunction(() => window.LHDebug && window.LHDebug.S && window.LHDebug.S.hero, null, { timeout: 15000 }); await pg.waitForTimeout(6000);
    const wn = await S(() => ({ open: !document.getElementById('modal').hidden, txt: document.getElementById('modal').textContent })); T.ok(wn.open && /Fishing/.test(wn.txt) && /Tidecaller/.test(wn.txt), size + ': the v191 What’s new opens'); await shot(pg, 'v191-whats-new-' + size);
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
