// node infra/tools/cookdata.js   writes infra/lambda/cookdata.js from the game's recipes (lanternhold/core.js DISHES), so the
// server scores Hesper's Cook-Off itself. infra/test/cookoff.test.js fails when it is out of date.
const fs = require('fs'), path = require('path'), L = require('../../lanternhold/core.js');
const make = () => '// Made by infra/tools/cookdata.js from core.js DISHES. Do not edit.\n// id: [rarity 0-4, cooking level]\nmodule.exports = { ' + L.DISHES.map(r => r.id + ': [' + r.r + ', ' + r.lv + ']').join(', ') + ' };\n';
module.exports = make;
if (require.main === module) fs.writeFileSync(path.join(__dirname, '../lambda/cookdata.js'), make());
