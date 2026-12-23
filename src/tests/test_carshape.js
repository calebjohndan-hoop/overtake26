// The modelled car must stay inside the 2026 size limits, sit on the ground, and have clean geometry in all three levels of detail.
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '..', 'p6h_body.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'p6i_cockpit.js'), 'utf8');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, decalUv = (k, u, v) => [k * 2 + u, v];
class Vector3 { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } crossVectors(a, b) { return Object.assign(this, { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }); } normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } }
Object.assign(Vector3.prototype, { set(x, y, z) { return Object.assign(this, { x, y, z }); }, copy(a) { return this.set(a.x, a.y, a.z); }, subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z); }, length() { return Math.hypot(this.x, this.y, this.z); }, dot(a) { return this.x * a.x + this.y * a.y + this.z * a.z; }, multiplyScalar(k) { return this.set(this.x * k, this.y * k, this.z * k); }, addScaledVector(a, k) { return this.set(this.x + a.x * k, this.y + a.y * k, this.z + a.z * k); } });
class Curve { constructor(a, b) { this.p = Array.isArray(a) ? a : [a, b]; } getPoint(u) { const n = this.p.length - 1, i = Math.min(n - 1, Math.floor(u * n)), t = u * n - i, a = this.p[i], b = this.p[i + 1]; return new Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)); } getTangent(u, t) { const n = this.p.length - 1, i = Math.min(n - 1, Math.floor(u * n)), a = this.p[i], b = this.p[i + 1]; return Object.assign(t, { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }).normalize(); } }
const THREE = { Vector3, CatmullRomCurve3: Curve, LineCurve3: Curve, Euler: class {}, Box3: class {}, Matrix4: class { makeRotationFromEuler() { return this; } setPosition(x, y, z) { this.p = [x, y, z]; return this; } } };
eval(src + `
;(() => { let bad = 0, last = 1e9; const check = (ok, what) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
for (const level of [0, 1, 2]) {
  const t0 = Date.now(), C = carShape(level), lo = [9, 9, 9], hi = [-9, -9, -9]; let tris = 0, clean = true, body = 0;
  for (const k in C.parts) { const A = C.parts[k], P = A.pos, o = C.pivots[k] ? C.pivots[k].p : [0, 0, 0]; tris += P.length / 9;
    for (const a in A) clean = clean && A[a].every(Number.isFinite); clean = clean && A.uv.length / 2 === P.length / 3 && A.aux.length === P.length;
    for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { const v = o[c] + (/_.R$/.test(k) && c !== 1 ? -1 : 1) * P[i + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); if (c === 0 && !C.pivots[k]) body = Math.max(body, Math.abs(v)); } }
  const w = hi[0] - lo[0], l = hi[2] - lo[2];
  check(clean, 'level ' + level + ': clean geometry, ' + tris + ' triangles, built in ' + (Date.now() - t0) + ' ms'); check(tris < last, 'fewer triangles than the level before'); last = tris;
  check(w <= 1.92 && body <= 0.96 && l > 4.9 && l < 5.4 && hi[1] < 1.06, 'size ' + w.toFixed(2) + ' x ' + l.toFixed(2) + ' x ' + hi[1].toFixed(2) + ' m'); check(lo[1] > -0.005 && lo[1] < 0.012, 'stands on the ground (' + lo[1].toFixed(3) + ')');
}
// arms and legs (driver, pit crew): both bones keep their length, whether the target is near, far or out of reach
for (const t of [[0.1, 0.2, 0.1], [0.4, -0.3, 0.05], [2, 1, 0]]) { const o = new Vector3(), w = new Vector3(...t), e = elbow(o, w, 0.285, 0.265, new Vector3(-0.5, -1, 0.7), new Vector3()), far = new Vector3().subVectors(w, e).length();
  check(Math.abs(e.length() - 0.285) < 1e-6 && (t[0] === 2 ? far > 0.265 : Math.abs(far - 0.265) < 1e-6), 'elbow for a hand at ' + t); }
process.exit(bad ? 1 : 0); })();`);
