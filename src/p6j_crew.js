// =====================================================================================
//  8j. PEOPLE IN THE PITS — one body in overalls, built from smooth parts and posed by where its hands and feet have to be.
//      Pit crew, garage mechanics and pit-wall engineers all use it. Figure axes: +x to the front, +y up, z to the side.
// =====================================================================================
const BODY = { hipW: 0.095, waist: 0.13, chest: 0.3, shW: 0.18, uarm: 0.285, farm: 0.265, thigh: 0.435, shin: 0.42 };
// closed skin through oval rows [y, half depth, half width, forward shift]; look(x, y, z) -> [r, g, b, takes the team colour, roughness, cloth]
function personLoft(rows, n, look, uv) {
  const P = [], C = [], T = [], M = [], U = [], I = [], R = rows.length;
  rows.forEach(([y, a, b, o = 0], i) => { for (let j = 0; j <= n; j++) { const k = j / n * 6.28319, c = Math.cos(k), s = Math.sin(k), e = (Math.abs(c) ** 2.4 + Math.abs(s) ** 2.4) ** (-1 / 2.4), p = [o + c * e * a, y, s * e * b], q = look(...p); P.push(...p); C.push(q[0], q[1], q[2]); T.push(q[3]); M.push(q[4], q[5]); U.push(...(uv ? uv(j / n, i / (R - 1), p) : [0.99, 0.01])); } });
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < n; j++) { const v = i * (n + 1) + j; I.push(v, v + n + 1, v + 1, v + 1, v + n + 1, v + n + 2); }
  const g = new THREE.BufferGeometry(); for (const [k, A, s] of [['position', P, 3], ['color', C, 3], ['tint', T, 1], ['surf', M, 2], ['uv', U, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(A, s)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i < R; i++) { const a = i * (n + 1), b = a + n, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; for (const v of [a, b]) N.setXYZ(v, x / l, y / l, z / l); }      // no seam at the join
  return g;
}
function personSolid(geo, m, col, tint = 0, rough = 0.6) { const g = geo.applyMatrix4(m), n = g.attributes.position.count, f = (v, s) => new THREE.Float32BufferAttribute(Array.from({ length: n * s }, (_, i) => v[i % s]), s); g.setAttribute('color', f(col, 3)); g.setAttribute('tint', f([tint], 1)); g.setAttribute('surf', f([rough, 0], 2)); g.setAttribute('uv', f([0.99, 0.01], 2)); if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i)); return g; }
function personGeo(part, near, pads = true) {
  const n = near ? 18 : 7, W = [0.92, 0.92, 0.92], suit = [...W, 1, 0.86, 1], dark = [0.02, 0.021, 0.024, 0, 0.7, 0], mt = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), round = (R, rad) => { const out = []; R.forEach(([y, a, b = a, o = 0], i) => { if (!i) out.push([y - rad, 0.001, 0.001, o], [y - rad * 0.7, a * 0.7, b * 0.7, o]); out.push([y, a, b, o]); if (i === R.length - 1) out.push([y + rad * 0.7, a * 0.7, b * 0.7, o], [y + rad, 0.001, 0.001, o]); }); return out; };
  if (part === 'chest') return personLoft(round([[0, 0.112, 0.148], [0.06, 0.118, 0.156, 0.004], [0.14, 0.124, 0.172, 0.01], [0.22, 0.128, 0.19, 0.012], [0.29, 0.12, 0.2, 0.006], [0.335, 0.104, 0.176], [0.368, 0.086, 0.125, -0.004], [0.392, 0.072, 0.09], [0.43, 0.062, 0.066, 0.006]], 0.03), n + 4, (x, y, z) => y > 0.4 ? dark : Math.abs(z) > 0.15 && y > 0.12 && y < 0.3 ? [0.55, 0.55, 0.56, 1, 0.86, 1] : suit, (u, v, p) => p[1] < 0.05 || p[1] > 0.335 ? [0.99, 0.01] : [(p[0] > 0 ? 0.25 - p[2] / 0.4 * 0.46 : 0.75 + p[2] / 0.4 * 0.46), 0.04 + (p[1] - 0.05) / 0.285 * 0.92]);
  if (part === 'pelvis') return personLoft(round([[-0.1, 0.085, 0.12], [-0.05, 0.12, 0.168, -0.008], [0.01, 0.13, 0.176, -0.01], [0.07, 0.12, 0.164, -0.004], [0.098, 0.116, 0.158], [0.1, 0.121, 0.162], [0.132, 0.12, 0.16], [0.134, 0.113, 0.15]], 0.04), n, (x, y) => y > 0.099 && y < 0.133 ? dark : suit);
  if (part === 'uarm') return personLoft(round([[0, 0.066], [0.05, 0.069], [0.13, 0.06, 0.06], [0.22, 0.052], [BODY.uarm, 0.05]], 0.05), n, (x, y, z) => y > 0.1 && y < 0.16 ? [0.5, 0.5, 0.51, 1, 0.86, 1] : suit);
  if (part === 'farm') return personLoft(round([[0, 0.05], [0.06, 0.053], [0.15, 0.045], [0.228, 0.037], [0.23, 0.042], [BODY.farm, 0.041]], 0.03), n, (x, y) => y > 0.229 ? [0.75, 0.75, 0.75, 0, 0.8, 0] : suit);
  if (part === 'hand') { const g = personLoft([[-0.01, 0.018, 0.026], [0.02, 0.02, 0.036, 0.002], [0.07, 0.019, 0.045, 0.008], [0.1, 0.018, 0.043, 0.02], [0.128, 0.016, 0.04, 0.04], [0.142, 0.015, 0.036, 0.064], [0.138, 0.012, 0.03, 0.086], [0.13, 0.001, 0.001, 0.094]], near ? 12 : 7, () => [1, 1, 1, 1, 0.75, 0]); const t = personLoft([[0, 0.001, 0.001], [0.006, 0.013, 0.013], [0.05, 0.012, 0.012], [0.062, 0.001, 0.001]], near ? 8 : 5, () => [1, 1, 1, 1, 0.75, 0]).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.55, 0, -0.5)).setPosition(0.008, 0.03, 0.034)); return mergeGeometries([g, t]); }
  if (part === 'thigh') return personLoft(round([[0, 0.094, 0.09], [0.07, 0.099, 0.092, -0.004], [0.2, 0.083, 0.08], [0.33, 0.069, 0.068, 0.004], [BODY.thigh, 0.063, 0.063, 0.006]], 0.055), n, (x, y, z) => suit);
  if (part === 'shin') return personLoft(round([[0, 0.062, 0.06, 0.006], [0.07, 0.065, 0.06], [0.15, 0.064, 0.058, -0.012], [0.27, 0.053, 0.05, -0.008], [0.36, 0.056, 0.053], [BODY.shin, 0.058, 0.055]], 0.03), n, (x, y, z) => pads && x > 0.03 && y < 0.13 ? [0.05, 0.05, 0.055, 0, 0.8, 0] : suit);      // knee pads
  if (part === 'boot') return personLoft([[-0.1, 0.001, 0.001, 0.04], [-0.095, 0.03, 0.03, 0.036], [-0.07, 0.046, 0.04, 0.048], [0, 0.056, 0.045, 0.056], [0.06, 0.042, 0.049, 0.042], [0.12, 0.031, 0.048, 0.031], [0.165, 0.023, 0.036, 0.024], [0.182, 0.001, 0.001, 0.02]], near ? 12 : 7, (x) => x < 0.014 ? [0.5, 0.5, 0.5, 0, 0.8, 0] : dark).applyMatrix4(new THREE.Matrix4().set(0, 1, 0, 0, 1, 0, 0, -0.085, 0, 0, -1, 0, 0, 0, 0, 1));
  if (part === 'helmet') {
    const rows = []; for (let i = 0; i <= (near ? 14 : 8); i++) { const a = Math.PI * i / (near ? 14 : 8), y = -Math.cos(a), r = Math.sin(a); rows.push([y * (y < 0 ? 0.135 : 0.13), r * 0.136 + 0.0005, r * 0.112 + 0.0005, y < 0 ? 0.012 * r : 0]); }
    return personLoft(rows, near ? 26 : 12, (x, y, z) => { const az = Math.abs(Math.atan2(z, x)); return az < 1.25 && y > -0.058 + az * 0.014 && y < 0.06 - az * 0.012 ? [0.008, 0.009, 0.012, 0, 0.08, 0] : Math.abs(z) < 0.02 && y > 0.04 ? [0.8, 0.8, 0.8, 0, 0.25, 0] : y < -0.09 ? dark : [0.95, 0.95, 0.95, 1, 0.25, 0]; });
  }
  if (part === 'face') {
    const g = personLoft([[-0.17, 0.05, 0.052, -0.012], [-0.11, 0.05, 0.052, -0.006], [-0.108, 0.03, 0.03, 0.04], [-0.1, 0.062, 0.05, 0.02], [-0.06, 0.084, 0.063, 0.008], [-0.02, 0.09, 0.071, 0.004], [0.03, 0.094, 0.075], [0.075, 0.088, 0.071, -0.004], [0.108, 0.056, 0.048, -0.008], [0.12, 0.001, 0.001, -0.008]], near ? 18 : 11, (x, y, z) => x < -0.02 && y > -0.06 || y > 0.06 ? [0.045, 0.03, 0.02, 0, 0.9, 0] : x > 0.05 && y > 0.004 && y < 0.03 && Math.abs(z) > 0.014 && Math.abs(z) < 0.05 ? [0.12, 0.09, 0.08, 1, 0.5, 0] : [1, 1, 1, 1, 0.6, 0]);
    return mergeGeometries([g, personSolid(new THREE.SphereGeometry(0.013, 8, 6), mt(0.093, -0.016, 0), [0.95, 0.9, 0.9], 1), ...[1, -1].map(s => personSolid(new THREE.SphereGeometry(0.016, 6, 5), mt(-0.002, -0.005, s * 0.074), [0.9, 0.85, 0.85], 1))]);
  }
  if (part === 'cap' || part === 'headset') {
    const g = personLoft([[0.036, 0.098, 0.079], [0.06, 0.098, 0.079], [0.09, 0.09, 0.073], [0.115, 0.066, 0.055], [0.13, 0.001, 0.001]], near ? 18 : 10, () => [0.92, 0.92, 0.92, 1, 0.8, 0]), brim = personSolid(new THREE.CylinderGeometry(0.075, 0.075, 0.006, 14), new THREE.Matrix4().makeScale(1.15, 1, 0.92).setPosition(0.092, 0.043, 0), [0.6, 0.6, 0.6], 1, 0.8), X = new THREE.Matrix4().makeRotationX(Math.PI / 2), cup = s => personSolid(new THREE.CylinderGeometry(0.038, 0.034, 0.034, 12), mt(-0.004, 0, s * 0.088).multiply(X), [0.02, 0.02, 0.022], 0, 0.5);
    if (part === 'cap') return mergeGeometries([g, brim]);
    return mergeGeometries([cup(1), cup(-1), personSolid(new THREE.TorusGeometry(0.105, 0.007, 5, 14, Math.PI), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-0.004, 0.03, 0), [0.02, 0.02, 0.022], 0, 0.5), personSolid(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 5), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.5, 0, 1.3)).setPosition(0.05, -0.045, 0.068), [0.02, 0.02, 0.022])]);
  }
  const c = [0.03, 0.032, 0.036], B = (x, y, z, m) => personSolid(new THREE.BoxGeometry(x, y, z), m, c, 0, 0.7);                                              // stool: seat, back, post, foot
  return mergeGeometries([B(0.44, 0.06, 0.44, mt(0.08, -0.12, 0)), B(0.05, 0.42, 0.4, mt(-0.16, 0.16, 0)), personSolid(new THREE.CylinderGeometry(0.025, 0.03, 0.4, 8), mt(0.06, -0.33, 0), [0.4, 0.4, 0.42], 0, 0.3), personSolid(new THREE.CylinderGeometry(0.21, 0.23, 0.03, 14), mt(0.06, -0.52, 0), c)]);
}
// chest print: sponsor and zip in front, team lettering at the back; everything else on the figure uses the empty corner
const suitPrint = () => TEX.suit || (TEX.suit = canvasTex(1024, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; const t = (s, x, y, px, m) => { g.fillStyle = '#fff'; g.font = `800 ${px}px "Barlow Condensed", system-ui`; g.fillText(s, x, y, m); };
  g.fillStyle = 'rgba(10,11,13,.85)'; g.fillRect(w * 0.25 - 4, 0, 8, h); t(SPONSORS[0], w * 0.25, h * 0.52, 74, 300); t(SPONSORS[3], w * 0.16, h * 0.24, 40, 120); t(SPONSORS[5], w * 0.34, h * 0.24, 40, 120); t(SPONSORS[1], w * 0.75, h * 0.3, 92, 340); t(SPONSORS[2], w * 0.75, h * 0.62, 56, 300);
}, false));
function personMaterial() {
  if (TEX.personMat) return TEX.personMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0.02, map: suitPrint() });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tint; attribute vec2 surf; varying vec2 vSurf; varying vec3 vFig;').replace('#include <color_vertex>', 'vec3 kit = vec3(1.0);\n#ifdef USE_INSTANCING_COLOR\nkit = instanceColor;\n#endif\nvColor.rgb = mix(color, color * kit, tint); vSurf = surf; vFig = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf; varying vec3 vFig;').replace('#include <map_fragment>', 'vec4 print = texture2D(map, vMapUv);').replace('#include <color_fragment>', 'float lum = dot(vColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb *= mix(vColor.rgb, lum > 0.4 ? vec3(0.02) : print.rgb * 0.85, print.a);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 fold = vec3(sin(vFig.y * 62.0 + sin(vFig.z * 40.0) * 1.7 + vFig.x * 25.0), sin(vFig.y * 41.0 + vFig.x * 38.0 + 1.0) * 0.5, sin(vFig.z * 55.0 + vFig.y * 33.0 + sin(vFig.x * 47.0))); normal = normalize(normal + vSurf.y * 0.17 * (viewMatrix * vec4(fold, 0.0)).xyz);');      // creases in the overalls
  };
  m.customProgramCacheKey = () => 'person1'; return (TEX.personMat = m);
}
// ---------------- posing ----------------
const _pp1 = { A: new THREE.Vector3(), B: new THREE.Vector3(), E: new THREE.Vector3(), H: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), m: new THREE.Matrix4(), up: new THREE.Vector3() };
// Q: { hip: [x, y], lean, hands: [[x, y, z] x2], feet: [[x, y, z] x2], look (head down +), sit, cap }; every part goes to put(part, matrix)
function posePerson(Q, root, put) {
  const V = _pp1, bone = (part, a, b, fx, fy, fz) => { V.y.subVectors(b, a).normalize(); V.x.set(fx, fy, fz).addScaledVector(V.y, -(fx * V.y.x + fy * V.y.y + fz * V.y.z)).normalize(); V.z.crossVectors(V.x, V.y); V.m.makeBasis(V.x, V.y, V.z).setPosition(a).premultiply(root); put(part, V.m); };
  const s = Math.sin(Q.lean), c = Math.cos(Q.lean), s2 = Math.sin(Q.lean * 0.45), c2 = Math.cos(Q.lean * 0.45), [hx, hy] = Q.hip, wx = hx + s2 * BODY.waist, wy = hy + c2 * BODY.waist, B2 = V.up;
  bone('pelvis', V.A.set(hx, hy, 0), B2.set(wx, wy, 0), 1, 0, 0); bone('chest', V.A.set(wx, wy, 0), B2.set(wx + s, wy + c, 0), 1, 0, 0);
  const la = Q.look || 0, hs = Math.sin(la), hc = Math.cos(la), nx = wx + s * 0.43 + hs * 0.13, ny = wy + c * 0.43 + hc * 0.13; for (const part of Q.cap ? Q.cap === 'bare' ? ['face'] : Q.cap === 'plain' ? ['face', 'cap'] : ['face', 'cap', 'headset'] : ['helmet']) bone(part, V.A.set(nx, ny, 0), B2.set(nx + hs, ny + hc, 0), 1, 0, 0);
  for (const k of [0, 1]) {
    const z = k ? -1 : 1, H = Q.hands[k], F = Q.feet[k];
    V.A.set(wx + s * BODY.chest, wy + c * BODY.chest, z * BODY.shW); V.B.set(H[0], H[1], H[2]);
    elbow(V.A, V.B, BODY.uarm, BODY.farm, V.H.set(-0.5, -1, z * 0.75), V.E); const a = V.E.clone(); V.B.sub(a).setLength(BODY.farm).add(a); bone('uarm', V.A, a, 1, 0, 0); bone('farm', a, V.B, 1, 0.3, 0); B2.subVectors(V.B, a).add(V.B); bone('hand', V.B, B2, 0, -0.4, -z);
    V.A.set(hx, hy - 0.02, z * BODY.hipW); V.B.set(F[0], F[1], F[2]); elbow(V.A, V.B, BODY.thigh, BODY.shin, V.H.set(1, Q.sit ? 0.6 : F[0] < -0.2 && hy < 0.7 ? -0.5 : 0.1, z * 0.12), V.E); a.copy(V.E); V.B.sub(a).setLength(BODY.shin).add(a); bone('thigh', V.A, a, 1, 0, 0); bone('shin', a, V.B, 1, 0.2, 0);
    const t = F[1] > 0.1 && F[0] < 0 && hy < 0.95 ? -0.9 * Math.min(1, (F[1] - 0.09) * 12) : 0; B2.set(V.B.x - Math.sin(t), V.B.y + Math.cos(t), V.B.z); bone('boot', V.B, B2, Math.cos(t), Math.sin(t), z * 0.12);      // heel up on the trailing foot
  }
  if (Q.sit) bone('stool', V.A.set(hx, hy, 0), B2.set(hx, hy + 1, 0), 1, 0, 0);
}
const PERSON_POSE = {
  stand: { hip: [0, 0.94], lean: 0.03, hands: [[0.06, 0.87, 0.25], [0.05, 0.87, -0.25]], feet: [[0, 0.09, 0.12], [0.04, 0.09, -0.13]], look: 0.04 },
  arms: { hip: [0, 0.94], lean: -0.03, hands: [[0.2, 1.21, -0.04], [0.23, 1.17, 0.05]], feet: [[0, 0.09, 0.16], [0.02, 0.09, -0.16]], look: 0.08 },
  sit: { hip: [0, 0.56], lean: 0.14, hands: [[0.44, 0.83, 0.13], [0.46, 0.83, -0.15]], feet: [[0.38, 0.09, 0.12], [0.42, 0.09, -0.12]], look: 0.12, sit: true },
};
const personColor = (part, L) => part === 'hand' ? L.hands : part === 'face' ? L.skin : part === 'cap' ? L.cap : part === 'helmet' ? L.helmet : part === 'pelvis' || part === 'thigh' || part === 'shin' ? L.legs : L.suit;
// everybody who stays in place (garages, pit wall): collected first, then drawn with one call per body part
class Bystanders {
  constructor() { this.list = {}; }
  add(pose, root, L) { posePerson({ ...PERSON_POSE[pose], cap: L.bare ? 'bare' : L.plain ? 'plain' : true }, root, (part, m) => (this.list[part] || (this.list[part] = [])).push([m.clone(), new THREE.Color(personColor(part, L))])); }
  build(G) { for (const part in this.list) { const A = this.list[part], im = new THREE.InstancedMesh(personGeo(part, false), personMaterial(), A.length); A.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); im.computeBoundingSphere(); im.castShadow = false; im.receiveShadow = false; G.add(im); } }
}

// ---------------- pit crew: about 20 mechanics per stop, moved by the stop's own timing plan ----------------
// Box-local coordinates: a = metres ahead of the car's centre, l = metres to its left. Every body part and tool is one instanced draw call.
const CREW = { mesh: null, slots: [], max: 4, lastT: null };
const CREW_PROPS = ['tyre', 'gun', 'jack', 'lolli', 'wing'], CREW_BODY = ['chest', 'pelvis', 'uarm', 'farm', 'hand', 'thigh', 'shin', 'boot', 'helmet'];
function crewPropGeo(kind) {
  const X = new THREE.Matrix4().makeRotationX(Math.PI / 2), Z = new THREE.Matrix4().makeRotationZ(Math.PI / 2), mt = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), S = personSolid, box = (x, y, z, m, c, t, r) => S(new THREE.BoxGeometry(x, y, z), m, c, t, r), BLK = [0.02, 0.02, 0.022], MET = [0.5, 0.5, 0.52];
  const rod = (a, b, r, c, t = 0) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(); return S(new THREE.CylinderGeometry(r, r, l, 8), new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)), c, t, 0.4); };
  if (kind === 'tyre') {                                                                          // upright, axle along z, 0.36 m wide (scaled for the fronts)
    const lathe = (P, c, t, r) => S(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 36), X.clone(), c, t, r), w = 0.18, side = s => [lathe([[0.285, s * (w + 0.001)], [0.318, s * (w - 0.002)]].sort((a, b) => s * (b[0] - a[0])), [0.9, 0.9, 0.9], 1, 0.6), lathe([[0.236, s * w * 0.86], [0.225, s * w * 0.74], [0.16, s * w * 0.8], [0.06, s * w * 0.72], [0.001, s * w * 0.76]].sort((a, b) => s * (b[0] - a[0])), [0.075, 0.077, 0.083], 0, 0.32), ...Array.from({ length: 9 }, (_, k) => box(0.15, 0.022, 0.012, new THREE.Matrix4().makeRotationZ(k * 0.698).multiply(mt(0.148, 0, s * w * 0.8)), [0.16, 0.165, 0.175], 0, 0.3)), S(new THREE.CylinderGeometry(0.038, 0.045, 0.03, 12), mt(0, 0, s * w * 0.8).multiply(X), MET, 0, 0.3), lathe([[0.232, s * w * 0.9], [0.238, s * w * 0.9]].sort((a, b) => s * (b[0] - a[0])), MET, 0, 0.3)];
    return mergeGeometries([lathe([[0.236, -w * 0.88], [0.262, -w * 0.98], [0.3, -w], [0.335, -w * 0.93], [0.354, -w * 0.78], [0.36, -w * 0.4], [0.36, w * 0.4], [0.354, w * 0.78], [0.335, w * 0.93], [0.3, w], [0.262, w * 0.98], [0.236, w * 0.88]], [0.016, 0.016, 0.017], 0, 0.85), ...side(1), ...side(-1)]);
  }
  if (kind === 'gun') return mergeGeometries([S(new THREE.CylinderGeometry(0.052, 0.058, 0.2, 14), mt(0, 0, 0).multiply(Z), [0.75, 0.75, 0.75], 1, 0.35), S(new THREE.CylinderGeometry(0.036, 0.046, 0.12, 14), mt(-0.15, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)), BLK, 0, 0.5), S(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12), mt(0.15, 0, 0).multiply(Z), MET, 0, 0.25), box(0.045, 0.17, 0.04, mt(-0.05, -0.12, 0), BLK), rod([-0.05, -0.2, 0], [-0.32, -0.33, 0.1], 0.014, BLK), rod([-0.32, -0.33, 0.1], [-0.75, -0.352, 0.32], 0.014, BLK)]);      // nozzle at +x, air hose to the floor
  if (kind === 'jack') return mergeGeometries([                                                   // turns about its wheels at the origin: handle behind (-x), cradle in front
    ...[-0.14, 0.14].map(z => rod([0.26, 0.02, z * 1.2], [-0.42, 0.24, z], 0.02, [0.85, 0.85, 0.85], 1)), rod([-0.42, 0.24, -0.14], [-0.42, 0.24, 0.14], 0.02, [0.85, 0.85, 0.85], 1), rod([-0.42, 0.24, 0], [-0.98, 0.86, 0], 0.019, [0.85, 0.85, 0.85], 1), rod([-0.98, 0.86, -0.24], [-0.98, 0.86, 0.24], 0.018, BLK), box(0.12, 0.05, 0.5, mt(0.3, 0.05, 0), BLK), ...[-0.2, 0.2].map(z => S(new THREE.CylinderGeometry(0.07, 0.07, 0.045, 16), mt(0, 0, z).multiply(X), BLK, 0, 0.6))]);
  if (kind === 'lolli') return mergeGeometries([box(0.12, 0.22, 0.66, mt(0, 0, 0), BLK, 0, 0.4), ...[-0.21, 0, 0.21].map(z => S(new THREE.CylinderGeometry(0.072, 0.072, 0.03, 18), mt(0.065, 0, z).multiply(Z), [2.2, 2.2, 2.2], 1, 0.3)), rod([0, 0.1, 0], [0, 0.6, 0], 0.02, BLK)]);
  const L = CARGLB.ready && CARGLB.lods.lod1.parts, out = [];                                      // the car's own front wing with a nose, pointing +x
  if (L) for (const k of ['wingL', 'wingR']) { const g = new THREE.BufferGeometry(), A = L[k], n = A.pos.length / 3, c = [], t = []; for (let i = 0; i < n; i++) { const p = A.aux[i * 3] === MAT_ID.paint; c.push(...(p ? [0.9, 0.9, 0.9] : [0.03, 0.03, 0.032])); t.push(p ? 1 : 0); } g.setAttribute('position', new THREE.Float32BufferAttribute(A.pos.slice(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(A.nor.slice(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(0.99), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(t, 1)); g.setAttribute('surf', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, i) => i % 2 ? 0 : 0.35), 2)); g.setIndex(Array.from({ length: n }, (_, i) => i)); g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -2.3)).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)); out.push(g); }
  out.push(personLoft([[-0.32, 0.001, 0.001, 0.29], [-0.318, 0.1, 0.13, 0.29], [-0.05, 0.07, 0.108, 0.235], [0.2, 0.05, 0.088, 0.2], [0.33, 0.028, 0.055, 0.19], [0.36, 0.001, 0.001, 0.19]], 16, () => [0.9, 0.9, 0.9, 1, 0.3, 0]).applyMatrix4(new THREE.Matrix4().set(0, 1, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1)));
  return mergeGeometries(out);
}
function initPitCrew() {
  if (CREW.mesh) for (const m of Object.values(CREW.mesh)) { R3.scene.remove(m); m.geometry.dispose(); m.dispose && m.dispose(); }
  CREW.mesh = {}; CREW.slots.length = 0; CREW.lastT = null;
  const mat = personMaterial(), near = R3.quality !== 'low', cap = { tyre: 80, gun: 32, jack: 10, lolli: 5, wing: 5 };
  for (const k of CREW_BODY.concat(CREW_PROPS)) {
    const pairs = ['uarm', 'farm', 'hand', 'thigh', 'shin', 'boot'].includes(k), m = new THREE.InstancedMesh(cap[k] ? crewPropGeo(k) : personGeo(k, near), mat, cap[k] || CREW.max * 21 * (pairs ? 2 : 1));
    m.count = 0; m.frustumCulled = false; m.castShadow = R3.q.shadows > 0; m.receiveShadow = false;
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    R3.scene.add(m); CREW.mesh[k] = m;
  }
}
function hidePitCrew(W) { if (CREW.mesh) for (const m of Object.values(CREW.mesh)) m.count = 0; if (W) for (const c of W.cars) c.pitVis = null; }
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler(0, 0, 0, 'YZX'), _cs = new THREE.Vector3(1, 1, 1), _cp = new THREE.Vector3(), _ccol = new THREE.Color(), _croot = new THREE.Matrix4(), CREW_GLOVE = new THREE.Color(0x15161a);
function crewSuit(team) {                                        // team kit; near-black liveries are lifted a little so folds and lettering still show
  const c = new THREE.Color(team.c1), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return l < 0.035 ? c.lerp(new THREE.Color(0.3, 0.32, 0.36), 0.1) : c;
}
function crewSlot(c, W) {
  const T = W.T, P = T.pit, g = P.sign, b = sampleTrack(T, P.sEntry + c.boxRel, {}), dBox = g * (P.laneOff + 3.4), c2 = new THREE.Color(c.team.c2 || '#dddddd');
  const sl = { car: c, g, cx: b.x + b.nx * dBox, cy: b.y + b.ny * dBox, h: b.h, yaw: Math.atan2(b.ty, b.tx), members: [], t0: W.time, tStop: null, tRel: null, team: crewSuit(c.team), helmet: c2, half: P.boxSpacing * 0.42 };
  // wheel centres from the car's own model (falls back to the 2026 regulation layout)
  let wh = [[1.97, 0.83], [1.97, -0.83], [-1.63, 0.8], [-1.63, -0.8]];
  const v = R3.cars.find(x => x.car === c);
  if (v) { v.root.updateMatrixWorld(true); wh = v.pivots.map(pv => { const q = v.root.worldToLocal(pv.getWorldPosition(new THREE.Vector3())); return [q.x, -q.z]; }); }
  sl.wh = wh;
  const aF = Math.max(wh[0][0], wh[1][0]), aR = Math.min(wh[2][0], wh[3][0]), wing = c.pitWing != null ? c.pitWing : (c.damage || 0) > 0.05;
  const home = (a, l) => [clamp(a, -sl.half, sl.half), g * (5.3 + Math.abs(l) * 0.1)], face = (fa, fl, ta, tl) => Math.atan2(tl - fl, ta - fa);
  const add = (role, st, extra) => { const m = Object.assign({ role, st, home: home(st[0], st[1]), delay: Math.random() * 0.9, size: 0.95 + Math.random() * 0.09, walked: Math.random() * 6 }, extra); m.fc = face(st[0], st[1], m.look ? m.look[0] : 0, m.look ? m.look[1] : 0); sl.members.push(m); return m; };
  wh.forEach(([a, l], i) => {
    const s = Math.sign(l) || 1, fr = i < 2 ? 1 : -1;
    add('gun', [a, l + s * 0.78], { wheel: i, look: [a, l] });
    add('off', [a + fr * 0.62, l + s * 0.92], { wheel: i, look: [a, l + s * 0.1] });
    add('on', [a - fr * 0.68, l + s * 1.0], { wheel: i, look: [a, l + s * 0.1] });
  });
  add('fjack', [aF + 1.95, 0], { look: [aF, 0] });
  add('rjack', [aR - 2.0, 0], { look: [0, 0], wait: [aR - 2.3, g * 1.9] });
  for (const s of [1, -1]) add('stab', [0.15, s * 1.12], { look: [0.15, 0], wait: [0.15, s * 1.65] });
  add('rel', [aF + 1.25, -g * 1.95], { look: [aF + 1.25, 0] });
  if (wing) for (const s of [1, -1]) add('wing', [aF + 1.15, s * 0.95], { look: [aF + 1.15, 0] });
  sl.aF = aF; sl.aR = aR; sl.wing = wing;
  return sl;
}
// position of a member at time t: walk out from the garage, hold the station, walk back after the release
function crewMember(sl, m, t) {
  const out0 = sl.t0 + m.delay, wait = m.wait || m.st, dOut = Math.hypot(wait[0] - m.home[0], wait[1] - m.home[1]), out1 = out0 + dOut / 2.7;
  let a, l, moving = false, dir = 0;
  if (t < out0) { a = m.home[0]; l = m.home[1]; }
  else if (t < out1) { const k = (t - out0) / (out1 - out0); a = lerp(m.home[0], wait[0], k); l = lerp(m.home[1], wait[1], k); moving = true; dir = Math.atan2(wait[1] - m.home[1], wait[0] - m.home[0]); }
  else { a = wait[0]; l = wait[1]; }
  if (m.wait && sl.tStop != null) { const k = clamp((t - sl.tStop - 0.05) / 0.35, 0, 1); a = lerp(m.wait[0], m.st[0], k); l = lerp(m.wait[1], m.st[1], k); }
  if (m.side && t > m.side[2]) { const k = smooth01(clamp((t - m.side[2]) / 0.4, 0, 1)); a = lerp(a, m.side[0], k); l = lerp(l, m.side[1], k); }
  if (sl.tRel != null) {
    const b0 = sl.tRel + 0.9 + m.delay * 0.6, dBack = Math.hypot(m.home[0] - a, m.home[1] - l), b1 = b0 + dBack / 2.4;
    if (t > b0) { const k = Math.min(1, (t - b0) / Math.max(0.01, b1 - b0)); dir = Math.atan2(m.home[1] - l, m.home[0] - a); a = lerp(a, m.home[0], k); l = lerp(l, m.home[1], k); moving = k < 1; if (k >= 1) m.done = true; }
  }
  return { a, l, moving, dir };
}
function crewPut(kind, sl, a, l, y, yawL, color, sz = 1, tilt = 0) {
  const M = CREW.mesh[kind]; if (M.count >= M.instanceMatrix.count) return;
  const ca = Math.cos(sl.yaw), sa = Math.sin(sl.yaw), x = sl.cx + ca * a - sa * l, yy = sl.cy + sa * a + ca * l;
  _cp.set(x, sl.h + y, -yy); _cq.setFromEuler(_ce.set(0, sl.yaw + yawL, tilt)); _cs.set(1, 1, sz);
  _cm.compose(_cp, _cq, _cs); M.setMatrixAt(M.count, _cm); M.setColorAt(M.count, color || sl.team); M.count++;
}
// what the body is doing: numbers in the figure's own axes, eased toward so nobody snaps from pose to pose
const crewReady = () => [0.86, 0.2, 0.3, 0.98, 0.17, 0.3, 0.98, -0.17, 0.08, 0.09, 0.17, -0.1, 0.09, -0.17, 0.1];      // hip height, lean, left hand xyz, right hand xyz, left foot xyz, right foot xyz, head
function crewPose(sl, m, s, t, yawL, held) {
  const work = sl.tStop != null && sl.tRel == null && t >= sl.w0, q = crewReady(), c = Math.cos(yawL), n = Math.sin(yawL), L = (a, l, y) => { const x = a - s.a, z = l - s.l; return [(x * c + z * n) / m.size, y / m.size, (x * n - z * c) / m.size]; }, hands = (A, B) => { q.splice(2, 6, ...A, ...B); };
  if (s.moving) {
    const p = m.walked * 3.9, w = Math.sin(p), k = Math.cos(p); q.splice(0, 15, 0.915 + 0.018 * Math.abs(k), 0.13, 0.12 - 0.24 * w, 1.0, 0.25, 0.12 + 0.24 * w, 1.0, -0.25, 0.32 * w, 0.09 + 0.13 * Math.max(0, k), 0.1, -0.32 * w, 0.09 + 0.13 * Math.max(0, -k), -0.1, 0.06);
  }
  if (m.role === 'gun' && sl.tStop != null && sl.tRel == null && t < m.until) { const b = work ? Math.sin(t * 90) * 0.004 : 0; q[0] = 0.5; q[1] = 0.42; q.splice(8, 7, 0.3, 0.09, 0.15, -0.36, 0.13, -0.13, -0.1); hands([0.4 + b, 0.45, 0.05], [0.3 + b, 0.33, -0.03]); }
  else if (m.role === 'gun') hands([0.33, 0.95, 0.07], [0.22, 0.82, -0.08]);
  if (held) { const u = 0.335, up = clamp((held[2] - 0.36) / 0.6, 0, 1), A = L(held[0] + u, held[1], held[2]), B = L(held[0] - u, held[1], held[2]); if (A[2] > B[2]) hands(A, B); else hands(B, A); if (!s.moving) { q[0] = lerp(0.66, 0.9, up); q[1] = lerp(0.72, 0.06, up); q[8] = 0.16; q[11] = -0.16; q[14] = lerp(-0.25, 0.1, up); } }
  else if (m.role === 'off' && sl.tStop != null && sl.tRel == null) { const w = sl.wh[m.wheel], A = L(w[0] + 0.32, w[1], 0.5), B = L(w[0] - 0.32, w[1], 0.5); q[0] = 0.68; q[1] = 0.7; q[14] = -0.25; if (A[2] > B[2]) hands(A, B); else hands(B, A); }
  if (m.role === 'fjack' || m.role === 'rjack') { const d = m.press || 0; if (!s.moving) { q[0] = lerp(0.88, 0.76, d); q[1] = lerp(0.22, 0.5, d); q[8] = 0.12; q[11] = -0.22; } hands([0.36, lerp(0.9, 0.55, d) / m.size, 0.2], [0.36, lerp(0.9, 0.55, d) / m.size, -0.2]); }
  if (m.role === 'stab' && work) { q[0] = 0.8; q[1] = 0.62; hands([0.56, 0.7, 0.2], [0.56, 0.7, -0.2]); q[8] = 0.2; q[11] = -0.28; }
  if (m.role === 'rel') hands([0.24, 1.18, 0.08], [0.3, 1.24, -0.06]);
  if (m.role === 'wing' && !(sl.tStop != null && t > sl.wEnd - 1.1)) { const lo = work && t > sl.w0 + 0.3; q[0] = lo ? 0.6 : 0.88; q[1] = lo ? 0.75 : 0.15; hands([0.42, lo ? 0.25 : 0.9, 0.25], [0.42, lo ? 0.25 : 0.9, -0.25]); }
  return q;
}
function crewDraw(sl, m, s, yawL, q) {
  const ca = Math.cos(sl.yaw), sa = Math.sin(sl.yaw); _croot.compose(_cp.set(sl.cx + ca * s.a - sa * s.l, sl.h, -(sl.cy + sa * s.a + ca * s.l)), _cq.setFromEuler(_ce.set(0, sl.yaw + yawL, 0)), _cs.set(m.size, m.size, m.size));
  posePerson({ hip: [q[0] < 0.7 ? -0.04 : 0, q[0]], lean: q[1], hands: [[q[2], q[3], q[4]], [q[5], q[6], q[7]]], feet: [[q[8], q[9], q[10]], [q[11], q[12], q[13]]], look: q[14] }, _croot, (part, mat) => { const M = CREW.mesh[part]; if (M.count >= M.instanceMatrix.count) return; M.setMatrixAt(M.count, mat); M.setColorAt(M.count, part === 'hand' ? CREW_GLOVE : part === 'helmet' ? sl.helmet : sl.team); M.count++; });
}
function updatePitCrew(W) {
  if (!CREW.mesh || !W || !W.T.pit) return;
  const T = W.T, P = T.pit, t = W.time, dt = CREW.lastT == null ? 0 : clamp(t - CREW.lastT, 0, 0.1);
  if (CREW.lastT != null && t < CREW.lastT - 0.05) { CREW.slots.length = 0; for (const c of W.cars) c.pitVis = null; }   // flashback / restart
  CREW.lastT = t;
  for (const c of W.cars) {
    if (!c.pitState || c.retired || c.boxRel == null || CREW.slots.some(s => s.car === c)) continue;
    const toBox = c.boxRel - fwdDist(T, P.sEntry, c.s);
    if (c.pitState === 1 && toBox < 240 && toBox > -1 && CREW.slots.length < CREW.max) CREW.slots.push(crewSlot(c, W));
  }
  for (const k in CREW.mesh) CREW.mesh[k].count = 0;
  const cams = R3.views.map(v => v.cam.position), ease = 1 - Math.exp(-dt * 13);
  for (let si = CREW.slots.length - 1; si >= 0; si--) {
    const sl = CREW.slots[si], c = sl.car;
    if (c.pitState === 2 && sl.tStop == null) {
      const pl = c.pitPlan && W.time - c.pitPlan.t0 < 60 ? c.pitPlan : { t0: t, pen: 0, total: 2.4, wing: false, slow: -1, slowT: 0 };
      sl.tStop = pl.t0; sl.plan = pl;
      const w0 = pl.t0 + pl.pen, wEnd = pl.t0 + pl.total;
      sl.w0 = w0; sl.wEnd = wEnd;
      for (const m of sl.members) {
        const w = m.wheel != null && sl.wh[m.wheel], sw = pl.slow === m.wheel ? pl.slowT : 0;
        if (m.role === 'off') m.side = [m.st[0] + (m.wheel < 2 ? 0.3 : -0.3), m.st[1] + Math.sign(m.st[1]) * 0.75, w0 + 0.5];
        if (m.role === 'fjack') m.side = [m.st[0] + 0.3, sl.g * 1.8, wEnd - 0.3];
        if (m.role === 'rjack') m.side = [m.st[0] - 0.4, m.st[1], wEnd - 0.28];
        if (m.role === 'stab') m.side = [m.st[0], Math.sign(m.st[1]) * 1.6, wEnd - 0.35];
        if (m.role === 'on') m.fit = [w0 + 0.6 + sw, w0 + 1.05 + sw];
        if (m.role === 'gun') m.until = Math.min(wEnd - 0.2, w0 + 1.6 + sw);
      }
    }
    if (sl.tStop != null && c.pitState !== 2 && sl.tRel == null) sl.tRel = t;
    if (sl.tStop == null && (!c.pitState || c.retired)) sl.tRel = sl.tRel ?? t;
    if (c.retired || STATE.W !== W) { CREW.slots.splice(si, 1); c.pitVis = null; continue; }
    if (sl.tStop != null && sl.tRel == null && c.pitFree) { const k = 1 - Math.exp(-dt * 7), q = c.pose; sl.cx += (q.x - sl.cx) * k; sl.cy += (q.y - sl.cy) * k; sl.yaw = _lerpA(sl.yaw, q.yaw, k); }   // the crew moves to where a hand-driven car really stopped
    // car on the jacks, wheels off between "old tyre out" and "new tyre on"
    const lift = sl.tStop != null && sl.tRel == null ? Math.min(clamp((t - sl.w0 - 0.05) / 0.18, 0, 1), clamp((sl.wEnd - 0.12 - t) / 0.2, 0, 1)) : 0;
    c.pitVis = sl.tStop != null && sl.tRel == null ? { lift, off: [0, 1, 2, 3].map(i => t > sl.w0 + 0.45 && t < sl.members.find(m => m.role === 'on' && m.wheel === i).fit[1]) } : null;
    // draw only crews near a camera; the state machine above keeps running either way
    let near = false; for (const p of cams) { const dx = p.x - sl.cx, dz = p.z + sl.cy; if (dx * dx + dz * dz < 320 * 320) near = true; }
    let allHome = sl.tRel != null;
    for (const m of sl.members) {
      const s = crewMember(sl, m, t); if (!m.done) allHome = false;
      if (m.pa != null) m.walked += Math.hypot(s.a - m.pa, s.l - m.pl); m.pa = s.a; m.pl = s.l;
      if (!near || (m.done && sl.tRel != null)) continue;
      const want = s.moving ? s.dir : m.fc; m.yaw = m.yaw == null ? want : _lerpA(m.yaw, want, 1 - Math.exp(-dt * 9)); const yawL = m.yaw, front = [s.a + Math.cos(yawL) * 0.42, s.l + Math.sin(yawL) * 0.42, 0.96];
      if (m.role === 'fjack' || m.role === 'rjack') m.press = lift;
      // the tyre in this member's hands, if any
      let held = null, col = null; const w = m.wheel != null && sl.wh[m.wheel], width = m.wheel < 2 ? 0.78 : 1.04;
      if (m.role === 'on' && !(sl.tStop != null && t > m.fit[1])) { const k = m.fit ? smooth01(clamp((t - m.fit[0]) / (m.fit[1] - m.fit[0]), 0, 1)) : 0; held = [lerp(front[0], w[0], k), lerp(front[1], w[1], k), lerp(front[2], 0.36, k)]; col = (COMPOUNDS[(sl.plan && c.compound) || c.nextCompound || 'M'] || COMPOUNDS.M).color; }
      if (m.role === 'off' && sl.tStop != null && t > sl.w0 + 0.45) { const k = smooth01(clamp((t - sl.w0 - 0.45) / 0.4, 0, 1)); held = [lerp(w[0], front[0], k), lerp(w[1], front[1], k), lerp(0.36, front[2], k)]; col = COMPOUNDS[(sl.plan && sl.plan.oldCmp) || 'M'].color; }
      const q = crewPose(sl, m, s, t, yawL, held); if (!m.q) m.q = q.slice(); const fast = held ? 1 - Math.exp(-dt * 30) : ease; for (let i = 0; i < 15; i++) m.q[i] += (q[i] - m.q[i]) * (s.moving && i > 7 ? 1 - Math.exp(-dt * 30) : i > 1 && i < 8 ? fast : ease);
      crewDraw(sl, m, s, yawL, m.q);
      const at = (d, z = 0) => [s.a + Math.cos(yawL) * d + Math.sin(yawL) * z, s.l + Math.sin(yawL) * d - Math.cos(yawL) * z];
      if (held) crewPut('tyre', sl, held[0], held[1], held[2], 0, _ccol.set(col), width);
      if (m.role === 'gun') { const down = m.q[0] < 0.7 ? 1 : 0, h = [(m.q[2] + m.q[5]) / 2, (m.q[3] + m.q[6]) / 2 * m.size + 0.05]; crewPut('gun', sl, ...at(h[0] + 0.02), down ? lerp(h[1], 0.38, 0.7) : h[1], yawL, sl.helmet, 1, down ? 0 : -0.5); }
      if (m.role === 'fjack' || m.role === 'rjack') crewPut('jack', sl, ...at(1.34), 0.07, yawL, sl.helmet, 1, (m.press || 0) * 0.36 - 0.03);
      if (m.role === 'rel' && !(sl.tRel != null && t > sl.tRel + 2)) {        // release lights under the boom, in the driver's eyeline: red until the crew is clear
        const go = sl.tStop != null && (t > sl.wEnd - 0.15 || sl.tRel != null);
        crewPut('lolli', sl, 3.05, -sl.g * 0.15, 2.25, Math.PI, _ccol.set(go ? '#19d45a' : '#ff2a2a'));
      }
      if (m.role === 'wing' && m.st[1] > 0 && !(sl.tStop != null && t > sl.wEnd - 1.1 && sl.tRel == null)) { const lo = sl.tStop != null && t > sl.w0 + 0.3; crewPut('wing', sl, lo ? sl.aF + 0.6 : s.a, 0, lo ? 0.02 : 0.72, 0, sl.team); }
    }
    if (allHome && sl.tRel != null && t > sl.tRel + 1.5) CREW.slots.splice(si, 1);
  }
  for (const k in CREW.mesh) { const M = CREW.mesh[k]; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; }
}
