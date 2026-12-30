# Lanternhold v193 save check (29 Dec 2026): building ranks must have been paid for in Embers to spend.
# Paste into AWS CloudShell. Only lanternhold-save changes. Works before or after the v193 game goes live.
# Code comes from GitHub at commit 1f62dc1b5c9ceaed39597f8dca75c0bfc3b1fcc8 and is checked by md5. The live function must be exactly the
# version of 25 Dec 2026 (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhranks && cd ~/lhranks
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/1f62dc1b5c9ceaed39597f8dca75c0bfc3b1fcc8/infra/deploy/v193/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "0324f5b69c84af8d3a900c0d45ddf0fb" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "0324f5b69c84af8d3a900c0d45ddf0fb" ]; then echo "$F: already the v193 check"; elif [ "$L" = "aaf4d2ef099b260bada9d135fd5adec0" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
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
