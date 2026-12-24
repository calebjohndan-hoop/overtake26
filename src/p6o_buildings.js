// =====================================================================================
//  8o. CITY BUILDINGS — towers, hotels and old houses with photographic walls, real ledges, balconies and roofs,
//      rooms behind the lit windows, moving LED screens and street lamps
// =====================================================================================
// Wall pictures: assets/city/walls.jpg, 4 x 4 squares in the order of WALLS, and walls_m.jpg, white where there is glass.
// They are our own, made with stable-diffusion.cpp and Z-Image-Turbo (see README). Without them (Low, photo textures off,
// opened as a single file) the same shader draws plain windows.
const WALL_DIR = 'assets/city/';
// name: [metres across one square, metres up, windows across, floors, share of the wall that is glass (plain windows only)]
const WALLS = {
  glassblue: [21, 14.8, 4, 4, 0.92], glassbronze: [10.4, 14.8, 4, 4, 0.92], glassfins: [9.4, 14.8, 4, 4, 0.85], office: [12.4, 14.4, 4, 4, 0.6],
  condo: [18.8, 12.6, 4, 4, 0.7], hdb: [14.8, 12.4, 3, 4, 0.45], riviera: [16, 10.5, 4, 3, 0.4], rivierapink: [12, 10.5, 4, 3, 0.4],
  belle: [12.4, 12, 4, 3, 0.4], sandstone: [10.4, 12.6, 4, 3, 0.4], brick: [9.4, 12.6, 2, 4, 0.45], deco: [19.6, 13.2, 4, 4, 0.5],
  jeddah: [8.3, 12.8, 3, 4, 0.35], shopglass: [10.4, 5, 4, 1, 0.8], shoparcade: [14.7, 5, 4, 1, 0.6], lobby: [18, 5, 4, 1, 0.85],
};
const WALL_NAMES = Object.keys(WALLS), WALL_ID = Object.fromEntries(WALL_NAMES.map((n, k) => [n, k])), WALL_PHOTO = { tex: null, job: null };
const KIND = { wall: 0, trim: 1, tiles: 2, screen: 3, neon: 4, rail: 5 };
// the 16 pictures side by side in memory, with the glass mask as their fourth channel: [size, bytes]
async function wallPixels() {
  const img = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = WALL_DIR + n; }), [a, m] = await Promise.all([img('walls.jpg'), img('walls_m.jpg')]);
  const S = R3.q.post ? 768 : 384, D = new Uint8Array(S * S * 4 * 16), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }); cv.width = cv.height = S;
  const px = (i, k) => { const w = i.width / 4, h = i.height / 4; g.setTransform(1, 0, 0, -1, 0, S); g.drawImage(i, (k % 4) * w, (k >> 2) * h, w, h, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
  for (let k = 0; k < 16; k++) { const c = px(a, k), o = k * S * S * 4; D.set(c, o); const q = px(m, k); for (let i = 0; i < S * S; i++) D[o + i * 4 + 3] = q[i * 4]; await new Promise(r => setTimeout(r)); }
  return [S, D];
}
function loadWalls() {
  if (WALL_PHOTO.job || !photoEnabled()) return WALL_PHOTO.job || Promise.resolve();
  return WALL_PHOTO.job = wallPixels().then(([S, D]) => {
    const t = new THREE.DataArrayTexture(D, S, S, 16); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = Math.min(8, R3.renderer.capabilities.getMaxAnisotropy());
    t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; t.needsUpdate = true;                                                       // on the graphics card the copy in memory (37 MB) is not needed any more
    WALL_PHOTO.tex = TEX.walls = t;                                  // in TEX: shared between circuits
  }).catch(() => {});                                              // no pictures: plain windows
}
const hasCity = def => ['street', 'desert'].includes(def && def.env && def.env.theme);
// wait for the pictures before the circuit is built, but never for long
const wallsWait = (def, ms) => hasCity(def) ? Promise.race([loadWalls(), new Promise(r => setTimeout(r, ms))]) : Promise.resolve();

const BUILDING_FS = `
varying vec2 vF, vWx; varying vec3 vSz, vRd; varying vec4 vB; varying float vTop; uniform vec4 uWall[16]; uniform float uGlass[16]; uniform float uTime; uniform sampler2D uAds; uniform float uSkyL;
#ifdef WALL_PHOTO
uniform highp sampler2DArray uWalls;
#endif
float fRo, fMe; vec3 fEm, fTilt;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// one room behind a window: walls, ceiling light, something against the back wall. f: place in the window, s: its size, d: the look into it
vec3 room(vec2 f, vec2 s, vec3 d, float r) {
  vec3 p = vec3(f * s, 0.0), k = 1.0 / (abs(d) + 1e-4); float dp = 3.5 + 3.0 * r; vec3 t = vec3(d.x > 0.0 ? s.x - p.x : p.x, d.y > 0.0 ? s.y - p.y : p.y, dp) * k; float m = min(t.x, min(t.y, t.z)); vec3 q = p + d * m;
  vec3 wall = mix(vec3(0.75, 0.66, 0.55), vec3(0.6, 0.66, 0.72), step(0.6, fract(r * 7.0)));
  if (m == t.y) return d.y > 0.0 ? vec3(0.8) + 5.0 * step(abs(q.x / s.x - 0.5), 0.2) * step(abs(q.z / dp - 0.4), 0.1) : vec3(0.25, 0.2, 0.16);
  if (m == t.z) { float x = q.x / s.x, y = q.y / s.y; wall = mix(wall, vec3(0.1, 0.08, 0.07), step(y, 0.22 + 0.45 * h1(vec2(floor(x * 4.0), r))) * step(0.35, h1(vec2(floor(x * 4.0) + 9.0, r)))); }
  return wall * (1.0 - 0.45 * q.z / dp);
}
void building(inout vec3 c) {
  fRo = 0.85; fMe = 0.0; fEm = vec3(0.0); fTilt = vec3(0.0); float K = vB.w, sd = vB.y, L = lampK(vWx), day = 1.0 - uNight; vec2 F = vF * vSz.xy, dx = dFdx(F), dy = dFdy(F); float px = max(length(dx), length(dy));
  if (K > 2.5 && K < 3.5) {                                                                                                         // LED screen: six advertisements in turn, each wiped in
    if (vTop > 0.5) { c = vec3(0.03); return; }
    float T = uTime / 7.0 + sd * 6.0, n = floor(T), w = smoothstep(0.0, 0.08, fract(T)); if (vF.x > w) n -= 1.0; n = mod(n, 6.0); vec2 q = vec2((mod(n, 2.0) + clamp(vF.x, 0.01, 0.99)) / 2.0, 1.0 - (floor(n / 2.0) + 1.0 - clamp(vF.y, 0.01, 0.99)) / 3.0);
    vec3 a = textureGrad(uAds, q, dFdx(vF) / vec2(2.0, 3.0), dFdy(vF) / vec2(2.0, 3.0)).rgb; vec2 l = fract(F * 12.0) - 0.5; a *= mix(1.25 * smoothstep(0.55, 0.25, length(l)), 0.75, smoothstep(0.02, 0.08, px));
    c = vec3(0.02); fRo = 0.4; fEm = a * mix(1.1, 2.4, uNight); return; }
  if (K > 3.5 && K < 4.5) { fEm = c * mix(0.4, 5.0, uNight); c *= 0.5; return; }                                                       // neon tube
  if (K > 4.5) { float b = step(0.3, fract(F.x * 7.0)); b *= step(0.08, F.y) * step(F.y, vSz.y - 0.06); if (vTop < 0.5 && b > 0.5 && (px < 0.05 || h1(gl_FragCoord.xy) < 0.6)) discard; fRo = 0.5; }       // iron railing
  else if (K > 1.5) { vec2 q = vec2(F.x * 3.4 + 0.0, F.y * 2.6), i = floor(q); float s = smoothstep(0.25, 0.03, px); c *= 0.75 + 0.5 * h1(i + sd); c *= mix(0.85, 0.55 + 0.45 * sin(fract(q.x) * 3.14) * smoothstep(0.0, 0.25, fract(q.y)), s); }   // clay tiles
  else if (K > 0.5) c *= 0.85 + 0.2 * h1(floor(F * 0.6) + sd);
  else if (vTop > 0.5) c = vec3(0.13, 0.13, 0.135) * (0.8 + 0.35 * h1(floor(F * 0.35) + sd));                                          // flat roof: felt and gravel
  else {
    int id = int(vB.x + 0.5), so = int(vB.z + 0.5); float H = vSz.y, sh = vB.z < -0.5 || H < 8.0 ? 0.0 : 4.8; bool shop = F.y < sh; if (shop) id = so; vec4 W = uWall[id];
    float nb = max(1.0, floor(vSz.x / (W.x / W.z) + 0.5)), nf = shop ? 1.0 : max(1.0, floor((H - sh) / (W.y / W.w) + 0.5)); vec2 k = vec2(nb / vSz.x, nf / (shop ? sh : H - sh)), q = vec2(F.x, shop ? F.y : F.y - sh) * k, id2 = floor(q), f = fract(q), aa = vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))) * k + 1e-4;
    float r = h1(id2 + sd * 91.0), r2 = h1(id2.yx * 1.7 + sd * 37.0), far = smoothstep(0.25, 0.8, max(aa.x, aa.y)), w;
    #ifdef WALL_PHOTO
      vec4 t = textureGrad(uWalls, vec3((q + vec2(floor(sd * 40.0), shop ? 0.0 : floor(sd * 170.0))) / W.zw, float(id)), dx * k / W.zw, dy * k / W.zw); w = t.a; c = t.rgb * mix(c * 1.6, vec3(1.0), shop ? 0.8 : w);
    #else
      float e = sqrt(uGlass[id]) * 0.5; vec2 a = smoothstep(vec2(e) + aa * 0.6, vec2(e) - aa * 0.6, abs(f - 0.5)); w = mix(a.x * a.y, 4.0 * e * e, far); c = mix(c * 0.62, vec3(0.05, 0.07, 0.085) * (0.7 + 0.6 * r2), w);
    #endif
    c *= mix(0.72, 1.0, smoothstep(0.0, 9.0, F.y)) * mix(1.0, 0.8, smoothstep(2.0, 0.0, H - F.y) * step(8.0, H)) * (0.93 + 0.14 * h1(floor(F * 0.23) + sd));                              // street dirt, shade under the ledge, patches
    fRo = mix(0.88, 0.07, w); fMe = w * 0.72 * (1.0 - 0.75 * uNight); fTilt = vec3(r - 0.5, r2 - 0.5, 0.0) * 0.05 * w * (1.0 - far);                                                        // no two panes hang quite alike: the reflection breaks from one to the next
    c = mix(c, day * (c * 0.6 + vec3(0.10, 0.125, 0.14)) + uNight * c * 0.22, w * (0.8 + 0.2 * uNight));                                                       // by day panes show the sky, at night an unlit room is dark
    float p = shop ? 0.85 : 0.10 + 0.32 * h1(vec2(sd, 3.0)), fl = step(0.93, h1(vec2(id2.y, sd * 7.0))), on = mix(max(step(1.0 - p, r), fl * step(0.15, r)), p, far);
    vec3 warm = mix(vec3(1.0, 0.62, 0.30), vec3(0.78, 0.9, 1.0), step(W.w > 3.5 ? 0.62 : 0.9, r2)), rm = vec3(0.55); if (far < 0.95) rm = mix(room(f, 1.0 / k, normalize(vRd), r2), rm, far);
    float bl = shop ? 0.0 : step(0.55, h1(id2 * 3.1 + sd)) * smoothstep(0.35, 0.45, f.y - 0.5 * h1(id2 + 5.0)) * (1.0 - far); rm = mix(rm, vec3(0.32, 0.29, 0.25), bl);                    // blinds
    fEm = warm * rm * w * on * (0.35 + 0.65 * r2) * mix(0.05, 1.0, uNight);
    #ifdef WALL_PHOTO
      if (shop) fEm = t.rgb * mix(vec3(1.0), warm, 0.35) * w * on * (1.6 + 1.2 * r2) * mix(0.12, 1.0, uNight);                   // the shop in the picture, lit
      else fEm *= clamp(dot(t.rgb, vec3(0.3, 0.6, 0.1)) * 5.0, 0.18, 1.7);                                                      // its curtains and frames against the light
    #endif
    if (shop) fEm += c * 0.5 * uNight;
  }
  c *= mix(1.0, 0.10 + 0.6 * L, uNight); fEm += c * vec3(0.86, 0.95, 1.08) * uSkyL * (1.0 - fMe) * 0.25;
}
`;
let _adsTex = null;
function adsTex() {                                                 // six made-up brands on one sheet, 2 x 3
  return _adsTex || (_adsTex = TEX.cityAds = canvasTex(1024, 1536, g => {
    const r = sideRnd(5);
    [['#071a3a', '#1b6cff', '#fff'], ['#2b0507', '#ff2b3a', '#fff'], ['#2a1a00', '#ffb400', '#1a1000'], ['#001f1a', '#00d9a0', '#fff'], ['#1d0630', '#c13bff', '#fff'], ['#e9eef2', '#8fb7d9', '#0b1420']].forEach(([a, b, fg], k) => {
      const x = (k % 2) * 512, y = (k >> 1) * 512; g.save(); g.beginPath(); g.rect(x, y, 512, 512); g.clip(); const q = g.createLinearGradient(x, y, x + 512, y + 512); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(x, y, 512, 512);
      g.globalAlpha = 0.25; g.strokeStyle = fg; for (let j = 0; j < 9; j++) { g.lineWidth = 4 + r() * 26; g.beginPath(); if (k % 3 === 0) g.arc(x + 380, y + 140, 40 + j * 46, 0, 6.3); else if (k % 3 === 1) { g.moveTo(x - 60 + j * 90, y + 540); g.lineTo(x + 160 + j * 90, y - 20); } else { g.moveTo(x, y + 60 + j * 52); g.bezierCurveTo(x + 170, y - 60 + j * 60, x + 340, y + 180 + j * 40, x + 512, y + 40 + j * 52); } g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 118px "Barlow Condensed", system-ui, sans-serif'; g.fillText(SPONSORS[k * 2 % SPONSORS.length], x + 256, y + 262, 460); g.fillRect(x + 176, y + 340, 160, 8); g.restore();
    });
  }));
}
function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial(), ph = WALL_PHOTO.tex; if (ph) m.defines.WALL_PHOTO = '';
  m.onBeforeCompile = sh => {
    lampUniforms(sh); Object.assign(sh.uniforms, { uTime: SURFACE.time, uSkyL: SURFACE.sky, uAds: { value: adsTex() }, uWall: { value: WALL_NAMES.map(n => new THREE.Vector4(...WALLS[n])) }, uGlass: { value: WALL_NAMES.map(n => WALLS[n][4]) } }); if (ph) sh.uniforms.uWalls = { value: ph };
    // per: how wide this side of the unit shape gets when it is scaled by (x, z)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 per; attribute vec4 bld; varying vec2 vF, vWx; varying vec3 vSz, vRd; varying vec4 vB; varying float vTop;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vTop = per.x + per.y < 0.01 ? 1.0 : 0.0; vF = uv; vB = bld; vSz = vTop > 0.5 ? sc.xzy : vec3(dot(per, sc.xz), sc.y, 0.0);
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vWx = wp.xz; vec3 wn = normalize(mat3(instanceMatrix) * (normal / (sc * sc))), wt = normalize(cross(vec3(0.0, 1.0, 0.0), wn) + vec3(1e-5, 0.0, 0.0)), rd = wp.xyz - cameraPosition; vRd = vec3(dot(rd, wt), rd.y, max(-dot(rd, wn), 1e-3));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + LAMP_GLSL + BUILDING_FS).replace('#include <color_fragment>', '#include <color_fragment>\nbuilding(diffuseColor.rgb);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRo;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMe;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + fTilt);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = fEm;');
  };
  m.customProgramCacheKey = () => 'building' + (ph ? 1 : 0); return m;
}
// unit shapes standing on the ground, one metre each way; every side has uv 0..1 across and up
function unitShapes() {
  const per = (g, f) => { const n = g.attributes.normal, a = new Float32Array(n.count * 2); for (let i = 0; i < n.count; i++) a.set(f(n.getX(i), n.getY(i), n.getZ(i)), i * 2); g.setAttribute('per', new THREE.BufferAttribute(a, 2)); return g; };
  const box = per(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), (x, y, z) => Math.abs(y) > 0.5 ? [0, 0] : Math.abs(x) > 0.5 ? [0, 1] : [1, 0]);
  const round = per(new THREE.CylinderGeometry(0.5, 0.5, 1, 28).translate(0, 0.5, 0), (x, y) => Math.abs(y) > 0.5 ? [0, 0] : [1.571, 1.571]);
  // hipped roof, ridge along x
  const P = [], U = [], q = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]], R = [[-0.22, 0], [0.22, 0]];
  for (const [a, b, c, d] of [[q[0], q[1], R[1], R[0]], [q[2], q[3], R[0], R[1]], [q[1], q[2], R[1], R[1]], [q[3], q[0], R[0], R[0]]]) for (const [v, y, u] of [[a, 0, 0], [b, 0, 1], [c, 1, 0.75], [a, 0, 0], [c, 1, 0.75], [d, 1, 0.25]]) { P.push(v[0], y, v[1]); U.push(u, y); }
  const hip = new THREE.BufferGeometry(); hip.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hip.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); hip.computeVertexNormals(); per(hip, (x, y, z) => Math.abs(z) > Math.abs(x) ? [1, 0] : [0, 1]);
  return { box, round, hip };
}
// near / far: building heights beside the track and on the skyline; mix: wall pictures and how often; screens, neon: share of buildings; tone: tint of the walls
const CITY = {
  singapore: { near: [18, 75], far: [80, 250], mix: { glassblue: 3, glassfins: 3, condo: 2, hdb: 1.4, office: 1 }, screens: 0.16, neon: 0.06 },
  lasvegas: { near: [12, 60], far: [60, 190], mix: { glassbronze: 4, glassblue: 2, condo: 1, office: 1, deco: 1.5 }, screens: 0.4, neon: 0.2 },
  jeddah: { near: [8, 22], far: [15, 90], mix: { jeddah: 6, office: 1.5, condo: 1, glassblue: 1.5 }, screens: 0.06, neon: 0.03 },
  baku: { near: [14, 30], far: [20, 140], mix: { sandstone: 6, belle: 2, office: 1, glassblue: 1.5 }, screens: 0, neon: 0 },
  monaco: { near: [14, 34], far: [22, 75], mix: { riviera: 4, rivierapink: 2, belle: 2, condo: 2.5 }, screens: 0, neon: 0 },
  madrid: { near: [10, 28], far: [16, 120], mix: { brick: 4, condo: 2, office: 2, glassblue: 2 }, screens: 0.03, neon: 0 },
  miami: { near: [8, 20], far: [18, 100], mix: { deco: 4, condo: 3, glassblue: 1.5, office: 1 }, screens: 0.05, neon: 0.08 },
};
const GLASSY = new Set(['glassblue', 'glassbronze', 'glassfins']), OLD = new Set(['riviera', 'rivierapink', 'belle', 'sandstone']);
// One building at (x, y), facing the road, as a list of parts { g: shape, m, c, b: [wall, seed, ground floor, kind] }
function buildingParts(r, put, wall, w, d, h, C, near) {
  const rn = (a, c) => a + r() * (c - a), col = (H, s, l) => new THREE.Color().setHSL(H, s, l), sd = r() * 0.999, id = WALL_ID[wall], tint = col(rn(0.05, 0.14), rn(0.02, 0.2), rn(0.48, 0.66)), pale = col(0.1, 0.12, rn(0.42, 0.6)), dark = col(0.6, 0.05, 0.07);
  const shop = OLD.has(wall) || wall === 'jeddah' ? WALL_ID.shoparcade : r() < 0.5 ? WALL_ID.shopglass : WALL_ID.lobby, W = (g, x, y, z, a, b, c, sp = -1) => put(g, x, y, z, a, b, c, tint, [id, sd, sp, KIND.wall]), P = (k, x, y, z, a, b, c, cl, g = 'box') => put(g, x, y, z, a, b, c, cl, [0, sd, -1, KIND[k]]);
  const plant = (y, a, b) => { P('trim', rn(-0.15, 0.15) * a, y, rn(-0.15, 0.15) * b, a * rn(0.3, 0.5), rn(2.4, 4.5), b * rn(0.3, 0.5), col(0.6, 0.02, 0.22)); if (near) for (let k = 0; k < 4; k++) P('trim', rn(-0.4, 0.4) * a, y, rn(-0.4, 0.4) * b, rn(1.2, 2.6), rn(0.9, 1.8), rn(1.2, 2.2), col(0.6, 0.02, 0.35)); };
  const parapet = (y, a, b, cl) => { for (const s of [-1, 1]) { P('trim', 0, y, s * (b / 2 - 0.15), a, 1.1, 0.3, cl); P('trim', s * (a / 2 - 0.15), y, 0, 0.3, 1.1, b, cl); } };
  const floor = (H, sh, id) => { const q = WALLS[id], n = Math.max(1, Math.round((H - sh) / (q[1] / q[3]))); return [n, (H - sh) / n]; };
  if (OLD.has(wall)) {                                               // old town: stone ledges, iron balconies, tiled or slate roof
    W('box', 0, 0, 0, w, h, d, shop); P('trim', 0, 4.65, 0, w + 0.5, 0.35, d + 0.5, pale); P('trim', 0, h - 0.7, 0, w + 0.9, 0.35, d + 0.9, pale); P('trim', 0, h - 0.35, 0, w + 1.5, 0.45, d + 1.5, pale);
    if (near) { const [n, fh] = floor(h, 4.8, wall), all = r() < 0.4; for (let k = 1; k < n; k++) if (all || r() < 0.45) for (const s of [-1, 1]) { const bw = w * (k % 2 || all ? 0.94 : 0.46), y = 4.8 + k * fh; P('trim', 0, y - 0.2, s * (d / 2 + 0.5), bw, 0.2, 1.1, pale); P('rail', 0, y, s * (d / 2 + 1.0), bw, 1.0, 0.05, dark); } }
    if (r() < 0.72) { const rh = rn(2.6, 4.2), slate = wall === 'belle'; P('tiles', 0, h + 0.1, 0, w + 1.3, rh, d + 1.3, slate ? col(0.58, 0.08, 0.16) : col(0.035, 0.5, rn(0.22, 0.32)), 'hip'); if (near) for (let k = 0; k < 2; k++) P('trim', rn(-0.3, 0.3) * w, h + rh * 0.3, rn(-0.2, 0.2) * d, 0.9, rh * 0.9, 0.9, pale); }
    else { parapet(h, w, d, pale); plant(h, w * 0.8, d * 0.8); }
  } else if (GLASSY.has(wall)) {
    const fr = wall === 'glassbronze' ? col(0.08, 0.3, 0.2) : col(0.58, 0.05, rn(0.25, 0.6)), tall = h > 45; let a = w, b = d, y = 0, g = 'box';
    if (tall) { const p = rn(9, 17); W('box', 0, 0, 0, w, p, d, shop); parapet(p, w, d, fr); a *= rn(0.62, 0.86); b *= rn(0.62, 0.86); y = p - 0.5; if (r() < 0.3) { g = 'round'; if (r() < 0.5) b = a; } }
    const H = h - y, top = tall && r() < 0.5 ? 1 : 0; if (top) { const c = H * rn(0.62, 0.8); W(g, 0, y, 0, a, c, b); P('trim', 0, y + c, 0, a + 0.3, 0.6, b + 0.3, fr, g); const s = rn(0.6, 0.8); W(g, 0, y + c, 0, a * s, H - c, b * s); a *= s; b *= s; } else W(g, 0, y, 0, a, H, b, tall ? -1 : shop);
    P('trim', 0, h, 0, a + 0.4, 1.4, b + 0.4, fr, g); if (tall && r() < 0.35) P('trim', 0, h + 1.4, 0, a * 0.7, rn(4, 9), b * 0.7, fr, g); else plant(h + 1, a * 0.7, b * 0.7);
    if (g === 'box' && r() < 0.45) for (const s of [-1, 1]) for (const e of [-1, 1]) P('trim', s * a / 2, y, e * b / 2, 0.7, H + 1.4, 0.7, fr);
    if (h > 90 && r() < 0.6) P('trim', 0, h, 0, 0.5, h * rn(0.1, 0.2), 0.5, fr);
  } else {
    W('box', 0, 0, 0, w, h, d, h > 9 ? shop : -1); const [n, fh] = floor(h, h > 9 ? 4.8 : 0, wall), y0 = h > 9 ? 4.8 : 0; if (h > 9) P('trim', 0, 4.65, 0, w + (near ? 2.4 : 0.4), 0.3, d + (near ? 2.4 : 0.4), pale);
    if (near && wall === 'condo') for (let k = 1; k < n; k++) for (const s of [-1, 1]) P('trim', 0, y0 + k * fh - 0.2, s * (d / 2 + 0.3), w, 0.26, 0.6, pale);
    if (near && wall === 'deco') for (let k = 0; k < n; k++) P('trim', 0, y0 + (k + 0.86) * fh, 0, w + 1.2, 0.18, d + 1.2, pale);
    parapet(h, w + 0.2, d + 0.2, pale); plant(h, w * 0.8, d * 0.8); if (h > 30 && r() < 0.5) P('trim', w * 0.3, h, 0, w * 0.22, rn(4, 7), d * 0.5, tint);
  }
  if (r() < C.neon) { const nc = new THREE.Color().setHSL(r(), 0.9, 0.55); for (const s of [-1, 1]) P('neon', 0, h + 0.4, s * (d / 2 + 0.55), w + 0.8, 0.16, 0.16, nc); }
  if (near && r() < C.screens && h > 14) { const sw = Math.min(w * 0.8, 16), H = Math.min(h - 8, sw * rn(0.6, 1.1)); for (const s of [-1, 1]) P('screen', 0, rn(6, Math.max(6, h - H - 1.5)), s * (d / 2 + 1.6), sw, H, 0.4, pale); }
}
// height of the ground at (x, y): beside the road it slopes from the barrier down to the level of the city (see the strips in buildWorld)
function cityGround(T, x, y, low) {
  let b = 1e9, j = 0; for (let i = 0; i < T.N; i += 3) { const d = (T.x[i] - x) ** 2 + (T.y[i] - y) ** 2; if (d < b) { b = d; j = i; } }
  const d = Math.sqrt(b), L = (x - T.x[j]) * T.nx[j] + (y - T.y[j]) * T.ny[j] > 0, bar = L ? Math.min(T.barL[j], T.inL[j]) : Math.min(T.barR[j], T.inR[j]), ter = L ? T.terrL[j] : T.terrR[j], end = L ? T.terrHL[j] : T.terrHR[j];
  return lerp(T.h[j], isNaN(end) ? low : end, clamp((d - bar) / Math.max(1, ter - bar), 0, 1));
}
// blocks line both sides of a street circuit, a taller row stands behind, the skyline surrounds it. free(x, y, r): clear of track, pits, stands and landmarks
function buildCity(T, G, env, low, free) {
  const street = env.theme === 'street', C = CITY[T.def.id] || { near: [4, 11], far: [4, 12], mix: { jeddah: 3, office: 1 }, screens: 0, neon: 0 }, r = sideRnd(971), k = R3.q.trees, b = R3.bounds, taken = [], rn = (a, c) => a + r() * (c - a), up = new THREE.Vector3(0, 1, 0), lists = { box: [], round: [], hip: [] }, red = [];
  const names = Object.keys(C.mix), sum = names.reduce((a, n) => a + C.mix[n], 0), pick = () => { let v = r() * sum; for (const n of names) if ((v -= C.mix[n]) <= 0) return n; return names[0]; };
  const block = (x, y, yaw, w, d, h, near) => {
    const R = Math.hypot(w, d) / 2, cy = Math.cos(yaw), sy = Math.sin(yaw); if (taken.some(p => Math.hypot(p[0] - x, p[1] - y) < (p[2] + R) * 0.8)) return false;
    let gy = -1e9, g0 = 1e9; for (const [a, c] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) { const X = x + (cy * a * w - sy * c * d) / 2, Y = y + (sy * a * w + cy * c * d) / 2; if (!free(X, Y, 7)) return false; const g = cityGround(T, X, Y, low); gy = Math.max(gy, g); g0 = Math.min(g0, g); }
    let wall = pick(); if (h > 55 && OLD.has(wall)) wall = 'condo'; if (h < 14 && GLASSY.has(wall) && r() < 0.6) wall = names[names.length - 1];
    if (OLD.has(wall)) h = Math.min(h, 30); taken.push([x, y, R]); const q = new THREE.Quaternion().setFromAxisAngle(up, yaw);
    buildingParts(r, (g, px, py, pz, a, bb, c, col, bld) => lists[g].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x + cy * px + sy * pz, gy + py - (py ? 0 : 0.3), -(y + sy * px - cy * pz)), q, new THREE.Vector3(a, bb + (py ? 0 : 0.3), c)), c: col, b: bld }), wall, w, d, h, C, near);
    if (gy - g0 > 0.4) lists.box.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, g0 - 0.5, -y), q, new THREE.Vector3(w + 0.3, gy - g0 + 0.5, d + 0.3)), c: new THREE.Color(0.3, 0.29, 0.27), b: [0, 0.5, -1, KIND.trim] });      // retaining wall on a slope
    if (h > 70) red.push(x, gy + h + 3, -y); return true;
  };
  if (street) {
    for (let row = 0; row < 2; row++) for (const sd of [1, -1]) for (let s = rn(0, 20); s < T.L;) {
      const w = rn(16, 34), d = rn(14, 24), i = trackIdx(T, s + w / 2), off = sd * ((sd > 0 ? Math.min(T.barL[i], T.inL[i]) : Math.min(T.barR[i], T.inR[i])) + 8.5 + d / 2 + (row ? rn(34, 60) : rn(0, 4))), h = row ? rn(C.near[0] * 1.3, C.near[1] * 1.6) : C.near[0] + Math.pow(r(), 1.6) * (C.near[1] - C.near[0]);
      const ok = r() < 0.6 + 0.4 * k && block(T.x[i] + T.nx[i] * off, T.y[i] + T.ny[i] * off, Math.atan2(T.ty[i], T.tx[i]), w, d, h, !row); s += ok ? w + rn(0.5, 7) : 12;
    }
    for (let n = 0, t = 0; n < 240 * k && t < 2400; t++) { const x = rn(b.minX - 900, b.maxX + 900), y = rn(b.minY - 900, b.maxY + 900), e = Math.max(b.minX - x, x - b.maxX, b.minY - y, y - b.maxY, 0); if (block(x, y, rn(0, 1.57), rn(22, 42), rn(20, 38), C.near[1] * 0.6 + (C.far[1] - C.near[1] * 0.6) * Math.pow(r(), 2.2) * (e > 60 ? 1 : 0.4), false)) n++; }
  } else for (let n = 0, t = 0; n < 90 * k + 20 && t < 900; t++) if (block(rn(b.minX - 650, b.maxX + 650), rn(b.minY - 650, b.maxY + 650), rn(0, 6), rn(12, 26), rn(10, 20), rn(C.near[0], C.near[1]), false)) n++;
  if (street) streetSide(T, G, env, low, free, r);
  const mat = buildingMaterial(), shapes = unitShapes(), cells = new Map();
  for (const g in lists) for (const e of lists[g]) { const q = g + Math.floor(e.m.elements[12] / 420) + ':' + Math.floor(e.m.elements[14] / 420); if (!cells.has(q)) cells.set(q, [g, []]); cells.get(q)[1].push(e); }
  for (const [g, l] of cells.values()) for (const im of scatter(G, shapes[g].clone(), mat, l, { cell: 1e6, cast: street && R3.q.shadows >= 2048 })) im.geometry.setAttribute('bld', new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap(e => e.b)), 4));
  if (env.night && red.length) {                                     // warning lights for aircraft on everything tall
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(red, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ map: haloTex(), color: new THREE.Color(1, 0.05, 0.03).multiplyScalar(LOOK.on ? 6 : 1), size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    p.onBeforeRender = () => { p.material.opacity = 0.15 + 0.85 * Math.pow(0.5 + 0.5 * Math.sin(SURFACE.time.value * 2.6), 3); }; G.add(p);
  }
}
// lamp posts and palms on the pavement between the fence and the houses
const PALMS = { monaco: 0.6, singapore: 0.7, miami: 0.9, jeddah: 0.9, lasvegas: 0.8, baku: 0.15, madrid: 0 };
function streetSide(T, G, env, low, free, r) {
  const K = new Kit(), heads = [], palms = [], up = new THREE.Vector3(0, 1, 0), post = new THREE.CylinderGeometry(0.06, 0.1, 7.6, 7), arm = new THREE.BoxGeometry(0.08, 0.08, 1.5), head = new THREE.BoxGeometry(0.34, 0.12, 0.8), M = (x, y, z, a) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);
  for (const sd of [1, -1]) for (let s = 8, n = 0; s < T.L; s += 13, n++) {
    const i = trackIdx(T, s), off = sd * ((sd > 0 ? Math.min(T.barL[i], T.inL[i]) : Math.min(T.barR[i], T.inR[i])) + 6), x = T.x[i] + T.nx[i] * off, y = T.y[i] + T.ny[i] * off; if (!free(x, y, 5)) continue;
    const g = cityGround(T, x, y, low), yaw = Math.atan2(T.ty[i], T.tx[i]);
    if (n % 3 === 0) { K.add(post, '#23272c', METAL, M(x, g + 3.8, -y, 0)); const a = yaw + (sd > 0 ? 0 : Math.PI), dx = Math.sin(a) * 0.75, dz = Math.cos(a) * 0.75; K.add(arm, '#23272c', METAL, M(x + dx, g + 7.5, -y + dz, a)); heads.push({ m: M(x + dx * 2, g + 7.4, -y + dz * 2, a) }); }
    else if (r() < (PALMS[T.def.id] || 0)) { const z = 0.75 + r() * 0.4, l = 0.85 + r() * 0.3; palms.push({ near: true, m: new THREE.Matrix4().compose(new THREE.Vector3(x, g - 0.1, -y), new THREE.Quaternion().setFromAxisAngle(up, r() * 6.283), new THREE.Vector3(z, z, z)), c: new THREE.Color(l, l, l) }); }
  }
  if (palms.length) scatterTrees(G, 5, palms);
  if (!heads.length) return;
  const m = new THREE.Mesh(K.build(), pbrMaterial({ clearcoat: 0 })); m.castShadow = true; G.add(m);
  scatter(G, head, new THREE.MeshBasicMaterial({ color: env.night ? new THREE.Color(1, 0.72, 0.42).multiplyScalar(LOOK.on ? 9 : 1) : new THREE.Color(0.5, 0.5, 0.48), toneMapped: false }), heads, { recv: false });
  if (!env.night) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(heads.flatMap(h => [h.m.elements[12], h.m.elements[13], h.m.elements[14]]), 3));
  G.add(new THREE.Points(g, new THREE.PointsMaterial({ map: haloTex(), color: new THREE.Color(1, 0.66, 0.34).multiplyScalar(LOOK.on ? 0.9 : 0.35), size: 8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
}
