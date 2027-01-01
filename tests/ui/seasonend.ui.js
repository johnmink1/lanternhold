// node tests/ui/seasonend.ui.js
// The end of Grand War Season 1 (1 Jan 2027): the countdown runs to the end of Sunday Jan 24 Eastern, after the last
// finale; then the strip and war room wait for the crowning, and name the winner once the war site does.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('season end');
const MK = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'covenant'); return s; };
const CASES = [
  ['finale day', Date.UTC(2027, 0, 24, 18), null, /Rift surge in 1[01] h/, /until the Rift surges/],
  ['after the end', Date.UTC(2027, 0, 25, 15), null, /The winner is crowned soon/, /Soonthe winner is crowned/],
  ['crowned', Date.UTC(2027, 0, 25, 15), 'covenant', /won Season 1/, /won the season/],
];
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) for (const [name, at, win, strip, room] of CASES) {
    const api = (r, u) => /nexus\.json/.test(u) && r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ season: win ? 1 : null, nexus: win, live: null }) }).then(() => 1);
    const { ctx, pg, errs } = await boot(br, url, size, MK, { ls: { lh_clk: String(at - Date.now()) }, api });
    await pg.waitForTimeout(4000); await clear(pg);
    const r = await pg.evaluate(() => ({ s: document.getElementById('ws-surge').textContent, w: document.getElementById('warroom').textContent, b: document.getElementById('winline').hidden, wide: document.documentElement.scrollWidth - innerWidth }));
    T.ok(strip.test(r.s), `${size}, ${name}: strip says "${r.s}"`);
    T.ok(room.test(r.w), `${size}, ${name}: war room matches`);
    T.ok(!/Act One|new act/.test(r.w), `${size}, ${name}: no old act dates`);
    T.ok(r.b === !win, `${size}, ${name}: Victor's Banner ${win ? 'shows' : 'waits'}`);
    T.ok(r.wide <= 0, `${size}, ${name}: no sideways scroll`);
    T.ok(!errs.length, `${size}, ${name}: no page errors (${errs.slice(0, 2).join(' | ')})`);
    if (process.env.SHOT) { await pg.evaluate(() => document.querySelector('.war-strip, .wstrip, #ws-season').scrollIntoView()); await pg.screenshot({ path: `${process.env.SHOT}/${size}-${name.replace(/ /g, '-')}.png` }); }
    await ctx.close();
  }
  await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
