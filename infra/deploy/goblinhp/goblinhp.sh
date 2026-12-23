# Lanternhold Golden Loot Goblin health fix (23 Dec 2026). Kyvia, 15 Dec: "I didn't even scratch his health."
# The server sized the goblin on the old foe curve, far above the game's since Acts Two to Four opened. Now it uses the
# game's curve, and a full assault is 2 monsters' worth of the hero's deepest floor, so 3 good assaults per NP+ hero online.
# Paste into AWS CloudShell. Only lanternhold-gulp and lanternhold-goblin change.
# Code comes from GitHub at commit 6cd8369c05fd1f12e9ea23c0e4ceb9f03d32e40d and is checked by md5. Both live functions must be exactly the
# v143 version (or already this one) BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhgoblinhp && cd ~/lhgoblinhp
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/6cd8369c05fd1f12e9ea23c0e4ceb9f03d32e40d/infra/deploy/goblinhp/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-gulp.js "${RAW}lanternhold-gulp.js" && [ "$(md5sum < lanternhold-gulp.js | cut -c1-32)" = "4f44fe97137229a5952e48a8338d208e" ] || { echo "lanternhold-gulp: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-goblin.js "${RAW}lanternhold-goblin.js" && [ "$(md5sum < lanternhold-goblin.js | cut -c1-32)" = "46e6c74015d9bfaf1cc92e45def43836" ] || { echo "lanternhold-goblin: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-gulp
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "4f44fe97137229a5952e48a8338d208e" ]; then echo "$F: already the goblin fix"; elif [ "$L" = "2fd2b1852838e0e573d01a6ada10d217" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
F=lanternhold-goblin
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "46e6c74015d9bfaf1cc92e45def43836" ]; then echo "$F: already the goblin fix"; elif [ "$L" = "5c2fd35457e7314d1534c8589e7d6949" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for p in "GET gulp" "POST goblin/hit"; do curl -s -o /dev/null -X ${p% *} -w "$p %{http_code}\n" "$B/${p#* }"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
