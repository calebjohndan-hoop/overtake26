// Browser test: after each circuit's world is built, sample every triangle of every mesh in the world (stands,
// barriers, fences, pit buildings, landmarks, boards, gantries, trees, buildings) and flag any point that stands
// on the racing surface between the white lines, 0.25 m to 5 m above the road: things a car would drive into.
// Every section of the lap is tested, so a stand built outside one corner but sitting on another part of the
// track that runs past it is caught too.
const O = window.__OT26, R3 = O.R3, D = O.dbg;
function roadProbe(T, meshesScen) {
  const G = meshesScen.length ? meshesScen[0].parent : null; if (!G) return;
  const cell = 4, grid = new Map(), key = (a, b) => a * 100003 + b;
  let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
  for (let i = 0; i < T.N; i++) {
    for (let d = -T.wr[i] + 0.3; d <= T.wl[i] - 0.3 + 1e-6; d += 0.9) {
      const x = T.x[i] + T.nx[i] * d, y = T.y[i] + T.ny[i] * d, k = key(Math.floor(x / cell), Math.floor(y / cell));
      let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(x, y, T.h[i] + Math.abs(d * Math.tan(T.bank ? T.bank[i] : 0)), i);   // banked road: the edge sits higher than the centre line
      bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
    }
  }
  const hitAt = (x, y, h) => {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const l = grid.get(key(cx + p, cy + q)); if (l) for (let j = 0; j < l.length; j += 4) { const dx = l[j] - x, dy = l[j + 1] - y; if (dx * dx + dy * dy < 0.5 && h > l[j + 2] + 0.25 && h < l[j + 2] + 5) return l[j + 3]; } }
    return -1;
  };
  const meshes = G.children.filter(m => m.isMesh || m.isInstancedMesh);
  const M0 = meshes[0].matrixWorld.constructor, M = new M0(), IM = new M0(), V = R3.views[0].cam.position.constructor, a = new V(), b = new V(), c = new V();
  const byMesh = new Map(); let tris = 0;
  for (const m of meshes) {
    if (!m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) continue;
    if (m === R3.line) continue;
    m.updateMatrixWorld(true); const pos = m.geometry.attributes.position, idx = m.geometry.index, nT = idx ? idx.count / 3 : pos.count / 3, inst = m.isInstancedMesh ? m.count : 1;
    if (nT > 400000) continue;
    for (let n = 0; n < inst; n++) {
      if (m.isInstancedMesh) { m.getMatrixAt(n, IM); M.multiplyMatrices(m.matrixWorld, IM); } else M.copy(m.matrixWorld);
      for (let t = 0; t < nT; t++) {
        const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(M); b.fromBufferAttribute(pos, ib).applyMatrix4(M); c.fromBufferAttribute(pos, ic).applyMatrix4(M); tris++;
        const xs0 = Math.min(a.x, b.x, c.x), xs1 = Math.max(a.x, b.x, c.x), ys0 = Math.min(-a.z, -b.z, -c.z), ys1 = Math.max(-a.z, -b.z, -c.z);
        if (xs1 < bx0 - 1 || xs0 > bx1 + 1 || ys1 < by0 - 1 || ys0 > by1 + 1) continue;
        const e = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)); if (e > 3000) continue;
        const k = Math.min(300, Math.ceil(e / 0.7));
        let done = false;
        for (let u = 0; u <= k && !done; u++) for (let v = 0; u + v <= k; v++) {
          const w = 1 - (u + v) / k, uu = u / k, vv = v / k, x = a.x * w + b.x * uu + c.x * vv, z = a.z * w + b.z * uu + c.z * vv, h = a.y * w + b.y * uu + c.y * vv, r = hitAt(x, -z, h);
          if (r >= 0) {
            const tag = (m.name || '') + '|' + (m.material && m.material.type) + '|' + (m.material && m.material.color ? m.material.color.getHexString() : '') + '|' + (m.material && m.material.map ? 'map' : '') + '|v' + pos.count;
            let o = byMesh.get(tag); if (!o) byMesh.set(tag, o = { n: 0, s: new Set(), ex: [] }); o.n++; o.s.add(Math.round(r * T.ds / 20) * 20); if (o.ex.length < 2) o.ex.push([+x.toFixed(1), +(-z).toFixed(1), +(h - T.h[r]).toFixed(1)]);
            done = true; break;
          }
        }
      }
    }
  }
  window.__roadOut = { id: T.def.id, meshes: meshes.length, tris, hits: [...byMesh].map(([t, o]) => ({ tag: t, n: o.n, at: [...o.s].slice(0, 8), ex: o.ex })) };
}
R3.probe = roadProbe;
window.__runRoad = id => {
  const def = O.CALENDAR.find(t => t.id === id), T = D.getTrack(def), sp = D.makeCarSpec({ aero: 1, drag: 1, power: 1 });
  const pv = D.speedProfile(T, sp, T.grip * 2.3 * 0.9 * 0.978, sp.mass + 70).v; D.buildWorld(T, pv); return window.__roadOut;
};
window.__roadReady = true;
