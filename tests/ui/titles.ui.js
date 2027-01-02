// node tests/ui/titles.ui.js
// v183 Titles: the Codex page lists 100 titles and ten "???", wearing one shows it under the hero's name and on the hero
// page, sends it to the server, and copes with a server that refuses it. Desktop and iPhone 13.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('titles ui'), SH = process.env.SHOTS;
const mk = `function (L) { const s = L.newState(); L.startGame(s, 'multi', 'tank', 'Test', 'unsworn'); s.levels.you = 320; s.hxp = 3e5; s.maxFloor = s.maxFloorEver = 151; s.floor = 51; s.autoAdvance = false;
  Object.assign(s.stats, { kills: 31000, bossKills: 420, chests: 210, goldEarned: 4e10, rekindles: 7, clicks: 9000, crits: 900, wipes: 120, revives: 80, elites: 190, shields: 30, goblins: 22 }); s.emberSpend = 240;
  for (const id of ['oduya', 'moss', 'kestrel', 'wren']) { if (!s.unlocked.includes(id)) s.unlocked.push(id); s.levels[id] = 300; } ['oduya', 'moss', 'kestrel', 'wren'].forEach((id, i) => L.seat(s, id, i + 1)); return s; }`;
const open = async pg => { await clear(pg); await pg.evaluate(() => { const t = document.getElementById('toasts'); t.innerHTML = ''; }); await pg.evaluate(() => window.LHDebug.openTitles()); await pg.waitForTimeout(300); };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const size of ['desktop', 'phone']) {
    const { ctx, pg, errs } = await boot(br, url, size, mk);
    await pg.waitForFunction(() => window.LHDebug.S.ttl && Object.keys(window.LHDebug.S.ttl.got).length > 5);
    const note = await pg.evaluate(() => (JSON.parse(localStorage.getItem('lh_notes') || '[]')).map(x => x.title + ' ' + x.sub).filter(x => /title/i.test(x)));
    T.ok(note.length === 1 && /You have earned \d+ titles/.test(note[0]), `${size}: an older save gets one summary pop-up (${note.length})`);
    await open(pg);
    const c = await pg.evaluate(() => ({ rows: new Set([...document.querySelectorAll('#titlebox [data-tt]')].map(x => x.dataset.tt)).size, unk: document.querySelectorAll('#titlebox .ttrow.unk').length, n: document.getElementById('titlecount').textContent, leak: /Bare-Knuckled|Small Hours|Gentle Goodbyes/.test(document.getElementById('titlebox').textContent), w: document.documentElement.scrollWidth, vw: innerWidth, h: document.getElementById('titlebox').getBoundingClientRect().height, cut: [...document.querySelectorAll('#codexseg button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent) }));
    const ny = new Date().getUTCMonth() === 0 && new Date().getUTCDate() === 1 ? 1 : 0; /* New Year's Day earns a hidden one */ T.ok(c.rows === 111 + ny && c.unk === 9 - ny, `${size}: 110 titles, the found hidden one and nine ??? (${c.rows}, ${c.unk})`); T.ok(!c.leak, `${size}: unfound hidden titles give nothing away`);
    T.ok(c.w <= c.vw, `${size}: no sideways scroll`); T.ok(!c.cut.length, `${size}: Codex buttons are not cut off (${c.cut})`); T.ok(c.h < 1500, `${size}: sections start folded (${Math.round(c.h)} px)`);
    if (SH) await pg.screenshot({ path: `${SH}/titles-${size}.png` });
    await pg.evaluate(() => { const d = [...document.querySelectorAll('#titlebox details')].find(x => /Fighting/.test(x.textContent)); d.open = true; d.scrollIntoView(); }); await pg.waitForTimeout(150);
    if (SH) await pg.screenshot({ path: `${SH}/titles-open-${size}.png` });
    // progress moves while the page stays open, without rebuilding the rows; "Almost there" re-sorts.
    // Creature art that finishes loading also redraws the panel and would hide a frozen page, so that event is held back.
    const live = await pg.evaluate(async () => {
      window.addEventListener('lhsprites', e => e.stopImmediatePropagation(), true);
      const { L, S } = window.LHDebug, wait = () => new Promise(r => setTimeout(r, 1500)), row = id => [...document.querySelectorAll('#titlebox [data-tt="' + id + '"]')].pop(), kills = S.stats.kills;
      const t = L.TITLES.filter(x => /^k\d/.test(x.id) && !S.ttl.got[x.id] && x.n > 1)[0], el = row(t.id), a = el.querySelector('.ttpr').textContent;
      S.stats.kills = Math.floor(t.n * 0.5); await wait(); const same = el.isConnected, b = row(t.id).querySelector('.ttpr').textContent, wd = row(t.id).querySelector('.ttbar i').style.width;
      S.stats.kills = Math.floor(t.n * 0.999); await wait(); const near = document.querySelector('#titlebox .ttrow[data-tt]').dataset.tt; const out = { id: t.id, a, b, wd, same, near };
      S.stats.kills = kills; await wait(); return out;
    });
    T.ok(live.a !== live.b && /^5\d%$/.test(live.wd), `${size}: progress moves while the page is open (${JSON.stringify(live)})`); T.ok(live.near === live.id, `${size}: Almost there re-sorts`);
    const dps0 = await pg.evaluate(() => window.LHDebug.L.partyMult(window.LHDebug.S)); await pg.click('#titlebox details[open] [data-ttwear="k2"]');
    T.ok(await pg.evaluate(() => window.LHDebug.S.ttl.on) === 'k2', `${size}: Wear works`);
    T.ok(await pg.evaluate(() => [...document.querySelectorAll('#titlebox details')].find(x => /Fighting/.test(x.textContent)).open), `${size}: the section stays open after wearing`);
    T.ok(/Reaper of the Stair/.test(await pg.textContent('.ttnow')), `${size}: the top card names it`);
    await pg.click('[data-ttv="got"]'); T.ok(await pg.evaluate(() => document.querySelectorAll('#titlebox .ttrow:not(.got)').length === 0 && document.querySelectorAll('#titlebox .ttrow.got').length === Object.keys(window.LHDebug.S.ttl.got).length), `${size}: Earned lists only earned ones`);
    if (SH) await pg.screenshot({ path: `${SH}/titles-earned-${size}.png` });
    await pg.click('[data-tt="d50"] [data-ttwear]'); const dps1 = await pg.evaluate(() => window.LHDebug.L.partyMult(window.LHDebug.S)); T.ok(Math.abs(dps1 / dps0 - 1.01) < 1e-6, `${size}: Firewalker gives +1% party damage`);
    await pg.click('[data-tt="a1"] [data-ttwear], [data-tt="d150"] [data-ttwear]');
    await pg.evaluate(() => { const b = document.querySelector('[data-tab="party"]'); b.click(); }); await pg.waitForTimeout(500);
    T.ok(/\S/.test(await pg.evaluate(() => (document.querySelector('.seat.mine .stitle') || {}).textContent || '')), `${size}: the party card shows the title`);
    if (SH) await pg.screenshot({ path: `${SH}/party-${size}.png` });
    await pg.evaluate(() => window.LHDebug.openProfile('you')); await pg.waitForTimeout(300); T.ok(/Change title/.test(await pg.textContent('.profhead')), `${size}: the hero page shows it`);
    if (SH) await pg.screenshot({ path: `${SH}/hero-${size}.png` });
    await pg.click('[data-ptitles]'); T.ok(await pg.isVisible('#titlebox'), `${size}: Change title opens the Codex page`);
    T.ok(!errs.length, `${size}: no page errors (${errs.slice(0, 2).join(' | ')})`); await ctx.close();
  }
  // a signed-in player: the server gets 'a.<id>'; a server from before v183 answers 400 and the game carries on
  for (const old of [false, true]) {
    const puts = []; let pf = { b: 'hi', t: 'warden', f: '', c: 'gold', g: '', e: ['sun'], h: ['st'] };
    const api = async (r, u, body) => {
      const J = (o, c) => r.fulfill({ status: c || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(o) }).then(() => 1);
      if (r.request().method() === 'OPTIONS') return J({});
      if (/cognito/.test(u)) return J({ AuthenticationResult: { IdToken: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', AccessToken: 'x', ExpiresIn: 3600 } });
      if (/\/profile(\?|$)/.test(u)) { if (r.request().method() === 'GET') return J({ bal: 5, own: ['f.plain', 't.warden'], pf, wl: '', wv: false }); const b = JSON.parse(body); puts.push(b); if (old && /^a\./.test(b.t)) return J({ error: 'item' }, 400); pf = b; return J({ ok: true, pf: b }); }
    };
    const { ctx, pg, errs } = await boot(br, url, 'desktop', mk, { api, ls: { 'lanternhold.session.v1': { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' } } });
    await pg.waitForTimeout(2500); T.ok(!puts.length, `${old ? 'old' : 'new'} server: nothing is sent until a title is worn`);
    await open(pg); await pg.evaluate(() => window.LHDebug.setTitle('d50')); await pg.waitForTimeout(700);
    T.ok(puts.length === 1 && puts[0].t === 'a.d50' && puts[0].b === 'hi' && puts[0].c === 'gold' && puts[0].h[0] === 'st', `${old ? 'old' : 'new'} server: the title is sent, the rest of the profile kept (${JSON.stringify(puts)})`);
    const up = await pg.evaluate(() => window.LHDebug.S.ttl.up); T.ok(old ? up === 1 : up === undefined, `${old ? 'old server: kept for the next load' : 'new server: marked as sent'}`);
    if (!old) { await pg.evaluate(() => window.LHDebug.setTitle('')); await pg.waitForTimeout(700); T.ok(puts.length === 2 && puts[1].t === '', 'taking it off clears it for others too'); }
    T.ok(!errs.length, `no page errors (${errs.slice(0, 2).join(' | ')})`); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
