# Lanternhold v161 server: the save check learns Embers to spend (John, 2 Dec 2026: "Yes, 10 Embers per hour").
# Paste into AWS CloudShell (us-east-1). Needs John's go. Safe before or after the v161 game ships: saves from the old
# game are checked exactly as before. Saves from v161 are checked in Embers: Embers to spend can only grow by Embers
# earned from Rekindles + 10 a day, Embers spent never goes down, and new Hold works need their Embers spent.
# Like every save check, with SAVECHECK=log it only flags (Admin held list); with SAVECHECK=on a flagged save is refused.
# Code comes from GitHub at commit f8a0d1d5ea71f2d6ce5f6905ec312ac13a8400b9 and is checked by md5. The live function must be exactly the
# v156 version (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv161 && cd ~/lhv161
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/f8a0d1d5ea71f2d6ce5f6905ec312ac13a8400b9/infra/deploy/v161/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "20de413af5cdd026e8092ba3d5e537b8" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "20de413af5cdd026e8092ba3d5e537b8" ]; then echo "$F: already v161"; elif [ "$L" = "dad92f4fc3034026ce4d51d857342d74" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "save %{http_code}\n" "$B/save"
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
