# Lanternhold Daily Delve: turns on the shared daily board. Paste into AWS CloudShell, before or after the game goes live.
# Updates lanternhold-worldboss (the world boss stays the same; the Delve lives in the same function and table) and adds two
# routes, GET /delve and POST /delve. Gives that function more memory, because it replays each run to score it.
# No new tables or permissions. Until it runs, players can play the Delve against the townsfolk only.
# Code comes from GitHub at commit ba4f3223214411ab86fc61f8ce355ce3aa4c77b9 and is checked by md5. The live function must be
# the version this script expects BEFORE anything changes; it is backed up to ~/lhbak. Safe to run twice. Prints the undo.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
F=lanternhold-worldboss; API=nyu3u8gc73; NEW=0329b1df7fb2eec01242220b7e122371; OLD=e61992228dc7ca23e3046a7333715a61
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv211 && cd ~/lhv211 && rm -rf new live && mkdir new live
sum() { md5sum < "$1" | cut -c1-32; }
echo "1/4 fetching the new code"
curl -sf -o new/index.js https://raw.githubusercontent.com/johnmink1/lanternhold/ba4f3223214411ab86fc61f8ce355ce3aa4c77b9/infra/deploy/v211/dist/$F.js && [ "$(sum new/index.js)" = "$NEW" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/4 checking the live code"
curl -sf -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"; unzip -q -o ~/lhbak/$F-$TS.zip -d live; L=$(sum live/index.js)
INT=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].Target" --output text)
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].AuthorizerId" --output text)
case "$INT" in integrations/*) ;; *) echo "the GET /boss route was not found. Stopping; nothing changed. Send Claude everything above."; exit 1;; esac
echo "3/4 updating code"
if [ "$L" = "$NEW" ]; then echo "$F: already the new code"
elif [ "$L" = "$OLD" ]; then
  aws lambda update-function-configuration --function-name $F --memory-size 512 --timeout 15 >/dev/null; aws lambda wait function-updated --function-name $F
  (cd new && zip -q ../$F.zip index.js); aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null; aws lambda wait function-updated --function-name $F; echo "updated $F"
  UNDO="aws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Send Claude everything above."; exit 1; fi
echo "4/4 routes"
for R in "GET /delve" "POST /delve"; do
  if [ -n "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='$R'].RouteId" --output text)" ]; then echo "$R: already there"
  else aws apigatewayv2 create-route --api-id $API --route-key "$R" --authorization-type JWT --authorizer-id "$AUTH" --target "$INT" >/dev/null; echo "$R: added"; fi
done
sleep 5
B=https://$API.execute-api.us-east-1.amazonaws.com
for R in boss delve; do curl -s -o /dev/null -w "$R %{http_code}\n" "$B/$R"; done
echo "(401 means up and asking for sign-in)"
echo "done. Backup in ~/lhbak ($F-$TS.zip). Undo: ${UNDO:-nothing to undo}"
