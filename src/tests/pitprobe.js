// Browser test: after each circuit's world is built, sample every scenery triangle (stands, landmarks, boards,
// gantries, trees, buildings) and flag any point standing on the pit-lane surface that cars drive on:
// entry/exit ramps from the track edge out to the corridor, and the lane from the pit wall to the garage fronts.
// "hits" = 1 m to 5.5 m above the lane (things a car would drive through); "overhead" = 5.5 m to 12 m.
const O = window.__OT26, R3 = O.R3, D = O.dbg;
function probe(T, meshes) {
  const P = T.pit, sg = P.sign, pw = i => sg > 0 ? T.wl[i] : T.wr[i], lim = i => P.lim ? P.lim[i] : 1e4, cell = 4, grid = new Map(), key = (a, b) => a * 100003 + b;
  let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9, nb = 0;
  for (let i = 0; i < T.N; i++) {
    const rel = P.rel(i); if (rel >= P.len) continue;
    const lane = rel >= P.rampIn && rel <= P.len - P.rampOut, d0 = lane ? Math.min(P.wallOff + 0.6, lim(i)) : pw(i), d1 = Math.max(d0 + 0.5, Math.min(lane ? P.laneOff + 7.6 : P.outerOff, lim(i) + 2.5));
    for (let d = d0; d <= d1 + 1e-6; d += 1) {
      const x = T.x[i] + T.nx[i] * sg * d, y = T.y[i] + T.ny[i] * sg * d, k = key(Math.floor(x / cell), Math.floor(y / cell));
      let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(x, y, T.h[i], i); nb++;
      bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
    }
  }
  const M = new (meshes[0].matrixWorld.constructor)(), IM = new (meshes[0].matrixWorld.constructor)(), V = R3.views[0].cam.position.constructor, a = new V(), b = new V(), c = new V();
  const hits = [], over = []; let tris = 0;
  const hitAt = (x, y, h) => {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const l = grid.get(key(cx + p, cy + q)); if (l) for (let j = 0; j < l.length; j += 4) { const dx = l[j] - x, dy = l[j + 1] - y; if (dx * dx + dy * dy < 0.81 && h > l[j + 2] - 1 && h < l[j + 2] + 12) return h < l[j + 2] + 5.5 ? l[j + 3] : -2 - l[j + 3]; } }
    return -1;
  };
  for (const m of meshes) {
    if (!m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) continue;
    m.updateMatrixWorld(true); const pos = m.geometry.attributes.position, idx = m.geometry.index, nT = idx ? idx.count / 3 : pos.count / 3, inst = m.isInstancedMesh ? m.count : 1;
    for (let n = 0; n < inst; n++) {
      if (m.isInstancedMesh) { m.getMatrixAt(n, IM); M.multiplyMatrices(m.matrixWorld, IM); } else M.copy(m.matrixWorld);
      for (let t = 0; t < nT; t++) {
        const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(M); b.fromBufferAttribute(pos, ib).applyMatrix4(M); c.fromBufferAttribute(pos, ic).applyMatrix4(M); tris++;
        const xs0 = Math.min(a.x, b.x, c.x), xs1 = Math.max(a.x, b.x, c.x), ys0 = Math.min(-a.z, -b.z, -c.z), ys1 = Math.max(-a.z, -b.z, -c.z);
        if (xs1 < bx0 - 1 || xs0 > bx1 + 1 || ys1 < by0 - 1 || ys0 > by1 + 1) continue;
        const e = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)), k = Math.min(400, Math.ceil(e / 0.8));
        let done = false;
        for (let u = 0; u <= k && !done; u++) for (let v = 0; u + v <= k; v++) {
          const w = 1 - (u + v) / k, uu = u / k, vv = v / k, x = a.x * w + b.x * uu + c.x * vv, z = a.z * w + b.z * uu + c.z * vv, h = a.y * w + b.y * uu + c.y * vv, r = hitAt(x, -z, h);
          if (r <= -2) { over.push(-2 - r); done = true; break; }
          if (r >= 0) { hits.push({ i: r, x: +x.toFixed(1), y: +(-z).toFixed(1), h: +(h - T.h[r]).toFixed(1), mat: m.material && m.material.type, col: m.material && m.material.color ? m.material.color.getHexString() : '', verts: pos.count }); done = true; break; }
        }
      }
    }
  }
  window.__probeOut = { id: T.def.id, band: nb, meshes: meshes.length, tris, hits: hits.length, overhead: over.length,
    rels: [...new Set(hits.map(h => Math.round(P.rel(h.i) / 10) * 10))].slice(0, 10), overRels: [...new Set(over.map(i => Math.round(P.rel(i) / 10) * 10))].slice(0, 6), sample: hits.slice(0, 3) };
}
R3.probe = probe;
window.__runProbe = id => {
  const def = O.CALENDAR.find(t => t.id === id), T = D.getTrack(def), sp = D.makeCarSpec({ aero: 1, drag: 1, power: 1 });
  const pv = D.speedProfile(T, sp, T.grip * 2.3 * 0.9 * 0.978, sp.mass + 70).v; D.buildWorld(T, pv); return window.__probeOut;
};
window.__probeReady = true;
