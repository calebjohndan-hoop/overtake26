// =====================================================================================
//  8c. GROUND — tarmac, kerbs, paint, run-off, grass, gravel. All of it is one shader fed by scanned surfaces (Poly Haven, CC0)
//      laid out in world metres, so strips join without seams. The track adds the rubbered line, braking skids and wear;
//      wetness darkens and polishes the surface, fills puddles, and tells the picture step how mirror-like each pixel is (alpha).
// =====================================================================================
const SURFACE = { wet: { value: 0 }, dryLine: { value: 0 }, time: { value: 0 }, sky: { value: 0 } };        // sky: light from the sky on leaves and people, which take no light from the environment map
const GROUND_KIND = { road: 0, tarmac: 1, grass: 2, gravel: 3, kerb: 4, line: 5, plain: 6 };
// scan -> metres per tile, average colour (to normalise it)
const SCAN = { asphalt: [2.2, 0.051, 0.041, 0.032], grass: [2.4, 0.32, 0.234, 0.101], gravel: [2.6, 0.417, 0.395, 0.34], sand: [24, 0.286, 0.24, 0.197], concrete: [3.2, 0.09, 0.092, 0.086] };
// painted run-off behind the kerbs: [colour, second colour, width m, stripe length m (0 = plain)]
const RUNOFF_PAINT = { austin: ['#b3202c', '#1d3f94', 7, 9], yasmarina: ['#0b5fae', '#39a3dc', 9, 12], miami: ['#0f9fae', '#e8762c', 5, 8], shanghai: ['#b3202c', '#b3202c', 3, 0], spielberg: ['#b3202c', '#b3202c', 2.5, 0], lasvegas: ['#5b2a86', '#5b2a86', 2.5, 0],
  jeddah: ['#12784a', '#12784a', 2.5, 0], sepang: ['#12784a', '#12784a', 3, 0], mexico: ['#12784a', '#12784a', 2.5, 0], saopaulo: ['#1b7a43', '#1b7a43', 2.5, 0], sakhir: ['#a31f2b', '#a31f2b', 2.5, 0], silverstone: ['#2b3f73', '#2b3f73', 2.2, 0], spa: ['#1b7a43', '#1b7a43', 2.2, 0], monza: ['#1b7a43', '#1b7a43', 2, 0] };
const KERB_PAINT = { jeddah: ['#12784a', '#e9e9e6'], miami: ['#1290a6', '#e9e9e6'], yasmarina: ['#1660a8', '#e9e9e6'], saopaulo: ['#c4a51c', '#1a6b3a'], zandvoort: ['#b9131b', '#e9e9e6'], monza: ['#b9131b', '#e9e9e6'] };
// how rare lawns are between the houses of a city: 0.46 = most of the ground, 0.6 = hardly any
const LAWN = { miami: 0.47, singapore: 0.47, madrid: 0.52, monaco: 0.52, lasvegas: 0.6, jeddah: 0.6 };

function groundNoise() {
  if (TEX.groundNoise) return TEX.groundNoise;
  const n = 256, a = noiseData(n, 5, 71), b = noiseData(n, 7, 19);
  return (TEX.groundNoise = canvasTex(n, n, g => { const im = g.createImageData(n, n); for (let i = 0; i < n * n; i++) { im.data[i * 4] = a[i] * 255; im.data[i * 4 + 1] = b[i] * 255; im.data[i * 4 + 2] = Math.random() * 255; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }, true, false));
}
const GROUND_FS = () => LAMP_GLSL + `
varying vec3 vW; varying vec3 vRd; varying vec2 vSt; vec3 gN; float gRough, gRefl, gBump, gSpec;
uniform sampler2D uD, uNm, uNz; uniform vec3 uAvg, uTint, uA, uB; uniform vec4 uPt; uniform float uS, uWet, uDryLine, uTime;
void ground(inout vec3 c) {
  vec2 w = vW.xz; float dist = length(vViewPosition), far = smoothstep(25.0, 160.0, dist);
  vec4 M = texture2D(uNz, w * 0.0113), M2 = texture2D(uNz, w.yx * 0.071 + 0.3);
  vec2 wr = vec2(w.x * 0.83 - w.y * 0.56, w.x * 0.56 + w.y * 0.83);
  vec3 tx = mix(texture2D(uD, w / uS).rgb, texture2D(uD, wr / (uS * 2.7)).rgb, clamp((M2.r - 0.5) * 3.0 + 0.5, 0.0, 1.0) * 0.65 + 0.1) / uAvg;
  float lum = dot(tx, vec3(0.3333)); gN = (texture2D(uNm, w / uS).xyz * 2.0 - 1.0) * vec3(1.0, 1.0, 1.0); gBump = 0.0; gRefl = 0.0; gRough = 0.92; gSpec = 0.8; float wet = uWet, nk = 1.0;
#if KIND == 0
  float off = vRd.x, brk = vRd.y, edge = vRd.z, d = vSt.x, s = vSt.y;
  vec4 st = texture2D(uNz, vec2(d * 0.61, s * 0.0047)), st2 = texture2D(uNz, vec2(d * 0.23 + 0.4, s * 0.0021));       // noise pulled out along the track
  c = uTint * mix(vec3(1.0), tx, 0.9) * (0.84 + 0.3 * M.r);
  c *= 1.0 - 0.10 * (step(0.5, fract(floor(d / 4.3) * 0.37 + floor(s / 71.0) * 0.61))) ;                             // paving lanes laid at different times
  float seam = abs(fract(d / 4.3) - 0.5) * 4.3; seam = abs(seam - 2.15); c *= 1.0 - 0.32 * smoothstep(0.045, 0.01, seam) * smoothstep(0.35, 0.6, st2.g) * (1.0 - far);
  float g = exp(-off * off / 3.4), tr = exp(-pow((abs(off) - 0.8) / 0.36, 2.0));
  float rub = clamp(g * 0.62 + tr * (0.22 + 0.55 * st.r), 0.0, 1.0) * uPt.x; c *= mix(vec3(1.0), vec3(0.38, 0.38, 0.395), rub); gRough = mix(0.93, 0.86, rub); gSpec = 1.0 - 0.75 * rub;
  float sk = smoothstep(0.52, 0.72, texture2D(uNz, vec2(d * 1.37 + 0.2, s * 0.0083)).g) * exp(-off * off / 9.0) * brk; c *= 1.0 - 0.55 * sk;      // locked-wheel streaks where they brake
  float dust = (1.0 - smoothstep(0.1, 1.9, edge + (M2.r - 0.5) * 1.2)); c = mix(c, vec3(0.125, 0.11, 0.09) * lum, dust * 0.35);                     // dust and marbles off line
  wet *= 1.0 - uDryLine * exp(-off * off / 5.0);
#elif KIND == 1
  float s = vSt.y, e = vRd.x; vec4 st = texture2D(uNz, vec2(e * 0.17, s * 0.0061));
  c = uTint * mix(vec3(1.0), tx, 0.9) * (0.82 + 0.34 * M.r);
  if (uPt.y > 0.0 && e > 0.0) {
    float p = smoothstep(0.02, 0.1, e - 0.12) * (1.0 - smoothstep(-0.04, 0.04, e - uPt.y)), wear = smoothstep(0.18, 0.5, lum * 0.6 + M2.g * 0.35 - 0.12 * st.g);
    vec3 pc = uPt.z > 0.0 && fract((s + e * 0.8) / uPt.z) > 0.5 ? uB : uA; c = mix(c, pc * (0.5 + 0.35 * min(lum, 1.5)) * (0.8 + 0.3 * M.g), p * wear * 0.9); gRough = mix(gRough, 0.7, p);
  }
  c *= 1.0 - 0.4 * smoothstep(0.56, 0.74, texture2D(uNz, vec2(e * 0.45, s * 0.009)).g) * exp(-e * 0.22) * step(0.001, e);           // tyre marks of cars that ran wide
#elif KIND == 2
  float e = vRd.x; vec3 fine = texture2D(uD, wr / (uS * 0.43)).rgb / uAvg; lum *= mix(1.0, 0.35 + 0.65 * dot(fine, vec3(0.3333)), 1.0 - smoothstep(12.0, 60.0, dist)); lum = mix(lum, lum * lum, 0.45); c = uTint * mix(vec3(lum), tx * lum, 0.35) * (0.66 + 0.6 * M.r); c = mix(c, c * vec3(1.6, 1.12, 0.8), smoothstep(0.42, 0.75, M.g * 0.6 + M2.g * 0.4) * 0.6);
  if (e > 0.0) { c *= 1.0 + 0.09 * (step(0.5, fract(e / 7.0)) * 2.0 - 1.0) * (1.0 - smoothstep(30.0, 60.0, e)); c = mix(vec3(0.13, 0.1, 0.06) * lum, c, smoothstep(0.0, 0.8, e - 0.55 * M2.g)); }   // mown in lanes, worn to earth at the edge
  if (uPt.x > 0.0) { float f = smoothstep(0.44, 0.5, texture2D(uNz, w * 0.00087).g * 0.75 + M.g * 0.25); c = mix(c, vec3(0.014, 0.024, 0.009) * (0.5 + M.r * 0.6 + M2.g * 0.6), f); }   // woods on the far hills
  gRough = 0.96; gSpec = 0.35; nk = 1.8;
#elif KIND == 3
  c = uTint * tx * (0.8 + 0.35 * M.r); float e = vRd.x, rk = sin(e * 9.0 + (M2.r - 0.5) * 5.0); c *= 1.0 + 0.07 * rk * (1.0 - far); gRough = 1.0; nk = 1.3;                 // raked in lines
#elif KIND == 4
  float t = vSt.x, s = vSt.y; vec4 st = texture2D(uNz, vec2(t * 0.8, s * 0.0077)); float f = fract(s / 3.0), aa = clamp(fwidth(s / 3.0), 0.002, 0.25);
  float bl = smoothstep(0.5 - aa, 0.5 + aa, f) * (1.0 - smoothstep(1.0 - aa, 1.0, f)); c = mix(uA, uB, bl);
  c *= 0.72 + 0.4 * M2.g; float chip = smoothstep(0.60, 0.78, M2.g * 0.55 + texture2D(uNz, w * 0.6).g * 0.5); c = mix(c, vec3(0.17, 0.165, 0.155) * lum, chip * 0.75);
  float rb = smoothstep(0.34, 0.7, st.g + 0.22 - t * 0.35); c *= mix(1.0, 0.3, rb * 0.75);                          // rubber dragged over the inner half
  gBump = (abs(fract(s / 0.36) - 0.5) * 2.0) * 0.03 * smoothstep(0.1, 0.35, t) * (1.0 - smoothstep(20.0, 60.0, dist)); gRough = mix(0.5, 0.75, rb); nk = 0.4;
#elif KIND == 5
  float s = vSt.y; c = vec3(0.62, 0.62, 0.6) * (0.75 + 0.25 * min(lum, 1.6)); float wn = smoothstep(0.50, 0.74, M2.g * 0.5 + texture2D(uNz, vec2(w.x * 0.31, w.y * 0.31)).g * 0.5);
  c = mix(c, uTint * tx, wn * 0.6); c *= 1.0 - 0.35 * smoothstep(0.45, 0.8, texture2D(uNz, vec2(vSt.x, s * 0.006)).g); gRough = 0.6; nk = 0.6;
#else
  c = uTint * mix(vec3(lum), tx, 0.6) * (0.8 + 0.4 * M.r);
  if (uPt.x > 0.0) {                                               // a city: paving stones, dark parking areas and lawns with a stone edge
    vec2 j = abs(fract(w / vec2(1.2, 0.8)) - 0.5) * vec2(1.2, 0.8), id = floor(w / vec2(1.2, 0.8)); float near = 1.0 - smoothstep(15.0, 70.0, dist);
    c *= (1.0 - 0.35 * near * smoothstep(0.012, 0.004, min(0.6 - j.x, 0.4 - j.y))) * (0.92 + 0.16 * fract(sin(dot(id, vec2(12.99, 78.23))) * 437.5) * near);
    float a = texture2D(uNz, w * 0.0021).g * 0.8 + M.g * 0.2, p = texture2D(uNz, w.yx * 0.0017 + 0.37).g * 0.8 + M2.g * 0.05 + 0.075;
    c = mix(c, vec3(0.052, 0.053, 0.056) * (0.6 + 0.5 * lum) * (0.8 + 0.4 * M2.r), smoothstep(0.545, 0.55, p));
    float g = smoothstep(uPt.x, uPt.x + 0.004, a); c = mix(c, vec3(0.3, 0.29, 0.27), smoothstep(uPt.x - 0.008, uPt.x - 0.006, a) * (1.0 - g) * near); c = mix(c, vec3(0.05, 0.075, 0.022) * (0.5 + 0.55 * M2.g + 0.45 * M.r), g);
  }
#endif
  if (wet > 0.001) {
#if KIND == 0 || KIND == 1 || KIND == 4 || KIND == 5
    float pud = smoothstep(0.70 - 0.22 * wet, 0.80 - 0.19 * wet, M.r * 0.45 + M2.r * 0.3 + M2.g * 0.25) * smoothstep(0.2, 0.55, wet), film = smoothstep(0.0, 0.45, wet);
    c *= mix(1.0, 0.4, film) * mix(1.0, 0.72, pud); gRough = mix(gRough, 0.46 - 0.1 * lum, film); gRough = mix(gRough, 0.06, pud); nk *= mix(1.0, 0.45, film) * (1.0 - 0.95 * pud);
    vec2 rp = texture2D(uNz, w * 0.9 + vec2(uTime * 0.61, uTime * 0.37)).rg - texture2D(uNz, w * 1.13 - vec2(uTime * 0.43, uTime * 0.7)).rg; gN.xy += rp * 0.12 * film * (1.0 - far);    // rain rippling the film
    gSpec = mix(gSpec, 0.55 + 0.4 * pud, film); gRefl = film * (0.4 + 0.58 * pud);
#else
    c *= mix(1.0, 0.62, smoothstep(0.0, 0.5, wet)); gRough *= 0.85;
#endif
  }
  gN.xy *= nk * (1.0 - 0.7 * far); c *= lampK(w);
}
vec3 bumpN(vec3 n, vec3 p, float h) { vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - gr); }
`;
// kind: see GROUND_KIND. o: scan, tint (linear colour), a / b (paint), pt [rubber, paint width, stripe length], plus material options in o.mat
function groundMaterial(kind, o) {
  const [scale, ...avg] = SCAN[o.scan], col = v => Array.isArray(v) ? new THREE.Color(...v) : new THREE.Color(v || '#ffffff');
  const flat = TEX.flatN || (TEX.flatN = canvasTex(2, 2, g => { g.fillStyle = '#8080ff'; g.fillRect(0, 0, 2, 2); }, true, false)), white = TEX.white1 || (TEX.white1 = canvasTex(2, 2, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 2, 2); }, true, false));
  const U = { uD: { value: white }, uNm: { value: flat }, uNz: { value: groundNoise() }, uAvg: { value: new THREE.Vector3(1, 1, 1) }, uTint: { value: col(o.tint) }, uA: { value: col(o.a) }, uB: { value: col(o.b) }, uPt: { value: new THREE.Vector4(...(o.pt || [0, 0, 0]), 0) }, uS: { value: scale }, uWet: SURFACE.wet, uDryLine: SURFACE.dryLine, uTime: SURFACE.time };
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0, ...(o.mat || {}) }); m.defines.KIND = GROUND_KIND[kind];
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U); lampUniforms(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rd; varying vec3 vW; varying vec3 vRd; varying vec2 vSt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz; vRd = rd; vSt = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GROUND_FS()).replace('#include <color_fragment>', 'ground(diffuseColor.rgb);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * vec3(gN.x, 0.0, -gN.y) * faceDirection);\n#if KIND == 4\nif (gBump > 0.0 || dFdx(gBump) != 0.0) normal = bumpN(normal, -vViewPosition, gBump);\n#endif')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= gSpec; material.specularF90 = gSpec;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1.0 - gRefl;');
  };
  m.customProgramCacheKey = () => 'ground' + kind;
  (R3.surfs || (R3.surfs = [])).push({ U, scan: o.scan, avg }); loadPhotoTex(o.scan); loadPhotoTex(o.scan + 'N');
  return m;
}
function applyGroundScans() {
  for (const { U, scan, avg } of R3.surfs || []) { const d = PHOTO.tex[scan], n = PHOTO.tex[scan + 'N']; if (d) { U.uD.value = d; U.uAvg.value.set(...avg); } if (n) U.uNm.value = n; }
}
// the look of one circuit: tarmac shade (new and dark, or old and pale), paint and ground colours
function groundSet(T, th) {
  const id = T.def.id, h = [...id].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 5), tone = 0.044 + (h % 100) / 100 * 0.026, k = th.ground === 'sand' ? [1.1, 1.0, 0.88] : [0.96, 1.0, 1.045], road = k.map(v => v * tone), old = k.map(v => v * tone * 1.6);
  const p = RUNOFF_PAINT[id], kb = KERB_PAINT[id] || ['#b9131b', '#e9e9e6'], off = n => ({ polygonOffset: true, polygonOffsetFactor: -n });
  const land = m => th.ground === 'grass' ? groundMaterial('grass', { scan: 'grass', tint: [0.064, 0.082, 0.024], mat: m }) : th.ground === 'sand' ? groundMaterial('plain', { scan: 'sand', tint: [0.36, 0.27, 0.175], mat: m }) : groundMaterial('plain', { scan: 'concrete', tint: [0.2, 0.198, 0.19], pt: [LAWN[id] || 0.56, 0, 0], mat: m });
  return { land, road: groundMaterial('road', { scan: 'asphalt', tint: road, pt: [1, 0, 0], mat: off(1) }), line: groundMaterial('line', { scan: 'asphalt', tint: road, mat: off(3) }), pit: () => groundMaterial('tarmac', { scan: 'asphalt', tint: road.map(v => v * 1.15) }),
    kerb: groundMaterial('kerb', { scan: 'asphalt', a: kb[0], b: kb[1], mat: off(2) }), gravel: groundMaterial('gravel', { scan: 'gravel', tint: [0.35, 0.3, 0.232] }), runoff: groundMaterial('tarmac', { scan: 'asphalt', tint: old, a: p && p[0], b: p && p[1], pt: p ? [0, p[2], p[3]] : [0, 0, 0] }) };
}
// how hard cars brake at each point of the lap (0..1), from the ideal speed profile
function brakeMap(T, V) {
  const N = T.N, raw = new Float32Array(N), out = new Float32Array(N); if (!V) return out;
  for (let i = 0; i < N; i++) { const a = V[i], b = V[(i + 4) % N]; raw[i] = clamp(((a * a - b * b) / (8 * T.ds) - 12) / 22, 0, 1); }
  for (let i = 0; i < N; i++) { let s = 0; for (let k = -6; k <= 6; k++) s += raw[(i + k + N) % N]; out[i] = s / 13; }
  return out;
}
// ---------------- tyre marks laid live ----------------
// one strip of short quads per sliding wheel; the oldest are overwritten, so a race keeps its last ~2,000 marks
const MARKS = { n: 2200, k: 0, mesh: null };
function initTyreMarks() {
  if (MARKS.mesh) { R3.scene.remove(MARKS.mesh); MARKS.mesh.geometry.dispose(); MARKS.mesh.material.dispose(); }
  const n = MARKS.n, g = new THREE.BufferGeometry(), idx = new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) idx.set([0, 1, 2, 2, 1, 3].map(v => v + i * 4), i * 6);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 16), 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  MARKS.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 }));
  MARKS.mesh.frustumCulled = false; MARKS.k = 0; R3.scene.add(MARKS.mesh);
}
// wheel w of car c touches the ground at (x, y) in the track plane; on = how hard it slides (0 lifts the pen)
function tyreMark(c, w, x, y, h, on) {
  const P = c._marks || (c._marks = []), L = P[w]; if (on < 0.05 || SURFACE.wet.value > 0.3) { P[w] = null; return; }
  if (!L || Math.hypot(x - L.x, y - L.y) > 8) { P[w] = { x, y, h, a: 0, rx: 0, ry: 0 }; return; }
  const dx = x - L.x, dy = y - L.y, len = Math.hypot(dx, dy); if (len < 0.3) return;
  const hw = w < 2 ? 0.15 : 0.19, rx = -dy / len * hw, ry = dx / len * hw, a = Math.min(0.62, on * 0.6), g = MARKS.mesh.geometry, p = g.attributes.position, q = g.attributes.color, k = MARKS.k, sx = L.rx || rx, sy = L.ry || ry;
  p.array.set([L.x + sx, L.h + 0.012, -(L.y + sy), L.x - sx, L.h + 0.012, -(L.y - sy), x + rx, h + 0.012, -(y + ry), x - rx, h + 0.012, -(y - ry)], k * 12);
  for (let v = 0; v < 4; v++) q.array.set([0.012, 0.012, 0.013, v < 2 ? L.a : a], k * 16 + v * 4);
  p.addUpdateRange(k * 12, 12); q.addUpdateRange(k * 16, 16); p.needsUpdate = q.needsUpdate = true;
  P[w] = { x, y, h, a, rx, ry }; MARKS.k = (k + 1) % MARKS.n;
}
