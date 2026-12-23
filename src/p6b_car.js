// =====================================================================================
//  8b. THE CAR — "Open-Wheel Formula Car" by tevy (CC0), loaded at runtime in three levels of detail.
//      Geometry is shared by all 22 cars; every car has its own material: livery (sponsors, number, panel lines),
//      carbon weave, tyre markings, baked shading, brake glow. If the download fails the built-in car stays.
// =====================================================================================
const GLB_URL = 'https://tevy.dev/models/formula-car/v1/';
const CARGLB = { lods: {}, tex: {}, loading: false, ready: false, failed: false, geo: {} };
const GLB_SHIFT = 0.17;                                   // model axle midpoint -> our centre of gravity reference
function loadCarModels() {
  if (CARGLB.loading || SETTINGS.carModel === false || R3.quality === 'low') return;
  CARGLB.loading = true;
  try {
    const ktx2 = new KTX2Loader().setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/').detectSupport(R3.renderer);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2), want = R3.quality === 'medium' ? ['lod1', 'lod2'] : ['lod1', 'lod2', 'lod0'];
    let left = want.length;
    for (const l of want) loader.load(GLB_URL + l + '.glb', g => {
      try { CARGLB.lods[l] = prepareGlb(g.scene, l); } catch (e) { CARGLB.failed = true; console.warn('car model', e); }
      done();
    }, undefined, () => { if (l !== 'lod0') CARGLB.failed = true; done(); });       // without the finest level the middle one is used close up too
    const done = () => { if (--left === 0 && !CARGLB.failed) { CARGLB.ready = true; ktx2.dispose(); if (STATE.mode === 'menu') menuShowCar(); } };
  } catch (e) { CARGLB.failed = true; }
}
// what a surface is: the shader treats each kind differently
const MAT_ID = { plain: 0, paint: 1, carbon: 2, tyre: 3, helmet: 4, brake: 5, light: 6, display: 7, suit: 8, glass: 0 };
const glbKind = n => /^helmet/.test(n) ? 'helmet' : /^suit/.test(n) ? 'suit' : /^paint/.test(n) ? 'paint' : /carbon|wheel_cover/.test(n) ? 'carbon' : /^tire/.test(n) ? 'tyre' : /^brake_duct|^rim/.test(n) ? 'brake' : /^rain_light/.test(n) ? 'light' : /^display/.test(n) ? 'display' : /^mirror_glass/.test(n) ? 'glass' : 'plain';
// livery sheet: left side, right side, top view of the car, each a straight projection in metres (see carLivery)
const LV = { z: 2.8, side: 0.3125, top: 0.7 };
function liveryUv(x, y, z, side) {
  if (side) return x > 0 ? [(LV.z - z) / (2 * LV.z), 1 - (1 - y) * LV.side] : [(z + LV.z) / (2 * LV.z), 1 - LV.side - (1 - y) * LV.side];
  return [(z + LV.z) / (2 * LV.z), (0.5 + clamp(x / LV.top, -1, 1) * 0.5) * (1 - 2 * LV.side)];
}
function prepareGlb(scene, lod) {
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName('formula-car') || scene, inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const partOf = o => { for (let p = o; p && p !== root; p = p.parent) { if (/^wheel_(FL|FR|RL|RR)$/.test(p.name)) return p.name; if (p.name === 'drs_flap') return 'flap'; if (p.name === 'steering_wheel') return 'steer'; } return 'body'; };
  const parts = {}, pivots = {}, helmet = new THREE.Box3(), dash = new THREE.Box3();
  for (const [n, k] of [['wheel_FL', 'wheel_FL'], ['wheel_FR', 'wheel_FR'], ['wheel_RL', 'wheel_RL'], ['wheel_RR', 'wheel_RR'], ['drs_flap', 'flap'], ['steering_wheel', 'steer']]) { const o = root.getObjectByName(n); if (o) pivots[k] = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); }
  const m = new THREE.Matrix4(), full = new THREE.Matrix4(), nm = new THREE.Matrix3(), nf = new THREE.Matrix3(), v = new THREE.Vector3(), c = new THREE.Color(), P3 = [0, 1, 2].map(() => new THREE.Vector3()), nn = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isMesh) return;
    const part = partOf(o), base = part === 'body' ? inv : new THREE.Matrix4().copy(pivots[part]).invert().multiply(inv);
    m.multiplyMatrices(base, o.matrixWorld); nm.getNormalMatrix(m); full.multiplyMatrices(inv, o.matrixWorld); nf.getNormalMatrix(full);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), U1 = g.getAttribute('uv1'), mat = o.material, kind = glbKind(mat.name || '');
    c.copy(mat.color || c.set(0xffffff)); if (kind === 'carbon') c.setRGB(0.05, 0.051, 0.054); if (kind === 'tyre') c.setRGB(0.026, 0.026, 0.027); if (kind === 'glass') c.setRGB(0.75, 0.78, 0.8);
    if (mat.aoMap) CARGLB.tex['ao' + lod] = mat.aoMap;
    if (kind === 'carbon' && mat.map) { CARGLB.tex.weave = mat.map; CARGLB.tex.weaveN = mat.normalMap; }
    if (kind === 'tyre' && mat.normalMap) CARGLB.tex.tyreN = mat.normalMap;
    const rough = kind === 'carbon' ? 0.55 : kind === 'glass' ? 0.04 : mat.roughness ?? 0.5, metal = kind === 'carbon' ? 0 : kind === 'glass' ? 1 : mat.metalness ?? 0, coat = kind === 'paint' || kind === 'helmet' ? 1 : kind === 'carbon' ? 0.25 : 0, aoU = !mat.aoMap ? null : mat.aoMap.channel ? U1 : U;
    const T = parts[part] || (parts[part] = { pos: [], nor: [], col: [], pbr: [], uv: [], aux: [] });
    for (let t = 0; t < P.count; t += 3) {
      nn.set(0, 0, 0);
      for (let k = 0; k < 3; k++) { P3[k].set(P.getX(t + k), P.getY(t + k), P.getZ(t + k)).applyMatrix4(full); if (N) nn.add(v.set(N.getX(t + k), N.getY(t + k), N.getZ(t + k)).applyMatrix3(nf)); }
      const nose = Math.abs(P3[0].x) < 0.3 && P3[0].z > 2.05, side = !nose && Math.abs(nn.x) > Math.abs(nn.y) * 0.75, left = (P3[0].x + P3[1].x + P3[2].x) * 0.3 + nn.x > 0 ? 1 : -1;   // one projection per triangle
      for (let k = 0; k < 3; k++) {
        const i = t + k, q = P3[k]; v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m); T.pos.push(v.x, v.y, v.z); if (kind === 'display' && part === 'steer') dash.expandByPoint(v);
        if (kind === 'helmet') helmet.expandByPoint(q);
        if (N) { v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize(); T.nor.push(v.x, v.y, v.z); } else T.nor.push(0, 1, 0);
        T.col.push(c.r, c.g, c.b); T.pbr.push(rough, metal, coat);
        const uv = kind === 'paint' ? liveryUv(side ? left : part === 'flap' && nn.y < 0 ? -q.x : q.x, q.y, q.z, side) : U ? [U.getX(i), U.getY(i)] : [0, 0]; T.uv.push(uv[0], uv[1]);
        T.aux.push(MAT_ID[kind], aoU ? aoU.getX(i) : -1, aoU ? aoU.getY(i) : -1);
      }
    }
  });
  for (const k in parts) for (const a in parts[k]) parts[k][a] = new Float32Array(parts[k][a]);
  return { parts, pivots, helmet, dash };
}
const GLB_ATTR = [['position', 'pos', 3], ['normal', 'nor', 3], ['color', 'col', 3], ['pbr', 'pbr', 3], ['uv', 'uv', 2], ['aux', 'aux', 3]];
// one geometry per (level, part), shared by every car; 'merged' puts the whole car in one mesh for the far level
function glbGeo(lod, part, merged) {
  const key = lod + part; if (CARGLB.geo[key]) return CARGLB.geo[key];
  const L = CARGLB.lods[lod], src = merged ? Object.keys(L.parts) : [part], g = new THREE.BufferGeometry(), v = new THREE.Vector3();
  for (const [name, a, size] of GLB_ATTR) {
    let n = 0, o = 0; for (const p of src) n += L.parts[p][a].length;
    const out = new Float32Array(n);
    for (const p of src) {
      const A = L.parts[p][a]; out.set(A, o);
      if (a === 'pos' && merged && p !== 'body') for (let i = 0; i < A.length; i += 3) { v.fromArray(A, i).applyMatrix4(L.pivots[p]); v.toArray(out, o + i); }
      if (a === 'aux' && merged) for (let i = 0; i < A.length; i += 3) if (A[i] === MAT_ID.tyre || A[i] === MAT_ID.brake) out[o + i] = 0;          // wheel markings need wheel-local positions
      o += A.length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  g.computeBoundingSphere(); return (CARGLB.geo[key] = g);
}

// ---------------- livery ----------------
const lumOf = hex => { const c = new THREE.Color(hex); return c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; };
const inkOn = hex => lumOf(hex) > 0.3 ? '#101216' : '#ffffff';
function carLivery(team, num) {
  const W = R3.quality === 'medium' ? 1024 : 1536, H = W / 2, k = W / (2 * LV.z), sh = H * LV.side, th = H * (1 - 2 * LV.side), c1 = team.c1, c2 = team.c2, c3 = team.c3 || '#ffffff', pat = team.pattern || 'sweep';
  const h0 = team.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 7) >>> 0, sp = n => SPONSORS[(h0 + n * 5) % SPONSORS.length];
  const t = canvasTex(W, H, g => {
    g.fillStyle = c1; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => p.length === 2 ? (i ? g.lineTo(...p) : g.moveTo(...p)) : g.bezierCurveTo(...p)); g.fill(); };
    const line = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => p.length === 2 ? (i ? g.lineTo(...p) : g.moveTo(...p)) : g.bezierCurveTo(...p)); g.stroke(); };
    // shapes are drawn in metres: along the car (z, forward +) and up
    const shapes = () => {
      if (pat === 'sweep') { const e = [[2.8, 0.36], [1.7, 0.36, 1.0, 0.24, 0.1, 0.33], [-0.9, 0.42, -1.5, 0.60, -2.8, 0.66]]; poly([...e, [-2.8, 0], [2.8, 0]], c2); line(e, 0.022, c3); }
      else if (pat === 'split') { const e = [[2.8, 0.30], [1.2, 0.36, 0.6, 0.36, -0.2, 0.36], [-1.2, 0.36, -1.7, 0.42, -2.8, 0.60]]; poly([...e, [-2.8, 0], [2.8, 0]], c2); line(e, 0.02, c3); line(e.map(p => p.map((v, i) => i % 2 ? v + 0.045 : v)), 0.01, c3); }
      else if (pat === 'arrow') { poly([[-2.8, 1], [-1.3, 1], [-0.75, 0.52], [-1.5, 0], [-2.8, 0]], c2); line([[-1.24, 1], [-0.69, 0.52], [-1.44, 0]], 0.03, c3); poly([[2.8, 0.2], [2.8, 0.45], [2.05, 0.42], [2.25, 0.2]], c2); poly([[0.95, 0], [0.3, 0], [0.62, 0.22], [0.95, 0.2]], c2); }
      else if (pat === 'fade') { const gr = g.createLinearGradient(-2.4, 0, 0.7, 0.5); gr.addColorStop(0, c2); gr.addColorStop(0.45, c2); gr.addColorStop(1, c2 + '00'); g.fillStyle = gr; g.fillRect(-2.8, 0, 3.7, 1); for (let i = 0; i < 6; i++) { const z = 0.55 - i * 0.2, w = 0.02 + i * 0.014; poly([[z, 0], [z + w, 0], [z + w + 0.34, 1], [z + 0.34, 1]], c2); } line([[2.8, 0.31], [1.4, 0.4, 0.8, 0.2, -0.6, 0.17], [-2.8, 0.17]], 0.018, c3); }
      else { for (let i = 0; i < 3; i++) { const z = -0.35 - i * 0.3; poly([[z, 0], [z + 0.17, 0], [z + 0.62, 1], [z + 0.45, 1]], i === 1 ? c3 : c2); } poly([[-2.8, 0], [-1.35, 0], [-0.9, 1], [-2.8, 1]], c2); poly([[2.8, 0], [2.8, 0.2], [0.6, 0.2], [0.5, 0]], c2); }
    };
    const seams = () => {                                            // shut lines, fasteners and cooling slots
      const s = 'rgba(0,0,0,.6)'; line([[1.98, 0.1], [2.0, 0.5]], 0.006, s); line([[0.86, 0.45], [0.2, 0.5], [-0.6, 0.62, -1.2, 0.55, -1.9, 0.4]], 0.005, s); line([[-0.42, 0.55], [-0.5, 0.95]], 0.005, s); line([[-1.55, 0.2], [-1.6, 0.7]], 0.005, s);
      for (let i = 0; i < 7; i++) line([[-0.72 - i * 0.075, 0.56 - i * 0.012], [-0.78 - i * 0.075, 0.66 - i * 0.014]], 0.014, 'rgba(0,0,0,.72)');
      g.fillStyle = 'rgba(0,0,0,.5)'; for (const [z, y] of [[1.95, 0.25], [1.95, 0.42], [0.7, 0.48], [0.1, 0.52], [-0.35, 0.6], [-1.5, 0.3], [-1.5, 0.5], [-1.95, 0.42]]) { g.beginPath(); g.arc(z, y, 0.008, 0, 6.3); g.fill(); }
      const d = g.createLinearGradient(0, 0.34, 0, 0.02); d.addColorStop(0, 'rgba(24,20,16,0)'); d.addColorStop(1, 'rgba(24,20,16,.42)'); g.fillStyle = d; g.fillRect(-2.8, 0, 5.6, 0.34);          // road film low on the car
    };
    const text = (s, x, y, px, col, max, edge) => { g.font = `italic 900 ${px}px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif`; if (edge) { g.lineWidth = px * 0.14; g.lineJoin = 'round'; g.strokeStyle = edge; g.strokeText(s, x, y, max); } g.fillStyle = col; g.fillText(s, x, y, max); };
    for (const L of [true, false]) {
      const y0 = L ? 0 : sh, dir = L ? -1 : 1, X = z => W / 2 + dir * z * k, Y = y => y0 + (1 - y) * sh;
      g.save(); g.beginPath(); g.rect(0, y0, W, sh); g.clip();
      g.save(); g.setTransform(dir * k, 0, 0, -sh, W / 2, y0 + sh); shapes(); seams(); g.restore();
      const px = m => m * k, low = { sweep: c2, split: c2, arrow: c1, fade: c2, stripes: c1 }[pat] || c2, back = pat === 'sweep' || pat === 'split' ? c1 : c2;
      text(sp(0), X(0.1), Y(0.25), px(0.2), inkOn(low), px(1.25)); text(sp(1), X(-1.12), Y(0.47), px(0.11), inkOn(back), px(0.7)); text(sp(2), X(1.35), Y(0.4), px(0.085), inkOn(c1), px(0.6));
      const ink = inkOn(pat === 'fade' ? c2 : c1); text(String(num), X(-0.62), Y(0.77), px(0.2), ink, px(0.4), ink === '#ffffff' ? '#101216' : '#ffffff');
      for (const [z, y, w] of [[-2.45, 0.62, 0.5], [2.46, 0.24, 0.42]]) { g.fillStyle = c2; g.fillRect(X(z) - px(w / 2), Y(y) - px(0.06), px(w), px(0.12)); text(sp(3), X(z), Y(y), px(0.1), inkOn(c2), px(w * 0.9)); }
      g.restore();
    }
    g.save(); g.setTransform(k, 0, 0, -th / 2 / LV.top, W / 2, 2 * sh + th / 2);                                                    // seen from above: forward to the right, the car's left side up
    if (pat === 'fade') { const gr = g.createLinearGradient(-2.4, 0, 0.7, 0); gr.addColorStop(0, c2); gr.addColorStop(0.45, c2); gr.addColorStop(1, c2 + '00'); g.fillStyle = gr; g.fillRect(-2.8, -1, 3.7, 2); }
    if (pat === 'arrow') poly([[-2.8, 1], [-0.95, 1], [-0.75, 0.4], [-0.6, 0], [-0.75, -0.4], [-0.95, -1], [-2.8, -1]], c2);
    if (pat === 'stripes') poly([[-2.8, 1], [-1.0, 1], [-1.0, -1], [-2.8, -1]], c2);
    poly([[2.8, 0.2], [2.35, 0.2], [1.95, 0.0], [2.35, -0.2], [2.8, -0.2]], c2); line([[2.33, 0.2], [1.92, 0], [2.33, -0.2]], 0.02, c3);
    if (pat !== 'fade') { g.fillStyle = c2; g.fillRect(-2.4, -0.035, 2.3, 0.07); g.fillStyle = c3; g.fillRect(-2.4, 0.04, 2.3, 0.01); g.fillRect(-2.4, -0.05, 2.3, 0.01); }
    line([[1.98, -0.3], [1.98, 0.3]], 0.006, 'rgba(0,0,0,.6)'); line([[0.95, -0.4], [0.95, 0.4]], 0.006, 'rgba(0,0,0,.6)');
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) line([[-0.15 - i * 0.09, s * 0.36], [-0.2 - i * 0.09, s * 0.52]], 0.016, 'rgba(0,0,0,.7)');
    g.restore();
    const Xt = z => W / 2 + z * k, yc = 2 * sh + th / 2, ky = th / 2 / LV.top;
    const turned = (s, z, x, m, col, max, rot, edge) => { g.save(); g.translate(Xt(z), yc - x * ky); g.rotate(rot); g.scale(ky / k, 1); text(s, 0, 0, m * k, col, max * k, edge); g.restore(); };
    turned(String(num), 1.52, 0, 0.24, inkOn(c1), 0.3, Math.PI / 2, inkOn(c1) === '#ffffff' ? '#101216' : '#ffffff');                        // number on the nose, read from the front
    g.fillStyle = c2; g.fillRect(Xt(-2.8), yc - 0.62 * ky, 0.42 * k, 1.24 * ky); turned(sp(0), -2.62, 0, 0.17, inkOn(c2), 0.86, -Math.PI / 2);  // rear wing flap, read from behind
    for (const s of [-1, 1]) turned(sp(4), 0.28, s * 0.45, 0.1, inkOn(c1), 0.6, 0);
  }, false);
  t.onUpdate = () => { t.image.width = t.image.height = 1; t.onUpdate = null; };      // the GPU has its copy: free the canvas memory
  return t;
}
// tyre sidewall: brand and stripe in polar form (u = angle, v = radius); red = compound colour, green = white lettering
function tyreMarks() {
  return TEX.tyreMarks || (TEX.tyreMarks = canvasTex(2048, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; g.textAlign = 'center';
    for (let s = 0; s < 2; s++) { const x = s * w / 2; g.fillStyle = '#f00'; g.fillRect(x + 40, 14, 700, 11); g.fillRect(x + 40, 100, 700, 9);
      g.font = 'italic 900 74px "Barlow Condensed", system-ui'; g.fillText('TERRAGRIP', x + 300, 64, 430); g.fillStyle = '#0f0'; g.font = '800 50px "Barlow Condensed", system-ui'; g.fillText('GRAND PRIX', x + 640, 64, 210); g.font = '700 26px system-ui'; g.fillText('305/720-18', x + 880, 64, 150); }
  }, true, false));
}

// ---------------- material ----------------
const CARLOOK = { wet: { value: 0 } };
function carPaint(team, num, lod, compound, share) {
  const T = CARGLB.tex, blank = TEX.white1 || (TEX.white1 = canvasTex(2, 2, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 2, 2); }, true, false));
  const U = share || { uLivery: { value: carLivery(team, num) }, uTyre: { value: new THREE.Color((COMPOUNDS[compound] || COMPOUNDS.M).color) }, uHelm: { value: new THREE.Color(num % 2 ? team.c2 : team.c3 || team.c2) }, uSuit: { value: new THREE.Color(team.c1).lerp(new THREE.Color(team.c2), 0.15) },
    uMarks: { value: tyreMarks() }, uWeave: { value: T.weave || blank }, uWeaveN: { value: T.weaveN || null }, uTyreN: { value: T.tyreN || null }, uRainL: { value: 0 }, uBrake: { value: 0 }, uSpin: { value: 0 }, uWetC: CARLOOK.wet, uDash: { value: blank }, uDashBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1 }), matte = team.finish === 'matte';
  m.userData.u = U; const ao = { value: T['ao' + lod] || blank };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { uAo: ao, uMatte: { value: matte ? 1 : 0 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pbr; attribute vec3 aux; varying vec3 vPbr; varying vec3 vAux; varying vec2 vUvC; varying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr; vAux = aux; vUvC = uv; vOP = position;');
    const F = [
      ['#include <common>', `#include <common>
varying vec3 vPbr; varying vec3 vAux; varying vec2 vUvC; varying vec3 vOP;
uniform sampler2D uLivery, uMarks, uWeave, uWeaveN, uTyreN, uAo; uniform vec3 uTyre, uHelm, uSuit; uniform sampler2D uDash; uniform vec4 uDashBox; uniform float uRainL, uBrake, uSpin, uWetC, uMatte;
vec3 carN(vec3 n, vec3 p, vec2 uv, sampler2D t, float k) { vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 q1p = cross(q1, n), q0p = cross(n, q0), T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float d = max(dot(T, T), dot(B, B)), s = d == 0.0 ? 0.0 : inversesqrt(d); vec3 m = texture2D(t, uv).xyz * 2.0 - 1.0; return normalize(T * m.x * k * s + B * m.y * k * s + n * m.z); }`],
      ['#include <color_fragment>', `#include <color_fragment>
int kind = int(vAux.x + 0.5); float rgh = vPbr.x, coatK = vPbr.z;
if (kind == 1) { diffuseColor.rgb = texture2D(uLivery, vUvC).rgb; rgh = 0.34; if (uMatte > 0.5) { coatK = 0.12; rgh = 0.5; } }
else if (kind == 2) diffuseColor.rgb = vColor.rgb * (0.35 + 1.3 * texture2D(uWeave, vUvC).g);
else if (kind == 4) { diffuseColor.rgb = uHelm; rgh = 0.3; }
else if (kind == 8) diffuseColor.rgb = uSuit;
else if (kind == 3) {
  float r = length(vOP.yz), side = smoothstep(0.075, 0.1, abs(vOP.x)), v = (r - 0.262) / 0.07;                     // sidewall: between the rim and the shoulder
  if (v > 0.0 && v < 1.0) {
    vec2 q = vec2(atan(vOP.y, vOP.z * sign(vOP.x)) / 6.28318, v); vec3 mk = texture2D(uMarks, q).rgb, av = vec3(v > 0.8 && v < 0.9 || v > 0.14 && v < 0.22 ? 0.68 : v > 0.22 && v < 0.78 ? 0.05 : 0.0, v > 0.3 && v < 0.7 ? 0.03 : 0.0, 0.0);
    mk = mix(mk, av, uSpin) * side; diffuseColor.rgb = mix(mix(diffuseColor.rgb, uTyre * 0.85, mk.r), vec3(0.75), mk.g);                            // turning fast, the lettering smears into rings
  } else if (r > 0.33) { diffuseColor.rgb *= 1.35 + 0.35 * sin(vOP.x * 90.0) * sin(vOP.x * 37.0); rgh = 0.86; }                                    // scrubbed tread
}
float carAo = vAux.y < -0.5 ? 1.0 : texture2D(uAo, vAux.yz).r;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(rgh, rgh * 0.55, uWetC);'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vPbr.y;'],
      ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (kind == 2) normal = carN(normal, -vViewPosition, vUvC, uWeaveN, 0.8); else if (kind == 3) normal = carN(normal, -vViewPosition, vUvC, uTyreN, 0.7);'],
      ['#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (kind == 6) totalEmissiveRadiance += vec3(9.0, 0.15, 0.08) * uRainL;
else if (kind == 7) { diffuseColor.rgb = vec3(0.004); totalEmissiveRadiance += texture2D(uDash, vec2(1.0 - (vOP.x - uDashBox.x) * uDashBox.z, (vOP.y - uDashBox.y) * uDashBox.w)).rgb * 0.7; }
else if (kind == 5) { float r = length(vOP.yz); totalEmissiveRadiance += vec3(5.0, 0.9, 0.08) * uBrake * smoothstep(0.23, 0.12, r); }`],
      ['#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * coatK;') + '\nif (kind == 2) { material.specularColor *= 0.55; material.specularF90 = 0.45; }'],
      ['#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= carAo; reflectedLight.indirectSpecular *= mix(carAo, 1.0, 0.25); clearcoatSpecularIndirect *= mix(carAo, 1.0, 0.35);'],
    ];
    for (const [a, b] of F) sh.fragmentShader = sh.fragmentShader.replace(a, b);
  };
  m.customProgramCacheKey = () => 'carpaint1';
  return m;
}

// ---------------- the assembled car ----------------
// Damage needs the outer front-wing sections as their own meshes: split a non-indexed geometry by triangle centroid.
// cls(x, y, z) -> 0 keep in the body, 1 left wing section, 2 right wing section. Cached per source geometry.
const WING_SPLIT = new WeakMap();
function splitWing(g, cls) {
  if (WING_SPLIT.has(g)) return WING_SPLIT.get(g);
  const names = Object.keys(g.attributes), P = g.attributes.position.array, out = [[], [], []].map(() => Object.fromEntries(names.map(n => [n, []])));
  for (let t = 0; t < P.length / 9; t++) {
    const k = cls((P[t * 9] + P[t * 9 + 3] + P[t * 9 + 6]) / 3, (P[t * 9 + 1] + P[t * 9 + 4] + P[t * 9 + 7]) / 3, (P[t * 9 + 2] + P[t * 9 + 5] + P[t * 9 + 8]) / 3);
    for (const n of names) { const A = g.attributes[n], is = A.itemSize, arr = A.array; for (let v = 0; v < 3 * is; v++) out[k][n].push(arr[t * 3 * is + v]); }
  }
  const res = out.map(o => { const ng = new THREE.BufferGeometry(); for (const n of names) ng.setAttribute(n, new THREE.Float32BufferAttribute(o[n], g.attributes[n].itemSize)); ng.computeBoundingSphere(); return ng; });
  WING_SPLIT.set(g, res); return res;
}
const GLB_WHEELS = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'];
function contactShadow() {                                // soft dark patch the car always leaves on the road, whatever the light
  const t = TEX.contact || (TEX.contact = canvasTex(256, 128, (g, w, h) => {
    const s = w / 6; g.clearRect(0, 0, w, h); g.filter = 'blur(6px)'; g.fillStyle = 'rgba(0,0,0,.95)'; const box = (x0, x1, y, hw) => g.fillRect(w / 2 + x0 * s, h / 2 + (y - hw) * s, (x1 - x0) * s, hw * 2 * s);
    box(-2.2, 1.7, 0, 0.62); box(-1.3, 0.9, 0, 0.78); box(2.1, 2.75, 0, 0.92); g.fillStyle = '#000'; for (const y of [-0.8, 0.8]) { box(1.55, 2.1, y, 0.17); box(-2.05, -1.45, y, 0.22); }
  }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.9 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.018; return m;
}
function createGlbCar(team, driver, compound) {
  const root = new THREE.Group(); root.rotation.order = 'YZX';
  const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.position.x = GLB_SHIFT; root.add(inner);   // model +Z forward -> our +X
  const L1 = CARGLB.lods.lod1, mid = carPaint(team, driver ? driver.num : 0, 'lod1', compound), near = CARGLB.lods.lod0 ? carPaint(team, 0, 'lod0', compound, mid.userData.u) : null;
  const fl = new THREE.Vector3().setFromMatrixPosition(L1.pivots.wheel_FL), ls = Math.sign(fl.x) || 1;   // model: +z forward, x toward the car's left (ls)
  const cls = (x, y, z) => z > fl.z + 0.45 && y < 0.42 && Math.abs(x) > 0.28 ? (x * ls > 0 ? 1 : 2) : 0, swap = [];
  const mesh = (geoOf, cast) => { const m = new THREE.Mesh(geoOf('lod1'), mid); m.castShadow = cast; m.receiveShadow = true; swap.push([m, geoOf]); return m; };
  const body = mesh(l => splitWing(glbGeo(l, 'body'), cls)[0], true); inner.add(body);
  const fw = [1, 2].map(k => { const grp = new THREE.Group(); grp.add(mesh(l => splitWing(glbGeo(l, 'body'), cls)[k], true)); grp.userData.droop = { axis: 'z', ang: -0.13 * (k === 2 ? -ls : ls) }; inner.add(grp); return grp; });
  const bodyLow = new THREE.Mesh(glbGeo('lod2', 'all', true), mid); bodyLow.visible = false; inner.add(bodyLow);
  const rf = new THREE.Group(); L1.pivots.flap.decompose(rf.position, rf.quaternion, rf.scale); rf.add(mesh(l => glbGeo(l, 'flap'), true)); inner.add(rf);
  const wheels = [], pivots = [];
  for (const n of GLB_WHEELS) {
    const piv = new THREE.Group(), base = new THREE.Group(); L1.pivots[n].decompose(base.position, base.quaternion, base.scale);
    piv.position.copy(base.position); base.position.set(0, 0, 0);
    const w = mesh(l => glbGeo(l, n), true); base.add(w); piv.add(base); inner.add(piv); wheels.push(w); pivots.push(piv);
  }
  let steer = null; if (L1.pivots.steer) { const sb = new THREE.Group(); L1.pivots.steer.decompose(sb.position, sb.quaternion, sb.scale); steer = mesh(l => glbGeo(l, 'steer'), false); sb.add(steer); rf.userData.steer = sb; inner.add(sb); }
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: 0x330000 })); light.position.set(-2.36, 0.5, 0); light.visible = false; root.add(light);
  const shadow = contactShadow(); root.add(shadow);
  return { root, body, bodyLow, rf, ff: new THREE.Group(), fw, fwSt: [0, 0], wheels, pivots, light, shadow, steer, wstat: new THREE.Object3D(), compound, lod: -1, glb: true, mats: near ? [mid, near] : [mid], u: mid.userData.u, swap, detail: 'lod1' };
}
// finest geometry only for the cars right in front of the camera
function carDetail(v, dist) {
  if (v.mats.length < 2) return; const want = v.detail === 'lod0' ? (dist < 26 ? 'lod0' : 'lod1') : dist < 21 ? 'lod0' : 'lod1'; if (want === v.detail) return;
  v.detail = want; for (const [m, geoOf] of v.swap) { m.geometry = geoOf(want); m.material = v.mats[want === 'lod0' ? 1 : 0]; }
}
// per-frame state of the car's surfaces: compound colour, wheel speed, brake heat, rain light
function carSurfaces(v, c, dt, lightOn, steer) {
  const u = v.u; if (v.markC !== c.compound) { v.markC = c.compound; u.uTyre.value.set((COMPOUNDS[c.compound] || COMPOUNDS.M).color); }
  u.uSpin.value = clamp((c.v - 6) / 14, 0, 1); u.uRainL.value = lightOn ? 1 : 0.02;
  const brk = c.ctl ? c.ctl.brk || 0 : c.brk || 0, hot = brk > 0.3 && c.v > 25 ? 1 : 0; v.brakeT = (v.brakeT || 0) + ((hot ? 1 : 0) - (v.brakeT || 0)) * Math.min(1, dt * (hot ? 2.2 : 0.7)); u.uBrake.value = v.brakeT * v.brakeT;
  if (v.steer) v.steer.rotation.z = -steer * 6;
  if (R3.views[0].car === c && R3.views[0].mode === 3) carDash(v, c, dt);
}
// steering-wheel display and shift lights, redrawn about 12 times a second in the cockpit view only
function carDash(v, c, dt) {
  const D = CARGLB.dash || (CARGLB.dash = (() => { const t = canvasTex(256, 128, () => {}, false); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { t, g: t.image.getContext('2d'), n: 0 }; })());
  const u = v.u; if (u.uDash.value !== D.t) { u.uDash.value = D.t; D.n = 0; const b = CARGLB.lods[v.detail].dash; u.uDashBox.value.set(b.min.x, b.min.y, 1 / Math.max(1e-4, b.max.x - b.min.x), 1 / Math.max(1e-4, b.max.y - b.min.y)); }
  if ((D.n -= dt) > 0) return; D.n = 0.08;
  const g = D.g, rpm = clamp(((c.rpm || 0) - 7000) / 5000, 0, 1), font = (px, w = 800) => { g.font = `${w} ${px}px "Barlow Condensed", system-ui, sans-serif`; };
  g.fillStyle = '#020405'; g.fillRect(0, 0, 256, 128); g.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) { g.fillStyle = i / 12 < rpm ? (i < 4 ? '#21e06a' : i < 8 ? '#ff3030' : '#4b6bff') : '#15191e'; g.beginPath(); g.arc(14 + i * 20.7, 11, 7, 0, 6.3); g.fill(); }
  g.textAlign = 'center'; g.fillStyle = '#fff'; font(82, 900); g.fillText(c.gear < 0 ? 'R' : c.gear || (c.ai ? clamp(Math.ceil(c.v / 11), 1, 8) : 'N'), 128, 76);
  font(36); g.textAlign = 'left'; g.fillText(Math.round(c.v * 3.6), 8, 50); g.textAlign = 'right'; g.fillStyle = '#21e0c0'; g.fillText(((c.soc || 0) / 1e6).toFixed(1) + 'MJ', 248, 50);
  font(24, 700); g.textAlign = 'left'; g.fillStyle = '#ffd21f'; g.fillText('L' + ((c.lap || 0) + 1), 8, 100); g.textAlign = 'right'; g.fillStyle = '#c8d0d8'; g.fillText('P' + (c.pos || '-'), 248, 100);
  D.t.needsUpdate = true;
}
function disposeGlbCar(v) { v.u.uLivery.value.dispose(); for (const m of v.mats) m.dispose(); }
