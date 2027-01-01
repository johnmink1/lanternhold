"""Stamp a new build id into index.html (cache-busting ?v= on assets, window.LH_BUILD) and version.json.
Run before each release: python3 lanternhold/stamp.py. Open games reload by themselves once every file of the new build is live."""
import os, re, json, sys, time
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
import paper
build = time.strftime('%Y%m%d%H%M', time.gmtime())
p = os.path.join(here, 'index.html'); s = open(p).read()
for js in ('core', 'ui'):  # a merge that keeps both sides of a build-stamp conflict loads the game twice
    n = len(re.findall(r'src="' + js + r'\.js[?"]', s))
    if n != 1: raise SystemExit('index.html loads ' + js + '.js ' + str(n) + ' times, it must be once: fix the merge')
paper.build()  # paper.css, the parchment side of style.css
for c in ('style', 'paper', 'page'): s = re.sub(r'(href="' + c + r'\.css)(\?v=\w+)?"', r'\1?v=' + build + '"', s)
for js in ('core', 'sprites', 'vector', 'holdart', 'townmap', 'herocard', 'fishart', 'fx', 'look', 'rig', 'beast', 'stage', 'delve', 'delveui', 'ui', 'music', 'intro'):
    s = re.sub(r'(src="' + js + r'\.js)(\?v=\w+)?"', r'\1?v=' + build + '"', s)
# head.js and config.js replace the old inline scripts (Discord's Activity frame forbids inline scripts, 1 Jan 2027).
# head.js loads discord/sdk.js and discord/boot.js with its own ?v=, and config.js holds window.LH_BUILD.
for js in ('head', 'config', 'discord/sdk', 'discord/boot'):
    s = re.sub(r'(src="' + js + r'\.js)(\?v=\w+)?"', r'\1?v=' + build + '"', s)
if re.search(r'<script>(?!\s*$)', s): raise SystemExit('index.html has an inline <script>: Discord blocks those, move it into head.js or config.js')
cp = os.path.join(here, 'config.js'); c = open(cp).read()
if 'window.LH_BUILD' not in c: raise SystemExit('config.js lost window.LH_BUILD')
open(cp, 'w').write(re.sub(r'window\.LH_BUILD = "\w*";', 'window.LH_BUILD = "' + build + '";', c))
# A build marker at the top of every file lets open games check that the web host is handing out the
# new files (its cache ignores query strings and keeps each file up to 10 minutes) before they reload.
mark = re.compile(r'^(<!-- lh-build \w+ -->|/\* lh-build \w+ \*/)\n', re.M)
s = mark.sub('', s); s = s.replace('<!doctype html>\n', '<!doctype html>\n<!-- lh-build ' + build + ' -->\n', 1)
open(p, 'w').write(s)
for f in ('head.js', 'config.js', 'core.js', 'sprites.js', 'vector.js', 'holdart.js', 'townmap.js', 'herocard.js', 'fishart.js', 'fx.js', 'look.js', 'rig.js', 'beast.js', 'stage.js', 'delve.js', 'delveui.js', 'ui.js', 'music.js', 'intro.js', 'style.css', 'paper.css', 'page.css'):
    fp = os.path.join(here, f); t = mark.sub('', open(fp).read())
    open(fp, 'w').write('/* lh-build ' + build + ' */\n' + t)
json.dump({'build': build}, open(os.path.join(here, 'version.json'), 'w'))
print('build', build)
