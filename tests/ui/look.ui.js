// node tests/ui/look.ui.js   (SHOTS=dir to save screenshots)
// v202 fight motion, light on the walls and fog: heroes leap and settle, monsters reel, topple and slam, the room is lit and has
// its air, a slow device gives light and fog up in turn, the switches work and are remembered, and every region has an air line.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('motion, light and fog (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 60; s.maxFloor = s.maxFloorEver = 60; s.floor = 32; s.autoAdvance = false; s.autoCast = false;
  ['oduya', 'wren', 'vael', 'moss'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 60; s.party[i + 1] = id; }); return s; };
const hold = pg => pg.evaluate(() => { const D = window.LHDebug, S = D.S; clearInterval(window.__h); window.__h = setInterval(() => { if (S.foe) { S.foe.hp = S.foe.max = 1e30; S.foe.atk = window.__sp ? 5 : 0; if (!window.__sp) S.foe.sp = null; } for (const id of S.party) S.hp[id] = D.L.maxHpOf(S, id); S.down = {}; }, 30); });
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk);
    // a busy test machine is a slow device, so hold both paces still
    await pg.evaluate(() => { window.__pace = LHLook.pace; LHLook.pace = LHFx.pace = () => {}; LHLook.retry(); LHFx.tired = false; LHFx.q = 1; });
    await pg.waitForTimeout(1200); await clear(pg); await hold(pg); await pg.waitForTimeout(500);
    const shot = async n => { if (D) await (await pg.$('#arena')).screenshot({ path: `${D}/${n}-${size}.png` }); };
    T.ok(await pg.evaluate(() => LHLook.lit && LHLook.lightFrames() > 3), `${size}: the room is lit by the graphics chip`); await shot('calm');
    const air = await pg.evaluate(() => window.LHDebug.L.BIOMES.filter(b => !LHLook.AIR[b.name]).map(b => b.name).join(', ')); T.ok(!air, `${size}: every region has its air (${air || 'all'})`);
    // the software drawing on a test machine is slow at phone sharpness, and slow frames skip poses
    if (size === 'phone') await pg.evaluate(() => { LHLook.lightQ = 0.5; });
    // the poses a hero and the monster pass through, read where they are made
    const seen = await pg.evaluate(async () => { const t = LHLook.track, o = {}; LHLook.track = (n, tau, p, r) => { const q = t(n, tau, p, r); (o[n] = o[n] || []).push([tau, q.x]); return q; }; for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 250)); if (i > 8 && o.cast && o.bash && o.strike && Math.max(...o.strike.map(x => x[1])) > 15 && Math.min(...o.strike.map(x => x[1])) < -2) break; } LHLook.track = t; return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [Math.min(...v.map(x => x[1])), Math.max(...v.map(x => x[1]))].map(Math.round)])); });
    T.ok(seen.strike && seen.strike[0] < -2 && seen.strike[1] > 15, `${size}: the Rogue winds up and leaps (${JSON.stringify(seen)})`);
    T.ok(seen.cast && seen.bash, `${size}: casters throw, tanks charge`);
    const fire = (ev, sprite) => pg.evaluate(([ev, sprite]) => { const { S, events } = window.LHDebug; if (sprite && S.foe) S.foe.sprite = sprite; events.push(...ev); }, [ev, sprite]);
    await fire([{ type: 'special', sp: 'slam', kind: 'all', hits: ['you', 'oduya', 'wren', 'vael', 'moss'].map(id => ({ id, dmg: 400 })) }], 'golem');
    // the shake lasts about 0.6 s of drawn time: watch for it, since a busy machine can take over 130 ms for one frame
    T.ok(await pg.waitForFunction(() => /scale/.test(document.getElementById('cv').style.transform), null, { timeout: 3000 }).then(() => true, () => false), `${size}: a slam shakes the room`); await shot('slam');
    await pg.waitForTimeout(1500); T.ok(await pg.evaluate(() => !document.getElementById('cv').style.transform), `${size}: and it settles again`);
    // a real wind-up: the slam starts before it lands, and lands on the rules' own time
    const wd = await pg.evaluate(async () => { const { S } = window.LHDebug, t = LHLook.track; let first = 9; LHLook.track = (n, tau, p, r) => { if (n === 'slam') first = Math.min(first, tau); return t(n, tau, p, r); }; const dr = LHBeast.draw; LHBeast.draw = (...a) => { for (const m of a[6].acts || []) if (m[0] === 'skill') first = Math.min(first, m[1]); return dr(...a); }; /* v205: the moving monster has its own wind-up */ window.__sp = 1; S.foe.sp = 'slam'; S.foe.atk = 5; S.foe.spWind = null; S.foe.spAt = Date.now() + 1500; await new Promise(r => setTimeout(r, 1300)); window.__sp = 0; LHLook.track = t; LHBeast.draw = dr; return first; });
    T.ok(wd < -0.4 && wd > -2, `${size}: a slam rears up before it lands (${wd.toFixed(2)})`);
    await pg.waitForTimeout(700); await pg.evaluate(() => { const S = window.LHDebug.S; if (S.foe) S.foe.sprite = 'shroom'; }); await fire([{ type: 'hit', dmg: 18400, crit: true }]); await pg.waitForTimeout(90); await shot('crit');
    T.ok(await pg.evaluate(() => LHFx.lamps(5).length > 0), `${size}: effects light the room`);
    // each of the first regions
    for (const f of D ? [2, 12, 22, 42, 52, 72, 142] : []) { await pg.evaluate(f => { const S = window.LHDebug.S; S.floor = f; S.foe = null; S.foeGap = 0; }, f); await pg.waitForTimeout(1500); await shot('floor' + f); }
    // a defeat topples
    const fell = await pg.evaluate(async () => { clearInterval(window.__h); const { S } = window.LHDebug, t = LHLook.track; let n = 0; LHLook.track = (k, ...a) => { if (k === 'fall') n++; return t(k, ...a); }; const dr = LHBeast.draw; LHBeast.draw = (...a) => { if ((a[6].acts || []).some(m => m[0] === 'fall')) n++; return dr(...a); }; for (let i = 0; i < 200 && n < 4; i++) { if (S.foe && S.foe.lock) { S.foe = null; S.foeGap = 0; } /* a locked chest or door waits for the Rogue */ if (S.foe) S.foe.hp = S.foe.max = 1; /* max too: a regenerating elite would heal back */ await new Promise(r => setTimeout(r, 60)); } LHLook.track = t; return n; });
    T.ok(fell > 3, `${size}: a beaten monster topples (${fell})`); await shot('defeat');
    // slow frames: softer light, flat light, no fog; motion stays
    const pc = await pg.evaluate(() => { const K = LHLook, p = window.__pace, r = []; const go = () => { for (let i = 0; i < 40; i++) p(60); r.push([K.lightQ < 1, K.lit, K.foggy, K.motion].map(Number).join('')); }; K.retry(); r.push([K.lightQ < 1, K.lit, K.foggy, K.motion].map(Number).join('')); const s = []; for (let i = 0; i < 200; i++) { p(60); const v = [K.lightQ < 1, K.lit, K.foggy, K.motion].map(Number).join(''); if (s[s.length - 1] !== v) s.push(v); } K.retry(); for (let i = 0; i < 400; i++) p(33.4); s.push([K.lightQ < 1, K.lit, K.foggy].map(Number).join('')); return r.concat(s).join(' '); });
    T.ok(pc === '0111 0111 1111 1011 1001 011', `${size}: a slow device gives up light, then fog; a steady 30 frames keeps both (${pc})`);
    // the switches
    await pg.evaluate(() => { LHLook.noLight = true; document.getElementById('btn-settings').click(); }); await pg.waitForTimeout(300);
    if (D) { await pg.evaluate(() => document.querySelector('[data-look=light]').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: `${D}/settings-${size}.png` }); }
    const sw = await pg.evaluate(() => { const m = document.getElementById('modal'), b = [...m.querySelectorAll('[data-look]')]; if (b.length !== 5 || b.some(x => !x.checked)) return 'missing or off'; if (!/Paused now/.test(m.innerText)) return 'pause not shown'; if (m.scrollWidth > m.clientWidth + 1) return 'too wide'; b.forEach(x => x.click()); return [LHLook.motion, LHLook.lit, LHLook.foggy, LHLook.staged].join() + ' ' + ['motion', 'light', 'fog', 'stage'].map(k => localStorage.getItem('lh_look_' + k)).join(); });
    T.ok(sw === 'false,false,false,false off,off,off,off', `${size}: the switches in Settings turn them off (${sw})`); await clear(pg); await pg.waitForTimeout(400); await shot('off');
    await pg.evaluate(() => { const D = window.LHDebug; D.S.seenNotes = D.S.notesShown = 201; D.save(); });
    await pg.reload(); await pg.waitForTimeout(1200); T.ok(await pg.evaluate(() => !LHLook.motion && !LHLook.light && !LHLook.fog && !LHLook.stage), `${size}: the choice is remembered`);
    await pg.waitForFunction(() => /Fights with weight/.test(document.getElementById('modal').innerText), null, { timeout: 15000 }).catch(() => {});
    T.ok(await pg.evaluate(() => !document.getElementById('modal').hidden && /Fights with weight/.test(document.getElementById('modal').innerText)), `${size}: What's new opens on an old save`); if (D) await pg.screenshot({ path: `${D}/whatsnew-${size}.png` });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  // reduced motion starts with all three off; a device without a graphics chip keeps the old light
  for (const [name, o, init] of [['reduced motion starts with all three off', { reducedMotion: 'reduce' }, null], ['no graphics chip: the old light stands in', {}, () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl' ? null : g.call(this, k, ...a); }; }]]) {
    const { ctx, pg, errs } = await boot({ newContext: async p => { const c = await br.newContext(Object.assign(p, o)); if (init) await c.addInitScript(init); return c; } }, url, 'desktop', mk); await pg.waitForTimeout(1000);
    const r = await pg.evaluate(() => [LHLook.motion, LHLook.light, LHLook.fog, LHLook.lit].join());
    T.ok(r === (init ? 'true,true,true,false' : 'false,false,false,false') && !errs.length, `${name} (${r}${errs.join()})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
