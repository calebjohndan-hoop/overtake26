// =====================================================================================
//  8b. THE CAR'S SURFACES — paint, sponsors, carbon, tyres and lights on the shape from p6h_body.js.
//      The livery is drawn by the shader from the position on the car, so its edges stay sharp however close the camera is;
//      sponsors and numbers come from one sheet per car. Geometry is shared by all 22 cars.
// =====================================================================================
const CARGLB = { lods: {}, ready: false, geo: {} };
const GLB_SHIFT = 0.17;                                   // model axle midpoint -> our centre of gravity reference
function loadCarModels() {
  if (CARGLB.ready || SETTINGS.carModel === false) return;
  if (R3.quality !== 'medium' && R3.quality !== 'low') CARGLB.lods.lod0 = carShape(0);
  CARGLB.lods.lod1 = carShape(1); CARGLB.lods.lod2 = carShape(2); CARGLB.ready = true;
}
// sponsor sheet: left side, right side, top view of the car, each a straight projection in metres; two strips beside the nose hold wing lettering
const LV = { z: 2.8, side: 0.3125, top: 0.7 }, STRIP = { z0: 1.02, z1: 2.74, x0: 0.36, x1: 0.68 };
const decalUv = (k, u, v) => k < 0 ? null : [k * 2 + u, v];              // strip k, position along and up it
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
      if (a === 'pos' && merged && L.pivots[p]) for (let i = 0; i < A.length; i += 3) { v.fromArray(A, i).applyMatrix4(L.pivots[p]); v.toArray(out, o + i); }
      if (a === 'aux' && merged) for (let i = 0; i < A.length; i += 3) if (A[i] === MAT_ID.tyre || A[i] === MAT_ID.brake || A[i] === MAT_ID.cover) out[o + i] = 0;          // wheel markings need wheel-local positions
      o += A.length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  g.computeBoundingSphere(); return (CARGLB.geo[key] = g);
}

// ---------------- livery ----------------
const lumOf = hex => { const c = new THREE.Color(hex); return c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; };
const inkOn = hex => lumOf(hex) > 0.3 ? '#101216' : '#ffffff';
const PATTERNS = ['sweep', 'split', 'arrow', 'fade', 'stripes'];
function carLivery(team, num) {
  const W = R3.quality === 'medium' ? 1024 : 2048, H = W / 2, k = W / (2 * LV.z), sh = H * LV.side, th = H * (1 - 2 * LV.side), c1 = team.c1, c2 = team.c2, pat = team.pattern || 'sweep';
  const h0 = team.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 7) >>> 0, sp = n => SPONSORS[(h0 + n * 5) % SPONSORS.length], FONTS = ['italic 900 {} "Barlow Condensed"', '800 {} "Barlow Condensed"', '700 {} Georgia', '900 {} "Arial Black"', 'italic 700 {} "Trebuchet MS"'];
  const t = canvasTex(W, H, g => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const text = (s, x, y, px, col, max, f = 0, edge) => { g.font = FONTS[f].replace('{}', px + 'px') + ', "Arial Narrow", system-ui, sans-serif'; if (edge) { g.lineWidth = px * 0.12; g.lineJoin = 'round'; g.strokeStyle = edge; g.strokeText(s, x, y, max); } g.fillStyle = col; g.fillText(s, x, y, max); };
    const rear = pat === 'sweep' ? c1 : c2, ink = inkOn(c1), low = pat === 'sweep' || pat === 'stripes' ? c2 : pat === 'split' || pat === 'arrow' ? c1 : c1;
    for (const L of [true, false]) {
      const y0 = L ? 0 : sh, dir = L ? -1 : 1, X = z => W / 2 + dir * z * k, Y = y => y0 + (1 - y) * sh, put = (s, z, y, m, max, col, f, edge) => text(s, X(z), Y(y), m * k, col, max * k, f, edge);
      g.save(); g.beginPath(); g.rect(0, y0, W, sh); g.clip();
      put(sp(0), -0.16, 0.445, 0.12, 0.8, inkOn(low), 0); put(sp(5), 0.24, 0.385, 0.034, 0.3, '#fff', 1); 
      put(sp(1), -0.86, 0.68, 0.085, 0.55, inkOn(rear), 3); put(String(num), -0.5, 0.8, 0.13, inkOn(c1), 0.3, 0); 
      put(sp(2), 0.56, 0.56, 0.05, 0.36, ink, 2); put(sp(3), 1.32, 0.44, 0.07, 0.5, ink, 0); put(sp(7), 1.95, 0.32, 0.035, 0.3, ink, 1); put(sp(8), 0.92, 0.55, 0.04, 0.3, ink, 4); put(sp(9), 1.3, 0.33, 0.028, 0.3, ink, 3);
      g.fillStyle = 'rgba(0,0,0,.55)';                                                                          // shut lines and fasteners
      for (const [z, a, b] of [[2.02, 0.1, 0.5], [0.72, 0.1, 0.7], [-0.36, 0.5, 1], [-1.72, 0.1, 0.7]]) g.fillRect(X(z) - k * 0.002, Y(b), k * 0.004, (b - a) * sh);
      for (const [z, y] of [[1.98, 0.27], [1.98, 0.37], [0.76, 0.3], [0.76, 0.45], [0.76, 0.58], [-0.4, 0.7], [-0.4, 0.9], [-1.68, 0.3], [-1.68, 0.45]]) { g.beginPath(); g.arc(X(z), Y(y), k * 0.0055, 0, 6.3); g.fill(); }
      g.restore();
    }
    const Xt = z => W / 2 + z * k, yc = 2 * sh + th / 2, ky = th / 2 / LV.top;                                   // seen from above: forward to the right, the car's left side up
    const turned = (s, z, x, m, col, max, rot, f) => { g.save(); g.translate(Xt(z), yc - x * ky); g.scale(1, ky / k); g.rotate(rot); text(s, 0, 0, m * k, col, max * k, f); g.restore(); };
    turned(String(num), 1.86, 0, 0.19, ink, 0.2, -Math.PI / 2, 0); turned(sp(2), 1.48, 0, 0.05, ink, 0.22, -Math.PI / 2, 2); turned(sp(3), 1.36, 0, 0.045, ink, 0.24, -Math.PI / 2, 0); turned(sp(6), 2.2, 0, 0.035, ink, 0.15, -Math.PI / 2, 3);
    g.fillStyle = 'rgba(0,0,0,.9)'; for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { g.beginPath(); const z = -0.32 - i * 0.075, x = s * 0.4; g.moveTo(Xt(z), yc - (x - s * 0.1) * ky); g.lineTo(Xt(z - 0.03), yc - (x + s * 0.1) * ky); g.lineTo(Xt(z - 0.052), yc - (x + s * 0.1) * ky); g.lineTo(Xt(z - 0.03), yc - (x - s * 0.1) * ky); g.fill(); }   // cooling louvres
    for (const s of [-1, 1]) turned(sp(4), 0.1, s * 0.52, 0.06, inkOn(c1), 0.4, s > 0 ? Math.PI : 0, 1);
    const w = (STRIP.z1 - STRIP.z0) * k, h = (STRIP.x1 - STRIP.x0) * ky, mid = (STRIP.z0 + STRIP.z1) / 2, xm = (STRIP.x0 + STRIP.x1) / 2;      // wing lettering
    text(sp(0), Xt(mid), yc - xm * ky, h * 0.98, inkOn(c2), w * 0.92, 0); text(sp(3), Xt(mid), yc + xm * ky, h * 0.98, ink, w * 0.96, 3);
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
const SHAPES = `
float inside3(vec2 q) { q = abs(q); return q.x * q.x * q.x + q.y * q.y * q.y - 1.0; }
float edge(float d) { float w = max(fwidth(d), 1e-5); return smoothstep(-w, w, d); }
// team colours over the body: p in metres on the car; w = how much is left as bare carbon
vec3 livery(vec3 p, out float bare) {
  float y = p.y, z = p.z, o = uSeed * 0.12, d; vec3 c = uC1;
  if (uPat == 0) { d = 0.43 - 0.075 * z + 0.05 * sin(z * 1.7) + o * 0.4 - y; c = mix(c, uC3, edge(d + 0.016)); c = mix(c, uC2, edge(d)); }
  else if (uPat == 1) { d = -z - 0.55 - 1.1 * (y - 0.5) + o; c = mix(c, uC3, edge(d + 0.05) * (1.0 - edge(d + 0.02))); c = mix(c, uC2, edge(d)); d = z - 1.15 + 2.6 * (0.52 - y) - 1.6; c = mix(c, uC2, edge(d)); }
  else if (uPat == 2) { d = -z - 0.62 + 1.3 * abs(y - 0.56) + o; c = mix(c, uC3, edge(d + 0.045)); c = mix(c, uC2, edge(d)); d = z - 2.28 + abs(p.x) * 1.8; c = mix(c, uC2, edge(d)); }
  else if (uPat == 3) { float q = -z - 0.1 + 0.55 * (y - 0.4) + o, s = abs(fract((z - y * 0.8) / 0.075) - 0.5) * 2.0; c = mix(c, uC2, edge(clamp(q * 1.15, -0.1, 1.1) - s)); d = z - 2.1 + abs(p.x) * 2.0; c = mix(c, uC2, edge(d)); d = 0.014 - abs(z - 2.02 + abs(p.x) * 2.0); c = mix(c, uC3, edge(d)); }
  else { d = 0.4 - 0.05 * z - y + o * 0.3; c = mix(c, uC2, edge(d)); float q = z + 1.12 + (y - 0.5) * 0.9; for (int i = 0; i < 3; i++) c = mix(c, i == 1 ? uC3 : uC2, edge(0.035 - 0.008 * float(i) - abs(q + 0.13 * float(i)))); d = -z - 1.55 - (y - 0.5) * 0.9; c = mix(c, uC2, edge(d)); }
  bare = z > -1.75 ? edge(0.315 - 0.045 * z - y) : 1.0; return c;
}
// 2 x 2 twill: 0 or 1 by tow direction, one half where it is too fine to see
float twill(vec2 q) { q *= 400.0; vec2 c = floor(q), w = fwidth(q); float s = step(1.5, mod(c.x + c.y, 4.0)); s = mix(s, 0.5, 0.5 * abs(fract(s > 0.5 ? q.y : q.x) - 0.5)); return mix(s, 0.5, smoothstep(0.35, 1.0, max(w.x, w.y))); }
`;
function carPaint(team, num, lod, compound, share) {
  const blank = TEX.white1 || (TEX.white1 = canvasTex(2, 2, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 2, 2); }, true, false)), col = h => ({ value: new THREE.Color(h) }), c3 = team.c3 || '#ffffff', seed = team.id.length * 7 + team.id.charCodeAt(1);
  const U = share || { uLivery: { value: carLivery(team, num) }, uC1: col(team.c1), uC2: col(team.c2), uC3: col(c3), uRing: col(lumOf(team.c1) > lumOf(team.c2) ? team.c1 : team.c2), uPat: { value: Math.max(0, PATTERNS.indexOf(team.pattern || 'sweep')) }, uSeed: { value: seed % 5 - 2 }, uPod: col(num && team.drivers && team.drivers[1].num === num ? '#d8e600' : '#0a0a0b'),
    uTyre: col((COMPOUNDS[compound] || COMPOUNDS.M).color), uTread: { value: 0 }, uHelm: col(num % 2 ? team.c2 : c3), uHelm2: col(num % 2 ? c3 : team.c1), uSuit: col(team.c1), uMarks: { value: tyreMarks() }, uRainL: { value: 0 }, uBrake: { value: 0 }, uSpin: { value: 0 }, uWetC: SURFACE.wet, uDash: { value: blank }, uFace: { value: wheelFace() }, uMirror: { value: blank }, uMirK: { value: 0 }, uPillar: { value: 1 }, uDashBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1 }), matte = team.finish === 'matte';
  m.userData.u = U; const S = STRIP, tv = (1 - 2 * LV.side) / 2;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { uMatte: { value: matte ? 1 : 0 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pbr; attribute vec3 aux; varying vec3 vPbr; varying vec3 vAux; varying vec2 vUvC; varying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr; vAux = aux; vUvC = uv; vOP = position; vON = normal;');
    const F = [
      ['#include <common>', `#include <common>
varying vec3 vPbr; varying vec3 vAux; varying vec2 vUvC; varying vec3 vOP; varying vec3 vON;
uniform sampler2D uLivery, uMarks, uDash, uFace, uMirror; uniform vec3 uTyre, uHelm, uHelm2, uSuit, uC1, uC2, uC3, uRing, uPod; uniform vec4 uDashBox; uniform float uRainL, uBrake, uSpin, uWetC, uMatte, uSeed, uTread, uMirK, uPillar; uniform int uPat;
${SHAPES}`],
      ['#include <color_fragment>', `#include <color_fragment>
int kind = int(vAux.x + 0.5), zone = int(vAux.z + 0.5); float rgh = vPbr.x, coatK = vPbr.z, metalK = vPbr.y, carAo = vAux.y, groove = 0.0; vec3 P = vOP, an = abs(vON);
if (kind == 1) {
  vec2 uvS = vec2(P.x > 0.0 ? (${LV.z} - P.z) : (P.z + ${LV.z}), P.x > 0.0 ? 1.0 - (1.0 - P.y) * ${LV.side} : ${1 - LV.side} - (1.0 - P.y) * ${LV.side}), uvT = vec2(P.z + ${LV.z}, (1.0 + clamp(P.x / ${LV.top}, -1.0, 1.0)) * ${tv}); uvS.x /= ${2 * LV.z}; uvT.x /= ${2 * LV.z};
  vec4 dS = texture2D(uLivery, uvS), dT = texture2D(uLivery, uvT), dec = vec4(0.0); float bare = 0.0; rgh = 0.3;
  if (zone == 0) {
    if (P.y > 0.52 && inside3(vec2(P.x / ${COCKPIT.w}, (P.z - ${COCKPIT.z}) / ${COCKPIT.l})) < 0.0) discard;
    if (P.z > 0.37 && P.z < 0.44 && inside3(vec2((abs(P.x) - ${INLET.x}) / ${INLET.w}, (P.y - ${INLET.y}) / ${INLET.h})) < 0.0) discard;
    if (P.z > -0.235 && P.z < -0.18 && inside3(vec2(P.x / ${SCOOP.w}, (P.y - ${SCOOP.y}) / ${SCOOP.h})) < 0.0) discard;
  }
  if (zone == 0 || zone == 6) { diffuseColor.rgb = livery(P, bare); if (zone == 6) bare = 0.0; dec = an.x > an.y * 0.42 ? dS : dT; if (an.z > 0.8) dec.a = 0.0; }
  else {
    diffuseColor.rgb = zone == 1 ? uC1 : zone == 3 ? uC3 : uC2;
    if (zone == 4) { diffuseColor.rgb = mix(uC2, uC1, edge(P.z + 2.2 + (P.y - 0.62) * 0.8)); bare = edge(0.6 - 0.35 * (P.z + 2.2) - P.y); }
    else if (zone == 5) bare = edge(0.5 - P.z - abs(P.x) * 1.6) * edge(P.z + 0.14) * step(0.12, abs(P.x));
    if (vUvC.x > -0.5) { float s = floor(vUvC.x * 0.5 + 0.001), u = vUvC.x - 2.0 * s; vec2 q = vec2((mix(${S.z0}, ${S.z1}, u) + ${LV.z}) / ${2 * LV.z}, (1.0 + (s < 0.5 ? 1.0 : -1.0) * mix(s < 0.5 ? ${S.x0} : ${S.x1}, s < 0.5 ? ${S.x1} : ${S.x0}, vUvC.y) / ${LV.top}) * ${tv}); dec = texture2D(uLivery, q); if (u < 0.0 || u > 1.0 || vUvC.y < 0.0 || vUvC.y > 1.0) dec.a = 0.0; }
  }
  if (bare > 0.0) { float t = twill(an.y > 0.7 ? P.zx : P.zy); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022 + 0.022 * t), bare); rgh = mix(rgh, 0.36 + 0.16 * t, bare); coatK = mix(coatK, 0.4, bare); }
  diffuseColor.rgb = mix(diffuseColor.rgb, dec.rgb, dec.a);
  if (uMatte > 0.5) { coatK *= 0.12; rgh = max(rgh, 0.5); }
} else if (kind == 2) { float t = twill(an.y > 0.7 ? P.zx : an.x > 0.7 ? P.zy : P.xy); diffuseColor.rgb = vec3(0.02 + 0.022 * t); rgh = vPbr.x - 0.06 + 0.16 * t; if (zone == 5) { if (uPillar < 0.5) discard; coatK = 0.6; } }
else if (kind == 4) {
  vec3 h = (P - vec3(${HELM.map(v => v.toFixed(3)).join(', ')})) / vec3(0.122, 0.124, 0.148); float az = atan(h.x, h.z), v = 1.05 - abs(az) * 0.12, up = h.y;
  diffuseColor.rgb = mix(uHelm, uHelm2, edge(up - 0.62 + 0.25 * h.z)); diffuseColor.rgb = mix(diffuseColor.rgb, uC3, edge(0.06 - abs(up - 0.5 + 0.25 * h.z))); diffuseColor.rgb = mix(diffuseColor.rgb, uHelm2, edge(-0.42 - up));
  float vis = edge(0.36 - up - 0.05 * az * az) * edge(up + 0.24 - 0.03 * az * az) * edge(1.28 - abs(az)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.011, 0.015), vis); diffuseColor.rgb = mix(diffuseColor.rgb, uC1, vis * edge(up - 0.23 + 0.05 * az * az)); rgh = mix(0.25, 0.06, vis);
} else if (kind == 8) { diffuseColor.rgb = zone == 1 ? uC2 * 0.6 + 0.01 : zone == 2 ? vec3(0.05) : zone == 3 ? uC2 * 0.8 + 0.01 : uSuit; float wv = sin(P.x * 2400.0) * sin((P.y + P.z) * 2400.0); diffuseColor.rgb *= 1.0 + 0.18 * wv * (1.0 - smoothstep(0.3, 1.2, fwidth(P.x + P.y + P.z) * 2400.0)); }
else if (kind == 10) diffuseColor.rgb = texture2D(uFace, vec2(0.5 - P.x / ${(2 * FACE.x).toFixed(4)}, (P.y - ${FACE.y0.toFixed(4)}) / ${(FACE.y1 - FACE.y0).toFixed(4)})).rgb;
else if (kind == 9) {
  float r = length(P.yz), a = atan(P.y, P.z), slot = edge(0.3 - abs(fract(a * 1.5915) - 0.5)) * edge(r - 0.085) * edge(0.158 - r); slot = mix(slot, 0.6 * edge(r - 0.085) * edge(0.158 - r), uSpin);
  diffuseColor.rgb = mix(vec3(0.03), vec3(0.004), slot); rgh = 0.35 + slot * 0.4; coatK *= 1.0 - slot; float ringK = edge(0.0085 - abs(r - 0.188)); diffuseColor.rgb = mix(diffuseColor.rgb, uRing, ringK); diffuseColor.rgb = mix(diffuseColor.rgb, uRing, edge(0.004 - abs(r - 0.076)));
} else if (kind == 3) {
  float r = length(P.yz), v = (r - 0.25) / 0.088, ax = abs(P.x), a = atan(P.y, P.z * sign(P.x)) / 6.28318, wall = smoothstep(0.35, 0.62, an.x);
  if (r < 0.341) {
    vec3 mk = texture2D(uMarks, vec2(a, v)).rgb, av = vec3(v > 0.8 && v < 0.9 || v > 0.14 && v < 0.22 ? 0.68 : v > 0.22 && v < 0.78 ? 0.05 : 0.0, v > 0.3 && v < 0.7 ? 0.03 : 0.0, 0.0);
    mk = mix(mk, av, uSpin) * wall * step(0.0, v) * step(v, 1.0); diffuseColor.rgb = mix(mix(diffuseColor.rgb, uTyre * 0.85, mk.r), vec3(0.75), mk.g); rgh = 0.6 + 0.1 * sin(r * 1400.0);
  } else {
    float s = a * 2.26, n = sin(P.x * 90.0) * sin(P.x * 37.0) + 0.5 * sin(P.x * 311.0); diffuseColor.rgb *= 1.25 + 0.22 * n; rgh = 0.78 + 0.06 * n;                              // scrubbed tread
    if (uTread > 0.5) {
      float w = uTread > 1.5 ? 0.17 : 0.11, g1 = abs(fract((s + ax * 0.9) / 0.0754) - 0.5), chan = max(edge(0.006 - abs(ax - 0.028)), edge(0.005 - abs(ax - 0.085)));
      groove = max(mix(edge(w - g1), w * 2.0, uSpin * 0.85), chan * step(1.5, uTread) + chan * 0.7); diffuseColor.rgb *= 1.0 - 0.85 * groove; rgh = mix(rgh, 0.95, groove);
    }
  }
} else if (zone == 7) diffuseColor.rgb = uPod;`],
      ['#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (kind == 8 && zone != 1) { float f = zone == 0 ? 1.0 : 0.35; vec3 b = vec3(sin(P.z * 95.0 + sin(P.x * 60.0) * 1.6 + P.y * 40.0), sin(P.y * 80.0 + sin(P.z * 70.0) * 1.8), sin(P.x * 90.0 + P.z * 55.0)); normal = normalize(normal + f * 0.2 * (viewMatrix * vec4(b, 0.0)).xyz); }`],      // creases in the cloth
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(rgh, rgh * (kind == 3 ? 0.5 : 0.6), uWetC);'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * metalK;'],
      ['#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (kind == 6) { vec2 q = fract(P.xy / 0.0145) - 0.5; float led = smoothstep(0.5, 0.2, length(q)), far = smoothstep(0.3, 0.9, fwidth(P.y) / 0.0145); diffuseColor.rgb = vec3(0.05, 0.004, 0.004); totalEmissiveRadiance += mix(vec3(2.6, 0.03, 0.02) + vec3(16.0, 1.2, 0.6) * led, vec3(9.0, 0.35, 0.2), far) * uRainL; }
else if (kind == 7) { diffuseColor.rgb = vec3(0.004); totalEmissiveRadiance += texture2D(uDash, vec2(1.0 - (vOP.x - uDashBox.x) * uDashBox.z, (vOP.y - uDashBox.y) * uDashBox.w)).rgb * 0.7; }
else if (kind == 11 && uMirK > 0.5) { diffuseColor.rgb = vec3(0.0); metalnessFactor = 0.0; totalEmissiveRadiance += texture2D(uMirror, vec2(0.5 + sign(P.x) * clamp((abs(P.x) - 0.471) / 0.148, 0.0, 1.0) * 0.5, 0.18 + (P.y - 0.716) / 0.038 * 0.64)).rgb * 0.85; }
else if (kind == 5) { float r = length(vOP.yz); totalEmissiveRadiance += vec3(5.0, 0.9, 0.08) * uBrake * smoothstep(0.21, 0.12, r); }`],
      ['#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * coatK;') + '\nif (kind == 2 || kind == 3) { material.specularColor *= 0.6; material.specularF90 = 0.5; }'],
      ['#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= carAo; reflectedLight.indirectSpecular *= mix(carAo, 1.0, 0.2); clearcoatSpecularIndirect *= mix(carAo, 1.0, 0.3);'],
    ];
    for (const [a, b] of F) sh.fragmentShader = sh.fragmentShader.replace(a, b);
  };
  m.customProgramCacheKey = () => 'carpaint3';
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
    box(-1.9, 1.5, 0, 0.5); box(-1.1, 0.75, 0, 0.7); box(2.3, 2.7, 0, 0.84); g.fillStyle = '#000'; for (const k of [-1, 1]) { box(1.62, 2.12, k * 0.81, 0.13); box(-1.78, -1.28, k * 0.7625, 0.17); }
  }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.045; return m;
}
function createGlbCar(team, driver, compound) {
  const root = new THREE.Group(); root.rotation.order = 'YZX';
  const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.position.x = GLB_SHIFT; root.add(inner);   // model +Z forward -> our +X
  const L1 = CARGLB.lods.lod1, mid = carPaint(team, driver ? driver.num : 0, 'lod1', compound), near = CARGLB.lods.lod0 ? carPaint(team, 0, 'lod0', compound, mid.userData.u) : null;
  const swap = [];
  const mesh = (geoOf, cast) => { const m = new THREE.Mesh(geoOf('lod1'), mid); m.castShadow = cast; m.receiveShadow = true; swap.push([m, geoOf]); return m; };
  const body = mesh(l => glbGeo(l, 'body'), true); inner.add(body);
  const fw = ['wingL', 'wingR'].map((p, k) => { const grp = new THREE.Group(); grp.add(mesh(l => glbGeo(l, p), true)); grp.userData.droop = { axis: 'z', ang: k ? 0.13 : -0.13 }; inner.add(grp); return grp; });
  const bodyLow = new THREE.Mesh(glbGeo('lod2', 'all', true), mid); bodyLow.visible = false; inner.add(bodyLow);
  const rf = new THREE.Group(); L1.pivots.flap.decompose(rf.position, rf.quaternion, rf.scale); rf.add(mesh(l => glbGeo(l, 'flap'), true)); inner.add(rf);
  const wheels = [], pivots = [];
  for (const n of GLB_WHEELS) {
    const piv = new THREE.Group(), base = new THREE.Group(); L1.pivots[n].decompose(base.position, base.quaternion, base.scale);
    piv.position.copy(base.position); base.position.set(0, 0, 0);
    const w = mesh(l => glbGeo(l, n), true); base.add(w); piv.add(base); inner.add(piv); wheels.push(w); pivots.push(piv);
  }
  let steer = null; if (L1.pivots.steer) { const sb = new THREE.Group(); L1.pivots.steer.decompose(sb.position, sb.quaternion, sb.scale); steer = mesh(l => glbGeo(l, 'steer'), false); sb.add(steer); rf.userData.steer = sb; inner.add(sb); }
  const arms = steer ? [1, -1].map(s => { const A = { s, hint: new THREE.Vector3(s * 0.75, -1, -0.1), U: mesh(l => glbGeo(l, 'armU'), false), F: mesh(l => glbGeo(l, 'armF'), false) }; inner.add(A.U, A.F); return A; }) : [];
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: 0x330000 })); light.position.set(-2.36, 0.5, 0); light.visible = false; root.add(light);
  const shadow = contactShadow(); root.add(shadow);
  return { root, body, bodyLow, rf, ff: new THREE.Group(), fw, fwSt: [0, 0], wheels, pivots, light, shadow, steer, arms, wstat: new THREE.Object3D(), compound, lod: -1, glb: true, mats: near ? [mid, near] : [mid], u: mid.userData.u, swap, detail: 'lod1' };
}
// finest geometry only for the cars right in front of the camera
function carDetail(v, dist) {
  if (v.mats.length < 2) return; const want = v.detail === 'lod0' ? (dist < 26 ? 'lod0' : 'lod1') : dist < 21 ? 'lod0' : 'lod1'; if (want === v.detail) return;
  v.detail = want; for (const [m, geoOf] of v.swap) { m.geometry = geoOf(want); m.material = v.mats[want === 'lod0' ? 1 : 0]; }
}
// per-frame state of the car's surfaces: compound colour, wheel speed, brake heat, rain light
function carSurfaces(v, c, dt, lightOn, steer) {
  const u = v.u; if (v.markC !== c.compound) { v.markC = c.compound; u.uTread.value = c.compound === 'W' ? 2 : COMPOUNDS[c.compound] && COMPOUNDS[c.compound].wet ? 1 : 0; u.uTyre.value.set((COMPOUNDS[c.compound] || COMPOUNDS.M).color); }
  u.uSpin.value = clamp((c.v - 6) / 14, 0, 1); u.uRainL.value = lightOn ? 1 : 0.02;
  const brk = c.ctl ? c.ctl.brk || 0 : c.brk || 0, hot = brk > 0.3 && c.v > 25 ? 1 : 0; v.brakeT = (v.brakeT || 0) + ((hot ? 1 : 0) - (v.brakeT || 0)) * Math.min(1, dt * (hot ? 2.2 : 0.7)); u.uBrake.value = v.brakeT * v.brakeT;
  if (v.steer && v.steer.visible) { const turn = -clamp(steer * 6, -2.3, 2.3); v.steer.rotation.z = turn; poseArms(v, turn); }
  const k = R3.views.findIndex(w => w.car === c && w.mode === 3), own = k >= 0, pic = own && R3.mirror && R3.mirror.rts[k]; if (own) carDash(v, c, dt, k);
  u.uMirK.value = pic && SETTINGS.mirror !== false && !STATE.replay ? 1 : 0; if (pic) u.uMirror.value = pic.texture; u.uPillar.value = own && SETTINGS.pillar === false ? 0 : 1;
}
function disposeGlbCar(v) { v.u.uLivery.value.dispose(); for (const m of v.mats) m.dispose(); }
