// =====================================================================================
//  8h. THE CAR'S SHAPE — a 2026-size Grand Prix car (3.4 m wheelbase, 1.9 m wide) modelled in code, in three levels of detail.
//      The body is one smooth skin: every cross-section is a blend of chassis, sidepod and engine cover, so they run into each other.
//      Model axes: +z forward, +y up, +x the car's left; origin on the ground midway between the axles.
// =====================================================================================
const CAR_AX = 1.7, CAR_R = 0.36, HELM = [0, 0.735, -0.03];
const MAT_ID = { plain: 0, paint: 1, carbon: 2, tyre: 3, helmet: 4, brake: 5, light: 6, display: 7, suit: 8, cover: 9 };
// smooth curve through rows [z, a, b, ...] (z falling)
function tableAt(T, z) {
  const n = T.length; if (z >= T[0][0]) return T[0].slice(1); if (z <= T[n - 1][0]) return T[n - 1].slice(1);
  let i = 0; while (T[i + 1][0] > z) i++;
  const A = T[i], B = T[i + 1], P = T[Math.max(0, i - 1)], N = T[Math.min(n - 1, i + 2)], h = B[0] - A[0], t = (z - A[0]) / h, t2 = t * t, t3 = t2 * t;
  return A.slice(1).map((a, k) => { const b = B[k + 1], m0 = (b - P[k + 1]) / (B[0] - P[0]) * h, m1 = (N[k + 1] - a) / (N[0] - A[0]) * h; return a * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + m1 * (t3 - t2); });
}
// half width, bottom, top, corner radius, narrowing toward the top
const CHASSIS = [[2.68, 0.05, 0.17, 0.215, 0.02, 0], [2.62, 0.082, 0.158, 0.243, 0.035, 0], [2.4, 0.105, 0.165, 0.305, 0.05, 0.05], [2.05, 0.128, 0.19, 0.405, 0.06, 0.08], [1.7, 0.15, 0.22, 0.5, 0.06, 0.1], [1.3, 0.178, 0.225, 0.585, 0.065, 0.12], [0.9, 0.222, 0.19, 0.635, 0.075, 0.12], [0.5, 0.285, 0.14, 0.662, 0.085, 0.1], [0, 0.32, 0.1, 0.672, 0.085, 0.1], [-0.35, 0.325, 0.09, 0.66, 0.09, 0.12], [-0.9, 0.29, 0.09, 0.58, 0.1, 0.15], [-1.4, 0.2, 0.09, 0.46, 0.09, 0.15], [-1.9, 0.105, 0.12, 0.39, 0.05, 0.1], [-2.2, 0.07, 0.2, 0.36, 0.035, 0]];
const COVER = [[-0.24, 0.125, 0.5, 0.965, 0.1, 0.25], [-0.6, 0.14, 0.45, 0.95, 0.11, 0.35], [-1, 0.125, 0.35, 0.855, 0.09, 0.45], [-1.5, 0.09, 0.3, 0.685, 0.06, 0.5], [-2, 0.055, 0.25, 0.5, 0.04, 0.4], [-2.2, 0.045, 0.24, 0.41, 0.03, 0.3]];
// outer edge, bottom, top at the root, corner radius, fall of the top toward the outside
const POD = [[0.36, 0.7, 0.36, 0.605, 0.06, 0.03], [0, 0.735, 0.3, 0.6, 0.085, 0.06], [-0.5, 0.71, 0.21, 0.555, 0.1, 0.12], [-0.9, 0.615, 0.15, 0.475, 0.1, 0.14], [-1.3, 0.45, 0.11, 0.35, 0.08, 0.1], [-1.6, 0.27, 0.1, 0.26, 0.05, 0.04]];
const POD_Z = 0.36, POD_L = 0.07, HOOP_Z = -0.24, HOOP_L = 0.05;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const rbox = (x, y, w, h, r) => { r = Math.min(r, w, h); const a = Math.abs(x) - w + r, b = Math.abs(y) - h + r; return (a > 0 && b > 0 ? Math.sqrt(a * a + b * b) : a > b ? a : b) - r; };
function hullSection(z) {
  const c = tableAt(CHASSIS, z), e = z < HOOP_Z + HOOP_L ? tableAt(COVER, z) : null, p = z < POD_Z + POD_L && z > -1.75 ? tableAt(POD, z) : null;
  const round = (f, L) => z > f ? Math.sqrt(Math.max(0, 1 - ((z - f) / L) ** 2)) : 1, es = round(HOOP_Z, HOOP_L), ps = round(POD_Z, POD_L), cy = (c[1] + c[2]) / 2, ch = (c[2] - c[1]) / 2;
  const oy = p ? Math.min(cy, 0.42) : cy;                               // every ray from here meets the skin once
  return { oy, d: (x, y) => {
    let d = rbox(x * (1 + c[4] * (y - cy) / ch), y - cy, c[0], ch, c[3]);
    if (e) { const m = (e[1] + e[2]) / 2, h = (e[2] - e[1]) / 2, my = e[2] - h * es; d = smin(d, rbox(x * (1 + e[4] * (y - m) / h), y - my, e[0] * (0.55 + 0.45 * es), h * es, e[3]), 0.09); }
    if (p) { const u = clamp((x - 0.15) / (p[0] - 0.15), 0, 1), top = p[2] - p[4] * u * u, bot = p[1] + 0.045 * u * u, m = (top + bot) / 2, w = (p[0] - 0.1) / 2; d = smin(d, rbox(x - 0.1 - w, y - m, w * (0.9 + 0.1 * ps), (top - bot) / 2 * ps, p[3]), z > 0.2 ? 0.05 : 0.09); }
    return d;
  } };
}
// half outline of a cross-section from the bottom centre to the top centre: n points, evenly spaced along it
function hullRing(z, n) {
  const S = hullSection(z), raw = [], M = 96; let last = 0;
  for (let i = 0; i <= M; i++) {
    const a = -Math.PI / 2 + Math.PI * i / M, cx = Math.cos(a), cy = Math.sin(a); let t = last * 0.85, d; if (S.d(cx * t, S.oy + cy * t) > -0.005) t = 0.01;
    while (t < 1.2 && (d = S.d(cx * t, S.oy + cy * t)) < 0) t += Math.max(0.006, -d * 0.8);
    let lo = Math.max(0, t - 0.03), hi = t; for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (S.d(cx * m, S.oy + cy * m) < 0) lo = m; else hi = m; }
    last = hi; raw.push([cx * hi, S.oy + cy * hi]);
  }
  raw[0][0] = raw[M][0] = 0;
  const L = [0]; for (let i = 1; i <= M; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const out = []; for (let i = 0, k = 0; i < n; i++) { const s = L[M] * i / (n - 1); while (k < M - 1 && L[k + 1] < s) k++; const u = (s - L[k]) / Math.max(1e-6, L[k + 1] - L[k]); out.push([lerp(raw[k][0], raw[k + 1][0], u), lerp(raw[k][1], raw[k + 1][1], u), z]); }
  return out;
}
// cockpit opening (seen from above) and the air intakes (seen from the front): < 1 inside. The paint shader cuts the same shapes.
const COCKPIT = { z: 0.16, l: 0.43, w: 0.228 }, INLET = { x: 0.5, y: 0.505, w: 0.165, h: 0.058 }, SCOOP = { y: 0.868, w: 0.083, h: 0.066 };
const p3 = v => Math.abs(v) ** 3, inCockpit = (x, y, z) => y > 0.52 && p3(x / COCKPIT.w) + p3((z - COCKPIT.z) / COCKPIT.l) < 1;

function carShape(level) {                                  // 0 close up, 1 normal, 2 far away
  const parts = {}, q = (a, b, c) => level === 0 ? a : level === 1 ? b : c, BLACK = [0.012, 0.012, 0.013], CARBON = [0.05, 0.051, 0.054], STEEL = [0.55, 0.55, 0.56];
  // a surface from a grid of points; smooth normals; closed shapes are turned the right way out by their volume
  const surf = (G, o = {}) => {
    const R = G.length, C = G[0].length, idx = [], weld = new Map(), N = G.map(r => r.map(p => { const k = (Math.round(p[0] * 2e4) + 65536) * 17179869184 + (Math.round(p[1] * 2e4) + 65536) * 131072 + Math.round(p[2] * 2e4) + 65536; let n = weld.get(k); if (!n) weld.set(k, n = [0, 0, 0]); return n; })); let vol = 0;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) for (const t of [[[i, j], [i + 1, j], [i, j + 1]], [[i, j + 1], [i + 1, j], [i + 1, j + 1]]]) {
      const [a, b, c] = t.map(([u, v]) => G[u][v]), e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], A = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); if (A < 1e-10) continue;
      vol += a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; idx.push(t); if (o.flat) { t.n = n.map(v => v / A); continue; }
      for (const [u, v] of t) { const m = N[u][v]; m[0] += n[0]; m[1] += n[1]; m[2] += n[2]; }
    }
    const sgn = o.sign || ((vol < 0) !== !!o.inside ? -1 : 1), kind = o.kind || 'carbon', col = o.col || (kind === 'carbon' ? CARBON : BLACK), pbr = o.pbr || { carbon: [0.42, 0, 0.35], paint: [0.34, 0, 1], tyre: [0.82, 0, 0], helmet: [0.3, 0, 1], cover: [0.35, 0.2, 0.6], suit: [0.9, 0, 0] }[kind] || [0.5, 0, 0];
    for (const mir of o.mirror ? [1, -1] : [1]) {
      const T = parts[(mir < 0 && o.partR) || o.part || 'body'] || (parts[(mir < 0 && o.partR) || o.part || 'body'] = { pos: [], nor: [], col: [], pbr: [], uv: [], aux: [] });
      for (const t of idx) {
        if (o.skip && t.every(([i, j]) => o.skip(...G[i][j]))) continue;
        for (const [i, j] of sgn * mir > 0 ? t : [t[0], t[2], t[1]]) {
          const p = G[i][j], hy = p[1] + (o.part === 'flap' ? 0.9 : o.part === 'steer' ? 0.3 : 0); let n = t.n || N[i][j]; const l = (Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1) * sgn; n = [n[0] / l * mir, n[1] / l, n[2] / l];
          T.pos.push(p[0] * mir, p[1], p[2]); T.nor.push(...n); T.col.push(...col); T.pbr.push(...pbr);
          const uv = o.uv ? o.uv(i / (R - 1), j / (C - 1), n, mir) : null; T.uv.push(...(uv || (kind === 'paint' ? [-1, -1] : [(p[0] + p[2]) * 6, (p[1] + p[2] * 0.2) * 6])));
          T.aux.push(MAT_ID[kind], (o.ao ?? 1) * (o.part && o.part.startsWith('wheel') ? 1 : n[1] < -0.2 ? clamp(0.3 + hy * 0.6, 0.35, 0.85) : clamp(0.55 + hy * 1.4, 0.55, 1)), o.zone || 0);
        }
      }
    }
  };
  const ring = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i === n ? 0 : i / n * 2 * Math.PI, i / n)), span = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const cap = (r, o) => { const c = [0, 1, 2].map(k => r.slice(0, -1).reduce((a, p) => a + p[k], 0) / (r.length - 1)); surf([r, r.map(() => c)], o); };
  // tube through points (radius a, squashed to b along 'up')
  const tube = (P, a, b, o = {}, ns = q(8, 6, 4), nl = q(5, 3, 1)) => {
    const V = P.map(p => new THREE.Vector3(...p)), cv = V.length > 2 ? new THREE.CatmullRomCurve3(V) : new THREE.LineCurve3(V[0], V[1]), m = V.length > 2 ? nl * (V.length - 1) : 1, up = new THREE.Vector3(...(o.up || [0, 1, 0])), t = new THREE.Vector3(), s = new THREE.Vector3(), w = new THREE.Vector3();
    const G = span(m, u => { const c = cv.getPoint(u); cv.getTangent(u, t); s.crossVectors(up, t).normalize(); w.crossVectors(t, s).normalize(); const ta = o.taper ? o.taper(u) : 1; return ring(ns, k => [c.x + (s.x * Math.cos(k) * a + w.x * Math.sin(k) * b) * ta, c.y + (s.y * Math.cos(k) * a + w.y * Math.sin(k) * b) * ta, c.z + (s.z * Math.cos(k) * a + w.z * Math.sin(k) * b) * ta]); });
    surf(G, o); if (o.caps !== false && level < 2) { cap(G[0], { ...o, sign: 0 }); cap(G[m], { ...o, sign: 0 }); }
  };
  // wing element: section stations [x, z of leading edge, y, chord, angle (nose down), camber]
  const wing = (S, n, thick, o) => {
    const m = q(9, 5, 3), sec = []; for (let i = 0; i <= m; i++) { const u = (1 - Math.cos(Math.PI * i / m)) / 2; sec.push([u, 1]); } for (let i = m - 1; i >= 0; i--) sec.push([(1 - Math.cos(Math.PI * i / m)) / 2, -1]);
    const T = S.map(r => [-r[0], ...r.slice(1)]).sort((a, b) => b[0] - a[0]);
    surf(span(n, v => { const x = lerp(S[0][0], S[S.length - 1][0], v), [z, y, c, a, cam] = tableAt(T, -x), ca = Math.cos(a), sa = Math.sin(a);
      return sec.map(([u, s]) => { const th = 5 * thick * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4), py = -cam * 4 * u * (1 - u) + s * th; return [x, y + (py * ca + u * sa) * c, z - (u * ca - py * sa) * c]; }); }), o);
  };
  // thin plate: grid of centre points pushed out both ways
  const plate = (G, t, o) => { const R = G.length - 1, E = [...G.map((r, i) => r.map((p, j) => [p[0] + t * (i && i < R && j && j < r.length - 1 ? 1 : 0.25), p[1], p[2]])), ...G.slice().reverse().map((r, i) => r.map((p, j) => [p[0] - t * (i && i < R && j && j < r.length - 1 ? 1 : 0.25), p[1], p[2]]))]; surf(E, o); };

  // ---- skin: nose, chassis, sidepods, engine cover ----
  const Z = [], dens = [[2.68, 2.55, q(8, 4, 2)], [2.55, 0.62, q(36, 16, 6)], [0.62, 0.435, q(5, 3, 1)], [0.43, 0.34, q(12, 6, 2)], [0.34, -0.17, q(14, 7, 3)], [-0.19, -0.27, q(10, 5, 2)], [-0.27, -2.2, q(38, 17, 7)]];
  for (const [a, b, n] of dens) for (let i = 0; i < n; i++) Z.push(lerp(a, b, i / n)); Z.push(-2.2);
  const skin = Z.map(z => hullRing(z, q(52, 28, 13))), full = r => [...r, ...r.slice(0, -1).reverse().map(p => [-p[0], p[1], p[2]])];
  surf(skin.map(full), { kind: 'paint', sign: 0, skip: inCockpit });
  cap(full(skin[0]), { kind: 'paint' }); cap(full(skin[skin.length - 1]), {});
  // ---- openings ----
  const oval = (n, w, h, f) => ring(n, a => { const c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3); return f(c * k * w, s * k * h); }), hole = (x, y, w, h, z0, z1, m) => {
    const n = q(28, 16, 8); surf([0, 0.5, 1].map(u => oval(n, w * (1 - u * 0.25), h * (1 - u * 0.2), (a, b) => [x + a, y + b, lerp(z0, z1, u)])), { col: BLACK, inside: true, mirror: m, ao: 0.35 });
    surf([0, 1].map(u => oval(n, w * (1 - u), h * (1 - u), (a, b) => [x + a, y + b, z1 + 0.01])), { kind: 'plain', sign: 0, col: [0.03, 0.03, 0.032], pbr: [0.7, 0.4, 0], inside: true, mirror: m, ao: 0.25 });
    if (level < 2) surf(oval(n, w, h, (a, b) => [a, b]).map(([a, b]) => ring(6, k => { const l = Math.hypot(a / w, b / h) || 1; return [x + a + a / w / l * Math.cos(k) * 0.007, y + b + b / h / l * Math.cos(k) * 0.007, z0 + Math.sin(k) * 0.011]; })), { mirror: m });
  };
  hole(INLET.x, INLET.y, INLET.w, INLET.h, POD_Z + POD_L - 0.012, 0.12, true); hole(0, SCOOP.y, SCOOP.w, SCOOP.h, HOOP_Z + HOOP_L - 0.008, -0.45, false);
  if (level < 2) tube([[0, SCOOP.y + 0.06, -0.21], [0, SCOOP.y - 0.06, -0.21]], 0.02, 0.006, { up: [1, 0, 0] });
  const rim = (k, y, n = q(40, 22, 10)) => ring(n, a => { const c = Math.cos(a), s = Math.sin(a), m = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3) * k, z = COCKPIT.z + s * m * COCKPIT.l; return [c * m * COCKPIT.w, y(z), z]; }), top = z => tableAt(CHASSIS, z)[2];
  surf([[1, z => top(z) - 0.012], [0.97, () => 0.5], [0.85, () => 0.3], [0.02, () => 0.28]].map(([k, f]) => rim(k, f)), { col: BLACK, sign: 0, inside: true, ao: 0.4, pbr: [0.8, 0, 0] });
  if (level < 2) surf(rim(1, z => top(z) - 0.006).map(p => { const l = Math.hypot(p[0], p[2] - COCKPIT.z) || 1, nx = p[0] / l, nz = (p[2] - COCKPIT.z) / l, f = p[2] < 0.12 ? 1.7 : 0.8; return ring(q(8, 6, 4), a => [p[0] - nx * (0.008 - Math.cos(a) * 0.017 * f), p[1] + Math.sin(a) * 0.017 * f, p[2] - nz * (0.008 - Math.cos(a) * 0.017 * f)]); }), { kind: 'suit', zone: 1, pbr: [0.75, 0, 0.1] });

  // ---- driver ----
  surf(span(q(20, 12, 6), v => ring(q(28, 16, 8), a => { const e = Math.PI * v, s = Math.sin(e), y = Math.cos(e), x = Math.sin(a) * s, z = Math.cos(a) * s, chin = y < 0 && z > 0 ? 1 + 0.16 * z * Math.min(1, -y * 2) : 1; return [HELM[0] + x * 0.122, HELM[1] + y * (y > 0 ? 0.128 : 0.118), HELM[2] + z * 0.148 * chin]; })), { kind: 'helmet' });
  surf([[0.05, 0.665, -0.1], [0.075, 0.63, -0.09], [0.19, 0.585, -0.07], [0.21, 0.5, -0.02], [0.2, 0.3, 0.05]].map(([w, y, z]) => ring(q(16, 10, 6), a => [Math.cos(a) * w, y, z + Math.sin(a) * Math.min(0.12, w * 0.8)])), { kind: 'suit' });
  if (level < 2) for (const s of [1, -1]) tube([[s * 0.17, 0.56, -0.03], [s * 0.195, 0.5, 0.16], [s * 0.145, 0.555, 0.36]], 0.042, 0.042, { kind: 'suit', taper: u => 1 - u * 0.3 });
  tube([[0, 0.66, -0.17], [0, 0.6, -0.17]], 0.17, 0.05, { up: [0, 0, 1], col: BLACK, pbr: [0.7, 0, 0.1] });
  // halo: centre blade, then a ring round the driver to the roll hoop
  tube([[0, 0.62, 0.7], [0, 0.745, 0.605], [0, 0.838, 0.515]], 0.014, 0.034, { zone: 5 }, q(12, 8, 4));
  tube([[-0.235, 0.6, -0.36], [-0.25, 0.7, -0.24], [-0.262, 0.785, -0.12], [-0.25, 0.835, 0.1], [-0.175, 0.852, 0.36], [0, 0.852, 0.5], [0.175, 0.852, 0.36], [0.25, 0.835, 0.1], [0.262, 0.785, -0.12], [0.25, 0.7, -0.24], [0.235, 0.6, -0.36]], 0.027, 0.024, { kind: 'paint', zone: 5 }, q(12, 8, 4), q(5, 3, 1));

  // ---- front wing: four elements, endplates ----
  const FW = { part: 'wingL', partR: 'wingR', mirror: true }, sp = q(18, 9, 4), el = (k, dz, dy, c0, c1, ang) => wing([[0.1, 2.56 - dz, 0.115 + dy, c0 * 0.8, ang * 0.7, 0.1], [0.3, 2.6 - dz, 0.105 + dy, c0, ang, 0.12], [0.6, 2.56 - dz, 0.085 + dy * 1.02, c0 * 0.96, ang * 1.02, 0.13], [0.8, 2.49 - dz * 0.94, 0.09 + dy * 0.94, c1, ang * 0.86, 0.1], [0.885, 2.44 - dz * 0.86, 0.1 + dy * 0.82, c1 * 0.85, ang * 0.6, 0.06]], sp, 0.09, { ...FW, ...k });
  el({}, 0, 0, 0.19, 0.16, 0.1); el({}, 0.172, 0.046, 0.12, 0.1, 0.36); el({ kind: 'paint', zone: 2 }, 0.268, 0.108, 0.105, 0.09, 0.56); el({ kind: 'paint', zone: 1 }, 0.345, 0.178, 0.095, 0.08, 0.72);
  wing([[-0.12, 2.58, 0.112, 0.19, 0.08, 0.1], [0.12, 2.58, 0.112, 0.19, 0.08, 0.1]], 3, 0.1, {});
  for (const s of [1, -1]) tube([[s * 0.06, 0.19, 2.52], [s * 0.065, 0.125, 2.5]], 0.008, 0.05, { up: [0, 0, 1], kind: 'paint', zone: 1 });
  plate(span(q(12, 6, 2), u => span(q(7, 4, 2), v => { const z = lerp(2.5 - 0.1 * v * v, 2.03 + 0.05 * v, u), hTop = lerp(0.2, 0.37, Math.min(1, u * 1.7)); return [0.888 + 0.03 * u * u + 0.018 * (1 - v) ** 2 - 0.02 * v * v, lerp(0.05, hTop, v), z]; })), 0.005, { ...FW, kind: 'paint', zone: 2, uv: (i, j, n, m) => { const u = i < 0.5 ? i * 2 : 2 - i * 2; return n[0] * m > 0.3 ? decalUv(0, m > 0 ? u : 1 - u, (j - 0.42) * 3.4) : null; } });
  wing([[0.86, 2.45, 0.05, 0.38, 0, 0], [0.945, 2.36, 0.056, 0.28, 0, 0]], 2, 0.03, FW);
  if (level < 2) { wing([[0.9, 2.3, 0.2, 0.2, 0.3, 0.05], [0.945, 2.26, 0.21, 0.13, 0.3, 0.05]], 2, 0.07, FW); for (const x of [0.36, 0.62]) for (const [z, y] of [[2.43, 0.13], [2.3, 0.2]]) tube([[x, y, z], [x, y + 0.035, z - 0.06]], 0.0025, 0.012, { ...FW, up: [0, 1, 0.4] }, 4); }

  // ---- floor, fences, edge wings, diffuser ----
  const FLOOR = [[1.0, 0.16, 0.12], [0.86, 0.34, 0.09], [0.66, 0.56, 0.075], [0.4, 0.72, 0.07], [0, 0.755, 0.068], [-0.8, 0.75, 0.066], [-1.15, 0.69, 0.066], [-1.36, 0.555, 0.07], [-1.6, 0.535, 0.09], [-1.85, 0.53, 0.16], [-2.12, 0.52, 0.29]];
  surf(span(q(44, 22, 9), v => { const z = lerp(1.0, -2.12, v), [w, y] = tableAt(FLOOR, z), n = q(14, 8, 4), row = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1; row.push([u * w, y + 0.018 * Math.abs(u) ** 6 * (z > -1.2 ? 1 : 0) + 0.012, z]); } for (let i = n; i >= 0; i--) { const u = i / n * 2 - 1; row.push([u * w * 0.985, (Math.abs(u) < 0.2 ? Math.min(y, 0.05) : y) - 0.004, z]); } row.push(row[0]); return row; }), { sign: 0 });
  for (let k = 0; k < q(4, 3, 1); k++) { const x = 0.3 + k * 0.105; plate(span(4, u => span(2, v => [x + 0.09 * (1 - u) ** 2 * (k + 1) * 0.5 - 0.02 * u, 0.055 + v * (0.15 - 0.09 * u - k * 0.012), 0.98 - k * 0.1 - u * 0.42])), 0.0035, { mirror: true }); }
  wing([[0.735, 0.34, 0.115, 0.5, 0.02, 0.02], [0.79, 0.24, 0.135, 0.3, 0.05, 0.02]], 3, 0.02, { mirror: true });
  if (level < 2) { plate(span(8, u => span(2, v => [0.755 - 0.06 * u * u, 0.085 + v * 0.04, 0.05 - u * 1.05])), 0.003, { mirror: true }); for (let k = 0; k < 3; k++) plate(span(3, u => span(2, v => [0.12 + k * 0.14, 0.075 + v * (0.02 + 0.17 * u), -1.55 - u * 0.52])), 0.003, { mirror: true }); }
  plate(span(4, u => span(3, v => [0.527, 0.05 + v * (0.1 + 0.2 * u), -1.5 - u * 0.62])), 0.004, { mirror: true });

  // ---- rear wing, beam wing, pylons, crash structure ----
  const RW = 0.485, UV_REAR = (i, j, n, m) => j > 0.5 ? decalUv(0, 1 - i, 1.1 - (j - 0.5) * 2.4) : decalUv(0, i, j * 2.4 - 0.1);
  wing([[-RW, -2.02, 0.79, 0.27, 0.02, 0.1], [-0.25, -2.0, 0.765, 0.28, 0.06, 0.12], [0, -2.0, 0.76, 0.28, 0.06, 0.12], [0.25, -2.0, 0.765, 0.28, 0.06, 0.12], [RW, -2.02, 0.79, 0.27, 0.02, 0.1]], q(16, 8, 4), 0.1, { kind: 'paint', zone: 2 });
  wing([[-RW + 0.008, 0.175, -0.098, 0.2, 0.52, 0.1], [RW - 0.008, 0.175, -0.098, 0.2, 0.52, 0.1]], q(8, 4, 2), 0.09, { part: 'flap', kind: 'paint', zone: 2, uv: UV_REAR });
  plate(span(q(14, 7, 3), u => span(q(12, 6, 3), v => { const y = lerp(0.42, 0.915, v), back = -2.4 + 0.1 * (1 - v) ** 2, front = -1.93 - 0.1 * Math.max(0, 0.45 - v) - 0.05 * Math.max(0, v - 0.8) * 5; return [RW + 0.012 - 0.05 * Math.max(0, 1 - v * 2.4) ** 2 - 0.028 * Math.max(0, (v - 0.86) / 0.14) ** 2, y - 0.02 * u * v, lerp(front, back, u)]; })), 0.006, { mirror: true, kind: 'paint', zone: 4, uv: (i, j, n, m) => { const u = i < 0.5 ? i * 2 : 2 - i * 2; return n[0] * m > 0.3 ? decalUv(1, m > 0 ? u : 1 - u, (j - 0.7) * 6) : null; } });
  for (const dy of [0, 0.075]) wing([[-0.46, -2.04 - dy, 0.4 + dy, 0.16, 0.25 + dy * 3, 0.1], [0, -2.0 - dy, 0.375 + dy, 0.17, 0.25 + dy * 3, 0.12], [0.46, -2.04 - dy, 0.4 + dy, 0.16, 0.25 + dy * 3, 0.1]], q(10, 5, 2), 0.09, {});
  for (const s of [1, -1]) tube([[s * 0.05, 0.36, -2.1], [s * 0.055, 0.56, -2.16], [s * 0.055, 0.75, -2.12]], 0.008, 0.055, { up: [0, 0, 1] });
  surf(span(4, u => ring(q(16, 10, 6), a => { const c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** -0.25; return [c * k * lerp(0.07, 0.052, u), 0.29 + s * k * lerp(0.085, 0.06, u), -2.18 - u * 0.24]; })), {});
  surf([[1, 0], [1, 0.012], [0, 0.012]].map(([k, d]) => [[1, 1], [-1, 1], [-1, -1], [1, -1], [1, 1]].map(([x, y]) => [x * k * 0.036, 0.29 + y * k * 0.056, -2.42 - d])), { kind: 'light', flat: true });
  surf([[1, 0], [1, 0.008], [0, 0.008]].map(([k, d]) => [[1, 1], [-1, 1], [-1, -1], [1, -1], [1, 1]].map(([x, y]) => [RW + 0.012 + x * k * 0.007, 0.72 + y * k * 0.085, -2.4 - d])), { kind: 'light', flat: true, mirror: true });
  const pipe = (r, o) => surf([[r * 0.9, -2.0], [r, -2.2], [r * 1.02, -2.3], [r * 0.9, -2.3], [r * 0.85, -2.1]].map(([a, z]) => ring(q(20, 12, 6), k => [Math.cos(k) * a, 0.44 + Math.sin(k) * a, z])), o); pipe(0.052, { kind: 'plain', col: [0.32, 0.25, 0.2], pbr: [0.34, 1, 0], sign: 0 });
  // shark fin, camera pod, mirrors, aerials
  plate(span(q(12, 6, 3), u => span(3, v => { const z = lerp(-0.85, -2.08, u), y0 = tableAt(COVER, z)[2] - 0.02, y1 = lerp(0.91, 0.72, u); return [0, lerp(y0, Math.max(y0, y1), v), z - (1 - v) * 0.0]; })), 0.004, { kind: 'paint', zone: 6 });
  tube([[0, 0.94, -0.3], [0, 1.01, -0.31]], 0.012, 0.045, { up: [0, 0, 1] }); surf(span(8, v => { const u = v * 2 - 1, k = Math.sqrt(Math.max(0, 1 - u ** 4)); return ring(q(12, 8, 6), a => [u * 0.125, 1.028 + Math.sin(a) * 0.02 * k, -0.31 + Math.cos(a) * 0.06 * k]); }), { kind: 'plain', zone: 7, col: [0.02, 0.02, 0.022], pbr: [0.4, 0, 0.5] });
  const mz = 0.5, mx = 0.545; surf(span(6, v => { const u = v * 2 - 1, k = (1 - Math.abs(u) ** 5) ** 0.2; return ring(q(16, 10, 6), a => { const s = Math.sin(a), c = Math.cos(a); return [mx + u * 0.095, 0.735 + s * 0.031 * k, mz + (c > 0 ? c * 0.07 : c * 0.012) * k]; }); }), { kind: 'paint', zone: 1, mirror: true });
  surf([[-1, 1], [1, 1]].map(([x]) => [[mx + x * 0.074, 0.735 - 0.019, mz - 0.0135], [mx + x * 0.074, 0.735 + 0.019, mz - 0.0135]]), { kind: 'plain', flat: true, col: [0.72, 0.76, 0.8], pbr: [0.03, 1, 0], sign: -1, mirror: true });
  for (const [a, b] of [[[0.25, 0.63, 0.48], [0.47, 0.73, 0.5]], [[0.6, 0.6, 0.33], [0.585, 0.71, 0.5]]]) tube([a, b], 0.018, 0.005, { mirror: true, up: [0, 1, 0] });
  if (level < 2) { tube([[0, 0.5, 1.72], [0, 0.585, 1.71]], 0.006, 0.004, { up: [0, 0, 1], col: STEEL, kind: 'plain', pbr: [0.3, 1, 0] }, 5); for (const [x, z, h] of [[0.03, 1.18, 0.06], [-0.05, 1.0, 0.045], [0, -0.62, 0.05]]) { const y = z < 0 ? tableAt(COVER, z)[2] : top(z); tube([[x, y - 0.01, z], [x, y + h, z - 0.02]], 0.002, 0.009, { up: [0, 0, 1], col: BLACK }, 5); } }

  // ---- suspension: aerofoil-section links ----
  const link = (a, b, c = 0.028, t = 0.009) => tube([a, b], c, t, { mirror: true, kind: 'carbon', pbr: [0.35, 0, 0.6] }, q(10, 6, 4));
  link([0.15, 0.475, 1.86], [0.665, 0.5, 1.72]); link([0.17, 0.49, 1.42], [0.665, 0.5, 1.69]); link([0.14, 0.255, 1.88], [0.68, 0.225, 1.72]); link([0.17, 0.27, 1.4], [0.68, 0.225, 1.69]); link([0.15, 0.44, 1.7], [0.655, 0.26, 1.71], 0.02, 0.01); link([0.14, 0.36, 1.92], [0.665, 0.36, 1.83], 0.02, 0.007);
  link([0.12, 0.43, -1.46], [0.57, 0.5, -1.68]); link([0.09, 0.42, -1.96], [0.57, 0.5, -1.72]); link([0.16, 0.19, -1.4], [0.58, 0.2, -1.68]); link([0.1, 0.2, -1.96], [0.58, 0.2, -1.72]); link([0.12, 0.3, -1.66], [0.57, 0.44, -1.7], 0.02, 0.01); link([0.09, 0.34, -1.7], [0.6, 0.36, -1.7], 0.032, 0.016);
  if (level < 2) for (let k = 0; k < 5; k++) wing([[0.5, -1.52, 0.2 + k * 0.066, 0.16, 0.16, 0.06], [0.575, -1.5, 0.205 + k * 0.066, 0.18, 0.16, 0.06]], 2, 0.05, { mirror: true });   // rear brake-duct winglets

  // ---- wheels (local: +x outboard, axle at the origin) ----
  const wheel = (part, w) => {
    const n = q(56, 32, 14), lathe = (P, o) => surf(P.map(([x, r]) => ring(n, a => [x, Math.sin(a) * r, Math.cos(a) * r])), { part, ...o }), e = w * 0.985;
    const half = q([[0.88, 0.236], [0.955, 0.25], [0.992, 0.272], [1, 0.294], [0.985, 0.315], [0.95, 0.333], [0.9, 0.3455], [0.83, 0.3535], [0.72, 0.3575], [0.4, 0.3595]], [[0.88, 0.236], [0.98, 0.262], [1, 0.294], [0.96, 0.33], [0.86, 0.351], [0.7, 0.3578]], [[0.9, 0.24], [1, 0.295], [0.86, 0.35]]), P = half.map(([x, r]) => [x * w, r]);
    lathe([...P, [0, 0.36], ...P.slice().reverse().map(([x, r]) => [-x, r])], { kind: 'tyre', col: [0.021, 0.021, 0.022], sign: 0 });
    lathe([[e * 0.87, 0.238], [e * 0.93, 0.243], [e * 0.945, 0.237], [e * 0.9, 0.229], [w - 0.035, 0.222]], { kind: 'plain', col: [0.16, 0.16, 0.17], pbr: [0.3, 1, 0], sign: 1 });
    lathe([[w - 0.035, 0.224], [w - 0.026, 0.205], [w - 0.022, 0.15], [w - 0.034, 0.085], [w - 0.046, 0.06]], { kind: 'cover', sign: 1 });
    lathe([[w - 0.05, 0.062], [w - 0.03, 0.045], [w - 0.012, 0.033], [w - 0.01, 0.018], [w - 0.022, 0.014], [w - 0.024, 0.0]], { kind: 'plain', col: STEEL, pbr: [0.28, 1, 0], sign: 1 });
    lathe([[-w * 0.88, 0.238], [-w * 0.9, 0.228], [-w * 0.55, 0.224], [-w * 0.55, 0.2], [-w - 0.012, 0.19], [-w - 0.018, 0.17], [-w - 0.012, 0]], { kind: 'brake', col: BLACK, pbr: [0.5, 0, 0.2], sign: -1 });
  };
  wheel('wheel_FL', 0.14); wheel('wheel_RL', 0.1875); parts.wheel_FR = parts.wheel_FL; parts.wheel_RR = parts.wheel_RL;

  // ---- steering wheel with display and gloves ----
  const ST = { part: 'steer' }, bw = (w, h, z0, z1, o) => { const r = z => oval(q(20, 12, 8), w, h, (a, b) => [a, b, z]); surf([r(z0), r(z1)], { ...ST, sign: 0, ...o }); cap(r(z0), { ...ST, ...o, sign: 0 }); };
  surf([oval(20, 0.001, 0.001, (a, b) => [a, b, -0.018]), oval(20, 0.115, 0.062, (a, b) => [a, b, -0.016]), oval(20, 0.125, 0.07, (a, b) => [a, b, 0]), oval(20, 0.11, 0.06, (a, b) => [a, b, 0.016]), oval(20, 0.001, 0.001, (a, b) => [a, b, 0.018])], ST);
  surf([[0.046, 0.0], [-0.046, 0.0]].map(([x]) => [[x, -0.012, -0.0195], [x, 0.04, -0.0195]]), { ...ST, kind: 'display', flat: true, sign: 1 });
  for (const s of [1, -1]) { tube([[s * 0.125, 0.055, -0.004], [s * 0.14, 0, -0.006], [s * 0.12, -0.06, -0.004]], 0.017, 0.017, { ...ST, col: BLACK, pbr: [0.9, 0, 0], up: [0, 0, 1] }); if (level < 2) { tube([[s * 0.135, 0.035, 0.006], [s * 0.15, 0.0, 0.012], [s * 0.135, -0.035, 0.004]], 0.03, 0.026, { ...ST, kind: 'suit', zone: 2, up: [0, 0, 1], taper: u => 0.75 + Math.sin(u * 3.14) * 0.3 }); for (let k = 0; k < 4; k++) surf([0.0001, 0.0065, 0.0065].map((r, i) => ring(8, a => [s * (0.066 + (k % 2) * 0.022) + Math.cos(a) * r, 0.03 - (k >> 1) * 0.045 + Math.sin(a) * r, i < 2 ? -0.026 : -0.015])), { ...ST, kind: 'plain', col: [[0.8, 0.03, 0.02], [0.02, 0.5, 0.1], [0.8, 0.5, 0.02], [0.03, 0.2, 0.8]][(k + (s > 0 ? 2 : 0)) % 4], sign: 0 }); } }
  if (level < 2) tube([[0, 0, 0.01], [0, 0.0, 0.2]], 0.025, 0.025, ST);

  for (const k in parts) if (!(parts[k].pos instanceof Float32Array)) for (const a in parts[k]) parts[k][a] = new Float32Array(parts[k][a]);
  const M4 = (x, y, z, rx = 0, ry = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z), B3 = (a, b) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));
  return { parts, helmet: B3([-0.122, 0.617, -0.178], [0.122, 0.863, 0.118]), dash: B3([-0.046, -0.012, -0.02], [0.046, 0.04, -0.019]),
    pivots: { wheel_FL: M4(0.81, CAR_R, CAR_AX), wheel_FR: M4(-0.81, CAR_R, CAR_AX, 0, Math.PI), wheel_RL: M4(0.7625, CAR_R, -CAR_AX), wheel_RR: M4(-0.7625, CAR_R, -CAR_AX, 0, Math.PI), flap: M4(0, 0.905, -2.375), steer: M4(0, 0.6, 0.4, 0.3) } };
}
