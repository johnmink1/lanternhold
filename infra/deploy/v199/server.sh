# Lanternhold v199 server (30 Dec 2026): the Ranger and the Bard, two Sigil classes at 500 Sigils each.
# Paste into AWS CloudShell BEFORE the v199 game ships. Updates lanternhold-looks, -heroes, -hof, -mail, -market and -arena.
# No new tables, routes or permissions. Players on the old version notice nothing.
# Code comes from GitHub at commit 7538b6fd5bde24c7431f53b41f0b8591808531eb and is checked by md5. EVERY live function must be a
# version this script expects BEFORE anything changes; each is backed up to ~/lhbak. Safe to run twice. Prints the undo.
# Undo only before anybody buys a class: after that the old code would refuse to publish their hero.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv199 && cd ~/lhv199 && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/7538b6fd5bde24c7431f53b41f0b8591808531eb/infra/deploy/v199/dist/
sum() { md5sum < "$1" | cut -c1-32; }
get() { curl -sf -o "new/$1" "${RAW}$1" && [ "$(sum "new/$1")" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed."; exit 1; }; }
echo "1/3 fetching the new code"
get lanternhold-looks.js eaa93c3459c48c91eaab4d7cf27fe6a6
get lanternhold-heroes.js 4f1aa0ebd34118879ab0daa2f6562f81
get lanternhold-hof.js a1e28d9845cbc70bf80654d944b012e0
get lanternhold-mail.js 8762f683aa8d62e749456ba096878a9e
get lanternhold-market.js 6fa646e7db858e017296c91350b3d6fc
get ring-index.js b548f94b724b44ee8ebd1d4019e8687c
get ring-fight.js 9315c611ca10a88bf7cd9882564c85e9
echo "2/3 checking the live code"
DO=""; UNDO=""; BAD=""
live() { curl -sf -o ~/lhbak/$1-$TS.zip "$(aws lambda get-function --function-name $1 --query Code.Location --output text)"; mkdir -p live/$1; unzip -q -o ~/lhbak/$1-$TS.zip -d live/$1; }
stop() { echo "$1: live code is not a version this script expects ($2)."; BAD=1; }
check() { live $1; L=$(sum live/$1/index.js); if [ "$L" = "$2" ]; then echo "$1: already the v199 code"; return 0; fi; case " $3 " in *" $L "*) DO="$DO $1";; *) stop $1 $L;; esac; }
check lanternhold-looks eaa93c3459c48c91eaab4d7cf27fe6a6 "6a4880af1682d847ed411b4c390eed26 452a3f6ce9b1019df17ff1c35ea66b43"
check lanternhold-heroes 4f1aa0ebd34118879ab0daa2f6562f81 "1ae7604b0ad9d200fca422ae0eaba98d"
check lanternhold-hof a1e28d9845cbc70bf80654d944b012e0 "2a088b465ae31090c1959073afabc6cf 291d5da618981b7139c4b4ec7ef18b3d"
check lanternhold-mail 8762f683aa8d62e749456ba096878a9e "0904fdf1af80472ed01324ddea8f9594 789984e85059375c4fb0ff12d41afafc"
check lanternhold-market 6fa646e7db858e017296c91350b3d6fc "fe897df0371ef3a41848d151be2e93f4 03baffeb6357043746348d6c55d56f58"
A=lanternhold-arena; live $A; L="$(sum live/$A/index.js) $(sum live/$A/fight.js)"
if [ "$L" = "b548f94b724b44ee8ebd1d4019e8687c 9315c611ca10a88bf7cd9882564c85e9" ]; then echo "$A: already the v199 code"; elif [ "$L" = "06b039c12326130932d1a6ded3559e22 f45a966c13f2face48be83c930c98422" ]; then DO="$DO $A"; else stop $A "$L"; fi
[ -z "$BAD" ] || { echo "Stopping; nothing changed. Send Claude everything above."; exit 1; }
echo "3/3 updating code"
for F in $DO; do
  rm -rf zip && mkdir zip
  if [ $F = $A ]; then cp new/ring-index.js zip/index.js; cp new/ring-fight.js zip/fight.js; else cp new/$F.js zip/index.js; fi
  rm -f $F.zip; (cd zip && zip -q ../$F.zip *.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
aws lambda invoke --function-name $A --cli-binary-format raw-in-base64-out --payload '{"routeKey":"GET /arena","requestContext":{"authorizer":{"jwt":{"claims":{}}}}}' out.json --query FunctionError --output text
head -c 200 out.json; echo; echo "(None and a 401 above mean the Ring runs)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo:$UNDO"
