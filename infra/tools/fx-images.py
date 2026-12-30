"""Rebuild the effect images inside lanternhold/fx.js from the Kenney Particle Pack (CC0, credit optional).
  git clone --depth 1 https://github.com/calinou/kenney-particle-pack /tmp/kenney
  python3 -I infra/tools/fx-images.py /tmp/kenney lanternhold/fx.js
Each image is shrunk, turned into a white shape (fx.js tints it) and saved as WebP. To use another one from the pack,
add its name and size below and run this again. Needs Pillow."""
import sys, io, os, re, json, base64
from PIL import Image, ImageChops
USE = {'slash_04': 192, 'star_07': 128, 'star_08': 192, 'circle_02': 192, 'trace_01': 96, 'trace_05': 128, 'fire_01': 160, 'fire_02': 160,
       'flame_05': 128, 'flame_06': 128, 'light_02': 192, 'smoke_05': 128, 'smoke_07': 160, 'spark_02': 192, 'scratch_01': 192, 'dirt_02': 128,
       'star_01': 96, 'circle_05': 96, 'trace_06': 96, 'muzzle_02': 160, 'magic_02': 192}
pack, out = sys.argv[1], sys.argv[2]
art, size = {}, 0
for name, px in USE.items():
    im = Image.open(os.path.join(pack, 'addons/kenney_particle_pack', name + '.png')).convert('RGBA')
    a = ImageChops.multiply(im.getchannel('A'), im.convert('RGB').convert('L')).resize((px, px), Image.LANCZOS)
    w = Image.new('L', (px, px), 255); buf = io.BytesIO()
    Image.merge('RGBA', (w, w, w, a)).save(buf, 'WEBP', quality=70, alpha_quality=70, method=6)
    size += buf.tell(); art[name] = base64.b64encode(buf.getvalue()).decode()
s = open(out).read()
s, n = re.subn(r'const ART = \{.*?\};', lambda m: 'const ART = ' + json.dumps(art, separators=(',', ':')) + ';', s, count=1, flags=re.S)
if n != 1: raise SystemExit('no "const ART = {...};" in ' + out)
open(out, 'w').write(s); print(len(art), 'images,', size, 'bytes')
