# Lanternhold v211: the end of Season 1 (John, 1 Jan 2027: "Build the full plan"). Run by January 20, 2027.
# Paste into AWS CloudShell. Locks the season boards at the end of Jan 24 Eastern, starts Season 2 counting on Feb 1, and adds the
# winners list to the Admin tab. Nothing is given to anyone by this script. Also does everything v209/server.sh does.
# New: Lambda lanternhold-season with its own role, routes GET /season, GET and POST /admin/season. No new tables.
# Code comes from GitHub at commit 6088109dd64bfc5f2f1c92ace4009220cc42d6cd and is checked by md5. The live functions must be versions this script
# expects BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice. Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
API=nyu3u8gc73; B=https://$API.execute-api.us-east-1.amazonaws.com; SE=lanternhold-season; ROLE=lanternhold-season-role
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhseason1 && cd ~/lhseason1
ACC=$(aws sts get-caller-identity --query Account --output text)
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/6088109dd64bfc5f2f1c92ace4009220cc42d6cd/infra/deploy/season1/dist/
echo "1/4 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "75d11d3a8a489ed5e689e7ec16f450ee" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-hof.js "${RAW}lanternhold-hof.js" && [ "$(md5sum < lanternhold-hof.js | cut -c1-32)" = "b6da425fb50ee176f1e0203132d9f854" ] || { echo "lanternhold-hof: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-heroes.js "${RAW}lanternhold-heroes.js" && [ "$(md5sum < lanternhold-heroes.js | cut -c1-32)" = "8ebc82fc818844f51f8aba91f29863ed" ] || { echo "lanternhold-heroes: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-season.js "${RAW}lanternhold-season.js" && [ "$(md5sum < lanternhold-season.js | cut -c1-32)" = "c3102b6f9ecbdc9f8643180a5720ccb0" ] || { echo "lanternhold-season: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/4 checking the live code"
DO=""
UNDO=""
cat > probe.json <<'J'
{"TableName": "lanternhold-heroes", "Key": {"pid": {"S": "season-check"}}, "UpdateExpression": "SET hf=:h, c0=if_not_exists(c0,:c), s1=if_not_exists(s1,if_not_exists(hf,:z)), s1f=if_not_exists(s1f,if_not_exists(fl,:one)), s1n=if_not_exists(s1n,if_not_exists(np,:zero)), s1l=if_not_exists(s1l,if_not_exists(lv,:one)), s1c=if_not_exists(s1c,if_not_exists(cls,:e))", "ConditionExpression": "attribute_exists(#n) AND attribute_not_exists(ban)", "ExpressionAttributeNames": {"#n": "name"}, "ExpressionAttributeValues": {":h": {"S": "{}"}, ":c": {"N": "1"}, ":z": {"S": "{}"}, ":one": {"N": "1"}, ":zero": {"N": "0"}, ":e": {"S": "-"}}}
J
P=$(aws dynamodb update-item --cli-input-json file://probe.json 2>&1 || true)
case "$P" in *ConditionalCheckFailed*) ;; *) echo "the database refused the season stamp: $P"; echo "Stopping; nothing changed. Ask Claude."; exit 1;; esac
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "75d11d3a8a489ed5e689e7ec16f450ee" ]; then echo "$F: already this code"; elif case " 4136ca5d637efc5db4b872b813c78101 7b0bea455ae8775622efe83638c66b4c 0e294288659ac27b22cd209060c9bf32 0324f5b69c84af8d3a900c0d45ddf0fb aaf4d2ef099b260bada9d135fd5adec0 " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
F=lanternhold-hof
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "b6da425fb50ee176f1e0203132d9f854" ]; then echo "$F: already this code"; elif case " b2641f3f06157e9393047758158daefd a1e28d9845cbc70bf80654d944b012e0 2a088b465ae31090c1959073afabc6cf 291d5da618981b7139c4b4ec7ef18b3d " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
F=lanternhold-heroes
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "8ebc82fc818844f51f8aba91f29863ed" ]; then echo "$F: already this code"; elif case " 4f1aa0ebd34118879ab0daa2f6562f81 " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
echo "3/4 the season function"
TAB=arn:aws:dynamodb:us-east-1:$ACC:table
POOL=$(aws lambda get-function-configuration --function-name lanternhold-hof --query Environment.Variables.POOL --output text)
if ! aws iam get-role --role-name $ROLE >/dev/null 2>&1; then
  aws iam create-role --role-name $ROLE --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name $ROLE --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  NEWROLE=1
fi
aws iam put-role-policy --role-name $ROLE --policy-name season --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"dynamodb:Scan\",\"Resource\":\"$TAB/lanternhold-heroes\"},{\"Effect\":\"Allow\",\"Action\":[\"dynamodb:Query\",\"dynamodb:GetItem\",\"dynamodb:PutItem\"],\"Resource\":\"$TAB/lanternhold-worldboss\"},{\"Effect\":\"Allow\",\"Action\":\"dynamodb:Query\",\"Resource\":\"$TAB/lanternhold-trade\"},{\"Effect\":\"Allow\",\"Action\":\"dynamodb:UpdateItem\",\"Resource\":\"$TAB/lanternhold-wallets\"},{\"Effect\":\"Allow\",\"Action\":\"cognito-idp:ListUsersInGroup\",\"Resource\":\"arn:aws:cognito-idp:us-east-1:$ACC:userpool/$POOL\"}]}"
[ -n "$NEWROLE" ] && { echo "waiting 15 s for the new role"; sleep 15; }
rm -f $SE.zip index.js && cp $SE.js index.js && zip -qj $SE.zip index.js
ENV="Variables={HEROES=lanternhold-heroes,BOSS=lanternhold-worldboss,TRADE=lanternhold-trade,WALLETS=lanternhold-wallets,POOL=$POOL}"
if aws lambda get-function --function-name $SE >/dev/null 2>&1; then
  aws lambda update-function-configuration --function-name $SE --environment "$ENV" >/dev/null; aws lambda wait function-updated --function-name $SE
  aws lambda update-function-code --function-name $SE --zip-file fileb://$SE.zip >/dev/null
else
  aws lambda create-function --function-name $SE --runtime nodejs22.x --handler index.handler --memory-size 256 --timeout 29 --role arn:aws:iam::$ACC:role/$ROLE --environment "$ENV" --zip-file fileb://$SE.zip >/dev/null
fi
aws lambda wait function-active-v2 --function-name $SE; aws lambda wait function-updated --function-name $SE
ARN=arn:aws:lambda:us-east-1:$ACC:function:$SE
INT=$(aws apigatewayv2 get-integrations --api-id $API --query "Items[?IntegrationUri=='$ARN'].IntegrationId" --output text)
[ -z "$INT" ] && INT=$(aws apigatewayv2 create-integration --api-id $API --integration-type AWS_PROXY --integration-uri $ARN --payload-format-version 2.0 --query IntegrationId --output text)
aws lambda add-permission --function-name $SE --statement-id apigw-season --action lambda:InvokeFunction --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:us-east-1:$ACC:$API/*/*/*" >/dev/null 2>&1 || true
AUTH=$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='POST /admin/grant'].AuthorizerId" --output text)
route() { [ -n "$(aws apigatewayv2 get-routes --api-id $API --query "Items[?RouteKey=='$1'].RouteId" --output text)" ] || aws apigatewayv2 create-route --api-id $API --route-key "$1" --target "integrations/$INT" "${@:2}" >/dev/null; }
route 'GET /season' --authorization-type NONE
route 'GET /admin/season' --authorization-type JWT --authorizer-id $AUTH
route 'POST /admin/season' --authorization-type JWT --authorizer-id $AUTH
echo "4/4 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
sleep 3
curl -s "$B/season" | grep -q '"run":\[{' && echo "season boards are up" || echo "season: no boards yet, tell Claude"
curl -s -o /dev/null -w "admin list %{http_code}, " "$B/admin/season"; curl -s -o /dev/null -w "save %{http_code} (401 means up and asking for sign-in)\n" "$B/save"
curl -s "$B/hof" | grep -q '"fish"' && echo "hof has the fishing boards" || echo "hof: no fishing boards yet, tell Claude"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
