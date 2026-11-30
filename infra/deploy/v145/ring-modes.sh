# Lanternhold v145 Ember Ring split (John, 29 Nov 2026: Hardcore heroes showed up in the Normal Ring).
# Paste into AWS CloudShell (us-east-1). Needs John's go. Changes lanternhold-arena only, no settings or permissions:
#   Normal and Hardcore heroes get separate Rings: foes, team foes, top lists, ranks and counts show only your own
#   mode; a fight against a hero of the other mode is refused; Hardcore season standings are saved apart (season#hc#).
# Code comes from GitHub at commit 6ce36fe and is checked by md5. The live function must be the v143 code, or it
# stops with nothing changed. Backs up to ~/lhbak and prints the undo command. Safe to run twice.
set -e
F=lanternhold-arena; TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv145r && cd ~/lhv145r
NEW=302a5dfac7723dfd397a21fe2cbaa75a; OLD=caeeaffdd2b05906a46cc9f080d0b8c1
curl -sf -o new.js "https://raw.githubusercontent.com/johnmink1/lanternhold/6ce36fe2b54bdc31b1ec26745d6238e2248965c1/infra/deploy/v145/dist/lanternhold-arena.js" && [ "$(md5sum < new.js | cut -c1-32)" = "$NEW" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live && mkdir live && unzip -q -o ~/lhbak/$F-$TS.zip -d live
LIVE=$(md5sum < live/index.js | cut -c1-32)
[ "$LIVE" = "$NEW" ] && { echo "$F: already v145, nothing to do"; exit 0; }
[ "$LIVE" = "$OLD" ] || { echo "$F: live code is not the v143 code this script expects. Stopping; nothing changed. Ask Claude."; exit 1; }
echo "backup: ~/lhbak/$F-$TS.zip"
rm -f $F.zip index.js && cp new.js index.js && zip -qj $F.zip index.js
aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
aws lambda wait function-updated --function-name $F
curl -s -o /dev/null -w "arena %{http_code} (401 means up and asking for sign-in)\n" "https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com/arena?hc=1"
echo "done. Undo: aws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
