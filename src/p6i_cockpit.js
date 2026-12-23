// =====================================================================================
//  8i. THE COCKPIT — steering wheel, gloved hands, arms that follow the wheel, working mirrors, and the driver's head.
//      Wheel axes: +x the car's left, +y up, +z forward (the driver looks at the -z side).
// =====================================================================================
const WHEEL_AT = [0, 0.605, 0.41, 0.34], ARM = { up: 0.255, fore: 0.235, sh: [0.178, 0.56, -0.05], wrist: [0.163, -0.052, -0.058] };
const DASH = { x: 0.05, y0: -0.008, y1: 0.054, z: -0.0262 }, FACE = { x: 0.112, y0: -0.094, y1: 0.074 };
function cockpitShape({ surf, tube, ring, oval, span, cap, q, level, BLACK, STEEL }) {
  const ST = { part: 'steer' }, near = level < 2, RUB = { ...ST, kind: 'plain', col: [0.02, 0.02, 0.021], pbr: [0.86, 0, 0] }, disc = (x, y, r, z0, z1, o, n = q(14, 10, 6), knurl = 0) => { const R = (k, z) => ring(n, a => [x + Math.cos(a) * r * k * (1 + knurl * (Math.round(a / 6.283 * n) % 2)), y + Math.sin(a) * r * k, z]); surf([R(1, z0), R(1, z1), R(0.86, z1 - 0.0012), R(0.0001, z1 - 0.0012)], { ...ST, kind: 'plain', sign: 0, ...o }); };
  const tip = u => u > 0.92 ? Math.sqrt(Math.max(0, 1 - ((u - 0.92) / 0.08) ** 2)) : 1;                                   // rounded end
  // body: flat-topped plate with rounded corners
  const H = [[0, 0.057], [0.035, 0.0575], [0.066, 0.06], [0.086, 0.066], [0.099, 0.067], [0.107, 0.061], [0.11, 0.046], [0.107, 0.02], [0.104, -0.01], [0.104, -0.036], [0.1, -0.056], [0.088, -0.073], [0.07, -0.083], [0.04, -0.089], [0, -0.09]], line = [...H, ...H.slice(1, -1).reverse().map(([x, y]) => [-x, y]), H[0]], layer = (k, z) => line.map(([x, y]) => [x * k, y * k, z]);
  surf([layer(0.955, -0.0195), layer(1, -0.013), layer(1, 0.01), layer(0.92, 0.018), layer(0.0001, 0.018)], ST);
  surf([layer(0.0001, -0.0195), layer(0.5, -0.0195), layer(0.955, -0.0195)], { ...ST, kind: 'face', flat: true, sign: 0 });
  // screen in a raised bezel
  const by = (DASH.y0 + DASH.y1) / 2, bh = (DASH.y1 - DASH.y0) / 2, bez = (k, z) => oval(q(28, 20, 8), DASH.x + 0.006 - k, bh + 0.006 - k, (a, b) => [a, by + b, z]);
  surf([bez(0, -0.0195), bez(0, -0.024), bez(0.0025, -0.026), bez(DASH.x, -0.026)], { ...ST, kind: 'plain', col: BLACK, pbr: [0.35, 0, 0.5], sign: 0 });
  surf([DASH.x, -DASH.x].map(x => [[x, DASH.y0, DASH.z], [x, DASH.y1, DASH.z]]), { ...ST, kind: 'display', flat: true, sign: 1 });
  for (const s of [1, -1]) {
    tube([[s * 0.1, 0.064, 0.0], [s * 0.126, 0.055, -0.003], [s * 0.139, 0.02, -0.005], [s * 0.138, -0.025, -0.005], [s * 0.124, -0.063, -0.003], [s * 0.094, -0.077, 0.0]], 0.0165, 0.0155, { ...RUB, up: [0, 0, 1], taper: u => tip(u) * tip(1 - u) }, q(12, 8, 5), q(6, 4, 1));
    if (!near) continue;
    const C = [[0.75, 0.03, 0.02], [0.03, 0.42, 0.12], [0.75, 0.5, 0.03], [0.03, 0.16, 0.7], [0.7, 0.7, 0.72], [0.75, 0.25, 0.02]];
    [[0.071, 0.045], [0.071, 0.024], [0.071, 0.003], [0.071, -0.018], [0.091, 0.05], [0.091, 0.03]].forEach(([x, y], k) => { disc(s * x, y, 0.0085, -0.0195, -0.0222, { col: BLACK }); disc(s * x, y, 0.0062, -0.0222, -0.0272, { col: C[(k + (s > 0 ? 0 : 3)) % 6], pbr: [0.4, 0, 0.4] }); });
    disc(s * 0.046, -0.05, 0.0135, -0.0195, -0.034, { col: [0.03, 0.03, 0.032], pbr: [0.5, 0.2, 0] }, q(28, 18, 6), 0.09); disc(s * 0.079, -0.047, 0.0095, -0.0195, -0.031, { col: s > 0 ? [0.5, 0.06, 0.02] : [0.02, 0.16, 0.5], pbr: [0.5, 0.2, 0] }, q(24, 16, 6), 0.09);
    surf([[s * 0.0445, 0], [s * 0.0475, 0]].map(([x]) => [[x, -0.05, -0.0354], [x, -0.0385, -0.0354]]), { ...ST, kind: 'plain', flat: true, col: [0.8, 0.8, 0.8], sign: s > 0 ? -1 : 1 });
    tube([[s * 0.05, 0.02, 0.032], [s * 0.1, 0.02, 0.033], [s * 0.132, 0.018, 0.028]], 0.024, 0.002, { ...ST, up: [0, 0, 1] });                     // shift paddle
    tube([[s * 0.055, -0.045, 0.032], [s * 0.115, -0.05, 0.03]], 0.018, 0.002, { ...ST, up: [0, 0, 1] });                                         // clutch paddle
    // the hand: palm outside the grip, fingers round the back, thumb along the front
    const G = { ...ST, kind: 'suit', zone: 2, up: [0, 0, 1], ao: 1.6 };
    tube([[s * 0.163, -0.062, -0.062], [s * 0.166, -0.04, -0.05], [s * 0.168, -0.012, -0.034], [s * 0.167, 0.012, -0.022]], 0.029, 0.017, { ...G, up: [1, 0, 0], taper: u => 0.95 + 0.14 * Math.sin(u * 2.8) - 0.12 * u }, q(18, 12, 6));
    [0.05, 0.0275, 0.005, -0.0165].forEach((y, k) => { const r = [0.0104, 0.0112, 0.011, 0.0098][k]; tube([[s * 0.168, y - 0.022, -0.036], [s * 0.1765, y - 0.008, -0.027], [s * 0.177, y - 0.001, -0.006], [s * 0.164, y, 0.0165], [s * 0.138, y + 0.001, 0.0235], [s * 0.118, y + 0.001, 0.015]], r, r, { ...G, taper: u => (1.02 - u * 0.16) * (1 + 0.1 * Math.exp(-(((u - 0.2) / 0.06) ** 2)) + 0.07 * Math.exp(-(((u - 0.52) / 0.05) ** 2))) }, q(12, 8, 5)); });
    tube([[s * 0.163, -0.042, -0.05], [s * 0.152, -0.018, -0.046], [s * 0.14, 0.002, -0.034], [s * 0.127, 0.022, -0.0295]], 0.0135, 0.0125, { ...G, taper: u => (1.25 - u * 0.36) * (1 + 0.08 * Math.exp(-(((u - 0.62) / 0.07) ** 2))) * tip(u) }, q(14, 9, 5), q(9, 5, 1));
  }
  if (!near) return;
  disc(0, -0.056, 0.0145, -0.0195, -0.033, { col: [0.5, 0.36, 0.03], pbr: [0.5, 0.2, 0] }, q(28, 18, 6), 0.09); surf([0.0015, -0.0015].map(x => [[x, -0.056, -0.0344], [x, -0.0435, -0.0344]]), { ...ST, kind: 'plain', flat: true, col: [0.8, 0.8, 0.8], sign: 1 });
  surf([[0.026, 0.018], [0.026, 0.05], [0.02, 0.06], [0.02, 0.2]].map(([r, z]) => ring(q(18, 12, 6), a => [Math.cos(a) * r, Math.sin(a) * r, z])), { ...ST, kind: 'plain', col: STEEL, pbr: [0.35, 1, 0], sign: 0 });
  // sleeves, along +z from the shoulder and from the elbow
  const sleeve = (part, L, r0, r1, bulge) => surf(span(q(22, 14, 6), v => ring(q(20, 14, 7), a => { const u = clamp((v - 0.06) / 0.88, 0, 1), e = v < 0.06 ? Math.sqrt(1 - (1 - v / 0.06) ** 2) : v > 0.94 ? Math.sqrt(Math.max(0, 1 - ((v - 0.94) / 0.06) ** 2)) : 1, r = (lerp(r0, r1, u) + bulge * Math.sin(u * Math.PI)) * e, z = v < 0.06 ? -r0 * (1 - v / 0.06) * 0.8 : v > 0.94 ? L + r1 * (v - 0.94) / 0.06 * 0.6 : u * L; return [Math.cos(a) * r, Math.sin(a) * r, z]; })), { part, kind: 'suit', ao: 1.6 });
  sleeve('armU', ARM.up, 0.056, 0.047, 0.003); sleeve('armF', ARM.fore, 0.046, 0.031, 0.006);
  surf([[0.031, -0.03], [0.036, -0.026], [0.0345, 0.008], [0.03, 0.012]].map(([r, z]) => ring(q(20, 14, 7), a => [Math.cos(a) * r, Math.sin(a) * r, ARM.fore + z])), { part: 'armF', kind: 'suit', zone: 3, ao: 1.6, sign: 0 });      // glove cuff
}
// print on the wheel's face (shared by every car): seen by the driver, left to right
function wheelFace() {
  return TEX.wheelFace || (TEX.wheelFace = canvasTex(1024, 768, (g, w, h) => {
    const X = x => w / 2 - x / FACE.x * w / 2, Y = y => (FACE.y1 - y) / (FACE.y1 - FACE.y0) * h, k = w / (2 * FACE.x); g.fillStyle = '#08090a'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
    const text = (s, x, y, px = 21, c = '#d9dee3') => { g.fillStyle = c; g.font = `700 ${px}px "Barlow Condensed", system-ui`; g.fillText(s, X(x), Y(y)); };
    ['PIT', 'OT', 'RADIO', 'DRINK', 'N', '+1'].forEach((s, i) => text(s, [0.071, 0.071, 0.071, 0.071, 0.091, 0.091][i], [0.0345, 0.0135, -0.0075, -0.0285, 0.0395, 0.0195][i])); ['LIM', 'AERO', 'ACK', 'MARK', 'R', '-1'].forEach((s, i) => text(s, -[0.071, 0.071, 0.071, 0.071, 0.091, 0.091][i], [0.0345, 0.0135, -0.0075, -0.0285, 0.0395, 0.0195][i]));
    for (const [x, y, r, s, n, c] of [[0.046, -0.05, 0.0165, 'BRAKE', 12, '#e8ecef'], [-0.046, -0.05, 0.0165, 'DIFF', 12, '#e8ecef'], [0, -0.056, 0.0178, 'STRAT', 12, '#ffd21f'], [0.079, -0.047, 0.012, 'ENT', 6, '#ff8a5c'], [-0.079, -0.047, 0.012, 'MID', 6, '#7fb0ff']]) {
      g.strokeStyle = c; g.lineWidth = 2; for (let i = 0; i < n; i++) { const a = -2.4 + i / (n - 1) * 4.8 - 1.5708; g.beginPath(); g.moveTo(X(x) + Math.cos(a) * r * k, Y(y) + Math.sin(a) * r * k); g.lineTo(X(x) + Math.cos(a) * (r + 0.0025) * k, Y(y) + Math.sin(a) * (r + 0.0025) * k); g.stroke(); } text(s, x, y - r - 0.0045, 19, c);
    }
  }, true, false));
}
// arms: two joints between shoulder and wrist, elbows down and out
const _ak = { S: new THREE.Vector3(), W: new THREE.Vector3(), u: new THREE.Vector3(), b: new THREE.Vector3(), E: new THREE.Vector3(), z: new THREE.Vector3(0, 0, 1) };
function elbow(S, W, l1, l2, hint, E) {                         // S, W: ends; writes the middle joint into E
  const u = _ak.u.subVectors(W, S), d0 = u.length() || 1e-6, d = Math.min(d0, (l1 + l2) * 0.999); u.multiplyScalar(1 / d0);
  const a = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), b = _ak.b.copy(hint).addScaledVector(u, -hint.dot(u)).normalize();
  return E.copy(S).addScaledVector(u, a).addScaledVector(b, h);
}
function poseArms(v, turn) {
  const K = _ak, base = v.steer.parent; base.updateMatrix();
  for (const A of v.arms) {
    const c = Math.cos(turn), s = Math.sin(turn), [x, y, z] = ARM.wrist, X = x * A.s;
    K.W.set(X * c - y * s, X * s + y * c, z).applyMatrix4(base.matrix); K.S.set(ARM.sh[0] * A.s, ARM.sh[1], ARM.sh[2]);
    elbow(K.S, K.W, ARM.up, ARM.fore, A.hint, K.E);
    A.U.position.copy(K.S); A.U.quaternion.setFromUnitVectors(K.z, K.u.subVectors(K.E, K.S).normalize()); A.F.position.copy(K.E); A.F.quaternion.setFromUnitVectors(K.z, K.u.subVectors(K.W, K.E).normalize());
  }
}
// ---------------- the wheel's screen, redrawn about 15 times a second in the cockpit view only ----------------
function carDash(v, c, dt, k) {                                            // k: whose view (split screen has two)
  const D = CARGLB['dash' + k] || (CARGLB['dash' + k] = (() => { const t = canvasTex(512, 320, () => {}, false); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { t, g: t.image.getContext('2d'), n: 0, k: 0 }; })());
  const u = v.u; if (u.uDash.value !== D.t) { u.uDash.value = D.t; D.n = 0; const b = CARGLB.lods[v.detail].dash; u.uDashBox.value.set(b.min.x, b.min.y, 1 / Math.max(1e-4, b.max.x - b.min.x), 1 / Math.max(1e-4, b.max.y - b.min.y)); }
  if ((D.n -= dt) > 0) return; D.n = 0.066; D.k++;
  const g = D.g, rl = CAR_SPEC_RPM, rpm = clamp(((c.rpm || 0) - rl[0]) / (rl[1] - rl[0]), 0, 1), font = (px, w = 800) => { g.font = `${w} ${px}px "Barlow Condensed", system-ui, sans-serif`; }, put = (s, x, y, px, col, al = 'center', w = 800) => { font(px, w); g.textAlign = al; g.fillStyle = col; g.fillText(s, x, y); };
  g.fillStyle = '#020304'; g.fillRect(0, 0, 512, 320); g.textBaseline = 'middle';
  const lim = !!c.pitState || c.pitLim, all = lim ? D.k % 6 < 3 : rpm > 0.97 && D.k & 1;                                                                                   // limiter: the whole row flashes
  for (let i = 0; i < 15; i++) { const on = lim ? all : all || i / 15 < rpm; g.fillStyle = on ? (lim ? '#ffc21a' : all ? '#6a7bff' : i < 5 ? '#19ff6a' : i < 10 ? '#ff2a2a' : '#4b66ff') : '#101316'; g.beginPath(); g.arc(20 + i * 33.7, 19, 12, 0, 6.3); g.fill(); }
  if (lim) { g.fillStyle = '#ffc21a'; g.fillRect(8, 40, 496, 56); put('PIT LIMITER', 256, 70, 50, '#111', 'center', 900); } else {
    put(Math.round(c.v * 3.6), 22, 72, 62, '#fff', 'left'); put('KM/H', 122, 84, 22, '#8a939c', 'left', 600); const s = c.lastLap; put(s ? fmtTime(s, 2) : '-:--.--', 490, 72, 46, '#ffd21f', 'right'); }
  put(c.gear < 0 ? 'R' : c.gear || (c.ai ? clamp(Math.ceil(c.v / 11), 1, 8) : 'N'), 256, 186, 176, '#fff', 'center', 900);
  const cell = (x, y, a, b, col) => { g.strokeStyle = '#2a3138'; g.lineWidth = 2; g.strokeRect(x, y, 136, 58); put(a, x + 10, y + 30, 24, '#8a939c', 'left', 600); put(b, x + 126, y + 31, 50, col, 'right'); };
  cell(16, 112, 'LAP', (c.lap || 0) + 1, '#fff'); cell(16, 180, 'POS', c.pos || '-', '#fff'); const T4 = c.tyreT && c.tyreT.length === 4 ? c.tyreT : null; cell(360, 112, 'TYF', T4 ? Math.round((T4[0] + T4[1]) / 2) : '-', '#21e0c0'); cell(360, 180, 'TYR', T4 ? Math.round((T4[2] + T4[3]) / 2) : '-', '#21e0c0');
  const soc = clamp((c.soc || 0) / 4e6, 0, 1); g.fillStyle = '#12171b'; g.fillRect(16, 268, 480, 38); g.fillStyle = soc < 0.2 ? '#ff3b30' : c.ersMode ? '#ffb020' : '#1fd06a'; g.fillRect(16, 268, 480 * soc, 38); put('BATTERY ' + Math.round(soc * 100) + '%', 256, 289, 28, '#fff', 'center', 700);
  D.t.needsUpdate = true;
}
const CAR_SPEC_RPM = [8200, 12500];
// ---------------- the driver's head: leans with the g-forces, never jumps ----------------
const vib = (t, a) => a * (Math.sin(t * 57) * 0.5 + Math.sin(t * 91 + 1.3) * 0.3 + Math.sin(t * 139 + 4.1) * 0.2);                    // engine and road buzz as a smooth wave, not random jumps
function driverHead(view, car, yaw, dt) {
  const H = view.head || (view.head = { x: 0, y: 0, roll: 0, yaw: 0, py: yaw, car: null }); if (H.car !== car) { Object.assign(H, { x: 0, y: 0, roll: 0, yaw: 0, py: yaw, car }); }
  const rate = dt > 0 ? clamp(Math.atan2(Math.sin(yaw - H.py), Math.cos(yaw - H.py)) / dt, -1.5, 1.5) : 0; H.py = yaw;
  const gx = clamp(car.axF != null ? car.axF / 9.81 : car.gLong || 0, -5, 3), gy = clamp(rate * car.v / 9.81, -5, 5), k = 1 - Math.exp(-dt * 7), t = (v, to) => v + (to - v) * k;
  H.x = t(H.x, -gx * 0.006); H.y = t(H.y, -gy * 0.0055); H.roll = t(H.roll, gy * 0.005); H.yaw = t(H.yaw, clamp(rate * 0.16, -0.12, 0.12)); return H;
}
