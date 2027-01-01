// node infra/tools/fishdata.js   writes infra/lambda/fishdata.js from the game's fish table (lanternhold/core.js), so the
// server scores Marlow's Cup without trusting the numbers in a save. infra/test/fishcup.test.js fails when it is out of date.
const fs = require('fs'), path = require('path'), L = require('../../lanternhold/core.js');
const make = () => '// Made by infra/tools/fishdata.js from core.js FISH. Do not edit.\n// id: [rarity 0-4, shortest and longest in inches, heaviest in pounds, fishing level its pool opens at]\nmodule.exports = {\n' +
  L.FISH_POOLS.map(p => '  ' + L.FISH.filter(f => f.pool === p.id).map(f => f.id + ': [' + [f.r, f.a, f.b, Math.ceil(L.FISH_SHAPE[f.sh] * Math.pow(f.b, 3) * 1.12 * 100) / 100, p.lv].join(', ') + ']').join(', ') + ',').join('\n') + '\n};\n';
module.exports = make;
if (require.main === module) fs.writeFileSync(path.join(__dirname, '../lambda/fishdata.js'), make());
