# Lanternhold v195 auto-eat (30 Dec 2026): puts Auto-eat (u.autoeat, 300 Sigils, once per account) on sale.
# Paste into AWS CloudShell. Only lanternhold-looks changes. Works before or after the v195 game goes live.
# Code comes from GitHub at commit 1888a964217d3c09a8fc7ee29fa22ef717c79f87 and is checked by md5. The live function must be exactly the
# version of 27 Nov 2026 (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lheat && cd ~/lheat
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/1888a964217d3c09a8fc7ee29fa22ef717c79f87/infra/deploy/v195/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-looks.js "${RAW}lanternhold-looks.js" && [ "$(md5sum < lanternhold-looks.js | cut -c1-32)" = "6a4880af1682d847ed411b4c390eed26" ] || { echo "lanternhold-looks: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-looks
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "6a4880af1682d847ed411b4c390eed26" ]; then echo "$F: already the v195 code"; elif [ "$L" = "452a3f6ce9b1019df17ff1c35ea66b43" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "wardrobe %{http_code}\n" "$B/wardrobe"
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
