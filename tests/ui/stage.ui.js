// node tests/ui/stage.ui.js   (SHOTS=dir to save screenshots)
// v206 moving rooms: every region has a room of its own that paints, lights and moves; each hazard is drawn behind and in front of the
// fighters, grows in and lets go; the switch or a slow device leaves the same room standing still; the Christmas Road is left alone.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('moving rooms and hazards (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'ranger', 'Testa', 'unsworn'); s.levels.you = 60; s.maxFloor = s.maxFloorEver = 60; s.floor = 32; s.autoAdvance = false; s.autoCast = false; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['art', 'desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size === 'art' ? 'desktop' : size, mk), n = m => size + ': ' + m;
    await pg.evaluate(() => { LHLook.pace = LHFx.pace = () => {}; LHLook.retry(); }); await clear(pg);
    if (size === 'art') { // the drawings themselves need checking only once
      const bad = await pg.evaluate(() => {
        const { L } = LHDebug, G = LHStage, out = [], W = 240, real = requestAnimationFrame; window.requestAnimationFrame = () => 0; // the game stands still meanwhile
        const mk = H => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); };
        const sum = (x, H) => { const d = x.getImageData(0, 0, W, H).data; let s = 0; for (let i = 0; i < d.length; i += 28) s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 3] * 7) % 1e9; return s; };
        const seen = {};
        for (const b of L.BIOMES) for (const H of [130, 178]) {
          const x = mk(H), c = mk(H), fy = Math.round(H * 0.7); let q = 11; const r = () => (q = q * 16807 % 2147483647) / 2147483647;
          if (!G.begin(b.name, { x, hm: null, W, H, fy, ax: 173, top: fy - Math.round(fy * 0.8) + 28, A: b.bg[0], B: b.bg[1], ac: b.accent, r, R: 1 })) { out.push(b.name + ' has no room'); continue; }
          G.step('wall'); G.step('floor'); G.step('props'); const s = sum(x, H); if (seen[s]) out.push(b.name + ' looks like ' + seen[s]); seen[s] = b.name;
          const at = t => { c.clearRect(0, 0, W, H); G.live(c, t, false, 'move', 0); return sum(c, H); }, empty = sum(mk(H), H), a = at(1), m = [2.3, 4.1, 7.7].map(at); if (a === empty && m.every(v => v === empty)) out.push(b.name + ' has nothing live'); if (m.every(v => v === a)) out.push(b.name + ' does not move');
          G.live(c, 1, true, 'move', 0); G.live(c, 1.5, false, 'rest', 0); const nm = G.room.live.filter(p => !p.rest && !p.fn).length; if (nm > 5) out.push(b.name + ' moves ' + nm + ' pieces at once'); if (!G.MOVES[b.name] || G.MOVES[b.name].split(' ').length > 2) out.push(b.name + ' needs one or two kinds of movement in MOVES'); if (G.lamps().some(l => !(l.r > 0 && l.c.length === 3 && l.c.every(v => v >= 0)))) out.push(b.name + ' has a broken lamp');
        }
        const names = L.BIOMES.map(b => b.name); for (const k of Object.keys(G.ROOM)) if (!names.includes(k)) out.push('a room for no region: ' + k);
        if (G.begin('No such region', {})) out.push('an unknown region got a room');
        const e = { W, H: 150, fy: 105, hit: 0, heroes: [{ x: 60, y: 80 }] };
        for (const h of L.HAZARDS) for (const front of [false, true]) { const c = mk(150), at = (t, g) => { c.clearRect(0, 0, W, 150); G.hazard(c, h.id, t, front, g, 0, e); return sum(c, 150); }, none = at(1, 0); if (at(1, 1) === none) out.push(h.id + ' draws nothing ' + (front ? 'in front' : 'behind')); if (at(1, 1) === at(2.7, 1)) out.push(h.id + ' stands still'); }
        window.requestAnimationFrame = real; return out;
      });
      T.ok(!bad.length, n('every region and hazard has a moving room ' + bad.slice(0, 6).join('; ')));
    } else {
      await pg.evaluate(() => { const S = LHDebug.S; window.__hz = ''; window.__calls = {}; for (const k of ['live', 'hazard']) { const f = LHStage[k]; LHStage[k] = function (...a) { window.__calls[k] = (window.__calls[k] || 0) + 1; return f.apply(this, a); }; } setInterval(() => { S.room = window.__hz ? { f: S.floor, k: window.__hz } : { f: S.floor, k: '' }; if (S.foe) { S.foe.hp = S.foe.max = 1e15; S.foe.atk = 1; } }, 20); });
      const calls = async ms => { await pg.waitForTimeout(700); await pg.evaluate(() => { window.__calls = {}; }); await pg.waitForTimeout(ms || 500); return pg.evaluate(() => window.__calls); };
      let c = await calls(); T.ok(c.live > 2 && !c.hazard, n('the room moves and a plain floor has no hazard ' + JSON.stringify(c)));
      await pg.evaluate(() => { window.__hz = 'crush'; }); c = await calls(); T.ok(c.hazard > 2, n('a hazard room is drawn')); if (D) await pg.screenshot({ path: `${D}/stage-crush-${size}.png` });
      const over = await pg.evaluate(() => { const chip = document.getElementById('roomchip').getBoundingClientRect(); return document.elementFromPoint(chip.x + chip.width / 2, chip.y + chip.height / 2)?.closest('#roomchip') != null; }); T.ok(over, n('the hazard\'s name can still be tapped'));
      await pg.evaluate(() => { LHLook.stage = false; }); c = await calls(); T.ok(!c.live && !c.hazard, n('switched off, nothing in the room moves ' + JSON.stringify(c)));
      T.ok(await pg.evaluate(() => { const v = document.getElementById('cv'), t = document.createElement('canvas'); t.width = 24; t.height = 15; const x = t.getContext('2d'); x.drawImage(v, 0, 0, 24, 15); const d = x.getImageData(0, 0, 24, 15).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s > 6000; }), n('the still room is still there')); if (D) await pg.screenshot({ path: `${D}/stage-still-${size}.png` });
      await pg.evaluate(() => { LHLook.stage = true; LHLook.noStage = true; }); c = await calls(); T.ok(!c.live, n('a slow device stops the room')); await pg.evaluate(() => { LHLook.retry(); window.__hz = ''; });
      await pg.waitForTimeout(900); c = await calls(); T.ok(c.live > 2 && !c.hazard, n('the hazard lets go and the room moves again ' + JSON.stringify(c)));
      await pg.evaluate(() => { const D = LHDebug; D.S.seenNotes = D.S.notesShown = 205; D.save(); }); await pg.reload();
      T.ok(await pg.waitForFunction(() => { const m = document.getElementById('modal'); return !m.hidden && /Rooms that move/.test(m.innerText); }, null, { timeout: 15000 }).then(() => true, () => false), n('What\'s new opens on an old save'));
    }
    T.ok(!errs.length, n('no script errors ' + errs.slice(0, 2).join(' '))); await ctx.close();
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
