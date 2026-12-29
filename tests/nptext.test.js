// node tests/nptext.test.js — the New Playthrough text gives monster health and damage to the end of the story, and matches
// what the fights use (Kyvia, 29 Dec 2026: NP+3 said x22 and stopped at floor 150; floor 300 is x40, floor 400 x52).
const fs = require('fs'), path = require('path'), L = require('../lanternhold/core.js'), { suite } = require('./lib');
const T = suite('NP+ text'), ui = fs.readFileSync(path.join(__dirname, '../lanternhold/ui.js'), 'utf8');
const a = ui.indexOf('  const npX = '), src = ui.slice(a, ui.indexOf('  const npMarkText', a));
const text = new Function('L', src + '; return npFoeText;')(L);
T.ok(text(3) === 'have ×4.1 health on floor 1, ×22 by floor 150 and ×52 by floor 400 (damage ×2.5, ×8.1 and ×17.5)', 'NP+3: ' + text(3));
T.ok(text(2, true) === 'have ×3.1 health on floor 1 and ×12 by floor 150 (damage ×2 and ×5)', 'a run begun before Act Two: ' + text(2, true));
const early = { np: 2, npAt: L.ACT_TWO_AT - 1 }, now = { np: 3, npAt: L.ACT_TWO_AT + 1 };
T.ok(L.npFoeHp(early, 150) === 12 && L.npFoeHp(early, 300) === 1 && L.npFoeAtk(early, 300) === 1, 'an early run has no NP+ scaling past floor 150');
T.ok(L.npFoeHp(now, 300) === 40 && L.npFoeHp(now, 400) === 52, 'a later run scales all the way down');
T.ok(!/Monsters gain <b>\+25%/.test(ui), 'the Guide no longer gives the old +25% per tier');
T.ok(!/monsters \+25%/.test(fs.readFileSync(path.join(__dirname, '../lanternhold/index.html'), 'utf8')), 'nor does the tip beside the New Playthrough panel');
process.exit(T.done() ? 1 : 0);
