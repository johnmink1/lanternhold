// node tests/ui/herocard.ui.js [shots-dir]
// Share my hero (John, 1 Jan 2027): the picture draws for a new hero and a deep one, keeps out what the public profile hides,
// and can be shared, copied or saved; the link carries the tag that Admin counts.
const fs = require('fs');
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('share my hero'), shots = process.argv[2];
const sess = { refresh: 'r', id: 'a.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c', exp: 9e9 })).toString('base64') + '.c', exp: 9e12, email: 'a@b.c' };
const fresh = L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Wren', 'unsworn'); return s; };
const deep = L => { const s = L.newState(); L.startGame(s, 'multi', 'rogue', 'Maximilian Lampwick', 'radiant'); s.floor = 51; s.maxFloor = s.maxFloorEver = 366; s.stats.kills = 912000; s.stats.bossKills = 5400;
  L.POS.forEach((p, i) => { const it = { uid: 'x' + i, cls: 'rogue', slot: L.posType ? L.posType(p) : p, rar: ['legend', 'mythic', 'epic', 'rare'][i % 4], ilvl: 300 - i, up: 9 - i % 9 }; if (it.slot === 'robe' || it.slot === 'legs') return; s.bag.push(it); (s.gear.you = s.gear.you || {})[p] = it.uid; });
  s.pets = Object.assign({}, s.pets, { list: [{ id: 'p1', k: 'ember', r: 'epic', g: 1e9, n: 'Secretname' }], walk: 'p1' }); s.wd = { b: 'ember', k: {} }; return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  for (const [size, mode, make] of [['desktop', 'deep', deep], ['phone', 'deep', deep], ['phone', 'new', fresh], ['desktop', 'hidden', deep], ['desktop', 'offline', deep]]) {
    const at = size + ' ' + mode + ': ', api = mode === 'hidden' || mode === 'offline' ? async (r, u) => /\/profile$/.test(new URL(u).pathname) && mode === 'hidden' ? (await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ bal: 0, pf: { h: ['fl', 'np', 'st', 'gr', 'pa'] } }) }), 1) : 0 : null;
    const { ctx, pg, errs } = await boot(br, url, size, make, { ls: api ? { 'lanternhold.session.v1': sess } : {}, api });
    await clear(pg);
    await pg.evaluate(() => { const d = window.LHCard.draw; window.LHCard.draw = async o => { window.__d = o; return d(o); }; navigator.canShare = () => true; navigator.share = async o => { window.__sh = o; }; navigator.clipboard.write = async x => { window.__cp = x[0].types; }; navigator.clipboard.writeText = async x => { window.__tx = x; }; window.LHDebug.openProfile('you'); });
    await pg.click('[data-pshare]');
    if (mode === 'offline') { await pg.waitForSelector('#hs-again'); T.ok(at + 'no picture while the hide switches are unknown', !await pg.evaluate(() => window.__d)); await ctx.close(); continue; }
    await pg.waitForSelector('.hcardbox img', { timeout: 15000 });
    const r = await pg.evaluate(async () => { const im = document.querySelector('.hcardbox img'); await im.decode(); const b = await (await fetch(im.src)).blob(); const o = window.__d, m = document.getElementById('modalbody');
      const bytes = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 9000) s += String.fromCharCode(...bytes.subarray(i, i + 9000));
      return { w: im.naturalWidth, h: im.naturalHeight, png: btoa(s), size: b.size, o: { pet: !!o.pet, head: o.head, rows: o.rows.map(x => x.name), stats: o.stats.map(x => x[0]) }, txt: JSON.stringify(o), over: m.scrollWidth - m.clientWidth, low: [...m.querySelectorAll('.hcardacts .btn')].filter(b => b.offsetHeight < 44).length }; });
    T.ok(at + 'picture is 1200x630 and under 3 MB', r.w === 1200 && r.h === 630 && r.size < 3e6 && r.size > 5e4, [r.w, r.h, r.size]);
    T.ok(at + 'window fits, buttons 44 px', r.over <= 0 && !r.low, [r.over, r.low]);
    T.ok(at + 'the pet’s name stays private', !/Secretname/.test(r.txt));
    if (mode === 'deep') T.ok(at + 'pet, three best pieces, three stats', r.o.pet && r.o.head === 'Best gear' && r.o.rows.length === 3 && r.o.stats.length === 3, r.o);
    if (mode === 'new') T.ok(at + 'a new hero gets a card too', !r.o.pet && r.o.rows.length > 0, r.o);
    if (mode === 'hidden') T.ok(at + 'hidden floor, stats, gear and pet stay off', !r.o.pet && r.o.head === 'Records' && r.o.stats.join() === 'Power level', r.o);
    if (size === 'phone') { await pg.click('#hs-share'); const s = await pg.evaluate(() => window.__sh && [window.__sh.files[0].name, window.__sh.text]); T.ok(at + 'Share sends the picture and the link', s && /\.png$/.test(s[0]) && /\?ref=herocard$/.test(s[1]), s); }
    else { await pg.click('#hs-copy'); await pg.waitForFunction(() => window.__cp); T.ok(at + 'Copy picture copies a PNG', (await pg.evaluate(() => window.__cp[0])) === 'image/png'); }
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#hs-save')]); T.ok(at + 'Save picture downloads it', /-lanternhold\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    await pg.click('#hs-link'); await pg.waitForFunction(() => window.__tx); T.ok(at + 'Copy link has the tag', /\?ref=herocard$/.test(await pg.evaluate(() => window.__tx)));
    if (shots) { fs.writeFileSync(shots + '/card-' + size + '-' + mode + '.png', Buffer.from(r.png, 'base64')); await pg.waitForTimeout(300); await pg.screenshot({ path: shots + '/window-' + size + '-' + mode + '.png' }); await pg.click('#hs-back'); await pg.waitForTimeout(300); await pg.screenshot({ path: shots + '/profile-' + size + '-' + mode + '.png' }); }
    T.ok(at + 'no errors', !errs.length, errs); await ctx.close();
  }
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
