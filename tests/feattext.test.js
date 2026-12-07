// node tests/feattext.test.js
// Player-facing text must match the rules (cleanup audit, 7 Dec 2026): Codex > Records said each feat adds +2% party
// damage while the game gives +1% (FEAT_PER); an empty party seat pointed at a "Players Guild below" that is on the Guild tab.
const fs = require('fs'), path = require('path');
const { L, suite } = require('./lib');
const T = suite('feat and seat text');
const html = fs.readFileSync(path.join(__dirname, '../lanternhold/index.html'), 'utf8'), ui = fs.readFileSync(path.join(__dirname, '../lanternhold/ui.js'), 'utf8');
const m = html.match(/Feats <small>each adds \+(\d+(?:\.\d+)?)% party damage<\/small>/);
T.ok(m && +m[1] === Math.round((L.FEAT_PER || 0.01) * 1000) / 10, `Codex feats header says +${m && m[1]}% per feat, the game gives +${(L.FEAT_PER || 0.01) * 100}%`);
T.ok(!/Players Guild below/.test(ui), 'empty seats do not point at a "Players Guild below"');
process.exit(T.done() ? 1 : 0);
