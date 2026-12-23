// =====================================================================================
//  8m. SAFETY CAR — our own two-door GT coupe: one smooth skin, a painted side and top view, wheels, light bar
// =====================================================================================
// lines along the car, front at +x: [x, value]
const GT = {
  roof: [[-2.36, 0.62], [-2.3, 0.8], [-2.1, 0.905], [-1.7, 0.97], [-1.2, 1.12], [-0.6, 1.25], [-0.1, 1.285], [0.3, 1.235], [0.75, 1.05], [1.08, 0.915], [1.6, 0.85], [2.05, 0.745], [2.3, 0.62], [2.4, 0.48]],
  belt: [[-2.36, 0.58], [-2.3, 0.77], [-2.1, 0.86], [-1.5, 0.925], [-0.9, 0.915], [0, 0.885], [0.8, 0.865], [1.4, 0.85], [1.8, 0.775], [2.1, 0.67], [2.3, 0.57], [2.4, 0.45]],
  wide: [[-2.36, 0.74], [-2.25, 0.86], [-1.9, 0.955], [-1.4, 0.985], [-0.8, 0.945], [0, 0.93], [0.7, 0.945], [1.4, 0.975], [1.85, 0.925], [2.15, 0.82], [2.33, 0.68], [2.4, 0.58]],
  cabin: [[-2.36, 0.62], [-1.9, 0.66], [-1.4, 0.62], [-0.6, 0.57], [0.2, 0.575], [0.7, 0.63], [1.1, 0.72], [1.8, 0.7], [2.4, 0.45]],
}, GT_AXLE = [1.4, -1.36], GT_R = 0.355;
const gtAt = (L, x) => { let i = 1; while (i < L.length - 1 && L[i][0] < x) i++; const a = L[Math.max(0, i - 2)], b = L[i - 1], c = L[i], d = L[Math.min(L.length - 1, i + 1)], t = clamp((x - b[0]) / (c[0] - b[0]), 0, 1), m = (p, q) => (q[1] - p[1]) / Math.max(1e-6, q[0] - p[0]) * (c[0] - b[0]), t2 = t * t, t3 = t2 * t; return b[1] * (2 * t3 - 3 * t2 + 1) + m(a, c) * (t3 - 2 * t2 + t) + c[1] * (3 * t2 - 2 * t3) + m(b, d) * (t3 - t2); };
// picture sheet 2048 x 2048: left side, right side, top; 400 px per metre
const GT_PX = 400, gtX = x => (x + 2.56) * GT_PX;
const gtSkin = () => canvasTex(2048, 2048, (g, S) => {
  const glass = '#0b0e12', line = 'rgba(0,0,0,.75)', poly = (P, c) => { g.fillStyle = c; g.beginPath(); P.forEach(p => g.lineTo(...p)); g.closePath(); g.fill(); }, curve = (f, a, b, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const x = a + (b - a) * i / n; return [gtX(x), f(x)]; });
  g.fillStyle = '#c9ced4'; g.fillRect(0, 0, S, S);
  for (const right of [0, 1]) {
    const Y = y => 560 * (right + 1) - y * GT_PX + 6; g.save(); g.beginPath(); g.rect(0, right * 560, S, 560); g.clip();
    const belt = x => gtAt(GT.belt, x), roof = x => gtAt(GT.roof, x);
    poly([...curve(x => Y(0.2 + 0.1 * smooth01((x + 2.3) / 4)), -2.5, 2.5), ...curve(x => Y(0.42 + 0.12 * Math.sin(x * 0.7 + 1)), 2.5, -2.5)], '#e3b21a');                 // yellow flash along the side
    g.fillStyle = '#101216'; g.fillRect(0, Y(0.235), S, 200);
    poly([...curve(x => Y(belt(x) + 0.015), -1.5, 0.92), ...curve(x => Y(roof(x) + 0.05), 0.92, -1.5)], glass); g.fillStyle = '#101216'; g.fillRect(gtX(-0.62), Y(1.4), 26, 0.53 * GT_PX);
    g.strokeStyle = line; g.lineWidth = 3; g.beginPath(); g.moveTo(gtX(0.83), Y(0.85)); g.quadraticCurveTo(gtX(0.88), Y(0.5), gtX(0.74), Y(0.26)); g.lineTo(gtX(-0.45), Y(0.26)); g.quadraticCurveTo(gtX(-0.68), Y(0.5), gtX(-0.6), Y(0.9)); g.stroke();                       // door
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(gtX(-0.42), Y(0.79), 74, 13); for (let k = 0; k < 3; k++) poly([[gtX(0.98 + k * 0.06), Y(0.68)], [gtX(1.01 + k * 0.06), Y(0.68)], [gtX(0.97 + k * 0.06), Y(0.5)], [gtX(0.94 + k * 0.06), Y(0.5)]], '#111');
    for (const a of GT_AXLE) for (const [k, c] of [[0.42, '#0a0b0d'], [0.4, 0]]) { g.globalCompositeOperation = c ? 'source-over' : 'destination-out'; g.fillStyle = c || '#000'; g.beginPath(); g.arc(gtX(a), Y(GT_R), k * GT_PX, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over';      // open wheel arches
    poly([[gtX(2.02), Y(0.69)], [gtX(2.3), Y(0.585)], [gtX(2.36), Y(0.52)], [gtX(2.12), Y(0.6)]], '#f7fbff'); poly([[gtX(-2.4), Y(0.76)], [gtX(-2.12), Y(0.8)], [gtX(-2.1), Y(0.74)], [gtX(-2.4), Y(0.68)]], '#d3121a');
    g.font = '900 92px "Barlow Condensed", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#14171c'; g.save(); g.translate(gtX(0.1), Y(0.62)); if (!right) g.scale(-1, 1); g.fillText('SAFETY CAR', 0, 0, 440); g.restore();
    g.restore();
  }
  const Z = z => 1584 + z * GT_PX, cab = x => gtAt(GT.cabin, x); g.save(); g.beginPath(); g.rect(0, 1130, S, 918); g.clip();
  const band = (a, b, c) => poly([...curve(x => Z(-cab(x) * 0.96), a, b, 12), ...curve(x => Z(cab(x) * 0.96), b, a, 12)], c);
  g.fillStyle = '#e3b21a'; g.fillRect(gtX(0.95), Z(-0.34), 700, 70); g.fillRect(gtX(0.95), Z(0.16), 700, 70); band(0.4, 1.06, glass); band(-1.72, -0.78, glass); band(-0.72, 0.36, '#15181d');
  g.strokeStyle = line; g.lineWidth = 3; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(gtX(1.1), Z(s * 0.74)); g.lineTo(gtX(2.12), Z(s * 0.58)); } g.moveTo(gtX(2.12), Z(-0.58)); g.lineTo(gtX(2.12), Z(0.58)); g.moveTo(gtX(-1.8), Z(-0.68)); g.lineTo(gtX(-1.8), Z(0.68)); g.stroke();
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { g.fillStyle = '#0c0d10'; g.fillRect(gtX(1.45 + k * 0.07), Z(s * 0.36) - 50, 13, 100); }
  g.fillStyle = '#08090b'; g.fillRect(gtX(2.27), Z(-0.5), 80, 400); g.restore();
});
function gtBody() {
  const P = [], U = [], I = [], NX = 96, NV = 26, side = 15;                                          // v: 0..side goes up the flank to the roof edge, then across the roof to the middle
  const point = (x, v) => {
    const w = gtAt(GT.wide, x), b = gtAt(GT.belt, x), t = Math.max(b + 0.012, gtAt(GT.roof, x)), c = Math.min(w * 0.93, gtAt(GT.cabin, x)), low = 0.13 + 0.1 * smooth01((Math.abs(x) - 1.9) / 0.5), K = [[w * 0.9, low], [w * 0.975, low + 0.1], [w, 0.5 * (low + b)], [w * 0.985, b - 0.09], [w * 0.945, b - 0.015], [lerp(w * 0.9, c, 0.12), b + (t - b) * 0.12], [c * 1.02, t - Math.min(0.055, (t - b) * 0.4)]], u = v / side * (K.length - 1);
    if (v <= side) { const i = Math.min(K.length - 2, Math.floor(u)), f = u - i, a = K[Math.max(0, i - 1)], p = K[i], q = K[i + 1], d = K[Math.min(K.length - 1, i + 2)]; return [0, 1].map(k => 0.5 * (2 * p[k] + (q[k] - a[k]) * f + (2 * a[k] - 5 * p[k] + 4 * q[k] - d[k]) * f * f + (3 * p[k] - a[k] - 3 * q[k] + d[k]) * f * f * f)); }
    const e = K[K.length - 1], f = (v - side) / (NV - side); return [e[0] * (1 - f), e[1] + (t - e[1]) * Math.sin(f * Math.PI / 2)];
  };
  for (const s of [1, -1]) for (const [v0, v1] of [[0, side], [side, NV]]) {
    const base = P.length / 3, n = v1 - v0 + 1;
    for (let i = 0; i <= NX; i++) { const x = -2.36 + 4.76 * i / NX; for (let v = v0; v <= v1; v++) { const [z, y] = point(x, v); P.push(x, y, z * s); U.push(gtX(x) / 2048, 1 - (v1 === side ? 560 * (s > 0 ? 2 : 1) - y * GT_PX + 6 : 1584 + z * s * GT_PX) / 2048); } }
    for (let i = 0; i < NX; i++) for (let v = 0; v < n - 1; v++) { const a = base + i * n + v; if (s > 0) I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); else I.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  }
  for (const e of [NX]) { const x = -2.36 + 4.76 * e / NX, m = P.length / 3; P.push(x + (e ? 0.02 : -0.02), 0.36, 0); U.push(gtX(e ? 2.36 : -2.45) / 2048, 1 - 1584 / 2048); const ring = []; for (let v = 0; v <= NV; v++) ring.push([1, v]); for (let v = NV - 1; v >= 0; v--) ring.push([-1, v]); ring.forEach(([s, v]) => { const [z, y] = point(x, v); P.push(x, y, z * s); U.push(gtX(e ? 2.36 : -2.45) / 2048, 1 - 1584 / 2048); }); for (let k = 0; k < ring.length; k++) { const a = m + 1 + k, b = m + 1 + (k + 1) % ring.length; I.push(m, ...(e ? [b, a] : [a, b])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal, at = new Map(); for (let i = 0; i < P.length / 3; i++) { const k = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 2000)).join(); (at.get(k) || at.set(k, []).get(k)).push(i); }      // one smooth surface across the seams of the picture sheet
  for (const L of at.values()) if (L.length > 1) { let x = 0, y = 0, z = 0; for (const i of L) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); } const l = Math.hypot(x, y, z) || 1; for (const i of L) N.setXYZ(i, x / l, y / l, z / l); }
  return g;
}
function gtWheel() {                                              // axle along z, outer face at +z
  const K = new Kit(), X = new THREE.Matrix4().makeRotationX(Math.PI / 2), lathe = (p, c, m) => K.add(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 40), c, m, X.clone()), R = GT_R;
  lathe([[0.25, -0.135], [R - 0.03, -0.14], [R, -0.11], [R, 0.11], [R - 0.03, 0.14], [0.262, 0.135]], '#141415', RUBBER); lathe([[0.262, 0.135], [0.255, 0.11], [0.235, 0.05], [0.235, -0.12]], '#50555c', METAL); lathe([[0.19, 0.015], [0.06, 0.02], [0.001, 0.02]], '#5c5148', METAL);
  for (let k = 0; k < 10; k++) K.add(new THREE.BoxGeometry(0.235, 0.024, 0.03), '#3b4047', METAL, new THREE.Matrix4().makeRotationZ(k * Math.PI / 5 + (k % 2 ? 0.09 : -0.09)).multiply(new THREE.Matrix4().makeRotationY(-0.2)).multiply(new THREE.Matrix4().makeTranslation(0.14, 0, 0.06)));
  K.add(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 16), '#22252a', METAL, new THREE.Matrix4().makeTranslation(0, 0, 0.09).multiply(X)); K.add(new THREE.BoxGeometry(0.1, 0.16, 0.06), '#e3b21a', PAINT, new THREE.Matrix4().makeTranslation(0.17, 0.03, 0.0));
  return K.build();
}
function safetyCarModel() {
  const root = new THREE.Group(), wheels = [], tex = gtSkin(), body = new THREE.Mesh(gtBody(), new THREE.MeshPhysicalMaterial({ map: tex, alphaTest: 0.5, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.1 })); body.castShadow = true; root.add(body);
  const K = new Kit(), box = (sx, sy, sz, x, y, z, c, m = DARK, r = 0) => K.add(new THREE.BoxGeometry(sx, sy, sz), c, m, new THREE.Matrix4().makeRotationZ(r).setPosition(x, y, z));
  box(4.1, 0.04, 1.72, 0, 0.13, 0, '#0b0c0e', CARBON); box(0.3, 0.03, 1.3, 2.3, 0.15, 0, '#0b0c0e', CARBON); box(0.36, 0.03, 1.74, -2.08, 1.17, 0, '#0b0c0e', CARBON, 0.12); for (const z of [-0.5, 0.5]) box(0.1, 0.3, 0.03, -2.04, 1.02, z, '#0b0c0e', CARBON); for (const z of [-0.87, 0.87]) box(0.4, 0.16, 0.02, -2.08, 1.17, z, '#0b0c0e', CARBON);
  for (const s of [-1, 1]) { K.add(new THREE.SphereGeometry(0.1, 14, 10), '#c9ced4', PAINT, new THREE.Matrix4().makeTranslation(0.62, 0.99, s * 1.0).scale(new THREE.Vector3(0.9, 0.7, 1.1))); box(0.05, 0.03, 0.16, 0.62, 0.94, s * 0.9, '#101216'); for (const y of [0.24]) K.add(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 14), '#9aa0a8', METAL, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-2.36, y, s * 0.42)); }
  for (const a of GT_AXLE) for (const s of [-1, 1]) K.add(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 28), '#050506', RUBBER, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(a, 0.4, s * 0.66));
  box(0.34, 0.05, 1.16, -0.18, 1.315, 0, '#0e0f12'); for (const z of [-0.45, 0.45]) box(0.1, 0.05, 0.05, -0.18, 1.285, z, '#0e0f12');
  const trim = new THREE.Mesh(K.build(), pbrMaterial({})); trim.castShadow = true; root.add(trim);
  const rear = new THREE.Shape(), q = [[0.66, 0.24], [0.72, 0.4], [0.735, 0.55], [0.7, 0.63], [0.6, 0.665], [0, 0.68]]; rear.moveTo(-q[0][0], q[0][1]); for (const [z, y] of q) rear.lineTo(z, y); for (const [z, y] of q.slice(0, 5).reverse()) rear.lineTo(-z, y); const rg = new THREE.ShapeGeometry(rear), RU = rg.attributes.uv; for (let i = 0; i < RU.count; i++) RU.setXY(i, RU.getX(i) / 1.6 + 0.5, (RU.getY(i) - 0.2) / 0.5);
  const back = canvasTex(1024, 320, (g, w, h) => { g.fillStyle = '#c9ced4'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0c0f'; g.fillRect(0, h * 0.62, w, h); g.fillRect(w * 0.12, h * 0.1, w * 0.76, h * 0.17); g.fillStyle = '#ff2a22'; g.fillRect(w * 0.13, h * 0.13, w * 0.74, h * 0.09); for (let k = 0; k < 5; k++) { g.fillStyle = '#2a2d33'; g.fillRect(w * (0.26 + k * 0.12), h * 0.7, 9, h); } g.fillStyle = '#e3b21a'; g.fillRect(w * 0.37, h * 0.34, w * 0.26, h * 0.22); g.fillStyle = '#111'; g.font = '900 60px "Barlow Condensed", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SAFETY 26', w / 2, h * 0.455, w * 0.24); });
  const tail = new THREE.Mesh(rg, new THREE.MeshPhysicalMaterial({ map: back, roughness: 0.4, clearcoat: 1 })); tail.rotation.y = -Math.PI / 2; tail.position.x = -2.365; root.add(tail);
  const wg = gtWheel(), wm = pbrMaterial({}); GT_AXLE.forEach(a => { for (const s of [1, -1]) { const piv = new THREE.Group(), w = new THREE.Mesh(wg, wm); piv.position.set(a, GT_R, s * 0.835); if (s < 0) piv.rotation.y = Math.PI; w.castShadow = true; piv.add(w); root.add(piv); wheels.push(w); } });
  const bars = [new THREE.BoxGeometry(0.26, 0.09, 0.48).translate(-0.18, 1.38, -0.31), new THREE.BoxGeometry(0.26, 0.09, 0.48).translate(-0.18, 1.38, 0.31)], bar = new THREE.Mesh(mergeGeometries(bars), new THREE.MeshBasicMaterial({ color: 0xffa000, toneMapped: false })); root.add(bar);
  const L = new Kit(); for (const s of [-1, 1]) { L.add(new THREE.BoxGeometry(0.03, 0.05, 0.22), '#ffffff', undefined, new THREE.Matrix4().makeRotationY(s * 0.5).setPosition(2.27, 0.575, s * 0.6)); } root.add(new THREE.Mesh(L.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 2.5), new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; root.add(shadow);
  return { root, wheels, bar, tex, gt: true };
}
