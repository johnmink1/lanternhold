# Lanternhold: Discord store (Premium Apps), server part. Paste into AWS CloudShell. Needs John's go.
# Creates Lambda lanternhold-dcstore (infra/lambda/dcstore.js, pinned below with an md5 check) and one route:
#   POST /discord/claim  (with the game's sign-in; the same sign-in check as GET /boss)
# It reuses the role and TABLE/WALLETS/HEROES settings of lanternhold-store (the website store), so it can credit Sigils
# the same way. It asks for the Discord app's BOT TOKEN (Developer Portal > Lanternhold > Bot > Reset Token). The token
# goes only into this Lambda's settings. Touches no existing Lambda or route. Safe to run twice.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
R=us-east-1; API=nyu3u8gc73; ACC=$(aws sts get-caller-identity --query Account --output text); F=lanternhold-dcstore
PIN=d5aaaf1; MD5=d531677b220a77ca488ffe4236dee2cd
read -rsp "Paste the Discord bot token, then press Enter: " DC_BOT; echo
[ ${#DC_BOT} -ge 50 ] || { echo "That does not look like a bot token. Nothing changed."; exit 1; }
mkdir -p ~/lhdcstore/f && cd ~/lhdcstore
curl -fsSL "https://raw.githubusercontent.com/johnmink1/lanternhold/$PIN/infra/lambda/dcstore.js" -o f/index.js
[ "$(md5sum f/index.js | cut -d' ' -f1)" = "$MD5" ] || { echo "Download check failed. Nothing changed."; exit 1; }
(cd f && zip -qj ../f.zip index.js)
# 1. check the token with Discord before saving it (lists the app's SKUs)
N=$(curl -s -H "Authorization: Bot $DC_BOT" https://discord.com/api/v10/applications/1575635134277886114/skus | python3 -c 'import sys,json
try: d=json.load(sys.stdin); print(len(d) if isinstance(d,list) else -1)
except Exception: print(-1)')
[ "$N" -ge 0 ] || { echo "Discord did not accept that bot token. Nothing changed."; exit 1; }
echo "Discord SKUs found: $N"
# 2. settings from the website store function
ROLE=$(aws lambda get-function-configuration --function-name lanternhold-store --query Role --output text)
V() { aws lambda get-function-configuration --function-name lanternhold-store --query "Environment.Variables.$1" --output text; }
TABLE=$(V TABLE); WALLETS=$(V WALLETS); HEROES=$(V HEROES); [ "$HEROES" = None ] && HEROES=""
ENVV="Variables={TABLE=$TABLE,WALLETS=$WALLETS,HEROES=$HEROES,DC_ID=1575635134277886114,DC_BOT=$DC_BOT}"
# 3. the Lambda
if aws lambda get-function --function-name $F >/dev/null 2>&1; then
  aws lambda update-function-code --function-name $F --zip-file fileb://f.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  aws lambda update-function-configuration --function-name $F --environment "$ENVV" >/dev/null
else
  aws lambda create-function --function-name $F --runtime nodejs22.x --handler index.handler --memory-size 256 --timeout 25 \
    --role "$ROLE" --environment "$ENVV" --zip-file fileb://f.zip >/dev/null
fi
aws lambda wait function-updated --function-name $F
# 4. the route
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='GET /boss'].AuthorizerId" --output text)
ARN=arn:aws:lambda:$R:$ACC:function:$F
INT=$(aws apigatewayv2 get-integrations --api-id $API --query "Items[?IntegrationUri=='$ARN'].IntegrationId" --output text)
[ -z "$INT" ] && INT=$(aws apigatewayv2 create-integration --api-id $API --integration-type AWS_PROXY --integration-uri $ARN --payload-format-version 2.0 --query IntegrationId --output text)
aws lambda add-permission --function-name $F --statement-id apigw-dcstore --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:$R:$ACC:$API/*/*/*" >/dev/null 2>&1 || true
[ -z "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='POST /discord/claim'].RouteId" --output text)" ] && \
  aws apigatewayv2 create-route --api-id $API --route-key "POST /discord/claim" --authorization-type JWT --authorizer-id "$AUTH" --target "integrations/$INT" >/dev/null
# 5. smoke test: without sign-in it must say 401
curl -s -o /dev/null -w "claim %{http_code} (401 = up)\n" -X POST "https://$API.execute-api.$R.amazonaws.com/discord/claim"
echo "done. Undo: delete route POST /discord/claim, its integration, and Lambda $F."
