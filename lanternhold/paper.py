"""Writes paper.css, the parchment side of style.css (v207). stamp.py runs it, so nobody edits paper.css by hand.

style.css stays written for dark panels. For every color in it this makes a twin that reads on parchment, as
light-dark(ink on parchment, the color in style.css). Which side shows is decided by `color-scheme` on the element:
page.css sets `light` on parchment (panels, windows) and `dark` on what stays dark inside them (buttons, item tiles,
scenes). A browser too old for these colors skips paper.css and page.css and keeps the dark panels."""
import os, re, colorsys
here = os.path.dirname(os.path.abspath(__file__))
PAPER = (214, 193, 147)  # a little darker than paper/parch.webp on average, so ink measured against it reads on all of it
COL = re.compile(r'#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\([^()]*\)|(?<![\w-])(?:white|black)(?![\w-])')
TEXTVARS = {'text', 'muted', 'dim', 'gold', 'gold2', 'ember', 'good', 'bad', 'sky', 'violet', 'glow'}
BGVARS = {'bg', 'bg2', 'bg3', 'panel', 'panel2', 'dark', 'stone', 'lit'}
LINEVARS = {'line', 'line2', 'bronze', 'bronze2'}
FAMILY = re.compile(r'^(color|background(-\w+)*|border(-(top|right|bottom|left|color|style|width))*|outline(-\w+)?|fill|stroke|box-shadow|text-shadow|accent-color|caret-color|text-decoration-color)$')


def parse(c):
    c = c.strip().lower()
    if c in ('white', 'black'): return ((255,) * 3 if c == 'white' else (0,) * 3) + (1.0,)
    if c[0] == '#':
        h = c[1:]
        if len(h) < 6: h = ''.join(x * 2 for x in h)
        return int(h[:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
    p = [x for x in re.split(r'[\s,/]+', c[c.index('(') + 1:-1]) if x]
    try: v = [float(x[:-1]) / 100 if x.endswith('%') else float(x) for x in p]
    except ValueError: return None
    return (int(v[0]), int(v[1]), int(v[2]), v[3] if len(v) > 3 else 1.0)


def show(r, g, b, a=1.0): return '#%02x%02x%02x' % (r, g, b) if a >= .995 else 'rgba(%d,%d,%d,%.3g)' % (r, g, b, a)
def lum(c): return sum(k * ((v / 255 / 12.92) if v / 255 <= .03928 else ((v / 255 + .055) / 1.055) ** 2.4) for k, v in zip((.2126, .7152, .0722), c[:3]))
def con(a, b): x, y = sorted((lum(a), lum(b)), reverse=True); return (x + .05) / (y + .05)
def hls(c): return colorsys.rgb_to_hls(*(v / 255 for v in c[:3]))
def rgb(h, l, s): return tuple(round(v * 255) for v in colorsys.hls_to_rgb(h, l, s))


def ink(c, want=None):
    """A light text color as ink: the same hue, dark enough to read. Cream and gold turn brown, not olive."""
    L = lum(c)
    if L < .13: return None
    h, l, s = hls(c); d = h * 360
    if 34 < d < 66 or s < .12 or max(c[:3]) - min(c[:3]) < 34: h = 28 / 360; s = max(s, .45) if s > .12 else .3
    want = want or (8 if L > .62 else 6 if L > .33 else 5)
    s = min(s, .8); l = .5
    while l > .05 and con(rgb(h, l, s), PAPER) < want: l -= .01
    return rgb(h, l, s) + (c[3],)


def ground(c):
    h, l, s = hls(c); d = h * 360; a = c[3]; L = lum(c)
    if .6 <= a < .995 and L < .06: return ground(c[:3] + (1.0,))[:3] + (a,)  # a nearly solid card
    if a < .995:
        if L < .06: return (96, 58, 20, round(a * .32, 3))
        return (96, 58, 20, round(a, 3)) if L > .5 and a <= .16 else None
    if l > .42 or (s > .42 and l > .3): return None  # brass, badges and bars keep their color
    warm = s < .22 or (14 <= d <= 50)
    base = (205, 180, 128) if L < .006 else (222, 201, 154) if L < .0125 else (238, 224, 188) if L < .05 else (224, 196, 138)
    if warm: return base + (1.0,)
    t = rgb(h, .5, .6); return tuple(round(b * .9 + x * .1) for b, x in zip(base, t)) + (1.0,)


def line(c):
    h, l, s = hls(c); a = c[3]; L = lum(c)
    if a < .995: return (96, 58, 20, round(min(1, a * 1.6), 3)) if L < .06 or L > .5 else None
    if L < .045: return (176, 143, 88, 1.0)
    return ink(c, 3) if L > .3 else None


def shade(c): return (70, 40, 10, round(c[3] * .4, 3)) if lum(c) < .06 else None
def clear(c): return (0, 0, 0, 0)


def twin(prop, val, keeptext=False):
    if 'light-dark(' in val: return val
    text = prop in ('color', 'fill', 'stroke', 'caret-color', 'text-decoration-color')
    f = clear if prop == 'text-shadow' else shade if prop == 'box-shadow' else ink if text else line if prop.startswith(('border', 'outline')) else ground
    if prop == 'color' and keeptext: return val
    parts = re.split(r'(url\((?:"[^"]*"|\'[^\']*\'|[^)]*)\))', val); out = []
    for s in parts:
        if s.startswith('url('): out.append(s); continue
        def one(m):
            c = parse(m.group(0))
            if not c or c[3] == 0: return m.group(0)
            n = f(c)
            return m.group(0) if n is None else 'light-dark(' + show(*n) + ',' + m.group(0) + ')'
        s = COL.sub(one, s)
        if text:  # colors handed over by the game: rarity, class, region, side
            s = re.sub(r'(?<![\w-])var\(--(\w+)(?:,(?:[^()]|\([^()]*\))*)?\)', lambda m: m.group(0) if m.group(1) in TEXTVARS | BGVARS | LINEVARS else 'light-dark(oklch(from ' + m.group(0) + ' .4 c h),' + m.group(0) + ')', s)
        elif prop.startswith('background'):  # a bar or button painted gold stays gold
            s = re.sub(r'var\(--(\w+)\)', lambda m: ROOT[m.group(1)] if m.group(1) in TEXTVARS and m.group(1) in ROOT else m.group(0), s)
        out.append(s)
    return ''.join(out)


def decls(body):
    out, d, q, cur = [], 0, '', ''
    for ch in body:
        if q: q = '' if ch == q else q
        elif ch in '"\'': q = ch
        elif ch == '(': d += 1
        elif ch == ')': d -= 1
        elif ch == ';' and not d: out.append(cur); cur = ''; continue
        cur += ch
    out.append(cur)
    return [(p.strip().lower() if not p.strip().startswith('--') else p.strip(), v.strip()) for p, _, v in (x.partition(':') for x in out) if v.strip()]


def blocks(css):
    i, n, start = 0, len(css), 0
    while i < n:
        ch = css[i]
        if ch in '"\'':
            i = css.index(ch, i + 1) + 1; continue
        if ch == ';': start = i + 1
        if ch == '{':
            head = css[start:i].strip(); d = 1; j = i + 1
            while d:
                c = css[j]
                if c in '"\'': j = css.index(c, j + 1)
                elif c == '{': d += 1
                elif c == '}': d -= 1
                j += 1
            yield head, css[i + 1:j - 1]; i = start = j; continue
        i += 1


def solid(val):
    """What a rule paints behind its own text: 'stay' when that stays dark or bright on parchment too."""
    cs = [c for c in map(parse, COL.findall(val)) if c and c[3] > .8]
    return bool(cs) and all(ground(c) is None for c in cs) and sum(lum(c) for c in cs) / len(cs) < .4


def rule(head, body):
    ds = decls(body); out = []; hit = False
    if head.startswith(('@font-face',)): return ''
    stay = any(p in ('background', 'background-color') and solid(v) for p, v in ds)
    for p, v in ds:
        if p.startswith('--'):
            k = p[2:]
            if head == ':root' and k in TEXTVARS | BGVARS | LINEVARS:
                out.append(p + ':' + twin('color' if k in TEXTVARS else 'background' if k in BGVARS else 'border', v)); hit = True
            continue
        if not FAMILY.match(p): continue
        t = twin(p, v, stay); hit = hit or t != v; out.append(p + ':' + t)
    return head + '{' + ';'.join(out) + '}' if out else ''


def walk(css):
    out = []
    for head, body in blocks(css):
        if head.startswith('@keyframes'):
            inner = [h + '{' + ';'.join(p + ':' + (v if p.startswith('--') else twin(p, v)) for p, v in decls(b)) + '}' for h, b in blocks(body)]
            if any('light-dark(' in x for x in inner): out.append(head + '{' + ''.join(inner) + '}')
        elif head.startswith('@font-face'): continue
        elif head.startswith('@'):
            inner = walk(body)
            if inner: out.append(head + '{' + '\n'.join(inner) + '}')
        else:
            r = rule(head, body)
            if r: out.append(r)
    return out


ROOT = {}
def build():
    css = re.sub(r'/\*.*?\*/', '', open(os.path.join(here, 'style.css')).read(), flags=re.S)
    for head, body in blocks(css):
        if head == ':root':
            for p, v in decls(body): ROOT[p[2:]] = v
    out = '/* Made by paper.py from style.css: do not edit. */\n@supports (color:light-dark(#000,#fff)) and (color:oklch(from #000 .4 c h)){\n' + '\n'.join(walk(css)) + '\n}\n'
    open(os.path.join(here, 'paper.css'), 'w').write(out)
    return len(out)


if __name__ == '__main__': print('paper.css', build(), 'bytes')
