// node tests/train.test.js
// v154 (John, 1 Dec 2026): Auto-train is party only. Companions resting at camp still train with gold (the Train
// button at the main camp), by adventuring in the party, or from Marshal Greaves' Drill (Quartermaster job).
const { L, COMP, party, suite } = require('./lib');
const T = suite('train');
const s = party('rogue', [COMP.tank, COMP.healer], { floor: 1, lv: 20 });
const bench = L.MEMBERS.find(m => !m.uniq && !m.player && !s.unlocked.includes(m.id)).id;
s.unlocked.push(bench); s.levels[bench] = 5; s.gold = 1e12;
T.ok(!s.party.includes(bench), 'bench companion is resting at camp');
T.ok(L.train(s, bench, 1) === true && s.levels[bench] === 6, 'a camp companion trains with gold');
T.ok(L.train(s, COMP.tank, 1) === true && s.levels[COMP.tank] === 21, 'party member trains');
T.ok(L.train(s, 'you', 1) === true, 'your hero trains');
s.pass = Date.now() + 864e5; s.autoTrain = { [bench]: 1, [COMP.healer]: 1 };
const passOn = L.passOn(s); T.ok(passOn, 'Lanternholder pass on for the auto test');
const lb = s.levels[bench], lh = s.levels[COMP.healer]; L.autoTrain(s, true);
T.ok(s.levels[bench] === lb, 'Auto never trains a camp companion, even at camp');
T.ok(s.levels[COMP.healer] > lh, 'Auto trains a party member');
L.seat(s, bench, 3); const lb2 = s.levels[bench]; L.autoTrain(s);
T.ok(s.party.includes(bench) && s.levels[bench] > lb2, 'the Auto switch works again once they rejoin the party');
process.exit(T.done() ? 1 : 0);
