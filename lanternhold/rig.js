/* lh-build 202701010731 */
/* Layered heroes (v204, John 31 Dec 2026: "build it"). Every hero is a set of separate drawings (cape, arms, legs, torso, head,
   weapon) hung on a small skeleton, so attacks and skills are real poses. Display only: nothing here reads or changes the save.
   Units: feet at y = 0, up is negative, a hero is about 150 tall and faces right, toward the foe and the torch.
   vector.js still draws the portraits, and stands in here whenever a hero isn't loaded yet, the switch is off or the device is
   slow. Outfits, companion colours and festive wear come from vector.js too (SP.kit). HANDOFF v204 says how to add a class. */
(function (root) {
  'use strict';
  const SP = root.LHSprites, KIT = SP && SP.kit; if (!KIT) return;
  const OUT = '#0b0a10', TAU = Math.PI * 2;
  // ---------- drawing helpers ----------
  let uid = 0, defs = [];
  const grad = (stops, x1 = 1, y1 = 0, x2 = 0, y2 = 1) => { const id = 'g' + ++uid; defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`); return `url(#${id})`; };
  const halo = (col, a) => { const id = 'r' + ++uid; defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${col}" stop-opacity="${a}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>`); return `url(#${id})`; };
  const flat = (d, f, o = 1) => `<path d="${d}" fill="${f}" opacity="${o}"/>`;
  const line = (d, c, w = 1.2, o = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${o}"/>`;
  const P = (d, f, w = 2.3) => `<path d="${d}" fill="${f}" stroke="${OUT}" stroke-width="${w}" stroke-linejoin="round"/>`;
  // A solid form: base colour, then shading kept inside its edge, then the dark outline on top.
  const form = (d, f, inner = '', w = 2.3) => { const id = 'c' + ++uid; defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`); return flat(d, f) + `<g clip-path="url(#${id})">${inner}</g><path d="${d}" fill="none" stroke="${OUT}" stroke-width="${w}" stroke-linejoin="round"/>`; };
  const dot = (x, y, r, f, w = 0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${w ? ` stroke="${OUT}" stroke-width="${w}"` : ''}/>`;
  const oval = (x, y, a, b, f, o = 1) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" opacity="${o}"/>`;
  const at = (x, y, r, s) => `<g transform="translate(${x} ${y}) rotate(${r})">${s}</g>`;
  const star = (x, y, r) => flat(`M${x} ${y - r} L${x + r * .28} ${y - r * .28} L${x + r} ${y} L${x + r * .28} ${y + r * .28} L${x} ${y + r} L${x - r * .28} ${y + r * .28} L${x - r} ${y} L${x - r * .28} ${y - r * .28}Z`, '#ffd66b');
  const DARK = '#05030c';
  let turn = 0; const hued = c => turn ? KIT.rot(c, turn) : c; // a companion's own colour, on cloth only
  // materials
  const steel = () => grad(['#ffffff', '#c4d2e0', '#7f90a5', '#3d495b']), steelD = () => grad(['#b3c0cf', '#66758a', '#2b3444']);
  const gold = () => grad(['#fff3bd', '#f6c445', '#b57a1c', '#6d430e']), wood = () => grad(['#c99a62', '#7d5531', '#3d2715'], 1, 0, 0, 0);
  const skin = () => grad(['#ffe0c2', '#efb48c', '#b87350']), leather = () => grad(['#9a6d47', '#5f3e26', '#2b1a10']);
  const cloth = (a, b, c, d) => () => grad([a, b, c, d].map(hued));
  const boot = (f, trim) => form('M-6 -4 H6 Q8 1 14 3 Q18 5 17 9 H-7 Q-8 2 -6 -4Z', f(), flat('M-8 -5 H-1 Q-2 4 0 10 H-9Z', DARK, .3)) + line('M-6 7 H16', DARK, 1.4, .7) + (trim || '');

  // ---------- the drawings. Each: [left, top, right, bottom], drawing. (0,0) is the joint it turns on. ----------
  const ART = {};
  const cape = (a0, b0, c0, lin) => [[-34, -4, 16, 92], () => { const [a, b, c] = [a0, b0, c0].map(hued); return form('M-6 0 Q5 -3 11 2 Q12 40 6 84 Q-3 90 -9 83 Q-17 90 -23 82 Q-28 86 -31 78 Q-22 40 -13 6Z', grad([a, b, c]), flat('M-14 5 Q-20 44 -31 82 L-23 86 Q-14 44 -8 4Z', DARK, .38) + flat('M0 4 Q-2 48 -9 88 L-3 90 Q5 44 5 4Z', DARK, .3) + line('M-7 6 Q-11 46 -18 82', a, 1.6, .55) + line('M8 6 Q8 44 2 82', a, 1.5, .5) + (lin ? line('M-31 77 Q-26 82 -23 79 Q-17 86 -9 80 Q-3 86 6 81', lin, 2.4) : '')); }];

  const plateLegs = (A, B) => ({
    thigh: [[-11, -8, 11, 32], () => form('M-9 -6 Q0 -10 9 -6 L7.5 28 H-7.5Z', B(), flat('M-10 -8 H-2 L-3 30 H-10Z', DARK, .38) + line('M4 -2 L4 24', '#fff', 1.4, .4))],
    shin: [[-11, -9, 11, 30], () => form('M-7 0 H7.5 L6.5 27 H-6.5Z', A(), flat('M-9 -2 H-2 L-2 28 H-9Z', DARK, .36) + line('M2 5 V25', '#fff', 1.1, .7)) + form('M-8 -2 Q0 -11 9 -2 Q8 8 0 9 Q-8 7 -8 -2Z', gold(), flat('M-9 -8 Q-3 0 -2 10 H-10Z', DARK, .3))],
    foot: [[-10, -7, 20, 12], () => boot(B, line('M2 -2 Q5 3 12 4', '#fff', 1.2, .5))] });
  const plateArm = (A, B) => ({
    upper: [[-13, -12, 13, 24], () => form('M-6 2 H6 L5 21 H-5Z', B(), flat('M-7 0 H-1 V22 H-7Z', DARK, .35)) + form('M-11 4 Q-12 -10 0 -10 Q12 -10 11 4 Q5 9 0 8 Q-6 9 -11 4Z', A(), flat('M-13 -10 H-4 Q-8 0 -4 10 H-13Z', DARK, .38) + line('M-9 0 Q0 5 9 0', '#f6c445', 1.8) + oval(5, -4, 2.6, 2, '#fff', .8))],
    fore: [[-9, -6, 9, 27], () => form('M-5.5 -3 Q0 -6 5.5 -3 L6.5 14 H-6.5Z', A(), flat('M-8 -5 H-1 V16 H-8Z', DARK, .35) + line('M3 0 V12', '#fff', 1, .6)) + form('M-7 13 H7 Q8 24 0 25 Q-8 24 -7 13Z', B(), line('M-4 18 H5 M-4 21 H4', DARK, 1, .7))] });

  // ===== Tank =====
  ART.tank = {
    cape: cape('#e2503e', '#962324', '#3f0d14', '#d9a13a'),
    plume: [[-40, -14, 10, 26], () => form('M4 2 Q-2 -12 -16 -10 Q-32 -8 -37 12 Q-37 20 -33 23 Q-31 12 -24 10 Q-26 16 -23 19 Q-19 9 -12 7 Q-13 11 -10 13 Q-5 6 4 6Z', grad(['#ff8a5c', '#d8352a', '#6b0f16'].map(hued)), line('M2 1 Q-12 -6 -22 0 Q-31 6 -34 18', '#ffb08a', 1.3, .7) + line('M2 4 Q-10 1 -20 7', '#6b0f16', 1.2, .8))],
    ...plateLegs(steel, steelD),
    skirt: [[-22, -8, 24, 34], () => form('M-17 -5 H15 L21 17 Q14 22 7 18 L-7 19 Q-14 22 -20 16Z', steelD(), flat('M-20 -6 H-8 L-10 24 H-22Z', DARK, .4) + line('M-18 4 Q0 9 18 4 M-19 11 Q0 16 20 11', DARK, 1.2, .7) + line('M8 0 L12 16', '#fff', 1.2, .35)) + form('M-6 -5 H10 L12 28 L3 32 L-7 28Z', cloth('#6ea2ee', '#2f5fb6', '#173571', '#0b1a40')(), flat('M-7 -5 H-1 L-1 33 H-9Z', DARK, .35) + line('M-4 -3 L-5 27 L3 30.5 L10 27 L8 -3', '#f2bd43', 1.8)) + at(3, 14, 0, P('M0 -7 L4 0 L0 8 L-4 0Z', gold(), 1.2))],
    torso: [[-24, -48, 26, 8], () => form('M-16 -36 Q-3 -45 15 -37 Q22 -24 16 -6 Q1 1 -13 -5 Q-22 -20 -16 -36Z', steel(), flat('M-24 -42 H-8 Q-13 -20 -6 2 H-24Z', DARK, .34) + flat('M4 -42 Q8 -22 3 0 L8 0 Q14 -22 9 -41Z', '#fff', .42) + line('M-14 -31 Q0 -38 16 -31', DARK, 1.2, .5) + line('M-13 -12 Q2 -6 17 -13', DARK, 1.2, .5) + line('M-11 -29.5 Q0 -35.5 14 -30', '#fff', 1, .6)) +
      at(5, -21, 0, P('M-9 -4 H-3 V-10 H3 V-4 H9 V2 H3 V11 H-3 V2 H-9Z', gold(), 1.5)) + form('M-14 -7 Q1 0 17 -8 L17 0 Q1 7 -14 1Z', leather(), flat('M-15 -8 H-6 V8 H-15Z', DARK, .35)) + form('M-1 -5 H10 V5 H-1Z', gold(), '', 1.6) + form('M-10 -38 Q2 -47 13 -39 L11 -33 Q1 -38 -8 -32Z', gold(), '', 1.8)],
    head: [[-20, -42, 24, 6], () => form('M-13 -15 Q-13 -37 4 -38 Q20 -36 20 -16 L18 0 Q10 5 2 2 Q-7 3 -11 -2Z', steel(), flat('M-16 -40 H-4 Q-9 -20 -5 6 H-16Z', DARK, .4) + flat('M11 -38 Q17 -20 13 6 L17 6 Q21 -20 16 -38Z', '#fff', .5) + line('M2 -37 Q5 -30 8 -25', DARK, 1.4, .5)) +
      form('M-8 -24 Q8 -28 21 -23 L20 -14 Q8 -17 -8 -14Z', gold(), '', 1.8) + flat('M-1 -21.5 Q9 -23.5 18.5 -20.5 L18 -16.5 Q9 -18.8 -1 -17.2Z', '#0b0a14') + oval(6, -19.6, 2, 1.5, '#ffdf8a') + oval(14, -19.2, 1.8, 1.5, '#ffdf8a') + line('M10 -15 V1', DARK, 1.3, .7) + [[4, -10], [4, -5], [14, -10], [14, -5], [-1, -9], [-1, -4]].map(([x, y]) => oval(x, y, .9, 1.7, '#0b0a14')).join('') + line('M-9 -1 Q2 5 17 1', '#f6c445', 1.8)],
    ...plateArm(steel, steelD),
    sword: [[-13, -76, 13, 18], () => form('M-5 0 L-5 -62 L0 -73 L5 -62 L5 0Z', grad(['#ffffff', '#dbe7f2', '#8395aa', '#5a6a80'], 1, 0, 0, 0), flat('M-6 0 V-70 L0 -74 V0Z', '#2b3a52', .35) + line('M0 -66 V-4', '#f7fbff', 1, .9)) + form('M-12 -3 Q0 -6 12 -3 L11 3 Q0 1 -11 3Z', gold(), '', 1.8) + P('M-2.6 2 H2.6 V13 H-2.6Z', leather(), 1.6) + dot(0, 15, 3.2, gold(), 1.6)],
    shield: [[-22, -29, 24, 34], () => form('M-18 -23 Q2 -30 21 -22 Q23 8 3 31 Q-18 10 -18 -23Z', gold(), '') + form('M-13.5 -19 Q2 -25 16.5 -18 Q18 6 3 24 Q-13 7 -13.5 -19Z', cloth('#7fb2ff', '#2f62bd', '#16336f', '#0a183c')(), flat('M-16 -24 H0 V30 H-16Z', DARK, .25) + flat('M9 -24 Q16 0 4 26 L9 24 Q20 4 15 -22Z', '#cfe4ff', .28), 1.6) + P('M2 -17 Q10 -7 8 1 Q7 8 2 10 Q-4 8 -5 1 Q-5 -4 -1 -8 Q0 -4 2 -4 Q4 -9 2 -17Z', gold(), 1.5) + flat('M2 -3 Q5 2 2 7 Q-1 3 2 -3Z', '#fffbe0') + [[-15.5, -21], [18.6, -20], [3, 27.5]].map(([x, y]) => dot(x, y, 1.6, '#fff4c4', .8)).join('')],
  };

  // ===== shared robe pieces =====
  const robe = (m, trim, extra, tatter) => { const hem = tatter ? 'L27 56 L21 50 L15 59 L8 52 L2 60 L-5 52 L-11 59 L-17 51 L-25 57' : 'Q26 59 2 60 Q-20 60 -26 56'; const d = `M-13 -8 Q1 -13 14 -8 Q21 22 28 ${tatter ? 50 : 55} ${hem} Q-18 22 -13 -8Z`;
    return [[-30, -14, 32, 63], () => form(d, m(), flat('M-15 -10 H-5 Q-9 26 -13 64 H-30Z', DARK, .4) + flat('M1 0 Q-2 34 -4 62 L3 62 Q4 30 5 0Z', DARK, .3) + flat('M11 0 Q15 34 16 62 L21 60 Q18 30 13 -2Z', DARK, .24) + line('M-3 4 Q-8 34 -10 58 M9 2 Q12 32 13 57 M15 4 Q21 32 24 54', '#fff', 1.3, .26) + (trim ? line(tatter ? '' : 'M-26 52 Q-20 56 2 56 Q26 55 28 51', trim, 4) : '') + (extra ? extra() : ''))]; };
  const chest = (m, over, big) => [[-22, -46, 24, 8], () => form('M-14 -36 Q0 -43 14 -36 Q19 -20 14 0 Q0 5 -13 0 Q-19 -20 -14 -36Z', m(), flat('M-22 -42 H-7 Q-12 -18 -6 6 H-22Z', DARK, .36) + line('M9 -34 Q13 -18 10 0', '#fff', 1.6, .25)) + over()];
  const sleeve = m => [[-11, -10, 11, 25], () => form('M-8 -3 Q0 -10 8 -3 L8.5 20 Q0 24 -8.5 20Z', m(), flat('M-10 -9 H-2 Q-4 8 -2 26 H-10Z', DARK, .36) + line('M4 -2 V18', '#fff', 1.2, .25))];
  const cuff = (m, hand, trim) => [[-14, -7, 14, 29], () => hand() + form('M-6 -4 Q0 -7 6 -4 L11 15 Q0 21 -11 15Z', m(), flat('M-9 -6 H-2 L-4 22 H-13Z', DARK, .36) + line('M-10.5 13.5 Q0 19 10.5 13.5', trim, 2.8) + line('M3 -2 L6 11', '#fff', 1.1, .3))];
  const fist = () => form('M-5 13 H5 Q7 23 0 25 Q-7 23 -5 13Z', skin(), line('M-3 20 H4 M-3 22.6 H3', '#7a4128', .9, .7), 1.9);

  // ===== Healer =====
  const green = cloth('#b4e88a', '#5fae4e', '#2c6a36', '#12331f'), cream = cloth('#fffdf0', '#f0dfae', '#c0a062', '#7d6031');
  ART.healer = {
    cape: cape('#5fa353', '#2c6236', '#0e2a1b', '#e8d08a'),
    foot: [[-10, -7, 20, 12], () => boot(leather)],
    skirt: robe(green, '#f0dfae', () => flat('M-4 -10 H8 L14 64 H-7Z', '#f2e4bb') + flat('M-4 -10 H1 L-1 64 H-7Z', '#8f7440', .45) + line('M-4 -8 L-7 60 M8 -8 L14 60', '#b8923f', 1.4) + at(4, 34, 0, flat('M-2 -8 H2 V-2 H7 V2 H2 V9 H-2 V2 H-7 V-2 H-2Z', '#c9973a'))),
    torso: chest(green, () => form('M-6 -39 Q1 -41 9 -39 L9 1 H-5Z', cream(), flat('M-7 -40 H-1 V2 H-7Z', '#6d5220', .35), 1.6) + form('M-14 -7 Q0 0 15 -7 L15 1 Q0 8 -14 1Z', cloth('#e889c0', '#a53a80', '#5b1848', '#2f0a26')(), '') + form('M-3 -5 H8 V4 H-3Z', gold(), '', 1.5) + line('M-7 -36 Q2 -24 11 -36', '#f6c445', 1.6) + dot(2.5, -28, 3.2, grad(['#fff', '#8ff0b0', '#1f8a55']), 1.4)),
    head: [[-24, -48, 26, 8], () => form('M-17 -12 Q-20 -40 2 -44 Q22 -42 21 -14 Q20 2 6 5 Q-12 5 -17 -12Z', green(), flat('M-22 -46 H-6 Q-14 -20 -4 8 H-22Z', DARK, .4)) + form('M-9 -14 Q-10 -36 6 -37 Q19 -34 19 -14 Q18 1 6 3 Q-7 0 -9 -14Z', '#3a2210', '', 1.4) +
      form('M-5 -14 Q-6 -31 7 -31 Q18 -29 17.5 -13 Q16 -2 8 1 Q-4 -2 -5 -14Z', skin(), flat('M-7 -32 H-1 Q-4 -14 2 4 H-7Z', '#8c4a30', .4), 1.6) + form('M-8 -10 Q-11 -35 7 -35 Q20 -33 18.5 -15 Q16 -25 9 -28 Q2 -22 -4 -20 Q-6 -14 -4 -4Z', grad(['#ffe6a0', '#e0a040', '#8a5418']), line('M-5 -14 Q-6 -29 8 -32', '#fff3c4', 1.2, .8), 1.5) +
      oval(4, -13.5, 2, 2.9, '#231612') + oval(12.4, -13.5, 1.8, 2.8, '#231612') + dot(4.8, -14.8, .9, '#fff') + dot(13.1, -14.8, .8, '#fff') + line('M1.4 -18.6 Q4 -20.4 6.6 -18.8 M10.4 -18.8 Q12.6 -20 14.8 -18.4', '#8a5418', 1.2) + line('M5.6 -5 Q8.6 -2.6 11.8 -5', '#a2483a', 1.4) + line('M9.4 -11 L10.2 -8.8 L9 -8.6', '#b06a48', .9) + oval(1.6, -8.6, 2.4, 1.5, '#ff7f6a', .4) + oval(14.4, -8.6, 1.7, 1.4, '#ff7f6a', .4) + line('M-16 -14 Q-17 -38 2 -41 Q18 -39 18.8 -20', '#f0dfae', 2.2)],
    upper: sleeve(green), fore: cuff(green, fist, '#f0dfae'),
    staff: [[-19, -82, 19, 72], () => P('M-2.4 -46 H2.4 V68 H-2.4Z', wood(), 1.9) + line('M1 -40 V64', '#f0c890', .9, .6) + form('M-5 -48 H5 V-41 H-5Z', gold(), '', 1.5) + P('M-3 66 H3 V71 H-3Z', gold(), 1.4) + `<path d="M0 -46 C-19 -52 -17 -78 0 -79 C17 -78 19 -52 0 -46" fill="none" stroke="${OUT}" stroke-width="6.4"/><path d="M0 -46 C-19 -52 -17 -78 0 -79 C17 -78 19 -52 0 -46" fill="none" stroke="${gold()}" stroke-width="3"/>` + P('M0 -75 L3.4 -66 L11 -63 L3.4 -60 L0 -51 L-3.4 -60 L-11 -63 L-3.4 -66Z', grad(['#ffffff', '#fff2a8', '#f0b32e']), 1.5)],
    book: [[-13, -16, 17, 8], () => form('M-11 -9 Q-4 -14 2 -9 Q8 -14 15 -9 L14 4 Q8 0 2 5 Q-4 0 -10 4Z', '#fff6da', flat('M2 -9 Q-4 -14 -11 -9 L-10 4 Q-4 0 2 5Z', '#a58b57', .35) + line('M-8 -7 Q-4 -9.5 0 -7 M-8 -3.5 Q-4 -6 0 -3.5 M5 -7 Q9 -9.5 13 -7 M5 -3.5 Q9 -6 12 -3.5', '#8a7448', .9)) + line('M2 -9 V5', DARK, 1.2) + line('M-10 5.5 Q-4 1.5 2 6.5 Q8 1.5 14 5.5', '#8a2f6a', 2.6)],
  };

  // ===== Mage =====
  const blue = cloth('#8dbcff', '#3a6cd8', '#1c3b92', '#0c1a4c');
  ART.mage = {
    cape: cape('#5a55c8', '#2b2a86', '#0d0c38', '#f6c445'),
    foot: [[-10, -7, 20, 12], () => boot(cloth('#8a6ad0', '#4a3596', '#1e1450', '#0f0a2c'))],
    skirt: robe(blue, '#f6c445', () => star(-7, 20, 4.5) + star(9, 34, 5) + star(-13, 42, 4) + star(18, 14, 3.4) + star(1, 47, 3.6)),
    torso: chest(blue, () => form('M-14 -8 Q0 -1 15 -8 L15 0 Q0 7 -14 0Z', gold(), '') + dot(3, -1, 4, grad(['#ffd0ec', '#e0409a', '#6b0f48']), 1.6)),
    head: [[-22, -30, 24, 6], () => form('M-9 -14 Q-10 -29 6 -30 Q18 -28 18 -13 Q17 -1 6 2 Q-6 -1 -9 -14Z', skin(), flat('M-10 -31 H-2 Q-6 -14 0 4 H-10Z', '#8c4a30', .45), 1.8) + form('M-11 -6 Q-13 -24 -5 -26 Q-6 -12 0 -4 L-6 6Z', grad(['#ffffff', '#cfd8e6', '#7d8ba4']), '', 1.5) + oval(4.4, -15, 1.9, 2.5, '#18234a') + oval(12.6, -15, 1.7, 2.4, '#18234a') + dot(5.1, -16, .8, '#fff') + dot(13.2, -16, .7, '#fff') + line('M0 -19.4 Q4 -22 7.4 -19 M10.4 -19 Q13 -21.4 16.2 -19', '#f4f7fc', 2.8) + form('M8 -14 Q14 -10 11 -7 Q7 -7 7 -10Z', skin(), '', 1)],
    beard: [[-12, -12, 22, 48], () => form('M-7 -8 Q-3 -2 2 -5 Q8 -9 13 -5 Q17 -4 18.5 -9 Q21 12 14 28 Q10 40 3 45 Q2 34 -3 26 Q-10 10 -7 -8Z', grad(['#ffffff', '#dfe7f2', '#93a2ba', '#5b6982']), flat('M-10 -9 H-2 Q-3 14 4 46 H-6Z', '#26324c', .4) + line('M4 0 Q5 18 6 36 M10 0 Q11 16 9 29 M-1 2 Q-1 14 3 27 M15 -2 Q16 10 12 23', '#8493ac', 1.1, .8)) + form('M-2 -5 Q3 -10 8 -7 Q13 -10 17 -5 Q12 -2 8 -4 Q3 -1 -2 -5Z', '#f7faff', '', 1.2)],
    hat: [[-40, -58, 34, 14], () => form('M-28 5 Q-22 -3 4 -3 Q26 -3 31 4 Q26 11 4 10 Q-20 12 -28 5Z', cloth('#6d97ee', '#2a4fae', '#142660', '#0a1336')(), flat('M-30 0 H-10 V14 H-30Z', DARK, .35)) + form('M-13 1 Q-12 -22 -8 -32 Q-14 -40 -30 -39 Q-20 -54 -2 -49 Q10 -40 18 1 Q3 6 -13 1Z', blue(), flat('M-34 -44 Q-16 -42 -9 -32 Q-14 -14 -13 4 L-4 4 Q-6 -18 -1 -34 Q-10 -46 -34 -44Z', DARK, .4) + line('M4 -42 Q12 -26 15 -8', '#dbe9ff', 2, .5) + star(5, -18, 5.5)) + form('M-13.5 -6 Q3 0 16.5 -6 L18 1 Q3 7 -13.5 2Z', gold(), '', 1.7)],
    upper: sleeve(blue), fore: cuff(blue, fist, '#f6c445'),
    staff: [[-15, -84, 15, 72], () => P('M-2.4 -44 Q-4 -10 -2.4 20 L-2.4 70 H2.4 V20 Q4 -10 2.4 -44Z', wood(), 1.9) + line('M1.2 -40 V66', '#f0c890', .9, .5) + form('M-4 -40 Q-14 -50 -9 -62 Q-7 -53 0 -49 Q7 -53 9 -62 Q14 -50 4 -40Z', gold(), '', 1.7) + form('M0 -82 L8 -64 L0 -49 L-8 -64Z', grad(['#ffffff', '#9ff0ff', '#2c9ccc', '#125a8c']), flat('M0 -82 L-8 -64 L0 -49Z', '#0b4a78', .35) + flat('M0 -82 L3 -64 L0 -49 L-3 -64Z', '#fff', .55), 1.8)],
  };

  // ===== Rogue =====
  const navy = cloth('#8794b4', '#465070', '#232a42', '#0f1322'), red = cloth('#ff8a66', '#c23431', '#6b1420', '#350810');
  ART.rogue = {
    cape: cape('#535d80', '#282e46', '#0d101c', '#a33232'),
    scarf: [[-44, -8, 8, 22], () => form('M4 -3 Q-10 -8 -22 -2 Q-32 3 -41 -2 Q-39 8 -30 10 Q-34 14 -38 15 Q-26 20 -16 11 Q-6 7 4 6Z', red(), flat('M4 2 Q-14 2 -24 8 L-36 18 L-10 14 L4 8Z', DARK, .35) + line('M0 -1 Q-12 -4 -22 1', '#ffc0a0', 1.2, .6))],
    thigh: [[-10, -8, 10, 32], () => form('M-8 -6 Q0 -9 8 -6 L6 28 H-6Z', navy(), flat('M-10 -8 H-1 L-2 30 H-10Z', DARK, .4)) + form('M-7.6 8 H7.4 L7 13 H-7.2Z', leather(), '', 1.4)],
    shin: [[-9, -6, 9, 30], () => form('M-6 -3 Q0 -6 6 -3 L6.5 27 H-6.5Z', leather(), flat('M-8 -5 H-1 V28 H-8Z', DARK, .4) + line('M-7 6 H7 M-7 13 H7 M-7 20 H7', '#e0b070', 1.4, .55))],
    foot: [[-10, -7, 20, 12], () => boot(leather)],
    skirt: [[-19, -8, 21, 22], () => form('M-13 -5 H14 L18 13 L10 18 L4 10 L-3 18 L-9 11 L-17 15Z', navy(), flat('M-18 -6 H-6 L-8 20 H-18Z', DARK, .4) + line('M-15 11 L-9 7.5 L-3 14 L4 6.5 L10 14 L16 10', '#a33232', 1.6))],
    torso: [[-22, -46, 22, 8], () => form('M-14 -36 Q0 -42 13 -36 Q16 -20 13 1 Q0 5 -12 1 Q-17 -18 -14 -36Z', navy(), flat('M-20 -40 H-6 Q-11 -18 -5 6 H-20Z', DARK, .4) + line('M8 -34 Q11 -18 9 0', '#fff', 1.4, .25) + line('M-4 -30 V-10 M3 -30 V-8', DARK, 1, .4)) + form('M-14 -33 L-9 -37 L14 -9 L12 -3Z', leather(), '', 1.6) + [[-6, -29], [0, -21.6], [6, -14]].map(([x, y]) => at(x, y, -40, P('M-1.8 -4 H1.8 L1.4 4 H-1.4Z', steel(), 1))).join('') + form('M-13 -6 Q0 0 14 -6 L14 2 Q0 8 -13 2Z', leather(), '') + form('M-2 -4 H7 V5 H-2Z', gold(), '', 1.5) + form('M-12 0 H-4 V9 H-12Z', leather(), '', 1.4)],
    head: [[-24, -48, 24, 10], () => form('M-15 -8 Q-20 -40 -2 -44 Q-10 -46 -16 -44 Q0 -51 12 -38 Q22 -26 18 -4 Q6 7 -15 -8Z', navy(), flat('M-22 -48 H-5 Q-14 -22 -6 10 H-22Z', DARK, .42) + line('M6 -41 Q17 -30 17 -14', '#c8d4f0', 1.6, .45)) + form('M-6 -14 Q-6 -32 6 -34 Q17 -31 17 -14 Q16 -1 6 1 Q-5 -2 -6 -14Z', '#0a0b14', '', 1.4) + flat('M-3 -21 Q8 -25 16 -21 L16 -14 Q7 -17 -3 -14Z', skin()) + flat('M-3 -21 Q0 -22 3 -23 L1 -14 H-3Z', '#5a2c1c', .5) + line('M1 -20.6 L7 -19 M10.4 -19 L15 -20.8', '#1a1010', 1.7) + oval(5, -17.6, 2, 1.6, '#ffd451') + oval(12.4, -17.6, 1.8, 1.5, '#ffd451') + oval(5.6, -17.6, .7, 1.3, '#1a1010') + oval(12.8, -17.6, .7, 1.3, '#1a1010') +
      form('M-6 -14 Q7 -18 17 -14 Q17 -2 8 3 Q-5 1 -6 -14Z', red(), flat('M-8 -16 H-1 Q-3 -4 3 6 H-8Z', DARK, .35) + line('M0 -10 Q8 -12 15 -10 M1 -5 Q8 -6 14 -5', '#4a0c14', 1, .6), 1.7) + form('M-13 -3 Q3 6 17 -3 L15 6 Q2 12 -12 5Z', red(), flat('M-14 -5 H-4 V12 H-14Z', DARK, .35))],
    upper: [[-10, -10, 10, 24], () => form('M-6 -2 Q0 -8 6 -2 L5 21 H-5Z', navy(), flat('M-8 -8 H-1 V22 H-8Z', DARK, .4)) + form('M-8.5 3 Q-9 -8 0 -8 Q9 -8 8.5 3 Q0 7 -8.5 3Z', leather(), flat('M-10 -8 H-3 Q-6 0 -3 8 H-10Z', DARK, .35) + line('M-6 1 Q0 3.6 6 1', '#f6c445', 1.3))],
    fore: [[-8, -6, 8, 27], () => form('M-5 -3 Q0 -6 5 -3 L5 15 H-5Z', leather(), flat('M-7 -5 H-1 V16 H-7Z', DARK, .38) + line('M-4 3 L5 7 M-4 8 L5 12', '#e0b070', 1.2, .7)) + form('M-5.5 14 H5.5 Q7 23 0 25 Q-7 23 -5.5 14Z', navy(), line('M-3 20 H4', DARK, 1, .7))],
    dagger: [[-11, -46, 12, 15], () => form('M-4 -2 Q-5 -22 3 -42 Q7 -24 4.5 -2Z', grad(['#ffffff', '#dfe9f3', '#8595ab', '#4c5a70'], 1, 0, 0, 0), flat('M-6 0 Q-5 -24 3 -43 Q1 -22 .6 0Z', '#223048', .4) + line('M2.4 -34 Q3.6 -20 3 -5', '#fff', 1, .9)) + form('M-9 -3 Q0 0 9 -4 L8 2 Q0 4 -8 2Z', gold(), '', 1.6) + P('M-2.4 2 H2.4 V11 H-2.4Z', leather(), 1.5) + dot(0, 12, 2.4, gold(), 1.3)],
  };

  // ===== Necromancer =====
  const violet = cloth('#b58cf0', '#5f3ba6', '#2d1a5e', '#120a2c'), bone = () => grad(['#ffffff', '#efe6cf', '#b0a27f', '#6b5f46']);
  const skull = (x, y, k, lit) => `<g transform="translate(${x} ${y}) scale(${k})">` + form('M-9 -2 Q-11 -17 1 -18 Q12 -17 11 -2 Q10 3 7 4 L7 10 H-4 L-5 4 Q-9 3 -9 -2Z', bone(), flat('M-12 -20 H-4 Q-8 -4 -2 12 H-12Z', DARK, .35), 2.3 / k ** .4) + oval(-1, -3, 3.4, 3.9, '#100a1c') + oval(7, -3, 2.9, 3.7, '#100a1c') + (lit ? dot(-.6, -3, 1.7, '#8affd0') + dot(7.2, -3, 1.5, '#8affd0') : '') + flat('M3 1 L4.8 4 H1.6Z', '#100a1c') + line('M-1 6 V10 M2 6 V10 M5 6 V10', '#100a1c', 1) + '</g>';
  const bones = () => form('M-4 12 H4 L5 20 Q2 26 -3 24 Q-7 20 -4 12Z', bone(), line('M-4 19 H5 M-3 22 H4', '#5c5038', 1), 1.8);
  ART.necro = {
    cape: cape('#5a3a96', '#26144e', '#0a0518', ''),
    skirt: robe(violet, '', () => line('M4 6 L8 14 L2 22 L8 30 L3 38', '#6dffc6', 1.7, .85) + line('M-10 16 L-7 22 L-12 28 M17 18 L15 25 L20 31', '#6dffc6', 1.4, .6), 1),
    torso: chest(violet, () => line('M-8 -30 Q2 -25 12 -30 M-9 -24 Q2 -19 13 -24 M-9 -18 Q2 -13 13 -18', OUT, 4.6) + line('M-8 -30 Q2 -25 12 -30 M-9 -24 Q2 -19 13 -24 M-9 -18 Q2 -13 13 -18', '#e6dcc2', 2.5) + form('M-14 -8 Q0 -1 15 -8 L15 0 Q0 7 -14 0Z', '#1b1028', '') + skull(3, -1, .5, 0)),
    head: [[-26, -52, 26, 10], () => form('M-19 -8 Q-23 -36 -4 -46 Q-8 -50 -13 -50 Q4 -54 14 -41 Q23 -28 20 -6 Q12 8 -2 7 Q-14 6 -19 -8Z', violet(), flat('M-24 -52 H-6 Q-17 -22 -6 10 H-24Z', DARK, .42) + line('M7 -43 Q19 -31 18 -12', '#e3d0ff', 1.6, .45) + line('M-13 -8 Q-15 -30 0 -40', '#000', 1.2, .35)) + form('M-8 -12 Q-9 -33 6 -36 Q18 -32 18 -12 Q16 1 5 3 Q-6 0 -8 -12Z', '#07050f', '', 1.5) + flat('M4 -6 Q8 -3 14 -6 L13 -1 Q8 2 4 -1Z', '#b8ab8a', .55) + line('M6.4 -5 V-.4 M8.6 -4.6 V0 M11 -5 V-.4', '#07050f', .9)],
    upper: [[-14, -14, 14, 25], () => form('M-8 -3 Q0 -10 8 -3 L8.5 20 Q0 24 -8.5 20Z', violet(), flat('M-10 -9 H-2 Q-4 8 -2 26 H-10Z', DARK, .38)) ],
    mantle: [[-13, -16, 13, 13], () => skull(-1, 1, .86, 0)],
    fore: [[-14, -7, 14, 29], () => bones() + form('M-6 -4 Q0 -7 6 -4 L11 13 L7 18 L4 14 L0 20 L-4 14 L-8 18 L-11 13Z', violet(), flat('M-9 -6 H-2 L-4 22 H-13Z', DARK, .38) + line('M3 -2 L6 10', '#fff', 1.1, .3))],
    staff: [[-19, -92, 50, 72], () => form('M2 -48 Q26 -74 48 -42 Q28 -56 6 -36Z', grad(['#ffffff', '#c3d2e2', '#5c6b80', '#222c3c']), flat('M4 -40 Q28 -62 48 -42 L44 -40 Q26 -52 6 -34Z', '#fff', .55)) + P('M-2.6 -52 Q-5 -20 -2 10 L-2.6 70 H2.6 L3 10 Q0 -20 2.6 -52Z', grad(['#8a7460', '#4a3828', '#1a110a'], 1, 0, 0, 0), 1.9) + line('M-4 -36 L4 -32 M-4 -31 L4 -27', '#e6dcc2', 1.8) + skull(-1, -62, 1.12, 1)],
    skull: [[-16, -24, 18, 16], () => skull(0, 0, 1, 1)],
  };

  // ===== Paladin =====
  const plate = () => grad(['#ffffff', '#ece6d6', '#b7ad94', '#675d48']), plateD = () => grad(['#ddd6c4', '#9a8f76', '#463e2e']), ivory = cloth('#fffbee', '#ecdfbc', '#b39c68', '#6d5a30');
  const rays = (x, y, a, b, n, c, w) => { let d = ''; for (let i = 0; i < n; i++) { const t = i / n * TAU; d += `M${(x + Math.cos(t) * a).toFixed(1)} ${(y + Math.sin(t) * a).toFixed(1)} L${(x + Math.cos(t) * b).toFixed(1)} ${(y + Math.sin(t) * b).toFixed(1)} `; } return line(d, c, w); };
  ART.paladin = {
    cape: cape('#f0c860', '#a87c22', '#4a3208', '#fff3c4'),
    ...plateLegs(plate, plateD),
    skirt: [[-22, -8, 24, 40], () => form('M-17 -5 H15 L21 17 Q14 22 7 18 L-7 19 Q-14 22 -20 16Z', plateD(), flat('M-20 -6 H-8 L-10 24 H-22Z', DARK, .4) + line('M-18 4 Q0 9 18 4 M-19 11 Q0 16 20 11', DARK, 1.2, .7)) + form('M-8 -5 H12 L14 32 L3 37 L-9 32Z', ivory(), flat('M-9 -5 H-2 L-3 38 H-11Z', DARK, .28) + line('M-6 -3 L-7 30.5 L3 34.5 L12 30.5 L10 -3', '#e0a52c', 1.8)) + rays(2.5, 16, 6, 9, 8, '#e0a52c', 1.6) + dot(2.5, 16, 4.4, gold(), 1.3)],
    torso: [[-24, -50, 26, 8], () => form('M-16 -36 Q-3 -45 15 -37 Q22 -24 16 -6 Q1 1 -13 -5 Q-22 -20 -16 -36Z', plate(), flat('M-24 -42 H-8 Q-13 -20 -6 2 H-24Z', DARK, .32) + flat('M6 -42 Q10 -22 5 0 L10 0 Q16 -22 11 -41Z', '#fff', .5) + line('M-13 -12 Q2 -6 17 -13', DARK, 1.2, .4) + line('M-11 -30 Q0 -36 14 -30.5', '#e0a52c', 1.7)) +
      rays(3.5, -20, 7.5, 11, 8, '#e0a52c', 2) + dot(3.5, -20, 5.6, gold(), 1.5) + dot(2.4, -21.4, 1.8, '#fffbe0') + form('M-14 -7 Q1 0 17 -8 L17 0 Q1 7 -14 1Z', leather(), flat('M-15 -8 H-6 V8 H-15Z', DARK, .35)) + form('M-1 -5 H10 V5 H-1Z', gold(), '', 1.6) + form('M-10 -38 Q2 -47 13 -39 L11 -33 Q1 -38 -8 -32Z', gold(), '', 1.8)],
    head: [[-20, -56, 24, 6], () => rays(4, -44, 8.6, 11.4, 10, '#f5c242', 2) + dot(4, -44, 7, gold(), 1.8) + dot(2.6, -45.6, 2.2, '#fffbe0') +
      form('M-9 -14 Q-10 -30 5 -31 Q18 -29 17.5 -13 Q16 0 8 2 Q-5 0 -9 -14Z', skin(), flat('M-10 -32 H-1 Q-5 -14 1 4 H-10Z', '#8c4a30', .42), 1.6) + oval(4.6, -14.5, 1.9, 2.6, '#22304a') + oval(12.4, -14.5, 1.7, 2.5, '#22304a') + dot(5.3, -15.6, .8, '#fff') + dot(13, -15.6, .7, '#fff') + line('M1.6 -19 Q4.4 -21 7 -19.2 M10.6 -19.2 Q12.8 -20.6 15 -19', '#6b4a24', 1.7) + line('M5.6 -5 Q9 -3.4 12 -5.4', '#8a4030', 1.3) + line('M9.4 -12 L10.2 -9.4 L8.8 -9.2', '#a86444', .9) +
      form('M-14 -13 Q-14 -37 4 -38.5 Q21 -36.5 20.5 -17 L20 -4 L16 -2 Q18.4 -14 15.4 -23 Q6 -28 -3 -23.5 Q-6 -12 -1.5 2 Q-9 3.4 -12.5 -2Z', plate(), flat('M-16 -40 H-5 Q-11 -20 -5 6 H-16Z', DARK, .36) + flat('M10 -39 Q17 -30 17 -20 L20 -20 Q20 -32 14 -38Z', '#fff', .6)) + line('M-11 -20 Q5 -33 19 -21', '#f0b83a', 2.4) + line('M-9 -1 Q-5 1.4 -2 1', '#f0b83a', 1.8)],
    ...plateArm(plate, plateD),
    hammer: [[-20, -72, 20, 20], () => P('M-2.6 -46 H2.6 V13 H-2.6Z', wood(), 1.9) + line('M.8 -42 V8', '#f0c890', .9, .5) + form('M-4 -6 H4 V5 H-4Z', leather(), line('M-4 -3 L4 0 M-4 1 L4 4', '#e0b070', 1, .6), 1.5) + dot(0, 15, 3.4, gold(), 1.6) + form('M-17 -66 L-12 -68 H12 L17 -66 L18 -56 L17 -46 L12 -44 H-12 L-17 -46 L-18 -56Z', plate(), flat('M-20 -70 H-9 V-42 H-20Z', DARK, .3) + flat('M-18 -50 H18 V-42 H-18Z', DARK, .24) + line('M-14 -65 H13', '#fff', 1.4, .8)) + form('M-6 -69 H6 V-43 H-6Z', gold(), '', 1.7) + star(0, -56, 7).replace('#ffd66b', '#fffbe0') + line('M-13 -65 V-47 M13 -65 V-47', '#e0a52c', 1.6)],
    shield: [[-25, -26, 27, 28], () => dot(1, 1, 22.5, gold(), 2.3) + form('M1 -17 A18 18 0 1 1 .9 -17Z', ivory(), flat('M-20 -20 H-4 Q-12 0 -4 22 H-20Z', DARK, .24) + flat('M10 -18 Q20 0 8 20 L14 18 Q26 0 16 -16Z', '#fff', .5), 1.6) + rays(1, 1, 8.5, 15.5, 12, '#d8992a', 2.3) + dot(1, 1, 6.6, gold(), 1.6) + dot(-.8, -1, 2.2, '#fffbe0') + [0, 1, 2, 3].map(i => dot(1 + Math.cos(i * TAU / 4 + .8) * 20.3, 1 + Math.sin(i * TAU / 4 + .8) * 20.3, 1.5, '#fff4c4', .8)).join('')],
  };

  // ===== Ranger =====
  const moss = cloth('#a9c274', '#5f7f3a', '#2f4a20', '#14240f'), pine = cloth('#7c9c62', '#41603a', '#1e3520', '#0c1a10'), bark = () => grad(['#b88a5a', '#7a5432', '#38220f']);
  ART.ranger = {
    cape: cape('#5b7d4a', '#2c4a2c', '#0e2013', '#a9c274'),
    quiver: [[-20, -30, 16, 34], () => [[-7, -14, '#f4eedc'], [0, -19, '#e0583a'], [7, -14, '#f4eedc']].map(([x, y, c]) => P(`M${x - 1.1} ${y} H${x + 1.1} V2 H${x - 1.1}Z`, '#d8b07a', 1.2) + P(`M${x} ${y - 9} L${x + 4} ${y - 4} L${x + 3.4} ${y + 4} L${x} ${y + 1.5} L${x - 3.4} ${y + 4} L${x - 4} ${y - 4}Z`, c, 1.4)).join('') + form('M-10 -3 H10 L7.5 30 Q0 33 -7.5 30Z', leather(), flat('M-12 -5 H-3 V34 H-12Z', DARK, .36) + line('M-8 20 H8', '#e8c48a', 1.6, .8)) + form('M-11 -5 H11 V2 H-11Z', gold(), '', 1.5)],
    thigh: [[-10, -8, 10, 32], () => form('M-8 -6 Q0 -9 8 -6 L6 28 H-6Z', bark(), flat('M-10 -8 H-1 L-2 30 H-10Z', DARK, .38) + line('M4 -4 V24', '#fff', 1.1, .25))],
    shin: [[-9, -7, 9, 30], () => form('M-6.4 -3 Q0 -6 6.6 -3 L6.5 27 H-6.5Z', leather(), flat('M-8 -5 H-1 V28 H-8Z', DARK, .4) + line('M-5 6 L6 10 M-5 13 L6 17 M-5 20 L6 24', '#e0b070', 1.2, .6)) + form('M-7.6 -5 H7.8 V2 H-7.6Z', pine(), '', 1.5)],
    foot: [[-10, -7, 20, 12], () => boot(leather)],
    skirt: [[-22, -8, 24, 30], () => form('M-13 -5 H14 L21 20 Q14 25 8 20 L4 10 L-1 21 Q-10 27 -19 21Z', moss(), flat('M-20 -6 H-6 L-9 28 H-22Z', DARK, .38) + line('M9 -2 L15 19 M-3 0 L-7 20', '#fff', 1.2, .22) + line('M-17 18 Q-9 23 -3 18 M9 17 Q14 21 19 17', '#d9c07a', 1.5))],
    torso: chest(moss, () => form('M-13 -34 L-7 -38 L14 -8 L11 -2Z', leather(), line('M-9 -34 L11 -6', '#e0b070', 1, .6), 1.6) + line('M8 -36 L9 -22', DARK, 1.2, .5) + form('M-14 -7 Q0 0 15 -7 L15 1 Q0 8 -14 1Z', leather(), '') + form('M-3 -5 H8 V4 H-3Z', gold(), '', 1.5) + form('M-13 0 H-5 V10 H-13Z', leather(), line('M-13 4 H-5', '#e0b070', 1, .7), 1.5) + dot(1, -20, 2.7, gold(), 1.2)),
    head: [[-26, -64, 26, 10], () => form('M-2 -43 Q-6 -58 -17 -61 Q-16 -49 -6 -40Z', grad(['#ff9a78', '#d2452c', '#6b1a10']), line('M-3 -44 Q-7 -54 -14 -58', '#ffd0b8', 1.1)) + form('M-17 -10 Q-20 -40 2 -44 Q22 -42 21 -14 Q20 0 14 5 Q0 10 -13 4 Q-17 -2 -17 -10Z', pine(), flat('M-22 -46 H-6 Q-14 -20 -4 10 H-22Z', DARK, .4) + line('M8 -42 Q19 -34 19 -16', '#e4f4c8', 1.6, .5)) + form('M-9 -14 Q-10 -35 6 -36 Q19 -34 19 -14 Q18 1 6 3 Q-7 0 -9 -14Z', '#10190c', '', 1.4) +
      form('M-5 -14 Q-6 -31 7 -31 Q18 -29 17.5 -13 Q16 -2 8 1 Q-4 -2 -5 -14Z', skin(), flat('M-7 -32 H-1 Q-4 -14 2 4 H-7Z', '#8c4a30', .45), 1.6) + form('M-6 -14 Q-8 -33 7 -33 Q19 -31 18 -17 Q13 -26 5 -25 Q-2 -23 -6 -14Z', grad(['#e0934e', '#a8622e', '#5a2e12']), line('M0 -28 Q8 -31 15 -25', '#ffc890', 1.1, .7), 1.4) +
      oval(4.4, -14.5, 1.9, 2.6, '#1f3a1c') + oval(12.6, -14.5, 1.7, 2.5, '#1f3a1c') + dot(5.1, -15.6, .8, '#fff') + dot(13.2, -15.6, .7, '#fff') + line('M1.4 -19.4 L7 -18.2 M10.6 -18.2 L15.4 -19.6', '#7a4218', 1.7) + line('M6 -5 Q9 -3.4 12 -5.6', '#9a4a3a', 1.4) + line('M9.6 -12 L10.4 -9.4 L9 -9.2', '#a86444', .9) + dot(3, 6, 3.4, gold(), 1.4)],
    upper: sleeve(moss),
    fore: [[-9, -6, 9, 27], () => form('M-5.5 -4 Q0 -7 5.5 -4 L5.6 15 H-5.6Z', leather(), flat('M-7 -5 H-1 V16 H-7Z', DARK, .38) + line('M-4 2 L5 5 M-4 7 L5 10', '#e8c48a', 1.2, .8)) + fist()],
    bow: [[-24, -60, 12, 60], () => { const d = 'M-17 -55 Q-6 -46 0 -26 Q5 -12 2 0 Q5 12 0 26 Q-6 46 -17 55'; return line(d, OUT, 8.4) + `<path d="${d}" fill="none" stroke="${grad(['#f0c088', '#a87040', '#5a3418'], 1, 0, 0, 0)}" stroke-width="4.6" stroke-linecap="round"/>` + line('M-13 -50 Q-5 -42 0 -24', '#ffe8c0', 1.1, .8) + form('M-1.6 -9 H6 V9 H-1.6Z', leather(), line('M-2 -5 H7 M-2 0 H7 M-2 5 H7', '#e0b070', 1, .6), 1.6) + dot(-17, -55, 3, gold(), 1.4) + dot(-17, 55, 3, gold(), 1.4); }],
    arrow: [[-8, -7, 66, 7], () => P('M0 -1.2 H54 V1.2 H0Z', '#e0b47a', 1.5) + P('M53 -4.4 L64 0 L53 4.4 L55.5 0Z', steel(), 1.6) + P('M-5 -5 L6 -4.4 L9 0 L6 4.4 L-5 5 L-2 0Z', '#e0583a', 1.4) + line('M-2 0 H7', '#ffd0b8', .9)],
  };

  // ===== Bard =====
  const plum = cloth('#f08ab8', '#b0406e', '#6a1e44', '#320c20'), teal = cloth('#7ab8d8', '#2f6a8c', '#163a50', '#0a1c28'), straw = cloth('#ffe49a', '#dca83a', '#8a5f18', '#4a300a'), linen = () => grad(['#ffffff', '#f2e6cc', '#b8a47c', '#7a6848']);
  const hoseLeg = m => [[-10, -8, 10, 32], () => form('M-8.4 -6 Q0 -10 8.4 -6 Q9 10 6 28 H-6 Q-9 10 -8.4 -6Z', m(), flat('M-10 -8 H-1 L-2 30 H-10Z', DARK, .36) + line('M4 -4 Q5 10 3.4 24', '#fff', 1.3, .35))];
  ART.bard = {
    cape: cape('#4f94b8', '#1f4e68', '#0a1f2c', '#f0c860'),
    thigh: hoseLeg(straw), thigh2: hoseLeg(teal),
    shin: [[-10, -8, 10, 30], () => form('M-6 -2 H6.6 L6.5 27 H-6.5Z', leather(), flat('M-8 -5 H-1 V28 H-8Z', DARK, .4) + line('M3 4 V23', '#fff', 1, .3)) + form('M-8.6 -6 Q0 -4 8.8 -6 L7.8 4 Q0 7 -7.8 4Z', linen(), flat('M-10 -8 H-3 V8 H-10Z', DARK, .28), 1.6)],
    foot: [[-10, -7, 20, 12], () => boot(leather)],
    skirt: [[-22, -8, 24, 26], () => form('M-13 -5 H14 L20 15 Q11 21 1 20 Q-10 21 -18 15Z', plum(), flat('M-20 -6 H-6 L-9 24 H-22Z', DARK, .38) + flat('M4 -4 Q7 8 6 22 L10 22 Q12 8 9 -4Z', DARK, .24) + line('M11 -2 L16 14', '#fff', 1.3, .3)) + line('M-17 14 Q-9 19 1 18.4 Q11 19 19 14', '#f6c445', 2.4)],
    torso: chest(plum, () => line('M3 -38 V-8', '#f6c445', 1.8) + [-31, -23, -15].map(y => dot(3, y, 1.9, gold(), .9)).join('') + form('M-14 -7 Q0 0 15 -7 L15 1 Q0 8 -14 1Z', leather(), '') + form('M-3 -5 H8 V4 H-3Z', gold(), '', 1.5)),
    head: [[-22, -42, 24, 10], () => form('M-14 -20 Q-18 -2 -9 6 Q-2 4 -3 -12 Q0 -30 12 -30 Q0 -40 -10 -32Z', grad(['#a86a3a', '#6b3d1e', '#331a0a']), line('M-11 -20 Q-13 -6 -8 2', '#d89a62', 1.2, .6), 1.8) + form('M-13 1 L-8 -3 L-3 2 L2 -2 L7 2 L12 -2 L17 1 L14 8 Q1 12 -11 8Z', linen(), line('M-8 -1 L-7 8 M2 0 V9 M12 0 L11 8', '#a8946c', 1, .8), 1.7) +
      form('M-8 -14 Q-9 -30 6 -31 Q18 -29 18 -13 Q17 0 7 3 Q-5 0 -8 -14Z', skin(), flat('M-10 -32 H-1 Q-5 -14 1 4 H-10Z', '#8c4a30', .4), 1.7) + form('M-9 -10 Q-12 -32 6 -33 Q18 -32 18 -20 Q12 -27 3 -25 Q-4 -22 -5 -8Z', grad(['#a86a3a', '#6b3d1e', '#331a0a']), '', 1.4) +
      oval(4.4, -14, 1.9, 2.6, '#2a1a12') + oval(12.6, -14, 1.7, 2.5, '#2a1a12') + dot(5.1, -15.1, .8, '#fff') + dot(13.2, -15.1, .7, '#fff') + line('M1.4 -18.6 Q4.4 -21 7.4 -18.8 M10.4 -18.8 Q12.8 -20.6 15.6 -18.4', '#4a2812', 1.4) + form('M4.6 -6.4 Q9 -4.4 13.4 -6.8 Q12 -.8 8.6 -.8 Q5.4 -1.2 4.6 -6.4Z', '#a83a3a', flat('M4 -7 H14 L12.6 -4.6 H5.6Z', '#fff'), 1) + oval(1.8, -8.6, 2.4, 1.5, '#ff7f6a', .4) + oval(15, -8.4, 1.6, 1.3, '#ff7f6a', .4) + P('M7 1.4 L8.6 6 L10.2 1.2Z', '#6b3d1e', .9)],
    hat: [[-44, -46, 34, 14], () => form('M-12 -2 Q-26 -10 -40 -30 Q-24 -42 -11 -26 Q-5 -16 -6 -4Z', grad(['#f0ffff', '#8adcf0', '#2f86a8']), line('M-9 -5 Q-20 -20 -35 -29', '#ffffff', 1.3) + line('M-17 -14 L-27 -15 M-22 -20 L-33 -22 M-15 -16 L-14 -28', '#2f86a8', 1, .7), 1.8) + form('M-26 5 Q-16 -4 4 -4 Q22 -4 31 0 Q26 11 6 9 Q-12 6 -20 11 Q-27 10 -26 5Z', plum(), flat('M-28 -2 H-10 V14 H-28Z', DARK, .34)) + form('M-13 0 Q-14 -20 3 -22 Q20 -21 20 -1 Q4 4 -13 0Z', plum(), flat('M-16 -24 H-5 Q-10 -10 -6 6 H-16Z', DARK, .36) + line('M9 -19 Q16 -14 16.6 -5', '#ffd6e6', 1.8, .7)) + form('M-13.6 -6 Q4 -1 20.4 -7 L20.6 -1 Q4 5 -13.4 0Z', gold(), '', 1.5) + dot(-10, -4, 3.4, gold(), 1.4)],
    upper: [[-13, -12, 13, 24], () => form('M-9 -2 Q-12 -10 0 -10 Q12 -10 9 -2 Q14 8 7 20 Q0 24 -7 20 Q-14 8 -9 -2Z', plum(), flat('M-14 -11 H-3 Q-8 6 -3 24 H-14Z', DARK, .34) + line('M-3 -8 Q-6 6 -3 20 M4 -8 Q8 6 4 19', '#ffd6e6', 2, .75))],
    fore: [[-10, -7, 10, 27], () => form('M-6 -5 Q0 -8 6 -5 L7.6 13 Q0 17 -7.6 13Z', linen(), flat('M-9 -6 H-2 L-3 17 H-10Z', DARK, .3) + line('M3 -3 L4 11', '#fff', 1.1, .7)) + fist()],
    lute: [[-22, -84, 22, 32], () => P('M-3.6 -56 H3.6 V-14 H-3.6Z', wood(), 1.9) + P('M-4 -56 L-6 -74 L-2 -80 L5 -74 L4 -56Z', leather(), 1.8) + line('M-9 -72 H-6 M-9 -65 H-6 M5.6 -72 H9 M5.6 -65 H9', '#f6c445', 3) + form('M0 -24 Q18 -14 19 6 Q18 27 0 28 Q-18 27 -19 6 Q-18 -14 0 -24Z', grad(['#ffd79a', '#e09a4c', '#9a5520', '#54290c']), flat('M-22 -26 H-9 Q-16 4 -6 30 H-22Z', DARK, .26) + line('M12 -9 Q15 2 13 14', '#fff', 1.7, .55)) + dot(0, 1, 7.4, '#2a1408') + `<circle cx="0" cy="1" r="7.4" fill="none" stroke="${gold()}" stroke-width="2"/>` + P('M-9 16 H9 V20 H-9Z', leather(), 1.2) + line('M-2.2 -76 V17 M0 -77 V17 M2.2 -76 V17', '#fff6e0', .8)],
    note: [[-7, -18, 14, 7], () => line('M3.4 -1 V-14 Q8 -12 9 -7', OUT, 4.4) + at(0, 0, -20, `<ellipse rx="4.4" ry="3.4" fill="#ffd45a" stroke="${OUT}" stroke-width="1.6"/>`) + line('M3.4 -1 V-14 Q8 -12 9 -7', '#ffd45a', 2.1)],
  };
  // ===== bare heads, shown when festive headwear takes the place of the hero's own hat =====
  ART.mage.hair = [[-16, -34, 24, 0], () => form('M-11 -8 Q-15 -31 5 -32 Q21 -31 18.4 -17 Q12 -25 3 -23 Q-5 -20 -6 -6Z', grad(['#ffffff', '#cfd8e6', '#7d8ba4']), line('M-7 -14 Q-6 -26 6 -28', '#fff', 1.2, .8), 1.5)];

  // ---------- one look = a class in one colour, outfit and festive wear; loaded once, the first time it is wanted ----------
  const S0 = 3, looks = new Map(), cache = new Map(); let tick = 0;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
  const svg = (b, d, art) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${(b[2] - b[0]) * S0}" height="${(b[3] - b[1]) * S0}" viewBox="${b[0]} ${b[1]} ${b[2] - b[0]} ${b[3] - b[1]}"><defs>${d.join('')}</defs>${art}</svg>`);
  // Where festive wear sits. head and nose are measured from the head joint: [x, brim, size, top of the head], [x, y]; neck and back from the chest.
  const AT = { tank: [[3.5, -25, 1.06, -40], [13, -8]], paladin: [[3.5, -27, 1.02, -56], [10, -9.6]], ranger: [[2, -28, 1.2, -46], [10.4, -9]], bard: [[4, -23, 1.02, -36], [10.4, -9]], healer: [[2, -29, 1.2, -46], [10, -9]], rogue: [[2, -29, 1.18, -46], [9, -12]], mage: [[4, -23, 1, -34], [10.6, -10]], necro: [[2, -31, 1.24, -50], [9, -9]] };
  // hue is what vector.js reads: a number, 'hue~outfit' or 'hue~outfit~wear+wear'.
  function look(name, hue) {
    const key = name + '|' + (hue || 0); let k = looks.get(key); if (k) { k.used = ++tick; return k; }
    const sp = String(hue || 0).split('~'), o = KIT.OUTFITS[sp[1]], ids = sp[2] ? sp[2].split('+').filter(w => KIT.WEAR[w]) : [], W = ids.map(i => KIT.WEAR[i]);
    const paint = o ? x => KIT.recolor(x, o) : x => x;
    k = { key, name, pic: {}, left: 0, ready: false, used: ++tick, nohat: W.some(w => w.hat || w.at === 'top') || W.some(w => w.at === 'head'), nocape: ids.includes('cape') || ids.includes('oilskin'), glow: c => paint(c) };
    const add = (part, b, src) => { const im = new Image(); k.pic[part] = { im, b, w: b[2] - b[0], h: b[3] - b[1] }; k.left++; im.onload = () => { if (!--k.left) k.ready = true; }; im.onerror = () => { k.bad = true; }; im.src = src; };
    turn = o ? 0 : +sp[0] || 0;
    for (const p in ART[name]) { if ((p === 'hat' && k.nohat) || (p === 'hair' && !k.nohat) || (p === 'cape' && k.nocape)) continue; defs = []; const [b, f] = ART[name][p], art = f(); add(p, b, svg(b, [], paint(`<defs>${defs.join('')}</defs>` + art))); }
    turn = 0;
    const extra = (part, b, draw) => { const c = new KIT.Ctx(0), art = draw(c); add(part, b, svg(b, c.defs, art)); };
    if (o && o.aura) { extra('auraU', [-64, -160, 64, 8], c => `<g transform="translate(-60 -156)">${KIT.aura(o.aura, c)[0]}</g>`); extra('auraO', [-64, -160, 64, 8], c => `<g transform="translate(-60 -156)">${KIT.aura(o.aura, c)[1]}</g>`); }
    if (W.length) {
      const [h, n] = AT[name], on = (w, d) => w.map(d).join(''), back = W.filter(w => w.at === 'back'), neck = W.filter(w => w.at === 'neck'), front = back.filter(w => w.front), head = W.filter(w => w.at === 'head' || w.at === 'top' || w.at === 'face');
      if (back.length) extra('wearB', [-66, -56, 68, 100], c => `<g transform="translate(-60 -70)">${on(back, w => w.d(c))}</g>`);
      if (neck.length || front.length) extra('wearN', [-30, -16, 32, 48], c => `<g transform="translate(1 0)">${on(front, w => `<g transform="translate(-60 -70)">${w.front(c)}</g>`) + on(neck, w => w.d(c))}</g>`);
      if (head.length) extra('wearH', [-44, -84, 48, 16], c => on(head, w => w.at === 'head' ? `<g transform="translate(${h[0]} ${h[1]}) scale(${h[2]})">${w.d(c)}</g>` : w.at === 'top' ? `<g transform="translate(${h[0]} ${h[3]})">${w.d(c)}</g>` : `<g transform="translate(${n[0]} ${n[1]})">${w.d(c)}</g>`));
    }
    looks.set(key, k);
    if (looks.size > 28) { let old = null; for (const l of looks.values()) if (!old || l.used < old.used) old = l; looks.delete(old.key); for (const c of cache.keys()) if (c.startsWith(old.key + '/')) cache.delete(c); }
    return k;
  }

  // Every piece is kept at the size and turn it is shown. Turns are remembered in 16 steps, so the warm edge stays on the torch side.
  const BUCK = 16;
  function bitmap(L, part, q, ang, rim, flash) {
    const n = flash ? 'f' : rim ? ((Math.round(ang / TAU * BUCK) % BUCK) + BUCK) % BUCK : 'x', k = L.key + '/' + part + '|' + q + '|' + n;
    let c = cache.get(k); if (c) return c;
    const p = L.pic[part], w = Math.ceil(p.w * q), h = Math.ceil(p.h * q); c = canvas(w, h); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(p.im, 0, 0, w, h);
    if (flash) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(255,246,224,0.74)'; x.fillRect(0, 0, w, h); }
    else if (rim) { // a strip just inside the outline, on the side that faces the light
      const a = -(n / BUCK) * TAU - 0.35, dx = Math.cos(a), dy = Math.sin(a), m = canvas(w, h), y = m.getContext('2d'), o = 2.3 * q, r = 4.2 * q;
      y.drawImage(c, -dx * o, -dy * o); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#ffc37a'; y.fillRect(0, 0, w, h);
      y.globalCompositeOperation = 'destination-out'; y.drawImage(c, -dx * r, -dy * r); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.9; x.drawImage(m, 0, 0); }
    if (cache.size > 1400) cache.clear(); cache.set(k, c); return c;
  }

  // ---------- skeletons ----------
  const D = Math.PI / 180;
  const base = { x: 0, y: 0, lean: 0, hip: 0, head: 0, nx: 0, ny: 0, na: 0, fx: 0, fy: 0, fa: 0, ln: 0, lf: 0, un: 0, uf: 0, glow: 0, wind: 0, orb: 0, str: 0, gone: 0 };
  // near and far: the hands at rest, measured from the chest, and the weapon's own angle (0 = straight up, positive = toward the foe).
  // nw / fw: what each hand holds. glow: [x, y, size, colour, where] with n / f = near / far hand, w = far weapon, o = the soul skull.
  const HERO = {
    tank: { legs: 1, feet: [-11, 12], near: [22, 20, 0], far: [27, 16, 24], nw: 'shield', fw: 'sword', wOver: 1, bend: [1, 1], plume: [-1, -36], guard: '#8fc4ff' },
    healer: { feet: [-7, 9], near: [31, 22, 8], far: [48, 24, 0], nw: 'staff', fw: 'book', fOver: 1, bend: [1, 1], glow: [[0, -63, 26, '#ffe27a', 'n']] },
    mage: { feet: [-7, 9], near: [31, 22, 9], far: [47, 14, 0], nw: 'staff', bend: [1, 1], glow: [[0, -65, 27, '#74e6ff', 'n'], [4, -8, 15, '#8fd8ff', 'f']], beard: 1, hat: -29, top: 183 },
    rogue: { legs: 1, feet: [-17, 16], near: [15, 26, 62], far: [27, 15, 38], nw: 'dagger', fw: 'dagger', bend: [1, 1], crouch: 6, stoop: 9, scarf: 1 },
    necro: { feet: null, near: [31, 22, 7], far: [47, 14, 0], nw: 'staff', mantle: 1, bend: [1, 1], glow: [[-1, -64, 25, '#5dffbe', 'n'], [2, -4, 22, '#5dffbe', 'o'], [5, -6, 14, '#5dffbe', 'f']], eyes: 1, orb: 1, float: 2, cast: 'far' },
    paladin: { legs: 1, feet: [-11, 12], near: [22, 22, 0], far: [30, 14, 20], nw: 'shield', fw: 'hammer', wOver: 1, bend: [1, 1], glow: [[0, -56, 27, '#ffd66b', 'w']], dim: .55, top: 170, guard: '#ffe08a' },
    ranger: { legs: 1, feet: [-15, 15], near: [22, 25, 0], far: [50, 21, 12], fw: 'bow', bow: 1, bend: [1, 1], crouch: 2, quiver: 1, top: 172 },
    bard: { legs: 1, feet: [-11, 12], near: [0, 0, 0], far: [0, 0, 0], lute: [5, -11, 54], notes: 1, bend: [1, 1], hat: -28, glow: [[0, 1, 22, '#ffb8d8', 'l']], dim: .3, top: 166 },
  };
  const HIPY = -60, SH = [[-12, -34], [12, -34]], NECK = [1, -40], ARM = [21, 22], LEG = [27, 25];

  // ---------- attacks and skills: [seconds from the hit, how far each joint moves from rest, easing] ----------
  // x y: whole body. lean hip head: turns and crouch. n / f + x y a: near and far hand, and its weapon's angle. l / u + n f: feet.
  // glow: magic brighter. wind: cloth blown back. str: bowstring pulled. gone: the arrow has flown.
  const out3 = k => 1 - (1 - k) ** 3, in3 = k => k ** 3, io = k => k * k * (3 - 2 * k);
  const MOVE = {
    tank: {
      attack: [[-.42, {}], [-.14, { x: -5, lean: -9, hip: 5, fx: -8, fy: -36, fa: -52, nx: -6, ny: 0, head: -4, ln: -4 }, out3], [0, { x: 13, lean: 13, hip: 7, fx: 17, fy: -2, fa: 82, nx: -11, ny: 4, na: -10, lf: 17, wind: 1 }, in3], [.14, { x: 14, lean: 15, hip: 8, fx: 14, fy: 12, fa: 112, nx: -11, ny: 4, na: -10, lf: 17, wind: 1 }, out3], [.55, {}, io]],
      skill: [[-.32, {}], [-.1, { lean: -7, hip: 6, nx: -8, ny: 6, fx: -6, fy: 4, fa: -20 }, out3], [0, { x: 9, lean: 9, hip: 6, nx: 21, ny: -12, na: -7, lf: 14, ln: -5, fx: -8, fy: 2, fa: -34, glow: 1, wind: .8 }, in3], [.75, { x: 8, lean: 7, hip: 7, nx: 20, ny: -12, na: -6, lf: 14, ln: -5, fx: -8, fy: 2, fa: -34, glow: .8 }, io], [1.1, {}, io]] },
    healer: {
      attack: [[-.36, {}], [-.12, { lean: -7, nx: -4, ny: -5, na: -13, head: -3, glow: .8 }, out3], [0, { x: 3, lean: 10, nx: 14, ny: -8, na: 44, lf: 9, glow: 1.6, wind: .7 }, in3], [.14, { x: 3, lean: 9, nx: 13, ny: -7, na: 41, lf: 9, glow: .9 }, out3], [.5, {}, io]],
      skill: [[-.4, {}], [0, { y: -4, lean: -5, nx: 0, ny: -27, na: 3, fx: 7, fy: -21, fa: -8, head: -9, glow: 2.2, wind: .5 }, out3], [.8, { y: -5, lean: -4, nx: 0, ny: -26, na: -2, fx: 7, fy: -20, fa: -4, head: -8, glow: 2 }, io], [1.2, {}, io]] },
    mage: {
      attack: [[-.36, {}], [-.12, { lean: -8, nx: -5, ny: -4, na: -15, fx: -8, fy: 2, glow: .9 }, out3], [0, { x: 5, lean: 13, nx: 17, ny: -9, na: 58, fx: -9, fy: 7, lf: 11, glow: 1.8, wind: 1 }, in3], [.14, { x: 5, lean: 11, nx: 16, ny: -8, na: 54, fx: -9, fy: 7, lf: 11, glow: 1 }, out3], [.52, {}, io]],
      skill: [[-.45, {}], [-.05, { y: -5, lean: -8, nx: 2, ny: -30, na: -12, fx: 4, fy: -34, head: -8, glow: 2.2, wind: .6 }, out3], [.5, { y: -6, lean: -7, nx: 2, ny: -29, na: -4, fx: 5, fy: -33, head: -8, glow: 2.4 }, io], [.64, { x: 4, lean: 12, hip: 3, nx: 13, ny: -2, na: 40, fx: 6, fy: 9, head: 3, glow: 2.6, wind: 1 }, in3], [1.1, {}, io]] },
    rogue: {
      attack: [[-.34, {}], [-.12, { x: -7, lean: -5, hip: 6, nx: -25, ny: -3, na: 24, fx: -4, fy: -5, ln: -4 }, out3], [0, { x: 20, lean: 17, hip: 11, nx: 23, ny: -12, na: 28, fx: -29, fy: 6, fa: -60, lf: 22, ln: -9, wind: 1.2 }, in3], [.1, { x: 21, lean: 18, hip: 11, nx: 24, ny: -12, na: 28, fx: -29, fy: 6, fa: -60, lf: 22, ln: -9, wind: 1 }, out3], [.46, {}, io]],
      skill: [[-.4, {}], [-.16, { x: -6, y: 0, lean: -9, hip: 9, nx: -16, ny: -22, na: -52, fx: -8, fy: -24, fa: -38 }, out3], [0, { x: 16, y: -7, lean: 15, hip: 4, nx: 18, ny: -2, na: 58, fx: -2, fy: -16, fa: -18, lf: 16, wind: 1 }, in3], [.18, { x: 18, lean: 8, hip: 9, nx: -4, ny: 13, na: 84, fx: -1, fy: -22, fa: -26, lf: 18 }, out3], [.3, { x: 23, lean: 19, hip: 10, nx: -7, ny: 12, na: 86, fx: 10, fy: 0, fa: 74, lf: 23, ln: -8, wind: 1.2 }, in3], [.42, { x: 23, lean: 18, hip: 10, nx: -7, ny: 12, na: 86, fx: 9, fy: 5, fa: 84, lf: 23, ln: -8 }, out3], [.8, {}, io]] },
    necro: {
      attack: [[-.38, {}], [-.12, { lean: -7, fx: -13, fy: 2, nx: -1, na: -4, orb: -1.5, glow: .9 }, out3], [0, { x: 5, lean: 11, fx: 9, fy: -5, nx: 1, ny: 3, na: -4, orb: 2.4, glow: 1.9, wind: 1 }, in3], [.16, { x: 5, lean: 9, fx: 8, fy: -4, nx: 1, ny: 3, na: -3, orb: 1.5, glow: 1 }, out3], [.55, {}, io]],
      skill: [[-.45, {}], [-.14, { x: -3, y: -3, lean: -10, nx: -12, ny: -16, na: -48, fx: -10, fy: 4, glow: 1, wind: .3 }, out3], [0, { x: 10, lean: 15, nx: 13, ny: -4, na: 52, fx: -14, fy: 12, glow: 1.8, wind: 1.2 }, in3], [.14, { x: 11, lean: 16, nx: 11, ny: 3, na: 74, fx: -14, fy: 12, glow: 1.4, wind: 1 }, out3], [.62, {}, io]] },
    paladin: {
      attack: [[-.42, {}], [-.14, { x: -5, lean: -11, hip: 4, fx: -14, fy: -38, fa: -46, nx: -5, head: -5, ln: -4, glow: .8 }, out3], [0, { x: 13, lean: 17, hip: 9, fx: 15, fy: 6, fa: 92, nx: -11, ny: 4, na: -10, lf: 18, wind: 1.1, glow: 1.6 }, in3], [.16, { x: 13, lean: 18, hip: 11, fx: 13, fy: 12, fa: 104, nx: -11, ny: 4, na: -10, lf: 18, glow: .9 }, out3], [.56, {}, io]],
      skill: [[-.4, {}], [0, { y: -5, lean: -6, fx: -12, fy: -48, fa: -18, nx: 10, ny: -8, head: -11, glow: 2.6, wind: .7 }, out3], [.75, { y: -5, lean: -5, fx: -12, fy: -47, fa: -22, nx: 10, ny: -8, head: -10, glow: 2.3, wind: .3 }, io], [1.15, {}, io]] },
    ranger: {
      attack: [[-.42, {}], [-.1, { x: -3, lean: -5, hip: 2, fx: 5, fy: -17, fa: -8, nx: -27, ny: -29, str: 1, lf: 4, ln: -4 }, out3], [-.01, { x: -4, lean: -6, hip: 2, fx: 5, fy: -17, fa: -8, nx: -30, ny: -29, str: 1, lf: 4, ln: -4 }, io], [.03, { x: 1, lean: 3, hip: 2, fx: 7, fy: -18, fa: 2, nx: -38, ny: -33, gone: 1, lf: 4, ln: -4, wind: .5 }, out3], [.3, { fx: 5, fy: -15, nx: -30, ny: -22, gone: 1 }, io], [.42, { nx: -30, ny: -12, gone: 1 }, io], [.62, {}, io]],
      skill: [[-.45, {}], [-.08, { x: -4, lean: -15, hip: 8, fx: -1, fy: -38, fa: -38, nx: -24, ny: -16, str: 1, head: -10, lf: 6, ln: -8 }, out3], [0, { x: -4, lean: -16, hip: 8, fx: -1, fy: -39, fa: -38, nx: -26, ny: -14, str: 1, head: -10, lf: 6, ln: -8 }, io], [.05, { x: 0, y: -4, lean: -8, fx: 2, fy: -40, fa: -30, nx: -36, ny: -22, gone: 1, head: -8, lf: 6, ln: -8, wind: .8 }, out3], [.4, { lean: -5, fx: 2, fy: -34, fa: -26, nx: -30, ny: -16, gone: 1, head: -6 }, io], [.85, {}, io]] },
    bard: {
      attack: [[-.36, {}], [-.12, { x: -3, lean: -8, fa: -14, fy: -4, nx: 2, ny: -17, head: -5, glow: .8 }, out3], [0, { x: 6, lean: 10, fa: 10, fx: 3, nx: -1, ny: 14, lf: 9, glow: 2, wind: .8 }, in3], [.14, { x: 6, lean: 8, fa: 8, fx: 3, ny: 11, lf: 9, glow: 1.3 }, out3], [.5, {}, io]],
      skill: [[-.4, {}], [0, { y: -4, lean: -12, fa: -34, fx: 1, fy: -7, ny: -12, head: -10, glow: 2.6, wind: .5, lf: 6 }, out3], [.22, { y: -2, lean: -10, fa: -28, fx: 1, fy: -6, ny: 11, head: -7, glow: 2.4, lf: 6 }, io], [.44, { y: -5, lean: -13, fa: -36, fx: 1, fy: -8, ny: -11, head: -11, glow: 2.6, lf: 6 }, io], [.7, { y: -2, lean: -10, fa: -28, fx: 1, fy: -6, ny: 11, head: -7, glow: 2.2, lf: 6 }, io], [1.1, {}, io]] },
  };
  const HURT = [[0, {}], [.07, { x: -9, lean: -15, head: -12, hip: 3, nx: -4, ny: -5, fx: 3, fy: -8, wind: -.8 }, out3], [.2, { x: -8, lean: -9, head: -5, hip: 5 }, io], [.46, {}, io]];
  // Beaten: down on one knee, head low, until someone lifts them.
  const DOWN = { hip: 27, lean: 17, head: 24, x: -3, nx: 2, ny: 24, na: 34, fx: -12, fy: 26, fa: 40, ln: -9, lf: 6 };
  const keysOf = (h, m) => m === 'hurt' ? HURT : MOVE[h][m], length = (h, m) => { const k = keysOf(h, m); return [k[0][0], k[k.length - 1][0]]; };
  function track(keys, t, o, amt) {
    if (t <= keys[0][0] || t >= keys[keys.length - 1][0]) return;
    let i = 1; while (t > keys[i][0]) i++; const a = keys[i - 1], b = keys[i], k = (b[2] || (v => v))((t - a[0]) / (b[0] - a[0]));
    for (const c in base) { const u = a[1][c] || 0, v = b[1][c] || 0; if (u || v) o[c] += (u + (v - u) * k) * amt; }
  }
  // Two bones reach for a point: where the elbow or knee goes, and how each bone turns.
  const ik = (sx, sy, tx, ty, a, b, bend) => { const dx = tx - sx, dy = ty - sy, d = Math.max(Math.abs(a - b) + .5, Math.min(a + b - .05, Math.hypot(dx, dy))), t = Math.atan2(dy, dx), u = Math.acos((a * a + d * d - b * b) / (2 * a * d)) * bend, A = t + u, ex = sx + Math.cos(A) * a, ey = sy + Math.sin(A) * a, hx = sx + Math.cos(t) * d, hy = sy + Math.sin(t) * d; return { A: A - Math.PI / 2, ex, ey, B: Math.atan2(hy - ey, hx - ex) - Math.PI / 2, hx, hy }; };
  const glows = {};
  const glowPic = (col, stops) => { if (glows[col]) return glows[col]; const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32), v = [1, 3, 5].map(i => parseInt(col.slice(i, i + 2), 16)).join(); (stops || [[0, .95], [.28, .42], [1, 0]]).forEach(([s, a]) => g.addColorStop(s, `rgba(${v},${a})`)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (glows[col] = c); };

  const R = { tired: 0, MOVE, HERO, ART, length, looks, cache, has: n => !!HERO[n],
    // true once every piece of this look is loaded; asking starts the loading
    ready: (name, hue) => !!HERO[name] && look(name, hue).ready };

  // Draws one hero. (px, py) is where the feet stand, k is the size, acts is a list of [move, seconds since its hit, how strongly].
  // o: { t: clock, acts, seed, calm (0..1: how much it moves at rest), down, flash, flip, shadow }. Returns where its weapon tip and
  // far hand are, in the caller's units. False when the look isn't loaded yet: draw the old sprite then.
  R.draw = (c, name, hue, px, py, k, o) => {
    if (!HERO[name]) return false; const L = look(name, hue); if (!L.ready) return false;
    const H = HERO[name], t = o.t, idle = o.down ? 0 : o.calm == null ? 1 : o.calm, s = o.seed || 0, w = (f, p) => Math.sin(t * f + s + p) * idle, p = { ...base }, lite = R.tired > 0;
    for (const [m, at, amt] of o.acts || []) track(keysOf(name, m), at, p, amt == null ? 1 : amt);
    if (o.down) for (const c2 in DOWN) p[c2] = DOWN[c2] * (H.legs || c2 !== 'hip' ? 1 : .8);
    const br = w(2.1, 0), T = c.getTransform(), q = Math.max(.25, Math.round(k * Math.hypot(T.a, T.b) * 8) / 8); // breathing first, everything else follows a little later
    const hipX = p.x + w(1.05, .4) * .7, hipY = HIPY + p.y + p.hip + (H.crouch || 0) + br * .5 + (H.float ? w(1.6, 0) * H.float - 2 : 0), lean = (p.lean + (H.stoop || 0) + w(1.05, .9) * .9) * D;
    const cl = Math.cos(lean), sl = Math.sin(lean), lift = -br * 1.3, chest = (x, y) => [hipX + x * cl - (y + lift) * sl, hipY + x * sl + (y + lift) * cl]; // the chest rises, the hips stay
    const calls = [], put = (z, part, x, y, a, f) => { if (L.pic[part]) calls.push({ z, part, x, y, a: a || 0, f }); }, cloth = (z, part, x, y, a, wave, f) => { if (L.pic[part]) calls.push({ z, part, x, y, a: a || 0, wave, f }); }, gust = p.wind;
    if (L.pic.auraU) { put(-2, 'auraU', p.x, 0); put(9, 'auraO', p.x, 0); }
    { const [x, y] = chest(-4, -36); cloth(0, 'cape', x, y, lean * .5, v => (Math.sin(t * 2.2 + s - v * 3.4) * 4.2 * idle - gust * 26) * v ** 1.4 - lean * 26 * v * v, o.down ? { sy: .68 } : null); }
    if (L.pic.wearB) { const [x, y] = chest(0, -36); put(.3, 'wearB', x, y, lean * .8); }
    if (H.quiver) { const [x, y] = chest(-15, -30); put(.4, 'quiver', x, y, lean - .42); }
    // the lute hangs on the chest, and both hands go to it
    let lute = null; if (H.lute) { const [x, y] = chest(H.lute[0] + p.fx, H.lute[1] + p.fy + w(2.1, -.9) * .8), a = (H.lute[2] + p.fa) * D + lean + w(2.1, -1.5) * .02; lute = { x, y, a, at: (u, v) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)] }; put(5.6, 'lute', x, y, a); }
    // far arm
    const [fsx, fsy] = chest(...SH[1]), fa = ik(fsx, fsy, ...(lute ? lute.at(2, -34) : chest(H.far[0] + p.fx - 12 + w(1.9, -1.1) * .8, -34 + H.far[1] + p.fy + w(2.1, -.9) * 1.3)), ...ARM, H.bend[1]), fAng = (H.far[2] + p.fa) * D + lean * .5 + w(2.1, -1.5) * .035;
    put(1, 'upper', fsx, fsy, fa.A); if (H.fw && !H.fOver) put(1.1, H.fw, fa.hx, fa.hy, fAng); put(lute ? 5.7 : 1.2, 'fore', fa.ex, fa.ey, fa.B); if (H.fOver) put(1.3, H.fw, fa.hx, fa.hy - 3, fAng);
    let orb = null; if (H.orb) { orb = [hipX - 40 + p.orb * 5, hipY - 66 + w(1.6, .5) * 3.4 + p.orb * .5]; put(3.95, 'skull', orb[0], orb[1], w(1.3, 0) * .12 + p.lean * D * .6); }
    // legs, or shoes under a robe
    if (H.feet) [[H.feet[1] + p.lf, p.uf], [H.feet[0] + p.ln, p.un]].forEach(([x, u], i) => { const fx = x + (H.legs ? p.x * (i ? .25 : .8) : p.x), fy = -9 + u + p.y * (H.legs ? 1 : .6);
      if (H.legs) { const hx = hipX + (i ? -6 : 7), G = ik(hx, hipY + 1, fx, fy, ...LEG, -1); put(2 + i * .3, !i && L.pic.thigh2 ? 'thigh2' : 'thigh', hx, hipY + 1, G.A); put(2.1 + i * .3, 'shin', G.ex, G.ey, G.B); put(2.05 + i * .3, 'foot', G.hx, G.hy, 0); } else put(2, 'foot', fx, fy, 0); });
    cloth(3, 'skirt', hipX, hipY, 0, v => (Math.sin(t * 1.9 + s - v * 2.6 - .8) * (H.legs ? .9 : 1.9) * idle - gust * (H.legs ? 3 : 8)) * v - (H.legs ? 0 : p.x * .55 * v), o.down && !H.legs ? { sy: .62 } : null);
    put(4, 'torso', hipX, hipY, lean, { sx: 1 + br * .012, sy: 1 - lift / 40 });
    if (L.pic.wearN) { const [x, y] = chest(2, -36); put(6.05, 'wearN', x, y, lean); }
    // head and what hangs from it
    const [hx, hy] = chest(...NECK), ha = lean * .45 + (p.head + w(2.1, -.7) * 1.3) * D, hp = (x, y) => [hx + x * Math.cos(ha) - y * Math.sin(ha), hy + x * Math.sin(ha) + y * Math.cos(ha)];
    if (H.scarf) { const [x, y] = hp(-8, 0); calls.push({ z: 3.9, part: 'scarf', x, y, a: ha - .1 + gust * .15, flag: v => Math.sin(t * 4.2 + v * 5) * 4 * v * idle }); }
    if (H.plume) { const [x, y] = hp(...H.plume); put(4.9, 'plume', x, y, ha + w(2.4, -1.6) * .1 + gust * .22); }
    put(5, 'head', hx, hy, ha); put(5.05, 'hair', hx, hy, ha);
    if (H.beard) cloth(5.1, 'beard', hx, hy, ha * .5, v => (Math.sin(t * 2.1 + s - 1.4 - v * 2) * 1.5 * idle - gust * 7) * v);
    if (H.hat) { const [x, y] = hp(1, H.hat); put(5.2, 'hat', x, y, ha + w(2.1, -1.3) * .025 - gust * .05); }
    put(5.3, 'wearH', hx, hy, ha);
    // near arm and its weapon, a beat behind the chest
    const strum = lute && idle ? Math.sin(t * 7 + s) * 2.6 * idle : 0, [nsx, nsy] = chest(...SH[0]), na = ik(nsx, nsy, ...(lute ? lute.at(p.nx + 3 + strum * .5, p.ny + 5 + strum) : chest(H.near[0] - 6 + p.nx + w(1.9, -.8) * .7, -34 + H.near[1] + p.ny + w(2.1, -1.2) * 1.5)), ...ARM, H.bend[0]), nAng = (H.near[2] + p.na) * D + w(2.1, -1.9) * .028;
    put(6, 'upper', nsx, nsy, na.A); if (H.mantle) put(6.05, 'mantle', nsx - 2, nsy - 3, lean); if (H.nw && !H.wOver) put(6.1, H.nw, na.hx, na.hy, nAng); put(6.2, 'fore', na.ex, na.ey, na.B); if (H.wOver) put(6.3, H.nw, na.hx, na.hy, nAng);
    // the bowstring runs from tip to tip, by way of the drawing hand; the arrow lies between the two hands
    if (H.bow) { const B = (x, y) => [fa.hx + x * Math.cos(fAng) - y * Math.sin(fAng), fa.hy + x * Math.sin(fAng) + y * Math.cos(fAng)], rest = B(-17, 0), pull = Math.max(0, Math.min(1, p.str)), n = [rest[0] + (na.hx + 3 - rest[0]) * pull, rest[1] + (na.hy - 1 - rest[1]) * pull];
      calls.push({ z: 5.5, line: [B(-17, -54), n, B(-17, 54)] }); if (p.gone < .5 && !o.down) put(5.55, 'arrow', n[0], n[1], Math.atan2(fa.hy - 1 - n[1], fa.hx - n[0])); }
    if (H.notes && !o.down && !lite) for (let i = 0; i < 3; i++) { const u = ((t * .38 + s + i / 3) % 1 + 1) % 1; calls.push({ z: 8, part: 'note', x: (lute.x + 26 + i * 9 + Math.sin(u * 6 + i) * 6) + p.glow * 6, y: lute.y - 28 - u * 58, a: Math.sin(u * 5 + i * 2) * .3, al: Math.sin(u * Math.PI) * (.55 + Math.min(.45, p.glow * .4)) * (o.calm === 0 ? 0 : 1), f: { sx: 1 + p.glow * .15, sy: 1 + p.glow * .15 } }); }
    calls.sort((a, b) => a.z - b.z);

    c.save(); c.imageSmoothingQuality = 'low'; c.translate(px, py); c.scale(o.flip ? -k : k, k); // the pieces are already the right size
    if (o.shadow !== false) { const air = Math.max(.55, 1 + (p.y - (H.float ? 3 : 0)) / 40), sw = (H.legs ? 42 : 46) * air; c.globalAlpha = air; c.drawImage(glowPic('#000000', [[0, .72], [.2, .72], [.66, .4], [1, 0]]), p.x * .7 + 2 - sw, -sw * .2, sw * 2, sw * .4); c.globalAlpha = 1; }
    for (const d of calls) {
      if (d.line) { c.lineJoin = 'round'; for (const [col, wd] of [['#0b0a10', 2.6], ['#f4efe0', 1.3]]) { c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); c.moveTo(...d.line[0]); c.lineTo(...d.line[1]); c.lineTo(...d.line[2]); c.stroke(); } continue; }
      if (d.al != null) c.globalAlpha = Math.max(0, d.al); piece(c, L, d, q, !lite && d.part !== 'auraU' && d.part !== 'auraO', o.flash, lite ? 4 : 8); if (d.al != null) c.globalAlpha = 1;
    }
    if (!o.down) { const pulse = .72 + .28 * Math.sin(t * 2.7 + s) * idle, G = (x, y, r, col, a) => { c.globalAlpha = Math.max(0, Math.min(1, a)); c.drawImage(glowPic(col), x - r, y - r, r * 2, r * 2); };
      c.save(); c.globalCompositeOperation = 'lighter';
      // the eyes are light and nothing else, so a slow device keeps them while it drops every other glow
      if (H.eyes) for (const e of [3.4, 11.4]) { const [x, y] = hp(e, -17); G(x, y, 6.5 + p.glow, L.glow('#5dffbe'), .8 + pulse * .2); G(x, y, 2.6, '#eafff6', 1); }
      for (const [x, y, r, col, on] of lite ? [] : H.glow || []) { const [bx, by, a] = on === 'n' ? [na.hx, na.hy, nAng] : on === 'f' ? [fa.hx, fa.hy, 0] : on === 'w' ? [fa.hx, fa.hy, fAng] : on === 'l' ? [lute.x, lute.y, lute.a] : [orb[0], orb[1], 0], X = bx + x * Math.cos(a) - y * Math.sin(a), Y = by + x * Math.sin(a) + y * Math.cos(a), rr = r * (.86 + pulse * .2 + p.glow * .32); G(X, Y, rr, L.glow(col), (.62 * pulse + p.glow * .3) * (H.dim || 1)); G(X, Y, rr * .42, '#ffffff', (.3 * pulse + p.glow * .35) * (H.dim || 1)); }
      if (H.guard && !lite && p.glow > .02) G(na.hx + 3, na.hy, 52, L.glow(H.guard), .5 * p.glow);
      c.restore(); }
    c.restore();
    const f = o.flip ? -k : k, far = H.fw === 'bow' ? [fa.hx + 10, fa.hy] : [fa.hx, fa.hy], len = { staff: 66, dagger: 40 }[H.nw] || 0, tip = lute ? lute.at(0, -30) : H.cast === 'far' || !len ? far : [na.hx + Math.sin(nAng) * len, na.hy - Math.cos(nAng) * len];
    return { tip: [px + tip[0] * f, py + tip[1] * k], top: H.top || 0 };
  };

  function piece(c, L, d, q, rim, flash, n) {
    const p = L.pic[d.part], bm = bitmap(L, d.part, q, d.a, rim, flash); c.save(); c.translate(d.x, d.y); if (d.a) c.rotate(d.a); if (d.f) c.scale(d.f.sx || 1, d.f.sy || 1);
    if (d.wave || d.flag) { // cloth: strips, each slid a little further than the one before
      const st = (d.flag ? p.w : p.h) / n, H = bm.height, W = bm.width;
      for (let i = 0; i < n; i++) { const e = i < n - 1 ? .5 : 0; c.save();
        if (d.wave) { const o0 = d.wave(i / n), o1 = d.wave((i + 1) / n); c.transform(1, 0, (o1 - o0) / st, 1, o0, p.b[1] + i * st); c.drawImage(bm, 0, i / n * H, W, Math.min(H / n + e * q, H - i / n * H), p.b[0], 0, p.w, st + e); }
        else { const o0 = d.flag(1 - i / n), o1 = d.flag(1 - (i + 1) / n); c.transform(1, (o1 - o0) / st, 0, 1, p.b[0] + i * st, o0); c.drawImage(bm, i / n * W, 0, Math.min(W / n + e * q, W - i / n * W), H, 0, p.b[1], st + e, p.h); }
        c.restore(); } }
    else c.drawImage(bm, p.b[0], p.b[1], p.w, p.h);
    c.restore();
  }

  // The same hero painted on a picture of its own first. alpha: see-through (beaten, or walking off) without the pieces showing
  // through each other. id: on a slow device the picture is kept and repainted every third frame, a third of the heroes at a time.
  const films = {}; let turnN = 0;
  R.step = () => { turnN++; };
  R.film = (c, id, alpha, name, hue, px, py, k, o) => {
    if (!R.ready(name, hue)) return false; const T = c.getTransform(), z = Math.hypot(T.a, T.b), w = Math.ceil(236 * k * z), h = Math.ceil(224 * k * z), key = [name, hue, w, !!o.flash, !!o.down, !!o.flip].join();
    const f = films[id] = films[id] || { c: canvas(1, 1), n: (Object.keys(films).length) % 3 };
    if (f.key !== key || alpha < 1 || (turnN + f.n) % 3 === 0) {
      if (f.c.width !== w || f.c.height !== h) { f.c.width = w; f.c.height = h; } const x = f.c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(z, 0, 0, z, 0, 0);
      f.r = R.draw(x, name, hue, 116 * k, 210 * k, k, { ...o, shadow: o.shadow !== false && alpha === 1 }); f.key = key; if (!f.r) return false;
    }
    const X = px - 116 * k, Y = py - 210 * k; c.save(); c.imageSmoothingQuality = 'low'; c.globalAlpha = alpha; c.drawImage(f.c, 0, 0, w, h, X, Y, w / z, h / z); c.restore(); return { tip: [f.r.tip[0] + X, f.r.tip[1] + Y], top: f.r.top };
  };
  root.LHRig = R;
})(this);
