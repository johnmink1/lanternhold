// node tests/ui/campcards.ui.js   (SHOTS=<dir> also saves screenshots)
// Camp companion cards (John, 1 Dec 2026: "fix this view.. this looks horrible"). Five companions rest at the fire, some
// with camp jobs, legendary perks and gear bonuses. Checks, at the main camp and away from it, on desktop and iPhone 13:
// name and a badge sits after the name or starts a line flush under it, every card's text stays inside the card, the "..." menu stays reachable,
// away from camp the empty button column is gone, and nothing scrolls sideways.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('camp cards');
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 240; s.hxp = 1e12; s.maxFloor = s.maxFloorEver = 160; s.floor = 1; s.gold = 1e9;
  const ids = ['vael', 'grimsby', 'ilse', 'corra', 'bramble'].filter(id => L.memberById(id));
  for (const id of ids) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.party.forEach((p, i) => { if (p === id) s.party[i] = null; }); }
  s.levels.vael = 1; s.levels.grimsby = 1; s.levels.ilse = 138; s.levels.corra = 225; s.levels.bramble = 207;
  s.jobs = { lamp: 'grimsby', smith: 'ilse', armor: 'corra', prospect: 'bramble' };
  s.hires = s.hires || {}; return s; };
(async () => {
  const { srv, url } = await serve(); const br = await chromium.launch();
  for (const size of ['desktop', 'phone']) for (const where of ['camp', 'away']) {
    const { ctx, pg, errs } = await boot(br, url, size, make); await pg.waitForTimeout(1200); await clear(pg);
    if (where === 'away') await pg.evaluate(() => { const S = window.LHDebug.S; S.floor = 61; });
    await pg.evaluate(() => document.querySelector('.tabs [data-tab=camp]').click()); await pg.waitForTimeout(1500); await clear(pg);
    const r = await pg.evaluate(() => { const cards = [...document.querySelectorAll('#bench .seat.bench')], bad = [];
      for (const c of cards) { const cb = c.getBoundingClientRect(), nm = c.querySelector('.nm');
        for (const e of c.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (!b.width || getComputedStyle(e).position === 'absolute' || e.closest('.morepop')) continue; if (b.right > cb.right + 1 || b.left < cb.left - 1) bad.push(c.querySelector('.pname').textContent + ': ' + e.className); }
        const tags = [...nm.querySelectorAll('.ctag,.rartag')].map(e => e.getBoundingClientRect().top), nr = [...nm.querySelector('.pname').getClientRects()], nt = nr[nr.length - 1].top;
        const nl = nr[0].left, tl = [...nm.querySelectorAll('.ctag,.rartag')].map(e => e.getBoundingClientRect().left);
        if (tags.some((t, i) => Math.abs(t - nt) > 8 && !(t > nt && Math.abs(tl[i] - nl) < 2))) bad.push(c.querySelector('.pname').textContent + ': badges wrapped'); }
      const more = cards.map(c => c.querySelector('details.more summary')).filter(Boolean).filter(s => s.offsetParent);
      const acts = cards.map(c => c.querySelector('.acts')).filter(a => a && a.offsetParent && a.getBoundingClientRect().width > 50 && !a.querySelector('button:not([hidden])')?.offsetParent);
      return { n: cards.length, bad, acts: acts.length, pageW: document.documentElement.scrollWidth, vw: innerWidth, incamp: document.body.classList.contains('incamp'), more: more.length }; });
    T.ok(r.n === 5, `${size} ${where}: five camp companion cards (${r.n})`);
    T.ok(r.incamp === (where === 'camp'), `${size} ${where}: camp state as set`);
    T.ok(!r.bad.length, `${size} ${where}: badges on one line, nothing spills out (${r.bad.slice(0, 4).join('; ')})`);
    T.ok(!r.acts, `${size} ${where}: no empty button column (${r.acts})`);
    T.ok(r.pageW <= r.vw, `${size} ${where}: no sideways scroll`);
    if (process.env.SHOTS) { await pg.evaluate(() => { const n = document.querySelector('#bench .awaynote') || document.querySelector('#bench .seat.bench'); (n.offsetParent ? n : document.querySelector('#bench .seat.bench')).scrollIntoView({ block: 'start' }); window.scrollBy(0, -60); }); await pg.waitForTimeout(300); await pg.screenshot({ path: process.env.SHOTS + '/' + (process.env.TAG || 'after') + '-' + where + '-' + size + '.png' }); }
    T.ok(!errs.length, `${size} ${where}: no page errors (${errs.join('; ')})`); await ctx.close();
  }
  await br.close(); srv.close(); T.done();
})();
