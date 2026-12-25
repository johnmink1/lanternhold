"""Builds infra/deploy/v184/server.sh and the bundles it deploys (infra/deploy/v184/dist/*.js).
Usage: COMMIT=<sha of the commit holding dist/> ESBUILD='npx --yes esbuild' python3 infra/deploy/v184/build.py
Run once to make dist/, commit it, then run again with COMMIT set to that commit and commit the script."""
import hashlib, os, subprocess, shlex
here = os.path.dirname(os.path.abspath(__file__)); infra = os.path.join(here, '..', '..')
esb = shlex.split(os.environ.get('ESBUILD', 'esbuild')); commit = os.environ.get('COMMIT', 'COMMIT')
# function: (source, md5 of the live code this script replaces)
FN = {
  'lanternhold-profile': ('lambda/profile.js', 'dc726ea6e6d8dd0bbee3ddb43c3d3ba5'),  # the v142 Hardcore bundle (v183/titles.sh gives the same code as this script)
  'lanternhold-heroes':  ('lambda/heroes.js',  '777e91a8b809ba5fd72819d90fb36554'),  # the v156 bundle, the last one deployed
}
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
rows = []
for fn, (src, live) in FN.items():
    code = subprocess.check_output(esb + [os.path.join(infra, src), '--bundle', '--minify', '--platform=node', '--format=cjs', '--external:@aws-sdk/*', '--log-level=warning'])
    open(os.path.join(here, 'dist', fn + '.js'), 'wb').write(code)
    rows.append((fn, hashlib.md5(code).hexdigest(), live, len(code)))
raw = 'https://raw.githubusercontent.com/johnmink1/lanternhold/' + commit + '/infra/deploy/v184/dist/'
names = ' '.join(r[0] for r in rows)
out = ['''# Lanternhold v183 + v184 server (John, 25 Dec 2026). Paste into AWS CloudShell, before or after the v184 game ships.
# Run this INSTEAD of infra/deploy/v183/titles.sh (or after it: both work).
#   1. Titles: other players can see the title you earned (lanternhold-profile).
#   2. Player profiles: GET /heroes answers one hero by name or id, so the leaderboards can open a profile. Parts a
#      player hides never leave the server (lanternhold-heroes).
# No new tables, routes or permissions.
# Code comes from GitHub at commit ''' + commit + ''' and is checked by md5. The live functions must be exactly
# the last deployed version (or already this one) BEFORE anything changes; they are backed up to ~/lhbak. Safe to run twice.
# Prints the undo command at the end.
set -e
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
TS=$(date -u +%Y%m%d%H%M%S); mkdir -p ~/lhbak ~/lhv184 && cd ~/lhv184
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
if [ "$L" = "''' + md5 + '''" ]; then echo "$F: already up to date"; elif [ "$L" = "''' + live + '''" ]; then DO="$DO $F"; else echo "$F: live code is not the version this script expects ($L). Stopping; nothing changed. Ask Claude."; exit 1; fi''')
out.append('''echo "3/3 updating code"
for F in $DO; do
  rm -f $F.zip index.js && cp $F.js index.js && zip -qj $F.zip index.js
  aws lambda update-function-code --function-name $F --zip-file fileb://$F.zip >/dev/null
  aws lambda wait function-updated --function-name $F
  UNDO="$UNDO\\naws lambda update-function-code --function-name $F --zip-file fileb://$HOME/lhbak/$F-$TS.zip"
  echo "updated $F"
done
B=https://nyu3u8gc73.execute-api.us-east-1.amazonaws.com
for p in profile heroes; do curl -s -o /dev/null -w "$p %{http_code}\\n" "$B/$p"; done
echo "(401 means up and asking for sign-in)"
echo -e "done. Backup in ~/lhbak (*-$TS.*). Undo:$UNDO"''')
open(os.path.join(here, 'server.sh'), 'w').write('\n'.join(out) + '\n')
for fn, md5, live, n in rows: print(fn, n, 'bytes', md5)
