# Lanternhold open Market (John, 1 Jan 2027): heroes can buy gear listed on later Riftfall tiers, and a hero can be paid at most
# 4 hours of their own income a day by other tiers, over gear, boss shards and Sigils together.
# Paste into AWS CloudShell BEFORE the game release that has it. The cap on shards and Sigils starts at once; gear waits for the release.
# Updates lanternhold-market, -loot and -exchange. Loot and exchange also get read access to heroes and saves. No new tables or routes.
# Off switch for the open gear Market: Admin tab, Market between Riftfall tiers.
# Code comes from GitHub at commit 5e0291fe905915595dc9a601b9a94dbb1dfacf51 and is checked by md5. Every live function must be a
# version this script expects BEFORE anything changes; each is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhopenmarket && cd ~/lhopenmarket && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/5e0291fe905915595dc9a601b9a94dbb1dfacf51/infra/deploy/openmarket/dist/
sum() { md5sum < "$1" | cut -c1-32; }
get() { curl -sf -o "new/$1" "${RAW}$1" && [ "$(sum "new/$1")" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed."; exit 1; }; }
echo "1/3 fetching the new code"
get lanternhold-market.js bf9c150103bf686ff44f17cf8b314f0b
get lanternhold-loot.js 1bd3f6b3e7a9bbd1628fe40dae0f3ac8
get lanternhold-exchange.js c81a50a39fe472dc2f0a074f8cc8130c
echo "2/3 checking the live code"
DO=""; UNDO=""; BAD=""
check() { curl -sf -o ~/lhbak/$1-$TS.zip "$(aws lambda get-function --function-name $1 --query Code.Location --output text)"; mkdir -p live/$1; unzip -q -o ~/lhbak/$1-$TS.zip -d live/$1
  L=$(sum live/$1/index.js); if [ "$L" = "$2" ]; then echo "$1: already the new code"; elif [ "$L" = "$3" ]; then DO="$DO $1"; else echo "$1: live code is not the version this script expects ($L)."; BAD=1; fi; }
check lanternhold-market bf9c150103bf686ff44f17cf8b314f0b a329f557a3bc2c74e843714505a909df
check lanternhold-loot 1bd3f6b3e7a9bbd1628fe40dae0f3ac8 337c587c620f85d9f0e8c0afac50cf3b
check lanternhold-exchange c81a50a39fe472dc2f0a074f8cc8130c 5d12513b79458f5c57735334a680e105
[ -z "$BAD" ] || { echo "Stopping; nothing changed. Send Claude everything above."; exit 1; }
echo "3/3 settings, then code"
arn() { aws dynamodb describe-table --table-name $1 --query Table.TableArn --output text; }
HT=$(arn lanternhold-heroes); ST=$(arn lanternhold-saves); [ -n "$HT" ] && [ -n "$ST" ]
for F in lanternhold-loot lanternhold-exchange; do
  ROLE=$(aws lambda get-function-configuration --function-name $F --query Role --output text | awk -F/ '{print $NF}')
  aws iam put-role-policy --role-name "$ROLE" --policy-name lanternhold-openmarket --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"dynamodb:GetItem\",\"Resource\":[\"$HT\",\"$ST\"]}]}"
  aws lambda get-function-configuration --function-name $F --query Environment --output json > ~/lhbak/$F-env-$TS.json
  python3 -c "import json,sys; v=(json.load(open(sys.argv[1])) or {}).get('Variables',{}); v['HEROES']='lanternhold-heroes'; v['SAVES']='lanternhold-saves'; print(json.dumps({'Variables':v}))" ~/lhbak/$F-env-$TS.json > env-$F.json
  aws lambda update-function-configuration --function-name $F --environment file://env-$F.json >/dev/null
  aws lambda wait function-updated --function-name $F
  echo "$F: settings ready"
done
sleep 12 # the new read access takes a few seconds to reach the functions
for F in $DO; do
  rm -rf zip $F.zip && mkdir zip && cp new/$F.js zip/index.js && (cd zip && zip -q ../$F.zip index.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for R in market shards sigils; do curl -s -o /dev/null -w "$R %{http_code}\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo:$UNDO"
