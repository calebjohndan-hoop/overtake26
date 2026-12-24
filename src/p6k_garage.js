// =====================================================================================
//  8k. PIT BUILDING — garages, pit wall stands, painted boxes. Everything here stands still: merged into a few meshes.
// =====================================================================================
// all pictures used in the garages share one sheet; pixel rectangles [x0, y0, x1, y1]. The bottom right corner stays white for plain colours.
const GARAGE_TILE = { wall: [2, 2, 1022, 510], back: [1026, 2, 2046, 510], chest: [2, 514, 254, 766], tyre: [2, 770, 254, 1022], shelf: [258, 514, 1022, 896], floor: [1026, 514, 2046, 1534], logos: [2, 1606, 1022, 1736], scr0: [2, 1026, 510, 1312], scr1: [514, 1026, 1022, 1312], scr2: [2, 1316, 510, 1602], scr3: [514, 1316, 1022, 1602] };
const garageAtlas = () => TEX.garage || (TEX.garage = canvasTex(2048, 2048, (g, S) => {
  const r = sideRnd(77), box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, font = (px, w = 800) => { g.font = `${w} ${px}px "Barlow Condensed", system-ui`; }, txt = (s, x, y, px, c, al = 'center', w = 800) => { font(px, w); g.fillStyle = c; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const at = (n, f) => { const [x0, y0, x1, y1] = GARAGE_TILE[n]; g.save(); g.beginPath(); g.rect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4); g.clip(); g.translate(x0, y0); f(x1 - x0, y1 - y0); g.restore(); };
  box(0, 0, S, S, '#fff');
  const shade = (w, h) => { let q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(0,0,0,.42)'); q.addColorStop(0.12, 'rgba(0,0,0,.05)'); q.addColorStop(0.7, 'rgba(0,0,0,.12)'); q.addColorStop(1, 'rgba(0,0,0,.55)'); box(-2, -2, w + 4, h + 4, q); q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, 'rgba(0,0,0,.4)'); q.addColorStop(0.07, 'rgba(0,0,0,0)'); q.addColorStop(0.93, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.4)'); box(-2, -2, w + 4, h + 4, q); };      // light falls off into the corners
  at('wall', (w, h) => {
    box(-2, -2, w + 4, h + 4, '#e9eaec'); for (let k = 0; k <= 8; k++) { box(k * w / 8 - 1.5, 0, 3, h, '#7d8086'); box(k * w / 8 + 1.5, 0, 1.5, h, '#fff'); } box(0, h * 0.31, w, 3, '#7d8086');
    box(0, h * 0.085, w, 7, '#fff'); box(0, h * 0.93, w, h * 0.07, '#55585e'); shade(w, h);
  });
  at('back', (w, h) => {
    box(-2, -2, w + 4, h + 4, '#e9eaec'); for (let k = 0; k <= 10; k++) box(k * w / 10 - 1.5, h * 0.3, 3, h, '#85888e'); box(0, h * 0.3, w, 4, '#85888e'); box(0, h * 0.285, w, 6, '#fff');
    box(w * 0.86, h * 0.42, w * 0.09, h * 0.58, '#3b3e44'); box(w * 0.864, h * 0.43, w * 0.082, h * 0.57, '#6a6e75'); box(w * 0.935, h * 0.7, 5, 26, '#ddd');      // door
    for (const x of [0.03, 0.12]) { box(w * x, h * 0.44, w * 0.08, h * 0.56, '#4a4d54'); for (let k = 0; k < 9; k++) box(w * x + 6, h * 0.47 + k * h * 0.056, w * 0.08 - 12, 3, '#8d9197'); for (let k = 0; k < 14; k++) box(w * x + 10 + r() * 60, h * 0.46 + r() * h * 0.45, 4, 3, r() < 0.5 ? '#7dffb0' : '#ffd27a'); }      // server racks
    shade(w, h);
  });
  at('logos', (w, h) => { g.clearRect(-2, -2, w + 4, h + 4); SPONSORS.slice(0, 8).forEach((s, k) => txt(s, (k % 4 + 0.5) * w / 4, h * (0.27 + (k >> 2) * 0.5), 58, '#fff', 'center')); });
  at('chest', (w, h) => { box(-2, -2, w + 4, h + 4, '#d9dade'); [0.02, 0.13, 0.24, 0.35, 0.5, 0.68].forEach((y, k, A) => { const b = (A[k + 1] || 0.95) - 0.012; for (const x of k < 4 ? [0.03, 0.52] : [0.03]) { const ww = k < 4 ? 0.45 : 0.94; box(x * w, y * h, ww * w, (b - y) * h, '#f4f4f6'); box(x * w, b * h - 3, ww * w, 3, '#6d7076'); box((x + ww * 0.12) * w, y * h + 5, ww * 0.76 * w, 7, '#8a8e95'); box((x + ww * 0.12) * w, y * h + 10, ww * 0.76 * w, 3, '#3c3f45'); } }); box(0, h * 0.95, w, h * 0.06, '#33363b'); });
  at('tyre', (w, h) => { const c = w / 2, ring = (r0, col) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, r0 * c, 0, 7); g.fill(); }; box(-2, -2, w + 4, h + 4, '#101113'); ring(0.9, '#fff'); ring(0.83, '#101113'); ring(0.66, '#3d4046'); ring(0.62, '#17181b'); g.strokeStyle = '#3f434a'; g.lineWidth = 7; for (let k = 0; k < 9; k++) { const a = k * 0.698; g.beginPath(); g.moveTo(c + Math.cos(a) * 18, c + Math.sin(a) * 18); g.lineTo(c + Math.cos(a) * 76, c + Math.sin(a) * 76); g.stroke(); } ring(0.13, '#8d929a'); });
  at('shelf', (w, h) => {
    box(-2, -2, w + 4, h + 4, '#34373d'); for (let y = 12; y < h; y += 16) for (let x = 12; x < w; x += 16) box(x, y, 3, 3, '#1b1d20');
    for (let k = 0; k < 15; k++) { const x = 24 + k * w / 15.6, l = 60 + (k % 5) * 14; box(x, 26, 9, l, '#aeb3ba'); g.fillStyle = '#c6cad0'; g.beginPath(); g.arc(x + 4.5, 26, 13, 0, 7); g.arc(x + 4.5, 26 + l, 10, 0, 7); g.fill(); g.fillStyle = '#34373d'; g.beginPath(); g.arc(x + 4.5, 26, 6, 0, 7); g.fill(); }
    for (let k = 0; k < 10; k++) { const x = 30 + k * w / 10.2; box(x, 176, 14, 34, ['#c8232b', '#e0a21a', '#2f6fd0'][k % 3]); box(x + 5, 210, 4, 54, '#b9bec5'); } for (let k = 0; k < 6; k++) { box(12 + k * w / 6, h - 92, w / 6 - 24, 78, ['#24272c', '#a81f27', '#d9dce0'][k % 3]); box(30 + k * w / 6, h - 66, w / 6 - 60, 18, '#f3f3f3'); }
  });
  at('floor', (w, h) => {
    box(-2, -2, w + 4, h + 4, '#777c84'); for (let k = 0; k < 2600; k++) box(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2, r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)');
    for (const qq of [2.2, 5.2, 8.2, 11.2]) for (const x of [0.24, 0.76]) { const y = h * (1 - qq / 13.5), q = g.createRadialGradient(0, 0, 4, 0, 0, w * 0.24); q.addColorStop(0, 'rgba(255,255,255,.62)'); q.addColorStop(0.35, 'rgba(255,255,255,.26)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.translate(x * w, y); g.scale(1, 0.42); g.fillStyle = q; g.fillRect(-w / 2, -h, w, h * 2); g.restore(); }
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 7; g.strokeRect(w * 0.27, h * 0.36, w * 0.46, h * 0.6); for (const [x, y] of [[0.3, 0.88], [0.7, 0.88], [0.3, 0.45], [0.7, 0.45]]) { g.fillStyle = 'rgba(20,21,24,.35)'; g.fillRect((x - 0.03) * w, (y - 0.03) * h, w * 0.06, h * 0.06); }
    const q = g.createLinearGradient(0, 0, w, 0); for (const [p, a] of [[0, 0.5], [0.12, 0], [0.88, 0], [1, 0.5]]) q.addColorStop(p, `rgba(0,0,0,${a})`); box(-2, -2, w + 4, h + 4, q);
  });
  const COL = ['#ff4d4d', '#38d6ff', '#ffd84a', '#59e38a', '#d27bff'], bg = (w, h, t) => { box(-2, -2, w + 4, h + 4, '#070b12'); box(0, 0, w, 30, '#14202f'); txt(t, 12, 16, 22, '#cfe3ff', 'left'); };
  at('scr0', (w, h) => { bg(w, h, 'TELEMETRY'); for (let c = 0; c < 4; c++) { const y0 = 42 + c * 60; g.strokeStyle = '#1b2838'; g.lineWidth = 1; g.strokeRect(10, y0, w - 20, 52); for (const o of [0, 1]) { g.strokeStyle = COL[(c + o * 2) % 5]; g.lineWidth = 2.5; g.beginPath(); for (let x = 0; x <= 80; x++) { const v = 0.5 + 0.3 * Math.sin(x * 0.21 * (1 + c * 0.4) + c + o * 0.25) + 0.16 * Math.sin(x * 0.63 + c * 2 + o * 0.3); g.lineTo(10 + x * (w - 20) / 80, y0 + 50 - v * 46); } g.stroke(); } } });
  at('scr1', (w, h) => { bg(w, h, 'TIMING'); for (let k = 0; k < 11; k++) { const y = 46 + k * 21.5; if (k % 2) box(0, y - 10, w, 21, '#0e1724'); txt(String(k + 1), 24, y, 19, '#fff'); box(42, y - 8, 5, 16, COL[(k * 3) % 5]); txt('CAR ' + (4 + k * 7) % 99, 58, y, 19, '#e9eef5', 'left'); for (let s = 0; s < 3; s++) txt((26 + s * 4 + r() * 2).toFixed(3), 210 + s * 88, y, 18, ['#ffd84a', '#59e38a', '#d27bff'][r() * 3 | 0], 'left', 600); txt('+' + (k * 1.7 + r()).toFixed(1), w - 12, y, 18, '#9fb0c4', 'right', 600); } });
  at('scr2', (w, h) => { bg(w, h, 'TRACK'); const pt = a => [w * 0.36 + Math.cos(a) * (120 + 34 * Math.sin(a * 3)), h * 0.56 + Math.sin(a) * (78 + 22 * Math.cos(a * 2 + 1))]; g.strokeStyle = '#e8eef6'; g.lineWidth = 7; g.beginPath(); for (let a = 0; a <= 6.3; a += 0.08) g.lineTo(...pt(a)); g.closePath(); g.stroke(); for (let k = 0; k < 9; k++) { g.fillStyle = COL[k % 5]; g.beginPath(); g.arc(...pt(k * k * 0.31), 8, 0, 7); g.fill(); } for (let k = 0; k < 6; k++) { box(w * 0.74, 50 + k * 36, 116, 26, '#142030'); box(w * 0.74, 50 + k * 36, 30 + r() * 80, 26, COL[k % 5]); } });
  at('scr3', (w, h) => { bg(w, h, 'TYRES'); for (let k = 0; k < 4; k++) { const x = 40 + (k % 2) * 130, y = 48 + (k >> 1) * 116, q = g.createLinearGradient(x, 0, x + 62, 0); ['#2f8cff', '#4be08a', '#ffd84a', '#ff5a3c'].forEach((c, i) => q.addColorStop(k % 2 ? 1 - i / 3 : i / 3, c)); box(x, y, 62, 96, q); txt(String(92 + (r() * 16 | 0)), x + 31, y + 50, 30, '#05070b'); } for (let k = 0; k < 14; k++) { const v = 40 + r() * 120; box(300 + k * 14.5, h - 24 - v, 10, v, k < 9 ? '#38d6ff' : '#ffd84a'); } });
}));
const SKIN = ['#e3bb98', '#c8936d', '#8f5b3c', '#f0cdb0', '#a8714d', '#6e4429'];
// Pit building and pit lane as at a Grand Prix: open, lit garages (two bays per team) with branded walls, tyre racks,
// overhead monitors, engineering desks and waiting mechanics; team stands on the pit wall with engineers on headsets;
// painted boxes, speed-limit lines with 80 signs, and the pit-exit light. All static: merged into a few meshes.
function buildPitComplex(T, G, std, add, night) {
  const P = T.pit, sgn = P.sign, pw = i => sgn > 0 ? T.wl[i] : T.wr[i];
  const inPit = i => fwdDist(T, P.sEntry, i * T.ds) < (P.tunnel ? P.len - P.rampOut : P.len);   // a tunnel exit road is drawn by buildPitTunnel
  const lim = i => P.lim ? P.lim[i] : 1e4;
  if (P.tunnel) buildPitTunnel(T, std, add);                                                  // the lane hugs the track through tight corners
  add(strip(T, { mask: inPit, a: i => sgn * pw(i), b: i => sgn * Math.max(pw(i) + 0.5, Math.min(P.laneOff + 7.6, lim(i) + 2.5)), ha: () => -0.01, hb: () => -0.01, uMeters: 7, vLen: 7 }), R3.ground.pit());
  add(strip(T, { mask: i => inPit(i) && lim(i) > P.laneOff + 2, a: i => sgn * (P.laneOff + 1.6), b: i => sgn * (P.laneOff + 1.8), ha: () => 0.01, hb: () => 0.01 }), std({ color: 0xf2f2f2 }));   // fast lane | working lane
  const lineAt = i => { const r = fwdDist(T, P.sEntry, i * T.ds); return r < P.len ? pitLineQ(T, r) : null; };
  add(strip(T, { mask: i => lineAt(i) != null, a: i => sgn * (lineAt(i) - 0.12), b: i => sgn * (lineAt(i) + 0.12), ha: () => 0.012, hb: () => 0.012 }), std({ color: 0xf2f2f2 }));   // the solid entry / exit line: crossing it costs 5 s
  const K = new Kit(), glass = new Kit(), IN = new Kit(), GLOW = new Kit(), signs = [], people = new Bystanders(), rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const garage = P.laneOff + 7.5, depth = 13.5, roomH = 5.4;
  // frame at arc length s: a = metres along the track, q = metres from the centre line toward the pit side, h = height
  const frame = s => { const f = sampleTrack(T, s, {}); f.s0 = s; f.yaw = Math.atan2(f.ty, f.tx); f.at = (a, q, h) => new THREE.Vector3(f.x + f.tx * a + f.nx * sgn * q, f.h + h, -(f.y + f.ty * a + f.ny * sgn * q)); f.pt = (a, q) => [f.x + f.tx * a + f.nx * sgn * q, f.y + f.ty * a + f.ny * sgn * q]; return f; };   // exact (interpolated) frame: bays tile without gaps
  // a flat panel with a picture from the garage atlas; dir: 'lane' faces the pit lane, 'in' faces the garage, 1 / -1 face along the track
  const tile = (kit, F, a, q, h, w, t, dir, name, col = '#ffffff') => { const [x0, y0, x1, y1] = GARAGE_TILE[name], g = name === 'tyre' ? new THREE.CircleGeometry(w / 2, 20) : new THREE.PlaneGeometry(w, t), U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, lerp(x0, x1, U.getX(i)) / 2048, 1 - lerp(y1, y0, U.getY(i)) / 2048); const m = new THREE.Matrix4(); if (dir === 'floor') m.makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationY(sgn > 0 ? 0 : Math.PI)); else m.makeRotationY(dir === 'lane' ? (sgn > 0 ? 0 : Math.PI) : dir === 'in' ? (sgn > 0 ? Math.PI : 0) : dir * Math.PI / 2); kit.add(g, col, undefined, m.premultiply(boxM(F, a, q, h)), 'keep'); };
  const boxM = (F, a, q, h) => new THREE.Matrix4().makeRotationY(F.yaw).setPosition(F.at(a, q, h));
  const facing = (F, dirSign) => Math.atan2(F.ny * sgn * dirSign, F.nx * sgn * dirSign);   // +1: toward the garages, -1: toward the track
  const figM = (F, a, q, h, dirSign) => new THREE.Matrix4().makeRotationY(facing(F, dirSign)).setPosition(F.at(a, q, h));
  const look = (team, k, extra) => Object.assign({ suit: crewSuit(team), legs: k % 3 ? '#15171c' : crewSuit(team), skin: SKIN[k % SKIN.length], hands: SKIN[k % SKIN.length], cap: team.c1 }, extra || {});
  const B = (kit, F, a, q, h, sx, sy, sz, col, pbr) => kit.add(new THREE.BoxGeometry(sx, sy, sz), col, pbr || [0.7, 0, 0], boxM(F, a, q, h));
  const rko = roadKeepOut(T);
  const onRoad = (F, a0, a1, q0, q1) => { const ni = trackIdx(T, F.s0); for (let a = a0; a <= a1 + 1e-6; a += Math.max(0.5, (a1 - a0) / 3)) for (let q = q0; q <= q1 + 1e-6; q += Math.max(0.5, (q1 - q0) / 4)) { const [x, y] = F.pt(a, q); if (!rko.free(x, y, 0.6, ni, 30)) return true; } return false; };   // its own section (the pit straight) excluded
  for (let k = -3; k < 25; k++) {
    const s = (P.sEntry + P.boxStart + k * P.boxSpacing) % T.L, F = frame(s), mid = f => f.at(0, garage + depth / 2, 0), W = (mid(F).distanceTo(mid(frame(s - P.boxSpacing))) + mid(F).distanceTo(mid(frame(s + P.boxSpacing)))) / 2;      // on a curved pit lane the bays are narrower or wider than the boxes in front
    const team = k >= 0 && k < 22 ? TEAMS[Math.floor(k / 2)] : null;
    if (lim(F.i) < P.laneOff + 5.4 || onRoad(F, -W / 2, W / 2, garage, garage + depth + 1)) continue;                         // a part of the lap runs here: no building on it
    B(K, F, 0, garage + depth / 2, 9.5, W * 1.002, 0.5, depth + 2, '#b9bec6', [0.5, 0.5, 0]);                       // roof
    glass.add(new THREE.BoxGeometry(W * 0.96, 3, depth - 0.4), '#ffffff', [0.05, 0.9, 1], boxM(F, 0, garage + depth / 2, 7.6));   // hospitality level
    B(K, F, 0, garage + depth / 2, roomH + 0.35, W * 1.002, 0.7, depth, '#2c3038', [0.8, 0.1, 0]);                   // floor slab between levels
    if (!team) { B(K, F, 0, garage + depth / 2, roomH / 2, W * 1.002, roomH, depth, '#2c3038', [0.8, 0.1, 0]); continue; }   // service rooms at the ends
    const c1 = team.c1, c2 = team.c2 || '#dddddd', first = k % 2 === 0;
    // the open bay
    const dark = first ? '#23272e' : c1;
    B(IN, F, 0, garage + depth / 2, 0.005, W, 0.01, depth, '#5d6269'); tile(IN, F, 0, garage + depth / 2, 0.02, W, depth, 'floor', 'floor', '#b2b7be');      // polished floor with the ceiling lights in it
    tile(IN, F, 0, garage + depth - 0.1, roomH / 2, W, roomH, 'lane', 'back', c1);                                       // back wall: team panels, displays, door
    B(IN, F, -W / 2 + 0.08, garage + depth / 2, roomH / 2, 0.16, roomH, depth, dark);                                    // partitions
    tile(IN, F, -W / 2 + 0.17, garage + depth / 2, roomH / 2, depth, roomH, 1, 'wall', dark); tile(IN, F, W / 2 - (k === 21 ? 0.17 : 0.01), garage + depth / 2, roomH / 2, depth, roomH, -1, 'wall', first && k !== 21 ? c1 : '#23272e');
    const ink = c => { const q = new THREE.Color(c); return 0.2126 * q.r + 0.7152 * q.g + 0.0722 * q.b > 0.35 ? '#15171b' : '#ffffff'; };
    for (const e of [1, -1]) tile(IN, F, -e * (W / 2 - 0.2), garage + 7.2, 4.05, 7, 0.89, e, 'logos', ink(e > 0 || k === 21 ? dark : first ? c1 : '#23272e')); tile(IN, F, 0, garage + depth - 0.13, 2.7, W * 0.5, W * 0.0637, 'lane', 'logos', ink(c1));
    if (k === 21) B(IN, F, W / 2 - 0.08, garage + depth / 2, roomH / 2, 0.16, roomH, depth, '#1e2127');
    B(K, F, 0, garage + 0.3, roomH + 0.05, W, 0.6, 0.6, c1, PAINT);                                                   // header beam over the open front
    B(IN, F, 0, garage + depth / 2, roomH - 0.02, W, 0.04, depth, '#2a2d33');                                         // ceiling, light panels in frames, cable trays
    for (const qq of [2.2, 5.2, 8.2, 11.2]) for (const a of [-W * 0.26, W * 0.26]) { B(IN, F, a, garage + qq, roomH - 0.09, W * 0.42, 0.1, 0.62, '#60656d'); B(GLOW, F, a, garage + qq, roomH - 0.13, W * 0.39, 0.05, 0.48, '#ffffff'); }
    for (const a of [-W * 0.04, W * 0.04]) B(IN, F, a, garage + depth / 2, roomH - 0.3, 0.05, 0.05, depth - 1, '#8b9098');
    // equipment gantry over the car bay: beam on hangers, screens, air lines on reels
    B(IN, F, 0, garage + 4.5, 3.75, W * 0.86, 0.1, 0.24, '#c9ced5'); for (const a of [-W * 0.4, 0, W * 0.4]) B(IN, F, a, garage + 4.5, 4.6, 0.06, 1.7, 0.06, '#8b9098');
    [-W * 0.27, 0, W * 0.27].forEach((a, n) => { B(IN, F, a, garage + 4.5, 3.32, 1.24, 0.74, 0.07, '#0d0e11'); tile(GLOW, F, a, garage + 4.45, 3.32, 1.16, 0.66, 'lane', 'scr' + ((k + n) % 4)); });
    for (const a of [-W * 0.13, W * 0.13]) { IN.add(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 14), '#4a4f57', undefined, boxM(F, a, garage + 4.5, 3.55).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))); B(IN, F, a + 0.1, garage + 4.5, 2.75, 0.02, 1.5, 0.02, '#15171b'); }
    for (const side of [-1, 1]) {
      const ra = side * (W / 2 - 0.62);
      for (const qq of [7.7, 11.3]) for (const da of [-0.3, 0.3]) B(IN, F, ra + da, garage + qq, 1.15, 0.05, 2.3, 0.05, '#9aa0a8');      // tyre rack: tube frame, sets in heated blankets
      for (let r = 0; r < 3; r++) {
        for (const da of [-0.24, 0.24]) B(IN, F, ra + da, garage + 9.5, 0.13 + r * 0.74, 0.04, 0.04, 3.6, '#9aa0a8');
        for (let n = 0; n < 5; n++) {
          const cq = garage + 8.06 + n * 0.72, ch = 0.49 + r * 0.74, bare = r === 2 && n > 2;
          IN.add(new THREE.CylinderGeometry(0.345, 0.345, 0.38, 18), bare ? '#17181a' : c1, undefined, boxM(F, ra, cq, ch).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
          tile(IN, F, ra - side * 0.195, cq, ch, 0.68, 0.68, -side, 'tyre', ['#ff4038', '#ffd21a', '#ffffff'][(n + r) % 3]);
        }
      }
      tile(IN, F, side * (W / 2 - 0.2), garage + 4.9, 2.35, 2.6, 1.3, -side, 'shelf');                                     // hand tools above the bench
      for (const qq of [2.1, 3.5, 4.9]) { B(IN, F, side * (W / 2 - 0.5), garage + qq, 0.55, 0.62, 0.98, 1.3, qq === 3.5 ? '#2a2d33' : c1); tile(IN, F, side * (W / 2 - 0.5) - side * 0.315, garage + qq, 0.55, 1.26, 0.94, -side, 'chest', qq === 3.5 ? '#4a4f58' : c1); B(IN, F, side * (W / 2 - 0.5), garage + qq, 1.06, 0.66, 0.05, 1.34, '#b9bec6'); }
    }
    { const [bx, by] = F.pt(0, garage + depth - 0.12); signs.push({ team, x: bx, y: by, h: F.h + 4.2, yaw: F.yaw, len: W * 0.72, sz: 0.62 }); }   // team name on the back wall
    // engineering desk at the back: two engineers on headsets facing their screens
    B(IN, F, 0, garage + depth - 1.0, 0.76, W * 0.6, 0.05, 0.9, '#d4d8dd'); B(IN, F, 0, garage + depth - 0.75, 0.38, W * 0.58, 0.72, 0.05, '#23262c');
    for (const a of [-W * 0.15, W * 0.15]) {
      for (const [dx, dy] of [[-0.31, 0], [0.31, 0], [0, 0.42]]) { B(IN, F, a + dx, garage + depth - 0.7, 1.06 + dy, 0.6, 0.38, 0.04, '#0e0f12'); tile(GLOW, F, a + dx, garage + depth - 0.73, 1.06 + dy, 0.56, 0.34, 'lane', 'scr' + ((k + (dx > 0 ? 1 : dy ? 2 : 3)) % 4)); }
      people.add('sit', figM(F, a, garage + depth - 1.95, 0, 1), look(team, k * 3 + (a > 0 ? 1 : 0)));
    }
    // mechanics waiting at the garage entrance (they come out when the car is called in)
    for (const [a, pose] of [[-W * 0.28, 'arms'], [W * 0.3, 'stand']]) people.add(pose, figM(F, a + (rnd() - 0.5) * 0.6, garage + 1.4 + rnd() * 1.5, 0, -1), look(team, k * 5 + (a > 0 ? 2 : 0)));
    // overhead release-light boom over the box (the lights hang in front of the driver)
    B(K, F, 3.05, (P.laneOff + 3.2 + garage) / 2, 2.85, 0.12, 0.12, garage - P.laneOff - 3.2, '#2b2e34');
    B(K, F, 3.05, P.laneOff + 3.25, 2.55, 0.05, 0.6, 0.05, '#2b2e34');
    // painted pit box: outline and the team-coloured stop line the nose aims for
    const bq = P.laneOff + 3.4;
    B(K, F, 0.1, bq + 1.25, 0.004, 6.4, 0.012, 0.1, '#f2f2f2'); B(K, F, 0.1, bq - 1.25, 0.004, 6.4, 0.012, 0.1, '#f2f2f2');
    B(K, F, -3.05, bq, 0.004, 0.1, 0.012, 2.6, '#f2f2f2'); B(K, F, 3.3, bq, 0.004, 0.32, 0.012, 2.6, c1);
    if (first) {
      const [gx, gy] = F.pt(W / 2, garage + 0.05);
      signs.push({ team, x: gx, y: gy, h: F.h + roomH + 0.05, yaw: F.yaw, len: W * 1.8, sz: 0.5 });
      // team stand on the pit wall, opposite the garages: engineers in a row on headsets, facing the track
      const Fw = frame(s + P.boxSpacing / 2), L = Math.min(7.5, P.boxSpacing * 1.6), q0 = P.wallOff + 0.25, nSeat = Math.max(3, Math.floor(L / 1.05));
      const wallStand = !onRoad(Fw, -L / 2, L / 2, q0, q0 + 2.6);
      if (wallStand) {
      B(K, Fw, 0, q0 + 1.3, 0.5, L, 1.0, 2.6, '#30343b', [0.8, 0.1, 0]);                                           // raised platform
      B(K, Fw, 0, q0 + 0.45, 1.36, L, 0.06, 0.85, '#202329');                                                      // desk
      for (let n = 0; n < nSeat; n++) {
        const a = -L / 2 + (n + 0.5) * L / nSeat;
        B(K, Fw, a, q0 + 0.2, 1.75, L / nSeat * 0.86, 0.5, 0.05, '#0e0f12'); tile(GLOW, Fw, a, q0 + 0.23, 1.75, L / nSeat * 0.8, 0.45, 'in', 'scr' + ((n + k) % 4));
        people.add('sit', figM(Fw, a, q0 + 1.12, 1.0, -1), look(team, k + n));
      }
      for (const a of [-L / 2, L / 2]) for (const q of [q0, q0 + 2.5]) B(K, Fw, a, q, 2.3, 0.08, 2.6, 0.08, '#24272d');   // canopy posts
      B(K, Fw, 0, q0 + 1.25, 3.6, L + 0.4, 0.14, 3.0, c1, PAINT);                                                  // canopy in team colour
      B(K, Fw, 0, q0 + 2.6, 1.55, L, 1.1, 0.08, c1, PAINT);                                                       // back panel (pit-lane side)
      { const [sx, sy] = Fw.pt(0, q0 + 2.65); signs.push({ team, x: sx, y: sy, h: Fw.h + 1.6, yaw: Fw.yaw, len: L * 0.9, sz: 0.55, flip: true }); }
      }
    }
  }
  // speed-limit lines across the pit lane (start and end of the limiter zone) with 80 signs, and the pit-exit light
  const limTex = canvasTex(128, 128, g => { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.lineWidth = 14; g.strokeStyle = '#d71920'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.fillStyle = '#111'; g.font = '900 54px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(P.limitKph), 64, 68); });
  for (const rel of [P.rampIn, P.len - P.rampOut]) {
    const F = frame(P.sEntry + rel), wq = (P.wallOff + P.laneOff + 6.5) / 2, wd = P.laneOff + 6.5 - P.wallOff;
    B(K, F, 0, wq, 0.006, 0.25, 0.012, wd, '#f2f2f2'); B(K, F, 0.6, wq, 0.006, 0.25, 0.012, wd, '#f2f2f2');
    for (const q of [P.wallOff + 0.4, P.laneOff + 6.2]) {
      B(K, F, 0.3, q, 1.0, 0.07, 2.0, 0.07, '#9aa0a8');
      const sg = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), plainBack(new THREE.MeshBasicMaterial({ map: limTex, toneMapped: false, side: THREE.DoubleSide })));
      sg.position.copy(F.at(0.25, q, 2.2)); sg.rotation.y = F.yaw - Math.PI / 2; G.add(sg);
    }
  }
  {
    const F = frame(P.sEntry + P.len - P.rampOut + 8), q = P.laneOff + 5.8;
    B(K, F, 0, q, 1.6, 0.14, 3.2, 0.14, '#2b2e34'); B(K, F, 0, q, 3.3, 0.3, 0.75, 0.42, '#111215');
    B(GLOW, F, -0.16, q - 0.1, 3.5, 0.02, 0.22, 0.22, '#3a0b0b'); B(GLOW, F, -0.16, q - 0.1, 3.12, 0.02, 0.22, 0.22, '#22ff66');   // red off, green on
  }
  add(K.build(), pbrMaterial({ clearcoat: 0 }), true, true);
  add(glass.build(), new THREE.MeshPhysicalMaterial({ map: TEX.glass, color: 0x9fb6cc, roughness: 0.08, metalness: 0.6, envMapIntensity: 1.5 }));
  {                                                            // garage interiors: flood-lit (no roof shadow, plus a floodlight term on top of the sun/sky)
    const im = new THREE.MeshLambertMaterial({ vertexColors: true, map: garageAtlas(), alphaTest: 0.4 });
    im.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * (0.38 + 0.18 * inverseTransformDirection(normal, viewMatrix).y);\n#include <opaque_fragment>'); };
    add(IN.build(), im, false, false);
  }
  people.build(G); add(GLOW.build(), new THREE.MeshBasicMaterial({ vertexColors: true, map: garageAtlas(), toneMapped: false }), false, false);
  const tex = {};
  for (const sg of signs) {
    const c = new THREE.Color(sg.team.c1), light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.45;
    const t = tex[sg.team.id] || (tex[sg.team.id] = textTex(sg.team.name.toUpperCase(), sg.team.c1, light ? '#111317' : '#ffffff', 1024, 96, '800 58px "Barlow Condensed", system-ui'));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sg.len * 0.92, sg.sz), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    const off = 0.18 * -sgn * (sg.flip ? -1 : 1); m.position.set(sg.x + Math.cos(sg.yaw + Math.PI / 2) * off, sg.h, -(sg.y + Math.sin(sg.yaw + Math.PI / 2) * off));
    m.rotation.y = sg.yaw + ((sgn > 0) !== !!sg.flip ? 0 : Math.PI); G.add(m);                      // garage signs face the pit lane, stand signs face the garages
  }
}
