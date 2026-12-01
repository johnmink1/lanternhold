// node tests/ui/chatlink.ui.js
// Chat item links: every class, slot and rarity, and every named piece (class sets, region sets, alliance sets,
// camp job sets, world boss Mythics, Gilded rings, curios, the Loot Goblin's Sack), must come back from its
// [[i:...]] token as a gear button with the same name and rarity, never as raw code, and open its card.
// (John, 1 Dec 2026: a Mythic neck showed in chat as [[i:mage,neck,mythic,,151,0]].)
const { chromium, serve, boot } = require('./lib');
const { suite } = require('../lib');
const T = suite('chat links');

(async () => {
  const { srv, url } = await serve(), br = await chromium.launch();
  const { ctx, pg, errs } = await boot(br, url, 'desktop', L => { const s = L.newState(); L.startGame(s, 'multi', 'mage', 'Test', 'unsworn'); return s; });
  const res = await pg.evaluate(() => {
    const D = window.LHDebug, L = D.L, out = [], base = (cls, slot, rar, extra) => L.normItem(Object.assign({ cls, slot, rar, ilvl: 151, up: 3 }, extra));
    const items = [];
    for (const cls of Object.keys(L.CLASSES)) for (const slot of L.SLOTS) for (const r of L.RARITY) {
      if (r.id === 'set' || r.id === 'goblin') continue;
      items.push(['plain', base(cls, slot, r.id)]);
    }
    for (const set of L.SETS) for (const slot in set.pieces) items.push(['class set ' + set.id, base(set.cls, slot, 'set', { set: set.id })]);
    L.REGION_SETS.forEach((x, i) => L.RSET_SLOTS.forEach(slot => items.push(['region set ' + i, base('rogue', slot, 'set', { rset: i })])));
    for (const side in L.ALLY_SETS) L.RSET_SLOTS.forEach(slot => items.push(['alliance set ' + side, base('tank', slot, 'set', { aset: side })]));
    for (const job in L.JOB_SETS) for (const slot in L.JOB_SETS[job].pieces) items.push(['job set ' + job, base('healer', slot, 'set', { jset: job })]);
    L.WB_SETS.forEach((w, b) => { if (b === L.WB_SETS.length - 1) return; for (const slot of ['main', 'chest', 'neck']) items.push(['world boss ' + b, base('necro', slot, 'mythic', { wb: b })]); });
    L.GG_RINGS.forEach((g, i) => items.push(['gilded ring ' + i, base('paladin', 'ring', 'mythic', { wb: L.WB_SETS.length - 1, gr: i })]));
    for (const c of L.CURIOS) items.push(['curio ' + c.id, base('mage', 'neck', 'epic', { cu: c.id })]);
    items.push(['goblin sack', Object.assign(base('rogue', 'neck', 'goblin'), { gob: 1 })]);
    for (const [kind, it] of items) {
      const tok = D.chatLink.tokenOf(it), h = document.createElement('div'); h.innerHTML = D.chatLink.render('look ' + tok + ' ok');
      const b = h.querySelector('button.ilink'), want = '[' + L.gearName(it) + (it.up ? ' +' + it.up : '') + ']';
      out.push({ kind, tok, ok: !!b && b.textContent === want && b.classList.contains('r-' + it.rar) && !h.textContent.includes('[[i:'), got: b ? b.textContent : h.textContent, want });
    }
    // The exact message from John's screenshot (sent before this fix, so it carries no boss tag).
    const h = document.createElement('div'); h.innerHTML = D.chatLink.render('[[i:mage,neck,mythic,,151,0]]');
    out.push({ kind: 'old Mythic token', tok: '[[i:mage,neck,mythic,,151,0]]', ok: !!h.querySelector('button.ilink.r-mythic'), got: h.textContent });
    // Junk still shows as text, not a card.
    for (const bad of ['[[i:mage,neck,mythic,w9,151,0]]', '[[i:mage,neck,set,j-nope,151,0]]', '[[i:mage,neck,epic,c-nope,151,0]]', '[[i:mage,neck,set,,151,0]]']) {
      const x = document.createElement('div'); x.innerHTML = D.chatLink.render(bad);
      out.push({ kind: 'junk ' + bad, tok: bad, ok: !x.querySelector('button'), got: x.textContent });
    }
    // Opening a link's card works for each kind.
    const seen = new Set(), cards = [];
    for (const [kind, it] of items) { const k = kind.replace(/ \S+$/, ''); if (seen.has(kind)) continue; seen.add(kind);
      const m = document.getElementById('modal'); m.hidden = true; D.chatLink.preview(D.chatLink.tokenOf(it));
      cards.push({ kind, ok: !m.hidden && m.textContent.includes(L.gearName(it)) }); m.hidden = true; }
    return { out, cards };
  });
  const by = {};
  for (const r of res.out) { (by[r.kind] = by[r.kind] || []).push(r); }
  for (const k in by) { const bad = by[k].filter(r => !r.ok); T.ok(!bad.length, `${k}: ${by[k].length} links render as gear (${bad.slice(0, 2).map(r => r.tok + ' -> ' + r.got + ' want ' + r.want).join(' | ')})`); }
  for (const c of res.cards) T.ok(c.ok, `${c.kind}: link opens its gear card`);
  T.ok(!errs.length, `no page errors (${errs.slice(0, 2).join(' | ')})`);
  await ctx.close(); await br.close(); srv.close();
  process.exit(T.done() ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
