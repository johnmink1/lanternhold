// node tests/ui/fx.ui.js   (SHOTS=dir to save screenshots)
// v198 hit and spell effects: every ability, every monster move, hits, crits and defeats draw something and clean up after
// themselves; the Settings switch goes back to the simple ones and is remembered; reduced motion starts with them off.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('hit and spell effects (screens)');
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Testa', 'unsworn'); s.levels.you = 60; s.maxFloor = s.maxFloorEver = 60; s.floor = 51; s.autoAdvance = false; s.autoCast = false;
  ['oduya', 'wren', 'vael', 'moss'].forEach((id, i) => { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 60; s.party[i + 1] = id; }); return s; };
const hold = pg => pg.evaluate(() => { const D = window.LHDebug, S = D.S; clearInterval(window.__h); window.__h = setInterval(() => { if (S.foe) { S.foe.hp = S.foe.max = 1e30; S.foe.atk = window.__sp ? 5 : 0; if (!window.__sp) S.foe.sp = null; } for (const id of S.party) S.hp[id] = D.L.maxHpOf(S, id); S.down = {}; }, 30); });
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch(), D = process.env.SHOTS;
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { ctx, pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(1500); await clear(pg); await hold(pg); await pg.waitForTimeout(300);
    T.ok(await pg.evaluate(() => LHFx.live), `${size}: the effect pictures load`);
    // slow frames thin the effects out, then switch to the simple ones; good frames bring them back. Then hold the pace still, so a busy test machine doesn't trip it.
    const pc = await pg.evaluate(() => { const F = LHFx, p = F.pace, r = []; F.pace = () => {}; F.q = 1; F.tired = false; for (let i = 0; i < 12; i++) p(100); r.push(F.q < 1 && F.live); for (let i = 0; i < 4000; i++) p(16); r.push(F.q === 1); for (let i = 0; i < 80; i++) p(100); r.push(!F.live && F.count === 0); F.tired = false; F.q = 1; return r.join(); });
    T.ok(pc === 'true,true,true', `${size}: a slow device gets fewer pieces, then the simple effects (${pc})`);
    const shot = async n => { if (D) await (await pg.$('#arena')).screenshot({ path: `${D}/${n}-${size}.png` }); };
    const fire = async (name, ev, ms, sprite) => {
      const r = await pg.evaluate(async ([ev, ms, sprite]) => { const { S, events } = window.LHDebug; if (sprite && S.foe) S.foe.sprite = sprite; LHFx.clear(); events.push(...ev); await new Promise(r => setTimeout(r, ms)); return LHFx.count; }, [ev, ms, sprite]);
      await shot(name); T.ok(r > 0, `${size}: ${name} draws (${r})`);
    };
    await fire('crit', [{ type: 'hit', dmg: 18400, crit: true }], 200);
    for (const [id, cls] of [['you', 'rogue'], ['oduya', 'tank'], ['wren', 'mage'], ['vael', 'necro'], ['moss', 'healer'], ['you', 'paladin']]) await fire('cast-' + cls, [{ type: 'ability', id, cls }], 300);
    const kinds = await pg.evaluate(() => { const o = {}; for (const k of window.LHDebug.L.WEB_LIST || []) if (k.ab) for (const f in k.ab.fx) o[f] = 1; return Object.keys(o); });
    for (const k of kinds) await fire('does-' + k, [{ type: 'ability', id: 'you', cls: 'rogue', name: k, fx: { [k]: 1 } }], 250);
    const sps = await pg.evaluate(() => { const L = window.LHDebug.L; return Object.keys(L.SPECIALS).map(k => [k, !!LHFx.MOVE[k]]); });
    T.ok(sps.every(x => x[1]), `${size}: every monster move has its own effect (${sps.filter(x => !x[1]).map(x => x[0]).join(', ') || 'all ' + sps.length})`);
    for (const [k] of sps) await fire('move-' + k, [{ type: 'special', sp: k, kind: 'all', hits: ['you', 'oduya', 'wren', 'vael', 'moss'].map(id => ({ id, dmg: 400 })) }], 260, k === 'breath' ? 'wyrm' : k === 'slam' ? 'golem' : null);
    // a real wind-up: light gathers, then it lands
    const wd = await pg.evaluate(async () => { const { S } = window.LHDebug; window.__sp = 1; S.foe.sp = 'breath'; S.foe.atk = 5; S.foe.spWind = null; S.foe.spAt = Date.now() + 1500; let seen = 0; for (let i = 0; i < 14; i++) { await new Promise(r => setTimeout(r, 100)); if (S.foe.spWind) seen = Math.max(seen, LHFx.count); } window.__sp = 0; return seen; });
    T.ok(wd > 0, `${size}: a winding-up move shows (${wd})`);
    // a splash picks its hero only when it lands, so nobody is pointed at while it winds up
    const aim = await pg.evaluate(async () => { const { S } = window.LHDebug, w = LHFx.windup, o = {}; LHFx.windup = (...a) => { o[a[2]] = Math.max(o[a[2]] || 0, a[5].length); return w(...a); }; window.__sp = 1; for (const k of ['acid', 'breath']) { S.foe.sp = k; S.foe.spWind = null; S.foe.spAt = Date.now() + 1000; await new Promise(r => setTimeout(r, 900)); } window.__sp = 0; LHFx.windup = w; return o.acid + ',' + o.breath; });
    T.ok(aim === '0,5', `${size}: a splash winds up without a target, a breath aims at the party (${aim})`);
    // a tap, and a storm that never outgrows its limit
    const box = await (await pg.$('#arena')).boundingBox(); await pg.waitForTimeout(1200); await pg.evaluate(() => LHFx.clear());
    if (size === 'phone') await pg.touchscreen.tap(box.x + box.width * 0.72, box.y + box.height * 0.5); else await pg.mouse.click(box.x + box.width * 0.72, box.y + box.height * 0.5);
    T.ok(await pg.evaluate(() => LHFx.count > 0), `${size}: a tap draws`); await shot('tap');
    const peak = await pg.evaluate(async () => { const { S } = window.LHDebug; S.abil.wren = { until: Date.now() + 2500, readyAt: Date.now() + 9e4 }; let m = 0; for (let i = 0; i < 20; i++) { window.LHDebug.events.push({ type: 'hit', dmg: 5, crit: true }); await new Promise(r => setTimeout(r, 100)); m = Math.max(m, LHFx.count); } return m; });
    await shot('storm'); T.ok(peak > 20 && peak <= 260, `${size}: the busiest moment stays in bounds (${peak})`);
    // a defeat
    const kills = await pg.evaluate(async () => { clearInterval(window.__h); const { S } = window.LHDebug; LHFx.clear(); S.foe.hp = 1; for (let i = 0; i < 40 && !S.stats.kills0; i++) { await new Promise(r => setTimeout(r, 50)); if (LHFx.count > 5) return LHFx.count; } return LHFx.count; });
    T.ok(kills > 0, `${size}: a defeat draws (${kills})`); await shot('defeat');
    // the switch
    await pg.evaluate(() => document.getElementById('btn-settings').click()); await pg.waitForTimeout(300);
    if (D) { await pg.evaluate(() => document.getElementById('s-fx').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: `${D}/settings-${size}.png` }); }
    const sw = await pg.evaluate(() => { const b = document.getElementById('s-fx'); if (!b || !b.checked) return 'missing or off'; const m = document.getElementById('modal'); if (m.scrollWidth > m.clientWidth + 1) return 'too wide'; b.click(); return LHFx.live ? 'still on' : localStorage.getItem('lh_fx'); });
    T.ok(sw === 'off', `${size}: Settings switches them off (${sw})`); await clear(pg);
    const off = await pg.evaluate(async () => { window.LHDebug.events.push({ type: 'hit', dmg: 9, crit: true }, { type: 'ability', id: 'moss', cls: 'healer' }, { type: 'shieldbreak' }); await new Promise(r => setTimeout(r, 250)); return LHFx.count; });
    T.ok(off === 0, `${size}: the simple effects are back (${off})`);
    // v202: a toppling monster's dust is queued a third of a second ahead, so it can come due after the switch
    const late = await pg.evaluate(() => { LHFx.land(120, 40); LHFx.shock(120, true); const n = LHFx.count; LHFx.clear(); return n; }); T.ok(late === 0, `${size}: queued landing dust stays away once they are off (${late})`);
    await pg.evaluate(() => { const D = window.LHDebug; D.S.seenNotes = D.S.notesShown = 197; D.save(); });
    await pg.reload(); await pg.waitForTimeout(1200); T.ok(await pg.evaluate(() => !LHFx.on), `${size}: the choice is remembered`);
    await pg.waitForFunction(() => /New hit and spell effects/.test(document.getElementById('modal').innerText), null, { timeout: 15000 }).catch(() => {});
    T.ok(await pg.evaluate(() => !document.getElementById('modal').hidden && /New hit and spell effects/.test(document.getElementById('modal').innerText)), `${size}: What's new opens on an old save`); if (D) await pg.screenshot({ path: `${D}/whatsnew-${size}.png` });
    T.ok(!errs.length, `${size}: no page errors (${errs.join('; ')})`); await ctx.close();
  }));
  // reduced motion starts with them off, also where the browser blocks saved settings
  for (const blocked of [false, true]) {
    const ctx = await br.newContext({ reducedMotion: 'reduce' }), pg = await ctx.newPage();
    if (blocked) await pg.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (k === 'lh_fx') throw new Error('blocked'); return g.call(this, k); }; });
    await pg.goto(url); await pg.waitForFunction(() => window.LHFx && window.LHFx.on !== undefined); await pg.waitForTimeout(500);
    T.ok(await pg.evaluate(() => LHFx.on === false), `reduced motion starts with them off${blocked ? ', storage blocked' : ''}`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
