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
