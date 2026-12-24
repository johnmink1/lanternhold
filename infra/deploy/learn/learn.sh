# Lanternhold save-check hotfix (24 Dec 2026): the gold check learns a player's real income from re-anchored saves,
# and re-anchors after 10 minutes instead of 6 hours. Kyvia's every save was held, so her leaderboard spot moved only
# every 6 h. Paste into AWS CloudShell. Only lanternhold-save changes.
# Code comes from GitHub at commit fc810db9b9dac94caa36cb694a209e5e8a7b6965 and is checked by md5. The live function must be exactly the
# v177 version of 23 Dec 2026 (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhlearn && cd ~/lhlearn
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/fc810db9b9dac94caa36cb694a209e5e8a7b6965/infra/deploy/learn/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "aaf4d2ef099b260bada9d135fd5adec0" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "aaf4d2ef099b260bada9d135fd5adec0" ]; then echo "$F: already the learn fix"; elif [ "$L" = "cc1fa96f62faae991589ff916c19b0bd" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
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
