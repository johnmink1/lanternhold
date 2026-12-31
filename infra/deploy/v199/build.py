"""Builds infra/deploy/v199/server.sh and the bundles it deploys (infra/deploy/v199/dist/*).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v199/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex, shutil
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..'); dist = os.path.join(here, 'dist')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5s of live code this script may replace). Sources: the last deploy script of each.
FN = {
  'lanternhold-looks':  ('lambda/looks.js',  ['6a4880af1682d847ed411b4c390eed26', '452a3f6ce9b1019df17ff1c35ea66b43']),  # v195, v139
  'lanternhold-heroes': ('lambda/heroes.js', ['1ae7604b0ad9d200fca422ae0eaba98d']),  # v184
  'lanternhold-hof':    ('lambda/hof.js',    ['2a088b465ae31090c1959073afabc6cf', '291d5da618981b7139c4b4ec7ef18b3d']),  # v165, v165 first build (live 30 Dec 2026)
  'lanternhold-mail':   ('lambda/mail.js',   ['0904fdf1af80472ed01324ddea8f9594', '789984e85059375c4fb0ff12d41afafc']),  # v143, main before v199
  'lanternhold-market': ('lambda/market.js', ['fe897df0371ef3a41848d151be2e93f4', '03baffeb6357043746348d6c55d56f58']),  # v143, main before v199
}
RING = {'index.js': '06b039c12326130932d1a6ded3559e22', 'fight.js': 'f45a966c13f2face48be83c930c98422'}  # v185
os.makedirs(dist, exist_ok=True); md5 = lambda b: hashlib.md5(b).hexdigest(); rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(dist, fn + '.js'), 'wb').write(code); rows.append((fn, md5(code), live))
ring = {}
for f in RING: shutil.copy(os.path.join(infra, 'ring', f), os.path.join(dist, 'ring-' + f)); ring[f] = md5(open(os.path.join(dist, 'ring-' + f), 'rb').read())
names = [(fn + '.js', m) for fn, m, _ in rows] + [('ring-' + f, m) for f, m in ring.items()]
o = ['''# Lanternhold v199 server (30 Dec 2026): the Ranger and the Bard, two Sigil classes at 500 Sigils each.
# Paste into AWS CloudShell BEFORE the v199 game ships. Updates lanternhold-looks, -heroes, -hof, -mail, -market and -arena.
# No new tables, routes or permissions. Players on the old version notice nothing.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. EVERY live function must be a
# version this script expects BEFORE anything changes; each is backed up to ~/lhbak. Safe to run twice. Prints the undo.
# Undo only before anybody buys a class: after that the old code would refuse to publish their hero.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv199 && cd ~/lhv199 && rm -rf new live && mkdir new live
RAW=https://raw.githubusercontent.com/johnmink1/lanternhold/''' + commit + '''/infra/deploy/v199/dist/
sum() { md5sum < "$1" | cut -c1-32; }
get() { curl -sf -o "new/$1" "${RAW}$1" && [ "$(sum "new/$1")" = "$2" ] || { echo "$1: download failed or changed. Stopping; nothing changed."; exit 1; }; }
echo "1/3 fetching the new code"''']
o += ['get %s %s' % x for x in names]
o.append('''echo "2/3 checking the live code"
DO=""; UNDO=""; BAD=""
live() { curl -sf -o ~/lhbak/$1-$TS.zip "$(aws lambda get-function --function-name $1 --query Code.Location --output text)"; mkdir -p live/$1; unzip -q -o ~/lhbak/$1-$TS.zip -d live/$1; }
stop() { echo "$1: live code is not a version this script expects ($2)."; BAD=1; }
check() { live $1; L=$(sum live/$1/index.js); if [ "$L" = "$2" ]; then echo "$1: already the v199 code"; return 0; fi; case " $3 " in *" $L "*) DO="$DO $1";; *) stop $1 $L;; esac; }''')
o += ['check %s %s "%s"' % (fn, m, ' '.join(l)) for fn, m, l in rows]
o.append('''A=lanternhold-arena; live $A; L="$(sum live/$A/index.js) $(sum live/$A/fight.js)"
if [ "$L" = "%s %s" ]; then echo "$A: already the v199 code"; elif [ "$L" = "%s %s" ]; then DO="$DO $A"; else stop $A "$L"; fi
[ -z "$BAD" ] || { echo "Stopping; nothing changed. Send Claude everything above."; exit 1; }
echo "3/3 updating code"
for F in $DO; do
  rm -rf zip && mkdir zip
  if [ $F = $A ]; then cp new/ring-index.js zip/index.js; cp new/ring-fight.js zip/fight.js; else cp new/$F.js zip/index.js; fi
  rm -f $F.zip; (cd zip && zip -q ../$F.zip *.js)
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --region us-east-1 --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
aws lambda invoke --function-name $A --cli-binary-format raw-in-base64-out --payload '{"routeKey":"GET /arena","requestContext":{"authorizer":{"jwt":{"claims":{}}}}}' out.json --query FunctionError --output text
head -c 200 out.json; echo; echo "(None and a 401 above mean the Ring runs)"
echo -e "done. Backups in ~/lhbak (*-$TS.zip). Undo:$UNDO"''' % (ring['index.js'], ring['fight.js'], RING['index.js'], RING['fight.js']))
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(o) + '\n')
for x in names: print(*x)
