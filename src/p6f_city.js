// =====================================================================================
//  8f. NIGHT AND CITY — floodlight map and lamps, night reflections, city blocks with real facades and a skyline
// =====================================================================================
// brightness under the floodlights, seen from above: a pool below every tower, fading to dark away from the lap
const LAMP_GLSL = 'uniform sampler2D uLamp; uniform vec4 uLampB; uniform float uNight; float lampK(vec2 w) { vec2 q = (w - uLampB.xy) * uLampB.zw; return uNight < 0.5 ? 1.0 : mix(0.035, 1.3, texture2D(uLamp, vec2(q.x, 1.0 - q.y)).r); }\n';
Object.assign(SURFACE, { night: { value: 0 }, lamp: { value: null }, lampB: { value: new THREE.Vector4(0, 0, 1, 1) } });
const lampUniforms = sh => Object.assign(sh.uniforms, { uLamp: SURFACE.lamp, uLampB: SURFACE.lampB, uNight: SURFACE.night });
function lampMap(T, night, spots) {                               // spots: [x, z] of the lit patches
  SURFACE.night.value = night ? 1 : 0; if (SURFACE.lamp.value) { SURFACE.lamp.value.dispose(); SURFACE.lamp.value = null; } if (!night) return;
  const b = R3.bounds, m = 160, x0 = b.minX - m, z0 = -b.maxY - m, sx = b.maxX - b.minX + 2 * m, sz = b.maxY - b.minY + 2 * m, S = 1024, X = x => (x - x0) / sx * S, Z = z => (z - z0) / sz * S; SURFACE.lampB.value.set(x0, z0, 1 / sx, 1 / sz);
  SURFACE.lamp.value = canvasTex(S, S, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
    g.beginPath(); for (let i = 0; i <= T.N; i += 3) g.lineTo(X(T.x[i % T.N]), Z(-T.y[i % T.N])); g.closePath();
    for (const [w, a] of [[230, 0.05], [150, 0.07], [96, 0.1], [62, 0.15], [40, 0.18]]) { g.lineWidth = w / Math.min(sx, sz) * S; g.strokeStyle = `rgba(255,255,255,${a})`; g.stroke(); }
    for (const [x, z] of spots) { const r = 27, gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(0.5, 'rgba(255,255,255,.17)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.translate(X(x), Z(z)); g.scale(S / sx, S / sz); g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); }
  }, false, false);
}
// a soft glow without an edge, for lamps in damp air
const haloTex = () => TEX.halo || (TEX.halo = canvasTex(128, 128, (g, w, h) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let k = 0; k <= 10; k++) r.addColorStop(k / 10, `rgba(255,255,255,${Math.pow(1 - k / 10, 3.2)})`); g.fillStyle = r; g.fillRect(0, 0, w, h); }));
// lamp banks on the towers, far brighter than paper white so the camera flares, each with a halo in the damp air
function floodLamps(G, list) {
  if (!list.length) return;
  const tex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#15171a'; g.fillRect(0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) { const r = g.createRadialGradient(16 + x * 32, 16 + y * 32, 2, 16 + x * 32, 16 + y * 32, 15); r.addColorStop(0, '#fff'); r.addColorStop(0.6, '#fff'); r.addColorStop(1, '#22252a'); g.fillStyle = r; g.fillRect(x * 32, y * 32, 32, 32); } });
  scatter(G, new THREE.BoxGeometry(3.4, 1.5, 0.4), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 0.97, 0.9).multiplyScalar(LOOK.on ? 16 : 1), toneMapped: false }), list.map(m => ({ m })), { recv: false });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(m => [m.elements[12], m.elements[13], m.elements[14]]), 3));
  G.add(new THREE.Points(g, new THREE.PointsMaterial({ map: haloTex(), color: new THREE.Color(0.8, 0.88, 1).multiplyScalar(LOOK.on ? 0.9 : 0.3), size: 17, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
}
// a night race ends with fireworks: from the winner's flag on, shells go up on both sides of the main straight for 45 seconds
function fireworks(W, dt) {
  if (W.session.type !== 'race' || !W.cars.some(c => c.finished)) return;
  W.fwT = (W.fwT || 0) + dt; if (W.fwT > 45 || (W.fwN = (W.fwN || 0) - dt) > 0) return;
  W.fwN = 0.2 + Math.random() * 0.5; const T = W.T, i = trackIdx(T, Math.random() * 700 - 200), d = (Math.random() < 0.5 ? 1 : -1) * (90 + Math.random() * 120), k = Math.floor(Math.random() * 4), name = 'shell' + k;
  if (!R3.fx[name]) { R3.fx[name] = new Particles(1100, [0xffb84a, 0xff4a3a, 0x58c8ff, 0xe8f0ff][k], 1.9, true, 2.6, 1.1, 5, 1); R3.fx[name].mat.uniforms.color.value.multiplyScalar(R3.q.post ? 9 : 1); R3.scene.add(R3.fx[name].pts); }
  const x = T.x[i] + T.nx[i] * d, z = -(T.y[i] + T.ny[i] * d), y = T.h[i] + 130 + Math.random() * 70, v = 32 + Math.random() * 16;
  for (let n = 0; n < 260; n++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, q = Math.sqrt(1 - u * u), w = v * (0.92 + Math.random() * 0.08); R3.fx[name].emit(x, y, z, Math.cos(a) * q * w, u * w, Math.sin(a) * q * w); }
}
// the sky over a lit city: glow above the horizon, clouds lit from below, a few stars higher up. city: 0 desert, 1 big city
function nightSky(city) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uC: { value: city }, uK: { value: LOOK.on ? 1 : 0.6 } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform float uC, uK;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
void main() {
  vec3 d = normalize(vD); float y = max(d.y, 0.0), a = atan(d.z, d.x), glow = exp(-y * 7.0) * (0.75 + 0.25 * sin(a * 2.0 + 1.0) * sin(a * 3.0));
  vec2 p = d.xz / (y + 0.12) * 1.3; float c = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { c += w * ns(p); p = p * 2.03 + 7.1; w *= 0.5; } c = smoothstep(0.42, 0.8, c) * smoothstep(0.0, 0.12, y);
  vec3 o = mix(vec3(0.004, 0.006, 0.013), vec3(0.010, 0.014, 0.028), exp(-y * 2.5)) + glow * mix(vec3(0.020, 0.016, 0.014), vec3(0.085, 0.060, 0.048), uC) + c * mix(vec3(0.004, 0.005, 0.007), vec3(0.040, 0.032, 0.032), uC) * (0.35 + exp(-y * 3.0));
  vec2 s = vec2(a * 90.0, asin(clamp(d.y, -1.0, 1.0)) * 90.0 * 1.4), si = floor(s); float r = h2(si); vec2 q = fract(s) - 0.5 - (vec2(h2(si + 3.0), h2(si + 9.0)) - 0.5) * 0.6; o += vec3(0.8, 0.9, 1.0) * step(0.975, r) * smoothstep(0.07, 0.0, length(q)) * (1.0 - c) * (1.0 - 0.8 * uC) * smoothstep(0.1, 0.5, y) * 0.5;
  gl_FragColor = vec4(o * uK, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` }));
  m.frustumCulled = false; m.renderOrder = -10; m.onBeforeRender = (r, s, cam) => { m.position.setFromMatrixPosition(cam.matrixWorld); m.updateMatrixWorld(); m.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, m.matrixWorld); }; return m;
}
// what car paint mirrors at night: two rows of lamps along the track, a dim sky, lit tarmac
function nightEnv() {
  const s = new THREE.Scene(), box = (c, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.018, 0.022, 0.034), side: THREE.BackSide })); s.add(dome);
  const road = new THREE.Mesh(new THREE.CircleGeometry(300, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.11, 0.115, 0.125) })); road.rotation.x = -Math.PI / 2; road.position.y = -2; s.add(road);
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + 0.2; box([26, 25, 23], 11, 5, Math.cos(a) * 90, 42 + (k % 2) * 16, Math.sin(a) * 90); }
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; box([0.5, 0.42, 0.3], 26, 10 + (k * 7 % 5) * 6, Math.cos(a) * 200, 14, Math.sin(a) * 200); }
  return s;
}
// ---------------- city ----------------
// near / far: building heights beside the track and on the skyline; tone: wall colours; glass: share of glass towers; neon: share with lit edges
const CITY = { singapore: { near: [16, 70], far: [70, 240], glass: 0.6, neon: 0.2 }, lasvegas: { near: [10, 55], far: [50, 190], glass: 0.5, neon: 0.28 }, jeddah: { near: [6, 18], far: [12, 80], glass: 0.25, neon: 0.1 },
  baku: { near: [13, 34], far: [18, 130], glass: 0.12, neon: 0.05, tone: 0.09 }, monaco: { near: [14, 42], far: [22, 70], glass: 0.05, neon: 0, tone: 0.08 }, madrid: { near: [9, 26], far: [14, 110], glass: 0.4, neon: 0 }, miami: { near: [6, 15], far: [15, 90], glass: 0.35, neon: 0.1 } };
const FACADE_FS = `
varying vec3 vP, vNo; varying vec2 vHalf, vWx; varying vec3 vSd; float fRo, fMe; vec3 fEm;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void facade(inout vec3 c) {
  fRo = 0.9; fMe = 0.0; fEm = vec3(0.0); float sd = vSd.x, H = vSd.y, st = vSd.z; if (vNo.y > 0.5) { c = vec3(0.10, 0.10, 0.105); return; }
  bool xs = abs(vNo.x) > 0.5; float u = xs ? vP.z : vP.x, hw = xs ? vHalf.y : vHalf.x, v = vP.y; bool shop = v < 4.6 && H > 9.0;
  float bw = shop ? 5.0 : st < 0.5 ? 1.5 : st < 1.5 ? 2.9 : 5.4; bw = 2.0 * hw / max(1.0, floor(2.0 * hw / bw + 0.5)); vec2 q = vec2((u + hw) / bw, shop ? v / 4.6 : (v - 4.6) / 3.5), id = floor(q), f = fract(q), aa = fwidth(vec2((u + hw) / bw, v / 3.5)) + 1e-4;
  vec4 b = shop ? vec4(0.06, 0.94, 0.05, 0.72) : st < 0.5 ? vec4(0.035, 0.965, 0.07, 0.99) : st < 1.5 ? vec4(0.24, 0.76, 0.26, 0.86) : vec4(0.02, 0.98, 0.34, 0.86);
  vec2 lo = smoothstep(b.xz - aa * 0.6, b.xz + aa * 0.6, f), hi = 1.0 - smoothstep(b.yw - aa * 0.6, b.yw + aa * 0.6, f); float w = lo.x * lo.y * hi.x * hi.y, far = smoothstep(0.3, 0.9, max(aa.x, aa.y)); w = mix(w, (b.y - b.x) * (b.w - b.z), far);
  if (H - v < 1.1) w = 0.0; float r = h1(id + sd * 91.0 + (xs ? 17.0 : 0.0)), r2 = h1(id.yx * 1.7 + sd * 37.0), p = 0.05 + 0.3 * h1(vec2(sd, 3.0)), fl = step(0.92, h1(vec2(id.y, sd * 7.0)));
  float lit = mix(max(step(1.0 - p, r), fl * step(0.12, r)), p, far); if (shop) lit = mix(step(0.25, r), 0.75, far);
  c *= 0.86 + 0.14 * smoothstep(0.0, 0.1, f.y) + 0.1 * (h1(floor(vP.xy * 0.4 + sd)) - 0.5); c *= 0.75 + 0.25 * smoothstep(0.0, 12.0, v);                                    // floor joints, patches, dirt near the street
  if (st > 0.5 && st < 1.5 && !shop) c *= 1.0 - 0.45 * (1.0 - far) * step(0.18, f.x) * step(f.x, 0.82) * step(f.y, 0.26) * step(0.17, f.y);                                  // shade below the sills
  vec3 glass = mix(vec3(0.10, 0.14, 0.17), vec3(0.24, 0.32, 0.36), fract(sd * 13.0)) * (0.7 + 0.6 * r2); c = mix(c, glass, w); fRo = mix(0.9, 0.09, w); fMe = w * 0.85 * (1.0 - 0.8 * uNight);
  vec3 warm = mix(vec3(1.0, 0.56, 0.22), vec3(0.75, 0.88, 1.0), step(st < 0.5 ? 0.6 : 0.88, r2)); if (shop) warm = mix(warm, 0.5 + 0.5 * cos(6.283 * (r2 + vec3(0.0, 0.33, 0.67))), 0.3);
  float blind = step(0.45, h1(id * 3.1 + sd)) * 0.7 * smoothstep(0.42, 0.5, f.y + 0.4 * h1(id + 5.0) - 0.2);                      // blinds half down, ceiling lights, someone's furniture
  fEm = warm * w * lit * (0.12 + 0.88 * r2 * r2) * (0.5 + 0.7 * f.y) * (1.0 - blind * (1.0 - far)) * (0.75 + 0.5 * h1(floor(q * vec2(5.0, 3.0)) + sd)) * (shop ? 2.0 : 0.75);
  if (vHalf.x < 0.0 || fract(sd * 57.0) < NEON) { vec3 ne = 0.5 + 0.5 * cos(6.283 * (fract(sd * 23.0) + vec3(0.0, 0.33, 0.67))); fEm += ne * 3.5 * max(smoothstep(0.45, 0.25, hw - abs(u)), smoothstep(0.9, 0.6, H - v)); }
  float k = lampK(vWx); c *= mix(1.0, 0.12 + 0.6 * k, uNight) ; fEm *= uNight;
}
`;
function cityMaterial(neon) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }); m.defines.NEON = neon.toFixed(2);
  m.onBeforeCompile = sh => {
    lampUniforms(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed; varying vec3 vP, vNo, vSd; varying vec2 vHalf, vWx;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vP = position * sc; vNo = normal; vHalf = sc.xz * 0.5; vSd = vec3(fract(seed), sc.y, floor(seed)); vWx = (instanceMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + LAMP_GLSL + FACADE_FS).replace('#include <color_fragment>', '#include <color_fragment>\nfacade(diffuseColor.rgb);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMe;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = fEm;');
  };
  m.customProgramCacheKey = () => 'city'; return m;
}
// blocks line both sides of a street circuit, a taller row stands behind, the skyline surrounds it. free(x, y): clear of track, pits, stands and landmarks
function buildCity(T, G, env, gy, free, clearD) {
  const street = env.theme === 'street', C = CITY[T.def.id] || { near: [3, 8], far: [4, 12], glass: 0, neon: 0, tone: 0.09 }, r = sideRnd(971), k = R3.q.trees, b = R3.bounds, put = [], rn = (a, c) => a + r() * (c - a), up = new THREE.Vector3(0, 1, 0), list = [];
  const box = (x, y, yaw, w, h, d, y0, seed, col) => list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, gy + y0, -y), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(w, h, d)), c: col, seed });
  const block = (x, y, yaw, w, d, h, near) => {
    const R = Math.hypot(w, d) / 2, cy = Math.cos(yaw), sy = Math.sin(yaw); if (put.some(p => Math.hypot(p[0] - x, p[1] - y) < (p[2] + R) * 0.8)) return false;
    for (const [a, c] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) if (!free(x + (cy * a * w - sy * c * d) / 2, y + (sy * a * w + cy * c * d) / 2)) return false;
    put.push([x, y, R]); const glass = r() < C.glass * (h > 30 ? 1.3 : 0.6), seed = r() * 0.999 + (glass ? 0 : r() < 0.7 ? 1 : 2), l = rn(0.3, 0.62), col = new THREE.Color().setHSL(C.tone ?? rn(0.05, 0.62), C.tone ? rn(0.12, 0.38) : rn(0.02, 0.12), l);
    if (h > 45 && r() < 0.75) { const p = rn(8, 16); box(x, y, yaw, w, p, d, 0, seed, col); w *= rn(0.62, 0.85); d *= rn(0.62, 0.85); if (h > 90 && r() < 0.5) { box(x, y, yaw, w * 0.72, h * 0.2, d * 0.72, h, seed, col); } }     // podium, then the tower
    box(x, y, yaw, w, h, d, 0, seed, col); if (h > 12) box(x + rn(-0.2, 0.2) * w, y + rn(-0.2, 0.2) * d, yaw, w * rn(0.2, 0.4), rn(2.5, 5), d * rn(0.2, 0.4), h, 1.999, new THREE.Color(0.2, 0.2, 0.21)); return true;                         // plant room on the roof
  };
  if (street) {
    for (let row = 0; row < 2; row++) for (const sd of [1, -1]) for (let s = rn(0, 20); s < T.L;) {
      const w = rn(14, 34), d = rn(14, 26), i = trackIdx(T, s + w / 2), off = sd * (clearD(i) + 7 + d / 2 + (row ? rn(34, 60) : rn(0, 6))), h = row ? rn(C.near[0] * 1.3, C.near[1] * 1.6) : C.near[0] + Math.pow(r(), 1.6) * (C.near[1] - C.near[0]);
      const ok = r() < 0.55 + 0.4 * k && block(T.x[i] + T.nx[i] * off, T.y[i] + T.ny[i] * off, Math.atan2(T.ty[i], T.tx[i]), w, d, h, true); s += ok ? w + rn(1, 9) : 14;
    }
    for (let n = 0, t = 0; n < 240 * k && t < 2400; t++) { const x = rn(b.minX - 900, b.maxX + 900), y = rn(b.minY - 900, b.maxY + 900), e = Math.max(b.minX - x, x - b.maxX, b.minY - y, y - b.maxY, 0); if (block(x, y, rn(0, 1.57), rn(22, 46), rn(22, 46), C.near[1] * 0.6 + (C.far[1] - C.near[1] * 0.6) * Math.pow(r(), 2.2) * (e > 60 ? 1 : 0.4), false)) n++; }
  } else for (let n = 0, t = 0; n < 90 * k + 20 && t < 900; t++) if (block(rn(b.minX - 650, b.maxX + 650), rn(b.minY - 650, b.maxY + 650), rn(0, 6), rn(10, 26), rn(10, 26), rn(C.near[0], C.near[1]), false)) n++;
  if (!list.length) return;
  const mat = cityMaterial(C.neon), cells = new Map(); for (const e of list) { const q = Math.floor(e.m.elements[12] / 420) + ':' + Math.floor(e.m.elements[14] / 420); if (!cells.has(q)) cells.set(q, []); cells.get(q).push(e); }
  for (const l of cells.values()) for (const im of scatter(G, new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, l, { cell: 1e6, cast: street && R3.q.shadows >= 2048 })) im.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(l.map(e => e.seed)), 1));
}
