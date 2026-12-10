# Lanternhold v164 + v165 + v166 server (John, 5-6 Dec 2026). Paste into AWS CloudShell (us-east-1). Needs John's go.
# Run this INSTEAD of infra/deploy/v164/server.sh (or after it: it accepts either). Server only; no game change needed.
#   1. World boss personal best (Kyvia's idea, John: "roll it into the next update"): every assault also keeps the
#      hero's best single assault ever (row w='pb'); GET /boss shows it. Rank, Sigils, loot and the bar are unchanged.
#      Then a one-time seed of personal bests from past weekends (preview event left out).
#   2. Embers board (John: "add in a leaderboard for top embers"): each synced save copies Embers earned, all time
#      (to spend + spent) into the hero's Hall of Fame numbers; GET /hof adds the top 10 (Normal and Hardcore apart,
#      admins left out like the rest of the Hall of Fame). A hero shows up after their next sync.
#   3. Board ties (Kyvia, 5 Dec 2026): two heroes with the same feat count now rank by who reached it first (each synced
#      save copies its newest feat's time, hf.fa; from then on the server stamps its own time, fas). Before, ties went
#      to whoever started their hero first.
#   4. v166 Ascension save check: a save whose hero is Epic or Legendary must have reached the floor and spent the Embers
#      Ascending costs (200, then 800 more); otherwise it is held like any other edited save.
# No new tables, routes or permissions. Code comes from GitHub at commit 8e08731a02c0251d0fddd71aaa80dc1241222e4c and is
# checked by md5. Each live function must be the version this script expects (or already this one) BEFORE anything
# changes; all are backed up to ~/lhbak. Safe to run twice. Prints the undo commands at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv165 && cd ~/lhv165
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/8e08731a02c0251d0fddd71aaa80dc1241222e4c/infra/deploy/v165/
echo "1/4 fetching the new code"
curl -sf -o lanternhold-worldboss.js "${RAW}dist/lanternhold-worldboss.js" && [ "$(md5sum < lanternhold-worldboss.js | cut -c1-32)" = "e61992228dc7ca23e3046a7333715a61" ] || { echo "lanternhold-worldboss: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-save.js "${RAW}dist/lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "c9ea97426725fde5720aabcdee1182e9" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-hof.js "${RAW}dist/lanternhold-hof.js" && [ "$(md5sum < lanternhold-hof.js | cut -c1-32)" = "2a088b465ae31090c1959073afabc6cf" ] || { echo "lanternhold-hof: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o seed.py "${RAW}seed_pb.py" || { echo "seed: download failed. Stopping; nothing changed."; exit 1; }
echo "2/4 checking the live code"
DO=""
UNDO=""
F=lanternhold-worldboss
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in
  e61992228dc7ca23e3046a7333715a61) echo "$F: already up to date";;
  5a21129c83ff42e54365653ebe98cd02|905ddfdaf905820df1781a0d902c7c0d) DO="$DO $F";;
  *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;;
esac
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in
  c9ea97426725fde5720aabcdee1182e9) echo "$F: already up to date";;
  20de413af5cdd026e8092ba3d5e537b8|0e6ca67666191e6a3325d24ce018def2|fa21c75f8449bea5191d59b242c8ba33|ee684545446bf2c0cbc76eafec77d6b5) DO="$DO $F";;
  *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;;
esac
F=lanternhold-hof
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
case "$L" in
  2a088b465ae31090c1959073afabc6cf) echo "$F: already up to date";;
  3c7a16f16ae066401728bce54bfad7db|918e17ee0ca45b3ba3efd58ce3bb5b6a|291d5da618981b7139c4b4ec7ef18b3d) DO="$DO $F";;
  *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;;
esac
echo "3/4 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
echo "4/4 seeding personal bests from past weekends"
TB=$(aws lambda get-function-configuration --function-name lanternhold-worldboss --query Environment.Variables.BOSS --output text)
python3 seed.py "$TB"
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "boss %{http_code}\n" "$B/boss"
curl -s -o /dev/null -w "save %{http_code}\n" "$B/save"
echo "(401 means up and asking for sign-in)"
curl -s "$B/hof" | python3 -c "import sys,json; j=json.load(sys.stdin); print('hof embers list:', 'yes' if 'embers' in j else 'NO (cached, check again in 2 min)')"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
echo "(the pb rows, hf.em and hf.fa can stay; the old code never reads them)"
