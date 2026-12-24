// =====================================================================================
//  8d-2. TREES — grown branch by branch in code (trunk, limbs, twigs, thousands of leaf sprays, each knowing how deep in the
//        crown it sits), photographed from eight sides once per page load, then planted as pictures that turn with the camera and
//        take the sun through the baked surface directions. Two triangles a tree, so woods can be dense.
// =====================================================================================
const TREE_DIRS = 8, TREES = [];
const TREE_KIND = [                                               // height m, leaf colour (linear), seed, size of one picture in pixels. Order used by plantTrees
  { kind: 'broad', h: 12, leaf: [0.052, 0.080, 0.020], seed: 11, px: [640, 640] }, { kind: 'broad', h: 13.5, leaf: [0.060, 0.082, 0.018], seed: 29, px: [640, 640] },
  { kind: 'tall', h: 17, leaf: [0.050, 0.076, 0.024], seed: 47, px: [384, 1024] }, { kind: 'fir', h: 17, leaf: [0.024, 0.045, 0.022], seed: 61, px: [384, 1024] }, { kind: 'bush', h: 2.4, leaf: [0.055, 0.078, 0.024], seed: 83, px: [256, 256] },
  { kind: 'palm', h: 11, leaf: [0.055, 0.080, 0.026], seed: 97, px: [512, 768] } ];
function treeModel({ kind, h: H, leaf, seed }) {
  const r = sideRnd(seed), g = () => (r() + r() + r() - 1.5) / 1.5, V = (x, y, z) => new THREE.Vector3(x, y, z), L = [], P = [], N = [], U = [], C = [], I = [];
  const limb = (a, dir, len, w, rise, n = 5, bend = 0.24) => {                 // a bending, tapering branch; returns its joints
    const d = dir.clone().normalize(), pt = [a.clone()];
    for (let k = 0; k < n; k++) {
      d.add(V(g() * bend, g() * bend * 0.66 + rise, g() * bend)).normalize(); const p = pt[k], q = p.clone().addScaledVector(d, len / n), w0 = w * (1 - k / n * 0.75), w1 = w * (1 - (k + 1) / n * 0.75), s = V(0, 1, 0).cross(d); if (s.lengthSq() < 0.01) s.set(1, 0, 0); s.normalize(); const t = d.clone().cross(s);
      for (let j = 0; j < 5; j++) { const v = P.length / 3; for (const [c, rad, e] of [[p, w0, j], [p, w0, j + 1], [q, w1, j + 1], [q, w1, j]]) { const o = s.clone().multiplyScalar(Math.cos(e * 1.2566)).addScaledVector(t, Math.sin(e * 1.2566)), b = 0.55 + r() * 0.5; P.push(c.x + o.x * rad, c.y + o.y * rad, c.z + o.z * rad); N.push(o.x, o.y, o.z); U.push(0.996, 0.004); C.push(0.062 * b, 0.054 * b, 0.044 * b); } I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
      pt.push(q);
    }
    return pt;
  };
  const tuft = (c, R, n, s) => { const tone = 0.75 + r() * 0.5, warm = r(); for (let k = 0; k < n; k++) { const o = V(g() * R, g() * R * 0.75, g() * R); L.push({ p: o.clone().add(c), o, s: s * (0.7 + r() * 0.6), tone: tone * (0.8 + r() * 0.4), warm }); } };
  const out = (a, e) => V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
  if (kind === 'broad') {
    const T = limb(V(0, -0.3, 0), V(g() * 0.1, 1, g() * 0.1), H * 0.62, 0.3, 0.02, 7);
    for (let k = 0; k < 13; k++) { const f = 0.33 + 0.67 * k / 12, a = k * 2.4 + g() * 0.5, B = limb(T[Math.min(7, Math.round(f * 7))], out(a, 0.12 + f * 0.95), H * (0.36 - 0.05 * f) * (0.8 + r() * 0.35), 0.13, 0.05);
      for (let j = 1; j < 6; j++) for (let m = 0; m < 2; m++) { const S = limb(B[j], out(a + (m ? 1 : -1) * (0.5 + r() * 0.8), 0.25 + g() * 0.6), H * (0.11 + r() * 0.07), 0.04, 0.04, 3); tuft(S[2], 0.6, 17, 0.42); tuft(S[3], 0.66, 25, 0.42); } tuft(B[5], 0.75, 30, 0.42); }
  } else if (kind === 'tall') {
    const T = limb(V(0, -0.3, 0), V(0, 1, 0), H * 0.95, 0.26, 0.25, 12, 0.08);
    for (let k = 0; k < 62; k++) { const f = 0.12 + 0.88 * k / 61, a = k * 2.4, B = limb(T[Math.min(12, Math.round(f * 12))], out(a, 0.75 + r() * 0.3), H * 0.15 * (0.35 + 1.1 * Math.sin(Math.PI * Math.min(1, 0.2 + f * 0.75))) * (0.8 + r() * 0.4), 0.05, 0.12, 4); for (let j = 1; j < 5; j++) tuft(B[j], 0.46, 20, 0.34); }
  } else if (kind === 'fir') {
    limb(V(0, -0.3, 0), V(0, 1, 0), H * 0.99, 0.2, 0, 8, 0);
    for (let y = 1.3, k = 0; y < H - 0.25; y += 0.27, k++) { const len = (H - y) / H * 3.5 * (0.8 + r() * 0.35) + 0.25; for (let j = 0; j < 5; j++) { const a = k * 2.1 + j * 1.2566 + g() * 0.4, B = limb(V(0, y + g() * 0.15, 0), out(a, -0.12 + g() * 0.15), len * (0.85 + r() * 0.3), 0.025, -0.02, 4); for (let q = 0.25; q <= 1; q += 0.3 / Math.max(0.6, len)) { const u = q * 4, i = Math.min(3, Math.floor(u)), c = B[i].clone().lerp(B[i + 1], u - i); for (const e of [-1, 0, 1]) L.push({ p: c.clone().add(V(-Math.sin(a) * e * 0.14, -0.12 + g() * 0.12, Math.cos(a) * e * 0.14)), o: out(a, 0.5), s: 0.7 * (0.75 + r() * 0.5) * (1.1 - 0.35 * q) * Math.min(1, 0.35 + len * 0.5), tone: 0.75 + 0.45 * q + g() * 0.15, warm: r() * 0.4, a: a + e * 0.7 + g() * 0.3, roll: e * 0.9 + g() * 0.7 }); } } }
  } else if (kind === 'palm') {                                    // a bare trunk, then arching fronds from the top; the old ones hang down
    const T = limb(V(0, -0.3, 0), V(0.05, 1, 0.03), H * 0.8, 0.2, 0.03, 9, 0.05);
    for (let k = 0; k < 30; k++) { const f = k / 29, a = k * 2.4, B = limb(T[9], out(a, 1.25 - f * 1.75), H * (0.3 - 0.06 * Math.abs(f - 0.45)), 0.04, -0.17, 7, 0.05);
      for (let j = 0; j < 7; j++) for (const e of [-1, 1]) { const d = B[j + 1].clone().sub(B[j]).normalize(); L.push({ p: B[j].clone().lerp(B[j + 1], 0.6), o: out(a, 0.6), s: 0.92 * (1.15 - 0.45 * Math.abs(j / 6 - 0.4)), tone: 0.8 + 0.4 * (1 - f) + g() * 0.12, warm: f > 0.85 ? 1 : r() * 0.4, d, roll: e * 0.55 }); } }
  } else for (let k = 0; k < 16; k++) { const B = limb(V(g() * 0.3, -0.1, g() * 0.3), out(k * 2.4, 0.4 + r() * 1.0), H * 0.62, 0.03, 0.05, 4); for (let j = 1; j < 5; j++) tuft(B[j], 0.3, 13, 0.24); }
  // how much leaf lies between a spray and the sky: counted in half-metre cells
  const cs = H / 24, key = (x, y, z) => (Math.floor(x / cs) + 100) * 40000 + (Math.floor(y / cs) + 20) * 200 + Math.floor(z / cs) + 100, D = new Map(); for (const l of L) { const k = key(l.p.x, l.p.y, l.p.z); D.set(k, (D.get(k) || 0) + 1); }
  const per = L.length / Math.max(1, D.size), rays = [[0, 1, 0, 2], [0.8, 0.6, 0, 1], [-0.8, 0.6, 0, 1], [0, 0.6, 0.8, 1], [0, 0.6, -0.8, 1]], q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = V(0, 0, 0), twig = kind === 'fir' || kind === 'palm'; let rad = 0;
  for (const l of L) {
    let occ = 0; for (const [x, y, z, w] of rays) for (let k = 1; k < 7; k++) occ += w * (D.get(key(l.p.x + x * k * cs, l.p.y + y * k * cs, l.p.z + z * k * cs)) || 0) / per; const ao = 0.22 + 0.78 * Math.exp(-occ * 0.1);
    const n = l.o.clone().normalize().multiplyScalar(0.8).add(V(l.p.x, (l.p.y - H * 0.5) * 0.8, l.p.z).normalize()).add(V(g() * 0.7, 0.35 + g() * 0.5, g() * 0.7)).normalize(), t = l.tone * ao;
    if (twig) { const y = l.d || out(l.a, -0.35), x = (l.d ? V(-l.d.z, 0, l.d.x).normalize() : V(-Math.sin(l.a), 0, Math.cos(l.a))).applyAxisAngle(y, l.roll); q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))); } else q.setFromEuler(e.set(r() * 6.283, r() * 6.283, r() * 6.283));
    const b = P.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v3.set(x * l.s / 2, y * l.s / 2, 0).applyQuaternion(q).add(l.p); P.push(v3.x, v3.y, v3.z); N.push(n.x, n.y, n.z); U.push(twig ? 0.5 + (x + 1) * 0.24 : (x + 1) * 0.245, (y + 1) * 0.49 + 0.01); C.push(leaf[0] * t * (0.85 + 0.45 * l.warm), leaf[1] * t, leaf[2] * t * (1.15 - 0.4 * l.warm)); rad = Math.max(rad, Math.hypot(v3.x, v3.z)); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const G = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); G.setIndex(I); G.computeBoundingBox();
  return { geo: G, w: rad * 2.04, h: G.boundingBox.max.y * 1.02 };
}
const sprayTex = () => canvasTex(1024, 512, (g, w, h) => {         // left: a twig with leaves; right: a fir twig with needles; corner: solid (wood)
  const r = sideRnd(77); g.strokeStyle = '#777'; g.lineCap = 'round';
  for (let k = 0; k < 24; k++) {                                   // loose leaves with sky between them: from afar a solid spray would read as one giant leaf
    const a = k * 2.4 + r() * 0.5, d = 235 * Math.sqrt((k + 0.4) / 24) - 18, x = 250 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, la = a + (r() - 0.5) * 1.8, s = 30 + r() * 15, l = 150 + r() * 105 | 0;
    if (k % 3 === 0) { g.lineWidth = 3; g.beginPath(); g.moveTo(250, 256); g.lineTo(x, y); g.stroke(); } g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.ellipse(x, y, s, s * 0.5, la, 0, 6.283); g.fill();
  }
  const twig = (x0, y0, a, len) => { g.lineWidth = 5; g.strokeStyle = '#666'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len); g.stroke(); g.lineWidth = 5.5; for (let t = 10; t < len; t += 13) for (const e of [-1, 1]) { const x = x0 + Math.cos(a) * t, y = y0 + Math.sin(a) * t, b = a + e * (0.7 + r() * 0.3), m = 38 + r() * 10, l = 130 + r() * 125 | 0; g.strokeStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * m, y + Math.sin(b) * m); g.stroke(); } };
  twig(752, 500, -Math.PI / 2, 440); for (let k = 0; k < 4; k++) for (const e of [-1, 1]) twig(752, 440 - k * 92, -Math.PI / 2 + e * 0.85, 205 - k * 34);
  g.fillStyle = '#fff'; g.fillRect(1004, 492, 20, 20);
});
function bakeTree(def) {
  const r = R3.renderer, M = treeModel(def), [pw, ph] = def.px.map(v => R3.q.post ? v : v / 2), rt = (w, h, o) => new THREE.WebGLRenderTarget(w, h, Object.assign({ depthBuffer: false }, o)), src = rt(pw * 2, ph * 2, { depthBuffer: true });
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, toneMapped: false, uniforms: { map: { value: TEX.spray || (TEX.spray = sprayTex()) }, uR: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() }, uN: { value: 0 } },
    vertexShader: 'varying vec2 vU; varying vec3 vN, vC; void main() { vU = uv; vN = normal; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform vec3 uR, uF; uniform float uN; varying vec2 vU; varying vec3 vN, vC; void main() { vec4 t = texture2D(map, vU); if (t.a < 0.45) discard; vec3 n = normalize(vN); gl_FragColor = uN > 0.5 ? vec4(vec3(dot(n, uR), n.y, dot(n, uF)) * 0.5 + 0.5, 1.0) : vec4(sqrt(vC * (0.5 + 0.8 * t.r / t.a)), 1.0); }' });
  const sc = new THREE.Scene(), mesh = new THREE.Mesh(M.geo, mat), cam = new THREE.OrthographicCamera(-M.w / 2, M.w / 2, M.h, 0, 1, 200); sc.add(mesh); mesh.frustumCulled = false;
  const cp = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: src.texture } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { gl_FragColor = texture2D(t, v); }' }), qs = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cp); quad.frustumCulled = false; qs.add(quad);
  const old = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), au = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false; r.setClearColor(0x000000, 0);
  const shot = n => {
    const q = n ? 2 : 1, d = rt(pw * 4 / q, ph * 2 / q, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }); mat.uniforms.uN.value = n; r.setRenderTarget(d); r.clear();
    for (let k = 0; k < TREE_DIRS; k++) {
      const a = k / TREE_DIRS * Math.PI * 2; mat.uniforms.uR.value.set(Math.cos(a), 0, -Math.sin(a)); mat.uniforms.uF.value.set(Math.sin(a), 0, Math.cos(a)); cam.position.set(Math.sin(a) * 100, 0, Math.cos(a) * 100); cam.lookAt(0, 0, 0);
      r.setRenderTarget(src); r.clear(); r.render(sc, cam); d.viewport.set((k % 4) * pw / q, (k >> 2) * ph / q, pw / q, ph / q); r.setRenderTarget(d); r.render(qs, cam);      // drawn twice as large, then halved: soft leaf edges
    }
    d.viewport.set(0, 0, d.width, d.height); return d;
  };
  const col = shot(0), nrm = shot(1); r.setRenderTarget(old); r.setClearColor(cc, ca); r.autoClear = au; r.shadowMap.autoUpdate = sh;
  src.dispose(); mat.dispose(); cp.dispose(); M.geo.dispose(); quad.geometry.dispose();
  return { col, nrm, pw, ph, w: M.w, h: M.h };
}
function treeSet() { if (!TREES.length) TREE_KIND.forEach((d, k) => { TREES.push(bakeTree(d)); TEX['tree' + k] = TREES[k].col.texture; }); return TREES; }     // in TEX: shared between circuits, so leaving one keeps them
// the picture of a tree as a canvas, for painting whole woods
function treePicture(k) {
  const t = treeSet()[k]; if (t.cv) return t.cv; const w = t.pw * 4, h = t.ph * 2, px = new Uint8Array(w * h * 4); R3.renderer.readRenderTargetPixels(t.col, 0, 0, w, h, px);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4, al = px[a + 3]; if (al) { for (let j = 0; j < 3; j++) im.data[b + j] = Math.min(255, px[a + j] * 255 / al); im.data[b + 3] = al; } }
  g.putImageData(im, 0, 0); return (t.cv = c);
}
// a strip of forest edge that repeats sideways: rows of trees, darker toward the back, closed by deep shade low down
function woodStrip(w, h, m, rows, n, firs, seed) {
  const tex = canvasTex(w, h, g => {
    const r = sideRnd(seed), s = w / m, tmp = document.createElement('canvas'), q = tmp.getContext('2d');
    for (let row = 0; row < rows; row++) for (let t = 0; t < n; t++) {
      const k = r() < firs ? 3 : r() < 0.2 ? 2 : r() < 0.5 ? 0 : 1, T = treeSet()[k], f = Math.floor(r() * 8), z = (0.8 + r() * 0.35) * Math.min(1, h / s / T.h * 0.9), tw = T.w * z * s, th = T.h * z * s, x = (t + r() * 0.8 + row * 0.4) / n * w - tw / 2, dim = (rows - 1 - row) * 0.2 + r() * 0.12;
tmp.width = T.pw; tmp.height = T.ph; q.drawImage(treePicture(k), (f % 4) * T.pw, (1 - (f >> 2)) * T.ph, T.pw, T.ph, 0, 0, T.pw, T.ph); q.globalCompositeOperation = 'source-atop'; q.fillStyle = `rgba(12,17,10,${dim})`; q.fillRect(0, 0, T.pw, T.ph);
      for (const o of [-w, 0, w]) g.drawImage(tmp, x + o, h - th, tw, th);
    }
    g.globalCompositeOperation = 'destination-over'; const gr = g.createLinearGradient(0, h * 0.42, 0, h); gr.addColorStop(0, 'rgba(18,25,13,0)'); gr.addColorStop(0.22, 'rgba(18,25,13,1)'); gr.addColorStop(1, 'rgb(20,24,13)'); g.fillStyle = gr; g.fillRect(0, h * 0.42, w, h);
  }, true);
  for (const t of TREES) t.cv = null;                            // 56 MB of canvases, read back again if another strip is needed
  tex.wrapT = THREE.ClampToEdgeWrapping; return tex;      // repeats sideways only: the dark foot must not show above the tree tops
}
// planted trees: a card that faces the camera and shows the two nearest of the eight pictures
function treeMaterial(t) {
  const m = new THREE.MeshLambertMaterial({ map: t.col.texture, alphaTest: 0.42, side: THREE.DoubleSide, alphaToCoverage: R3.q.msaa > 0 && R3.q.post });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uNrm: { value: t.nrm.texture }, uSz: { value: new THREE.Vector2(t.w, t.h) }, uPx: { value: new THREE.Vector2(t.pw * 4, t.ph * 2) }, uTime: SURFACE.time, uSkyL: SURFACE.sky }); lampUniforms(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uSz; uniform float uTime; varying vec2 vWx, vF0, vF1; varying vec3 vRt, vFw; varying float vT;\nvec2 cell(float k, vec2 u) { k = mod(k, 8.0); return (vec2(mod(k, 4.0), floor(k / 4.0)) + clamp(u, 0.004, 0.996)) * vec2(0.25, 0.5); }')
      .replace('#include <begin_vertex>', `vec3 tp = instanceMatrix[3].xyz, tc = cameraPosition - tp; vec2 sz = uSz * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)); tc.y -= sz.y * 0.5;
vFw = normalize(vec3(tc.x, 0.0, tc.z)); vRt = vec3(vFw.z, 0.0, -vFw.x); vec3 tu = normalize(mix(vec3(0.0, 1.0, 0.0), normalize(cross(normalize(tc), vRt)), 0.5));
float an = (atan(vFw.x, vFw.z) - atan(-instanceMatrix[0].z, instanceMatrix[0].x)) / 0.78539816 + 16.0; vT = smoothstep(0.35, 0.65, fract(an)); vF0 = cell(floor(an), uv); vF1 = cell(floor(an) + 1.0, uv); vWx = tp.xz;
vec3 transformed = tp + vRt * (position.x * sz.x + sin(uTime * 1.1 + tp.x) * 0.0035 * sz.y * uv.y * uv.y) + tu * position.y * sz.y;`)
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNrm; uniform vec2 uPx; uniform float uSkyL; varying vec2 vWx, vF0, vF1; varying vec3 vRt, vFw; varying float vT;\n' + LAMP_GLSL)
      .replace('#include <map_fragment>', `vec2 dx0 = dFdx(vF0), dy0 = dFdy(vF0); vec4 tx = vT < 0.004 ? textureGrad(map, vF0, dx0, dy0) : vT > 0.996 ? textureGrad(map, vF1, dx0, dy0) : mix(textureGrad(map, vF0, dx0, dy0), textureGrad(map, vF1, dx0, dy0), vT); if (tx.a < 0.12) discard; vec2 px = fwidth(vF0) * uPx; tx.rgb /= max(tx.a, 0.05); diffuseColor.rgb *= tx.rgb * tx.rgb * lampK(vWx); diffuseColor.a = tx.a * (1.0 + 0.22 * max(0.0, log2(max(px.x, px.y))));`)
      .replace('#include <normal_fragment_begin>', 'vec4 nt = textureGrad(uNrm, vT < 0.5 ? vF0 : vF1, dx0, dy0); vec3 nn = nt.rgb / max(nt.a, 0.05) * 2.0 - 1.0; float faceDirection = 1.0; vec3 normal = normalize(mat3(viewMatrix) * (vRt * nn.x + vec3(0.0, nn.y, 0.0) + vFw * nn.z)), nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.86, 0.95, 1.08) * uSkyL * (0.75 + 0.35 * nn.y);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\nreflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.15, 1.2, 0.5) * 0.16 * pow(max(0.0, 0.5 - 0.5 * dot(normalize(vViewPosition), directionalLights[0].direction)), 2.0);\n#endif');   // light through the leaves when they stand against the sun
  };
  m.customProgramCacheKey = () => 'treecard'; return m;
}
function scatterTrees(G, k, list) {
  const t = treeSet()[k], card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); card.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, t.h / 2, 0), Math.hypot(t.w, t.h) / 2);
  scatter(G, card, treeMaterial(t), list, { recv: false });
  if (R3.q.shadows < 2048) return;
  // shadows come from three crossed pictures that the camera never sees
  const P = [], U = [], I = []; for (const f of [0, 1, 3]) { const a = f / 8 * Math.PI * 2, v = P.length / 3; for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { P.push(Math.cos(a) * x * t.w, y * t.h, -Math.sin(a) * x * t.w); U.push((f % 4 + x + 0.5) / 4, y / 2); } I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const hide = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); hide.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); }; hide.customProgramCacheKey = () => 'shadowonly';
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.col.texture, alphaTest: 0.4, side: THREE.DoubleSide });
  for (const im of scatter(G, g, hide, list.filter(e => e.near), { cast: true, recv: false })) im.customDepthMaterial = dm;
}
