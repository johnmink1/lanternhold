// node tests/riftfall.test.js — v210 (John, 1 Jan 2027): New Playthrough (NP+) is called Riftfall everywhere players read.
// Code comments, saves and the server keep the short name np.
const fs = require('fs'), path = require('path'), { suite } = require('./lib'), T = suite('Riftfall name');
const OK = [/Riftfall is the new name for/, /is now Riftfall'/, /is now called Riftfall/, /NP\+1, NP\+2 and NP\+3 are now Riftfall/, /then called New Playthrough/, /once called New Playthrough/, /used to be called New Playthrough/, /(was New Playthrough, NP\+)/, /id="npwas"/];
for (const f of ['lanternhold/core.js', 'lanternhold/ui.js', 'lanternhold/audit.js', 'lanternhold/index.html', 'lanternhold-wiki/build.js']) {
  const bad = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n').map((l, i) => [i + 1, l.replace(/(^|[\s;])(\/\/|\/\*) .*$/, '')])
    .filter(([, l]) => /(?<![A-Z_])NP ?\+|New Playthrough/.test(l) && !OK.some(r => r.test(l)));
  T.ok(!bad.length, f + ' has no old name in its text (' + bad.slice(0, 4).map(([i, l]) => i + ': ' + l.trim().slice(0, 80)).join(' | ') + ')');
}
process.exit(T.done() ? 1 : 0);
