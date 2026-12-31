# Lanternhold v206 (31 Dec 2026): the Hall of Fame gear rating counts alliance set pieces at their new strength (22%, was 18%).
# Paste into AWS CloudShell. Only lanternhold-save changes. If v193/ranks.sh was never
# run, this also brings its check that building ranks were paid for; otherwise only that number changes. Works before or after the v206 game goes live.
# Code comes from GitHub at commit b4086ebe7c77748a69bb8d34b8f29b1b18364531 and is checked by md5. The live function must be a
# version this script expects (or already this one) BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv206 && cd ~/lhv206
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/b4086ebe7c77748a69bb8d34b8f29b1b18364531/infra/deploy/v206/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "0e294288659ac27b22cd209060c9bf32" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "0e294288659ac27b22cd209060c9bf32" ]; then echo "$F: already the v206 code"; elif case " 0324f5b69c84af8d3a900c0d45ddf0fb aaf4d2ef099b260bada9d135fd5adec0 " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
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
