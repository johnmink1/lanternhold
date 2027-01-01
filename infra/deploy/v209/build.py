"""Builds infra/deploy/v209/server.sh and the bundles it deploys (infra/deploy/v209/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v209/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code this script replaces)
FN = {
  'lanternhold-save': ('lambda/save.js', '7b0bea455ae8775622efe83638c66b4c 0e294288659ac27b22cd209060c9bf32 0324f5b69c84af8d3a900c0d45ddf0fb aaf4d2ef099b260bada9d135fd5adec0'),  # the first v209 script, v206, v193 or the #201 build
  'lanternhold-hof':  ('lambda/hof.js',  'b2641f3f06157e9393047758158daefd a1e28d9845cbc70bf80654d944b012e0 2a088b465ae31090c1959073afabc6cf 291d5da618981b7139c4b4ec7ef18b3d'),  # the first v209 script, v199, or the ones it replaced
  'lanternhold-heroes': ('lambda/heroes.js', '4f1aa0ebd34118879ab0daa2f6562f81'),  # v199: the walking pet in the chat pop-up
}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/v209/dist/'
names = ' '.join(r[0] for r in rows)
out = ['''# Lanternhold v209 (1 Jan 2027): fishing boards, Marlow's Cup (the monthly fishing contest, 15th to 21st, UTC), and the walking
# pet in the window behind a name in chat (lanternhold-heroes).
# Paste into AWS CloudShell, before the 15th. lanternhold-save copies each hero's fishing records and Cup entry to the public
# hero row, lanternhold-hof ranks them. No new tables, routes or permissions. Contains v193/ranks.sh and v206/server.sh.
# Works before or after the v209 game goes live. Third version: the fish of the weather and boat waters, and heroes.
# It can be run whether or not an earlier one (commits c7d80c8, 3adaf04) was.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. The live functions must be
# versions this script expects (or already these) BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv209 && cd ~/lhv209
RAW=''' + raw + '''
echo "1/3 fetching the new code"''']
for fn, md5, live, n in rows:
    out.append('curl -sf -o ' + fn + '.js "${RAW}' + fn + '.js" && [ "$(md5sum < ' + fn + '.js | cut -c1-32)" = "' + md5 + '" ] || { echo "' + fn + ': download failed or changed. Stopping; nothing changed."; exit 1; }')
out.append('echo "2/3 checking the live code"\nDO=""\nUNDO=""')
for fn, md5, live, n in rows:
    out.append('''F=''' + fn + '''
curl -s -o ~/lhbak/$F-$TS.zip "$(aws lambda get-function --function-name $F --query Code.Location --output text)"
rm -rf live-$F && mkdir live-$F && unzip -q -o ~/lhbak/$F-$TS.zip -d live-$F
L=$(md5sum < live-$F/index.js | cut -c1-32)
if [ "$L" = "''' + md5 + '''" ]; then echo "$F: already the v209 code"; elif case " ''' + live + ''' " in *" $L "*) true;; *) false;; esac; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi''')
out.append('''echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
curl -s -o /dev/null -w "save %{http_code}\\n" "$B/save"
curl -s "$B/hof" | grep -q '"fish"' && echo "hof has the fishing boards" || echo "hof: no fishing boards yet, tell Claude"
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"''')
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
