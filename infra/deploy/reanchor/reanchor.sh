# Lanternhold save-check hotfix (15 Dec 2026): one gold flag no longer freezes a player's save reference for good.
# Kyvia (from 10 Dec) and Chipplin (from 5 Dec) had every save held, so the leaderboard, Hall of Fame and daily backups
# stopped for them. Paste into AWS CloudShell (us-east-1). Only lanternhold-save changes.
# Code comes from GitHub at commit 4aef1ed3b084b7db3433c4601e281535fe232de6 and is checked by md5. The live function must be exactly the
# v174 version (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhreanchor && cd ~/lhreanchor
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/4aef1ed3b084b7db3433c4601e281535fe232de6/infra/deploy/reanchor/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "a9a3c27980dd260c0e0f933995f20b3e" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "a9a3c27980dd260c0e0f933995f20b3e" ]; then echo "$F: already the re-anchor fix"; elif [ "$L" = "dc69ed84e2d643a687fbf51f13d050fc" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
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
