// node tests/mktquest.test.js
// v173 (Kyvia, Discord 9 Dec 2026): each NP+ tier has its own Market, and with nobody else in NP+2 the Market quests
// could never be done. In an NP+ tier they now roll only when the last Market visit (within 3 days) showed another
// player's listing in that same tier. Normal (tier 0) is unchanged.
const { L, suite } = require('./lib');
const T = suite('market quests need other players in your tier');
L.questCtx({ on: true });
const def = id => L.QDEFS.find(d => d.id === id);
const mk = np => { const s = L.newState(); L.startGame(s, 'multi', 'necro', 'Test', 'unsworn'); s.grand = { buy: 1, sell: 1 }; s.np = np; s.maxFloor = s.floor = 120; s.clock = Date.parse('2026-12-09T20:00:00Z'); return s; };
for (const id of ['mbuy', 'msold']) {
  const d = def(id);
  { const s = mk(0); T.ok(d.g(s), id + ': Normal tier rolls as before'); }
  { const s = mk(2); T.ok(!d.g(s), id + ': NP+2 with no Market visit does not roll'); }
  { const s = mk(2); s.mktSeen = { np: 2, hc: 0, at: s.clock - 3600e3 }; T.ok(d.g(s), id + ': NP+2 rolls after seeing another seller an hour ago'); }
  { const s = mk(2); s.mktSeen = { np: 1, hc: 0, at: s.clock - 3600e3 }; T.ok(!d.g(s), id + ': a sighting in NP+1 does not count for NP+2'); }
  { const s = mk(2); s.mktSeen = { np: 2, hc: 0, at: s.clock - 4 * 864e5 }; T.ok(!d.g(s), id + ': a sighting 4 days old has run out'); }
  { const s = mk(2); s.hc = 1; s.mktSeen = { np: 2, hc: 0, at: s.clock - 3600e3 }; T.ok(!d.g(s), id + ': a Normal sighting does not count in Hardcore'); }
}
{ // the whole board: 200 rolls in NP+2 with no peers never hand out a Market quest
  const s = mk(2); let hit = 0;
  for (let i = 0; i < 200; i++) for (const q of L.pickQuests(s, i % 2 ? 'd' : 'b', 3, 'seed' + i)) if (q.id === 'mbuy' || q.id === 'msold') hit++;
  T.ok(hit === 0, 'no Market quest in 200 NP+2 boards with nobody to trade with (' + hit + ')');
  s.mktSeen = { np: 2, hc: 0, at: s.clock }; hit = 0;
  for (let i = 0; i < 200; i++) for (const q of L.pickQuests(s, i % 2 ? 'd' : 'b', 3, 'seed' + i)) if (q.id === 'mbuy' || q.id === 'msold') hit++;
  T.ok(hit > 0, 'they come back once another seller is seen (' + hit + ' in 200 boards)');
}
{ // open Market (1 Jan 2027): nothing to buy here, but earlier tiers can buy from this hero
  const s = mk(2); s.mktSeen = { np: 2, hc: 0, at: s.clock, no: 1 };
  T.ok(def('msold').g(s), 'open Market: the selling quest rolls'); T.ok(!def('mbuy').g(s), 'open Market: the buying quest waits for something to buy');
}
process.exit(T.done() ? 1 : 0);
