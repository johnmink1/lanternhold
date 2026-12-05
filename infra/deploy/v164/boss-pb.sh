# Lanternhold v164 server: world boss personal best (John, 5 Dec 2026, Kyvia's idea: "I like that roll it into the next
# update"). Paste into AWS CloudShell (us-east-1). Needs John's go. Safe before or after the v164 game ships: the old
# game ignores the new numbers.
# Changes, lanternhold-worldboss code only (no new tables, routes or permissions):
#   every assault also keeps the hero's best single assault ever on row w='pb' s=<pid> (only ever goes up)
#   GET /boss adds pb to each top-10 row and to "me"; POST /boss/hit adds pb when the assault set a new record
#   rank, Sigils, loot and the shared health bar are unchanged (still this weekend's best 12 assaults)
# Then a one-time seed: each hero's best single assault from past weekend bosses (the preview event is left out).
# Code comes from GitHub at commit 369fb74bc3568108c559d65302f721ceb39214f3 and is checked by md5. The live function must be the v143 or
# v144 version (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv164 && cd ~/lhv164
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/369fb74bc3568108c559d65302f721ceb39214f3/infra/deploy/v164/
F=lanternhold-worldboss
echo "1/4 fetching the new code"
curl -sf -o $F.js "${RAW}dist/$F.js" && [ "$(md5sum < $F.js | cut -c1-32)" = "e61992228dc7ca23e3046a7333715a61" ] || { echo "$F: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o seed.py "${RAW}seed_pb.py" || { echo "seed: download failed. Stopping; nothing changed."; exit 1; }
echo "2/4 checking the live code"
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live && mkdir live && unzip -q -o ~/lhbak/$F-$TS.zip -d live
L=$(md5sum < live/index.js | cut -c1-32); DO=1
case "$L" in
  e61992228dc7ca23e3046a7333715a61) echo "$F: already v164"; DO=0;;
  5a21129c83ff42e54365653ebe98cd02|905ddfdaf905820df1781a0d902c7c0d) ;;
  *) echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1;;
esac
echo "3/4 updating code"
if [ $DO = 1 ]; then
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  echo "updated $F"
fi
echo "4/4 seeding personal bests from past weekends"
TB=$(aws lambda get-function-configuration --function-name $F --query Environment.Variables.BOSS --output text)
python3 seed.py "$TB"
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "boss %{http_code}\n" "$B/boss"
echo "(401 means up and asking for sign-in)"
echo "done. Backup: ~/lhbak/$F-$TS.zip"
echo "Undo code: aws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
echo "(the pb rows can stay; the old code never reads them)"
