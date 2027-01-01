# Lanternhold open Market: heroes can buy gear listed by heroes on later Riftfall tiers, with a daily gold cap for the seller.
# Paste into AWS CloudShell BEFORE the game release that has it. Until that release players see no change.
# Updates lanternhold-market only. No new tables, routes or permissions. Off switch: Admin tab, Market between Riftfall tiers.
# Code comes from GitHub at commit e7ff988ed2c831bfa3791c8dc55a3e46e7106b23 and is checked by md5. The live function must be a
# version this script expects BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhopenmarket && cd ~/lhopenmarket && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/e7ff988ed2c831bfa3791c8dc55a3e46e7106b23/infra/deploy/openmarket/dist/
sum() { md5sum < "$1" | cut -c1-32; }
get() { curl -sf -o "new/$1" "${RAW}$1" && [ "$(sum "new/$1")" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed."; exit 1; }; }
echo "1/3 fetching the new code"
get lanternhold-market.js 6ac0bdcaa2faa662a60abd81d24938a4
echo "2/3 checking the live code"
DO=""; UNDO=""; BAD=""
check() { curl -sf -o ~/lhbak/$1-$TS.zip "$(aws lambda get-function --function-name $1 --query Code.Location --output text)"; mkdir -p live/$1; unzip -q -o ~/lhbak/$1-$TS.zip -d live/$1
  L=$(sum live/$1/index.js); if [ "$L" = "$2" ]; then echo "$1: already the new code"; elif [ "$L" = "$3" ]; then DO="$DO $1"; else echo "$1: live code is not the version this script expects ($L)."; BAD=1; fi; }
check lanternhold-market 6ac0bdcaa2faa662a60abd81d24938a4 a329f557a3bc2c74e843714505a909df
[ -z "$BAD" ] || { echo "Stopping; nothing changed. Send Claude everything above."; exit 1; }
echo "3/3 updating code"
for F in $DO; do
  rm -rf zip $F.zip && mkdir zip && cp new/$F.js zip/index.js && (cd zip && zip -q ../$F.zip index.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for R in market; do curl -s -o /dev/null -w "$R %{http_code}\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo:$UNDO"
