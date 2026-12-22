// =====================================================================================
//  8. RENDERING — physically based Three.js scene generated from the compiled track.
//     Convention: physics runs in a 2D math plane (x, y) + height h; three.js = (x, h, -y).
//     A car's local +X is forward, +Y up, +Z its right-hand side.
// =====================================================================================
const QUALITY = {
  low:    { pr: 1.0, shadows: 0,    post: false, msaa: 0, trees: 0.35, fog: [350, 2400], fence: false, crowd: 0.5 },
  medium: { pr: 1.0, shadows: 1024, post: false, msaa: 0, trees: 0.7,  fog: [450, 3200], fence: true,  crowd: 0.8 },
  high:   { pr: 1.25, shadows: 2048, post: true,  msaa: 4, trees: 1.0,  fog: [550, 4200], fence: true,  crowd: 1.0 },
  ultra:  { pr: 2.0, shadows: 4096, post: true,  msaa: 4, trees: 1.4,  fog: [650, 5200], fence: true,  crowd: 1.0 },
};
const R3 = { renderer: null, scene: null, world: null, cars: [], line: null, lights: [], tvCams: [], views: [], shake: 0, composer: null, fx: null, mode: 'race' };

function initRenderer(quality) {
  const q = QUALITY[quality] || QUALITY.high;
  const canvas = document.getElementById('gl');
  const r = new THREE.WebGLRenderer({ canvas, antialias: q.msaa > 0 || !q.post, powerPreference: 'high-performance' });   // canvas MSAA: daylight frames skip the post chain
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
  r.setSize(window.innerWidth, window.innerHeight, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = q.shadows > 0; r.shadowMap.type = THREE.PCFSoftShadowMap;
  R3.renderer = r; R3.quality = quality; R3.q = q;
  R3.scene = new THREE.Scene();
  R3.hemi = new THREE.HemisphereLight(0xdfeeff, 0x4c5a40, 0.55);
  R3.sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  R3.sun.castShadow = q.shadows > 0;
  if (q.shadows) {
    R3.sun.shadow.mapSize.set(q.shadows, q.shadows);
    const c = R3.sun.shadow.camera; c.left = -70; c.right = 70; c.top = 70; c.bottom = -70; c.near = 10; c.far = 900;
    R3.sun.shadow.bias = -0.0004; R3.sun.shadow.normalBias = 0.04;
  }
  R3.scene.add(R3.hemi, R3.sun, R3.sun.target);
  R3.pmrem = new THREE.PMREMGenerator(r);
  R3.views = [makeView()];
  if (q.post) setupComposer();
  window.addEventListener('resize', onResize);
  initShowroom();
}
function makeView() { return { cam: new THREE.PerspectiveCamera(60, 1, 0.05, 12000), rect: [0, 0, 1, 1], car: null, mode: 0, yaw: 0, pos: new THREE.Vector3(), orbit: 0, intro: 0 }; }
function onResize() {
  const r = R3.renderer, w = window.innerWidth, h = window.innerHeight;
  r.setSize(w, h, false);
  if (R3.composer) R3.composer.setPixelRatio(r.getPixelRatio());
  for (const v of R3.views) { v.cam.aspect = (w * v.rect[2]) / (h * v.rect[3]); v.cam.updateProjectionMatrix(); }
  if (R3.composer) { R3.composer.setSize(w, h); }
  if (R3.show) { R3.show.cam.aspect = w / h; R3.show.cam.updateProjectionMatrix(); }
}
function setupComposer() {
  const r = R3.renderer, w = window.innerWidth, h = window.innerHeight;
  const rt = new THREE.WebGLRenderTarget(w * r.getPixelRatio(), h * r.getPixelRatio(), { type: THREE.HalfFloatType, samples: R3.q.msaa });
  const comp = new EffectComposer(r, rt);
  R3.renderPass = new RenderPass(R3.scene, R3.views[0].cam);
  comp.addPass(R3.renderPass);
  R3.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.28, 0.55, 0.9);
  { const ss = R3.bloom.setSize.bind(R3.bloom); R3.bloom.setSize = (bw, bh) => ss(Math.max(1, Math.round(bw / 2)), Math.max(1, Math.round(bh / 2))); }   // glow at half resolution: a quarter of the cost
  comp.addPass(R3.bloom);
  R3.mblur = new ShaderPass(MBLUR_SHADER); R3.mblur.enabled = false; comp.addPass(R3.mblur);
  comp.addPass(new OutputPass());
  R3.composer = comp;
  comp.setPixelRatio(r.getPixelRatio()); comp.setSize(w, h);     // the passed target was pre-multiplied: re-size once so bloom isn't rendered at pr² resolution
}
// Dynamic resolution: keeps the frame rate up on integrated GPUs by trading pixel density (never above the preset).
function adaptResolution(dt) {
  const P = R3.perf || (R3.perf = { avg: 1 / 60, t: 0, good: 0, block: 0, lastUp: -1e9, clock: 0 });
  if (!(dt > 0) || dt > 0.1 || document.hidden) { P.t = 0; return; }     // background tabs / hitches say nothing about the GPU
  P.clock += dt; P.avg += (dt - P.avg) * 0.05; P.t += dt;
  P.good = P.avg < 1 / 57 ? P.good + dt : 0;
  if (P.t < 2) return;
  const maxPr = Math.min(window.devicePixelRatio || 1, R3.q.pr), r = R3.renderer, cur = r.getPixelRatio();
  let next = cur;
  if (P.probe && P.clock - P.probe.t > 3) {                  // did the last drop help? if not, the GPU is not the bottleneck
    if (P.avg > P.probe.avg * 0.92) { next = P.probe.pr; P.noGain = true; } P.probe = null;
  } else if (!P.noGain && P.avg > 1 / 50 && cur > 0.77) { next = Math.max(0.75, cur - 0.1); P.probe = { t: P.clock, avg: P.avg, pr: cur }; if (P.clock - P.lastUp < 15) P.block = P.clock + 90; }
  else if (P.good > 8 && cur < maxPr && P.clock > P.block) { next = Math.min(maxPr, cur + 0.05); P.lastUp = P.clock; P.good = 0; }
  if (Math.abs(next - cur) > 0.001) { r.setPixelRatio(next); onResize(); P.t = 0; }
}
function setViews(n) {
  while (R3.views.length < n) R3.views.push(makeView());
  R3.views.length = n;
  if (n === 1) R3.views[0].rect = [0, 0, 1, 1];
  else { R3.views[0].rect = [0, 0.5, 1, 0.5]; R3.views[1].rect = [0, 0, 1, 0.5]; }
  onResize();
}

// ---------------- procedural textures ----------------
function canvasTex(w, h, draw, repeat, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h, c);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function noiseData(n, octaves, seed) {
  const a = new Float32Array(n * n); let s = seed || 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let o = 0; o < octaves; o++) {
    const g = 4 << o, amp = 1 / (1 << o), grid = []; for (let i = 0; i < (g + 1) * (g + 1); i++) grid.push(rnd());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / n * g, fy = y / n * g, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const G = (i, j) => grid[(j % g) * (g + 1) + (i % g)], sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      a[y * n + x] += amp * lerp(lerp(G(ix, iy), G(ix + 1, iy), sx), lerp(G(ix, iy + 1), G(ix + 1, iy + 1), sx), sy);
    }
  }
  let mn = 1e9, mx = -1e9; for (const v of a) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - mn) / (mx - mn);
  return a;
}
function texFromField(n, f, colorFn, repeat = true, srgb = true) {
  return canvasTex(n, n, (g) => { const img = g.createImageData(n, n); for (let i = 0; i < n * n; i++) { const c = colorFn(f[i], i); img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = c[3] ?? 255; } g.putImageData(img, 0, 0); }, repeat, srgb);
}
function normalFromField(n, f, strength) {
  return canvasTex(n, n, (g) => {
    const img = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const h = (i, j) => f[((j + n) % n) * n + ((i + n) % n)];
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), k = (y * n + x) * 4;
      img.data[k] = (-dx / l * 0.5 + 0.5) * 255; img.data[k + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, true, false);
}
const TEX = {};
function makeTextures() {
  if (TEX.asphalt) return;
  const n = 512;
  const grit = noiseData(n, 6, 11); for (let i = 0; i < grit.length; i++) grit[i] = grit[i] * 0.55 + Math.random() * 0.45;
  TEX.asphalt = texFromField(n, grit, v => { const c = 78 + v * 60; return [c, c, c + 3]; });
  TEX.asphaltN = normalFromField(n, grit, 2.2);
  const g2 = noiseData(256, 5, 23);
  TEX.grass = canvasTex(512, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = g2[(y % 256) * 256 + (x % 256)], stripe = (Math.floor(y / 128) % 2) ? 1.0 : 0.88, k = (y * w + x) * 4, r = Math.random() * 0.12;
      img.data[k] = (70 + v * 40) * stripe * (0.94 + r); img.data[k + 1] = (122 + v * 50) * stripe * (0.94 + r); img.data[k + 2] = (52 + v * 25) * stripe; img.data[k + 3] = 255; }
    g.putImageData(img, 0, 0);
  }, true);
  const gv = noiseData(256, 4, 31); for (let i = 0; i < gv.length; i++) gv[i] = gv[i] * 0.3 + Math.random() * 0.7;
  TEX.gravel = texFromField(256, gv, v => [170 + v * 60, 150 + v * 55, 110 + v * 45]);
  TEX.gravelN = normalFromField(256, gv, 3.5);
  TEX.sand = texFromField(256, g2, v => [205 + v * 30, 178 + v * 28, 130 + v * 25]);
  TEX.concrete = texFromField(256, gv, v => [150 + v * 30, 150 + v * 30, 154 + v * 30]);
  TEX.kerb = canvasTex(16, 128, (g, w, h) => { g.fillStyle = '#c9171e'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h / 2); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h / 2 - 3, w, 3); }, true);
  TEX.runoff = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#5b5e66'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f6fd6'; g.fillRect(0, 0, w, h * 0.12); g.fillStyle = '#c9171e'; g.fillRect(0, h * 0.5, w, h * 0.12); }, true);
  TEX.tecpro = canvasTex(256, 64, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#1d4fb0' : '#d62b2b'; g.fillRect(i * 32, 0, 32, h); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(i * 32 + 2, 4, 28, 6); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(i * 32, 0, 2, h); } }, true);
  TEX.armco = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#9aa1a8'; g.fillRect(0, 0, w, h); for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 12 + k * 16, w, 3); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 20 + k * 16, w, 3); } g.fillStyle = '#3a3f46'; g.fillRect(0, 0, 4, h); }, true);
  TEX.wall = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#d7d9dc'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9171e'; g.fillRect(0, 0, w, 10); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 0, 2, h); }, true);
  TEX.fence = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(200,205,210,0.9)'; g.lineWidth = 2; for (let i = -64; i < 128; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } g.fillStyle = '#555b62'; g.fillRect(0, 0, 4, h); g.fillRect(0, 0, w, 3); }, true);
  TEX.checker = canvasTex(64, 16, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#eee'; g.fillRect(x * 4, y * 4, 4, 4); } }, true);
  TEX.crowd = canvasTex(256, 128, (g, w, h) => {                 // rows of spectators: shirts (team colours + muted) and heads
    g.fillStyle = '#2a2d33'; g.fillRect(0, 0, w, h);
    const shirts = ['#c8102e', '#1e3f8a', '#e8e8e8', '#f2c200', '#2b7a3e', '#ff7a00', '#5a5f69', '#7a1f2b', '#9fb4c8', '#1d1f24', '#d9d0c1', '#3c6e9e'], skin = ['#f1c9a5', '#d9a77c', '#a86f4c', '#6e4a33'];
    for (let row = 0; row < 8; row++) { const y0 = row * 16; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y0 + 14, w, 2);
      for (let x = 1; x < w; x += 4 + (Math.random() * 1.5 | 0)) { if (Math.random() < 0.08) continue; const yj = y0 + 4 + Math.random() * 2;
        g.fillStyle = shirts[(Math.random() * shirts.length) | 0]; g.fillRect(x, yj + 3, 3, 6);
        g.fillStyle = skin[(Math.random() * skin.length) | 0]; g.beginPath(); g.arc(x + 1.5, yj + 1.6, 1.4, 0, 6.283); g.fill(); } }
  }, true);
  TEX.blob = canvasTex(64, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.setTransform(1, 0, 0, 2, 0, 0); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TEX.dot = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TEX.glass = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#1b2733'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,170,210,.35)'; g.fillRect(0, 0, w, 6); g.fillStyle = '#0d1218'; g.fillRect(0, 0, 3, h); }, true);
}
// ---------------- photographic assets (Poly Haven, CC0) ----------------
// Progressive enhancement: the procedural textures above are used until (or if) these load.
const PH_URL = 'https://dl.polyhaven.org/file/ph-assets/';
const PHOTO = { tex: {}, sky: {}, loading: {} };
const PHOTO_TEX = {                       // key: [asset, map, colour?]
  asphalt: ['asphalt_04', 'diff', true], asphaltN: ['asphalt_04', 'nor_gl', false], asphaltR: ['asphalt_04', 'rough', false],
  grass: ['aerial_grass_rock', 'diff', true], sand: ['aerial_beach_01', 'diff', true],
  gravel: ['gravel_floor', 'diff', true], gravelN: ['gravel_floor', 'nor_gl', false], concrete: ['concrete_floor_worn_001', 'diff', true],
};
const PHOTO_SKY = { clear: 'kloofendal_48d_partly_cloudy_puresky', overcast: 'kloofendal_overcast_puresky', night: 'qwantani_night_puresky' };
function photoEnabled() { return R3.quality !== 'low' && typeof SETTINGS !== 'undefined' && SETTINGS.photo !== false; }
function loadPhotoTex(key) {
  if (PHOTO.tex[key] || PHOTO.loading[key] || !photoEnabled()) return;
  const [a, m, srgb] = PHOTO_TEX[key];
  PHOTO.loading[key] = true;
  new THREE.TextureLoader().setCrossOrigin('anonymous').load(`${PH_URL}Textures/jpg/1k/${a}/${a}_${m}_1k.jpg`, t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, R3.renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    PHOTO.tex[key] = t; applyPhotoMaterials();
  }, undefined, () => { PHOTO.loading[key] = 'failed'; });
}
// material slot -> which photo maps it wants (the map is cloned so each slot keeps its own repeat)
function photoSlot(mat, maps, rep, tint) { (R3.photoSlots || (R3.photoSlots = [])).push({ mat, maps, rep, tint }); for (const k of Object.values(maps)) loadPhotoTex(k); }
function applyPhotoMaterials() {
  for (const s of R3.photoSlots || []) {
    let changed = false;
    for (const [slot, key] of Object.entries(s.maps)) {
      const t = PHOTO.tex[key]; if (!t || s.mat['_ph_' + slot] === key) continue;
      const c = t.clone(); c.needsUpdate = true; c.repeat.set(s.rep[0], s.rep[1]);
      s.mat[slot] = c; s.mat['_ph_' + slot] = key; changed = true;
      if (slot === 'roughnessMap') s.mat.roughness = s.mat.userData.wet ? 0.42 : 1.0;
      if (slot === 'map' && s.tint !== undefined) s.mat.color.setHex(s.tint);
    }
    if (changed) s.mat.needsUpdate = true;
  }
}
function loadSky(kind, onReady) {
  if (!photoEnabled()) return;
  if (PHOTO.sky[kind]) { onReady(PHOTO.sky[kind]); return; }
  if (PHOTO.loading['sky' + kind]) { (PHOTO.loading['sky' + kind].cbs).push(onReady); return; }
  const job = PHOTO.loading['sky' + kind] = { cbs: [onReady] };
  new RGBELoader().setDataType(THREE.HalfFloatType).load(`${PH_URL}HDRIs/hdr/2k/${PHOTO_SKY[kind]}_2k.hdr`, tex => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    // brightest texel = sun direction; mean of the horizon band = fog colour
    const { data, width: W, height: H } = tex.image, f = THREE.DataUtils.fromHalfFloat;
    let best = -1, bx = 0, by = 0; const hz = [0, 0, 0]; let hn = 0;
    for (let y = 0; y < H * 0.5; y += 2) for (let x = 0; x < W; x += 2) {
      const k = (y * W + x) * 4, l = f(data[k]) * 0.2126 + f(data[k + 1]) * 0.7152 + f(data[k + 2]) * 0.0722;
      if (l > best) { best = l; bx = x; by = y; }
    }
    for (let y = Math.floor(H * 0.47); y < H * 0.5; y++) for (let x = 0; x < W; x += 4) { const k = (y * W + x) * 4; hz[0] += f(data[k]); hz[1] += f(data[k + 1]); hz[2] += f(data[k + 2]); hn++; }
    const u = (bx + 0.5) / W, v = 1 - (by + 0.5) / H, ang = (u - 0.5) * Math.PI * 2, lat = (v - 0.5) * Math.PI;
    const sky = { tex, sunDir: new THREE.Vector3(Math.cos(ang) * Math.cos(lat), Math.sin(lat), Math.sin(ang) * Math.cos(lat)).normalize(),
      horizon: new THREE.Color(hz[0] / hn, hz[1] / hn, hz[2] / hn), env: R3.pmrem.fromEquirectangular(tex) };
    PHOTO.sky[kind] = sky; for (const cb of job.cbs) cb(sky);
  }, undefined, () => { PHOTO.loading['sky' + kind] = null; });
}
// Preload at boot and wait for it before building a session, so photos never pop in (and recompile shaders) mid-race
function skyKindFor(def, weather) { return def.env && def.env.night ? 'night' : ['overcast', 'light', 'heavy', 'changing'].includes(weather) ? 'overcast' : 'clear'; }
function preloadPhoto(kinds) { if (!photoEnabled()) return; for (const k of Object.keys(PHOTO_TEX)) loadPhotoTex(k); for (const k of kinds) loadSky(k, () => {}); }
function photoWait(kind, timeout) {
  if (!photoEnabled()) return Promise.resolve();
  preloadPhoto([kind]);
  const done = () => Object.keys(PHOTO_TEX).every(k => PHOTO.tex[k] || PHOTO.loading[k] === 'failed') && (PHOTO.sky[kind] || PHOTO.loading['sky' + kind] === null);
  return new Promise(res => { const t0 = performance.now(); (function poll() { if (done() || performance.now() - t0 > timeout) res(); else setTimeout(poll, 100); })(); });
}
async function precompileScene() {
  const r = R3.renderer; if (!r || !r.compileAsync) return;
  try { await r.compileAsync(R3.scene, R3.views[0].cam); } catch (e) {}
  renderViews();                                                  // first frame: post-processing passes compile here
}
function textTex(text, bg, fg, w = 512, h = 96, font = '900 64px "Barlow Condensed", system-ui, sans-serif') {
  return canvasTex(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2); });
}

// ---------------- generic geometry ----------------
const _col = new THREE.Color();
class Kit {                                     // collects coloured, PBR-tagged geometry into one mesh
  constructor() { this.P = []; this.N = []; this.C = []; this.M = []; this.U = []; }
  add(geo, color, pbr = [0.5, 0, 1], m, uvMode) {
    let g = geo.index ? geo.toNonIndexed() : geo; if (m) g = g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv ? g.attributes.uv.array : null;
    const cnt = p.length / 3; _col.set(color);
    for (let i = 0; i < cnt; i++) {
      this.P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); this.N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      this.C.push(_col.r, _col.g, _col.b); this.M.push(pbr[0], pbr[1], pbr[2]);
      if (uvMode === 'keep' && uv) this.U.push(uv[i * 2], uv[i * 2 + 1]); else this.U.push(0.996, 0.004);
    }
    return this;
  }
  box(x0, x1, y0, y1, z0, z1, color, pbr) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, color, pbr); }
  tube(pts, r, color, pbr, seg = 24) { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); return this.add(new THREE.TubeGeometry(c, seg, r, 8, false), color, pbr); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.M, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); g.computeBoundingSphere();
    return g;
  }
}
// Loft through superellipse cross-sections {x, w, h, y, z, n}; smooth (Catmull-Rom) along x. UVs: u along, v around.
function loft(secs, opt = {}) {
  const around = opt.around || 32, rings = opt.rings || 60, pos = [], uv = [], idx = [];
  const key = ['x', 'w', 'h', 'y', 'z', 'n'], at = (t) => {
    const f = t * (secs.length - 1), i = Math.min(secs.length - 2, Math.floor(f)), u = f - i, o = {};
    const P0 = secs[Math.max(0, i - 1)], P1 = secs[i], P2 = secs[i + 1], P3 = secs[Math.min(secs.length - 1, i + 2)];
    for (const k of key) { const a = P0[k] ?? 0, b = P1[k] ?? 0, c = P2[k] ?? 0, d = P3[k] ?? 0; o[k] = 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u); }
    o.n = o.n || 3; return o;
  };
  const x0 = secs[0].x, x1 = secs[secs.length - 1].x;
  for (let r = 0; r <= rings; r++) {
    const s = at(r / rings);
    for (let a = 0; a <= around; a++) {
      const th = -Math.PI / 2 + a / around * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th), e = 2 / s.n;
      const z = (s.z || 0) + s.w / 2 * Math.sign(c) * Math.pow(Math.abs(c), e), y = s.y + s.h / 2 * Math.sign(sn) * Math.pow(Math.abs(sn), e);
      pos.push(s.x, y, z);
      const u = (s.x - x0) / (x1 - x0), v = a / around;
      uv.push(opt.uRange ? opt.uRange[0] + u * (opt.uRange[1] - opt.uRange[0]) : u, opt.vRange ? opt.vRange[0] + v * (opt.vRange[1] - opt.vRange[0]) : v);
    }
  }
  const R = around + 1;
  for (let r = 0; r < rings; r++) for (let a = 0; a < around; a++) { const i = r * R + a; idx.push(i, i + R, i + 1, i + 1, i + R, i + R + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function extrudeXY(points, depth, z0) {          // 2D outline in the car's x-y plane, extruded along z
  const sh = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, z0); return g;
}
function extrudeXZ(points, thick, y0) {          // outline in x-z (plan view), extruded along y
  const sh = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return g;
}
const airfoil = (x0, x1, y, t, camber) => { const c = x1 - x0, pts = []; for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push([x1 - u * c, y + camber * Math.sin(Math.PI * u) + t * 0.5 * Math.sin(Math.PI * Math.pow(u, 0.7))]); } for (let i = 8; i >= 0; i--) { const u = i / 8; pts.push([x1 - u * c, y + camber * Math.sin(Math.PI * u) - t * 0.25 * Math.sin(Math.PI * u)]); } return pts; };

// ---------------- materials ----------------
function pbrMaterial(opts) {                    // per-vertex roughness / metalness / clearcoat via a 'pbr' attribute
  const m = new THREE.MeshPhysicalMaterial(Object.assign({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 }, opts));
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pbr;\nvarying vec3 vPbr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPbr;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vPbr.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vPbr.y;')
      .replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * vPbr.z;'));
  };
  m.customProgramCacheKey = () => 'pbrv';
  return m;
}
const PAINT = [0.42, 0.25, 1], MATTE = [0.62, 0.05, 0.25], CARBON = [0.38, 0.35, 0.7], RUBBER = [0.92, 0, 0], METAL = [0.3, 0.95, 0.3], DARK = [0.6, 0.1, 0.2], VISOR = [0.08, 0.6, 1];

// ---------------- livery texture (patterns, numbers, fictional sponsors) ----------------
// Atlas 1024x1024: top half = body loft (u: tail->nose, v around: right side y=384, top 256, left 128),
// bottom half = sidepods (right outer y=896, top 768, left 640). Left-side art is mirrored so it reads correctly.
const SPONSORS = ['VOLTRA', 'NORDLICHT', 'CIRRUS', 'HALDEN', 'AURUM', 'PIXELWAVE', 'SOLACE', 'TERRAGRIP', 'KESTREL', 'ORBIT', 'MERIDIAN BANK', 'LUMA'];
function liveryTexture(team, num) {
  return canvasTex(1024, 1024, (g) => {
    const c1 = team.c1, c2 = team.c2, c3 = team.c3 || '#ffffff', pat = team.pattern || 'sweep';
    const side = (cy, mirrorAbout, fn) => { fn(cy); g.save(); g.translate(0, 2 * mirrorAbout); g.scale(1, -1); fn(cy); g.restore(); };
    g.fillStyle = c1; g.fillRect(0, 0, 1024, 1024);
    // body patterns (drawn for the right side, mirrored for the left)
    const bodyPat = () => {
      g.fillStyle = c2;
      if (pat === 'sweep') { g.beginPath(); g.moveTo(0, 330); g.lineTo(430, 360); g.lineTo(1024, 300); g.lineTo(1024, 520); g.lineTo(0, 520); g.fill(); g.fillStyle = c3; g.beginPath(); g.moveTo(0, 322); g.lineTo(430, 352); g.lineTo(1024, 292); g.lineTo(1024, 300); g.lineTo(430, 360); g.lineTo(0, 330); g.fill(); }
      else if (pat === 'split') { g.fillRect(0, 408, 1024, 112); g.fillStyle = c3; g.fillRect(0, 400, 1024, 8); }
      else if (pat === 'arrow') { g.beginPath(); g.moveTo(0, 300); g.lineTo(620, 384); g.lineTo(0, 470); g.fill(); g.fillStyle = c3; g.fillRect(620, 380, 404, 6); }
      else if (pat === 'fade') { const gr = g.createLinearGradient(0, 0, 1024, 0); gr.addColorStop(0, c2); gr.addColorStop(0.6, c2 + '00'); g.fillStyle = gr; g.fillRect(0, 256, 1024, 264); }
      else if (pat === 'stripes') { for (let k = 0; k < 3; k++) { g.fillStyle = k === 1 ? c3 : c2; g.fillRect(0, 300 + k * 26, 1024, 14); } }
    };
    side(0, 256, bodyPat);
    // spine stripe along the top + nose tip
    g.fillStyle = c2; g.fillRect(0, 248, 1024, 16); g.fillStyle = c3; g.fillRect(0, 254, 1024, 4);
    g.fillStyle = c2; g.fillRect(930, 0, 94, 512);
    // engine cover number + sponsor on both sides
    const txt = (s, x, y, size, col, weight = 900) => { g.font = `${weight} ${size}px "Barlow Condensed", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
    const both = (s, x, y, size, col, top = 256) => { txt(s, x, y, size, col); g.save(); g.translate(x, 2 * top - y); g.scale(-1, -1); txt(s, 0, 0, size, col); g.restore(); };
    both(String(num), 300, 372, 92, '#ffffff'); g.lineWidth = 3;
    both(SPONSORS[(team.id.length * 3) % SPONSORS.length], 690, 390, 46, c3);
    // nose: number on top, read from the front
    g.save(); g.translate(870, 256); g.rotate(Math.PI / 2); txt(String(num), 0, 0, 70, '#ffffff'); g.restore();
    // sidepods
    g.fillStyle = c1; g.fillRect(0, 512, 980, 512);
    side(0, 768, () => { g.fillStyle = c2; g.beginPath(); g.moveTo(0, 860); g.lineTo(980, 930); g.lineTo(980, 1024); g.lineTo(0, 1024); g.fill(); g.fillStyle = c3; g.fillRect(0, 852, 980, 6); });
    const sp = SPONSORS[(team.id.charCodeAt(0) + 5) % SPONSORS.length];
    txt(sp, 560, 900, 62, '#ffffff'); g.save(); g.translate(560, 636); g.scale(-1, -1); txt(sp, 0, 0, 62, '#ffffff'); g.restore();
    g.fillStyle = '#ffffff'; g.fillRect(1008, 1008, 16, 16);   // white texel for unpainted parts
  }, false);
}

// ---------------- car model ----------------
const CAR_GEO = {}, CAR_MAT = {};
const BODY_SECS = [
  { x: -2.06, w: 0.18, h: 0.22, y: 0.33, n: 3 }, { x: -1.78, w: 0.30, h: 0.34, y: 0.36, n: 3 }, { x: -1.32, w: 0.44, h: 0.50, y: 0.42, n: 3.2 },
  { x: -0.82, w: 0.56, h: 0.72, y: 0.50, n: 3.2 }, { x: -0.46, w: 0.62, h: 0.88, y: 0.55, n: 3.2 }, { x: -0.18, w: 0.72, h: 0.60, y: 0.43, n: 3.6 },
  { x: 0.35, w: 0.74, h: 0.50, y: 0.38, n: 4 }, { x: 0.92, w: 0.60, h: 0.42, y: 0.37, n: 3.8 }, { x: 1.48, w: 0.44, h: 0.34, y: 0.33, n: 3.4 },
  { x: 2.02, w: 0.31, h: 0.25, y: 0.29, n: 3 }, { x: 2.52, w: 0.21, h: 0.17, y: 0.25, n: 2.8 }, { x: 2.86, w: 0.13, h: 0.11, y: 0.21, n: 2.5 }, { x: 2.98, w: 0.05, h: 0.05, y: 0.2, n: 2.2 }];
const POD_SECS = [{ x: -1.48, w: 0.08, h: 0.12, y: 0.22, z: 0.30 }, { x: -1.02, w: 0.24, h: 0.26, y: 0.27, z: 0.42 }, { x: -0.40, w: 0.40, h: 0.40, y: 0.32, z: 0.55 }, { x: 0.25, w: 0.44, h: 0.44, y: 0.35, z: 0.62 }, { x: 0.60, w: 0.40, h: 0.42, y: 0.36, z: 0.63 }];
function carBody(team, second, num, low) {
  const key = team.id + (second ? 2 : 1) + (low ? 'L' : ''); if (CAR_GEO[key]) return CAR_GEO[key];
  const K = new Kit(), c1 = team.c1, c2 = team.c2, cb = '#141518', paint = team.finish === 'matte' ? MATTE : PAINT;
  K.add(loft(BODY_SECS, { rings: low ? 26 : 72, around: low ? 16 : 36, vRange: [0.5, 1.0] }), '#ffffff', paint, null, 'keep');
  for (const s of [1, -1]) {
    const pod = loft(POD_SECS.map(p => Object.assign({}, p, { z: p.z * s })), { rings: low ? 14 : 40, around: low ? 10 : 28, uRange: [0, 0.955], vRange: [0, 0.5] });
    K.add(pod, '#ffffff', paint, null, 'keep');
    K.add(new THREE.CircleGeometry(0.19, 20).scale(1, 1.05, 1), '#08090b', DARK, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0.605, 0.36, 0.63 * s));   // inlet
    K.tube([[0.52, 0.56, 0.36 * s], [0.56, 0.66, 0.48 * s]], 0.012, cb, CARBON, 4);                                                           // mirror stalk
    K.box(0.50, 0.60, 0.63, 0.70, 0.44 * s - 0.08, 0.44 * s + 0.08, c1, paint);                                                                 // mirror
    // suspension (front & rear), brake ducts
    for (const [ax, yl, yh] of [[REGS.wheelbase * 0.55, 0.26, 0.40], [-REGS.wheelbase * 0.45, 0.24, 0.40]]) {
      const zc = 0.22 * s, zw = 0.66 * s;
      K.tube([[ax + 0.25, yl, zc], [ax, yl + 0.02, zw]], 0.016, cb, CARBON, 3); K.tube([[ax - 0.25, yl, zc], [ax, yl + 0.02, zw]], 0.016, cb, CARBON, 3);
      K.tube([[ax + 0.25, yh, zc], [ax, yh, zw]], 0.016, cb, CARBON, 3); K.tube([[ax - 0.25, yh, zc], [ax, yh, zw]], 0.016, cb, CARBON, 3);
      K.add(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 12), cb, CARBON, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(ax, 0.36, 0.55 * s));
    }
    // floor edge, front wing endplates, rear wing endplates
    K.add(extrudeXY([[2.36, 0.05], [2.95, 0.05], [2.98, 0.14], [2.82, 0.30], [2.50, 0.31], [2.36, 0.20]], 0.016, s > 0 ? 0.94 : -0.956), c2, paint);
    K.add(extrudeXY([[-2.40, 0.40], [-1.98, 0.40], [-1.96, 0.70], [-2.05, 0.99], [-2.40, 0.99]], 0.02, s > 0 ? 0.47 : -0.49), c2, paint);
  }
  K.add(extrudeXZ([[1.36, -0.32], [0.92, -0.82], [-1.92, -0.84], [-2.12, -0.60], [-2.12, 0.60], [-1.92, 0.84], [0.92, 0.82], [1.36, 0.32]], 0.03, 0.03), cb, CARBON); // floor
  K.add(loft([{ x: -2.32, w: 1.2, h: 0.26, y: 0.17 }, { x: -2.05, w: 1.36, h: 0.12, y: 0.10 }, { x: -1.8, w: 1.4, h: 0.04, y: 0.06 }], { rings: 6, around: 12 }), cb, CARBON);   // diffuser
  K.add(extrudeXY(airfoil(2.38, 2.96, 0.07, 0.035, 0.012), 1.88, -0.94), cb, CARBON);                       // front wing main plane
  K.add(extrudeXY(airfoil(-2.38, -2.04, 0.78, 0.05, 0.02), 0.94, -0.47), cb, CARBON);                      // rear wing main plane
  K.add(extrudeXY(airfoil(-2.24, -1.96, 0.34, 0.03, 0.008), 0.9, -0.45), cb, CARBON);                       // beam wing
  K.tube([[-1.55, 0.86, 0], [-1.85, 0.98, 0], [-2.15, 0.90, 0]], 0.03, cb, CARBON, 8);                      // swan-neck pylon
  K.tube([[2.55, 0.20, 0.07], [2.62, 0.12, 0.16]], 0.016, cb, CARBON, 3); K.tube([[2.55, 0.20, -0.07], [2.62, 0.12, -0.16]], 0.016, cb, CARBON, 3);
  // cockpit, halo, airbox, camera, helmet, roll hoop
  K.add(new THREE.SphereGeometry(0.31, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.35, 0.22, 0.95), '#07080a', DARK, new THREE.Matrix4().makeTranslation(0.22, 0.56, 0));
  K.tube([[-0.26, 0.64, -0.28], [0.04, 0.76, -0.32], [0.33, 0.775, -0.17], [0.42, 0.775, 0], [0.33, 0.775, 0.17], [0.04, 0.76, 0.32], [-0.26, 0.64, 0.28]], 0.024, second ? c2 : cb, second ? paint : CARBON, 30);
  K.tube([[0.42, 0.775, 0], [0.5, 0.70, 0], [0.56, 0.58, 0]], 0.022, cb, CARBON, 6);
  K.add(new THREE.CircleGeometry(0.11, 16).scale(1, 0.7, 1), '#050506', DARK, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-0.34, 0.90, 0)); // airbox
  K.box(-0.62, -0.44, 1.0, 1.06, -0.05, 0.05, second ? '#f2cf00' : '#111111', PAINT);                       // T-cam (teammates differ)
  K.add(new THREE.SphereGeometry(0.125, 18, 12), second ? c2 : '#f4f4f4', PAINT, new THREE.Matrix4().makeTranslation(0.06, 0.70, 0));  // helmet
  K.add(new THREE.SphereGeometry(0.128, 18, 8, -0.9, 1.8, 1.15, 0.5), '#0a0f18', VISOR, new THREE.Matrix4().makeTranslation(0.06, 0.70, 0)); // visor
  {                                                                                                           // steering wheel: plate, grips, display, shift lights
    const W0 = new THREE.Matrix4().makeRotationZ(0.42).setPosition(0.43, 0.615, 0);
    K.add(new THREE.BoxGeometry(0.026, 0.12, 0.25), '#1c1e22', CARBON, W0);
    for (const zz of [-0.135, 0.135]) K.add(new THREE.CylinderGeometry(0.028, 0.028, 0.13, 10), '#101112', RUBBER, new THREE.Matrix4().makeTranslation(0, 0, zz).premultiply(W0));
    K.add(new THREE.BoxGeometry(0.004, 0.05, 0.095), '#0d2a3a', VISOR, new THREE.Matrix4().makeTranslation(-0.015, 0.01, 0).premultiply(W0));
    K.add(new THREE.BoxGeometry(0.004, 0.012, 0.16), '#3fd16b', VISOR, new THREE.Matrix4().makeTranslation(-0.015, 0.052, 0).premultiply(W0));
    for (const zz of [-0.07, 0.07]) K.add(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8), zz > 0 ? '#e8b400' : '#d23030', PAINT, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-0.016, -0.035, zz).premultiply(W0));
  }
  return (CAR_GEO[key] = K.build());
}
function wheelGeo(front, compound, low) {
  const key = 'w' + (front ? 'f' : 'r') + compound + (low ? 'L' : ''); if (CAR_GEO[key]) return CAR_GEO[key];
  if (low) {                                                       // distant wheels: tyre, sidewall stripe and rim only
    const w = front ? 0.28 : 0.37, R = REGS.wheelRadius, K = new Kit(), rot = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    K.add(new THREE.CylinderGeometry(R, R, w, 14, 1, false), '#17181a', RUBBER, rot);
    for (const zz of [-w / 2 - 0.004, w / 2 + 0.004]) K.add(new THREE.RingGeometry(0.29, 0.32, 14), COMPOUNDS[compound].color, [0.6, 0, 0], new THREE.Matrix4().makeTranslation(0, 0, zz));
    return (CAR_GEO[key] = K.build());
  }
  const w = front ? 0.28 : 0.37, R = REGS.wheelRadius, K = new Kit(), cc = COMPOUNDS[compound].color;
  const prof = [[0.232, -w / 2], [0.30, -w / 2 - 0.004], [0.335, -w / 2 + 0.006], [0.355, -w / 2 + 0.035], [R, -w / 2 + 0.07], [R, w / 2 - 0.07], [0.355, w / 2 - 0.035], [0.335, w / 2 - 0.006], [0.30, w / 2 + 0.004], [0.232, w / 2]];
  const rot = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  K.add(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 36), '#17181a', RUBBER, rot);
  for (const zz of [-w / 2 - 0.006, w / 2 + 0.006]) K.add(new THREE.RingGeometry(0.296, 0.318, 36), cc, [0.6, 0, 0], new THREE.Matrix4().makeTranslation(0, 0, zz));
  K.add(new THREE.CylinderGeometry(0.234, 0.234, w * 0.96, 24, 1, true), '#2b2d31', METAL, rot);
  const face = w / 2 - 0.02;
  K.add(new THREE.CircleGeometry(0.234, 24), '#1c1d20', METAL, new THREE.Matrix4().makeTranslation(0, 0, face));
  for (let k = 0; k < 10; k++) { const m = new THREE.Matrix4().makeRotationZ(k / 10 * Math.PI * 2).setPosition(0, 0, face + 0.012); m.multiply(new THREE.Matrix4().makeTranslation(0, 0.12, 0)); K.add(new THREE.BoxGeometry(0.028, 0.22, 0.02), '#5b5f66', METAL, m); }
  K.add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 10), cc, METAL, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, face + 0.03));
  return (CAR_GEO[key] = K.build());
}
// all four wheels in one geometry (mid-distance level of detail: one draw call instead of four)
function wheelSetGeo(compound) {
  const key = 'wsL' + compound; if (CAR_GEO[key]) return CAR_GEO[key];
  const a = REGS.wheelbase * 0.55, b = REGS.wheelbase * 0.45, wp = [[a, 0.79], [a, -0.79], [-b, 0.765], [-b, -0.765]], parts = [];
  for (let i = 0; i < 4; i++) {
    const g = wheelGeo(i < 2, compound, true).clone(), m = new THREE.Matrix4().makeTranslation(wp[i][0], REGS.wheelRadius, -wp[i][1]);
    if (wp[i][1] > 0) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    g.applyMatrix4(m); parts.push(g);
  }
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'pbr', 'uv']) {
    const size = parts[0].attributes[name].itemSize, arr = new Float32Array(parts.reduce((s, g) => s + g.attributes[name].array.length, 0));
    let o = 0; for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  return (CAR_GEO[key] = out);
}
function carMaterial(team, num) {
  if (CAR_MAT[team.id]) return CAR_MAT[team.id];
  const m = pbrMaterial({ map: liveryTexture(team, num) }); m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = 8; m.side = THREE.DoubleSide;
  return (CAR_MAT[team.id] = m);
}
const WHEEL_MAT = () => R3.wheelMat || (R3.wheelMat = pbrMaterial({ clearcoat: 0 }));
// ---------------- photoreal car model: "Open-Wheel Formula Car" by tevy (CC0), loaded at runtime ----------------
// The glTF (meshopt + KTX2) is merged into a few vertex-coloured meshes per car (body, rear flap, 4 wheels) so 22 cars
// stay cheap to draw, and the paint materials are re-coloured per team. If the download fails the procedural car stays.
const GLB_URL = 'https://tevy.dev/models/formula-car/v1/';
const CARGLB = { lods: {}, loading: false, ready: false, failed: false, team: {} };
const GLB_SHIFT = 0.17;                                   // model axle midpoint -> our centre of gravity reference
function loadCarModels() {
  if (CARGLB.loading || SETTINGS.carModel === false || R3.quality === 'low') return;
  CARGLB.loading = true;
  try {
    const ktx2 = new KTX2Loader().setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/').detectSupport(R3.renderer);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
    let left = 2;
    for (const l of ['lod1', 'lod2']) loader.load(GLB_URL + l + '.glb', g => {
      try { CARGLB.lods[l] = prepareGlb(g.scene); } catch (e) { CARGLB.failed = true; console.warn('car model', e); }
      if (--left === 0 && !CARGLB.failed) { CARGLB.ready = true; ktx2.dispose(); if (STATE.mode === 'menu') menuShowCar(); }
    }, undefined, () => { CARGLB.failed = true; });
  } catch (e) { CARGLB.failed = true; }
}
const GLB_ROLE = n => /^paint_primary|^suit/.test(n) ? 1 : /^paint_secondary/.test(n) ? 2 : /^paint_accent/.test(n) ? 3 : /^helmet/.test(n) ? 4 : 0;
function prepareGlb(scene) {
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName('formula-car') || scene, inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const partOf = o => { for (let p = o; p && p !== root; p = p.parent) { if (/^wheel_(FL|FR|RL|RR)$/.test(p.name)) return p.name; if (p.name === 'drs_flap') return 'flap'; } return 'body'; };
  const parts = {}, pivots = {}, helmet = new THREE.Box3();
  for (const n of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'drs_flap']) { const o = root.getObjectByName(n); if (o) pivots[n === 'drs_flap' ? 'flap' : n] = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); }
  const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), c = new THREE.Color();
  root.traverse(o => {
    if (!o.isMesh) return;
    const part = partOf(o), base = part === 'body' ? inv : new THREE.Matrix4().copy(pivots[part]).invert().multiply(inv);
    m.multiplyMatrices(base, o.matrixWorld); nm.getNormalMatrix(m);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), mat = o.material;
    const role = GLB_ROLE(mat.name || ''), carbon = /carbon|wheel_cover/.test(mat.name || '');
    c.copy(mat.color || c.set(0xffffff)); if (carbon) c.setRGB(0.018, 0.019, 0.021);
    const rough = mat.roughness ?? 0.5, metal = mat.metalness ?? 0, coat = mat.clearcoat ?? (role ? 1 : 0);
    const T = parts[part] || (parts[part] = { pos: [], nor: [], col: [], pbr: [], role: [] });
    for (let i = 0; i < P.count; i++) {
      v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m); T.pos.push(v.x, v.y, v.z);
      if (role === 4) helmet.expandByPoint(v);
      if (N) { v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize(); T.nor.push(v.x, v.y, v.z); } else T.nor.push(0, 1, 0);
      T.col.push(c.r, c.g, c.b); T.pbr.push(rough, metal, coat); T.role.push(role);
    }
  });
  for (const k in parts) { const T = parts[k]; T.pos = new Float32Array(T.pos); T.nor = new Float32Array(T.nor); T.col = new Float32Array(T.col); T.pbr = new Float32Array(T.pbr); T.role = Uint8Array.from(T.role); }
  return { parts, pivots, helmet };
}
// one BufferGeometry per (lod, part, team): base colours with the team's paint swapped in
function glbGeo(lod, part, team, merged) {
  const key = lod + part + team.id + (merged ? 'M' : ''); if (CARGLB.team[key]) return CARGLB.team[key];
  const L = CARGLB.lods[lod], tc = [null, new THREE.Color(team.c1), new THREE.Color(team.c2), new THREE.Color(team.c3 || '#ffffff'), new THREE.Color(team.c2)];
  const src = merged ? Object.keys(L.parts) : [part];
  let n = 0; for (const p of src) n += L.parts[p].pos.length;
  const pos = new Float32Array(n), nor = new Float32Array(n), col = new Float32Array(n), pbr = new Float32Array(n), uv = new Float32Array(n / 3 * 2).fill(0.5);
  let o = 0; const v = new THREE.Vector3();
  for (const p of src) {
    const T = L.parts[p], mm = p === 'body' || !merged ? null : L.pivots[p];
    for (let i = 0; i < T.pos.length; i += 3) {
      v.set(T.pos[i], T.pos[i + 1], T.pos[i + 2]); if (mm) v.applyMatrix4(mm);
      pos[o + i] = v.x; pos[o + i + 1] = v.y; pos[o + i + 2] = v.z;
      nor[o + i] = T.nor[i]; nor[o + i + 1] = T.nor[i + 1]; nor[o + i + 2] = T.nor[i + 2];
      const r = T.role[i / 3], cc = r ? tc[r] : null;
      col[o + i] = cc ? cc.r : T.col[i]; col[o + i + 1] = cc ? cc.g : T.col[i + 1]; col[o + i + 2] = cc ? cc.b : T.col[i + 2];
      pbr[o + i] = T.pbr[i]; pbr[o + i + 1] = T.pbr[i + 1]; pbr[o + i + 2] = T.pbr[i + 2];
    }
    o += T.pos.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('pbr', new THREE.BufferAttribute(pbr, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return (CARGLB.team[key] = g);
}
const GLB_MAT = () => R3.glbMat || (R3.glbMat = pbrMaterial({}));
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
function createGlbCar(team, compound) {
  const root = new THREE.Group(); root.rotation.order = 'YZX';
  const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.position.x = GLB_SHIFT; root.add(inner);   // model +Z forward -> our +X
  const L1 = CARGLB.lods.lod1, mat = GLB_MAT();
  const fl = new THREE.Vector3().setFromMatrixPosition(L1.pivots.wheel_FL), ls = Math.sign(fl.x) || 1;   // model: +z forward, x toward the car's left (ls)
  const [bodyG, wLG, wRG] = splitWing(glbGeo('lod1', 'body', team), (x, y, z) => z > fl.z + 0.45 && y < 0.42 && Math.abs(x) > 0.28 ? (x * ls > 0 ? 1 : 2) : 0);
  const body = new THREE.Mesh(bodyG, mat); body.castShadow = true; body.receiveShadow = true; inner.add(body);
  const fw = [wLG, wRG].map((g, k) => { const grp = new THREE.Group(), m = new THREE.Mesh(g, mat); m.castShadow = true; grp.add(m); grp.userData.droop = { axis: 'z', ang: -0.13 * (k ? -ls : ls) }; inner.add(grp); return grp; });
  const bodyLow = new THREE.Mesh(glbGeo('lod2', 'all', team, true), mat); bodyLow.visible = false; inner.add(bodyLow);
  const rf = new THREE.Group(); L1.pivots.flap.decompose(rf.position, rf.quaternion, rf.scale); rf.add(new THREE.Mesh(glbGeo('lod1', 'flap', team), mat)); inner.add(rf);
  const wheels = [], pivots = [];
  for (const n of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) {
    const piv = new THREE.Group(), base = new THREE.Group(); L1.pivots[n].decompose(base.position, base.quaternion, base.scale);
    piv.position.copy(base.position); base.position.set(0, 0, 0);
    const w = new THREE.Mesh(glbGeo('lod1', n, team), mat); w.castShadow = true; base.add(w); piv.add(base); inner.add(piv);
    wheels.push(w); pivots.push(piv);
  }
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: 0x330000 })); light.position.set(-2.36, 0.5, 0); root.add(light);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.3), new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, opacity: 0.55 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; root.add(shadow);
  return { root, body, bodyLow, rf, ff: new THREE.Group(), fw, fwSt: [0, 0], wheels, pivots, light, shadow, wstat: new THREE.Object3D(), compound, lod: -1, glb: true };
}

function createCarModel(team, driver, compound, opts = {}) {
  if (CARGLB.ready && !opts.procedural && SETTINGS.carModel !== false) return createGlbCar(team, compound);
  const root = new THREE.Group(); root.rotation.order = 'YZX';
  const second = driver && team.drivers && driver === team.drivers[1];
  const fax = REGS.wheelbase * 0.55, bmat = carMaterial(team, driver ? driver.num : 1);       // kit: +x forward, z toward the car's right
  const [bodyG, wLG, wRG] = splitWing(carBody(team, second || opts.second, driver ? driver.num : 1), (x, y, z) => x > fax + 0.45 && y < 0.4 && Math.abs(z) > 0.28 ? (z < 0 ? 1 : 2) : 0);
  const body = new THREE.Mesh(bodyG, bmat);
  body.castShadow = true; body.receiveShadow = true; root.add(body);
  const fw = [wLG, wRG].map((g, k) => { const grp = new THREE.Group(), m = new THREE.Mesh(g, bmat); m.castShadow = true; grp.add(m); grp.userData.droop = { axis: 'x', ang: k ? 0.13 : -0.13 }; root.add(grp); return grp; });
  const flapMat = pbrMaterial({});
  const fk = new Kit(); fk.add(extrudeXY(airfoil(-0.24, 0, 0, 0.04, 0.012), 0.94, -0.47), team.c2, PAINT);
  const rf = new THREE.Group(); rf.position.set(-2.08, 0.88, 0); const rfm = new THREE.Mesh(fk.build(), flapMat); rf.add(rfm); root.add(rf);
  const ff = new THREE.Group(); ff.position.set(2.34, 0.12, 0); root.add(ff);
  const ffs = [[-0.89, -0.28], [-0.28, 0.28], [0.28, 0.89]].map(([z0, z1]) => { const fk2 = new Kit(); fk2.add(extrudeXY(airfoil(0, 0.26, 0, 0.025, 0.01), z1 - z0, z0), team.c2, PAINT); fk2.add(extrudeXY(airfoil(0.05, 0.22, 0.05, 0.02, 0.008), Math.min(z1, 0.85) - Math.max(z0, -0.85), Math.max(z0, -0.85)), '#141518', CARBON); const m = new THREE.Mesh(fk2.build(), flapMat); ff.add(m); return m; });   // flaps: left / centre / right
  const wheels = [], pivots = [], a = REGS.wheelbase * 0.55, b = REGS.wheelbase * 0.45;
  const wp = [[a, 0.79], [a, -0.79], [-b, 0.765], [-b, -0.765]];
  for (let i = 0; i < 4; i++) {
    const piv = new THREE.Group(); piv.position.set(wp[i][0], REGS.wheelRadius, -wp[i][1]);
    const wm = new THREE.Mesh(wheelGeo(i < 2, compound), WHEEL_MAT()); wm.castShadow = true;
    if (wp[i][1] > 0) wm.rotation.y = Math.PI;                                // outer face points outwards on both sides
    piv.add(wm); root.add(piv); wheels.push(wm); pivots.push(piv);
  }
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: 0x330000 }));
  light.position.set(-2.41, 0.56, 0); root.add(light);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.3), new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, opacity: 0.55 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; root.add(shadow);
  const wstat = new THREE.Mesh(wheelSetGeo(compound), WHEEL_MAT()); wstat.visible = false; root.add(wstat);
  const bodyLow = new THREE.Mesh(carBody(team, second || opts.second, driver ? driver.num : 1, true), body.material); bodyLow.visible = false; root.add(bodyLow);
  return { root, body, bodyLow, rf, ff, ffs: [ffs[0], ffs[2]], fw, fwSt: [0, 0], wheels, pivots, light, shadow, wstat, compound, lod: -1 };
}
function createCarVisual(car) {
  const m = createCarModel(car.team, car.driver, car.compound, { second: car.isHuman && car.driver === car.entry?.driver });
  if (m.glb) { const hb = CARGLB.lods.lod1.helmet, hc = hb.getCenter(new THREE.Vector3()); car.glbEye = [hb.max.z + GLB_SHIFT + 0.05, hc.y + 0.02]; } else car.glbEye = null;
  if (!car.local) for (const w of m.wheels) w.castShadow = false;       // the body shadow covers the wheels of other cars (half the shadow-pass work)
  m.car = car; R3.scene.add(m.root); return m;
}
function syncCars(W) {
  for (const v of R3.cars) { R3.scene.remove(v.root); disposeCarVisual(v); } R3.cars = W.cars.map(createCarVisual);
  if (R3.ghostVis) { R3.scene.remove(R3.ghostVis.root); disposeCarVisual(R3.ghostVis); R3.ghostVis.mat && R3.ghostVis.mat.dispose(); R3.ghostVis = null; }
  if (R3.scVis) { R3.scene.remove(R3.scVis.root); disposeCarVisual(R3.scVis); R3.scVis = null; }
}
// Marshal-post light panels, as at a Grand Prix: red when the race is stopped, yellow under a Safety Car or VSC and before a
// stopped car (the last two posts), dark otherwise. They flash together.
const _fpc = new THREE.Color();
function flagPanelHex(W, s) {
  const S = W.session; if (S.state === 'red') return 0xff1010;
  if (S.type !== 'race' || S.state !== 'race') return 0;
  return (W.sc && W.sc.state !== 'gone') || W.vsc || (W.stopped || []).some(o => { const d = fwdDist(W.T, s, o.s); return d < 520; }) ? 0xffc400 : 0;
}
function updateFlagPanels(W, now) {
  const F = R3.flagP; if (!F) return;
  const on = now % 600 < 300, hex = F.s.map(s => on && flagPanelHex(W, s) || 0x101317), key = hex.join(); if (key === F.last) return;
  F.last = key; hex.forEach((h, k) => F.m.setColorAt(k, _fpc.setHex(h))); F.m.instanceColor.needsUpdate = true;
}
// Safety Car: dark car with a yellow light bar
function updateSafetyCar(W, now) {
  const C = W.sc, show = C && C.state !== 'gone';
  if (!show) { if (R3.scVis) R3.scVis.root.visible = false; return; }
  if (!R3.scVis) {
    const team = Object.assign({}, TEAMS[0], { id: 'safetycar', name: 'SAFETY CAR', short: 'SAFETY CAR', c1: '#1b1d22', c2: '#ffd21f', c3: '#ffffff', pattern: 'sweep', finish: 'gloss' });
    const m = createCarModel(team, null, 'M');
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 1.2), new THREE.MeshBasicMaterial({ color: 0xffa000, toneMapped: false })); bar.position.set(-0.2, 1.02, 0); m.root.add(bar); m.bar = bar;
    R3.scene.add(m.root); R3.scVis = m;
  }
  const T = W.T, g = R3.scVis; sampleTrack(T, C.s, _scs);
  g.root.visible = true; g.root.position.set(_scs.x + _scs.nx * (C.d || 0), _scs.h, -(_scs.y + _scs.ny * (C.d || 0)));
  g.root.rotation.set(0, Math.atan2(_scs.ty, _scs.tx), Math.atan(_scs.slope || 0));
  if (!STATE.paused) g.wheels.forEach((w, i) => { w.rotation[g.glb ? 'x' : 'z'] += (i % 2 ? -1 : 1) * (C.v || 0) / 0.36 / 60; });
  g.bar.material.color.setHex((now % 500) < 250 ? 0xffa000 : 0x442200);
}
const _scs = {};
// Time-trial ghost: your best lap replayed as a translucent car
function ghostVisual(team) {
  const m = createCarModel(team, team.drivers[1], 'S');
  m.mat = new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.3, depthWrite: false });
  m.root.traverse(o => { if (o.isMesh) { o.material = m.mat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 4; } });
  R3.scene.add(m.root); m.root.visible = false; return m;
}
function updateGhost(W) {
  const G = W.ghost, P = W.players[0];
  const show = G && P && W.session.type === 'practice' && W.players.length === 1 && P.timing && !P.pitState && SETTINGS.ghost !== false;
  if (!show) { if (R3.ghostVis) R3.ghostVis.root.visible = false; return; }
  if (!R3.ghostVis) R3.ghostVis = ghostVisual(P.team);
  const t = W.time - P.lapStart + (STATE.acc || 0), S = G.s;
  if (t > G.t || S.length < 2) { R3.ghostVis.root.visible = false; return; }
  let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m][0] <= t) lo = m; else hi = m; }
  const a = S[lo], b = S[hi], u = clamp((t - a[0]) / Math.max(1e-3, b[0] - a[0]), 0, 1);
  const x = lerp(a[1], b[1], u), y = lerp(a[2], b[2], u), h = lerp(a[3], b[3], u), g = R3.ghostVis;
  g.root.visible = true; g.root.position.set(x, h, -y); g.root.rotation.set(lerp(a[6], b[6], u), _lerpA(a[4], b[4], u), lerp(a[5], b[5], u));
  const near = Math.hypot(x - P.pose.x, y - P.pose.y);
  g.mat.opacity = near < 6 ? 0.1 : 0.3;                       // fade when it is right on top of you
}
const _lerpA = (a, b, t) => a + _wrapA(b - a) * t;
function updateCarVisuals(alpha, now) {
  for (const v of R3.cars) {
    const c = v.car, a = c.prev, b = c.pose;
    v.root.visible = !c.hidden && !(c.retired && !c.local && !c.brokenDown);
    if (!v.root.visible) continue;
    const x = lerp(a.x, b.x, alpha), y = lerp(a.y, b.y, alpha), h = lerp(a.h, b.h, alpha);
    v.root.position.set(x, h, -y);
    if (c.pitVis) v.root.position.y += c.pitVis.lift * 0.07;              // on the jacks
    // level of detail: full car near the camera, one-call wheel set at mid range, body only far away
    let d2 = 1e12; for (const view of R3.views) { const p = view.cam.position, dx = p.x - x, dz = p.z + y; d2 = Math.min(d2, dx * dx + dz * dz); }
    const dd = Math.sqrt(d2), cur = v.lod;                  // switch up at 50/285 m, down at 60/315 m: no flicker on the boundary
    const lod = cur === 0 ? (dd < 60 ? 0 : dd < 300 ? 1 : 2) : cur === 1 ? (dd < 50 ? 0 : dd < 315 ? 1 : 2) : cur === 2 ? (dd < 50 ? 0 : dd < 285 ? 1 : 2) : dd < 55 ? 0 : dd < 300 ? 1 : 2;
    if (lod !== v.lod && v.wstat) {
      v.lod = lod;
      v.rf.visible = v.ff.visible = v.light.visible = lod === 0;
      if (v.fw) for (let k = 0; k < 2; k++) v.fw[k].visible = lod === 0 && v.fwSt[k] < 2;
      for (const p of v.pivots) p.visible = lod === 0;
      v.wstat.visible = lod === 1;
      if (v.bodyLow) { v.body.visible = lod === 0; v.bodyLow.visible = lod > 0; }
      v.body.castShadow = lod === 0;
    }
    { const st = R3.sun.target.position; v.shadow.visible = v.lod > 0 || !R3.q.shadows || Math.hypot(st.x - x, st.z + y) > 60; }   // the sun shadow covers only the area round player 1
    if (c.pitVis || v.pv) { for (let i = 0; i < 4; i++) v.pivots[i].visible = v.lod === 0 && !(c.pitVis && c.pitVis.off[i]); v.pv = !!c.pitVis; }   // wheel off the car during the change
    if (v.fw) for (let k = 0; k < 2; k++) {                       // front wing damage: a section hangs off and drags, then breaks away
      const wd = c.wingD ? c.wingD[k] : 0, st = wd >= 0.7 ? 2 : wd >= 0.3 ? 1 : 0;
      if (st !== v.fwSt[k]) {
        v.fwSt[k] = st; const g = v.fw[k], dr = g.userData.droop;
        g.visible = st < 2 && v.lod === 0; g.rotation.set(0, 0, 0); g.position.set(0, 0, 0);
        if (st === 1) { g.rotation[dr.axis] = dr.ang; g.position.y = -0.015; }
        if (v.ffs) v.ffs[k].visible = st < 2;
      }
      v.fw[k].visible = st < 2 && v.lod === 0;
    }
    if (c.flat || v.flatOn) {                                       // puncture: the tyre is flat on the rim
      for (let i = 0; i < 4; i++) { const f = c.flat && c.flat[i]; v.pivots[i].scale.y = f ? 0.84 : 1; }
      v.flatOn = !!c.flat;
    }
    v.root.rotation.set(lerp(a.roll, b.roll, alpha), _lerpA(a.yaw, b.yaw, alpha), lerp(a.pitch, b.pitch, alpha));
    const steer = lerp(a.steer, b.steer, alpha);
    v.pivots[0].rotation.y = steer; v.pivots[1].rotation.y = steer;
    const spinOf = i => c.ctl && !c.pitState ? c.wAng[i < 2 ? i : 2] : lerp(a.spin, b.spin, alpha);
    if (v.glb) { for (let i = 0; i < 4; i++) v.wheels[i].rotation.x = (i % 2 ? -1 : 1) * spinOf(i); v.rf.rotation.x = -c.aeroBlend * 0.62; }
    else { for (let i = 0; i < 4; i++) v.wheels[i].rotation.z = (i % 2 ? -1 : 1) * spinOf(i); v.rf.rotation.z = -c.aeroBlend * 0.85; v.ff.rotation.z = c.aeroBlend * 0.4; }
    if (v.compound !== c.compound && !v.glb) { v.compound = c.compound; for (let i = 0; i < 4; i++) v.wheels[i].geometry = wheelGeo(i < 2, c.compound); if (v.wstat) v.wstat.geometry = wheelSetGeo(c.compound); }
    if (v.lod > 0) continue;                                     // wheel spin, steering and flaps are invisible at a distance
    const harvesting = c.ctl ? c.harvestW > 60e3 && c.ctl.thr > 0.5 : c.harvestFlag ?? (c.thr > 0.5 && c.v * 3.6 > 300);
    v.light.material.color.setHex(((harvesting || COMPOUNDS[c.compound].wet) && (now % 250) < 125) ? 0xff2020 : 0x330000);
  }
}

// ---------------- environment ----------------
const THEME = {
  park:   { ground: 'grass', sun: [38, 140], turb: 3, ray: 1.2, hemiG: 0x55623f, hills: 0x5c7a4a },
  desert: { ground: 'sand',  sun: [32, 220], turb: 6, ray: 1.6, hemiG: 0x8a7656, hills: 0xb89a6e },
  street: { ground: 'concrete', sun: [30, 200], turb: 4, ray: 1.4, hemiG: 0x5b5d63, hills: 0x6f7480 },
  coast:  { ground: 'sand',  sun: [44, 120], turb: 2.5, ray: 1.0, hemiG: 0x6b6a50, hills: 0x7f8f6a },
};
function buildEnvironment(env) {
  const th = THEME[env.theme] || THEME.park, night = !!env.night, sc = R3.scene;
  if (R3.sky) { sc.remove(R3.sky); disposeTree(R3.sky); R3.sky = null; }
  if (R3.stars) { sc.remove(R3.stars); disposeTree(R3.stars); R3.stars = null; }
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - (night ? -12 : th.sun[0])), THREE.MathUtils.degToRad(th.sun[1]));
  let horizon;
  if (!night) {
    const sky = new Sky(); sky.scale.setScalar(20000);
    const u = sky.material.uniforms; u.turbidity.value = th.turb; u.rayleigh.value = th.ray; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82; u.sunPosition.value.copy(sunDir);
    sc.add(sky); R3.sky = sky;
    const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(1000); sky2.material.uniforms.sunPosition.value.copy(sunDir); sky2.material.uniforms.turbidity.value = th.turb; sky2.material.uniforms.rayleigh.value = th.ray; envScene.add(sky2);
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(900, 16), new THREE.MeshBasicMaterial({ color: th.hills })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -1; envScene.add(gnd);
    if (R3.envRT) R3.envRT.dispose(); R3.envRT = R3.pmrem.fromScene(envScene, 0.02); disposeTree(envScene); sc.environment = R3.envRT.texture;
    horizon = new THREE.Color(0xc9dcef).lerp(new THREE.Color(0xf3e6cf), env.theme === 'desert' ? 0.6 : 0);
    sc.background = null; R3.renderer.toneMappingExposure = 0.55;
    R3.sun.intensity = 3.0; R3.sun.color.set(0xfff0da); R3.hemi.intensity = 0.45;
  } else {
    horizon = new THREE.Color(0x0b1424); sc.background = new THREE.Color(0x03060c);
    const room = new RoomEnvironment(); if (R3.envRT) R3.envRT.dispose(); R3.envRT = R3.pmrem.fromScene(room, 0.04); room.dispose(); sc.environment = R3.envRT.texture; sc.environmentIntensity = 0.35;
    const sp = []; for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.05) v.y = -v.y + 0.05; sp.push(v.x * 9000, v.y * 9000, v.z * 9000); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    R3.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false })); sc.add(R3.stars);
    R3.renderer.toneMappingExposure = 0.95; R3.sun.intensity = 1.6; R3.sun.color.set(0xd7e4ff); R3.hemi.intensity = 0.7;
    sunDir.set(0.2, 1, 0.1).normalize();
  }
  if (!night) sc.environmentIntensity = 1.0;
  const wet = R3.weather === 'wet', grey = wet || R3.weather === 'overcast';
  if (grey && !night) {                       // overcast / rain: flat light, grey horizon, closer fog
    if (R3.sky) { const u = R3.sky.material.uniforms; u.turbidity.value = 18; u.rayleigh.value = 0.4; u.mieCoefficient.value = 0.03; }
    horizon = new THREE.Color(wet ? 0x8d949b : 0xb4bcc4);
    R3.sun.intensity = wet ? 0.9 : 1.4; R3.hemi.intensity = wet ? 1.1 : 1.0; R3.sun.color.set(0xe8eef5);
  }
  R3.sunDir = sunDir;
  R3.hemi.groundColor.set(th.hemiG);
  const q = R3.q; sc.fog = new THREE.Fog(horizon, q.fog[0] * (wet ? 0.45 : 1), q.fog[1] * (wet ? 0.5 : 1));
  R3.renderer.setClearColor(horizon);
  if (R3.bloom) { R3.bloom.strength = night ? 0.85 : 0.22; R3.bloom.threshold = night ? 0.55 : 0.92; R3.bloom.enabled = R3.quality === 'ultra'; }   // glow only on Ultra: it costs ~30% of the frame on integrated GPUs   // bloom is ~half the GPU frame on integrated graphics; daylight barely shows it
  // photographic sky (HDRI): replaces the analytic sky once downloaded
  const token = R3.envToken = (R3.envToken || 0) + 1;
  loadSky(night ? 'night' : grey ? 'overcast' : 'clear', S => {
    if (R3.envToken !== token) return;
    if (R3.sky) { sc.remove(R3.sky); disposeTree(R3.sky); R3.sky = null; }
    sc.background = S.tex; sc.environment = S.env.texture;
    if (night) {
      if (R3.stars) { sc.remove(R3.stars); disposeTree(R3.stars); R3.stars = null; }
      sc.backgroundIntensity = 0.1; sc.environmentIntensity = 0.25;
    } else {
      sc.backgroundIntensity = 1; sc.environmentIntensity = grey ? 0.9 : 0.8;
      R3.renderer.toneMappingExposure = grey ? (wet ? 0.95 : 1.05) : 0.85;
      if (!grey && S.sunDir.y > 0.2) R3.sunDir.copy(S.sunDir);
      const hc = S.horizon.clone().multiplyScalar(grey ? 1 : 0.9); hc.r = Math.min(hc.r, 1.2); hc.g = Math.min(hc.g, 1.2); hc.b = Math.min(hc.b, 1.2);
      sc.fog.color.copy(wet ? hc.multiplyScalar(0.85) : hc);
    }
  });
}

// Ribbon along the track between lateral offsets a(i) and b(i) (+ = left); `cols` lateral columns.
function strip(T, o) {
  const pos = [], col = [], uv = [], idx = [], N = T.N, step = o.step || 1, cols = o.cols || 1;
  let prev = false, vc = 0;
  for (let k = 0; k <= N; k += step) {
    const i = k % N;
    if (o.mask && !o.mask(i)) { prev = false; continue; }
    const da = o.a(i), db = o.b(i), x = T.x[i], y = T.y[i], nx = T.nx[i], ny = T.ny[i], h = T.h[i];
    const ha = o.ha ? o.ha(i) : 0, hb = o.hb ? o.hb(i) : 0;
    for (let c = 0; c <= cols; c++) {
      const t = c / cols, d = lerp(da, db, t), hh = o.hf ? o.hf(i, t) : lerp(ha, hb, t);
      pos.push(x + nx * d, h + hh - (T.bank[i] ? Math.max(-22, Math.min(22, d)) * Math.tan(T.bank[i]) : 0), -(y + ny * d));
      uv.push(o.uMeters ? d / o.uMeters : t * (o.uB || 1), k * T.ds / (o.vLen || 10));
      if (o.col) { const cc = o.col(i, t, d); col.push(cc[0], cc[1], cc[2]); }
    }
    if (prev) for (let c = 0; c < cols; c++) { const a0 = vc - (cols + 1) + c, b0 = vc + c; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    vc += cols + 1; prev = true;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (o.col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// free everything a circuit uploaded to the GPU: geometry, instance buffers, materials and the textures only it used
// (per-material clones of the shared asphalt/grass/photo textures, signs, windows, foliage...). Shared originals stay.
function disposeTree(root, keepGeo) {
  const shared = new Set([...Object.values(TEX), ...Object.values(PHOTO.tex), ...Object.values(PHOTO.sky)].filter(t => t && t.isTexture)), mats = new Set();
  root.traverse(o => {
    if (o.geometry && !(keepGeo && keepGeo(o.geometry))) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
    const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) mats.add(x);
  });
  for (const m of mats) { for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture && !shared.has(v)) v.dispose(); } m.dispose(); }
}
// a car's own small parts (brake light, ground shadow); its body, wings and wheels are cached per team and reused
function disposeCarVisual(v) {
  const drop = o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } };
  for (const o of [v.light, v.shadow, v.bar]) if (o) drop(o);
  if (!v.glb) for (const g of [v.rf, v.ff]) if (g) g.traverse(drop);
}
function buildWorld(T, profileV) {
  makeTextures();
  if (R3.world) { R3.scene.remove(R3.world); disposeTree(R3.world); }
  const G = new THREE.Group(); R3.world = G; R3.scene.add(G);
  const env = T.env, night = !!env.night, th = THEME[env.theme] || THEME.park;
  buildEnvironment(env);
  const N = T.N, inL = T.inL, inR = T.inR, q = R3.q;
  let minH = 1e9, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < N; i++) { minH = Math.min(minH, T.h[i]); minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minY = Math.min(minY, T.y[i]); maxY = Math.max(maxY, T.y[i]); }
  const groundY = minH - 1.2; R3.groundY = groundY; R3.bounds = { minX, maxX, minY, maxY };
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ side: THREE.DoubleSide }, o));
  const rep = (t, x, y) => { const c = t.clone(); c.needsUpdate = true; c.repeat.set(x, y); return c; };
  const add = (geo, mat, recv = true, cast = false) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = recv; m.castShadow = cast; G.add(m); return m; };
  const groundTex = { grass: TEX.grass, sand: TEX.sand, concrete: TEX.concrete }[th.ground];
  // ground & horizon hills / skyline
  R3.photoSlots = [];
  const photoGround = { grass: 'grass', sand: 'sand', concrete: 'concrete' }[th.ground];
  const groundMat = std({ map: rep(groundTex, 600, 600), roughness: 1, color: 0xdddddd });
  photoSlot(groundMat, { map: photoGround }, [1500, 1500], photoGround === 'grass' ? 0x8fb070 : 0xb0b0b0);
  let ground;
  if (T.pit.tunnel) {                                              // a pit-exit tunnel: its trench is cut out of the ground
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, sh = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector2(cx + a * 15000, cy + b * 15000)));
    sh.holes.push(new THREE.Path(tunnelOutline(T, T.pit.tunnel.hw - 0.1).map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = new THREE.ShapeGeometry(sh); geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) - cx) / 30000 + 0.5, (uv.getY(k) - cy) / 30000 + 0.5);
    ground = add(geo, groundMat); ground.position.y = groundY - 0.05;
  } else { ground = add(new THREE.PlaneGeometry(30000, 30000), groundMat); ground.rotation.x = -Math.PI / 2; ground.position.set((minX + maxX) / 2, groundY - 0.05, -(minY + maxY) / 2); }
  {
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rad = Math.max(maxX - minX, maxY - minY) * 0.5 + 2600, pos = [], idx = [], seg = 96;
    for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, hgt = env.theme === 'street' ? 40 + 160 * Math.abs(Math.sin(i * 7.3)) * Math.abs(Math.cos(i * 2.1)) : 60 + 140 * (0.5 + 0.5 * Math.sin(i * 0.9) * Math.cos(i * 0.37)); pos.push(cx + Math.cos(a) * rad, groundY - 2, -(cy + Math.sin(a) * rad), cx + Math.cos(a) * rad, groundY + hgt, -(cy + Math.sin(a) * rad)); if (i < seg) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setIndex(idx); hg.computeVertexNormals();
    G.add(new THREE.Mesh(hg, new THREE.MeshLambertMaterial({ color: night ? 0x0d1220 : th.hills, side: THREE.DoubleSide, fog: true })));
  }
  // road with rubbered-in racing line (vertex colour) + normal-mapped asphalt
  const roadMat = std({ map: rep(TEX.asphalt, 1, 1), normalMap: rep(TEX.asphaltN, 1, 1), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, metalness: 0.0, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, color: night ? 0x9a9a9a : 0xffffff });
  photoSlot(roadMat, { map: 'asphalt', normalMap: 'asphaltN', roughnessMap: 'asphaltR' }, [7 / 4.5, 7 / 4.5], R3.wetness > 0 ? 0x3a3a3c : night ? 0x4a4a4a : 0x5c5c5e);
  R3.roadMat = roadMat;
  if (R3.wetness > 0) { roadMat.userData.wet = true; roadMat.roughness = 0.3; roadMat.color.setHex(night ? 0x5a5a5a : 0x8a8a8a); roadMat.envMapIntensity = 1.8; roadMat.normalScale.set(0.35, 0.35); }
  add(strip(T, { a: i => T.wl[i], b: i => -T.wr[i], cols: 10, uMeters: 7, vLen: 7, col: (i, t, d) => { const rub = Math.exp(-Math.pow((d - T.lineD[i]) / 1.3, 2)); const c = 0.78 - 0.22 * rub; return [c, c, c * 1.01]; } }), roadMat);
  const lineMat = std({ color: 0xf2f2f2, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 });
  add(strip(T, { a: i => T.wl[i], b: i => T.wl[i] - 0.2, ha: () => 0.008, hb: () => 0.008 }), lineMat);
  add(strip(T, { a: i => -T.wr[i] + 0.2, b: i => -T.wr[i], ha: () => 0.008, hb: () => 0.008 }), lineMat);
  // raised kerbs
  const kmat = std({ map: TEX.kerb, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const kp = (i, t) => t < 0.15 ? 0.01 : t < 0.7 ? 0.065 : 0.03;
  const kerbOk = (i, d) => !onOtherRoad(T, T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d, i, 4);
  const edgeOk = (i, d) => kerbOk(i, d) && kerbOk((i + N - 1) % N, d);   // run-off and grass strips: not where they fold onto the road   // a kerb never lies on another part of the lap
  add(strip(T, { mask: i => T.kerbL[i] && kerbOk(i, T.wl[i] + 1.35) && kerbOk((i + N - 1) % N, T.wl[(i + N - 1) % N] + 1.35), a: i => T.wl[i] - 0.15, b: i => T.wl[i] + 1.35, cols: 4, hf: kp, vLen: 5 }), kmat);
  add(strip(T, { mask: i => T.kerbR[i] && kerbOk(i, -T.wr[i] - 1.35) && kerbOk((i + N - 1) % N, -T.wr[(i + N - 1) % N] - 1.35), a: i => -T.wr[i] + 0.15, b: i => -T.wr[i] - 1.35, cols: 4, hf: kp, vLen: 5 }), kmat);
  // run-off surfaces
  const mats = {
    [SURF.GRASS]: std({ map: rep(TEX.grass, 1, 1), roughness: 1 }),
    [SURF.GRAVEL]: std({ map: rep(TEX.gravel, 1, 1), normalMap: rep(TEX.gravelN, 1, 1), roughness: 1 }),
    [SURF.RUNOFF]: std({ map: rep(TEX.runoff, 1, 1), roughness: 0.85 }),
  };
  if (th.ground === 'sand') mats[SURF.GRASS] = std({ map: rep(TEX.sand, 1, 1), roughness: 1 });
  if (th.ground === 'concrete') mats[SURF.GRASS] = std({ map: rep(TEX.concrete, 1, 1), roughness: 0.9 });
  photoSlot(mats[SURF.GRASS], { map: photoGround }, [9 / 14, 9 / 14], photoGround === 'grass' ? 0x9cc27a : 0xc8c8c8);
  photoSlot(mats[SURF.GRAVEL], { map: 'gravel', normalMap: 'gravelN' }, [9 / 3, 9 / 3]);
  for (const sf of [SURF.GRASS, SURF.GRAVEL, SURF.RUNOFF]) {
    const um = sf === SURF.RUNOFF ? 30 : 9, vl = sf === SURF.RUNOFF ? 12 : 9;
    add(strip(T, { mask: i => !T.bridge[i] && T.surfL[i] === sf && edgeOk(i, Math.min(T.barL[i], inL[i])), a: i => T.wl[i], b: i => Math.min(T.barL[i], inL[i]), ha: () => -0.03, hb: () => -0.05, uMeters: um, vLen: vl }), mats[sf]);
    add(strip(T, { mask: i => !T.bridge[i] && T.surfR[i] === sf && edgeOk(i, -Math.min(T.barR[i], inR[i])), a: i => -T.wr[i], b: i => -Math.min(T.barR[i], inR[i]), ha: () => -0.03, hb: () => -0.05, uMeters: um, vLen: vl }), mats[sf]);
  }
  const terr = std({ map: rep(groundTex, 1, 1), roughness: 1 });
  photoSlot(terr, { map: photoGround }, [12 / 14, 12 / 14], photoGround === 'grass' ? 0x92b672 : 0xbdbdbd);
  // grass beyond the barriers: slopes down to the ground plane, or to the mean height with a neighbouring section
  const tHL = i => (isNaN(T.terrHL[i]) ? groundY : T.terrHL[i]) - T.h[i], tHR = i => (isNaN(T.terrHR[i]) ? groundY : T.terrHR[i]) - T.h[i];
  const X = T.pit.tunnel, oL = X ? X.openL : new Uint8Array(N), oR = X ? X.openR : oL, tw = (i, e) => X ? Math.abs(X.d(Math.min(T.pit.rel(i), T.pit.len))) + e * X.hw : 0;
  add(strip(T, { mask: i => !T.bridge[i] && !oL[i] && edgeOk(i, Math.min(T.barL[i], inL[i])), a: i => Math.min(T.barL[i], inL[i]), b: i => Math.max(Math.min(T.barL[i], inL[i]), T.terrL[i]), ha: () => -0.05, hb: tHL, uMeters: 12, vLen: 12, step: 1 }), terr);
  add(strip(T, { mask: i => !T.bridge[i] && !oR[i] && edgeOk(i, -Math.min(T.barR[i], inR[i])), a: i => -Math.min(T.barR[i], inR[i]), b: i => -Math.max(Math.min(T.barR[i], inR[i]), T.terrR[i]), ha: () => -0.05, hb: tHR, uMeters: 12, vLen: 12, step: 1 }), terr);
  if (X) for (const s of [1, -1]) {                               // beside an open trench: flat up to its near wall, then the usual slope from its far wall
    const o = s > 0 ? oL : oR, bar = i => s > 0 ? Math.min(T.barL[i], inL[i]) : Math.min(T.barR[i], inR[i]), ter = i => s > 0 ? T.terrL[i] : T.terrR[i];
    add(strip(T, { mask: i => o[i] && tw(i, -1) > bar(i), a: i => s * bar(i), b: i => s * tw(i, -1), ha: () => -0.05, hb: () => -0.05, uMeters: 12, vLen: 12 }), terr);
    add(strip(T, { mask: i => o[i], a: i => s * tw(i, 1), b: i => s * Math.max(tw(i, 1), ter(i)), ha: () => -0.05, hb: s > 0 ? tHL : tHR, uMeters: 12, vLen: 12 }), terr);
  }
  // barriers: tecpro at gravel corners, armco on open track, painted concrete on street circuits, catch fence above
  const offRoadAt = (i, d) => !onOtherRoad(T, T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d, i, 4);
  const barClearL = Uint8Array.from({ length: N }, (_, i) => offRoadAt(i, Math.min(T.barL[i], inL[i])) && offRoadAt((i + N - 1) % N, Math.min(T.barL[(i + N - 1) % N], inL[(i + N - 1) % N])) ? 1 : 0);
  const barClearR = Uint8Array.from({ length: N }, (_, i) => offRoadAt(i, -Math.min(T.barR[i], inR[i])) && offRoadAt((i + N - 1) % N, -Math.min(T.barR[(i + N - 1) % N], inR[(i + N - 1) % N])) ? 1 : 0);
  // no barrier where the inside of a hairpin is tighter than the track is wide: it would fold across the road
  const okL = i => Math.abs(T.barL[i] - T.barL[(i + N - 1) % N]) < 1.2 && !(T.foldL && T.foldL[i]) && barClearL[i], okR = i => Math.abs(T.barR[i] - T.barR[(i + N - 1) % N]) < 1.2 && !(T.foldR && T.foldR[i]) && barClearR[i];
  const street = env.theme === 'street';
  const wallTex = street ? TEX.wall : TEX.armco;
  const barrier = (mask, off, side, tex, hgt) => add(strip(T, { mask, a: off, b: off, ha: () => -0.1, hb: () => hgt, vLen: tex === TEX.tecpro ? 8 : 4, uB: 1 }), std({ map: tex, roughness: 0.6, metalness: tex === TEX.armco ? 0.6 : 0 }), true, true);
  const bL = i => Math.min(T.barL[i], inL[i]), bR = i => -Math.min(T.barR[i], inR[i]);
  barrier(i => okL(i) && T.surfL[i] === SURF.GRAVEL, bL, 1, TEX.tecpro, 1.15); barrier(i => okL(i) && T.surfL[i] !== SURF.GRAVEL, bL, 1, wallTex, 1.0);
  barrier(i => okR(i) && T.surfR[i] === SURF.GRAVEL, bR, -1, TEX.tecpro, 1.15); barrier(i => okR(i) && T.surfR[i] !== SURF.GRAVEL, bR, -1, wallTex, 1.0);
  if (q.fence) {
    const fm = std({ map: TEX.fence, transparent: true, alphaTest: 0.35, roughness: 0.5, metalness: 0.5 });
    const inP = i => fwdDist(T, T.pit.sEntry, i * T.ds) < T.pit.len;
    add(strip(T, { mask: i => okL(i) && !(T.pit.sign > 0 && inP(i)), a: bL, b: bL, ha: () => 1.05, hb: () => 4.2, vLen: 2.5 }), fm, false, false);
    add(strip(T, { mask: i => okR(i) && !(T.pit.sign < 0 && inP(i)), a: bR, b: bR, ha: () => 1.05, hb: () => 4.2, vLen: 2.5 }), fm, false, false);
  }
  // bridges
  if (T.bridge.some(v => v)) {
    add(strip(T, { mask: i => T.bridge[i], a: i => T.wl[i] + 0.7, b: i => -T.wr[i] - 0.7, ha: () => -1.2, hb: () => -1.2 }), std({ color: 0x7c8087, roughness: 0.8 }));
    const pk = new Kit();
    const rkB = roadKeepOut(T);
    for (let i = 0; i < N; i += 10) if (T.bridge[i]) for (const s of [-1, 1]) { const d = s > 0 ? T.wl[i] : -T.wr[i], hgt = T.h[i] - groundY - 1.2; if (hgt > 1 && rkB.free(T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d, 0.7, i, 30)) pk.add(new THREE.BoxGeometry(1, hgt, 1), '#8d9199', [0.8, 0, 0], new THREE.Matrix4().makeTranslation(T.x[i] + T.nx[i] * d, groundY + hgt / 2, -(T.y[i] + T.ny[i] * d))); }
    if (pk.P.length) add(pk.build(), new THREE.MeshStandardMaterial({ vertexColors: true }), true, true);
  }
  buildPitComplex(T, G, std, add, night);
  // start/finish line and grid slots
  add(strip(T, { mask: i => i <= 1 || i >= N, a: i => T.wl[i], b: i => -T.wr[i], ha: () => 0.012, hb: () => 0.012, vLen: 2 }), std({ map: rep(TEX.checker, 1, 1), polygonOffset: true, polygonOffsetFactor: -4 }));
  {
    const gk = new Kit();
    for (let k = 0; k < 22; k++) {
      const s = (T.L - 12 - k * 8 + 2.6) % T.L, i = trackIdx(T, s), side = k % 2 === 0 ? 1 : -1;
      const d = clamp(T.lineD[i] * 0.3 + side * 2.3, -T.wr[i] + 1.3, T.wl[i] - 1.3), yaw = Math.atan2(T.ty[i], T.tx[i]);
      gk.add(new THREE.BoxGeometry(0.25, 0.01, 2.0), '#f2f2f2', [0.7, 0, 0], new THREE.Matrix4().makeRotationY(yaw).setPosition(T.x[i] + T.nx[i] * d, T.h[i] + 0.014, -(T.y[i] + T.ny[i] * d)));
      gk.add(new THREE.BoxGeometry(1.6, 0.01, 0.25), '#f2f2f2', [0.7, 0, 0], new THREE.Matrix4().makeRotationY(yaw).setPosition(T.x[i] + T.nx[i] * d + T.tx[i] * 0.7, T.h[i] + 0.014, -(T.y[i] + T.ny[i] * d + T.ty[i] * 0.7)));
    }
    add(gk.build(), std({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4 }));
  }
  // racing line (assist)
  if (profileV) {
    // colour class per point (0 accelerate, 1 corner, 2 brake), then patches under 12 m are merged into their
    // neighbours so the line never flashes a short fleck of red or yellow at speed
    const PAL = [[0.1, 0.9, 0.35], [1.0, 0.7, 0.05], [1.0, 0.12, 0.1]], cls = new Uint8Array(N);
    for (let i = 0; i < N; i++) { const d = profileV[(i + 3) % N] - profileV[i]; cls[i] = d < -0.35 ? 2 : Math.abs(T.lk[i]) > 1 / 350 ? 1 : 0; }
    for (let pass = 0; pass < 3; pass++) {
      let st = 0; while (st < N && cls[st] === cls[(st - 1 + N) % N]) st++; if (st >= N) break;
      for (let k = 0; k < N;) { const a = (st + k) % N, c = cls[a]; let len = 0; while (len < N && cls[(a + len) % N] === c) len++;
        if (len * T.ds < 12) { const prev = cls[(a - 1 + N) % N]; for (let j = 0; j < len; j++) cls[(a + j) % N] = prev; } k += len; }
    }
    const pc = i => PAL[cls[i]];
    R3.line = new THREE.Mesh(strip(T, { a: i => T.lineD[i] + 0.22, b: i => T.lineD[i] - 0.22, ha: () => 0.02, hb: () => 0.02, col: pc }),
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, toneMapped: false }));
    G.add(R3.line);
  }
  const nScen = G.children.length; R3.flagP = null;
  buildScenery(T, G, env, groundY, night, profileV, std, add);
  buildLandmarks(T, G, add, night);
  if (R3.probe) R3.probe(T, G.children.slice(nScen));                         // test hook: scenery meshes before batching
  sunFlare(night);
  R3.tvCams = [];
  for (let s = 0; s < T.L; s += 300) {
    const i = trackIdx(T, s), side = T.kappa[i] > 0 ? -1 : 1, off = side > 0 ? Math.min(T.barL[i], T.inL[i]) + 3 : -(Math.min(T.barR[i], T.inR[i]) + 3);   // just behind the barrier, in front of the stands
    R3.tvCams.push({ s, p: new THREE.Vector3(T.x[i] + T.nx[i] * off, T.h[i] + 5 + (i % 3) * 3 + Math.max(0, -clamp(off, -22, 22) * Math.tan(T.bank[i])), -(T.y[i] + T.ny[i] * off)) });
  }
  applyPhotoMaterials();
  batchStatic(G);
  initParticles();
  initPitCrew();
}
// Static batching: trackside meshes that share a material (braking boards, billboards...) become one draw call each
function batchStatic(G) {
  const groups = new Map();
  for (const m of G.children) {
    if (!m.isMesh || m.isInstancedMesh || m === R3.line || !m.material || Array.isArray(m.material)) continue;
    const k = m.material.uuid; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const names = Object.keys(list[0].geometry.attributes).sort().join(','), idx = !!list[0].geometry.index;
    if (list.some(m => Object.keys(m.geometry.attributes).sort().join(',') !== names || !!m.geometry.index !== idx)) continue;
    const geos = list.map(m => { m.updateMatrixWorld(true); return m.geometry.clone().applyMatrix4(m.matrixWorld); });
    const merged = mergeGeometries(geos, false); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, list[0].material);
    mesh.castShadow = list.some(m => m.castShadow); mesh.receiveShadow = list.some(m => m.receiveShadow); mesh.renderOrder = list[0].renderOrder;
    for (const m of list) { G.remove(m); m.geometry.dispose(); }
    for (const g of geos) g.dispose();
    G.add(mesh);
  }
  G.traverse(o => { if (o !== G) { o.updateMatrix(); o.matrixAutoUpdate = false; } });       // static: no per-frame matrix work
  G.updateMatrixWorld(true);
}

// Pit building and pit lane as at a Grand Prix: open, lit garages (two bays per team) with branded walls, tyre racks,
// overhead monitors, engineering desks and waiting mechanics; team stands on the pit wall with engineers on headsets;
// painted boxes, speed-limit lines with 80 signs, and the pit-exit light. All static: merged into a few meshes.
function addFigure(K, pose, base, look) {
  const P = {
    stand: { hip: [0, 0.95, 0], sh: [0, 1.43, 0], head: [0.02, 1.64, 0], legs: [[[0, 0.93, 0.11], [0.03, 0.5, 0.11], [0, 0.08, 0.11]], [[0, 0.93, -0.11], [0.03, 0.5, -0.11], [0, 0.08, -0.11]]], arms: [[[0, 1.42, 0.23], [0.02, 1.13, 0.27], [0.06, 0.86, 0.26]], [[0, 1.42, -0.23], [0.02, 1.13, -0.27], [0.06, 0.86, -0.26]]] },
    arms: { hip: [0, 0.95, 0], sh: [0, 1.43, 0], head: [0.03, 1.64, 0], legs: [[[0, 0.93, 0.12], [0.03, 0.5, 0.13], [0, 0.08, 0.14]], [[0, 0.93, -0.12], [0.03, 0.5, -0.13], [0, 0.08, -0.14]]], arms: [[[0, 1.42, 0.23], [0.16, 1.18, 0.2], [0.2, 1.22, -0.08]], [[0, 1.42, -0.23], [0.16, 1.16, -0.2], [0.2, 1.2, 0.08]]] },
    sit: { hip: [0, 0.47, 0], sh: [-0.03, 0.98, 0], head: [0, 1.2, 0], legs: [[[0, 0.47, 0.11], [0.42, 0.47, 0.11], [0.45, 0.06, 0.11]], [[0, 0.47, -0.11], [0.42, 0.47, -0.11], [0.45, 0.06, -0.11]]], arms: [[[-0.03, 0.96, 0.22], [0.16, 0.8, 0.25], [0.38, 0.79, 0.14]], [[-0.03, 0.96, -0.22], [0.16, 0.8, -0.25], [0.38, 0.79, -0.14]]] },
  }[pose];
  const sp = [0.8, 0, 0], M = m => base.clone().multiply(m);
  const limb = (a, b, r, col) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = Math.max(0.01, A.distanceTo(B));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    K.add(new THREE.CylinderGeometry(r, r * 0.9, len, 6), col, sp, M(new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))));
  };
  const ball = (p, r, col) => K.add(new THREE.SphereGeometry(r, 8, 6), col, sp, M(new THREE.Matrix4().makeTranslation(...p)));
  const waist = [lerp(P.hip[0], P.sh[0], 0.2), lerp(P.hip[1], P.sh[1], 0.2), 0];
  limb(P.hip, waist, 0.15, look.legs); limb(waist, [P.sh[0], P.sh[1] - 0.02, 0], 0.17, look.suit);
  for (const a of P.arms) { ball([a[0][0], a[0][1] - 0.01, a[0][2] * 0.92], 0.075, look.suit); limb(a[0], a[1], 0.055, look.suit); limb(a[1], a[2], 0.048, look.suit); ball(a[2], 0.05, look.skin); }
  for (const l of P.legs) { limb(l[0], l[1], 0.08, look.legs); limb(l[1], l[2], 0.066, look.legs); K.add(new THREE.BoxGeometry(0.26, 0.1, 0.12), '#121316', sp, M(new THREE.Matrix4().makeTranslation(l[2][0] + 0.06, 0.05, l[2][2]))); }
  limb([P.sh[0], P.sh[1], 0], [P.head[0] * 0.9, P.head[1] - 0.1, 0], 0.05, look.skin);
  ball(P.head, 0.11, look.skin);
  K.add(new THREE.SphereGeometry(0.115, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), look.cap || '#1b1d22', sp, M(new THREE.Matrix4().makeTranslation(P.head[0] - 0.01, P.head[1] + 0.01, 0)));
  if (look.headset) for (const z of [-0.115, 0.115]) K.add(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), '#101113', sp, M(new THREE.Matrix4().makeTranslation(P.head[0], P.head[1], z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))));
  if (pose === 'sit') {                                                                       // the chair
    K.add(new THREE.BoxGeometry(0.46, 0.06, 0.46), '#24272d', sp, M(new THREE.Matrix4().makeTranslation(0.06, 0.42, 0)));
    K.add(new THREE.BoxGeometry(0.06, 0.55, 0.44), '#24272d', sp, M(new THREE.Matrix4().makeTranslation(-0.2, 0.72, 0)));
    K.add(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), '#3a3d44', sp, M(new THREE.Matrix4().makeTranslation(0.04, 0.2, 0)));
  }
}
const SKIN = ['#e3bb98', '#c8936d', '#8f5b3c', '#f0cdb0', '#a8714d', '#6e4429'];
// the pit-exit road through its tunnel (Yas Marina): floor, walls, the roof under the track with a line of lights, portals
// the exit road's own centre line every 0.5 m of lap distance, with the road's own normal: built across the road, not across
// the track, so where it dives diagonally under the track it keeps its full width instead of being squeezed and folded
function tunnelPath(T) {
  if (T._tunPath) return T._tunPath;
  const P = T.pit, X = P.tunnel, ex = P.len - P.rampOut, o = {}, C = [];
  for (let r = ex - 2; r <= P.len + 0.01; r += 0.5) { sampleTrack(T, P.sEntry + r, o); const d = X.d(Math.min(r, P.len)), dep = X.depth(r); C.push({ d, w: d > 0 ? T.wl[o.i] : T.wr[o.i], x: o.x + o.nx * d, y: o.y + o.ny * d, g: o.h, h: o.h - dep, dep, top: o.h + Math.min(0, -dep + X.roof) }); }
  let len = 0;
  C.forEach((c, k) => { const a = C[Math.max(0, k - 2)], b = C[Math.min(C.length - 1, k + 2)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; c.nx = -dy / l; c.ny = dx / l; if (k) len += Math.hypot(c.x - C[k - 1].x, c.y - C[k - 1].y); c.len = len; });
  return (T._tunPath = C);
}
function tunnelOutline(T, hw) {                                   // the trench footprint (where the road is below ground), as a polygon
  const L = [], R = [];
  for (const c of tunnelPath(T)) { if (c.dep < 0.02) continue; L.push([c.x + c.nx * hw, c.y + c.ny * hw]); R.push([c.x - c.nx * hw, c.y - c.ny * hw]); }
  return L.concat(R.reverse());
}
// the pit-exit road through its tunnel (Yas Marina): tarmac as in the pit lane with white edge lines, white walls with a red
// band, LED strips along the walls and the roof under the track, a parapet and debris fence along the open trench, portals
function buildPitTunnel(T, std, add) {
  const P = T.pit, X = P.tunnel, C = tunnelPath(T), hw = X.hw, roofed = c => c.dep > 0.02 && c.top - c.g < -0.2;
  // a ribbon along the road: cross-section from (qa, ha) to (qb, hb), q across the road from its centre, heights absolute
  const rib = (mask, qa, qb, ha, hb, uv) => {
    const pos = [], uvs = [], idx = []; let prev = false;
    for (const c of C) {
      if (!mask(c)) { prev = false; continue; }
      const n = pos.length / 3;
      for (const [q, hh, t] of [[qa, ha(c), 0], [qb, hb(c), 1]]) { pos.push(c.x + c.nx * q, hh, -(c.y + c.ny * q)); uvs.push(...uv(c, q, hh, t)); }
      if (prev) idx.push(n - 2, n, n - 1, n - 1, n, n + 1);
      prev = true;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const road = std({ map: TEX.asphalt, normalMap: TEX.asphaltN, roughness: 0.9, color: 0x9a9a9a }); photoSlot(road, { map: 'asphalt', normalMap: 'asphaltN' }, [7 / 4.5, 7 / 4.5], 0x555557);
  const wall = std({ map: TEX.concrete, color: 0xe4e6e9, roughness: 0.85 }), band = std({ color: 0xc9171e, roughness: 0.7 }), conc = std({ color: 0x8b8e93, roughness: 0.95 }), white = std({ color: 0xf2f2f2 });
  const led = new THREE.MeshBasicMaterial({ color: 0xfff1d6, side: THREE.DoubleSide, toneMapped: false });
  const inTrench = c => c.dep > 0.02, flat = (c, q) => [q / 7, c.len / 7], wallTop = c => roofed(c) ? c.top : c.g + 1.0;
  const all = () => true;
  add(rib(all, -hw, hw, c => c.h - 0.01, c => c.h - 0.01, flat), road);
  for (const e of [-1, 1]) {
    add(rib(c => c.dep > 0.02 || Math.abs(c.d + e * (hw - 0.44)) > c.w, e * (hw - 0.5), e * (hw - 0.38), c => c.h + 0.005, c => c.h + 0.005, flat), white);                      // edge line
    add(rib(inTrench, e * hw, e * hw, c => c.h - 0.05, wallTop, (c, q, hh) => [c.len / 6, hh / 6]), wall, true, true);
    add(rib(c => inTrench(c) && wallTop(c) - c.h > 0.9, e * (hw - 0.01), e * (hw - 0.01), c => wallTop(c) - 0.45, c => wallTop(c) - 0.1, flat), band);   // red band along the top
    add(rib(roofed, e * (hw - 0.02), e * (hw - 0.02), c => c.h + 2.3, c => c.h + 2.42, flat), led);                          // LED strip on the wall
    add(rib(c => inTrench(c) && !roofed(c), e * hw, e * (hw + 0.4), c => c.g + 1.0, c => c.g + 1.0, flat), conc, true, true); // parapet cap
    add(rib(c => c.dep > 0.4 && !roofed(c), e * (hw + 0.2), e * (hw + 0.2), c => c.g + 1.0, c => c.g + 3.2, (c, q, hh) => [c.len / 3, (hh - c.g) / 3]),
      std({ map: TEX.fence, transparent: true, alphaTest: 0.35, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }));   // debris fence
  }
  add(rib(roofed, -hw - 0.3, hw + 0.3, c => c.top, c => c.top, flat), conc, true, true);
  add(rib(roofed, -0.25, 0.25, c => c.top - 0.02, c => c.top - 0.02, flat), led);
  const K = new Kit();                                            // portal headwalls: from the roof up to a parapet above ground
  for (const st of [-1, 1]) {
    const k0 = C.findIndex(roofed), k1 = C.length - 1 - [...C].reverse().findIndex(roofed); if (k0 < 0) break;
    const c = C[st < 0 ? k0 : k1], hgt = c.g + 1.0 - c.top;
    K.add(new THREE.BoxGeometry(0.6, hgt, 2 * hw + 1.2), '#d7d9dc', [0.9, 0, 0], new THREE.Matrix4().makeRotationY(Math.atan2(-c.nx, c.ny)).setPosition(c.x, c.top + hgt / 2, -c.y));
  }
  add(K.build(), new THREE.MeshStandardMaterial({ vertexColors: true }), true, true);
}
function buildPitComplex(T, G, std, add, night) {
  const P = T.pit, sgn = P.sign, pw = i => sgn > 0 ? T.wl[i] : T.wr[i];
  const inPit = i => fwdDist(T, P.sEntry, i * T.ds) < (P.tunnel ? P.len - P.rampOut : P.len);   // a tunnel exit road is drawn by buildPitTunnel
  const lim = i => P.lim ? P.lim[i] : 1e4;
  if (P.tunnel) buildPitTunnel(T, std, add);                                                  // the lane hugs the track through tight corners
  add(strip(T, { mask: inPit, a: i => sgn * pw(i), b: i => sgn * Math.max(pw(i) + 0.5, Math.min(P.laneOff + 7.6, lim(i) + 2.5)), ha: () => -0.01, hb: () => -0.01, uMeters: 7, vLen: 7 }), (() => { const m = std({ map: TEX.asphalt, normalMap: TEX.asphaltN, roughness: 0.9, color: 0x9a9a9a }); photoSlot(m, { map: 'asphalt', normalMap: 'asphaltN' }, [7 / 4.5, 7 / 4.5], 0x555557); return m; })());
  add(strip(T, { mask: i => inPit(i) && lim(i) > P.laneOff + 2, a: i => sgn * (P.laneOff + 1.6), b: i => sgn * (P.laneOff + 1.8), ha: () => 0.01, hb: () => 0.01 }), std({ color: 0xf2f2f2 }));   // fast lane | working lane
  const K = new Kit(), glass = new Kit(), IN = new Kit(), GLOW = new Kit(), signs = [], rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const garage = P.laneOff + 7.5, depth = 13.5, roomH = 5.4, W = P.boxSpacing;
  // frame at arc length s: a = metres along the track, q = metres from the centre line toward the pit side, h = height
  const frame = s => { const f = sampleTrack(T, s, {}); f.s0 = s; f.yaw = Math.atan2(f.ty, f.tx); f.at = (a, q, h) => new THREE.Vector3(f.x + f.tx * a + f.nx * sgn * q, f.h + h, -(f.y + f.ty * a + f.ny * sgn * q)); f.pt = (a, q) => [f.x + f.tx * a + f.nx * sgn * q, f.y + f.ty * a + f.ny * sgn * q]; return f; };   // exact (interpolated) frame: bays tile without gaps
  const boxM = (F, a, q, h) => new THREE.Matrix4().makeRotationY(F.yaw).setPosition(F.at(a, q, h));
  const facing = (F, dirSign) => Math.atan2(F.ny * sgn * dirSign, F.nx * sgn * dirSign);   // +1: toward the garages, -1: toward the track
  const figM = (F, a, q, h, dirSign) => new THREE.Matrix4().makeRotationY(facing(F, dirSign)).setPosition(F.at(a, q, h));
  const look = (team, k, extra) => Object.assign({ suit: crewSuit(team), legs: '#1c1f25', skin: SKIN[k % SKIN.length], cap: team.c1 }, extra || {});
  const B = (kit, F, a, q, h, sx, sy, sz, col, pbr) => kit.add(new THREE.BoxGeometry(sx, sy, sz), col, pbr || [0.7, 0, 0], boxM(F, a, q, h));
  const rko = roadKeepOut(T);
  const onRoad = (F, a0, a1, q0, q1) => { const ni = trackIdx(T, F.s0); for (let a = a0; a <= a1 + 1e-6; a += Math.max(0.5, (a1 - a0) / 3)) for (let q = q0; q <= q1 + 1e-6; q += Math.max(0.5, (q1 - q0) / 4)) { const [x, y] = F.pt(a, q); if (!rko.free(x, y, 0.6, ni, 30)) return true; } return false; };   // its own section (the pit straight) excluded
  for (let k = -3; k < 25; k++) {
    const s = (P.sEntry + P.boxStart + k * P.boxSpacing) % T.L, F = frame(s);
    const team = k >= 0 && k < 22 ? TEAMS[Math.floor(k / 2)] : null;
    if (lim(F.i) < P.laneOff + 5.4 || onRoad(F, -W / 2, W / 2, garage, garage + depth + 1)) continue;                         // a part of the lap runs here: no building on it
    B(K, F, 0, garage + depth / 2, 9.5, W * 1.002, 0.5, depth + 2, '#b9bec6', [0.5, 0.5, 0]);                       // roof
    glass.add(new THREE.BoxGeometry(W * 0.96, 3, depth - 0.4), '#ffffff', [0.05, 0.9, 1], boxM(F, 0, garage + depth / 2, 7.6));   // hospitality level
    B(K, F, 0, garage + depth / 2, roomH + 0.35, W * 1.002, 0.7, depth, '#2c3038', [0.8, 0.1, 0]);                   // floor slab between levels
    if (!team) { B(K, F, 0, garage + depth / 2, roomH / 2, W * 1.002, roomH, depth, '#2c3038', [0.8, 0.1, 0]); continue; }   // service rooms at the ends
    const c1 = team.c1, c2 = team.c2 || '#dddddd', first = k % 2 === 0;
    // the open bay
    B(K, F, 0, garage + depth / 2, 0.015, W, 0.03, depth, '#cfd3d8', [0.35, 0, 0]);                                  // epoxy floor
    B(IN, F, 0, garage + depth - 0.1, roomH / 2, W, roomH, 0.2, c1);                                                  // back wall in team colour
    B(IN, F, 0, garage + depth - 0.22, roomH * 0.62, W * 0.8, 0.5, 0.05, c2);                                         // brand band
    B(IN, F, -W / 2 + 0.08, garage + depth / 2, roomH / 2, 0.16, roomH, depth, first ? '#1e2127' : c1);              // partitions
    if (k === 21) B(IN, F, W / 2 - 0.08, garage + depth / 2, roomH / 2, 0.16, roomH, depth, '#1e2127');
    B(K, F, 0, garage + 0.3, roomH + 0.05, W, 0.6, 0.6, c1, PAINT);                                                   // header beam over the open front
    for (const qq of [garage + 3, garage + 7, garage + 11]) B(GLOW, F, 0, qq, roomH - 0.08, W * 0.72, 0.05, 0.9, '#ffffff');   // ceiling light panels
    // overhead monitor gantry facing the car bay, and the tyre racks: sets in blankets
    B(IN, F, 0, garage + 4.5, 3.6, W * 0.8, 0.12, 0.12, '#15171b');
    for (const a of [-W * 0.25, W * 0.05, W * 0.3]) { B(IN, F, a, garage + 4.5, 3.25, 1.1, 0.62, 0.08, '#0f1013'); B(GLOW, F, a, garage + 4.45, 3.25, 0.98, 0.52, 0.02, rnd() < 0.5 ? '#2a6fd6' : '#1fa38a'); }
    for (const side of [-1, 1]) {
      const ra = side * (W / 2 - 0.9);
      B(IN, F, ra, garage + 9.5, 1.1, 0.9, 2.2, 3.2, '#2b2e34');                                                       // rack
      for (let r = 0; r < 3; r++) for (let n = 0; n < 4; n++) {
        const m = boxM(F, ra, garage + 8.3 + n * 0.8, 0.42 + r * 0.72).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
        IN.add(new THREE.CylinderGeometry(0.34, 0.34, 0.36, 12), r === 2 ? '#141416' : c1, [0.9, 0, 0], m);              // blanket (team colour) / bare tyre on top
      }
      B(IN, F, side * (W / 2 - 0.7), garage + 2.2, 0.55, 0.7, 1.1, 1.6, rnd() < 0.5 ? '#b3242b' : '#1a1c21');         // tool cabinets
    }
    // engineering desk at the back: two engineers on headsets facing their screens
    B(IN, F, 0, garage + depth - 1.0, 0.76, W * 0.55, 0.06, 0.9, '#2a2d33');
    for (const a of [-W * 0.15, W * 0.15]) {
      B(IN, F, a, garage + depth - 0.7, 1.12, 0.9, 0.55, 0.06, '#0e0f12'); B(GLOW, F, a, garage + depth - 0.74, 1.12, 0.82, 0.48, 0.02, '#3b7be0');
      addFigure(IN, 'sit', figM(F, a, garage + depth - 2.25, 0, 1), look(team, k * 3 + (a > 0 ? 1 : 0), { headset: true, cap: null }));
    }
    // mechanics waiting at the garage entrance (they come out when the car is called in)
    for (const [a, pose] of [[-W * 0.28, 'arms'], [W * 0.3, 'stand']]) addFigure(IN, pose, figM(F, a + (rnd() - 0.5) * 0.6, garage + 1.4 + rnd() * 1.5, 0, -1), look(team, k * 5 + (a > 0 ? 2 : 0)));
    // overhead release-light boom over the box (the lights hang in front of the driver)
    B(K, F, 3.05, (P.laneOff + 3.2 + garage) / 2, 2.85, 0.12, 0.12, garage - P.laneOff - 3.2, '#2b2e34');
    B(K, F, 3.05, P.laneOff + 3.25, 2.55, 0.05, 0.6, 0.05, '#2b2e34');
    // painted pit box: outline and the team-coloured stop line the nose aims for
    const bq = P.laneOff + 3.4;
    B(K, F, 0.1, bq + 1.25, 0.004, 6.4, 0.012, 0.1, '#f2f2f2'); B(K, F, 0.1, bq - 1.25, 0.004, 6.4, 0.012, 0.1, '#f2f2f2');
    B(K, F, -3.05, bq, 0.004, 0.1, 0.012, 2.6, '#f2f2f2'); B(K, F, 3.3, bq, 0.004, 0.32, 0.012, 2.6, c1);
    if (first) {
      const [gx, gy] = F.pt(W / 2, garage + 0.05);
      signs.push({ team, x: gx, y: gy, h: F.h + roomH + 0.05, yaw: F.yaw, len: W * 1.8, sz: 0.5 });
      // team stand on the pit wall, opposite the garages: engineers in a row on headsets, facing the track
      const Fw = frame(s + W / 2), L = Math.min(7.5, W * 1.6), q0 = P.wallOff + 0.25, nSeat = Math.max(3, Math.floor(L / 1.05));
      const wallStand = !onRoad(Fw, -L / 2, L / 2, q0, q0 + 2.6);
      if (wallStand) {
      B(K, Fw, 0, q0 + 1.3, 0.5, L, 1.0, 2.6, '#30343b', [0.8, 0.1, 0]);                                           // raised platform
      B(K, Fw, 0, q0 + 0.45, 1.36, L, 0.06, 0.85, '#202329');                                                      // desk
      for (let n = 0; n < nSeat; n++) {
        const a = -L / 2 + (n + 0.5) * L / nSeat;
        B(K, Fw, a, q0 + 0.2, 1.75, L / nSeat * 0.86, 0.5, 0.05, '#0e0f12'); B(GLOW, Fw, a, q0 + 0.23, 1.75, L / nSeat * 0.78, 0.43, 0.02, n % 3 === 1 ? '#22a37f' : '#3a76d8');
        addFigure(IN, 'sit', figM(Fw, a, q0 + 1.25, 1.0, -1), look(team, k + n, { headset: true }));
      }
      for (const a of [-L / 2, L / 2]) for (const q of [q0, q0 + 2.5]) B(K, Fw, a, q, 2.3, 0.08, 2.6, 0.08, '#24272d');   // canopy posts
      B(K, Fw, 0, q0 + 1.25, 3.6, L + 0.4, 0.14, 3.0, c1, PAINT);                                                  // canopy in team colour
      B(K, Fw, 0, q0 + 2.6, 1.55, L, 1.1, 0.08, c1, PAINT);                                                       // back panel (pit-lane side)
      { const [sx, sy] = Fw.pt(0, q0 + 2.65); signs.push({ team, x: sx, y: sy, h: Fw.h + 1.6, yaw: Fw.yaw, len: L * 0.9, sz: 0.55, flip: true }); }
      }
      { const [bx, by] = F.pt(W / 2, garage + depth - 0.22); signs.push({ team, x: bx, y: by, h: F.h + 4.25, yaw: F.yaw, len: W * 1.5, sz: 0.75 }); }   // team name on the back wall
    }
  }
  // speed-limit lines across the pit lane (start and end of the limiter zone) with 80 signs, and the pit-exit light
  const limTex = canvasTex(128, 128, g => { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.lineWidth = 14; g.strokeStyle = '#d71920'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.fillStyle = '#111'; g.font = '900 54px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(P.limitKph), 64, 68); });
  for (const rel of [P.rampIn, P.len - P.rampOut]) {
    const F = frame(P.sEntry + rel), wq = (P.wallOff + P.laneOff + 6.5) / 2, wd = P.laneOff + 6.5 - P.wallOff;
    B(K, F, 0, wq, 0.006, 0.25, 0.012, wd, '#f2f2f2'); B(K, F, 0.6, wq, 0.006, 0.25, 0.012, wd, '#f2f2f2');
    for (const q of [P.wallOff + 0.4, P.laneOff + 6.2]) {
      B(K, F, 0.3, q, 1.0, 0.07, 2.0, 0.07, '#9aa0a8');
      const sg = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ map: limTex, toneMapped: false, side: THREE.DoubleSide }));
      sg.position.copy(F.at(0.25, q, 2.2)); sg.rotation.y = F.yaw - Math.PI / 2; G.add(sg);
    }
  }
  {
    const F = frame(P.sEntry + P.len - P.rampOut + 8), q = P.laneOff + 5.8;
    B(K, F, 0, q, 1.6, 0.14, 3.2, 0.14, '#2b2e34'); B(K, F, 0, q, 3.3, 0.3, 0.75, 0.42, '#111215');
    B(GLOW, F, -0.16, q - 0.1, 3.5, 0.02, 0.22, 0.22, '#3a0b0b'); B(GLOW, F, -0.16, q - 0.1, 3.12, 0.02, 0.22, 0.22, '#22ff66');   // red off, green on
  }
  add(K.build(), pbrMaterial({ clearcoat: 0 }), true, true);
  add(glass.build(), new THREE.MeshPhysicalMaterial({ map: TEX.glass, color: 0x9fb6cc, roughness: 0.08, metalness: 0.6, envMapIntensity: 1.5 }));
  {                                                            // garage interiors: flood-lit (no roof shadow, plus a floodlight term on top of the sun/sky)
    const im = new THREE.MeshLambertMaterial({ vertexColors: true });
    im.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.55;' + String.fromCharCode(10) + '#include <opaque_fragment>'); };
    add(IN.build(), im, false, false);
  }
  add(GLOW.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false, false);
  const tex = {};
  for (const sg of signs) {
    const c = new THREE.Color(sg.team.c1), light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.45;
    const t = tex[sg.team.id] || (tex[sg.team.id] = textTex(sg.team.name.toUpperCase(), sg.team.c1, light ? '#111317' : '#ffffff', 1024, 96, '800 58px "Barlow Condensed", system-ui'));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sg.len * 0.92, sg.sz), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    const off = 0.18 * -sgn * (sg.flip ? -1 : 1); m.position.set(sg.x + Math.cos(sg.yaw + Math.PI / 2) * off, sg.h, -(sg.y + Math.sin(sg.yaw + Math.PI / 2) * off));
    m.rotation.y = sg.yaw + ((sgn > 0) !== !!sg.flip ? 0 : Math.PI); G.add(m);                      // garage signs face the pit lane, stand signs face the garages
  }
}


// ---------------- pit crew: ~20 mechanics per stop, animated from the stop's own timing plan ----------------
// Every figure, tyre, jack, lollipop and front wing is an instance of a handful of InstancedMeshes (one draw call per
// kind for every crew on screen). Box-local coordinates: a = metres ahead of the car's centre, l = metres to its left.
const CREW = { mesh: null, slots: [], max: 4, lastT: null };
const CREW_KINDS = ['stand', 'kneel', 'walk1', 'walk2', 'carry', 'tyre', 'jack', 'lolli', 'wing'];
function crewLimb(K, a, b, r, col, pbr) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = Math.max(0.01, A.distanceTo(B));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  K.add(new THREE.CylinderGeometry(r, r * 0.9, len, 8), col, pbr, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  K.add(new THREE.SphereGeometry(r, 8, 6), col, pbr, new THREE.Matrix4().makeTranslation(...b));
}
// stylised mechanic in race overalls (white parts take the team colour), facing +X, feet on y = 0
function crewBody(pose) {
  const K = new Kit(), SUIT = '#ffffff', LEGS = '#9a9da3', DARK = '#16181c', HEL = '#b4b8bf', sp = [0.8, 0, 0];
  const P = {
    stand: { hip: [0, 0.95, 0], sh: [0, 1.43, 0], head: [0.02, 1.66, 0], legs: [[[0, 0.93, 0.11], [0.03, 0.5, 0.11], [0, 0.08, 0.11]], [[0, 0.93, -0.11], [0.03, 0.5, -0.11], [0, 0.08, -0.11]]], arms: [[[0, 1.42, 0.23], [0.02, 1.13, 0.27], [0.06, 0.86, 0.26]], [[0, 1.42, -0.23], [0.02, 1.13, -0.27], [0.06, 0.86, -0.26]]] },
    walk1: { hip: [0, 0.93, 0], sh: [0.03, 1.41, 0], head: [0.06, 1.64, 0], legs: [[[0, 0.91, 0.11], [0.17, 0.52, 0.11], [0.24, 0.08, 0.11]], [[0, 0.91, -0.11], [-0.1, 0.5, -0.11], [-0.26, 0.13, -0.11]]], arms: [[[0.03, 1.4, 0.23], [-0.08, 1.13, 0.26], [-0.16, 0.9, 0.25]], [[0.03, 1.4, -0.23], [0.12, 1.14, -0.26], [0.24, 0.94, -0.24]]] },
    carry: { hip: [0, 0.95, 0], sh: [0, 1.43, 0], head: [0.03, 1.66, 0], legs: [[[0, 0.93, 0.12], [0.04, 0.5, 0.12], [0, 0.08, 0.12]], [[0, 0.93, -0.12], [0.04, 0.5, -0.12], [0, 0.08, -0.12]]], arms: [[[0, 1.42, 0.23], [0.2, 1.2, 0.27], [0.4, 1.02, 0.22]], [[0, 1.42, -0.23], [0.2, 1.2, -0.27], [0.4, 1.02, -0.22]]] },
    kneel: { hip: [0, 0.55, 0], sh: [0.15, 1.07, 0], head: [0.21, 1.27, 0], legs: [[[0, 0.55, 0.12], [0.38, 0.52, 0.12], [0.38, 0.08, 0.12]], [[0, 0.55, -0.12], [-0.02, 0.09, -0.12], [-0.42, 0.08, -0.12]]], arms: [[[0.15, 1.05, 0.22], [0.36, 0.92, 0.22], [0.56, 0.8, 0.08]], [[0.15, 1.05, -0.22], [0.36, 0.92, -0.22], [0.56, 0.8, -0.08]]] },
  };
  P.walk2 = { hip: P.walk1.hip, sh: P.walk1.sh, head: P.walk1.head, legs: P.walk1.legs.map(l => l.map(p => [p[0], p[1], -p[2]])).reverse(), arms: P.walk1.arms.map(l => l.map(p => [p[0], p[1], -p[2]])).reverse() };
  const p = P[pose];
  const waist = [lerp(p.hip[0], p.sh[0], 0.2), lerp(p.hip[1], p.sh[1], 0.2), 0];
  crewLimb(K, p.hip, waist, 0.15, LEGS, sp);                                                      // belt line / trousers
  crewLimb(K, waist, [p.sh[0], p.sh[1] - 0.02, 0], 0.175, SUIT, sp);                              // torso, wider at the shoulders
  for (const a of p.arms) K.add(new THREE.SphereGeometry(0.08, 10, 8), SUIT, sp, new THREE.Matrix4().makeTranslation(a[0][0], a[0][1] - 0.01, a[0][2] * 0.92));
  crewLimb(K, [p.sh[0], p.sh[1], 0], [p.head[0] * 0.9, p.head[1] - 0.1, 0], 0.055, DARK, sp);      // neck / balaclava
  K.add(new THREE.SphereGeometry(0.135, 14, 12), HEL, [0.3, 0.3, 0.6], new THREE.Matrix4().makeTranslation(...p.head));
  K.add(new THREE.BoxGeometry(0.06, 0.08, 0.2), '#050607', [0.1, 0.6, 0], new THREE.Matrix4().makeTranslation(p.head[0] + 0.11, p.head[1] - 0.01, 0));
  for (const l of p.legs) { crewLimb(K, l[0], l[1], 0.085, LEGS, sp); crewLimb(K, l[1], l[2], 0.07, LEGS, sp); K.add(new THREE.BoxGeometry(0.26, 0.1, 0.12), DARK, sp, new THREE.Matrix4().makeTranslation(l[2][0] + (l[2][0] < -0.3 ? -0.06 : 0.06), 0.05, l[2][2])); }
  for (const a of p.arms) { crewLimb(K, a[0], a[1], 0.058, SUIT, sp); crewLimb(K, a[1], a[2], 0.05, SUIT, sp); K.add(new THREE.SphereGeometry(0.058, 8, 6), DARK, sp, new THREE.Matrix4().makeTranslation(...a[2])); }
  if (pose === 'kneel') {                                                                         // wheel gun + air hose
    K.add(new THREE.BoxGeometry(0.28, 0.14, 0.12), '#2b2e33', [0.4, 0.6, 0], new THREE.Matrix4().makeTranslation(0.68, 0.8, 0));
    crewLimb(K, [0.55, 0.8, 0], [0.2, 0.3, -0.25], 0.018, '#111111', sp); crewLimb(K, [0.2, 0.3, -0.25], [-0.3, 0.02, -0.4], 0.018, '#111111', sp);
  }
  return K.build();
}
function crewPropGeo(kind) {
  const K = new Kit(), rot = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  if (kind === 'tyre') {                                                                          // upright tyre, axle along z
    K.add(new THREE.CylinderGeometry(0.36, 0.36, 0.34, 22, 1), '#0e0e10', [0.9, 0, 0], rot);
    for (const z of [-0.172, 0.172]) K.add(new THREE.RingGeometry(0.28, 0.315, 22), '#ffffff', [0.6, 0, 0], new THREE.Matrix4().makeTranslation(0, 0, z).multiply(z < 0 ? new THREE.Matrix4().makeRotationY(Math.PI) : new THREE.Matrix4()));
    K.add(new THREE.CylinderGeometry(0.21, 0.21, 0.35, 16, 1), '#1b1c1f', [0.4, 0.7, 0], rot);
  } else if (kind === 'jack') {                                                                   // handle at the origin, cradle 1.3 m ahead on the ground
    crewLimb(K, [0, 0.95, 0], [1.15, 0.2, 0], 0.03, '#ffffff', [0.4, 0.5, 0]);
    crewLimb(K, [0, 0.95, -0.2], [0, 0.95, 0.2], 0.025, '#1a1a1a', [0.5, 0, 0]);
    K.add(new THREE.BoxGeometry(0.16, 0.1, 0.55), '#ffffff', [0.4, 0.5, 0], new THREE.Matrix4().makeTranslation(1.22, 0.18, 0));
    for (const z of [-0.14, 0.14]) K.add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), '#111111', [0.8, 0, 0], new THREE.Matrix4().makeTranslation(1.0, 0.07, z).multiply(rot));
  } else if (kind === 'lolli') {                                                                  // release-light unit hanging under the boom, lamps facing +x
    K.add(new THREE.BoxGeometry(0.16, 0.24, 0.7), '#141518', [0.5, 0.3, 0], new THREE.Matrix4());
    for (const z of [-0.22, 0, 0.22]) K.add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14), '#ffffff', [0.3, 0, 0], new THREE.Matrix4().makeTranslation(0.085, 0, z).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
    crewLimb(K, [0, 0.12, 0], [0, 0.6, 0], 0.02, '#2b2e34', [0.5, 0.3, 0]);
  } else if (kind === 'wing') {                                                                   // nose + front wing assembly, pointing +x
    K.add(new THREE.BoxGeometry(1.0, 0.16, 0.24), '#ffffff', [0.3, 0.1, 1], new THREE.Matrix4().makeTranslation(-0.1, 0.26, 0));
    K.add(new THREE.BoxGeometry(0.5, 0.05, 1.75), '#ffffff', [0.3, 0.1, 1], new THREE.Matrix4().makeTranslation(0.3, 0.1, 0));
    K.add(new THREE.BoxGeometry(0.42, 0.06, 1.7), '#16181c', [0.3, 0.3, 1], new THREE.Matrix4().makeTranslation(0.25, 0.18, 0));
    for (const z of [-0.88, 0.88]) K.add(new THREE.BoxGeometry(0.55, 0.28, 0.03), '#16181c', [0.3, 0.3, 1], new THREE.Matrix4().makeTranslation(0.25, 0.18, z));
  }
  return K.build();
}
function initPitCrew() {
  if (CREW.mesh) for (const m of Object.values(CREW.mesh)) { R3.scene.remove(m); m.geometry.dispose(); m.dispose && m.dispose(); }
  CREW.mesh = {}; CREW.slots.length = 0; CREW.lastT = null;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 });
  const cap = { stand: 60, kneel: 40, walk1: 60, walk2: 60, carry: 50, tyre: 40, jack: 10, lolli: 5, wing: 5 };
  for (const k of CREW_KINDS) {
    const m = new THREE.InstancedMesh(['tyre', 'jack', 'lolli', 'wing'].includes(k) ? crewPropGeo(k) : crewBody(k), mat, cap[k]);
    m.count = 0; m.frustumCulled = false; m.castShadow = R3.q.shadows; m.receiveShadow = false;
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    R3.scene.add(m); CREW.mesh[k] = m;
  }
}
function hidePitCrew(W) { if (CREW.mesh) for (const m of Object.values(CREW.mesh)) m.count = 0; if (W) for (const c of W.cars) c.pitVis = null; }
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cs = new THREE.Vector3(1, 1, 1), _cp = new THREE.Vector3(), _cy = new THREE.Vector3(0, 1, 0), _ccol = new THREE.Color();
function crewSuit(team) {                                        // team kit; very dark liveries get their accent colour mixed in so the crew reads on screen
  const c1 = new THREE.Color(team.c1), c2 = new THREE.Color(team.c2 || '#9aa3ae'), lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return lum(c1) < 0.05 ? c1.lerp(c2, lum(c2) > 0.05 ? 0.5 : 0).lerp(new THREE.Color(0.35, 0.37, 0.4), lum(c2) > 0.05 ? 0 : 0.6) : c1;
}
function crewSlot(c, W) {
  const T = W.T, P = T.pit, g = P.sign, b = sampleTrack(T, P.sEntry + c.boxRel, {}), dBox = g * (P.laneOff + 3.4);
  const sl = { car: c, g, cx: b.x + b.nx * dBox, cy: b.y + b.ny * dBox, h: b.h, yaw: Math.atan2(b.ty, b.tx), members: [], props: [], t0: W.time, tStop: null, tRel: null, team: crewSuit(c.team), half: P.boxSpacing * 0.42 };
  // wheel centres from the car's own model (falls back to the 2026 regulation layout)
  let wh = [[1.97, 0.83], [1.97, -0.83], [-1.63, 0.8], [-1.63, -0.8]];
  const v = R3.cars.find(x => x.car === c);
  if (v) { v.root.updateMatrixWorld(true); wh = v.pivots.map(pv => { const q = v.root.worldToLocal(pv.getWorldPosition(new THREE.Vector3())); return [q.x, -q.z]; }); }
  sl.wh = wh;
  const aF = Math.max(wh[0][0], wh[1][0]), aR = Math.min(wh[2][0], wh[3][0]), wing = c.pitWing != null ? c.pitWing : (c.damage || 0) > 0.05;
  const home = (a, l) => [clamp(a, -sl.half, sl.half), g * (5.3 + Math.abs(l) * 0.1)];
  const face = (fa, fl, ta, tl) => Math.atan2(tl - fl, ta - fa);
  const add = (role, st, pose, extra) => { const m = Object.assign({ role, st, home: home(st[0], st[1]), pose, delay: Math.random() * 0.9 }, extra); m.fc = face(st[0], st[1], m.look ? m.look[0] : 0, m.look ? m.look[1] : 0); sl.members.push(m); return m; };
  wh.forEach(([a, l], i) => {
    const s = Math.sign(l) || 1, fr = i < 2 ? 1 : -1;
    add('gun', [a, l + s * 0.62], 'stand', { wheel: i, look: [a, l] });
    add('off', [a + fr * 0.66, l + s * 1.0], 'stand', { wheel: i, look: [a, l] });
    add('on', [a - fr * 0.66, l + s * 1.05], 'carry', { wheel: i, look: [a, l] });
  });
  add('fjack', [aF + 1.95, 0], 'stand', { look: [aF, 0] });
  add('rjack', [aR - 2.05, 0], 'stand', { look: [0, 0], wait: [aR - 2.3, g * 1.9] });
  add('stab', [0.3, 1.35], 'stand', { look: [0.3, 0] }); add('stab', [0.3, -1.35], 'stand', { look: [0.3, 0] });
  add('rel', [aF + 1.25, -g * 1.95], 'stand', { look: [aF + 1.25, 0] });
  if (wing) { add('wing', [aF + 1.15, 0.95], 'carry', { look: [aF + 1.15, 0] }); add('wing', [aF + 1.15, -0.95], 'carry', { look: [aF + 1.15, 0] }); }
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
  if (m.wait && sl.tStop != null) { const k = clamp((t - sl.tStop - 0.05) / 0.35, 0, 1); a = lerp(m.wait[0], m.st[0], k); l = lerp(m.wait[1], m.st[1], k); if (k > 0 && k < 1) { moving = true; dir = Math.atan2(m.st[1] - m.wait[1], m.st[0] - m.wait[0]); } }
  if (m.side && t > m.side[2]) { const k = clamp((t - m.side[2]) / 0.3, 0, 1); a = lerp(a, m.side[0], k); l = lerp(l, m.side[1], k); }
  if (m.reach && t > m.reach[2] && t < m.reach[3]) { const k = Math.min(1, (t - m.reach[2]) / 0.12, (m.reach[3] - t) / 0.18); a = lerp(a, m.reach[0], k); l = lerp(l, m.reach[1], k); }
  if (sl.tRel != null) {
    const b0 = sl.tRel + 0.9 + m.delay * 0.6, dBack = Math.hypot(m.home[0] - a, m.home[1] - l), b1 = b0 + dBack / 2.4;
    if (t > b0) { const k = Math.min(1, (t - b0) / Math.max(0.01, b1 - b0)); dir = Math.atan2(m.home[1] - l, m.home[0] - a); a = lerp(a, m.home[0], k); l = lerp(l, m.home[1], k); moving = k < 1; if (k >= 1) m.done = true; }
  }
  return { a, l, moving, dir };
}
function crewPut(kind, sl, a, l, y, yawL, color, sz) {
  const M = CREW.mesh[kind]; if (M.count >= M.instanceMatrix.count) return;
  const ca = Math.cos(sl.yaw), sa = Math.sin(sl.yaw), x = sl.cx + ca * a - sa * l, yy = sl.cy + sa * a + ca * l;
  _cp.set(x, sl.h + y, -yy); _cq.setFromAxisAngle(_cy, sl.yaw + yawL); _cs.set(1, 1, sz || 1);
  _cm.compose(_cp, _cq, _cs); M.setMatrixAt(M.count, _cm); M.setColorAt(M.count, color || sl.team); M.count++;
}
function updatePitCrew(W) {
  if (!CREW.mesh || !W || !W.T.pit) return;
  const T = W.T, P = T.pit, t = W.time;
  if (CREW.lastT != null && t < CREW.lastT - 0.05) { CREW.slots.length = 0; for (const c of W.cars) c.pitVis = null; }   // flashback / restart
  CREW.lastT = t;
  for (const c of W.cars) {
    if (!c.pitState || c.retired || c.boxRel == null || CREW.slots.some(s => s.car === c)) continue;
    const toBox = c.boxRel - fwdDist(T, P.sEntry, c.s);
    if (c.pitState === 1 && toBox < 240 && toBox > -1 && CREW.slots.length < CREW.max) CREW.slots.push(crewSlot(c, W));
  }
  for (const k of CREW_KINDS) CREW.mesh[k].count = 0;
  const cams = R3.views.map(v => v.cam.position);
  for (let si = CREW.slots.length - 1; si >= 0; si--) {
    const sl = CREW.slots[si], c = sl.car;
    if (c.pitState === 2 && sl.tStop == null) {
      const pl = c.pitPlan && W.time - c.pitPlan.t0 < 60 ? c.pitPlan : { t0: t, pen: 0, total: 2.4, wing: false, slow: -1, slowT: 0 };
      sl.tStop = pl.t0; sl.plan = pl;
      const w0 = pl.t0 + pl.pen, wEnd = pl.t0 + pl.total;
      sl.w0 = w0; sl.wEnd = wEnd;
      for (const m of sl.members) {
        if (m.role === 'off') m.reach = [sl.wh[m.wheel][0] + (m.wheel < 2 ? 0.25 : -0.25), sl.wh[m.wheel][1] + Math.sign(sl.wh[m.wheel][1]) * 0.62, w0 + 0.32, w0 + 0.52];
        if (m.role === 'off') m.side = [m.st[0] + (m.wheel < 2 ? 0.25 : -0.25), m.st[1] + Math.sign(m.st[1]) * 0.7, w0 + 0.55];
        if (m.role === 'fjack') m.side = [m.st[0] + 0.3, sl.g * 1.8, wEnd - 0.32];
        if (m.role === 'rjack') m.side = [m.st[0] - 0.4, m.st[1], wEnd - 0.3];
        if (m.role === 'on') { const sw = pl.slow === m.wheel ? pl.slowT : 0; m.fit = [w0 + 0.72 + sw, w0 + 1.05 + sw]; m.reach = [sl.wh[m.wheel][0] - (m.wheel < 2 ? 0.2 : -0.2), sl.wh[m.wheel][1] + Math.sign(sl.wh[m.wheel][1]) * 0.66, m.fit[0], m.fit[1] + 0.15]; }
        if (m.role === 'gun') m.until = w0 + 1.45 + (pl.slow === m.wheel ? pl.slowT : 0);
        if (m.role === 'wing') m.reach = [sl.aF + 0.95, m.st[1] * 0.75, w0 + 0.3, wEnd - 1.1];
      }
    }
    if (sl.tStop != null && c.pitState !== 2 && sl.tRel == null) sl.tRel = t;
    if (sl.tStop == null && (!c.pitState || c.retired)) sl.tRel = sl.tRel ?? t;
    if (c.retired || STATE.W !== W) { CREW.slots.splice(si, 1); c.pitVis = null; continue; }
    // car on the jacks, wheels off between "old tyre out" and "new tyre on"
    if (sl.tStop != null && sl.tRel == null) {
      const lift = Math.min(clamp((t - sl.w0 - 0.05) / 0.18, 0, 1), clamp((sl.wEnd - 0.12 - t) / 0.2, 0, 1));
      const off = sl.members.filter(m => m.role === 'on').map(m => t > sl.w0 + 0.45 && t < m.fit[1]);
      c.pitVis = { lift, off: [0, 1, 2, 3].map(i => off[sl.members.filter(m => m.role === 'on').findIndex(m => m.wheel === i)]) };
    } else c.pitVis = null;
    // draw only crews near a camera; the state machine above keeps running either way
    let near = false; for (const p of cams) { const dx = p.x - sl.cx, dz = p.z + sl.cy; if (dx * dx + dz * dz < 320 * 320) near = true; }
    let allHome = sl.tRel != null;
    for (const m of sl.members) {
      const s = crewMember(sl, m, t); if (!m.done) allHome = false;
      if (!near || (m.done && sl.tRel != null)) continue;
      let pose = m.pose, yawL = s.moving ? s.dir : m.fc;
      const stopped = sl.tStop != null && sl.tRel == null, working = stopped && t >= sl.w0;
      if ((m.role === 'gun' || m.role === 'stab') && working && t < (m.until || sl.wEnd - 0.2)) pose = 'kneel';
      if (m.role === 'off' && (t > sl.w0 + 0.5 || sl.tRel != null) && sl.tStop != null) pose = 'carry';
      if (m.role === 'on' && sl.tStop != null && t > (m.fit ? m.fit[1] : 1e9)) pose = 'stand';
      if (m.role === 'wing' && working && t > sl.wEnd - 1.1 && sl.tRel == null) pose = 'stand';
      if (s.moving && pose !== 'carry') pose = (Math.floor(t * 3.4 + m.delay * 7) & 1) ? 'walk1' : 'walk2';
      const bob = s.moving ? Math.abs(Math.sin(t * 10.7 + m.delay * 9)) * 0.03 : 0;
      crewPut(pose, sl, s.a, s.l, bob, yawL);
      const hand = (d, y) => [s.a + Math.cos(yawL) * d, s.l + Math.sin(yawL) * d, y];
      const cmpNew = COMPOUNDS[(sl.plan && c.compound) || c.nextCompound || 'M'];
      // props carried by this member
      if (m.role === 'on' && !(sl.tStop != null && t > m.fit[1])) {
        let p = hand(0.45, 0.98);
        if (m.fit && t > m.fit[0]) { const k = clamp((t - m.fit[0]) / (m.fit[1] - m.fit[0]), 0, 1), w = sl.wh[m.wheel]; p = [lerp(p[0], w[0], k), lerp(p[1], w[1], k), lerp(p[2], 0.36, k)]; }
        crewPut('tyre', sl, p[0], p[1], p[2], 0, _ccol.set(cmpNew.color));
      }
      if (m.role === 'off' && sl.tStop != null && t > sl.w0 + 0.45) {
        const w = sl.wh[m.wheel], k = clamp((t - sl.w0 - 0.45) / 0.12, 0, 1), hp = hand(0.45, 0.98);
        crewPut('tyre', sl, lerp(w[0], hp[0], k), lerp(w[1], hp[1], k), lerp(0.36, hp[2], k), 0, _ccol.set(COMPOUNDS[(sl.plan && sl.plan.oldCmp) || 'M'].color));
      }
      if (m.role === 'fjack' || m.role === 'rjack') crewPut('jack', sl, ...hand(0.22, 0), yawL, _ccol.set(c.team.c2 || '#dddddd'));
      if (m.role === 'rel' && !(sl.tRel != null && t > sl.tRel + 2)) {        // release lights under the boom, in the driver's eyeline: red until the crew is clear
        const go = sl.tStop != null && (t > sl.wEnd - 0.15 || sl.tRel != null);
        crewPut('lolli', sl, 3.05, -sl.g * 0.15, 2.25, Math.PI, _ccol.set(go ? '#19d45a' : '#ff2a2a'));
      }
      if (m.role === 'wing' && m.st[1] > 0 && !(sl.tStop != null && t > sl.wEnd - 1.1 && sl.tRel == null)) {
        const r = m.reach && t > m.reach[2] && t < m.reach[3];
        crewPut('wing', sl, r ? sl.aF + 0.55 : s.a + 0.35, 0, r ? 0.05 : 0.85, 0, sl.team);
      }
    }
    if (allHome && sl.tRel != null && t > sl.tRel + 1.5) CREW.slots.splice(si, 1);
  }
  for (const k of CREW_KINDS) { const M = CREW.mesh[k]; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; }
}


// ---------------- circuit landmarks: the structures you recognise each venue by (built once, merged, static) ----------------
const LANDMARKS = {
  monza: [['banking', 0.60, 230]], suzuka: [['wheel', 0.10, 200, { r: 30 }]], singapore: [['wheel', 0.30, 230, { r: 68 }], ['skypark', 0.55, 330]],
  lasvegas: [['sphere', 0.45, 190]], yasmarina: [['gridhotel', 0.62, 95]], austin: [['tower', 0.06, 170]], monaco: [['yachts', 0.86, 55]],
  baku: [['flames', 0.25, 420]], mexico: [['stadium', 0.86, 140]],
  melbourne: [['lake', 0.3, 120]], shanghai: [['leafstand', 0.98, 90]], jeddah: [['fountain', 0.5, 300]], sakhir: [['saddletower', 0.02, 110]],
  miami: [['stadium2', 0.4, 160]], montreal: [['biosphere', 0.35, 200]], barcelona: [['terraces', 0.25, 90]], budapest: [['terraces', 0.15, 90]],
  spielberg: [['bull', 0.2, 80]], silverstone: [['wingbuilding', 0.5, 90]], spa: [['forest', 0.25, 160]], zandvoort: [['dunes', 0.5, 140]],
  madrid: [['expo', 0.4, 140]], sepang: [['leafstand', 0.84, 90]], saopaulo: [['hillhouses', 0.3, 180]], lusail: [['floodtowers', 0.6, 110]],
};
// Pit keep-out: everything the cars use to get into, along and out of the pits (entry corridor, lane, garages,
// exit corridor) as a hash of sample points. Grandstands, landmarks, boards, gantries and buildings test against it
// so nothing is ever built where a car drives into the pit lane.
function pitKeepOut(T) {
  if (T._pitKO) return T._pitKO;
  const P = T.pit, N = T.N, sg = P.sign, cell = 12, grid = new Map(), key = (a, b) => a * 100003 + b, pts = [];
  const pw = i => sg > 0 ? T.wl[i] : T.wr[i], garageEnd = P.laneOff + 7.5 + 13.5 + 3;
  for (let i = 0; i < N; i++) {
    let rel = P.rel(i); if (rel > T.L - 40) rel -= T.L;
    if (rel < -40 || rel > P.len + 40) continue;
    const lane = rel >= P.rampIn && rel <= P.len - P.rampOut, d1 = lane ? garageEnd : P.outerOff + 4;
    for (let d = pw(i); d <= d1 + 0.01; d += Math.min(3, Math.max(0.5, d1 - d))) {
      const x = T.x[i] + T.nx[i] * sg * d, y = T.y[i] + T.ny[i] * sg * d, k = key(Math.floor(x / cell), Math.floor(y / cell));
      let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(x, y); pts.push(x, y);
      if (d >= d1) break;
    }
    if (P.tunnel && rel > P.tunnel.cross) for (let k = -2; k <= 2; k++) {   // the exit road on the far side
      const d = P.tunnel.d(Math.min(rel, P.len)) + k * 3, x = T.x[i] + T.nx[i] * d, y = T.y[i] + T.ny[i] * d, kk = key(Math.floor(x / cell), Math.floor(y / cell));
      let l = grid.get(kk); if (!l) grid.set(kk, l = []); l.push(x, y); pts.push(x, y);
    }
  }
  const free = (x, y, r = 0) => {
    const R = r + 2.4, cx = Math.floor(x / cell), cy = Math.floor(y / cell), n = Math.ceil(R / cell);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const l = grid.get(key(cx + a, cy + b)); if (l) for (let j = 0; j < l.length; j += 2) { const dx = l[j] - x, dy = l[j + 1] - y; if (dx * dx + dy * dy < R * R) return false; } }
    return true;
  };
  return (T._pitKO = { free, pts });
}
// Road keep-out: the racing surface of the whole lap (kerbs and a metre of margin included) as a hash of sample points.
// Grandstands, garages, boards, gantries, posts and bridge piers built beside one section test against it, so nothing
// ever stands on another section that runs past (hairpins, parallel straights, the pit straight after the last corner,
// crossovers). `near`/`win` skip the section an object belongs to (its own road edge is right next to it).
function roadKeepOut(T) {
  if (T._roadKO) return T._roadKO;
  const N = T.N, cell = 8, grid = new Map(), key = (a, b) => a * 100003 + b, step = 1.8;
  for (let i = 0; i < N; i++) {
    const d0 = -(T.wr[i] + 1.4), d1 = T.wl[i] + 1.4;
    for (let d = d0; ; d += step) {
      const dd = Math.min(d, d1), x = T.x[i] + T.nx[i] * dd, y = T.y[i] + T.ny[i] * dd, k = key(Math.floor(x / cell), Math.floor(y / cell));
      let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(x, y, i);
      if (dd >= d1) break;
    }
  }
  const pad = Math.max(step / 2, T.ds * 0.6) + 0.2;
  const free = (x, y, r = 0, near = -1, win = 0) => {
    const R = r + pad, cx = Math.floor(x / cell), cy = Math.floor(y / cell), n = Math.ceil(R / cell), wn = win / T.ds;
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const l = grid.get(key(cx + a, cy + b)); if (!l) continue;
      for (let j = 0; j < l.length; j += 3) {
        const dx = l[j] - x, dy = l[j + 1] - y; if (dx * dx + dy * dy >= R * R) continue;
        if (near >= 0) { const di = Math.abs(l[j + 2] - near), cd = Math.min(di, N - di); if (cd < wn) continue; }
        return false;
      }
    }
    return true;
  };
  return (T._roadKO = { free });
}
// Exact test: is (x, y) on the tarmac (between the white lines) of a section more than `win` metres along the lap from i?
// Used to drop the bits of barrier, fence and kerb that fold across the road on the inside of very tight hairpins.
function onOtherRoad(T, x, y, i, win) {
  if (!T._clGrid) { const g = new Map(), c = 16; for (let j = 0; j < T.N; j++) { const k = Math.floor(T.x[j] / c) * 100003 + Math.floor(T.y[j] / c); let l = g.get(k); if (!l) g.set(k, l = []); l.push(j); } T._clGrid = g; }
  const c = 16, cx = Math.floor(x / c), cy = Math.floor(y / c), wn = win / T.ds, N = T.N;
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const l = T._clGrid.get((cx + a) * 100003 + cy + b); if (!l) continue;
    for (const j of l) {
      const di = Math.abs(j - i), cd = Math.min(di, N - di); if (cd < wn) continue;
      const dx = x - T.x[j], dy = y - T.y[j], along = dx * T.tx[j] + dy * T.ty[j]; if (Math.abs(along) > T.ds * 0.55) continue;
      const d = dx * T.nx[j] + dy * T.ny[j]; if (d < T.wl[j] - 0.1 && d > -T.wr[j] + 0.1 && Math.abs(T.h[j] - T.h[i]) < 4) return true;
    }
  }
  return false;
}
// where each landmark sits: outside the circuit, clear of every part of the track (shared with the scenery pass so buildings and trees keep out of its footprint and sight line)
const LM_NEED = { banking: 60, skypark: 120, sphere: 70, gridhotel: 60, tower: 40, yachts: 45, flames: 60, stadium: 110, lake: 110, leafstand: 135, fountain: 150,
  saddletower: 30, stadium2: 140, biosphere: 95, terraces: 70, bull: 30, wingbuilding: 90, forest: 150, dunes: 120, expo: 120, hillhouses: 120, floodtowers: 105 };
function landmarkSpots(T) {
  const list = LANDMARKS[T.def.id]; if (!list) return [];
  if (T._lmSpots) return T._lmSpots;
  const N = T.N; let cx = 0, cy = 0; for (let i = 0; i < N; i++) { cx += T.x[i]; cy += T.y[i]; } cx /= N; cy /= N;
  const clearOf = (x, y, r) => { for (let i = 0; i < N; i += 3) { const dx = T.x[i] - x, dy = T.y[i] - y; if (dx * dx + dy * dy < r * r) return false; } return true; };
  return (T._lmSpots = list.map(([kind, frac, dist0, o = {}]) => {
    const i = trackIdx(T, frac * T.L), side = Math.sign(T.nx[i] * (T.x[i] - cx) + T.ny[i] * (T.y[i] - cy)) || 1;
    const ox = T.nx[i] * side, oy = T.ny[i] * side, need = kind === 'wheel' ? (o.r || 30) + 25 : LM_NEED[kind] || 60;
    const ko = pitKeepOut(T); let dist = dist0; while (dist < 900 && !(clearOf(T.x[i] + ox * dist, T.y[i] + oy * dist, need) && ko.free(T.x[i] + ox * dist, T.y[i] + oy * dist, need))) dist += 20;
    return { kind, o, i, ox, oy, need, dist, px: T.x[i] + ox * dist, py: T.y[i] + oy * dist };
  }));
}
function buildLandmarks(T, G, add, night) {
  R3.landmarks = []; const list = LANDMARKS[T.def.id]; if (!list) return;
  const K = new Kit(), GL = new Kit(), groundY = R3.groundY;
  const M4 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const box = (kit, M, x, y, z, sx, sy, sz, col, pbr) => kit.add(new THREE.BoxGeometry(sx, sy, sz), col, pbr || [0.6, 0.1, 0], M.clone().multiply(M4(x, y, z)));
  const rod = (kit, M, a, b, r, col, pbr) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    kit.add(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 6), col, pbr || [0.4, 0.6, 0], M.clone().multiply(new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)))); };
  for (const { kind, o, i, ox, oy, dist, px, py } of landmarkSpots(T)) {
    const base = lerp(T.h[i] - 0.3, groundY, clamp((dist - 40) / 80, 0, 1));
    const Z = new THREE.Vector3(ox, 0, -oy), X = new THREE.Vector3(Z.z, 0, -Z.x), M = new THREE.Matrix4().makeBasis(X, new THREE.Vector3(0, 1, 0), Z).setPosition(px, base, -py);
    R3.landmarks.push({ kind, x: px, y: py, h: base, tx: T.x[i], ty: T.y[i], th: T.h[i], dist });
    if (kind === 'wheel') {                                        // observation / Ferris wheel facing the circuit
      const R = o.r, hy = R + 7, pal = ['#e94b3c', '#f2c12e', '#2f9be0', '#3cc47c', '#f07ab8', '#ffffff'];
      K.add(new THREE.TorusGeometry(R, Math.max(0.6, R * 0.025), 6, 72), '#dfe3e8', [0.4, 0.7, 0], M.clone().multiply(M4(0, hy, 0)));
      K.add(new THREE.TorusGeometry(R * 0.96, Math.max(0.4, R * 0.015), 6, 72), '#c9ced6', [0.4, 0.7, 0], M.clone().multiply(M4(0, hy, 0)));
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; rod(K, M, [0, hy, 0], [Math.cos(a) * R, hy + Math.sin(a) * R, 0], Math.max(0.12, R * 0.004), '#cfd4db'); }
      const nC = Math.round(R * 0.9); for (let k = 0; k < nC; k++) { const a = k / nC * Math.PI * 2; box(K, M, Math.cos(a) * (R + 1.6), hy + Math.sin(a) * (R + 1.6), 0, R * 0.07, R * 0.08, R * 0.06, pal[k % pal.length], [0.35, 0.2, 1]); }
      for (const s of [-1, 1]) for (const z of [-R * 0.18, R * 0.18]) rod(K, M, [s * R * 0.42, 0, z], [0, hy, 0], Math.max(0.5, R * 0.018), '#b7bdc6');
      box(K, M, 0, hy, 0, R * 0.08, R * 0.08, R * 0.3, '#8f959e');
      if (night) for (let k = 0; k < 72; k++) { const a = k / 72 * Math.PI * 2; box(GL, M, Math.cos(a) * R, hy + Math.sin(a) * R, 0.9, 0.6, 0.6, 0.3, pal[k % 4]); }
    } else if (kind === 'sphere') {                                  // a giant LED sphere: lights the night sky
      const R = 56, tex = canvasTex(1024, 512, g => { const gr = g.createLinearGradient(0, 0, 1024, 512); gr.addColorStop(0, '#0b2a6f'); gr.addColorStop(0.45, '#1b8fd6'); gr.addColorStop(0.7, '#f39c34'); gr.addColorStop(1, '#d6246e'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512); g.fillStyle = 'rgba(255,255,255,.35)'; for (let y = 6; y < 512; y += 12) for (let x = (y / 12 % 2) * 6; x < 1024; x += 12) g.fillRect(x, y, 3, 3); });
      const sph = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 28), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: night ? 0xffffff : 0x9a9a9a }));
      sph.applyMatrix4(M.clone().multiply(M4(0, R * 0.92, 0))); G.add(sph);
      K.add(new THREE.CylinderGeometry(R * 0.55, R * 0.62, 6, 32), '#2a2d33', [0.7, 0.2, 0], M.clone().multiply(M4(0, 3, 0)));
    } else if (kind === 'banking') {                                 // the old banked oval: a steep concrete wall-of-death curve on pillars
      const rI = 300, w = 13, pos = [], idx = [], seg = 60, a0 = -0.62, a1 = 0.62;
      for (let k = 0; k <= seg; k++) { const a = lerp(a0, a1, k / seg); for (const [r, h] of [[rI, 0.5], [rI + w * 0.55, 3.2], [rI + w, 9.5]]) pos.push(Math.sin(a) * r, h, rI - Math.cos(a) * r); if (k < seg) for (let c = 0; c < 2; c++) { const p = k * 3 + c; idx.push(p, p + 3, p + 1, p + 1, p + 3, p + 4, p, p + 1, p + 3, p + 1, p + 4, p + 3); } }   // both faces
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setIndex(idx); bg.computeVertexNormals();
      K.add(bg, '#a49d90', [0.95, 0, 0], M);
      for (let k = 0; k <= 30; k++) { const a = lerp(a0, a1, k / 30), r = rI + w + 0.4; box(K, M, Math.sin(a) * r, 4.6, rI - Math.cos(a) * r, 0.9, 9.2, 0.9, '#8f897d'); rod(K, M, [Math.sin(a) * r, 10.6, rI - Math.cos(a) * r], [Math.sin(lerp(a0, a1, Math.min(30, k + 1) / 30)) * r, 10.6, rI - Math.cos(lerp(a0, a1, Math.min(30, k + 1) / 30)) * r], 0.08, '#c8ccd2'); }
    } else if (kind === 'tower') {                                   // observation tower with its fan of red lines
      K.add(new THREE.CylinderGeometry(2.2, 3.4, 76, 14), '#eef0f2', [0.5, 0.1, 0], M.clone().multiply(M4(0, 38, 0)));
      K.add(new THREE.CylinderGeometry(7, 6, 4, 16), '#dfe3e8', [0.3, 0.3, 0], M.clone().multiply(M4(0, 74, 0)));
      for (let k = 0; k < 19; k++) { const a = -Math.PI / 2 + (k / 18 - 0.5) * Math.PI * 0.95; rod(K, M, [0, 72, 0], [Math.cos(a) * 30, 0, Math.sin(a) * 30], 0.25, '#d7262b', [0.5, 0.1, 0]); }
    } else if (kind === 'skypark') {                                 // three towers joined by a ship-shaped deck on the roof
      for (const x of [-48, 0, 48]) { box(K, M, x, 98, 0, 30, 196, 24, '#9fb0c0', [0.15, 0.6, 1]); if (night) for (let f = 6; f < 190; f += 7) box(GL, M, x, f, -12.2, 26, 1.6, 0.2, '#ffe3a8'); }
      box(K, M, 0, 200, 0, 196, 7, 40, '#e6e9ee', [0.3, 0.3, 0]); box(K, M, 108, 199, 0, 26, 5, 30, '#e6e9ee', [0.3, 0.3, 0]);
      if (night) box(GL, M, 0, 197, -20.2, 190, 1.2, 0.3, '#9fd8ff');
    } else if (kind === 'gridhotel') {                               // hotel under a lit lattice canopy
      for (const x of [-52, 52]) box(K, M, x, 22, 0, 90, 44, 26, '#d9dde3', [0.2, 0.5, 1]);
      const arc = (u) => [lerp(-100, 100, u), 44 + 26 * Math.sin(Math.PI * u), 0];
      for (let z = -16; z <= 16; z += 4) for (let k = 0; k < 24; k++) { const a = arc(k / 24), b = arc((k + 1) / 24); rod(night ? GL : K, M, [a[0], a[1], z], [b[0], b[1], z], 0.25, night ? (z % 8 ? '#7b5cff' : '#2fd0ff') : '#b8bec7'); }
      for (let k = 0; k <= 24; k += 2) { const a = arc(k / 24); rod(night ? GL : K, M, [a[0], a[1], -16], [a[0], a[1], 16], 0.22, night ? '#3fa9ff' : '#b8bec7'); }
    } else if (kind === 'yachts') {                                  // the harbour: water and a row of superyachts
      const water = new THREE.Mesh(new THREE.PlaneGeometry(320, 110), new THREE.MeshStandardMaterial({ color: 0x1d4f6b, roughness: 0.12, metalness: 0.35 }));
      water.rotation.x = -Math.PI / 2; water.applyMatrix4(M.clone().multiply(M4(0, 0.3, 45))); G.add(water);
      for (let k = 0; k < 12; k++) { const x = -140 + k * 25 + (k % 2) * 6, z = k % 2 ? 62 : 28, L = 28 + (k * 7) % 14;
        box(K, M, x, 1.2, z, 7, 3.2, L, '#f4f6f8', [0.25, 0.2, 1]); box(K, M, x, 3.6, z - 2, 5.6, 2.4, L * 0.55, '#ffffff', [0.25, 0.2, 1]); box(K, M, x, 5.6, z - 3, 4.2, 1.8, L * 0.32, '#f0f2f4', [0.25, 0.2, 1]);
        box(night ? GL : K, M, x, 3.6, z - 2, 5.7, 0.7, L * 0.5, night ? '#ffe7b0' : '#20384d'); }
    } else if (kind === 'flames') {                                  // three flame-shaped towers
      for (const [x, h] of [[-55, 170], [0, 190], [55, 160]]) {
        const pts = []; for (let k = 0; k <= 14; k++) { const t = k / 14; pts.push(new THREE.Vector2(22 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t * 0.85) + 1, t * h)); }
        K.add(new THREE.LatheGeometry(pts, 24), '#4c6f93', [0.1, 0.8, 1], M.clone().multiply(M4(x, 0, 0)));
        if (night) GL.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p.x + 0.4, p.y)), 24, -0.6, 1.2), '#ff7a1a', [0, 0, 0], M.clone().multiply(M4(x, 0, 0)));
      }
    } else if (kind === 'stadium') {                                 // the stadium section: a bowl of stands
      const pts = []; for (let k = 0; k <= 10; k++) pts.push(new THREE.Vector2(70 + k * 4, k * 2.6), new THREE.Vector2(70 + (k + 1) * 4, k * 2.6));
      K.add(new THREE.LatheGeometry(pts, 48, Math.PI * 0.15, Math.PI * 1.1), '#7d8590', [0.9, 0, 0], M.clone().multiply(M4(0, 0, 90)));
      for (let k = 0; k < 10; k++) K.add(new THREE.LatheGeometry([new THREE.Vector2(72 + k * 4, k * 2.6 + 0.3), new THREE.Vector2(73.5 + k * 4, k * 2.6 + 1.6)], 48, Math.PI * 0.15, Math.PI * 1.1), ['#d7262b', '#2f9be0', '#f2c12e', '#3cc47c'][k % 4], [0.9, 0, 0], M.clone().multiply(M4(0, 0, 90)));
    } else if (kind === 'lake') {                                    // park lake with a boathouse and rowing boats
      const water = new THREE.Mesh(new THREE.CircleGeometry(55, 48), new THREE.MeshStandardMaterial({ color: 0x2f5f6e, roughness: 0.15, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
      water.rotation.x = -Math.PI / 2; water.scale.set(1.6, 1, 1); water.applyMatrix4(M.clone().multiply(M4(0, 0.3, 40))); G.add(water);
      box(K, M, -96, 4, 20, 22, 8, 14, '#c9b79c'); box(K, M, -96, 9, 20, 25, 2, 17, '#7a4a32');
      for (let k = 0; k < 14; k++) box(K, M, -60 + k * 9, 0.55, 30 + (k % 3) * 16, 1.2, 0.5, 9, ['#ffffff', '#e94b3c', '#2f9be0'][k % 3]);
    } else if (kind === 'leafstand') {                               // main grandstand under two leaf-shaped roofs
      box(K, M, 0, 9, 25, 220, 18, 24, '#8d96a3');
      for (const s of [-1, 1]) { const L = new THREE.Matrix4().makeRotationZ(s * 0.18); K.add(new THREE.BoxGeometry(130, 1.6, 46), '#e8ecf1', [0.3, 0.4, 1], M.clone().multiply(M4(s * 62, 34, 22)).multiply(L)); rod(K, M, [s * 30, 18, 22], [s * 30, 30, 22], 1.2, '#b9bec6'); rod(K, M, [s * 95, 18, 22], [s * 95, 40, 22], 1.2, '#b9bec6'); }
    } else if (kind === 'fountain') {                                // the giant sea fountain
      const water = new THREE.Mesh(new THREE.CircleGeometry(118, 48), new THREE.MeshStandardMaterial({ color: 0x1f6277, roughness: 0.1, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
      water.rotation.x = -Math.PI / 2; water.applyMatrix4(M.clone().multiply(M4(0, 0.3, 30))); G.add(water);
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 9, 260, 16, 1, true), new THREE.MeshBasicMaterial({ color: night ? 0xcfe9ff : 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
      jet.applyMatrix4(M.clone().multiply(M4(0, 130, 30))); G.add(jet);
      const top = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
      top.applyMatrix4(M.clone().multiply(M4(0, 262, 30))); G.add(top);
    } else if (kind === 'saddletower') {                             // the circuit's VIP tower with its tilted crown
      box(K, M, 0, 30, 0, 26, 60, 26, '#d8d2c4', [0.4, 0.2, 0]); for (let f = 4; f < 58; f += 5) box(night ? GL : K, M, 0, f, -13.1, 22, 1.4, 0.3, night ? '#ffd9a0' : '#3d5a73');
      K.add(new THREE.BoxGeometry(40, 3, 40), '#f2efe8', [0.3, 0.2, 0], M.clone().multiply(M4(0, 64, 0)).multiply(new THREE.Matrix4().makeRotationX(0.25)));
    } else if (kind === 'biosphere') {                               // geodesic sphere beside the rowing basin
      const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(38, 3), new THREE.MeshStandardMaterial({ color: 0xd9dee5, wireframe: true, metalness: 0.6, roughness: 0.4 }));
      ico.applyMatrix4(M.clone().multiply(M4(0, 30, 0))); G.add(ico);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(110, 24), new THREE.MeshStandardMaterial({ color: 0x2c5a6b, roughness: 0.12, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
      water.rotation.x = -Math.PI / 2; water.applyMatrix4(M.clone().multiply(M4(0, 0.3, 58))); G.add(water);
    } else if (kind === 'terraces') {                                // hillside terraces packed with fans
      const pal = ['#d7262b', '#2f9be0', '#f2c12e', '#3cc47c', '#ffffff', '#f07ab8'];
      for (let r = 0; r < 12; r++) { box(K, M, 0, r * 2.4 + 1.2, r * 4, 180, 2.4, 4.4, '#7e8a72'); for (let c = 0; c < 30; c++) box(K, M, -87 + c * 6, r * 2.4 + 2.9, r * 4 - 0.6, 5.2, 1, 1.4, pal[(r * 7 + c) % pal.length], [0.9, 0, 0]); }
    } else if (kind === 'bull') {                                    // the giant steel bull on the hillside
      const st = '#8f959e', p = [0.35, 0.8, 0];
      box(K, M, 0, 13, 0, 22, 9, 8, st, p); box(K, M, 13, 15, 0, 7, 6, 6, st, p); box(K, M, 17, 13.5, 0, 4, 4, 4.5, st, p);
      for (const [x, z] of [[-8, -2.6], [-8, 2.6], [7, -2.6], [7, 2.6]]) box(K, M, x, 4.5, z, 2.2, 9, 2.2, st, p);
      for (const z of [-2.2, 2.2]) rod(K, M, [16, 18, z], [19, 22, z * 2.2], 0.6, '#d9dde3'); rod(K, M, [-11, 15, 0], [-15, 8, 0], 0.35, st);
      box(K, M, 0, 0.5, 0, 40, 1, 14, '#5c6066');
    } else if (kind === 'wingbuilding') {                            // long pit-and-paddock building with a wave-shaped roof
      box(K, M, 0, 8, 0, 300, 16, 22, '#d9dde3', [0.25, 0.4, 1]);
      const pos = [], idx = [], seg = 60;
      for (let k = 0; k <= seg; k++) { const x = -155 + k * 310 / seg, y = 17 + 3 * Math.sin(k / seg * Math.PI * 3); pos.push(x, y, -14, x, y + 1.5, 14); if (k < seg) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals(); K.add(rg, '#f4f6f8', [0.25, 0.6, 1], M);
    } else if (kind === 'forest') {                                  // Ardennes: steep forested hills
      for (let h = 0; h < 5; h++) { const hx = -200 + h * 100, hz = 60 + (h % 2) * 70, R = 70 + (h * 23) % 40;
        K.add(new THREE.SphereGeometry(R, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#3f5a33', [1, 0, 0], M.clone().multiply(M4(hx, -R * 0.35, hz)).multiply(new THREE.Matrix4().makeScale(1, 0.75, 1)));
        for (let t = 0; t < 34; t++) { const a = t * 2.4, r = R * (0.15 + 0.8 * ((t * 37) % 100) / 100), x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r, y = -R * 0.35 + 0.75 * Math.sqrt(Math.max(0, R * R - r * r)); K.add(new THREE.ConeGeometry(3.5, 16, 6), '#22381f', [1, 0, 0], M.clone().multiply(M4(x, y + 7, z))); } }
    } else if (kind === 'dunes') {                                   // sand dunes and the sea beyond
      for (let k = 0; k < 7; k++) K.add(new THREE.SphereGeometry(40 + (k * 13) % 25, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#d9c08f', [1, 0, 0], M.clone().multiply(M4(-180 + k * 60, -6, 50 + (k % 2) * 30)).multiply(new THREE.Matrix4().makeScale(1.4, 0.45, 1)));
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 500), new THREE.MeshStandardMaterial({ color: 0x3d6f86, roughness: 0.15, metalness: 0.3 }));
      sea.rotation.x = -Math.PI / 2; sea.applyMatrix4(M.clone().multiply(M4(0, 0.3, 380))); G.add(sea);
    } else if (kind === 'expo') {                                    // exhibition halls with barrel roofs
      for (let k = 0; k < 4; k++) { const x = -120 + k * 80; box(K, M, x, 9, 0, 70, 18, 60, '#c4c9d0', [0.5, 0.3, 0]);
        K.add(new THREE.CylinderGeometry(35, 35, 62, 20, 1, false, -Math.PI / 2, Math.PI), '#e7eaee', [0.3, 0.5, 0], M.clone().multiply(M4(x, 18, 0)).multiply(new THREE.Matrix4().makeScale(1, 0.35, 1)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))); }
    } else if (kind === 'hillhouses') {                              // colourful houses climbing the hills
      const pal = ['#e9b44c', '#d1495b', '#edae49', '#66a182', '#00798c', '#f4f1de', '#e07a5f'];
      for (let k = 0; k < 160; k++) { const x = -170 + (k % 20) * 17 + ((k * 7) % 5), r = Math.floor(k / 20), z = 30 + r * 14, y = r * 6; box(K, M, x, y + 3.5, z, 8 + (k % 3) * 2, 7 + (k % 2) * 3, 9, pal[k % pal.length], [0.85, 0, 0]); }
    } else if (kind === 'floodtowers') {                             // the night-race floodlight masts and the VIP building
      for (let k = 0; k < 5; k++) { const x = -100 + k * 50; rod(K, M, [x, 0, 0], [x, 48, 0], 0.9, '#9aa0a8'); box(K, M, x, 49, 0, 10, 4, 1, '#2b2e34'); if (night) box(GL, M, x, 49, -0.6, 9, 3, 0.2, '#fff6dc'); }
      box(K, M, 0, 10, 40, 90, 20, 30, '#e4dccb', [0.4, 0.3, 0]); for (let k = 0; k < 9; k++) K.add(new THREE.BoxGeometry(8, 1.2, 36), '#f6f3ea', [0.3, 0.3, 0], M.clone().multiply(M4(-40 + k * 10, 23, 40)).multiply(new THREE.Matrix4().makeRotationZ(0.35)));
    } else if (kind === 'stadium2') {                                // big football stadium with a canopy
      const pts = []; for (let k = 0; k <= 12; k++) pts.push(new THREE.Vector2(60 + k * 3.5, k * 2.8), new THREE.Vector2(60 + (k + 1) * 3.5, k * 2.8));
      K.add(new THREE.LatheGeometry(pts, 48), '#8a93a0', [0.9, 0, 0], M.clone().multiply(M4(0, 0, 110)));
      K.add(new THREE.CylinderGeometry(112, 112, 2, 48, 1, true), '#e8ecf1', [0.3, 0.4, 0], M.clone().multiply(M4(0, 40, 110)));
      for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.4; rod(K, M, [Math.cos(a) * 112, 40, 110 + Math.sin(a) * 112], [Math.cos(a) * 125, 62, 110 + Math.sin(a) * 125], 1.2, '#c9ced6'); }
    }
  }
  if (K.P.length) add(K.build(), pbrMaterial({ clearcoat: 0 }), true, true);
  if (GL.P.length) add(GL.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false, false);
}
// sun glare: a lens flare that follows the sun (daytime only, optional)
function sunFlare(night) {
  if (!R3.sun) return;
  if (!R3.flare) {
    const glow = canvasTex(256, 256, g => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,245,1)'); r.addColorStop(0.18, 'rgba(255,244,214,.75)'); r.addColorStop(0.5, 'rgba(255,214,160,.16)'); r.addColorStop(1, 'rgba(255,200,150,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
    const ring = canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 34, 64, 64, 62); r.addColorStop(0, 'rgba(160,200,255,0)'); r.addColorStop(0.6, 'rgba(160,210,255,.35)'); r.addColorStop(1, 'rgba(160,200,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    const fl = new Lensflare();
    fl.addElement(new LensflareElement(glow, 520, 0, new THREE.Color(1, 0.97, 0.9)));
    fl.addElement(new LensflareElement(ring, 70, 0.55, new THREE.Color(0.7, 0.85, 1)));
    fl.addElement(new LensflareElement(ring, 120, 0.75, new THREE.Color(1, 0.85, 0.7)));
    fl.addElement(new LensflareElement(ring, 50, 1.0, new THREE.Color(0.8, 1, 0.85)));
    R3.sun.add(fl); R3.flare = fl;
  }
  R3.flare.visible = !night && SETTINGS.glare !== false && R3.quality !== 'low';
}
// motion blur (optional): a light radial blur that grows with speed, as on a broadcast onboard camera
const MBLUR_SHADER = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0 }, center: { value: new THREE.Vector2(0.5, 0.55) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float strength; uniform vec2 center; varying vec2 vUv; void main(){ vec2 dir = vUv - center; float m = smoothstep(0.12, 0.65, length(dir)); vec4 acc = vec4(0.0); float w = 0.0; for (int i = 0; i < 8; i++) { float t = float(i) / 7.0, k = 1.0 - t * 0.55; acc += texture2D(tDiffuse, vUv - dir * strength * m * t) * k; w += k; } gl_FragColor = acc / w; }',
};

function buildScenery(T, G, env, groundY, night, profileV, std, add) {
  const N = T.N, q = R3.q;
  const at = (s, d, up) => { const i = trackIdx(T, s); return { x: T.x[i] + T.nx[i] * d, y: T.y[i] + T.ny[i] * d, h: T.h[i] + (up || 0), yaw: Math.atan2(T.ty[i], T.tx[i]), i }; };
  const cell = 40, grid = new Map(), key = (a, b) => a * 100003 + b;
  for (let i = 0; i < N; i += 2) { const k = key(Math.floor(T.x[i] / cell), Math.floor(T.y[i] / cell)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  const clearOf = (x, y, extra) => {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let ox = -2; ox <= 2; ox++) for (let oy = -2; oy <= 2; oy++) { const l = grid.get(key(cx + ox, cy + oy)); if (!l) continue; for (const i of l) { if (Math.hypot(x - T.x[i], y - T.y[i]) < Math.max(T.barL[i], T.barR[i], T.pit.laneOff + 24) + extra) return false; } }
    return true;
  };
  const ko = pitKeepOut(T), pitFree = ko.free, rko = roadKeepOut(T);
  const lmS = landmarkSpots(T), lmFree = (x, y) => { for (const sp of lmS) { const ax = T.x[sp.i], ay = T.y[sp.i], vx = sp.px - ax, vy = sp.py - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1), dx = x - ax - vx * t, dy = y - ay - vy * t, r = sp.need * (0.6 + 0.4 * t) + 10; if (dx * dx + dy * dy < r * r) return false; } return true; };
  // grandstands: main straight + outside of the three biggest braking zones
  const stands = [[-300, 240, -T.pit.sign]];
  if (profileV) {
    const zones = [];
    for (const a of T.apex) { let vmax = profileV[a]; for (let k = 1; k < 300; k++) { const b = (a - k + N) % N; if (profileV[b] < vmax - 0.1 && k > 20) break; vmax = Math.max(vmax, profileV[b]); } zones.push({ a, dv: vmax - profileV[a] }); }
    zones.sort((p, r) => r.dv - p.dv);
    for (const z of zones.slice(0, 4)) { const s = z.a * T.ds; stands.push([s - 140, s + 70, T.lk[z.a] > 0 ? -1 : 1]); }
  }
  const gs = new Kit(), roof = new Kit(), crowdUV = [];
  for (const [s0, s1, side] of stands) for (let s = s0; s < s1; s += 18) {
    const i = trackIdx(T, s), bar = side > 0 ? Math.min(T.barL[i], T.inL[i]) : Math.min(T.barR[i], T.inR[i]), yaw = Math.atan2(T.ty[i], T.tx[i]);
    let blocked = false; for (let r = 0; r <= 8 && !blocked; r += 2) { const p = at(s, side * (bar + 6 + r * 1.5)); if (!pitFree(p.x, p.y, 9.2)) blocked = true; }
    {                                                                // and off every other part of the lap: test the actual boxes (rows and roof)
      const cy = Math.cos(yaw), sy = Math.sin(yaw), nX = T.nx[i] * side, nY = T.ny[i] * side;
      for (let r = 0; r < 8 && !blocked; r++) { const p = at(s, side * (bar + 6 + r * 1.5)); for (let a = -8.9; a <= 8.95 && !blocked; a += 2.2) if (!rko.free(p.x + cy * a, p.y + sy * a, 0.75, i, 12)) blocked = true; }
      const pr = at(s, side * (bar + 12));
      for (let a = -9; a <= 9 && !blocked; a += 2.25) for (let q = -7.5; q <= 7.5 && !blocked; q += 2.5) if (!rko.free(pr.x + cy * a + nX * q, pr.y + sy * a + nY * q, 0.6, i, 12)) blocked = true;
    }
    if (blocked) continue;
    for (let r = 0; r < 8; r++) {
      const p = at(s, side * (bar + 6 + r * 1.5)), m = new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x, p.h + 0.5 + r * 0.8, -p.y);
      gs.add(new THREE.BoxGeometry(17.8, 1.0 + r * 1.6, 1.5), r % 2 ? '#ffffff' : '#f0f0f0', [0.9, 0, 0], m);
    }
    const pr = at(s, side * (bar + 12)), m2 = new THREE.Matrix4().makeRotationY(yaw).setPosition(pr.x, pr.h + 15.5, -pr.y);
    roof.add(new THREE.BoxGeometry(18, 0.35, 15), '#e7eaee', [0.4, 0.6, 0], m2);
    for (const zz of [-6, 6]) { const pc = at(s, side * (bar + 12 + zz)); roof.add(new THREE.CylinderGeometry(0.25, 0.25, 15, 6), '#8f959d', METAL, new THREE.Matrix4().makeTranslation(pc.x, pc.h + 7.8, -pc.y)); }
  }
  if (gs.P.length) {
    const g = gs.build(), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, g.attributes.position.getX(k) * 0.04 + g.attributes.position.getZ(k) * 0.04, g.attributes.position.getY(k) * 0.09);
    const ct = TEX.crowd.clone(); ct.needsUpdate = true;
    add(g, std({ vertexColors: true, map: ct, roughness: 0.95 }), true, false);
    add(roof.build(), pbrMaterial({ clearcoat: 0 }), true, true);
  }
  // start gantry with the five light pods
  {
    const i0 = trackIdx(T, 3), yaw = Math.atan2(T.ty[i0], T.tx[i0]), K = new Kit();
    const span = T.wl[i0] + T.wr[i0] + 4, cx = T.x[i0] + T.nx[i0] * (T.wl[i0] - T.wr[i0]) / 2, cy = T.y[i0] + T.ny[i0] * (T.wl[i0] - T.wr[i0]) / 2;
    const base = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, T.h[i0], -cy);
    K.add(new THREE.BoxGeometry(0.9, 1.3, span), '#1e2127', METAL, new THREE.Matrix4().makeTranslation(0, 7.4, 0).premultiply(base));
    for (const zz of [-span / 2, span / 2]) K.add(new THREE.BoxGeometry(0.6, 7.4, 0.6), '#2b2f36', METAL, new THREE.Matrix4().makeTranslation(0, 3.7, zz).premultiply(base));
    for (let k = 0; k < 5; k++) K.add(new THREE.BoxGeometry(0.4, 1.25, 0.8), '#0b0c0e', DARK, new THREE.Matrix4().makeTranslation(-0.45, 7.0, (k - 2) * 1.1).premultiply(base));
    add(K.build(), pbrMaterial({ clearcoat: 0 }), true, true);
    R3.lights = [];
    for (let k = 0; k < 5; k++) for (let r = 0; r < 2; r++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x220405, toneMapped: false }), m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), mat);
      m.position.copy(new THREE.Vector3(-0.66, 6.75 + r * 0.5, (k - 2) * 1.1).applyMatrix4(base)); m.rotation.y = yaw - Math.PI / 2; G.add(m); R3.lights.push({ mat, k });
    }
  }
  // sponsor gantries and billboards (fictional brands)
  const bcols = [['#0d1b2a', '#4cc9f0'], ['#111111', '#f8f8f8'], ['#e6194b', '#ffffff'], ['#ffb703', '#023047'], ['#2b2d42', '#edf2f4'], ['#06d6a0', '#073b4c'], ['#e63946', '#f1faee'], ['#3a0ca3', '#ffd60a']];
  const bmats = SPONSORS.slice(0, 8).map((b, k) => new THREE.MeshStandardMaterial({ map: textTex(b, bcols[k][0], bcols[k][1], 1024, 128, '900 92px "Barlow Condensed", system-ui'), roughness: 0.6, emissive: night ? 0xffffff : 0x000000, emissiveIntensity: night ? 0.35 : 0, side: THREE.DoubleSide }));
  if (night) bmats.forEach(m => { m.emissiveMap = m.map; });
  let bn = 0;
  for (let s = 60; s < T.L; s += 220) {
    const i = trackIdx(T, s); if (!T.aero[i]) continue;
    const inPit = fwdDist(T, T.pit.sEntry, s) < T.pit.len, side = inPit ? -T.pit.sign : (bn % 2 ? 1 : -1);
    let sd = side, off = sd > 0 ? Math.min(T.barL[i], T.inL[i]) + 0.5 : -(Math.min(T.barR[i], T.inR[i]) + 0.5), p = at(s, off);
    const boardOk = (o2) => { const q = at(s, o2); if (!pitFree(q.x, q.y, 10)) return false; for (const a of [-10, 0, 10]) { const r = at(s + a, o2); if (!rko.free(r.x, r.y, 0.5, i, 30)) return false; } return true; };
    if (!boardOk(off)) { sd = -sd; off = sd > 0 ? Math.min(T.barL[i], T.inL[i]) + 0.5 : -(Math.min(T.barR[i], T.inR[i]) + 0.5); p = at(s, off); if (!boardOk(off)) continue; }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), bmats[bn % bmats.length]); m.position.set(p.x, p.h + 2.4, -p.y); m.rotation.y = p.yaw + (sd > 0 ? 0 : Math.PI); G.add(m); bn++;
  }
  {
    const zones = []; let run = 0; for (let i = 0; i < N; i++) { if (T.aero[i]) run++; else { if (run > 100) zones.push(i - run + Math.floor(run * 0.35)); run = 0; } }
    for (const i of zones.filter(i => [T.wl[i] + 5, -(T.wr[i] + 5)].every(d => pitFree(T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d, 2) && rko.free(T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d, 1.2, i, 30))).slice(0, 3)) {
      const yaw = Math.atan2(T.ty[i], T.tx[i]), span = T.wl[i] + T.wr[i] + 10, cx = T.x[i] + T.nx[i] * (T.wl[i] - T.wr[i]) / 2, cy = T.y[i] + T.ny[i] * (T.wl[i] - T.wr[i]) / 2;
      const base = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, T.h[i], -cy), K = new Kit();
      for (const zz of [-span / 2, span / 2]) K.add(new THREE.BoxGeometry(1.2, 9, 1.2), '#c7ccd2', METAL, new THREE.Matrix4().makeTranslation(0, 4.5, zz).premultiply(base));
      K.add(new THREE.BoxGeometry(1.6, 1.6, span + 1), '#c7ccd2', METAL, new THREE.Matrix4().makeTranslation(0, 9.4, 0).premultiply(base));
      add(K.build(), pbrMaterial({ clearcoat: 0 }), true, true);
      for (const face of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(span - 1, 2.2), bmats[(bn++) % bmats.length]); m.position.copy(new THREE.Vector3(0.85 * face, 9.4, 0).applyMatrix4(base)); m.rotation.y = yaw + (face > 0 ? Math.PI / 2 : -Math.PI / 2); G.add(m); }
    }
  }
  // braking boards
  if (profileV) {
    const bt = [3, 2, 1].map(n => new THREE.MeshStandardMaterial({ map: textTex(String(n * 100), '#f4f4f4', '#111', 128, 128, '900 60px "Barlow Condensed", system-ui'), side: THREE.DoubleSide, roughness: 0.5 }));
    const done = new Set();
    for (const a of T.apex) {
      let k = 0; while (k < 400 && profileV[(a - k - 1 + N) % N] > profileV[(a - k + N) % N] + 0.02) k++;
      const bs = (a - k + N) % N, dv = profileV[bs] - profileV[a]; if (dv < 20 || done.has(bs)) continue; done.add(bs);
      const side = T.lk[a] > 0 ? -1 : 1, cornerS = (bs * T.ds + 90) % T.L;
      for (let n = 1; n <= 3; n++) { const s = cornerS - n * 100, i = trackIdx(T, s), off = side > 0 ? T.wl[i] + 3 : -(T.wr[i] + 3), p = at(s, off); if (!pitFree(p.x, p.y, 1) || !rko.free(p.x, p.y, 0.8, i, 30)) continue; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), bt[3 - n]); m.position.set(p.x, p.h + 1.5, -p.y); m.rotation.y = p.yaw - Math.PI / 2; G.add(m); }   // face the approaching cars
    }
  }
  // marshal posts + night lighting towers
  {
    const K = new Kit(), heads = new Kit(), panels = [];
    const inPitZone = s => fwdDist(T, (T.pit.sEntry - 150 + T.L) % T.L, s) < T.pit.len + 300;
    for (let s = 0; s < T.L; s += 260) { const i = trackIdx(T, s), side = ((Math.floor(s / 260) % 2) ? 1 : -1) * (inPitZone(s) && ((Math.floor(s / 260) % 2) ? 1 : -1) === T.pit.sign ? -1 : 1), off = side > 0 ? Math.min(T.barL[i], T.inL[i]) + 3 : -(Math.min(T.barR[i], T.inR[i]) + 3), p = at(s, off); if (!pitFree(p.x, p.y, 1.5) || !rko.free(p.x, p.y, 1.0, i, 30)) continue; K.add(new THREE.BoxGeometry(2, 2.4, 2), '#ff7a1a', [0.6, 0, 0.2], new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.h + 1.2, -p.y)); panels.push([s, new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.h + 3.3, -p.y)]); }
    if (panels.length) {                                         // light panel on every post: updateFlagPanels sets the colours
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.5, 2), new THREE.MeshBasicMaterial({ toneMapped: false }), panels.length); m.frustumCulled = false;
      panels.forEach((q, k) => { m.setMatrixAt(k, q[1]); m.setColorAt(k, _fpc.setHex(0x101317)); }); G.add(m); R3.flagP = { m, s: panels.map(q => q[0]), last: '' };
    }
    if (night) for (let s = 0; s < T.L; s += 48) for (const side of [-1, 1]) {
      if (inPitZone(s) && side === T.pit.sign) continue;
      const i = trackIdx(T, s), off = side > 0 ? Math.min(T.barL[i], T.inL[i]) + 4 : -(Math.min(T.barR[i], T.inR[i]) + 4), p = at(s, off);
      if (!pitFree(p.x, p.y, 1.5) || !rko.free(p.x, p.y, 1.0, i, 30)) continue;
      K.add(new THREE.CylinderGeometry(0.18, 0.25, 22, 6), '#4c525a', METAL, new THREE.Matrix4().makeTranslation(p.x, p.h + 11, -p.y));
      heads.add(new THREE.BoxGeometry(2.6, 1.2, 0.6), '#ffffff', [0.5, 0, 0], new THREE.Matrix4().makeRotationY(p.yaw + Math.PI / 2).setPosition(p.x - T.nx[i] * side * 0.6, p.h + 22, -(p.y - T.ny[i] * side * 0.6)));
    }
    if (K.P.length) add(K.build(), pbrMaterial({ clearcoat: 0 }), true, true);
    if (heads.P.length) G.add(new THREE.Mesh(heads.build(), new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false })));
  }
  // vegetation / buildings
  const b = R3.bounds, margin = 650, rnd = (a, c) => a + Math.random() * (c - a);
  if (env.theme === 'park' || env.theme === 'coast') {
    const count = Math.round((env.trees || 500) * q.trees * (env.theme === 'coast' ? 0.5 : 1));
    // trees: trunk + crossed foliage cards (alpha-tested canvas texture) — reads as real foliage at speed
    const leafTex = (conifer, seed) => canvasTex(256, 256, (g, w, h) => {
      let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      g.clearRect(0, 0, w, h);
      const blobs = conifer ? 900 : 1300;
      for (let k = 0; k < blobs; k++) {
        let x, y, rr;
        if (conifer) { y = r() * h * 0.94; const half = (y / h) * w * 0.36 + 4; x = w / 2 + (r() * 2 - 1) * half; rr = 3 + r() * 6; }
        else { const a = r() * 6.283, d = Math.sqrt(r()); x = w / 2 + Math.cos(a) * d * w * 0.44; y = h * 0.46 + Math.sin(a) * d * h * 0.40; rr = 4 + r() * 9; }
        const shade = 0.55 + 0.45 * (1 - y / h) * 0.6 + r() * 0.35, base = conifer ? [38, 72, 42] : [58, 96, 44];
        g.fillStyle = `rgb(${base[0] * shade | 0},${base[1] * shade | 0},${base[2] * shade | 0})`;
        g.beginPath(); g.ellipse(x, y, rr, rr * 0.8, r() * 3, 0, 6.283); g.fill();
      }
      g.fillStyle = '#4a3a2a'; if (!conifer) g.fillRect(w / 2 - 4, h * 0.8, 8, h * 0.2);
    }, false);
    const cards = (wd, ht, y0) => { const gs = []; for (let k = 0; k < 3; k++) { const pg = new THREE.PlaneGeometry(wd, ht); pg.rotateY(k * Math.PI / 3); pg.translate(0, y0 + ht / 2, 0); gs.push(pg); } const pos = [], nor = [], uv = [], idx = []; let o = 0; for (const pg of gs) { pos.push(...pg.attributes.position.array); uv.push(...pg.attributes.uv.array); for (let k = 0; k < pg.attributes.position.count; k++) nor.push(0, 1, 0); idx.push(...Array.from(pg.index.array, v => v + o)); o += pg.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; };
    const kinds = [{ geo: cards(7.5, 7.0, 2.2), tex: leafTex(false, 11) }, { geo: cards(6.5, 6.5, 1.8), tex: leafTex(false, 23) }, { geo: cards(5.0, 11, 0.6), tex: leafTex(true, 37) }];
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 4, 6).translate(0, 2, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a4532, roughness: 0.95 }), count + 1); trunks.count = 0; trunks.castShadow = R3.quality === 'ultra'; G.add(trunks);
    const ims = kinds.map(k => { const im = new THREE.InstancedMesh(k.geo, new THREE.MeshStandardMaterial({ map: k.tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }), Math.ceil(count / 3) + 1); im.castShadow = R3.quality === 'ultra'; im.receiveShadow = true; im.count = 0; G.add(im); return im; });
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (let tries = 0; tries < count * 6 && n < count; tries++) {
      const x = rnd(b.minX - margin, b.maxX + margin), y = rnd(b.minY - margin, b.maxY + margin);
      if (!clearOf(x, y, 10) || !lmFree(x, y) || !pitFree(x, y, 5)) continue;
      const im = ims[n % 3]; if (im.count >= im.instanceMatrix.count) continue;
      const s = rnd(0.8, 1.6); pv.set(x, groundY, -y); qq.setFromAxisAngle(up, Math.random() * 6.28); sv.set(s, s * rnd(0.85, 1.3), s);
      m.compose(pv, qq, sv); im.setMatrixAt(im.count, m); col.setHSL(0.25 + rnd(-0.04, 0.05), rnd(0.35, 0.6), rnd(0.75, 1.0)); im.setColorAt(im.count, col); im.count++;
      if (n % 3 !== 2) { trunks.setMatrixAt(trunks.count++, m); }
      n++;
    }
  }
  if (env.theme === 'street' || env.theme === 'desert') {
    const count = Math.round((env.theme === 'street' ? 460 : 100) * q.trees + 40);
    const winTex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#2a3038'; g.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 10) for (let x = 4; x < w; x += 10) { g.fillStyle = Math.random() < (night ? 0.55 : 0.25) ? (night ? '#ffd890' : '#9cc3e6') : '#151a20'; g.fillRect(x, y, 6, 6); } }, true);
    const mat = new THREE.MeshStandardMaterial({ map: env.theme === 'street' ? winTex : null, roughness: 0.6, metalness: 0.2, emissive: night ? 0xffffff : 0x000000, emissiveMap: night ? winTex : null, emissiveIntensity: night ? 0.7 : 0 });
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(box, mat, count); im.castShadow = R3.quality === 'ultra'; im.receiveShadow = true;
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (let tries = 0; tries < count * 8 && n < count; tries++) {
      let x, y, yaw;
      if (env.theme === 'street') { const s = rnd(0, T.L), i = trackIdx(T, s), side = Math.random() < 0.5 ? 1 : -1, off = side * ((side > 0 ? T.barL[i] : T.barR[i]) + rnd(16, 70)); x = T.x[i] + T.nx[i] * off; y = T.y[i] + T.ny[i] * off; yaw = Math.atan2(T.ty[i], T.tx[i]); }
      else { x = rnd(b.minX - margin, b.maxX + margin); y = rnd(b.minY - margin, b.maxY + margin); yaw = Math.random() * 6; }
      const fw = rnd(12, 28), fd = rnd(12, 28);
      if (!clearOf(x, y, 8) || !lmFree(x, y) || !pitFree(x, y, Math.hypot(fw, fd) / 2)) continue;
      const hgt = env.theme === 'street' ? rnd(10, 85) : rnd(3, 9);
      pv.set(x, groundY, -y); qq.setFromAxisAngle(up, yaw); sv.set(fw, hgt, fd); m.compose(pv, qq, sv); im.setMatrixAt(n, m);
      if (env.theme === 'street') col.setHSL(rnd(0.55, 0.62), rnd(0.05, 0.2), rnd(0.55, 0.95)); else col.setHSL(0.09, 0.35, rnd(0.6, 0.8));
      im.setColorAt(n, col); n++;
    }
    im.count = n; G.add(im);
  }
}

// ---------------- particles: sparks, tyre smoke, dust ----------------
class Particles {
  constructor(max, color, size, additive, life, drag, grav, opacity) {
    this.max = max; this.n = 0; this.life = life; this.drag = drag; this.grav = grav;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.t = new Float32Array(max).fill(1e9); this.a = new Float32Array(max);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('alpha', new THREE.BufferAttribute(this.a, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.dot }, color: { value: new THREE.Color(color) }, size: { value: size }, opacity: { value: opacity }, scale: { value: 800 } },
      vertexShader: 'attribute float alpha; varying float vA; uniform float size; uniform float scale; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(size * scale / max(0.5, -mv.z) * (additive_grow), 72.0); gl_Position = projectionMatrix * mv; }'.replace('additive_grow', additive ? '1.0' : '(1.0 + (1.0 - alpha) * 2.2)'),
      fragmentShader: 'uniform sampler2D map; uniform vec3 color; uniform float opacity; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color, t.a * vA * opacity); if (gl_FragColor.a < 0.01) discard; }',
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
    });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5;
  }
  emit(x, y, z, vx, vy, vz) { const i = this.n++ % this.max; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.t[i] = 0; }
  update(dt) {
    const p = this.p, v = this.v, k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.t[i] > this.life) { this.a[i] = 0; continue; }
      this.t[i] += dt; v[i * 3] *= k; v[i * 3 + 1] = v[i * 3 + 1] * k - this.grav * dt; v[i * 3 + 2] *= k;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (p[i * 3 + 1] < this.floor && this.grav > 0) { p[i * 3 + 1] = this.floor; v[i * 3 + 1] *= -0.3; }
      this.a[i] = 1 - this.t[i] / this.life;
    }
    this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.alpha.needsUpdate = true;
  }
}
function initParticles() {
  if (R3.fx) for (const s of Object.values(R3.fx)) R3.scene.remove(s.pts);
  R3.fx = { debris: new Particles(400, 0x15161a, 0.34, false, 1.4, 0.9, 9.8, 1.0), sparks: new Particles(900, 0xffc06a, 0.09, true, 0.45, 1.2, 9.8, 1.0), smoke: new Particles(500, 0xd9dde2, 1.6, false, 1.6, 1.1, -0.6, 0.35), dust: new Particles(400, 0xb89a6e, 1.8, false, 1.4, 1.6, -0.2, 0.45) };
  if (R3.wetness > 0 || R3.dynWx) R3.fx.spray = new Particles(1100, 0xdfe4ea, 1.3, false, 0.9, 1.6, -0.2, 0.07 + 0.07 * R3.wetness);
  for (const s of Object.values(R3.fx)) { s.floor = -1e9; R3.scene.add(s.pts); }
  // falling rain: short streaks in a box that travels with the camera
  if (R3.rain) { R3.scene.remove(R3.rain); R3.rain.geometry.dispose(); R3.rain = null; }
  if (R3.wetness > 0 || R3.dynWx) {
    const n = Math.round(2600 * (0.5 + (R3.dynWx ? 0.85 : R3.wetness))), pos = new Float32Array(n * 6), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { seed[i * 3] = Math.random() * 70 - 35; seed[i * 3 + 1] = Math.random() * 30; seed[i * 3 + 2] = Math.random() * 70 - 35; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    R3.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc9d3dd, transparent: true, opacity: 0.32, depthWrite: false, fog: false }));
    R3.rain.frustumCulled = false; R3.rain.userData = { seed, n, fall: 0 }; R3.scene.add(R3.rain);
  }
}
// Changeable weather: rain density, spray, and the road surface follow the live track water level
function updateWeatherFx(W) {
  if (!R3.dynWx || !W) return;
  const w = TRACK_WET, rain = W.wx ? W.wx.rain : 0;
  R3.wetness = w;
  if (R3.rain) { R3.rain.visible = rain > 0.03; R3.rain.material.opacity = 0.34 * Math.min(1, rain / 0.6); }
  if (R3.fx && R3.fx.spray) R3.fx.spray.mat.uniforms.opacity.value = (0.07 + 0.07 * w) * Math.min(1, w / 0.3);
  const m = R3.roadMat; if (!m) return;
  const k = Math.min(1, w / 0.45), hasR = !!m.roughnessMap;
  m.roughness = hasR ? lerp(1.0, 0.42, k) : lerp(0.92, 0.3, k); m.envMapIntensity = lerp(1.0, 1.8, k);
  if (!m.userData.dryCol) m.userData.dryCol = m.color.clone();
  m.color.copy(m.userData.dryCol).lerp(_wetCol.setHex(0x3a3a3c), hasR ? k * 0.6 : k * 0.35);
  if (R3.sun && R3.sunBase === undefined) R3.sunBase = R3.sun.intensity;
  if (R3.sun) R3.sun.intensity = R3.sunBase * (1 - 0.55 * Math.min(1, rain / 0.5));
}
const _wetCol = new THREE.Color();
function updateRain(dt) {
  const R = R3.rain; if (!R) return;
  if (!R.visible) return;
  const cam = R3.views[0].cam.position, u = R.userData, p = R.geometry.attributes.position.array, s = u.seed;
  u.fall = (u.fall + dt * 11) % 30;
  for (let i = 0; i < u.n; i++) {
    const bx = s[i * 3], bz = s[i * 3 + 2], wrap = v => ((v % 70) + 105) % 70 - 35;
    const x = cam.x + wrap(bx - cam.x), z = cam.z + wrap(bz - cam.z), y = cam.y - 8 + ((s[i * 3 + 1] - u.fall) % 30 + 30) % 30;
    p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z; p[i * 6 + 3] = x + 0.03; p[i * 6 + 4] = y - 0.55; p[i * 6 + 5] = z + 0.03;
  }
  R.geometry.attributes.position.needsUpdate = true;
}
const _fxV = new THREE.Vector3(), _fxQ = new THREE.Quaternion(), _fxE = new THREE.Euler(0, 0, 0, 'YZX');
function updateParticles(W, dt, focus) {
  if (!R3.fx) return;
  const T = W.T;
  // contacts and wall hits: a burst of sparks and black carbon-fibre fragments thrown from the impact, more the harder the hit
  if (!W.fxEvents) W.fxEvents = [];
  for (const e of W.fxEvents.splice(0)) {
    const n = Math.min(60, Math.round(e.mag * 3)), sp = 2 + e.mag * 0.5;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, r = Math.random() * sp;
      R3.fx.sparks.emit(e.x, e.h + 0.3, -e.y, e.vx * 0.6 + Math.cos(a) * r, 1 + Math.random() * 3, -(e.vy * 0.6 + Math.sin(a) * r));
      if (k % 2 === 0 && R3.fx.debris) R3.fx.debris.emit(e.x, e.h + 0.4, -e.y, e.vx * 0.5 + Math.cos(a) * r * 0.8, 1.5 + Math.random() * 3.5, -(e.vy * 0.5 + Math.sin(a) * r * 0.8));
    }
  }
  for (const c of W.cars) {
    if (c.retired || c.hidden || c.pitState) continue;
    const P = c.pose, dx = P.x - focus.pose.x, dy = P.y - focus.pose.y; if (dx * dx + dy * dy > 160 * 160) continue;
    const yaw = P.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw), v = c.v;
    const wpt = (lx, lz) => [P.x + cy * lx + sy * lz, P.y + sy * lx - cy * lz];       // car-local (x fwd, z right) -> world 2D
    // a car with a mechanical failure trails smoke from the engine cover as it coasts to a stop
    if (c.failing && Math.random() < 0.85) for (let k = 0; k < 2; k++) { const [x, y] = wpt(-1.6 - Math.random() * 0.6, (Math.random() - 0.5) * 0.5); R3.fx.smoke.emit(x, P.h + 0.9 + Math.random() * 0.3, -y, -cy * v * 0.3 + (Math.random() - 0.5) * 1.2, 1.2 + Math.random() * 1.2, sy * v * 0.3 + (Math.random() - 0.5) * 1.2); }
    if (c.flat && v > 6) for (let w = 0; w < 4; w++) if (c.flat[w] && Math.random() < 0.55) {          // rim on the asphalt
      const [x, y] = wpt(w < 2 ? REGS.wheelbase * 0.55 : -REGS.wheelbase * 0.45, w % 2 ? 0.79 : -0.79);
      for (let k = 0; k < 3; k++) R3.fx.sparks.emit(x, P.h + 0.02, -y, -cy * v * (0.4 + Math.random() * 0.3) + (Math.random() - 0.5) * 4, 0.6 + Math.random() * 1.8, sy * v * (0.4 + Math.random() * 0.3) + (Math.random() - 0.5) * 4);
    }
    if (c.wingD) for (let k = 0; k < 2; k++) {
      const wd = c.wingD[k], st = wd >= 0.7 ? 2 : wd >= 0.3 ? 1 : 0, prev = (c._fwFx || (c._fwFx = [0, 0]))[k];
      const [x, y] = wpt(REGS.wheelbase * 0.55 + 0.75, k ? 0.75 : -0.75);
      if (st === 2 && prev < 2 && R3.fx.debris) for (let n = 0; n < 26; n++) { const a = Math.random() * 6.283, r = 2 + Math.random() * 5; R3.fx.debris.emit(x, P.h + 0.3, -y, cy * v * 0.7 + Math.cos(a) * r, 1 + Math.random() * 4, -sy * v * 0.7 + Math.sin(a) * r); }
      if (st === 1 && v > 12 && Math.random() < 0.5) for (let n = 0; n < 2; n++) R3.fx.sparks.emit(x, P.h + 0.03, -y, -cy * v * 0.5 + (Math.random() - 0.5) * 5, 0.5 + Math.random() * 1.5, sy * v * 0.5 + (Math.random() - 0.5) * 5);
      c._fwFx[k] = st;
    }
    // sparks from the skid blocks at speed, more on compressions
    if (v > 62) {
      const i = trackIdx(T, c.s), comp = T.vcurv[i] > 0.0012, chance = (comp ? 0.9 : 0.05 + (v - 62) * 0.004) * dt * 60;
      if (Math.random() < chance) for (let k = 0; k < (comp ? 14 : 5); k++) { const [x, y] = wpt(-1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.4); R3.fx.sparks.emit(x, P.h + 0.03, -y, -cy * v * (0.55 + Math.random() * 0.3) + (Math.random() - 0.5) * 6, 1 + Math.random() * 2.5, sy * v * (0.55 + Math.random() * 0.3) + (Math.random() - 0.5) * 6); }
    }
    if (R3.fx.spray && v > 14) {                   // rooster tail of spray from the rear tyres and diffuser
      const n = Math.min(3, Math.floor((v - 10) / 22 * R3.wetness * 2.0 * (c === focus ? 0.25 : 1) + Math.random()));   // own car: light spray so the chase view stays clear
      for (let k = 0; k < n; k++) { const [x, y] = wpt(-REGS.wheelbase * 0.5 - 0.4, (Math.random() - 0.5) * 1.8); R3.fx.spray.emit(x, P.h + 0.3 + Math.random() * 0.4, -y, cy * v * 0.35 + (Math.random() - 0.5) * 3, 1.0 + Math.random() * 2.2, -sy * v * 0.35 + (Math.random() - 0.5) * 3); }
    }
    if (c.lockup > 0 && Math.random() < 0.7) { const [x, y] = wpt(REGS.wheelbase * 0.55, Math.random() < 0.5 ? 0.79 : -0.79); R3.fx.smoke.emit(x, P.h + 0.25, -y, (Math.random() - 0.5) * 2, 0.6 + Math.random(), (Math.random() - 0.5) * 2); }
    if (!c.ctl) continue;
    for (let w = 0; w < 4; w++) {
      const lx = w < 2 ? REGS.wheelbase * 0.55 : -REGS.wheelbase * 0.45, lz = w % 2 ? 0.79 : -0.79, [x, y] = wpt(lx, lz);
      if (c.sl[w] > 1.35 && v > 3 && Math.random() < 0.6) R3.fx.smoke.emit(x, P.h + 0.25, -y, (Math.random() - 0.5) * 2, 0.6 + Math.random(), (Math.random() - 0.5) * 2);
      if ((c.surf[w] === SURF.GRAVEL || c.surf[w] === SURF.GRASS) && v > 8 && Math.random() < 0.7) R3.fx.dust.emit(x, P.h + 0.2, -y, -cy * v * 0.2 + (Math.random() - 0.5) * 3, 1 + Math.random() * 1.5, sy * v * 0.2 + (Math.random() - 0.5) * 3);
    }
  }
  for (const s of Object.values(R3.fx)) { s.floor = R3.groundY - 5; s.mat.uniforms.scale.value = window.innerHeight * 0.9; s.update(dt); }
  updateWeatherFx(W);
  updateRain(dt);
}

// ---------------- cameras (one per viewport) ----------------
const CAM_NAMES = ['CHASE', 'FAR CHASE', 'T-CAM', 'COCKPIT', 'NOSE', 'TV', 'ORBIT', 'FRONT WING', 'REAR VIEW', 'HELICAM'];
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX');
function updateView(view, dt, T, alpha, session) {
  const car = view.car; if (!car) return;
  const cam = view.cam, a = car.prev, b = car.pose;
  const x = lerp(a.x, b.x, alpha), y = lerp(a.y, b.y, alpha), h = lerp(a.h, b.h, alpha), yaw = _lerpA(a.yaw, b.yaw, alpha);
  const pitch = lerp(a.pitch, b.pitch, alpha), roll = lerp(a.roll, b.roll, alpha), spd = car.v;
  const shakeAmt = (car.impact || 0) * 0.08 + (car.kerb ? 0.01 * car.kerb : 0) + Math.max(0, spd - 70) * 0.00018;
  if (car.impact) car.impact = Math.max(0, car.impact - dt * 2.5);
  const jx = (Math.random() - 0.5) * shakeAmt, jy = (Math.random() - 0.5) * shakeAmt;
  let fov = 60, mode = view.mode;
  if (session && session.type === 'race' && session.state === 'grid' && view.intro > 0) mode = 'intro';
  const pc = mode !== 'intro' ? pitCamFor(car, T) : null;
  if (pc) mode = 'pit'; else if (view.pitInit) { view.pitInit = false; view.init = false; }
  if (mode === 'intro') {                                   // pre-race flyover down the grid
    view.intro -= dt; const k = 1 - Math.max(0, view.intro) / 5;
    const s = car.s + 60 - k * 140, i = trackIdx(T, s), off = (T.wl[i] + 4) * (k < 0.5 ? 1 : -1);
    cam.position.set(T.x[i] + T.nx[i] * off, T.h[i] + 5 - k * 3, -(T.y[i] + T.ny[i] * off)); cam.lookAt(x, h + 0.6, -y); fov = 50;
  } else switch (mode) {
    case 0: case 1: {
      view.yaw = _lerpA(view.yaw, yaw, 1 - Math.exp(-dt * (mode ? 5 : 8)));
      const back = (mode ? 9.5 : 6.6) + spd * 0.008, up = mode ? 2.9 : 1.75, cx = Math.cos(view.yaw), cy = Math.sin(view.yaw);
      _v1.set(x - cx * back + jx, h + up + jy, -(y - cy * back));
      if (!view.init) { view.pos.copy(_v1); view.init = true; } else view.pos.lerp(_v1, 1 - Math.exp(-dt * 18));
      cam.position.copy(view.pos); cam.up.set(0, 1, 0);
      cam.lookAt(x + cx * 6, h + (mode ? 1.1 : 0.85), -(y + cy * 6)); fov = 56 + Math.min(14, spd * 0.12);
      break;
    }
    case 2: case 3: case 4: {
      const off = mode === 2 ? [-0.52, 1.17] : mode === 3 ? (car.glbEye || [0.22, 0.695]) : [1.9, 0.48];   // cockpit eye sits just ahead of the helmet, under the halo hoop
      _q.setFromEuler(_e.set(roll, yaw, pitch)); _v2.set(x, h, -y);
      _v1.set(off[0], off[1], 0).applyQuaternion(_q).add(_v2); cam.position.set(_v1.x + jx * 0.4, _v1.y + jy * 0.4, _v1.z);
      _v1.set(40, off[1] - (mode === 3 ? 1.1 : 0.9), 0).applyQuaternion(_q).add(_v2); cam.up.set(0, 1, 0).applyQuaternion(_q); cam.lookAt(_v1);
      fov = mode === 2 ? 66 : mode === 3 ? 76 : 70;
      break;
    }
    case 5: {
      let best = null, bd = 1e9;
      for (const c of R3.tvCams) { const d = fwdDist(T, car.s, c.s), dd = Math.min(d, T.L - d) + (d < T.L - d ? 40 : 0); if (dd < bd) { bd = dd; best = c; } }
      if (best) { cam.position.copy(best.p); cam.up.set(0, 1, 0); cam.lookAt(x, h + 0.6, -y); fov = clamp(2 * Math.atan(6 / cam.position.distanceTo(_v2.set(x, h, -y))) * 57.3, 5, 55); }
      break;
    }
    case 7: case 8: {                                          // front-wing endplate cam / rear-facing T-cam (mirror view)
      const fw = mode === 7, off = fw ? [2.3, 0.34, 0.42] : [-0.6, 1.12, 0];
      _q.setFromEuler(_e.set(roll, yaw, pitch)); _v2.set(x, h, -y);
      _v1.set(off[0], off[1], off[2]).applyQuaternion(_q).add(_v2); cam.position.set(_v1.x + jx * (fw ? 1 : 0.3), _v1.y + jy * (fw ? 1 : 0.3), _v1.z);
      _v1.set(fw ? 40 : -40, fw ? 0.1 : 0.4, fw ? 0.62 : 0).applyQuaternion(_q).add(_v2); cam.up.set(0, 1, 0).applyQuaternion(_q); cam.lookAt(_v1);
      fov = fw ? 74 : 62;
      break;
    }
    case 9: {                                                  // helicopter: high, behind and to the outside
      view.yaw = _lerpA(view.yaw, yaw, 1 - Math.exp(-dt * 2));
      const cx = Math.cos(view.yaw), cy = Math.sin(view.yaw);
      _v1.set(x - cx * 38 - cy * 12, h + 32, -(y - cy * 38 + cx * 12));
      if (!view.init) { view.pos.copy(_v1); view.init = true; } else view.pos.lerp(_v1, 1 - Math.exp(-dt * 3));
      cam.position.copy(view.pos); cam.up.set(0, 1, 0); cam.lookAt(x + cx * 12, h, -(y + cy * 12)); fov = 40;
      break;
    }
    case 'pit': {                                              // broadcast-style camera on the pit box during the stop
      const g = T.pit.sign, ca = Math.cos(pc.yaw), sa = Math.sin(pc.yaw), A = 5.4, Lr = -g * 3.4;
      _v1.set(pc.cx + ca * A - sa * Lr, pc.h + 3.7, -(pc.cy + sa * A + ca * Lr));
      if (!view.pitInit) { view.pos.copy(_v1); view.pitInit = true; } else view.pos.lerp(_v1, 1 - Math.exp(-dt * 4));
      cam.position.copy(view.pos); cam.up.set(0, 1, 0);
      cam.lookAt((x + pc.cx - ca * 0.3) / 2, h + 0.1, -(y + pc.cy - sa * 0.3) / 2); fov = 56;
      break;
    }
    case 6: { view.orbit += dt * 0.3; cam.position.set(x + Math.cos(view.orbit) * 9, h + 2.4, -(y + Math.sin(view.orbit) * 9)); cam.up.set(0, 1, 0); cam.lookAt(x, h + 0.6, -y); fov = 52; break; }
  }
  // depth precision grows with the near plane: onboard cameras need it close, outside cameras keep distant surfaces
  // (run-off, pit lane, terrain edges) from flickering through each other
  const near = mode === 3 ? 0.06 : mode === 2 || mode === 4 || mode === 7 || mode === 8 ? 0.12 : mode === 0 || mode === 1 ? 0.35 : 0.6;
  if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix(); }
  const vis = R3.cars.find(v => v.car === car);
}
const _pcs = {};
function pitCamFor(car, T) {
  if (SETTINGS.pitCam === false || !car.pitState || !car.local || STATE.replay || car.boxRel == null || !T.pit) return null;
  const P = T.pit, toBox = car.boxRel - fwdDist(T, P.sEntry, car.s);
  if (!(car.pitState === 2 || (car.pitState === 1 && toBox < 32) || (car.pitState === 3 && toBox > -18 && toBox < 1))) return null;
  const b = sampleTrack(T, P.sEntry + car.boxRel, _pcs), d = P.sign * (P.laneOff + 3.4);
  return { cx: b.x + b.nx * d, cy: b.y + b.ny * d, h: b.h, yaw: Math.atan2(b.ty, b.tx) };
}
const _shC = new THREE.Vector3(), _shR = new THREE.Vector3(), _shU = new THREE.Vector3(), _shY = new THREE.Vector3(0, 1, 0);
function updateSunShadow(focusCar) {
  if (!R3.sunDir || !focusCar) return;
  const p = focusCar.pose, c = _shC.set(p.x, p.h, -p.y), sh = R3.sun.shadow, cam = sh.camera;
  // the shadow camera looks along -sunDir; snap its centre to whole shadow-map texels in that view so the texel grid
  // stays fixed to the world and static shadows don't crawl and shimmer every frame as the car moves
  const texel = (cam.right - cam.left) / Math.max(1, sh.mapSize.x);
  _shR.crossVectors(_shY, R3.sunDir); if (_shR.lengthSq() < 1e-6) _shR.set(1, 0, 0); _shR.normalize(); _shU.crossVectors(R3.sunDir, _shR).normalize();
  const a = c.dot(_shR), b = c.dot(_shU);
  c.addScaledVector(_shR, Math.round(a / texel) * texel - a).addScaledVector(_shU, Math.round(b / texel) * texel - b);
  R3.sun.position.copy(c).addScaledVector(R3.sunDir, 400); R3.sun.target.position.copy(c);
}
function setStartLights(n) { for (const L of R3.lights) L.mat.color.setHex(L.k < n ? 0xff1010 : 0x220405); }
function renderViews() {
  const r = R3.renderer, w = window.innerWidth, h = window.innerHeight;
  if (R3.mblur) {                                                 // optional speed blur on the driver's cameras
    const v0 = R3.views[0], car = v0 && v0.car, on = SETTINGS.mblur === true && R3.views.length === 1 && !!car && STATE.mode === 'session';
    R3.mblur.enabled = on; if (on) R3.mblur.uniforms.strength.value = [0, 1, 2, 3, 4, 7, 9].includes(v0.mode) ? clamp((car.v * 3.6 - 120) / 220, 0, 1) * 0.055 : 0;
  }
  if (R3.views.length === 1 && R3.composer && ((R3.bloom && R3.bloom.enabled) || (R3.mblur && R3.mblur.enabled))) { R3.renderPass.camera = R3.views[0].cam; R3.composer.render(); renderMirror(R3.views[0]); return; }   // glow (night): post chain
  if (R3.views.length === 1) { r.setScissorTest(false); r.setViewport(0, 0, w, h); r.render(R3.scene, R3.views[0].cam); renderMirror(R3.views[0]); return; }
  r.setScissorTest(true);
  for (const v of R3.views) { const [x, y, vw, vh] = v.rect; r.setViewport(x * w, y * h, vw * w, vh * h); r.setScissor(x * w, y * h, vw * w, vh * h); r.render(R3.scene, v.cam); }
  r.setScissorTest(false);
}

// Rear-view mirror for the onboard cameras: the view behind rendered small, then drawn mirrored into a panel
function renderMirror(view) {
  const car = view.car;
  if (!car || SETTINGS.mirror === false || ![2, 3, 4].includes(view.mode) || STATE.replay || !car.pose) return;
  const r = R3.renderer, M = R3.mirror || (R3.mirror = (() => {
    const rt = new THREE.WebGLRenderTarget(480, 120, { type: THREE.HalfFloatType }); rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    const cam = new THREE.PerspectiveCamera(30, 4, 0.3, 450);
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: rt.texture } }, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = vec2(1.0 - uv.x, uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ vec3 c = texture2D(map, vUv).rgb; c = c / (c + vec3(0.7)) * 1.35; float e = smoothstep(0.0, 0.035, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y) * 4.0)); gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) * mix(0.15, 1.0, e), 1.0); }' });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(); sc.add(quad);
    return { rt, cam, sc, oc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  })());
  const p = car.pose, cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
  M.cam.position.set(p.x - cy * 2.9, p.h + 1.05, -(p.y - sy * 2.9)); M.cam.up.set(0, 1, 0);          // just behind the rear wing: shows the cars behind, not our engine cover
  M.cam.lookAt(p.x - cy * 60, p.h + 0.5, -(p.y - sy * 60));
  const w = window.innerWidth, h = window.innerHeight, mw = Math.round(Math.min(520, w * 0.3)), mh = Math.round(mw / 4), mx = Math.round((w - mw) / 2), my = Math.round(h - mh - 46);
  const prevTone = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
  if ((M.n = (M.n || 0) + 1) % 3 === 1) {                    // refresh the mirror image at a third of the frame rate (as the F1 games do)
    const su = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(M.rt); r.render(R3.scene, M.cam); r.setRenderTarget(null); r.shadowMap.autoUpdate = su;
  }
  r.autoClear = false; r.setScissorTest(true); r.setViewport(mx, my, mw, mh); r.setScissor(mx, my, mw, mh);
  r.render(M.sc, M.oc);
  r.setScissorTest(false); r.setViewport(0, 0, w, h); r.autoClear = true; r.toneMapping = prevTone;
}

// ---------------- showroom (menus) and podium ----------------
function initShowroom() {
  const S = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 200), cars: [], t: 0 };
  const sc = S.scene; sc.background = new THREE.Color(0x07090d); sc.fog = new THREE.Fog(0x07090d, 14, 40);
  sc.environment = R3.pmrem.fromScene(new RoomEnvironment(), 0.03).texture; sc.environmentIntensity = 0.55;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshPhysicalMaterial({ color: 0x0e1116, roughness: 0.22, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.3, 0.08, 64), new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.35, metalness: 0.6 })); disc.position.y = 0.04; disc.receiveShadow = true; sc.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.25, 0.025, 8, 128), new THREE.MeshBasicMaterial({ color: 0x22e3bd, toneMapped: false })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.085; sc.add(ring); S.ring = ring;
  const key = new THREE.SpotLight(0xffffff, 260, 40, 0.5, 0.6); key.position.set(4, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); sc.add(key);
  const rim = new THREE.SpotLight(0x7fd6ff, 140, 40, 0.6, 0.7); rim.position.set(-6, 5, -6); sc.add(rim);
  const fill = new THREE.SpotLight(0xffd9b0, 80, 40, 0.7, 0.8); fill.position.set(-5, 4, 6); sc.add(fill);
  sc.add(new THREE.HemisphereLight(0x9fb4cc, 0x0b0d10, 0.4));
  for (let k = 0; k < 9; k++) { const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 26), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, toneMapped: false })); strip.position.set(-12 + k * 3, 9, 0); sc.add(strip); }
  R3.show = S;
}
function showroomCars(list) {                       // list: [{team, driver, compound, pos:[x,y,z], yaw}]
  const S = R3.show; for (const c of S.cars) { S.scene.remove(c.root); disposeCarVisual(c); } S.cars = [];
  for (const it of list) { const m = createCarModel(it.team, it.driver, it.compound || 'S', { second: it.second }); m.root.position.set(...(it.pos || [0, 0.08, 0])); m.root.rotation.y = it.yaw || 0; m.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); S.scene.add(m.root); S.cars.push(m); }
  if (S.podium) { S.scene.remove(S.podium); disposeTree(S.podium); } S.podium = null;
}
function showroomPodium(rows) {                    // rows: top three {team, driver, name}
  const S = R3.show;
  showroomCars(rows.slice(0, 3).map((r, k) => ({ team: r.team, driver: r.driver, pos: [[0, 0.9, 0], [0, 0.6, -2.7], [0, 0.4, 2.7]][k].map((v, j) => j === 1 ? v + 0.08 : v), yaw: Math.PI / 2 * 0.0 + 0.5 })));
  const g = new THREE.Group(), mat = new THREE.MeshPhysicalMaterial({ color: 0x1d232c, roughness: 0.3, metalness: 0.5, clearcoat: 1 });
  [[0, 0.9, 0], [0, 0.6, -2.7], [0, 0.4, 2.7]].forEach(([x, hgt, z], k) => { const b = new THREE.Mesh(new THREE.BoxGeometry(5.6, hgt, 2.5), mat); b.position.set(x, hgt / 2, z); b.receiveShadow = true; g.add(b); });
  S.scene.add(g); S.podium = g;
}
function renderShowroom(dt, mode) {
  const S = R3.show, r = R3.renderer; S.t += dt;
  const a = S.t * (mode === 'podium' ? 0.12 : 0.22), rad = mode === 'podium' ? 13 : 9.2;
  S.cam.position.set(Math.cos(a) * rad, mode === 'podium' ? 3.6 : 2.3, Math.sin(a) * rad); S.cam.lookAt(0, mode === 'podium' ? 0.9 : 0.45, 0);
  const W0 = window.innerWidth, H0 = window.innerHeight, shift = mode === 'podium' ? 0.2 : (R3.menuShift ?? -0.2);
  S.cam.aspect = W0 / H0; S.cam.setViewOffset(W0, H0, shift * W0, 0, W0, H0);
  for (const c of S.cars) for (const w of c.wheels) w.rotation.z += 0;
  r.setScissorTest(false); r.setViewport(0, 0, window.innerWidth, window.innerHeight);
  const exp = r.toneMappingExposure; r.toneMappingExposure = 1.0; r.render(S.scene, S.cam); r.toneMappingExposure = exp;
}
