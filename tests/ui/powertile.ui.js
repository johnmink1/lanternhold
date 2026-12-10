// node tests/ui/powertile.ui.js
// Companion Power tile (Kyvia, Discord 5 Dec 2026): a Legendary companion (Grimsby) showed "Power 70%", the story-companion
// number, though Legendaries grow far stronger per power level. The tile now says Legendary; story companions keep 70%.
// v166: the tile is now Rarity (hire rarity, Legendary, or 'Story, 70%').
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('power tile');
const MK = L => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Test', 'unsworn'); s.levels.grimsby = 200; s.party = ['you', 'grimsby', null, null, null]; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, MK);
    const tile = id => pg.evaluate(id => { document.getElementById('modal').hidden = true; window.LHDebug.openProfile(id);
      const t = [...document.querySelectorAll('.pkpi > *')].map(x => x.textContent).find(x => /^Rarity/.test(x)); return t || ''; }, id);
    const g = await tile('grimsby');
    T.ok(/Legendary/.test(g) && !/70%/.test(g), `${size}: Grimsby's Rarity tile says Legendary (${g})`);
    const story = await pg.evaluate(() => Object.keys(window.LHDebug.S.levels).find(id => id !== 'you' && id !== 'grimsby' && !window.LHDebug.L.LEGENDS.includes(id) && !window.LHDebug.L.memberById(id).rar));
    if (story) { const t = await tile(story); T.ok(/70%/.test(t), `${size}: story companion ${story} keeps 70% (${t})`); }
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
