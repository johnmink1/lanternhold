// node tests/ui/npkeep.ui.js   (SHOTS=dir to save screenshots)
// v187: the New Playthrough window lists Mythics and shards under Kept, and fits the screen.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('New Playthrough window');
const make = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.hxp = 5e7; s.levels.you = 900; s.floor = s.maxFloor = s.maxFloorEver = 401; (L.STORY || []).forEach(b => { s.story.seen[b.id] = 1; }); s.stats.playTime = 9e5; return s; };
const sess = { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, make, { ls: { 'lanternhold.session.v1': sess } }); await pg.waitForTimeout(1500); await clear(pg);
    T.ok(await pg.evaluate(() => window.LHDebug.L.npReady(window.LHDebug.S)), `${size}: the hero can start NP+1`);
    await pg.evaluate(() => { const b = document.getElementById('btn-np'); b.disabled = false; b.click(); }); await pg.waitForTimeout(500);
    const r = await pg.evaluate(() => { const c = document.querySelectorAll('.npcols > div'), m = document.querySelector('.npcols'); return c.length === 2 ? { a: c[0].textContent, b: c[1].textContent, over: m.scrollWidth - m.clientWidth } : { a: '', b: '', over: 99, tx: [...document.querySelectorAll('button')].map(x => x.textContent.trim()).filter(x => /NP|laythrough/.test(x)).join('|') }; });
    T.ok(/except Mythics/.test(r.a) && !/shards/.test(r.a), `${size}: Resets says except Mythics (${r.a.slice(0, 60)} ${r.tx || ''})`);
    T.ok(/Mythic gear and its upgrades/.test(r.b) && /boss shards and Gilded shards/.test(r.b), `${size}: Kept lists Mythics and shards`);
    const nt = await pg.evaluate(() => ({ w: [...document.querySelectorAll('.note')].map(x => x.textContent).join(' ') }));
    T.ok(/×2 health on floor 1, ×5 by floor 150 and ×10 by floor 400/.test(nt.w), `${size}: monster health runs to floor 400`);
    T.ok(r.over <= 0, `${size}: the lists fit (${r.over})`);
    if (process.env.SHOTS) await pg.screenshot({ path: process.env.SHOTS + '/npkeep-' + size + '.png' });
    if (process.env.SHOTS) { await pg.evaluate(() => document.querySelector('#np-type').scrollIntoView({ block: 'end' })); await pg.waitForTimeout(200); await pg.screenshot({ path: process.env.SHOTS + '/npkeep-end-' + size + '.png' }); }
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
