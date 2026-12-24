// node tests/ui/wornfx.ui.js
// The one special effect of a Curio, the Evergreen Star or a Gilded ring must be written on its own card, in lists and
// in a chat link (Kyvia, 24 Dec 2026: "The Evergreen Star amulet seems to be missing its bonus effect").
const { chromium, serve, boot, clear } = require('./lib');
const { suite } = require('../lib');
const T = suite('worn effects'), SH = process.env.SHOTS;
const mk = L => { const s = L.newState(); L.startGame(s, 'multi', 'tank', 'Testa', 'unsworn'); s.levels.you = 200; s.hxp = 5e4; s.maxFloor = s.maxFloorEver = 51; s.floor = 1;
  L.xmOf(s).star = 1; L.xmRetake(s); L.equip(s, 'you', s.bag[0].uid);
  const add = x => s.bag.push(L.normItem(Object.assign({ uid: 't' + s.bag.length, cls: 'tank', ilvl: 51, up: 0 }, x)));
  L.CURIOS.forEach(c => add({ slot: 'neck', rar: 'epic', cu: c.id })); L.GG_RINGS.forEach((g, i) => add({ slot: 'ring', rar: 'mythic', wb: L.WB_SETS.length - 1, gr: i })); return s; };
(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  await Promise.all(['desktop', 'phone'].map(async size => {
    const { pg, errs } = await boot(br, url, size, mk); await pg.waitForTimeout(900); await clear(pg); pg.setDefaultTimeout(5000);
    await pg.click('[data-tab=gear]'); await pg.waitForTimeout(500);
    const want = await pg.evaluate(() => { const L = LHDebug.L || LH; return LHDebug.S.bag.filter(x => x.cu || x.gr != null).map(x => ({ uid: x.uid, name: L.gearName(x), fx: x.cu ? L.curioById(x.cu).fx : L.GG_RINGS[x.gr].fx, tok: LHDebug.chatLink.tokenOf(x) })); });
    T.ok(want.length === 14, size + ': 14 pieces with an effect');
    for (const w of want) {
      const r = await pg.evaluate(w => { const d = document.createElement('div'); d.dataset.item = w.uid; document.getElementById('tab-gear').appendChild(d); d.click(); d.remove(); const b = document.getElementById('modalbody'), card = b.textContent, wide = b.scrollWidth > b.clientWidth + 1; LHDebug.chatLink.preview(w.tok); return { card, wide, link: b.textContent }; }, w);
      T.ok(r.card.includes(w.name) && r.card.includes(w.fx) && !r.wide, size + ': card of ' + w.name); T.ok(r.link.includes(w.fx), size + ': chat link of ' + w.name);
    }
    await pg.evaluate(uid => { const d = document.createElement('div'); d.dataset.item = uid; document.getElementById('tab-gear').appendChild(d); d.click(); d.remove(); }, want[0].uid); await pg.waitForTimeout(300);
    if (SH) await pg.screenshot({ path: SH + '/star-' + size + '.png' });
    T.ok(!errs.length, size + ': no page errors ' + errs.slice(0, 2));
  }));
  await br.close(); srv.close(); process.exit(T.done() ? 1 : 0);
})();
