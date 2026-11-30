# Lanternhold v148 one slot live per account (John, 30 Nov 2026). Paste into AWS CloudShell (us-east-1). Needs John's go.
# Updates lanternhold-save only, no settings or permissions:
#   a save from the slot (Normal or Hardcore) that did not open last is refused with 'moved', so that device shows
#   Play here; GET /save?peek=1 also says which slot is live. Also carries the v147 save-check change (early NP+
#   runs jumping to floor 151 are not held).
# Ship it WITH or BEFORE the v148 game. Older games keep working (they claim on open and pause on 'moved').
# Code comes from GitHub at commit 70c9efa and is checked by md5. Stops with nothing changed if the live code is not a
# Hardcore-era save function. Backs up to ~/lhbak and prints the undo command. Safe to run twice.
set -e
F=lanternhold-save; TS=$(date -u +%Y%m%d%H%M); mkdir -p ~/lhbak ~/lhv148s && cd ~/lhv148s
NEW=81d258aad941faaa082bf46f11b72af6
curl -sf -o new.js "https://raw.githubusercontent.com/johnmink1/lanternhold/70c9efa6318ca6d953a8336b52133168cf244b55/infra/deploy/v148/dist/lanternhold-save.js" && [ "$(md5sum < new.js | cut -c1-32)" = "$NEW" ] || { echo "download failed or changed. Stopping; nothing changed."; exit 1; }
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live && mkdir live && unzip -q -o ~/lhbak/$F-$TS.zip -d live
[ "$(md5sum < live/index.js | cut -c1-32)" = "$NEW" ] && { echo "$F: already v148, nothing to do"; exit 0; }
for s in hcslot moved snap#; do grep -qF -- "$s" live/index.js || { echo "$F: live code is not the version this script expects (no '$s'). Stopping; nothing changed. Ask Claude."; exit 1; }; done
grep -qF "ls = :ls" live/index.js && { echo "$F: live code already has a live-slot rule from another build. Stopping; nothing changed. Ask Claude."; exit 1; }
echo "backup: ~/lhbak/$F-$TS.zip"
rm -f $F.zip index.js && cp new.js index.js && zip -qj $F.zip index.js
aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
aws lambda wait function-updated --function-name $F
curl -s -o /dev/null -w "save %{http_code} (401 means up and asking for sign-in)\n" "https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com/save"
echo "done. Undo: aws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
