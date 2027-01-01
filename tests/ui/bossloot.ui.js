// node tests/ui/bossloot.ui.js
// Kyvia, Discord 28 Dec 2026: the World Boss pop-up did not list any shards. An egg drop hid the line with the shards and
// tokens, and a Mythic win without an egg also said "No Mythic this time".
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('world boss loot');
const SAVE = hx => 'L => { const s = L.newState(); L.startGame(s, "multi", "rogue", "Test", "unsworn"); s.maxFloor = s.maxFloorEver = s.floor = 51; s.hxp = ' + hx + '; s.levels.you = 200; return s; }';
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all([['desktop', 1e7, false], ['phone', 1e7, false], ['desktop', 1e7, true], ['desktop', 0, true], ['desktop', 0, false]].map(async ([size, hx, leg]) => {
    const api = async (r, u) => { if (!/\/boss\/loot/.test(u)) return false; await r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: JSON.stringify({ ok: true, boss: 1, leg, sh: 21, tok: 21, p: 0.03, ph: 5 }) }); return true; };
    const sess = { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' };
    const { ctx, pg, errs } = await boot(br, url, size, { toString: () => SAVE(hx) }, { api, ls: { 'lanternhold.session.v1': sess } });
    await pg.evaluate(() => { window.__t = []; const box = document.getElementById('toasts'); new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => window.__t.push(n.textContent)))).observe(box, { childList: true, subtree: true }); });
    const r = await pg.evaluate(async () => { const S = window.LHDebug.S, e0 = (S.pets && S.pets.eggs || []).length; const rnd = Math.random; Math.random = () => 0.44; await window.LHDebug.lootBoss('2026-12-25'); Math.random = rnd; const now = document.getElementById('toasts').textContent; await new Promise(ok => setTimeout(ok, 6000));
      return { sh: (S.shards || [])[1] || 0, tok: S.wbTok || 0, egg: (S.pets && S.pets.eggs || []).length - e0, t: window.__t.join(' | '), claimed: !!(S.wbLoot || {})['2026-12-25'], first: now, er: ((S.pets && S.pets.eggs || []).find(e => e.src === 'wb') || {}).r }; });
    const n = `${size}, ${r.egg ? 'egg' : 'no egg'}, ${leg ? 'Mythic' : 'no Mythic'}`;
    T.ok(r.claimed && r.sh === 21 && r.tok === 21, `${n}: 21 shards and 21 tokens are added (${r.sh}, ${r.tok})`);
    T.ok(/21 Sovereign shards and 21 Rift tokens/.test(r.t), `${n}: the pop-up lists them (${r.t.slice(0, 300)})`);
    T.ok(leg === /MYTHIC(?! pet gear)/.test(r.t) && leg !== /No Mythic this time/.test(r.t), `${n}: it says the right thing about the Mythic`);
    T.ok((hx > 0) === (r.egg > 0) && (r.egg > 0) === /World boss egg/.test(r.t), `${n}: the egg shows only when it drops`);
    T.ok(/21 Sovereign shards/.test(r.first), `${n}: the line with the shards stays on screen`);
    // A roll of 0.44 is Common with no phase broken and Fine with 5 (r.ph). The odds used to ignore the phases.
    if (r.egg) T.ok(r.er === 'fine' && /World boss pet gear[^|]*Fine/.test(r.t), `${n}: egg and pet gear odds use the 5 phases broken (${r.er}, ${r.t.slice(0, 120)})`);
    T.ok(!errs.length, `${n}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
