# Lanternhold v209 (1 Jan 2027): fishing boards, Marlow's Cup (the monthly fishing contest, 15th to 21st, UTC), and the walking
# pet in the window behind a name in chat (lanternhold-heroes).
# Paste into AWS CloudShell, before the 15th. lanternhold-save copies each hero's fishing records and Cup entry to the public
# hero row, lanternhold-hof ranks them. No new tables, routes or permissions. Contains v193/ranks.sh and v206/server.sh.
# Works before or after the v209 game goes live. Third version: the fish of the weather and boat waters, and heroes.
# It can be run whether or not an earlier one (commits c7d80c8, 3adaf04) was.
# Code comes from GitHub at commit 043ec6f6ad6056a2b9aaa0d5d13ff20299996e47 and is checked by md5. The live functions must be
# versions this script expects (or already these) BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv209 && cd ~/lhv209
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/043ec6f6ad6056a2b9aaa0d5d13ff20299996e47/infra/deploy/v209/dist/
echo "1/3 fetching the new code"
curl -sf -o lanternhold-save.js "${RAW}lanternhold-save.js" && [ "$(md5sum < lanternhold-save.js | cut -c1-32)" = "4136ca5d637efc5db4b872b813c78101" ] || { echo "lanternhold-save: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-hof.js "${RAW}lanternhold-hof.js" && [ "$(md5sum < lanternhold-hof.js | cut -c1-32)" = "b6da425fb50ee176f1e0203132d9f854" ] || { echo "lanternhold-hof: download failed or changed. Stopping; nothing changed."; exit 1; }
curl -sf -o lanternhold-heroes.js "${RAW}lanternhold-heroes.js" && [ "$(md5sum < lanternhold-heroes.js | cut -c1-32)" = "8ebc82fc818844f51f8aba91f29863ed" ] || { echo "lanternhold-heroes: download failed or changed. Stopping; nothing changed."; exit 1; }
echo "2/3 checking the live code"
DO=""
UNDO=""
F=lanternhold-save
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "4136ca5d637efc5db4b872b813c78101" ]; then echo "$F: already the v209 code"; elif case " 7b0bea455ae8775622efe83638c66b4c 0e294288659ac27b22cd209060c9bf32 0324f5b69c84af8d3a900c0d45ddf0fb aaf4d2ef099b260bada9d135fd5adec0 " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
F=lanternhold-hof
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "b6da425fb50ee176f1e0203132d9f854" ]; then echo "$F: already the v209 code"; elif case " b2641f3f06157e9393047758158daefd a1e28d9845cbc70bf80654d944b012e0 2a088b465ae31090c1959073afabc6cf 291d5da618981b7139c4b4ec7ef18b3d " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
F=lanternhold-heroes
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "8ebc82fc818844f51f8aba91f29863ed" ]; then echo "$F: already the v209 code"; elif case " 4f1aa0ebd34118879ab0daa2f6562f81 " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi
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
curl -s "$B/hof" | grep -q '"fish"' && echo "hof has the fishing boards" || echo "hof: no fishing boards yet, tell Claude"
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"
