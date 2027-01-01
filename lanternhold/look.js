/* lh-build 202701011306 */
/* Fight motion, light on the walls and fog (v202, John 30 Dec 2026: "all 3").
   Display only: nothing in this file reads or changes the save, damage or timing. No library and no pictures: the bumps come
   from the room drawing in ui.js, the smoke puffs from fx.js. HANDOFF v202 says how to add a move or give a region its air.
   Sizes and places are in the arena's 240-wide space. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const out3 = k => 1 - Math.pow(1 - k, 3), in3 = k => k * k * k, io = k => k * k * (3 - 2 * k), flat = k => k;
  const LK = {
    motion: true, light: true, fog: true, heroes: true, stage: true, // the Settings switches (heroes: rig.js and beast.js)
    lightQ: 1, noLight: false, noFog: false, // lowered by itself on a slow device, for this visit
    get lit() { return LK.light && !LK.noLight && !gone; }, get foggy() { return LK.fog && !LK.noFog; },
    noStage: false, get staged() { return LK.stage && !LK.noStage; }, // the rooms' moving parts (stage.js)
    // how hard the room rocks right now, -1 to 1, just after a slam
    jolt: () => gust < 2 ? Math.exp(-gust * 2.6) * Math.sin(gust * 11) : 0,
    // Settings was changed: give whatever was paused another try.
    retry() { LK.lightQ = 1; LK.noLight = LK.noFog = LK.noStage = false; slow = -3; if (root.LHRig) root.LHRig.tired = 0; },
  };

  // ---------- 1. motion ----------
  // A move is a list of [seconds from the hit, x, y, lean, wide, tall, easing]. The pose slides from line to line, around the feet.
  // Heroes move right to attack, monsters left.
  const MOVES = {
    strike: [[-0.34, 0, 0, 0, 1, 1], [-0.12, -8, 1, -0.2, 1.08, 0.88, out3], [0, 34, -5, 0.3, 1.12, 0.95, in3], [0.09, 36, 0, 0.2, 1.1, 0.92, out3], [0.24, 14, -9, -0.06, 0.96, 1.05, io], [0.38, 0, 0, 0, 1.08, 0.9, io], [0.5, 0, 0, 0, 1, 1, out3]],
    bash: [[-0.34, 0, 0, 0, 1, 1], [-0.12, -7, 1, -0.16, 1.1, 0.86, out3], [0, 35, -3, 0.24, 1.14, 0.94, in3], [0.12, 36, 0, 0.16, 1.12, 0.9, out3], [0.44, 0, 0, 0, 1.04, 0.96, io], [0.54, 0, 0, 0, 1, 1, out3]],
    cast: [[-0.34, 0, 0, 0, 1, 1], [-0.1, -4, -3, -0.17, 0.93, 1.1, out3], [0, 7, 0, 0.2, 1.08, 0.94, in3], [0.12, 6, 0, 0.14, 1.05, 0.96, out3], [0.4, 0, 0, 0, 1, 1, io]],
    ability: [[-0.3, 0, 0, 0, 1, 1], [0, 0, -7, 0, 0.93, 1.1, out3], [0.4, 0, -6, 0, 0.95, 1.07, io], [0.58, 0, 0, 0, 1.1, 0.88, in3], [0.72, 0, 0, 0, 1, 1, out3]],
    hurt: [[0, 0, 0, 0, 1, 1], [0.07, -6, -1, -0.22, 0.94, 1.04, out3], [0.2, -5, 0, -0.12, 1.06, 0.93, io], [0.42, 0, 0, 0, 1, 1, io]],
    dodge: [[0, 0, 0, 0, 1, 1], [0.12, -8, -5, -0.12, 0.96, 1.04, out3], [0.24, -8, 0, 0, 1.08, 0.9, in3], [0.42, 0, 0, 0, 1, 1, io]],
    thrown: [[0, 0, 0, 0, 1, 1], [0.05, 0, 0, 0, 1.12, 0.84, out3], [0.22, -5, -13, -0.22, 0.95, 1.08, out3], [0.42, -8, 0, -0.08, 1.16, 0.8, in3], [0.56, -7, 0, 0, 0.98, 1.03, out3], [0.95, 0, 0, 0, 1, 1, io]],
    foeStrike: [[-0.3, 0, 0, 0, 1, 1], [-0.1, 8, 0, 0.16, 1.06, 0.92, out3], [0, -22, -4, -0.24, 1.12, 0.94, in3], [0.1, -22, 0, -0.15, 1.1, 0.92, out3], [0.42, 0, 0, 0, 1, 1, io]],
    slam: [[-1, 0, 0, 0, 1, 1], [-0.7, 0, 1, 0, 1.12, 0.86, io], [-0.36, 0, -19, 0.06, 0.92, 1.14, out3], [-0.13, -2, -21, 0.09, 0.92, 1.15, io], [0, -8, 0, -0.03, 1.04, 1.04, in3], [0.05, -8, 0, 0, 1.3, 0.7, out3], [0.24, -7, 0, 0, 0.93, 1.09, io], [0.4, -4, 0, 0, 1.04, 0.96, io], [0.7, 0, 0, 0, 1, 1, io]],
    breath: [[-0.95, 0, 0, 0, 1, 1], [-0.34, 7, -1, 0.17, 0.97, 1.09, io], [-0.16, -7, 0, -0.17, 1.1, 0.95, in3], [0.35, -8, 0, -0.15, 1.08, 0.96], [0.65, 0, 0, 0, 1, 1, io]],
    raise: [[-1, 0, 0, 0, 1, 1], [-0.16, 0, -8, 0, 0.94, 1.11, io], [0, 0, 0, 0, 1.12, 0.88, in3], [0.14, 0, 0, 0, 0.98, 1.03, out3], [0.3, 0, 0, 0, 1, 1, io]],
    fall: [[0, 0, 0, 0, 1, 1], [0.08, 7, -6, 0.3, 1.1, 0.92, out3], [0.36, 13, 0, 1.45, 1, 1, in3], [0.44, 14, -2, 1.37, 1, 1, out3], [0.52, 14, 0, 1.45, 1, 1, in3], [9, 14, 0, 1.45, 1, 1]],
  };
  // How a monster holds itself for each kind of special move (the kinds are in fx.js, MOVE).
  LK.SPECIAL = { ground: 'slam', stream: 'breath', fall: 'raise', strike: 'foeStrike' };
  LK.MOVES = MOVES;
  LK.pose = () => ({ x: 0, y: 0, r: 0, sx: 1, sy: 1 });
  LK.busy = (act, t) => !!act && t - act.at < MOVES[act.n][MOVES[act.n].length - 1][0];
  // Adds a move to a pose. tau: seconds since the hit (below 0 while it winds up). reach stretches the step toward the target.
  LK.track = (n, tau, o, reach) => {
    const m = MOVES[n]; if (!m || tau <= m[0][0] || tau >= m[m.length - 1][0]) return o;
    let i = 1; while (tau > m[i][0]) i++; const a = m[i - 1], b = m[i], k = (b[6] || flat)((tau - a[0]) / (b[0] - a[0])), v = j => a[j] + (b[j] - a[j]) * k, x = v(1);
    o.x += Math.abs(x) > 9 ? x * (reach || 1) : x; o.y += v(2); o.r += v(3); o.sx *= v(4); o.sy *= v(5); return o;
  };
  // Hits push the monster like a spring, so a flurry of small ones trembles and a critical rocks it back.
  let bx = 0, bv = 0, bq = 0, bqv = 0, quake = 0;
  LK.kick = k => { if (!LK.motion) return; bv = Math.min(260, bv + 170 * k); bqv = clamp(bqv + 5 * k, -8, 8); };
  LK.quake = k => { if (LK.motion) quake = Math.max(quake, k); gust = 0; };
  LK.calm = () => { bx = bv = bq = bqv = 0; };
  LK.reel = o => { o.x += bx; o.r += bx * 0.022; o.sx *= 1 - bq; o.sy *= 1 + bq * 0.75; return o; };
  let gust = 9, clock = 0, shaken = false;
  LK.step = (dt, el) => {
    clock += dt; gust += dt;
    for (let left = dt; left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); bv += (-bx * 420 - bv * 26) * h; bx = clamp(bx + bv * h, -3, 10); bqv += (-bq * 700 - bqv * 15) * h; bq = clamp(bq + bqv * h, -0.2, 0.2); }
    // the room shakes as one picture, so the drawing itself never needs to know
    if (quake > 0.02) { quake *= Math.exp(-7 * dt); const a = quake * 1.1; el.style.transform = 'scale(1.03) translate(' + (Math.sin(clock * 90) * a * 0.5).toFixed(2) + '%,' + (Math.cos(clock * 74) * a).toFixed(2) + '%)'; shaken = true; }
    else if (shaken) { el.style.transform = ''; shaken = false; quake = 0; }
  };

  // ---------- 2. light ----------
  // ui.js draws a second, grey picture of the room while it draws the room itself: bright stands out, black is a gap. The
  // graphics chip turns that into slopes and lights them with the torches, the lantern and whatever is glowing in fx.js.
  const Z = 3, NL = 8;
  LK.bumps = (W, H) => {
    const c = document.createElement('canvas'); c.width = W * Z; c.height = H * Z; const x = c.getContext('2d'); x.scale(Z, Z); x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    let s = 7919; const q = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return {
      canvas: c, x,
      // each stone tips its own way, so its neighbours catch the light differently
      stone(X, Y, w, h, high) { const t = q() * TAU, dx = Math.cos(t) * w / 2, dy = Math.sin(t) * h / 2, g = x.createLinearGradient(X + w / 2 - dx, Y + h / 2 - dy, X + w / 2 + dx, Y + h / 2 + dy), m = high + q() * 30, n = 14 + q() * 26, c1 = v => 'rgb(' + [v, v, v].map(Math.round) + ')'; g.addColorStop(0, c1(m - n)); g.addColorStop(1, c1(m + n)); x.fillStyle = g; },
      done() { for (let i = 0; i < 1600; i++) { x.fillStyle = q() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)'; x.fillRect(q() * W, q() * H, 0.5 + q(), 0.4 + q() * 0.6); } x.globalAlpha = 0.4; x.drawImage(c, 0.35, 0, W, H); x.drawImage(c, 0, 0.35, W, H); x.globalAlpha = 1; },
    };
  };
  const VS = 'attribute vec2 a;varying vec2 u;void main(){u=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  // The wall is upright and the floor runs toward the viewer, so one lamp lights both the right way.
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 u;uniform sampler2D bg,hm;uniform vec4 L[${NL}];uniform vec3 C[${NL}],arch;uniform vec3 S;
float h(vec2 q){return texture2D(hm,q/S.xy).r;}
void main(){vec3 b=texture2D(bg,u).rgb;float m=dot(b,vec3(.33));vec3 w=mix(b,vec3(m),.4);vec2 q=u*S.xy;float fl=step(S.z,q.y),e=.42;
vec3 n=normalize(vec3((h(q-vec2(e,0.))-h(q+vec2(e,0.)))*2.6,(h(q-vec2(0.,e))-h(q+vec2(0.,e)))*2.6,1.));if(fl>.5)n=vec3(n.x,-n.z,n.y);
vec2 k=q-arch.xy;float open=(1.-fl)*step(abs(k.x),arch.z)*max(step(0.,k.y),step(length(k),arch.z)),g=1.-open*.88;
vec3 P=vec3(q.x,min(q.y,S.z),max(0.,q.y-S.z)*1.5),V=fl>.5?vec3(0.,-.707,.707):vec3(0.,0.,1.),o=b*.72;
for(int i=0;i<${NL};i++){vec3 d=L[i].xyz-P;float r=length(d),a=clamp(1.-r/L[i].w,0.,1.);a*=a;d/=max(r,.01);
o+=C[i]*a*g*(max(dot(n,d),0.)*(w*6.+.012)+pow(max(dot(n,normalize(d+V)),0.),22.)*.13);}
gl_FragColor=vec4(o/(1.+max(max(o.r,o.g),o.b)*.35),1.);}`;
  let G = null, gone = false, drawn = '', at = 0, waits = 0;
  function start() {
    const cv = document.createElement('canvas'), g = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, preserveDrawingBuffer: true }); if (!g) return null;
    const p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); g.attachShader(p, o); }
    g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return null;
    g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    const u = {}; for (const n of ['bg', 'hm', 'L', 'C', 'arch', 'S']) u[n] = g.getUniformLocation(p, n); g.uniform1i(u.bg, 0); g.uniform1i(u.hm, 1);
    const tex = [0, 1].map(i => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); for (const [a, b] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, a, b); return t; });
    // a phone may take the graphics chip away from a page; the flat light stands in until it is given back
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gone = true; }); cv.addEventListener('webglcontextrestored', () => { G = null; drawn = ''; gone = false; });
    return { cv, g, u, tex };
  }
  // The lit room as a canvas, or null when this device can't. room: { key, bg, bump, W, H, floor, ax, top, half }.
  LK.lightUp = (room, lamps, R) => {
    if (!LK.lit || !room.bump) return null;
    try {
      if (!G && !(G = start())) { gone = true; return null; }
      const { cv, g, u, tex } = G, z = Math.min(R, LK.lightQ < 1 ? 2 : 4), w = Math.round(room.W * z), h = Math.round(room.H * z), fresh = drawn !== room.key;
      if (fresh) { [room.bg, room.bump].forEach((c, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, tex[i]); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c); }); g.uniform3f(u.S, room.W, room.H, room.floor); g.uniform3f(u.arch, room.ax, room.top, room.half); drawn = room.key; }
      // half the frames are enough for firelight, and cost half as much
      if (!fresh && cv.width === w && cv.height === h && clock - at < 0.028) return cv;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } at = clock; g.viewport(0, 0, w, h);
      const a = new Float32Array(NL * 4).fill(1), c = new Float32Array(NL * 3); lamps.slice(0, NL).forEach((l, i) => { a.set([l.x, l.y, l.z, l.r], i * 4); c.set(l.c.map(v => v / 255 * l.a), i * 3); });
      g.uniform4fv(u.L, a); g.uniform3fv(u.C, c); g.drawArrays(g.TRIANGLES, 0, 3); waits++; return gone ? null : cv;
    } catch (e) { gone = true; return null; }
  };
  LK.lightFrames = () => waits;
  // Two torches and the party's lantern; ui.js adds the spells.
  LK.fires = (t, torches, lantern, col) => torches.map((p, i) => { const f = Math.sin(t * 13 + i * 2) + Math.sin(t * 7.3 + i) + Math.sin(t * 21.7 + i * 5) * 0.5; return { x: p.x + Math.sin(t * 9 + i) * 0.9, y: p.y + Math.sin(t * 11.3 + i * 3) * 0.8, z: 15, r: 122 + f * 5, c: [255, 156, 74], a: 2.1 + f * 0.24 }; })
    .concat([{ x: lantern.x + Math.sin(t * 1.7) * 1.2, y: lantern.y, z: 26, r: 118, c: col, a: 0.95 + Math.sin(t * 5.1) * 0.05 }]);
  LK.rgb = rgb;

  // ---------- 3. fog ----------
  // One line per region: what hangs in its air, its colour and how thick (0 to 1).
  // mist hugs the floor. smoke climbs and gathers under the ceiling, with sparks. motes are drifting lights over a thin mist.
  const AIR = {
    'The Lamplit Cellars': ['mist', '#c9b79c', 0.26], 'Mosswater Crypts': ['mist', '#a9d6b4', 0.62], 'The Glimmer Fungus Deep': ['motes', '#c9a4ee', 0.34], 'Saltbone Galleries': ['mist', '#c3dbe6', 0.55], 'The Cinder Forges': ['smoke', '#8f7466', 0.42],
    'The Drowned Archive': ['mist', '#8cc4e4', 0.5], 'Hollow Roots': ['mist', '#cfc794', 0.34], 'The Starless Vault': ['motes', '#a6a8ee', 0.26], 'The Glass Wastes': ['motes', '#a4dcdc', 0.24], 'The Ironbound Bastion': ['smoke', '#7c7a78', 0.3],
    'The Weeping Aqueduct': ['mist', '#a8cfdc', 0.62], 'The Bone Orchard': ['mist', '#d4d0c0', 0.5], 'Stormglass Spire': ['motes', '#a8ccf4', 0.28], 'The Nexus Scar': ['motes', '#c79aff', 0.34], 'The Rift Threshold': ['motes', '#d08cff', 0.36],
    'The Lampless Stair': ['mist', '#8f93a8', 0.5], 'The Gutterlight Halls': ['smoke', '#85806c', 0.3], 'The Murmuring Locks': ['mist', '#9cc6cc', 0.55], 'The Cantor Vaults': ['motes', '#ecd9a0', 0.24], 'The Hollow Court': ['mist', '#b9b0cc', 0.45],
    'The Wardwright’s Gallery': ['motes', '#9cc8f0', 0.26], 'The Nightbloom Fen': ['motes', '#b4e0b0', 0.55], 'The Rootgate': ['mist', '#c4c890', 0.4], 'The Marching Stair': ['mist', '#c4b49c', 0.28], 'The Warrens of the Three Banners': ['smoke', '#80746a', 0.28],
    'The Lens Foundry': ['smoke', '#927e68', 0.4], 'The Tidewrack Docks': ['mist', '#a4c8d8', 0.64], 'The Forking Dark': ['mist', '#8c8ca4', 0.52], 'The Sealed Library': ['motes', '#e4cfa0', 0.22], 'The Coinvaults': ['motes', '#f0d078', 0.2],
    'The Undercellars': ['mist', '#b8a890', 0.45], 'The Waking Rift': ['motes', '#c48cff', 0.4], 'The Unlit’s Throat': ['smoke', '#6c6474', 0.42], 'The Covenant Deepworks': ['smoke', '#7e7c7a', 0.36], 'The Ascendant Ladder': ['motes', '#f4e2b0', 0.28],
    'The Tide’s Gullet': ['mist', '#88b8cc', 0.62], 'The Field of Lanterns': ['motes', '#ffd890', 0.34], 'The Unsworn Roads': ['mist', '#b4b8bc', 0.42], 'The Nexus Root': ['motes', '#b890ff', 0.4], 'The Nyx Heart': ['smoke', '#5c5074', 0.46],
  };
  LK.AIR = AIR; const sheets = {};
  // A cloud sheet that repeats sideways, drawn once and then slid past.
  function sheet(col, seed, high) {
    const key = col + seed; if (sheets[key]) return sheets[key]; const ks = Object.keys(sheets); if (ks.length > 11) delete sheets[ks[0]];
    const w = 256, h = 64, c = document.createElement('canvas'); c.width = w * 2; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), C = rgb(col);
    let s = seed * 9301 + 49297; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, oct = [[6, 0.46], [12, 0.29], [24, 0.16], [48, 0.09]].map(([n, a]) => ({ n, a, v: Float32Array.from({ length: n * n }, r) }));
    for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) {
      let n = 0; for (const o of oct) { const p = X / w * o.n, q = y / h * 0.25 * o.n, i = Math.floor(p), j = Math.floor(q), a = io(p - i), b = io(q - j), i1 = (i + 1) % o.n, j0 = j * o.n, j1 = (j + 1) % o.n * o.n; n += o.a * ((o.v[j0 + i] * (1 - a) + o.v[j0 + i1] * a) * (1 - b) + (o.v[j1 + i] * (1 - a) + o.v[j1 + i1] * a) * b); }
      const e = high ? 1 - y / h : y / h, k = (y * w + X) * 4; im.data[k] = C[0]; im.data[k + 1] = C[1]; im.data[k + 2] = C[2]; im.data[k + 3] = 255 * io(clamp((n - 0.36) * 3, 0, 1)) * Math.pow(Math.min(1, e * 1.5), 1.5) * Math.min(1, (1 - e) * 5);
    }
    x.putImageData(im, 0, 0); x.putImageData(im, w, 0); return (sheets[key] = c);
  }
  const slide = (c, im, W, move, y, wide, h, a) => { c.globalAlpha = a; c.drawImage(im, ((move % wide) + wide) % wide / wide * 256, 0, W / wide * 256, 64, 0, y, W, h); };
  // front: the part in front of the fighters. It stays under the health bars, so they are always clear.
  LK.air = (c, region, front, W, H, floor, FX) => {
    if (!LK.foggy) return; const [kind, col, den] = AIR[region] || ['mist', '#b4b8bc', 0.35], t = clock, low = H - floor;
    if (kind === 'smoke') {
      if (front) slide(c, sheet(col, 41, true), W, t * 7, -14, 300, floor * 0.8, den * 1.25);
      if (FX.ready()) {
        for (let i = 0, n = front ? 4 : 8; i < n; i++) { const k = (t / (5.5 + i % 3) + i * 0.618 + (front ? 0.3 : 0)) % 1, s = 34 + k * 80; c.save(); c.globalAlpha = Math.sin(k * Math.PI) * den * (front ? 0.5 : 1.4); c.translate((i * 67 + (front ? 30 : 0)) % W + Math.sin(t * 0.5 + i * 2) * 7 + k * 14, floor + (front ? 34 : 6) - k * 84); c.rotate(i + t * 0.12 * (i % 2 ? 1 : -1)); c.drawImage(FX.pic(i % 2 ? 'smoke_07' : 'smoke_05', col, ''), -s / 2, -s / 2, s, s); c.restore(); }
        c.globalCompositeOperation = 'lighter'; const p = FX.pic('circle_05', '#ff8a34', '#ffe0a0');
        for (let i = 0, n = front ? 6 : 10; i < n; i++) { const k = (t / (3 + i % 4) + i * 0.37) % 1, s = front ? 3.4 : 2.4; c.globalAlpha = Math.sin(k * Math.PI) * 0.9; c.drawImage(p, (i * 53 + 11) % W + Math.sin(t * 1.3 + i) * 5, (front ? H : floor + 4) - k * 90, s, s); }
        c.globalCompositeOperation = 'source-over';
      }
    } else {
      // a slam blows the mist aside for a moment
      const open = gust < 2 ? 1 - 0.75 * Math.exp(-gust * 2.2) * Math.min(1, gust * 14) : 1, d = den * open;
      if (!front) { slide(c, sheet(col, 17), W, t * 4.5, floor - 40, 330, 58, d * 0.75); slide(c, sheet(col, 29), W, -t * 7, floor - 24, 250, 40, d * 0.85); }
      else { slide(c, sheet(col, 53), W, t * 11, floor + 3, 290, low + 4, d * 0.65); slide(c, sheet(col, 71), W, -t * 6, floor + 8, 380, low, d * 0.5); }
      if (kind === 'motes' && FX.ready()) {
        c.globalCompositeOperation = 'lighter'; const p = FX.pic('circle_05', col, '#ffffff');
        for (let i = 0, n = front ? 6 : 12; i < n; i++) { const k = (t / (7 + i % 5) + i * 0.29) % 1, s = 2 + i % 3; c.globalAlpha = Math.sin(k * Math.PI) * (0.5 + 0.3 * Math.sin(t * 2 + i)); c.drawImage(p, (i * 71 + (front ? 20 : 0)) % W + Math.sin(t * 0.7 + i * 1.7) * 9, (front ? H : floor + 6) - k * 74, s, s); }
        c.globalCompositeOperation = 'source-over';
      }
    }
    c.globalAlpha = 1;
  };

  // ---------- slow devices ----------
  // Frames under about 27 a second for over a second: softer light, then flat light, then no fog, then rooms that stand still, then plainer moving heroes and monsters
  // (no warm edge, notes or glow), then the still pictures of heroes, monsters and pets, each for this visit only. Motion costs next to nothing and stays. Returns true while there is still something here to give up, so the hit effects wait.
  // The first 6 seconds of a visit don't count: pictures are still loading then, and a slow start says nothing about the device.
  let slow = -3, loading = 6;
  // calm: a scene without light and fog (camp, shops), so only the heroes can give way.
  LK.pace = (ms, calm) => {
    const rig = LK.heroes && root.LHRig, lit = LK.lit && !calm, room = LK.staged && !!root.LHStage && !calm, more = lit || (LK.foggy && !calm) || room || (!!rig && rig.tired < 2); if (loading > 0) { loading -= ms / 1000; return more; } if (ms > 250) return more;
    slow = ms > 37 ? Math.max(0, slow) + ms / 1000 : Math.max(-3, slow - ms / 3000);
    if (slow > 1.2 && more) { slow = 0; if (lit) { if (LK.lightQ === 1) LK.lightQ = 0.5; else LK.noLight = true; } else if (LK.foggy && !calm) LK.noFog = true; else if (room) LK.noStage = true; else if (rig && rig.tired < 2) rig.tired++; }
    return more;
  };
  root.LHLook = LK;
})(this);
