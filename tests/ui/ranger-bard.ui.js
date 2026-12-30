// node tests/ui/ranger-bard.ui.js   (SHOTS=dir to save screenshots)
// v199: a Ranger and a Bard hero on desktop and phone: the fight, the Bard's song switch, their ground on the Skill Web,
// the Gear tab, the Sigil shop rows and the unlock window. No page errors, no sideways scroll.
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('ranger + bard');
const make = cls => `L => { const s = L.newState(); L.startGame(s, 'multi', '${cls}', '${cls === 'bard' ? 'Lark' : 'Fern'}', 'covenant');
  s.maxFloor = s.maxFloorEver = s.floor = 76; s.kindling = 40; s.gold = 1e12; s.dust = 1e6; s.heroRar = 'epic'; s.hxp = 5e7; const cs = ['oduya', 'moss', 'kestrel', 'wren'];
  s.levels.you = 200; for (const c of cs) { if (!s.unlocked.includes(c)) s.unlocked.push(c); s.levels[c] = 200; }
  cs.forEach((c, i) => L.seat(s, c, i + 1));
  for (const sl of ['main', 'off', 'head', 'neck', 'chest', 'legs', 'feet', 'ring']) { const it = { uid: 'rb' + sl, cls: '${cls}', slot: sl, rar: 'epic', ilvl: 70, up: 2, t: 0, en: '' }; const set = L.SETS.find(x => x.cls === '${cls}'); if (set.pieces[sl]) { it.rar = 'set'; it.set = set.id; } L.normItem(it); s.bag.push(it); (s.gear.you = s.gear.you || {})[sl === 'ring' ? 'ring1' : sl] = it.uid; }
  for (const k of L.WEB_LIST.filter(k => k.cls === '${cls}' && /\\.0\\.\\d$/.test(k.id))) s.skills[k.id] = 1;
  return s; }`;
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].flatMap(size => ['ranger', 'bard'].map(async cls => {
    const { ctx, pg, errs } = await boot(br, url, size, { toString: () => make(cls) }), at = `${size}, ${cls}`; await pg.waitForTimeout(900); await clear(pg);
    const shot = n => process.env.SHOTS ? pg.screenshot({ path: `${process.env.SHOTS}/${cls}-${n}-${size}.png` }) : 0;
    const wide = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await pg.waitForTimeout(700); await shot('fight');
    T.ok(await pg.evaluate(c => window.LHDebug.S.hero.cls === c && !!document.querySelector('.skill.c-' + c), cls), `${at}: fights as a ${cls}`);
    const bar = await pg.evaluate(() => { const b = document.getElementById('songbar'), r = b.getBoundingClientRect(); return { hidden: b.hidden, n: b.querySelectorAll('.songb').length, on: b.querySelectorAll('.songb.on').length, h: r.height, txt: b.textContent, cut: [...b.querySelectorAll('b,small')].filter(x => x.scrollWidth > x.clientWidth + 1).length }; });
    if (cls === 'ranger') T.ok(bar.hidden, `${at}: no song switch`);
    else {
      T.ok(!bar.hidden && bar.n === 3 && bar.on === 1 && bar.h >= 36 && bar.h < 80, `${at}: three songs, one playing (${JSON.stringify(bar)})`);
      T.ok(!bar.cut, `${at}: song names and numbers fit their buttons`);
      await pg.click('#songbar [data-song="shelter"]'); await pg.waitForTimeout(150);
      T.ok(await pg.evaluate(() => window.LHDebug.S.song === 'shelter' && document.querySelector('.songb.on').dataset.song === 'shelter' && document.getElementById('songbar').querySelectorAll('.on').length === 1), `${at}: a tap changes the song`);
      T.ok(await pg.evaluate(() => /Song of Shelter/.test(document.querySelector('[data-cast="you"]').dataset.tip)), `${at}: the ability text follows the song`);
    }
    T.ok(await pg.evaluate(() => { window.LHDebug.S.abil.you = null; window.LHDebug.S.res = { you: 100 }; delete window.LHDebug.S.abil.you; const b = document.querySelector('[data-cast="you"]'); b.click(); return !!window.LHDebug.S.abil.you; }), `${at}: the ability button casts`);
    await pg.waitForTimeout(120); await shot('cast');
    await clear(pg); await pg.evaluate(() => document.querySelector('.tabs [data-tab="rekindle"]').click()); await pg.waitForTimeout(250); await pg.evaluate(() => document.querySelector('.subseg [data-v="tree"]').click()); await pg.waitForTimeout(300);
    const web = await pg.evaluate(c => { const m = document.getElementById('wmap').getBoundingClientRect(); const v = [...document.querySelectorAll('#wsvg [data-wn^="w.' + c + '."]')].map(g => g.getBoundingClientRect()).filter(r => r.left > m.left && r.right < m.right && r.top > m.top && r.bottom < m.bottom).length; return { v, got: document.querySelectorAll('#wsvg .wn.got').length }; }, cls);
    T.ok(web.v >= 15, `${at}: the Skill Web opens on the ${cls}'s own ground (${JSON.stringify(web)})`);
    await pg.evaluate(() => document.getElementById('wmap').scrollIntoView({ block: 'center' })); await shot('web');
    await pg.evaluate(() => { for (let i = 0; i < 6; i++) document.querySelector('[data-wz="out"]').click(); }); await pg.waitForTimeout(150); await shot('webfar');
    await pg.evaluate(() => document.querySelector('.tabs [data-tab="gear"]').click()); await pg.waitForTimeout(400); await shot('gear');
    T.ok(await wide() <= 0, `${at}: no sideways scroll`);
    await pg.evaluate(() => { window.LHDebug.getSigils(); }); await pg.waitForTimeout(300);
    const other = cls === 'bard' ? 'ranger' : 'bard';
    if (await pg.$('#gs-cls-' + other)) { await shot('shop'); await pg.click('#gs-cls-' + other); await pg.waitForTimeout(300); await shot('unlock');
      T.ok(await pg.evaluate(o => /1,000|account/.test(document.getElementById('modal').textContent) && !!document.querySelector('.clsart').src, other), `${at}: the ${other} unlock window opens`); }
    else T.ok(false, `${at}: the Sigil shop lists the ${other}`);
    T.ok(!errs.length, `${at}: no page errors (${errs.slice(0, 2)})`); await ctx.close();
  })));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
