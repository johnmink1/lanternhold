# Lanternhold v185 server (John, 25 Dec 2026): the Ember Ring overhaul. Paste into AWS CloudShell BEFORE the v185 game ships.
# Updates lanternhold-arena only: Ring gear, blueprints, the Forge, NPC teams, the Gauntlet, real win chances, and the
# refund of old Ring kits and Mastery (paid once, the first time each player opens the Ring). It is now two files.
# No new tables, routes or permissions. Until the game ships, players on the old version can fight but not buy Ring gear.
# Code comes from GitHub at commit a77b8c94f90f69673148188df5efae19961d0bc8 and is checked by md5. The live function must be exactly
# the last deployed version (v151, or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Also fixes the season change on 1 Jan 2027 (UTC): the old code would answer every Ring visit with an error from then on.
# Prints the undo command at the end. Undo puts the old Ring back; Laurels already paid back stay with the players.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
F=lanternhold-arena; TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv185 && cd ~/lhv185 && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/a77b8c94f90f69673148188df5efae19961d0bc8/infra/ring/
sum() { md5sum < "$1" | cut -c1-32; }
echo "1/3 fetching the new code"
curl -sf -o new/index.js "${RAW}index.js" && [ "$(sum new/index.js)" = "06b039c12326130932d1a6ded3559e22" ] || { echo "index.js: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o new/fight.js "${RAW}fight.js" && [ "$(sum new/fight.js)" = "f45a966c13f2face48be83c930c98422" ] || { echo "fight.js: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
unzip -q -o ~/lhbak/$F-$TS.zip -d live
L=$(sum live/index.js)
if [ "$L" = "$(sum new/index.js)" ] && [ -f live/fight.js ] && [ "$(sum live/fight.js)" = "$(sum new/fight.js)" ]; then echo "$F: already up to date. Nothing to do."; exit 0; fi
[ "$L" = "5c387bc7f1fbadb11ee7444972e64e27" ] || { echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; }
echo "3/3 updating code"
rm -f ring.zip && (cd new && zip -q ../ring.zip index.js fight.js)
aws lambda update-function-code --function-name $F --zip-file fileb://ring.zip >/dev/null
aws lambda wait function-updated --function-name $F
echo "updated $F"
# a call that skips the sign-in: the code must load and answer, not crash
aws lambda invoke --function-name $F --cli-binary-format raw-in-base64-out --payload '{"routeKey":"GET /arena","requestContext":{"authorizer":{"jwt":{"claims":{}}}}}' out.json --query FunctionError --output text
head -c 200 out.json; echo; echo "(None and a 401 above mean the new code runs)"
echo "done. Undo:"
echo "aws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
