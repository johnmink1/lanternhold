// node tests/ui/hireclass.ui.js   (SHOTS=dir to save screenshots)
// v201: a Paladin, a Ranger and a Bard on offer at the Guild Hall, hired by a Mage, then in the party with the song switch.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('Sigil class hires UI');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 150; s.hxp = 2e6; s.maxFloor = s.maxFloorEver = 76; s.floor = 1; s.gold = 1e30; s.dust = 1e15; s.npcV = 1;
  for (const c of ['oduya']) { if (!s.unlocked.includes(c)) s.unlocked.push(c); s.levels[c] = 150; L.seat(s, c, 1); } L.hallState(s);
  s.hall.offers = [['paladin', 'Halden', 'rare'], ['ranger', 'Fenna', 'uncommon'], ['bard', 'Quill', 'rare'], ['tank', 'Rook', 'common'], ['mage', 'Edda', 'common'], ['necro', 'Sable', 'common']].map(([cls, name, rar], i) => ({ id: 'nz' + i, name, cls, side: 'mercy', rar, hue: 0 })); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk, { ls: { lh_guildv: 'hire' } }); await pg.waitForTimeout(1000); await clear(pg);
    const shot = n => process.env.SHOTS ? pg.screenshot({ path: `${process.env.SHOTS}/${n}-${size}.png` }) : 0;
    T.ok(await pg.evaluate(() => document.getElementById('songbar').hidden), `${size}: no song switch without a Bard`);
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="guild"]').click()); await pg.waitForTimeout(500); await clear(pg);
    await pg.evaluate(() => document.querySelector('.npcoffers').scrollIntoView({ block: 'start' })); await pg.waitForTimeout(200); await shot('guild');
    const cards = await pg.evaluate(() => [...document.querySelectorAll('.npcoffers .npcard')].map(c => c.textContent)); T.ok(['Paladin', 'Ranger', 'Bard'].every(n => cards.some(t => t.includes(n))), `${size}: all three are on offer (${cards.length} cards)`);
    for (const i of [0, 1, 2]) { await pg.evaluate(i => document.querySelector(`[data-hire="nz${i}|sign|gold"]`).click(), i); await pg.waitForTimeout(250); await clear(pg); }
    T.ok(await pg.evaluate(() => ['nz0', 'nz1', 'nz2'].every(id => window.LHDebug.S.unlocked.includes(id))), `${size}: a Mage without any unlock hires them`);
    await pg.evaluate(() => { const L = window.LH, S = window.LHDebug.S; S.floor = 74; S.foe = null; S.campReturn = 0; ['nz0', 'nz1', 'nz2'].forEach((id, i) => { if (!S.party.includes(id)) L.seat(S, id, i + 2); S.hp[id] = L.maxHpOf(S, id); }); document.querySelector('.tabs [data-tab="party"]').click(); });
    await pg.waitForTimeout(1600); await clear(pg); await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(300); await shot('party');
    const b = await pg.evaluate(() => { const x = document.getElementById('songbar'); return { hid: x.hidden, n: x.querySelectorAll('.songb').length, wide: document.documentElement.scrollWidth - innerWidth, skills: document.querySelectorAll('[data-cast]').length }; });
    T.ok(!b.hid && b.n === 3 && b.skills === 5, `${size}: the hired Bard's song switch shows (${JSON.stringify(b)})`);
    await pg.evaluate(() => { const f = [...document.querySelectorAll('nav button, .mnav button, .tabs button')].find(b => b.textContent.trim() === 'Fight' && b.offsetParent); if (f) f.click(); scrollTo(0, 0); }); await pg.waitForTimeout(400); await clear(pg); await shot('fight');
    await pg.click('#songbar [data-song="solace"]', { timeout: 5000 }); await pg.waitForTimeout(150); T.ok(await pg.evaluate(() => window.LHDebug.S.song === 'solace' && document.querySelector('.songb.on').dataset.song === 'solace'), `${size}: a tap changes the song`);
    await pg.evaluate(() => { const S = window.LHDebug.S; S.autoCast = false; S.abil = {}; S.cc = {}; S.down = {}; for (const id of S.party) S.res[id] = 100; }); await pg.waitForTimeout(400); // a button is disabled while its ability runs
    T.ok(await pg.evaluate(() => { const S = window.LHDebug.S; S.cc = {}; for (const id of ['nz0', 'nz1', 'nz2']) { delete S.abil[id]; S.res[id] = 100; delete S.down[id]; document.querySelector(`[data-cast="${id}"]`).click(); } return ['nz0', 'nz1', 'nz2'].every(id => S.abil[id]); }), `${size}: each one's ability button works`);
    await pg.waitForTimeout(150); await shot('cast');
    T.ok(await pg.evaluate(() => window.LH.heroCls(window.LHDebug.S) === 'mage'), `${size}: the hero is still a Mage`);
    T.ok(b.wide <= 0, `${size}: no sideways scroll`); T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2)})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
