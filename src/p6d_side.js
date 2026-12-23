// =====================================================================================
//  8d. TRACKSIDE — trees with real crowns, forest edge and hills on the horizon, grandstands full of people,
//      three-beam armco, block barriers, sponsor-painted street walls, debris fence with posts, grass at the edges
// =====================================================================================
const SIDE = { near: [] };                                        // near: meshes shown only close to a camera (grass blades)
const sideRnd = seed => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
// many copies of one geometry, split into square cells so the ones out of view cost nothing
function scatter(G, geo, mat, list, o = {}) {
  const cell = o.cell || 260, cells = new Map(), out = [];
  for (const e of list) { const k = Math.floor(e.m.elements[12] / cell) + ':' + Math.floor(e.m.elements[14] / cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(e); }
  for (const l of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, l.length); l.forEach((e, i) => { im.setMatrixAt(i, e.m); if (e.c) im.setColorAt(i, e.c); });
    im.castShadow = !!o.cast; im.receiveShadow = o.recv !== false; im.computeBoundingSphere(); G.add(im); out.push(im);
  }
  return out;
}
// leaves and people are cut out of a texture: lit from the outside of the crown on both faces, no dark fringe, no thinning far away
function cutoutMaterial(map, o = {}) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4, vertexColors: true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = SURFACE.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.move || ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <map_fragment>', 'vec4 tx = texture2D(map, vMapUv); vec2 px = fwidth(vMapUv) * ' + (map.image.width || 512).toFixed(1) + '; tx.rgb /= max(tx.a, 0.08); tx.a *= 1.0 + 0.3 * max(0.0, log2(max(px.x, px.y))); diffuseColor *= tx;');
  };
  m.customProgramCacheKey = () => 'cutout' + (o.move || '') + map.image.width;
  return m;
}
// the land the circuit lies on: follows the height of the nearest parts of the lap, stays below the tarmac, eases to the
// circuit's mean height far away. Returns its height at any point.
function buildLand(T, G, mat, pads) {
  const rough = { spa: 85, spielberg: 80, suzuka: 45, saopaulo: 45, budapest: 40, silverstone: 12, monza: 10, melbourne: 8, montreal: 5 }[T.def.id] ?? 26;
  const N = T.N, b = R3.bounds, axis = (a, z) => { const o = []; for (let v = a - 240; v <= z + 240; v += 20) o.push(v); for (let st = 30; o[o.length - 1] < z + 15000; st *= 1.45) o.push(o[o.length - 1] + st); const l = []; for (let v = a - 240, st = 30; v > a - 15000; st *= 1.45) l.unshift(v -= st); return l.concat(o); };
  const X = axis(b.minX, b.maxX), Y = axis(b.minY, b.maxY), nx = X.length, ny = Y.length, H = new Float32Array(nx * ny), D = new Float32Array(nx * ny), S = [], nz = noiseData(64, 3, 33); let mean = 0; for (let i = 0; i < N; i++) mean += T.h[i] / N;
  const st = Math.max(1, Math.round(40 / T.ds)), wav = (x, y) => { const u = x / 90, v = y / 90, i = Math.floor(u), j = Math.floor(v), f = smooth01(u - i), g = smooth01(v - j), at = (p, q) => nz[(q & 63) * 64 + (p & 63)]; return lerp(lerp(at(i, j), at(i + 1, j), f), lerp(at(i, j + 1), at(i + 1, j + 1), f), g) - 0.5; };
  for (let i = 0; i < N; i += st) S.push([T.x[i], T.y[i], T.h[i]]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let sw = 1.2e-7, sh = mean * sw, m = 1e12; for (const [x, y, h] of S) { const d = (x - X[i]) ** 2 + (y - Y[j]) ** 2, w = 1 / ((d + 400) * Math.sqrt(d + 400)); sw += w; sh += w * h; if (d < m) m = d; }
    m = Math.sqrt(m); H[j * nx + i] = sh / sw - 0.6 + wav(X[i], Y[j]) * rough * smooth01((m - 50) / 260) * (1 - smooth01((m - 900) / 400)); D[j * nx + i] = m;
  }
  for (const p of pads) for (let k = 0; k < H.length; k++) { const d = Math.hypot(X[k % nx] - p.x, Y[k / nx | 0] - p.y), w = 1 - smooth01((d - p.r) / 90); if (w > 0) H[k] = lerp(H[k], p.h, w); }
  for (let i = 0; i < N; i += 2) {                                 // never above the track, its verges or the pits
    const inPit = fwdDist(T, (T.pit.sEntry - 60 + T.L) % T.L, i * T.ds) < T.pit.len + 120, R = Math.max(T.barL[i], T.barR[i], inPit ? T.pit.laneOff + 34 : 0) + 29, top = T.h[i] - 0.45 - (T.bank[i] ? 22 * Math.abs(Math.tan(T.bank[i])) : 0);
    for (let j = 0; j < ny; j++) { if (Y[j] < T.y[i] - R) continue; if (Y[j] > T.y[i] + R) break; for (let k = 0; k < nx; k++) { if (X[k] < T.x[i] - R) continue; if (X[k] > T.x[i] + R) break; if ((X[k] - T.x[i]) ** 2 + (Y[j] - T.y[i]) ** 2 < R * R && H[j * nx + k] > top) H[j * nx + k] = top; } }
  }
  const P = new Float32Array(nx * ny * 3), I = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; P[k * 3] = X[i]; P[k * 3 + 1] = H[k]; P[k * 3 + 2] = -Y[j]; if (i < nx - 1 && j < ny - 1) I.push(k, k + 1, k + nx, k + nx, k + 1, k + nx + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nx * ny * 2), 2)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; G.add(m);
  const find = (A, v) => { let lo = 0, hi = A.length - 2; while (lo < hi) { const c = (lo + hi + 1) >> 1; if (A[c] <= v) lo = c; else hi = c - 1; } return lo; };
  return (x, y) => { const i = find(X, x), j = find(Y, y), f = clamp((x - X[i]) / (X[i + 1] - X[i]), 0, 1), h = clamp((y - Y[j]) / (Y[j + 1] - Y[j]), 0, 1), k = j * nx + i; return lerp(lerp(H[k], H[k + 1], f), lerp(H[k + nx], H[k + nx + 1], f), h); };
}
// rolling hills right round the horizon, rising out of the ground
function buildHills(T, G, env, groundY) {
  const b = R3.bounds, cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, R = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2 + 1300, seg = 200, rows = 12, th = env.theme, id = T.def.id;
  const amp = { spielberg: 420, spa: 190, monaco: 420, lasvegas: 520, saopaulo: 160, mexico: 420, suzuka: 200, montreal: 60, silverstone: 70, zandvoort: 30, monza: 90, melbourne: 60, sakhir: 60, lusail: 25, yasmarina: 15, jeddah: 20, miami: 12, singapore: 40, baku: 170, budapest: 130, barcelona: 230, austin: 90, imola: 200, sepang: 160 }[id] ?? 110;
  const n1 = noiseData(128, 5, 91 + id.length * 7), pos = [], idx = [], nz = (a, r) => { const u = a / 6.283185 * 128, v = r * 40, x = Math.floor(u), y = Math.floor(v), f = u - x, k = v - y, at = (i, j) => n1[(j & 127) * 128 + (i & 127)]; return lerp(lerp(at(x, y), at(x + 1, y), f), lerp(at(x, y + 1), at(x + 1, y + 1), f), k); };
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= rows; j++) { const t = j / rows, a = i / seg * 6.283185, rad = R + t * 2800, h = amp * Math.pow(t, 1.25) * (0.25 + 1.3 * Math.max(0, nz(i % seg / seg * 6.283185, t) - 0.18)); pos.push(cx + Math.cos(a) * rad, groundY - 0.4 + h, -(cy + Math.sin(a) * rad)); if (i < seg && j < rows) { const v = i * (rows + 1) + j; idx.push(v, v + 1, v + rows + 1, v + rows + 1, v + 1, v + rows + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setAttribute('rd', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(20) < 0) { const n = g.attributes.normal.array; for (let k = 0; k < n.length; k++) n[k] = -n[k]; }
  const dry = th === 'desert' || id === 'lasvegas' || id === 'mexico' || id === 'baku', mat = dry ? groundMaterial('plain', { scan: 'sand', tint: [0.2, 0.15, 0.105] }) : groundMaterial('grass', { scan: 'grass', tint: [0.05, 0.072, 0.024], pt: [1, 0, 0] });
  G.add(new THREE.Mesh(g, mat));
}
// ---------------- barriers ----------------
// a profile [distance behind the barrier line, height] swept along the lap; every face has its own normal unless smooth
function sweep(T, mask, off, side, prof, vLen, smooth) {
  const P = [], U = [], I = [], N = T.N, segs = smooth ? [prof] : prof.slice(1).map((p, k) => [prof[k], p]), hMax = Math.max(...prof.map(p => p[1])), len = []; let acc = 0; prof.forEach((p, k) => { if (k) acc += Math.hypot(p[0] - prof[k - 1][0], p[1] - prof[k - 1][1]); len.push(acc); });
  let k0 = 0; for (const sg of segs) {
    let prev = false; const m = sg.length;
    for (let k = 0; k <= N; k++) {
      const i = k % N; if (!mask(i)) { prev = false; continue; }
      const o = off(i), v = P.length / 3;
      sg.forEach((p, j) => { const d = o + side * p[0]; P.push(T.x[i] + T.nx[i] * d, T.h[i] + p[1] - (T.bank[i] ? clamp(d, -22, 22) * Math.tan(T.bank[i]) : 0), -(T.y[i] + T.ny[i] * d)); U.push(len[k0 + j] / acc, side * k * T.ds / vLen); });
      if (prev) for (let j = 0; j < m - 1; j++) { const a = v - m + j, b = v + j; if (side > 0) I.push(a, b, a + 1, a + 1, b, b + 1); else I.push(a, a + 1, b, b, a + 1, b + 1); }
      prev = true;
    }
    k0++;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
function barrierTex(kind, a, b) {                                 // x: over the profile from the ground up; y: along the lap
  const r = sideRnd(9), grime = (g, w, h, n) => { for (let k = 0; k < n; k++) { const y = r() * h, l = 6 + r() * 60; g.fillStyle = `rgba(20,20,22,${r() * 0.12})`; g.fillRect(r() * w * 0.7, y, 3 + r() * 30, l); } };
  if (kind === 'armco') return TEX.armcoB || (TEX.armcoB = canvasTex(128, 512, (g, w, h) => { g.fillStyle = '#a9afb4'; g.fillRect(0, 0, w, h); for (let k = 0; k < 900; k++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(40,45,50,.08)'; g.fillRect(r() * w, r() * h, 2 + r() * 12, 1 + r() * 26); } grime(g, w, h, 60); g.fillStyle = 'rgba(20,22,25,.55)'; g.fillRect(0, 0, w, 3); for (let x = 8; x < w; x += 12) { g.fillStyle = 'rgba(25,27,30,.8)'; g.beginPath(); g.arc(x, 14, 2.4, 0, 6.3); g.arc(x, h - 12, 2.4, 0, 6.3); g.fill(); } }, true));
  if (kind === 'block') return canvasTex(256, 512, (g, w, h) => { for (let k = 0; k < 4; k++) { const y = k * 128; g.fillStyle = k % 2 ? a : b; g.fillRect(0, y, w, 128); const gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.07, 'rgba(0,0,0,0)'); gr.addColorStop(0.93, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = gr; g.fillRect(0, y, w, 128); } for (const x of [52, 104]) { g.fillStyle = 'rgba(18,19,22,.75)'; g.fillRect(x, 0, 7, h); } grime(g, w, h, 130); }, true);
  return canvasTex(128, 4096, (g, w, h) => {                      // street wall: 4 m concrete blocks, most of them painted by sponsors (64 m, then it repeats)
    const cols = [['#0d1b2a', '#4cc9f0'], ['#f3f3f1', '#111418'], ['#b8121f', '#ffffff'], ['#ffb703', '#10202c'], ['#f3f3f1', '#b8121f'], ['#04604a', '#e9fff8'], ['#f3f3f1', '#23308f'], ['#2a0f73', '#ffd60a']];
    g.fillStyle = '#b9bab8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 8; k++) { const y = k * 512, [bg, fg] = cols[k]; g.fillStyle = bg; g.fillRect(20, y, 72, 512); g.save(); g.translate(56, y + 256); g.rotate(-Math.PI / 2); g.scale(1, -1); g.fillStyle = fg; g.font = '900 58px "Barlow Condensed", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SPONSORS[k], -128, 3); g.fillText(SPONSORS[k], 128, 3); g.restore(); }
    for (let y = 0; y < h; y += 256) { g.fillStyle = 'rgba(10,10,12,.7)'; g.fillRect(0, y - 2, w, 5); } grime(g, w, h, 900);
  }, true);
}
function buildBarriers(T, G, q, add, std, okL, okR, bL, bR, street) {
  const kb = KERB_PAINT[T.def.id] || ['#b9131b', '#e9e9e6'], arm = [[-0.02, 0]]; for (const h of [0.08, 0.41, 0.74]) arm.push([0.07, h - 0.005], [0.02, h], [-0.05, h + 0.05], [-0.05, h + 0.1], [0, h + 0.155], [-0.05, h + 0.21], [-0.05, h + 0.26], [0.02, h + 0.305], [0.07, h + 0.31]);
  const mArm = std({ map: barrierTex('armco'), roughness: 0.42, metalness: 0.55 }), mBlk = std({ map: barrierTex('block', kb[0], '#dcdedd'), roughness: 0.55 }), mWall = street ? std({ map: barrierTex('wall'), roughness: 0.75 }) : mArm;
  const blk = [[0, -0.05], [0, 1.08], [0.08, 1.18], [0.6, 1.18], [0.6, -0.05]], wall = [[-0.05, -0.05], [-0.05, 0.14], [0, 0.2], [0.03, 1.02], [0.28, 1.02], [0.34, -0.05]], post = [], fg = [];
  for (const [ok, off, side, surf] of [[okL, bL, 1, T.surfL], [okR, bR, -1, T.surfR]]) {
    const g = i => ok(i) && surf[i] === SURF.GRAVEL, p = i => ok(i) && surf[i] !== SURF.GRAVEL;
    add(sweep(T, g, off, side, blk, 6), mBlk, true, true); add(street ? sweep(T, p, off, side, wall, 64) : sweep(T, p, off, side, arm, 4, true), mWall, true, true);
    const inP = i => T.pit.sign === side && fwdDist(T, T.pit.sEntry, i * T.ds) < T.pit.len, f = i => ok(i) && !inP(i);
    if (!q.fence) continue;
    fg.push(sweep(T, f, i => off(i) + side * 0.12, side, [[0, 1.0], [0, 3.55], [-0.45, 4.15]], 1));
    for (let s = 0; s < T.L; s += 4) { const i = trackIdx(T, s); if (!f(i)) continue; const d = off(i) + side * 0.2, m = new THREE.Matrix4().makeRotationY(Math.atan2(T.ty[i], T.tx[i]) + (side > 0 ? 0 : Math.PI)).setPosition(T.x[i] + T.nx[i] * d, T.h[i] - (T.bank[i] ? clamp(d, -22, 22) * Math.tan(T.bank[i]) : 0), -(T.y[i] + T.ny[i] * d)); post.push({ m }); }
  }
  if (!q.fence) return;
  // woven mesh with steel cables: blended, so far away it is a light veil and not a pattern
  const tex = TEX.mesh || (TEX.mesh = canvasTex(256, 256, (g, w, h) => { g.lineWidth = 1.5; for (let k = -w; k < w * 2; k += 16) { g.strokeStyle = 'rgba(150,156,162,.95)'; g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w, h); g.stroke(); g.strokeStyle = 'rgba(112,118,124,.95)'; g.beginPath(); g.moveTo(k + w, 0); g.lineTo(k, h); g.stroke(); } g.fillStyle = 'rgba(160,165,170,1)'; g.fillRect(0, 0, 4, h); }, true)); 
  const fm = std({ map: tex, transparent: true, depthWrite: false, roughness: 0.5, metalness: 0.4 }); for (const g of fg) { const u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setX(k, u.getX(k) * 3); add(g, fm, false, false); }
  const pk = new Kit(); pk.box(-0.05, 0.05, 0, 3.6, -0.06, 0.06, '#7b828a', [0.45, 0.6, 0]).add(new THREE.BoxGeometry(0.08, 0.78, 0.08), '#7b828a', [0.45, 0.6, 0], new THREE.Matrix4().makeRotationX(0.64).setPosition(0, 3.86, 0.23));
  scatter(G, pk.build(), pbrMaterial({ clearcoat: 0 }), post, { cell: 320 });
}
// ---------------- grandstands ----------------
function crowdTex() {                                             // 32 seated and standing people, in team colours and everyday clothes
  return TEX.people || (TEX.people = canvasTex(1024, 256, (g) => {
    const r = sideRnd(31), sh = ['#a3182b', '#d9711c', '#24406f', '#d9d9d6', '#2a6f66', '#cfae3a', '#23262c', '#5a5f69', '#e2e2df', '#93a5b5', '#bfb6a6', '#8f2430', '#47687f', '#3c5a45', '#c9a0a6', '#1d1f24'], sk = ['#e9bf9c', '#d2a078', '#a86f4c', '#6e4a33', '#f0cdb0'], hr = ['#2a1d14', '#5b3a20', '#14110f', '#b48a50', '#77716a'];
    for (let k = 0; k < 32; k++) { const x = (k % 16) * 64 + 32, y = (k / 16 | 0) * 128, c = sh[k % 16], s = sk[r() * 5 | 0], up = r() < 0.22, cap = r() < 0.45, leg = r() < 0.5 ? '#27324a' : '#4b4a48';
      g.fillStyle = leg; g.fillRect(x - 15, y + 92, 13, 36); g.fillRect(x + 2, y + 92, 13, 36); g.fillStyle = s; g.fillRect(x - 5, y + 32, 10, 12);
      g.fillStyle = c; g.beginPath(); g.roundRect(x - 19, y + 40, 38, 58, 11); g.fill(); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 6, y + 48, 13, 50); g.strokeStyle = c; g.lineWidth = 10; g.lineCap = 'round';
      for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * 17, y + 48); if (up) g.lineTo(x + d * 23, y + 22); else { g.lineTo(x + d * 23, y + 72); g.lineTo(x + d * 9, y + 88); } g.stroke(); g.fillStyle = s; g.beginPath(); g.arc(up ? x + d * 23 : x + d * 7, y + (up ? 14 : 90), 5.5, 0, 6.3); g.fill(); }
      g.fillStyle = s; g.beginPath(); g.ellipse(x, y + 23, 10.5, 13, 0, 0, 6.3); g.fill(); g.fillStyle = cap ? sh[(k * 7 + 3) % 16] : hr[r() * 5 | 0]; g.beginPath(); g.ellipse(x, y + 17, 11.5, 9.5, 0, Math.PI, 6.3); g.fill(); if (cap) g.fillRect(x - 13, y + 15, 26, 4); }
  }));
}
// spots: [{ i, s, side, bar, yaw }], one 18 m bay each (already tested clear of the track)
function buildStands(T, G, spots, add, night) {
  if (!spots.length) return;
  const K = new Kit(), r = sideRnd(64), P = [], N = [], U = [], C = [], I = [], seat = [['#1f4fa3', '#e6e8ea'], ['#b3202c', '#e6e8ea'], ['#e6e8ea', '#3a4048']][[...T.def.id].length % 3], conc = [0.9, 0, 0], full = R3.q.crowd * 0.93;
  for (const { s, side, bar, yaw, main } of spots) {
    const i = trackIdx(T, s), base = new THREE.Matrix4().makeRotationY(yaw + (side > 0 ? 0 : Math.PI)).setPosition(T.x[i] + T.nx[i] * side * (bar + 6), T.h[i], -(T.y[i] + T.ny[i] * side * (bar + 6)));   // local: x along, z towards the track, y up
    const box = (x0, x1, y0, y1, z0, z1, c, p) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); K.add(g, c, p || conc, base); };
    box(-8.95, 8.95, -0.5, 1.5, 0.45, 0.65, '#c9ccce'); box(-8.95, 8.95, 1.5, 2.45, 0.5, 0.56, '#7d858d', [0.4, 0.5, 0]);
    for (let n = 0; n < 13; n++) {
      const z = -n * 0.88, y = 1.3 + n * 0.5; box(-8.95, 8.95, n ? y - 0.55 : -0.5, y, z - 0.44, z + 0.44, '#8f9294');
      for (const [a, b] of [[-8.3, -0.6], [0.6, 8.3]]) { box(a, b, y + 0.02, y + 0.42, z - 0.4, z - 0.34, seat[n % 6 === 5 ? 1 : 0], [0.5, 0, 0]); box(a, b, y + 0.38, y + 0.44, z - 0.36, z + 0.02, seat[n % 6 === 5 ? 1 : 0], [0.5, 0, 0]); }
      for (let x = -8.05; x < 8.2; x += 0.52) {
        if (Math.abs(x) < 0.75 || r() > full) continue;
        const stand = r() < 0.16, k = r() * 32 | 0, u0 = (k % 16) / 16, v1 = 1 - (k / 16 | 0) * 0.5, yy = y + (stand ? 0 : 0.02), w = 0.27, h = stand ? 1.72 : 1.28, l = (0.62 - 0.36 * smooth01((n - 2) / 8)) * (0.75 + r() * 0.35), v = P.length / 3, jx = x + (r() - 0.5) * 0.12;
        for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { _v1.set(jx + a * w * (stand ? 1.15 : 1), yy + b * h, z + 0.05).applyMatrix4(base); P.push(_v1.x, _v1.y, _v1.z); _v1.set(0, 0.45, 0.9).transformDirection(base); N.push(_v1.x, _v1.y, _v1.z); C.push(l, l, l); U.push(u0 + (a > 0) / 16, v1 - (b ? 0.002 : 0.496)); }
        I.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
    }
    box(-8.95, 8.95, -0.5, 9.4, -11.3, -11.1, '#a7abae'); for (const x of [-8.9, 0, 8.9]) box(x - 0.14, x + 0.14, 0, 12.4, -11.6, -11.3, '#5f666e', [0.4, 0.6, 0]);
    {                                                              // roof on cantilevered trusses, open at the front
      const rf = new THREE.BoxGeometry(18, 0.16, 14.4); K.add(rf, '#8d9399', [0.55, 0.3, 0], new THREE.Matrix4().makeRotationX(-0.075).setPosition(0, 12.7, -4.9).premultiply(base)); box(-9, 9, 12.75, 13.35, 2.2, 2.3, '#d8dbde', [0.5, 0.2, 0]);
      for (const x of [-8.9, 0, 8.9]) for (const [a, b] of [[[-11.4, 11.6], [2, 12.9]], [[-11.4, 9], [-3, 12.2]]]) { const len = Math.hypot(b[0] - a[0], b[1] - a[1]), g = new THREE.BoxGeometry(0.14, 0.2, len); K.add(g, '#5f666e', [0.4, 0.6, 0], new THREE.Matrix4().makeRotationX(-Math.atan2(b[1] - a[1], b[0] - a[0])).setPosition(x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2).premultiply(base)); }
      if (night) box(-8.5, 8.5, 12.3, 12.38, -5, -4.7, '#fff3da', [0.4, 0, 0]);
    }
  }
  add(K.build(), pbrMaterial({ clearcoat: 0 }), true, R3.q.shadows > 0);
  const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.setIndex(I);
  const pm = cutoutMaterial(crowdTex(), { move: 'float ph = floor(float(gl_VertexID) / 4.0) * 2.399; transformed.y += max(0.0, sin(uTime * 5.0 + ph)) * step(0.86, fract(ph * 0.37)) * 0.12; transformed.xz += sin(uTime * 1.3 + ph) * 0.012;' });
  if (night) { pm.emissive.set(0xffffff); pm.emissiveMap = pm.map; pm.emissiveIntensity = 0.12; }
  add(g, pm, false, false);
}
