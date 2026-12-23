// =====================================================================================
//  8g. TV CAMERAS — platforms above the fence. Each knows the stretch of track it can see past the barriers;
//      the director stays with a camera until the car leaves that stretch, then cuts to the one that will see it longest
// =====================================================================================
function buildTvCams(T) {
  const out = [], ds = T.ds, N = T.N, stepK = Math.max(1, Math.round(9 / ds)), bar = (i, left) => left ? Math.min(T.barL[i], T.inL[i]) : Math.min(T.barR[i], T.inR[i]);
  // is the point between the barriers somewhere along the lap from i, n samples in direction dir
  const inside = (x, y, i, n, dir) => { for (let k = -stepK; k <= n + stepK; k += stepK) { const j = (i + dir * k + N * 2) % N, dx = x - T.x[j], dy = y - T.y[j], a = dx * T.nx[j] + dy * T.ny[j]; if (Math.abs(dx * T.tx[j] + dy * T.ty[j]) < 6 && a < bar(j, true) + 0.6 && a > -bar(j, false) - 0.6) return true; } return false; };
  for (let s = 0, gap = Math.min(90, T.L / 75); s < T.L; s += gap) for (const left of [true, false]) {
    const i = trackIdx(T, s), off = (left ? 1 : -1) * (bar(i, left) + 0.3), x = T.x[i] + T.nx[i] * off, y = T.y[i] + T.ny[i] * off, see = [0, 0];
    [-1, 1].forEach((dir, q) => {
      for (let m = 12; m <= 270; m += 12) {
        const n = Math.round(m / ds), j = (i + dir * n + N * 2) % N; let ok = true;
        for (let f = 0.12; f < 0.98 && ok; f += 0.12) ok = inside(x + (T.x[j] - x) * f, y + (T.y[j] - y) * f, i, n, dir);
        if (!ok) break; see[q] = m;
      }
    });
    let top = T.h[i]; for (let j = 0; j < N; j += stepK) if (Math.hypot(T.x[j] - x, T.y[j] - y) < 40) top = Math.max(top, T.h[j]);      // stand above the fence of any other piece of track close by
    out.push({ s, a: see[0], b: see[1], p: new THREE.Vector3(x, top + 5.2 + (i % 3) * 1.2 + Math.max(0, -clamp(off, -22, 22) * Math.tan(T.bank[i])), -y) });
  }
  return out;
}
// metres until the camera loses the car, or -1
const tvSees = (c, s, T) => { const d = fwdDist(T, (c.s - c.a + T.L) % T.L, s); return d <= c.a + c.b ? c.a + c.b - d : -1; };
function tvShot(view, car, T, x, h, y, dt) {
  const cam = view.cam; let c = view.tv, cut = false;
  if (!R3.tvCams.includes(c) || tvSees(c, car.s, T) < 0) { c = R3.tvCams.reduce((p, q) => tvSees(q, car.s, T) > tvSees(p, car.s, T) ? q : p); view.tv = c; cut = true; }
  const t = performance.now() / 1000, d = c.p.distanceTo(_v2.set(x, h + 0.6, -y)), look = view.look || (view.look = new THREE.Vector3());
  if (cut || !view.init || look.distanceTo(_v2) > 30) { look.copy(_v2); view.init = true; } else look.lerp(_v2, 1 - Math.exp(-dt * (16 + 700 / Math.max(d, 12))));      // the operator pans a touch late and never quite holds still
  cam.position.copy(c.p); cam.up.set(0, 1, 0); cam.lookAt(look.x + Math.sin(t * 1.9) * d * 0.0009, look.y + Math.sin(t * 2.7 + 1) * d * 0.0007, look.z + Math.cos(t * 1.6) * d * 0.0009);
  const fov = clamp(2 * Math.atan((2.5 + 14 / Math.max(d, 8)) / d) * 57.3, 2.4, 50); if (cut) cam.fov = fov + 0.1; return fov;
}

// low shots from a camera car running with yours: [seconds, from, to, field of view, tilt] in metres ahead, to the open side, up
const ACTION = [[6, [-4.3, 2.5, 0.75], [0.7, 0, 0.5], 44, -0.17], [6, [5.4, 2.3, 0.6], [0.4, 0, 0.55], 42, 0.06], [5, [-0.6, 3.7, 0.55], [0.5, 0, 0.5], 50, 0.05], [5, [7.2, 0.7, 0.8], [0, 0.2, 0.6], 38, 0], [5, [-6.4, 0.9, 0.65], [2, 0, 0.6], 46, 0.04], [5, [2.7, 1.9, 1.7], [-0.2, 0, 0.5], 52, -0.08]];
const _acP = new THREE.Vector3(), _acL = new THREE.Vector3();
function actionShot(view, car, T, x, h, y, yaw, dt) {
  const cam = view.cam, A = view.act || (view.act = { k: -1, t: 0 }), i = trackIdx(T, car.s), d = (x - T.x[i]) * T.nx[i] + (y - T.y[i]) * T.ny[i], room = [T.barL[i] - d, T.barR[i] + d]; let cut = false;
  if ((A.t -= dt) <= 0 || !view.init) { A.k = (A.k + 1) % ACTION.length; A.t = ACTION[A.k][0]; A.side = room[0] > room[1] ? 1 : -1; cut = view.init = true; }
  const [len, p, q, fov, tilt] = ACTION[A.k], u = 1 - A.t / len, near = Math.max(1.3, Math.min(p[1], room[A.side > 0 ? 0 : 1] - 0.5)), k = car.v * 0.00016, t = performance.now() / 1000;      // never through the barrier
  A.yaw = cut ? yaw : _lerpA(A.yaw, yaw, 1 - Math.exp(-dt * 7)); const c = Math.cos(A.yaw), s = Math.sin(A.yaw), at = (v, a, b, e) => v.set(x + c * a - s * b, h + e, -(y + s * a + c * b));
  at(_acP, p[0] + (u - 0.5) * 0.9, A.side * near, p[2] + Math.sin(t * 23) * k); at(_acL, q[0] + (u - 0.5) * 0.3, A.side * q[1], q[2] + Math.sin(t * 17 + 1) * k);
  const j = trackIdx(T, car.s + p[0]), o = clamp((_acP.x - T.x[j]) * T.nx[j] + (-_acP.z - T.y[j]) * T.ny[j], -22, 22); _acP.y = Math.max(_acP.y, T.h[j] - (T.bank[j] ? o * Math.tan(T.bank[j]) : 0) + p[2] * 0.8);      // over the road under the camera, also on slopes and banking
  cam.position.copy(_acP); const l = Math.hypot(_acL.x - _acP.x, _acL.z - _acP.z), r = tilt * A.side; cam.up.set((_acP.z - _acL.z) / l * Math.sin(r), Math.cos(r), (_acL.x - _acP.x) / l * Math.sin(r)); cam.lookAt(_acL);
  if (cut) cam.fov = fov + 0.1; return fov;
}
