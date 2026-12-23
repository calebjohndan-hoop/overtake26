// =====================================================================================
//  7b. LOOK — the camera image. The scene is drawn in HDR and then finished the way a broadcast picture is:
//      contact shading (ambient occlusion), wet-road reflections, distance haze, glow, motion blur, film tone curve.
//      Split screen gets the tone curve only (see lookSplit); the Low / Medium presets draw straight to the screen.
// =====================================================================================
const LOOK = { on: false, rt: null, p: {}, last: new THREE.Matrix4(), pos: null, t: 0,
  haze: { col: new THREE.Color(0xbfd0e0), sun: new THREE.Color(0xffe2b0), den: 0.00022, height: 180, sky: 0.5 },
  grade: { exposure: 1, sat: 1.08, contrast: 1.06, vignette: 0.22, grain: 0.014, bloom: 0.05, warm: 0.0 } };
const LOOK_CARS = 6;
const lookOn = () => LOOK.on && R3.views.length === 1;

const LK_VS = 'in vec3 position; in vec2 uv; out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LK_HEAD = 'precision highp float; precision highp int; in vec2 vUv; out vec4 o;\n';
// view-space position from the depth buffer
const AGX_GLSL = `vec3 agx(vec3 c) {                                 // AgX display transform (Troy Sobotka), fitted curve by Benjamin Wrensch
  const mat3 A = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 B = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  c = clamp((log2(max(A * c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = l + (pow(max(c, 0.0), vec3(uCon)) - l) * uSat;   // punchier than the neutral curve, like a TV grade
  return pow(max(B * c, 0.0), vec3(2.2));
}
`;
const LK_DEPTH = `
uniform highp sampler2D tDepth; uniform vec2 uNF, uTan, uOff;
float linZ(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
vec3 vpos(vec2 uv) { float z = linZ(textureLod(tDepth, uv, 0.0).r); return vec3((uv * 2.0 - 1.0 + uOff) * uTan * z, -z); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
const LK_FS = {
  // ambient occlusion at half resolution (spiral samples in a sphere of about one metre), depth kept in .g for the blur
  ao: LK_DEPTH + `uniform vec2 uRes; uniform float uProj;
void main() {
  vec3 P = vpos(vUv); float z = -P.z; o = vec4(1.0, z, 0.0, 1.0); if (z > 260.0) return;
  vec2 px = 1.0 / uRes;
  vec3 r = vpos(vUv + vec2(px.x, 0.0)) - P, l = P - vpos(vUv - vec2(px.x, 0.0)), u = vpos(vUv + vec2(0.0, px.y)) - P, d = P - vpos(vUv - vec2(0.0, px.y));
  vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d, N = normalize(cross(dx, dy));
  float R = 1.1 + z * 0.012, rp = min(R * uProj / z, 90.0), R2 = R * R, phi = ign(gl_FragCoord.xy) * 6.2832, s = 0.0; if (rp < 1.2) return;
  for (int i = 0; i < 12; i++) {
    float a = (float(i) + 0.5) / 12.0, t = float(i) * 2.399963 + phi; vec3 v = vpos(vUv + vec2(cos(t), sin(t)) * a * rp * px) - P;
    float vv = dot(v, v), vn = dot(v, N) - 0.012 - 0.0012 * z, f = max(R2 - vv, 0.0) / R2; s += f * f * max(vn, 0.0) / (vv + 0.02) * R;
  }
  o.r = mix(clamp(1.0 - s * 0.2, 0.0, 1.0), 1.0, smoothstep(160.0, 260.0, z));
}`,
  // edge-aware blur
  aob: `uniform sampler2D tA; uniform vec2 uDir;
void main() {
  vec4 c = texture(tA, vUv); float s = c.r, w = 1.0;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec4 t = texture(tA, vUv + uDir * float(i)); float k = exp(-abs(t.g - c.g) / (0.08 + c.g * 0.02)) * (1.0 - abs(float(i)) * 0.18); s += t.r * k; w += k; }
  o = vec4(s / w, c.g, 0.0, 1.0);
}`,
  // reflections on wet ground at half resolution: the material wrote 1 - mirror strength into alpha; march the depth buffer along the mirrored ray
  ssr: LK_DEPTH + `uniform sampler2D tScene; uniform mat4 uCamW;
vec2 toUv(vec3 q) { return (q.xy / (-q.z * uTan) - uOff + 1.0) * 0.5; }
void main() {
  o = vec4(0.0); float a = 1.0 - texture(tScene, vUv).a, d = textureLod(tDepth, vUv, 0.0).r; if (a < 0.02 || d > 0.999999) return;
  vec3 P = vpos(vUv), w = (uCamW * vec4(P, 1.0)).xyz, N = normalize(transpose(mat3(uCamW)) * vec3(sin(w.x * 2.1 + w.z * 1.3) * 0.006, 1.0, sin(w.z * 1.7 - w.x * 0.9) * 0.006)), R = reflect(normalize(P), N), Q = P;
  float t = 0.35 * (1.0 + 0.25 * ign(gl_FragCoord.xy)), pt = 0.0; bool hit = false;
  for (int i = 0; i < 26; i++) {
    Q = P + R * t; if (Q.z > -0.1) break; vec2 uv = toUv(Q); if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
    float g = -Q.z - linZ(textureLod(tDepth, uv, 0.0).r); if (g > 0.02 && g < 0.4 + (t - pt) * 1.6) { hit = true; break; } pt = t; t = t * 1.27 + 0.05;
  }
  if (!hit) return;
  for (int i = 0; i < 5; i++) { float m = (pt + t) * 0.5; Q = P + R * m; if (-Q.z - linZ(textureLod(tDepth, toUv(Q), 0.0).r) > 0.0) t = m; else pt = m; }
  vec2 uv = toUv(P + R * t), e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv); o = vec4(min(texture(tScene, uv).rgb, vec3(16.0)), 1.0) * e.x * e.y;
}`,
  // light x occlusion + haze: the picture that every later step works on
  res: LK_DEPTH + `uniform sampler2D tScene, tAO, tR; uniform float uWetR; uniform mat4 uCamW; uniform vec3 uSun, uHaze, uHazeSun; uniform vec4 uHz; uniform float uAO;
void main() {
  vec4 s = texture(tScene, vUv); vec3 c = clamp(s.rgb, 0.0, 60.0); if (!(c.r + c.g + c.b < 1e4)) c = vec3(0.05); float dz = textureLod(tDepth, vUv, 0.0).r;
  vec3 P = vpos(vUv), D = normalize(mat3(uCamW) * P); float dist = length(P), f, sunK = pow(max(dot(D, uSun), 0.0), 6.0);
  if (dz < 0.999999) {
    float ao = texture(tAO, vUv).r, lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    if (uWetR > 0.5 && s.a < 0.98) {                                                               // rough wet tarmac smears its reflections downwards, puddles keep them sharp
      float a = 1.0 - s.a, sp = mix(0.0075, 0.0012, smoothstep(0.5, 0.95, a)); vec4 r = vec4(0.0); for (int i = -3; i <= 3; i++) r += texture(tR, vUv + vec2(float(i & 1) * 0.0006, float(i) * sp)); r /= 7.0;
      float cs = max(dot(-D, vec3(0.0, 1.0, 0.0)), 0.0), k = a * (0.1 + 0.9 * pow(1.0 - cs, 5.0)); c = mix(c, r.rgb / max(r.a, 1e-3), r.a * min(k * 1.15, 0.92));
    }
    c *= mix(vec3(1.0), mix(vec3(ao), vec3(1.0), clamp(lum * 0.35, 0.0, 0.55)), uAO);              // bright, sunlit surfaces show less of it than shade does
    float h = (uCamW * vec4(P, 1.0)).y - uHz.w; f = (1.0 - exp(-dist * uHz.x)) * exp(-max(h, 0.0) / uHz.y);
  } else f = uHz.z * exp(-max(D.y, 0.0) * 14.0);
  o = vec4(mix(c, mix(uHaze, uHazeSun, sunK * 0.6), clamp(f, 0.0, 1.0)), s.a);
}`,
  // glow: bright part, then a chain of smaller and smaller copies, added back up
  bd: `uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst;
vec3 g(vec2 q) { vec3 c = texture(tA, vUv + q * uPx).rgb; if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= max(l - 1.1, 0.0) / max(l, 1e-4); c = min(c, vec3(24.0)); c /= 1.0 + max(c.r, max(c.g, c.b)) * 0.04; } return c; }
void main() { o = vec4(g(vec2(0)) * 0.25 + (g(vec2(-1, -1)) + g(vec2(1, -1)) + g(vec2(-1, 1)) + g(vec2(1, 1))) * 0.125 + (g(vec2(-2, 0)) + g(vec2(2, 0)) + g(vec2(0, -2)) + g(vec2(0, 2))) * 0.0625, 1.0); }`,
  bu: `uniform sampler2D tA, tB; uniform vec2 uPx;
void main() { vec3 c = vec3(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture(tA, vUv + vec2(x, y) * uPx).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(texture(tB, vUv).rgb + c / 16.0, 1.0); }`,
  // motion blur, glow, tone curve, grade
  fin: LK_DEPTH + `uniform sampler2D tA, tBloom; uniform vec2 uRes; uniform mat4 uCamW, uPrevVP; uniform mat4 uCarI[${LOOK_CARS}], uCarP[${LOOK_CARS}]; uniform int uCars, uOwn; uniform float uShut, uTime, uDrops, uDof, uFocus, uExp, uSat, uCon, uVig, uGrain, uBloom, uWarm;
${AGX_GLSL}vec3 lens(vec2 uv) {                             // drops on the lens: xy = how far they bend the picture, z = cover
  vec3 r = vec3(0.0); float asp = uRes.x / uRes.y;
  for (int L = 0; L < 3; L++) {
    vec2 g = uv * vec2(asp, 1.0) * (L == 0 ? 5.0 : L == 1 ? 11.0 : 21.0); g.y += L == 0 ? uTime * 0.05 : 0.0; vec2 id = floor(g); vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9))) + float(L) * 17.0) * 43758.5453);
    float life = fract(uTime * (0.06 + 0.09 * h.z) + h.x * 7.0); if (h.y > 0.42 * uDrops) continue; vec2 p = fract(g) - 0.5 - (h.xz - 0.5) * 0.5; p.x *= 1.0 + 0.3 * h.z; float rad = (0.07 + 0.13 * h.z) * smoothstep(0.0, 0.03, life) * (1.0 - 0.6 * life), m = smoothstep(rad, rad * 0.75, length(p));
    r.xy += p / max(rad, 1e-3) * m; r.z = max(r.z, m);
  }
  return r;
}
void main() {
  float d0 = textureLod(tDepth, vUv, 0.0).r, z0 = linZ(d0); vec3 c = texture(tA, vUv).rgb; vec2 px = 1.0 / uRes, vel = vec2(0.0); float coc = uDof > 0.0 ? min(uDof * abs(1.0 / z0 - 1.0 / uFocus) / (2.0 * uTan.y), 0.016) : 0.0;
  if (uShut > 0.0) {
    vec4 W = uCamW * vec4(vpos(vUv), 1.0);
    for (int i = 0; i < uCars; i++) { vec3 q = (uCarI[i] * W).xyz; if (abs(q.x) < 3.0 && abs(q.z) < 1.15 && q.y > 0.05 && q.y < 1.35) { W = i < uOwn ? vec4(-1e9) : uCarP[i] * vec4(q, 1.0); break; } }   // this pixel is on a car: it moves with the car
    vec4 pc = uPrevVP * W; if (pc.w > 0.01 && W.x > -1e8) vel = (vUv - (pc.xy / pc.w * 0.5 + 0.5)) * uShut; float vl = length(vel * uRes); if (vl > 48.0) vel *= 48.0 / vl;
    if (vl > 1.0 && coc * uRes.y < 0.8) { float j = ign(gl_FragCoord.xy) - 0.5, w = 1.0; for (int i = 0; i < 8; i++) { vec2 q = vUv + vel * ((float(i) + 0.5 + j) / 8.0 - 0.5); float zz = linZ(textureLod(tDepth, q, 0.0).r), k = zz < z0 - max(0.6, z0 * 0.06) ? 0.0 : 1.0; c += min(texture(tA, q).rgb, vec3(12.0)) * k; w += k; } c /= w; }
    else { vl = 0.0; }
    if (vl > 1.0) { px = vec2(0.0); }
  }
  if (coc * uRes.y >= 0.8) {                                                                       // out of focus: gather over the lens opening, along the motion too
    float w = 1.0, a = ign(gl_FragCoord.xy) * 6.283; px = vec2(0.0);
    for (int i = 0; i < 22; i++) { float t = (float(i) + 0.5) / 22.0, g = a + float(i) * 2.39996; vec2 q = vUv + vec2(cos(g) * uRes.y / uRes.x, sin(g)) * sqrt(t) * coc + vel * (fract(t * 7.0 + 0.5) - 0.5); float k = linZ(textureLod(tDepth, q, 0.0).r) < uFocus * 1.06 && z0 > uFocus * 1.06 ? 0.0 : 1.0; c += min(texture(tA, q).rgb, vec3(12.0)) * k; w += k; }
    c /= w;
  }
  if (px.x > 0.0) { vec3 n = texture(tA, vUv + vec2(px.x, 0)).rgb + texture(tA, vUv - vec2(px.x, 0)).rgb + texture(tA, vUv + vec2(0, px.y)).rgb + texture(tA, vUv - vec2(0, px.y)).rgb; c = max(c + clamp(c - n * 0.25, -0.12 * c, 0.12 * c), 0.0); }   // light sharpening, limited so edges never ring
  if (uDrops > 0.0) { vec3 q = lens(vUv); if (q.z > 0.0) c = mix(c, texture(tA, clamp(vUv - q.xy * 0.045, 0.001, 0.999)).rgb * (0.92 + 0.3 * q.y), q.z * 0.9); }
  c += texture(tBloom, vUv).rgb * uBloom;
  vec2 v = vUv - 0.5; c *= 1.0 - uVig * smoothstep(0.12, 0.62, dot(v, v) * 1.6);
  c = agx(c * uExp * (1.0 + uWarm * vec3(0.05, 0.0, -0.06)));
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy + uTime * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;
  o = vec4(c, 1.0);
}`,
};
function lookPass(name, uniforms) {
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: LK_VS, fragmentShader: LK_HEAD + LK_FS[name], uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  return (LOOK.p[name] = m);
}
function initLook() {
  const v = x => ({ value: x }), D = () => ({ tDepth: v(null), uNF: v(new THREE.Vector2()), uTan: v(new THREE.Vector2()), uOff: v(new THREE.Vector2()) }), V2 = () => v(new THREE.Vector2());
  LOOK.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); LOOK.quad.frustumCulled = false; LOOK.sc = new THREE.Scene(); LOOK.sc.add(LOOK.quad); LOOK.cam = new THREE.Camera();
  lookPass('ao', { ...D(), uRes: V2(), uProj: v(1) }); lookPass('aob', { tA: v(null), uDir: V2() });
  lookPass('res', { ...D(), tScene: v(null), tAO: v(null), tR: v(null), uWetR: v(0), uCamW: v(new THREE.Matrix4()), uSun: v(new THREE.Vector3(0, 1, 0)), uHaze: v(LOOK.haze.col), uHazeSun: v(LOOK.haze.sun), uHz: v(new THREE.Vector4()), uAO: v(1) });
  lookPass('ssr', { ...D(), tScene: v(null), uCamW: v(new THREE.Matrix4()) });
  lookPass('bd', { tA: v(null), uPx: V2(), uFirst: v(0) }); lookPass('bu', { tA: v(null), tB: v(null), uPx: V2() });
  const mats = () => v(Array.from({ length: LOOK_CARS }, () => new THREE.Matrix4()));
  lookPass('fin', { ...D(), tA: v(null), tBloom: v(null), uRes: V2(), uCamW: v(new THREE.Matrix4()), uPrevVP: v(new THREE.Matrix4()), uCarI: mats(), uCarP: mats(), uCars: v(0), uOwn: v(0), uShut: v(0), uTime: v(0), uDrops: v(0), uDof: v(0), uFocus: v(1), uExp: v(1), uSat: v(1), uCon: v(1), uVig: v(0), uGrain: v(0), uBloom: v(0), uWarm: v(0) });
  LOOK.on = true; lookResize();
}
function lookResize() {
  if (!LOOK.on) return;
  const s = R3.renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(16, s.x), h = Math.max(16, s.y);
  if (LOOK.rt && LOOK.rt.w === w && LOOK.rt.h === h) return;
  if (LOOK.rt) for (const t of LOOK.rt.all) t.dispose();
  const mk = (a, b, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, Math.round(a)), Math.max(1, Math.round(b)), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...(o.samples === undefined ? { format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' } : {}), ...o }); all.push(t); return t; }, all = [];
  const scene = mk(w, h, { depthBuffer: true, samples: R3.q.msaa }); scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  const ao = { format: THREE.RGFormat, internalFormat: 'RG16F' };        // small formats: half the memory traffic, which is what integrated graphics runs out of
  LOOK.rt = { w, h, all, scene, ao: mk(w / 2, h / 2, ao), ao2: mk(w / 2, h / 2, ao), res: mk(w, h), ssr: mk(w / 2, h / 2, { format: THREE.RGBAFormat, internalFormat: 'RGBA16F' }), b: [1, 2, 3, 4, 5, 6].map(k => mk(w >> k, h >> k)), u: [1, 2, 3, 4, 5].map(k => mk(w >> k, h >> k)) };
}
function lookDraw(m, target) { const r = R3.renderer; LOOK.quad.material = m; r.setRenderTarget(target); r.render(LOOK.sc, LOOK.cam); }
const _lkM = new THREE.Matrix4(), _lkV = new THREE.Vector3();
// the cars nearest the camera: where each is now and where it was in the last frame, so the blur can treat them as moving objects
function lookCars(cam, u) {
  let n = 0; const L = R3.cars.filter(v => v.root.visible).map(v => ({ v, d: v.root.position.distanceToSquared(cam.position) })).sort((a, b) => a.d - b.d).slice(0, LOOK_CARS);
  for (const { v, d } of L) { if (d > 150 * 150 || !v.lookPrev) continue; u.uCarI.value[n].copy(v.root.matrixWorld).invert(); u.uCarP.value[n].copy(v.lookPrev); n++; }
  u.uCars.value = n; u.uOwn.value = n && [2, 3, 4, 7, 8].includes(R3.views[0].mode) && L[0].v.car === R3.views[0].car ? 1 : 0;      // onboard: the camera rides on this car, which stays sharp
  for (const v of R3.cars) (v.lookPrev || (v.lookPrev = new THREE.Matrix4())).copy(v.root.matrixWorld);
}
const LK_PLAIN = [0, 200, 0, 0], LK_SHOW = { exposure: 1.15, sat: 1.12, contrast: 1.14, vignette: 0.3, grain: 0.01, bloom: 0.07, warm: 0 };
function lookRender(scene, cam, dt, show) {               // show: the garage and podium scene, without weather
  const r = R3.renderer, T = LOOK.rt, P = LOOK.p, set = (m, o) => { for (const k in o) { const u = m.uniforms[k]; if (u.value && u.value.set && Array.isArray(o[k])) u.value.set(...o[k]); else u.value = o[k]; } };
  r.setScissorTest(false); r.setViewport(0, 0, window.innerWidth, window.innerHeight);
  r.setRenderTarget(T.scene); r.render(scene, cam);
  const pe = cam.projectionMatrix.elements, tanY = 1 / pe[5], D = { tDepth: T.scene.depthTexture, uNF: [cam.near, cam.far], uTan: [1 / pe[0], tanY], uOff: [pe[8], pe[9]] }, au = r.autoClear; r.autoClear = false;
  set(P.ao, { ...D, uRes: [T.ao.width, T.ao.height], uProj: T.ao.height / (2 * tanY) }); lookDraw(P.ao, T.ao);
  set(P.aob, { tA: T.ao.texture, uDir: [1 / T.ao.width, 0] }); lookDraw(P.aob, T.ao2); set(P.aob, { tA: T.ao2.texture, uDir: [0, 1 / T.ao.height] }); lookDraw(P.aob, T.ao);
  const H = LOOK.haze, G = show ? LK_SHOW : LOOK.grade;
  const wet = !show && SURFACE.wet.value > 0.03; if (wet) { set(P.ssr, { ...D, tScene: T.scene.texture }); P.ssr.uniforms.uCamW.value.copy(cam.matrixWorld); lookDraw(P.ssr, T.ssr); }
  set(P.res, { ...D, tScene: T.scene.texture, tAO: T.ao.texture, tR: T.ssr.texture, uWetR: wet ? 1 : 0, uHz: show ? LK_PLAIN : [H.den * Math.min(1, tanY / 0.5), H.height, H.sky, R3.groundY || 0], uAO: LOOK.noAO ? 0 : 1 }); P.res.uniforms.uCamW.value.copy(cam.matrixWorld); if (R3.sunDir) P.res.uniforms.uSun.value.copy(R3.sunDir); lookDraw(P.res, T.res);
  let src = T.res; T.b.forEach((b, k) => { set(P.bd, { tA: src.texture, uPx: [1 / src.width, 1 / src.height], uFirst: k ? 0 : 1 }); lookDraw(P.bd, b); src = b; });
  for (let k = 4; k >= 0; k--) { set(P.bu, { tA: src.texture, tB: T.b[k].texture, uPx: [1 / src.width, 1 / src.height] }); lookDraw(P.bu, T.u[k]); src = T.u[k]; }
  const f = P.fin.uniforms, at = _lkV.setFromMatrixPosition(cam.matrixWorld), cut = !LOOK.pos || LOOK.pos.distanceTo(at) > 25,      // a camera cut: nothing to blur from
    blur = SETTINGS.mblur !== false && !cut && dt > 0 && dt < 0.1; LOOK.t += dt || 0;
  lookCars(cam, f); f.uCamW.value.copy(cam.matrixWorld); f.uPrevVP.value.copy(LOOK.last);
  set(P.fin, { ...D, tA: T.res.texture, tBloom: src.texture, uRes: [T.w, T.h], uShut: blur ? 0.45 / 60 / dt : 0, uTime: LOOK.t % 97, uDrops: show ? 0 : LOOK.drops || 0, uDof: LOOK.dof || 0, uFocus: LOOK.focus || 10, uExp: r.toneMappingExposure * G.exposure, uSat: G.sat, uCon: G.contrast, uVig: G.vignette, uGrain: G.grain, uBloom: G.bloom, uWarm: G.warm });
  lookDraw(P.fin, null); r.autoClear = au;
  _lkM.copy(cam.matrixWorld).invert(); LOOK.last.multiplyMatrices(cam.projectionMatrix, _lkM);
  (LOOK.pos || (LOOK.pos = new THREE.Vector3())).setFromMatrixPosition(cam.matrixWorld);
}
// two players: both views in the HDR buffer, then the tone curve once over the whole screen
function lookSplit(scene, views) {
  const r = R3.renderer, T = LOOK.rt, t = T.scene, G = LOOK.grade, f = LOOK.p.fin, au = r.autoClear; t.scissorTest = true;
  for (const v of views) { const [x, y, w, h] = v.rect; t.viewport.set(x * T.w, y * T.h, w * T.w, h * T.h); t.scissor.copy(t.viewport); r.setRenderTarget(t); r.render(scene, v.cam); }
  t.scissorTest = false; t.viewport.set(0, 0, T.w, T.h); t.scissor.copy(t.viewport); r.setRenderTarget(null); r.setScissorTest(false); r.setViewport(0, 0, window.innerWidth, window.innerHeight);
  const set = { tA: t.texture, tDepth: t.depthTexture, tBloom: null, uShut: 0, uTime: 0, uDrops: 0, uDof: 0, uExp: r.toneMappingExposure * G.exposure, uSat: G.sat, uCon: G.contrast, uVig: 0, uGrain: 0, uBloom: 0, uWarm: G.warm }; for (const k in set) f.uniforms[k].value = set[k];
  f.uniforms.uRes.value.set(T.w, T.h); r.autoClear = false; lookDraw(f, null); r.autoClear = au; LOOK.pos = null;
}
// haze and grade for the time of day and the weather
function lookWeather(night, grey, wet) {
  Object.assign(LOOK.haze, night ? { den: 0.00012, height: 120, sky: 0.25 } : wet ? { den: 0.0011, height: 260, sky: 0.75 } : grey ? { den: 0.0004, height: 220, sky: 0.6 } : { den: 0.00022, height: 180, sky: 0.45 });
  LOOK.haze.col.copy(R3.fog.color); LOOK.haze.sun.set(night || grey ? 0x000000 : 0xffe9c8); if (night || grey) LOOK.haze.sun.copy(LOOK.haze.col);
  Object.assign(LOOK.grade, night ? { exposure: 1.5, sat: 1.2, contrast: 1.24, bloom: 0.08, warm: 0 } : wet ? { exposure: 0.98, sat: 1.05, contrast: 1.2, bloom: 0.06, warm: -0.2 } : grey ? { exposure: 1.35, sat: 1.05, contrast: 1.12, bloom: 0.04, warm: -0.1 } : { exposure: 1.62, sat: 1.2, contrast: 1.2, bloom: 0.05, warm: 0.25 });
}
