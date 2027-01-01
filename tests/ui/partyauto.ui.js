// node tests/ui/partyauto.ui.js
// The party-wide Auto-train switch beside Tools (John, 1 Jan 2027): on, off, half way, borrowed heroes, camp, no Lanternholder, fit.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('party auto-train switch'), SH = process.env.SHOTS;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Testa', 'unsworn'); s.levels.you = 60; s.hxp = 2e6; s.maxFloor = s.maxFloorEver = 76; s.floor = 1; s.gold = 0; s.pass = Date.now() + 9e8;
  const all = ['oduya', 'moss', 'kestrel']; all.forEach(id => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 40; }); s.party = Array(L.PARTY_SIZE).fill(null); ['you', all[0], all[1]].forEach((id, i) => s.party[i] = id); s.autoTrain = { [all[2]]: true }; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(900); await clear(pg); pg.setDefaultTimeout(5000);
    await pg.click('.tabs [data-tab=party]'); await pg.waitForTimeout(400);
    const st = () => pg.evaluate(() => { const S = window.LHDebug.S, b = document.getElementById('pauto'), own = S.party.filter(Boolean); return { on: b.getAttribute('aria-checked') === 'true', some: b.classList.contains('some'), n: own.filter(i => S.autoTrain[i]).length, of: own.length, camp: Object.keys(S.autoTrain).filter(i => !S.party.includes(i)).length, rows: document.querySelectorAll('#seats .autot.on').length }; });
    const shot = n => SH && pg.screenshot({ path: SH + '/' + n + '-' + size + '.png' });
    let s = await st(); T.ok(!s.on && !s.some && s.of === 3 && s.camp === 1, size + ': starts off ' + JSON.stringify(s)); await shot('off');
    await pg.click('#pauto'); s = await st(); T.ok(s.on && s.n === 3 && s.rows === 3, size + ': one tap turns on all three'); await clear(pg); await shot('on');
    const up = await pg.evaluate(() => { const S = window.LHDebug.S, b = S.party.map(i => S.levels[i]); S.gold = 1e7; window.LH.autoTrain(S); return S.party.filter((i, k) => i && S.levels[i] > b[k]).length; });
    T.ok(up === 3, size + ': all three really train (' + up + ')');
    await pg.evaluate(() => { const S = window.LHDebug.S; S.gold = 0; delete S.autoTrain[S.party[1]]; }); await pg.waitForTimeout(1500);
    s = await st(); T.ok(!s.on && s.some, size + ': one off shows half way');
    await pg.click('#pauto'); s = await st(); T.ok(s.on && !s.some && s.n === 3, size + ': a tap from half way turns everyone on');
    await pg.click('#pauto'); s = await st(); T.ok(!s.on && s.n === 0 && s.rows === 0 && s.camp === 1, size + ': off for the party, the camp companion keeps its setting');
    for (const w of size === 'phone' ? [390, 360, 320] : [1280]) {
      await pg.setViewportSize({ width: w, height: 800 }); await pg.waitForTimeout(150);
      const f = await pg.evaluate(() => { const p = document.querySelector('#tab-party .ptop'), q = p.getBoundingClientRect(), k = [...p.children].map(c => c.getBoundingClientRect()); return { in: k.every(r => r.right <= q.right + 1), apart: k.every((r, i) => !i || r.left >= k[i - 1].right), h: Math.round(Math.max(...k.map(r => r.height))), w: k.map(r => Math.round(r.width)) }; });
      T.ok(f.in && f.apart && f.h <= 44, size + ' ' + w + ': the row fits on one line ' + JSON.stringify(f)); if (w < 390) await shot('w' + w);
    }
    await pg.evaluate(() => { const S = window.LHDebug.S; Object.assign(S, { pass: 0, passTrial: 0, sub: 0 }); }); await pg.waitForTimeout(1300);
    await pg.click('#pauto'); await pg.waitForTimeout(300);
    T.ok(await pg.evaluate(() => !document.getElementById('modal').hidden && /Lanternholder/.test(document.getElementById('modal').textContent) && !Object.keys(window.LHDebug.S.autoTrain).some(i => window.LHDebug.S.party.includes(i))), size + ': without Lanternholder it opens that page and changes nothing');
    T.ok(!errs.length, size + ': no page errors ' + errs.slice(0, 2));
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
