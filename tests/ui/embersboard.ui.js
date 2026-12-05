// node tests/ui/embersboard.ui.js [shots-dir]
// v164 Embers board (John, 5 Dec 2026: "add in a leaderboard for top embers"): Codex > Leaderboard > Embers lists the
// top 10 by Embers earned, all time, from GET /hof `embers`; a Hardcore slot sees the Hardcore list; the tab bar
// fits a phone; an old server (no `embers`) says it opens soon.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('embers board');
const shots = process.argv[2];
const names = ['Kyvia', 'Promiethius', 'Chipplin', 'BobSixtyFour', 'Embera', 'Nathan', 'Tim', 'Wren', 'Ashe', 'Test'];
const HOF = { n: 10, rich: [], cls: {}, embers: names.map((name, i) => ({ name, cls: ['rogue', 'mage', 'tank', 'healer', 'necro', 'paladin'][i % 6], v: Math.round(48000 / (i + 1)) })),
  hc: { n: 1, cls: {}, embers: [{ name: 'Grimm', cls: 'tank', v: 900 }] } };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const [size, slot, old] of [['desktop', '', 0], ['phone', '', 0], ['phone', 'hc', 0], ['desktop', '', 1]]) {
    const api = async (r, u) => { if (/\/hof/.test(u)) { const b = old ? Object.assign({}, HOF, { embers: undefined, hc: {} }) : HOF; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) }); return 1; }
      if (/\/leaderboard/.test(u)) { await r.fulfill({ status: 200, contentType: 'application/json', body: '{"top":[]}' }); return 1; } };
    const make = slot === 'hc' ? L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); L.startHardcore(s); s.emberSpend = 1200; s.emberSpent = 3600; return s; }
      : L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); s.emberSpend = 1200; s.emberSpent = 3600; return s; };
    const { ctx, pg, errs } = await boot(br, url, size, make,
      { api, slot });
    await clear(pg);
    const hasCL = await pg.evaluate(() => !!document.querySelector('#lbseg [data-lb="embers"]'));
    T.ok(hasCL, `${size}${slot}: Embers tab is in the leaderboard switch`);
    await pg.evaluate(() => { document.querySelector('[data-tab="codex"]').click(); document.querySelector('[data-cx="board"]').click(); document.querySelector('#lbseg [data-lb="embers"]').click(); });
    await pg.waitForFunction(() => /Embers/.test(document.getElementById('boardtop').textContent) && !/Loading/.test(document.getElementById('boardtop').textContent), null, { timeout: 8000 }).catch(() => {});
    const r = await pg.evaluate(() => { const b = document.getElementById('boardtop'), seg = document.getElementById('lbseg');
      return { text: b.textContent, rows: b.querySelectorAll('.lboard li').length, me: !!b.querySelector('li.me'), segW: seg.scrollWidth, segBox: seg.clientWidth, vw: innerWidth, segR: seg.getBoundingClientRect().right }; });
    if (old) T.ok(/opens soon/.test(r.text), `old server without embers: "opens soon" (${r.text.slice(0, 60)})`);
    else if (slot === 'hc') T.ok(r.rows === 1 && /Grimm/.test(r.text) && /Hardcore heroes only/.test(r.text), `${size} Hardcore slot shows the Hardcore list`);
    else {
      T.ok(r.rows === 10 && /Kyvia/.test(r.text) && /48,000 Embers|48K Embers|48\.0K Embers/.test(r.text), `${size}: 10 rows, Kyvia first (${r.text.slice(0, 160)})`);
      T.ok(r.me && /You: 4,800 Embers earned|You: 4\.8K Embers earned|You: 4800 Embers earned/.test(r.text), `${size}: own row highlighted and own total shown`);
    }
    T.ok(r.segW <= r.segBox + 1 && r.segR <= r.vw, `${size}${slot}: leaderboard switch fits (${r.segW}/${r.segBox}, right ${Math.round(r.segR)}/${r.vw})`);
    T.ok(!/\bLevel\b/.test(r.text), `${size}: no bare "Level"`);
    if (shots && !old) await pg.locator('#cx-board').screenshot({ path: `${shots}/embers-${size}${slot ? '-' + slot : ''}.png` });
    T.ok(!errs.length, `${size}${slot}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
