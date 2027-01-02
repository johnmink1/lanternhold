#!/bin/sh
# Edge-case sweep (30 Nov 2026). Run before every release, from the repo root:  sh tests/run.sh
# Add --ui to also run the browser checks (Playwright, about 10 minutes).
cd "$(dirname "$0")/.." || exit 1
fail=0
for t in tests/party.test.js tests/bag.test.js tests/curio.test.js tests/guardian.test.js tests/goblin.test.js tests/questpack.test.js tests/questfresh.test.js tests/pierce.test.js tests/train.test.js tests/holdprice.test.js tests/embers.test.js tests/setnames.test.js tests/descend.test.js tests/quarter.test.js tests/pets.test.js tests/petatk.test.js tests/ascend.test.js tests/feattext.test.js tests/rekindlewage.test.js tests/wagecap.test.js tests/mktquest.test.js tests/temper.test.js tests/npmythic.test.js tests/equipbest.test.js tests/web.test.js tests/npembers.test.js tests/headstart.test.js tests/weekly.test.js tests/paths.test.js tests/xmas.test.js tests/forge.test.js tests/lead.test.js tests/titles.test.js tests/hazard.test.js tests/fishing.test.js tests/fishcup.test.js tests/allyset.test.js tests/nptext.test.js tests/riftfall.test.js tests/holdranks.test.js tests/raid.test.js tests/reroll.test.js tests/foegap.test.js tests/abiltext.test.js tests/ranger-bard.test.js tests/hireclass.test.js tests/wearer.test.js tests/relicraise.test.js tests/fishsky.test.js tests/cooking.test.js tests/herostat.test.js tests/alerts.test.js tests/siege.test.js tests/delve.test.js tests/rising.test.js tests/wbcap.test.js; do node "$t" || fail=1; done
for t in infra/test/*.test.js; do NODE_PATH=infra/test/mock node "$t" > /tmp/lh-infra-test.log 2>&1 && echo "ok   $t" || { echo "FAIL $t"; tail -5 /tmp/lh-infra-test.log; fail=1; }; done
if [ "$1" = "--ui" ]; then for t in tests/ui/*.ui.js; do node "$t" || fail=1; done; fi
[ $fail = 0 ] && echo "All edge-case checks passed." || echo "Some checks failed (see above)."
exit $fail
