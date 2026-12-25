# Lanternhold v183 + v184 server (John, 25 Dec 2026). Paste into AWS CloudShell, before or after the v184 game ships.
# Run this INSTEAD of infra/deploy/v183/titles.sh (or after it: both work).
#   1. Titles: other players can see the title you earned (lanternhold-profile).
#   2. Player profiles: GET /heroes answers one hero by name or id, so the leaderboards can open a profile. Parts a
#      player hides never leave the server (lanternhold-heroes).
# No new tables, routes or permissions.
# Code comes from GitHub at commit ab2d1b6166269b9594412b5fd507e5ba7182b489 and is checked by md5. The live functions must be exactly
# the last deployed version (or already this one) BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv184 && cd ~/lhv184
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/ab2d1b6166269b9594412b5fd507e5ba7182b489/infra/deploy/v184/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-profile.js "${RAW}lanternhold-profile.js" && [ "$(md5sum < lanternhold-profile.js | cut -c1-32)" = "8fb0905b7a9e98a4cb571fedc0707b56" ] || { echo "lanternhold-profile: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-heroes.js "${RAW}lanternhold-heroes.js" && [ "$(md5sum < lanternhold-heroes.js | cut -c1-32)" = "1ae7604b0ad9d200fca422ae0eaba98d" ] || { echo "lanternhold-heroes: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-profile
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "8fb0905b7a9e98a4cb571fedc0707b56" ]; then echo "$F: already up to date"; elif [ "$L" = "dc726ea6e6d8dd0bbee3ddb43c3d3ba5" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
F=lanternhold-heroes
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "1ae7604b0ad9d200fca422ae0eaba98d" ]; then echo "$F: already up to date"; elif [ "$L" = "777e91a8b809ba5fd72819d90fb36554" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for p in profile heroes; do curl -s -o /dev/null -w "$p %{http_code}\n" "$B/$p"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
