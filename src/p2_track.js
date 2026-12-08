// =====================================================================================
//  4. TRACK COMPILER — turns one circuit JSON object into sampled, simulation-ready data
//     Everything downstream (physics, AI, timing, rendering) reads only the compiled form,
//     so a new circuit is a data-only addition.
// =====================================================================================
const TRACK_DS = 2.0;                       // metres between compiled samples
const SURF = { ASPHALT: 0, KERB: 1, GRASS: 2, GRAVEL: 3, RUNOFF: 4 };
const SURF_NAME = { grass: SURF.GRASS, gravel: SURF.GRAVEL, asphalt: SURF.RUNOFF };

function _tagsOf(seg) { const t = seg[seg.length - 1]; return (t && typeof t === 'object' && !Array.isArray(t)) ? t : {}; }
const _wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// --- Authoring shorthand: {"path":[["S",len],["L"|"R",radius,deg], ...]} -> dense 1 m polyline
function _densePath(def) {
  const segs = def.centreline.path.map(seg => seg[0] === 'S'
    ? { type: 'S', len: +seg[1], tags: _tagsOf(seg) }
    : { type: seg[0], radius: +seg[1], deg: +seg[2], tags: _tagsOf(seg) });
  // Heading closure: total turning must equal +-360 deg (or turns*360, e.g. 0 for a figure-of-eight).
  // The residual is spread over all corners in proportion to their size.
  const target = (def.turns !== undefined ? def.turns : (def.dir === 'ccw' ? 1 : -1)) * 360;
  let net = 0, abs = 0;
  for (const s of segs) if (s.type !== 'S') { net += s.type === 'L' ? s.deg : -s.deg; abs += s.deg; }
  const diff = net - target;
  for (const s of segs) if (s.type !== 'S') {
    s.ang = ((s.type === 'L' ? s.deg : -s.deg) - diff * s.deg / abs) * Math.PI / 180;
    s.len = Math.abs(s.ang) * s.radius;
  }
  // Position closure: stretch/shrink straights (weighted least squares) so corners keep their shape.
  for (let iter = 0; iter < 4; iter++) {
    let x = 0, y = 0, th = Math.PI / 2;
    for (const s of segs) {
      if (s.type === 'S') { s.th = th; x += Math.cos(th) * s.len; y += Math.sin(th) * s.len; }
      else { const sg = Math.sign(s.ang); x += (Math.sin(th + s.ang) - Math.sin(th)) * s.radius * sg; y += (Math.cos(th) - Math.cos(th + s.ang)) * s.radius * sg; th += s.ang; }
    }
    if (Math.hypot(x, y) < 0.5) break;
    let a = 0, b = 0, c = 0;
    const free = segs.filter(s => s.type === 'S' && !s.fixed);
    for (const s of free) { const w = s.len * s.len, ux = Math.cos(s.th), uy = Math.sin(s.th); a += w * ux * ux; b += w * ux * uy; c += w * uy * uy; }
    const det = a * c - b * b; if (Math.abs(det) < 1e-6) break;
    const lx = (-x * c + y * b) / det, ly = (-y * a + x * b) / det;
    for (const s of free) {
      const w = s.len * s.len, nl = s.len + w * (Math.cos(s.th) * lx + Math.sin(s.th) * ly);
      if (nl < 25) { s.len = 25; s.fixed = true; } else s.len = nl;
    }
  }
  const X = [0], Y = [0], C = [0];
  let x = 0, y = 0, th = Math.PI / 2, cum = 0;
  for (const s of segs) {
    s.d0 = cum;
    const n = Math.max(1, Math.round(s.len)), dl = s.len / n, dth = s.type === 'S' ? 0 : s.ang / n;
    for (let k = 0; k < n; k++) {
      th += dth * 0.5; x += Math.cos(th) * dl; y += Math.sin(th) * dl; th += dth * 0.5;
      cum += dl; X.push(x); Y.push(y); C.push(cum);
    }
    s.d1 = cum;
  }
  // Position closure: distribute end-point error linearly along the lap
  const L = cum, ex = X[X.length - 1] - X[0], ey = Y[Y.length - 1] - Y[0];
  for (let i = 0; i < X.length; i++) { X[i] -= ex * C[i] / L; Y[i] -= ey * C[i] / L; }
  X.pop(); Y.pop(); C.pop();
  // Light smoothing: turns arc/straight joins into clothoid-like transitions
  _smoothLoop(X, 5, 2); _smoothLoop(Y, 5, 2);
  const W = new Float64Array(X.length).fill(def.width || 12);
  // Sticky per-segment width tags
  let curW = def.width || 12;
  for (const s of segs) { if (s.tags.w) curW = s.tags.w; s.w = curW; }
  for (let i = 0, si = 0; i < X.length; i++) { while (si < segs.length - 1 && C[i] >= segs[si].d1) si++; W[i] = segs[si].w; }
  _smoothLoop(W, 20, 2);
  for (const s of segs) { s.f0 = s.d0 / L; s.f1 = s.d1 / L; }
  return { X, Y, WL: Array.from(W, w => w / 2), WR: Array.from(W, w => w / 2), segs, closureError: Math.hypot(ex, ey) };
}

// --- Canonical form: explicit centreline points [[x,y], [x,y,width], or [x,y,wRight,wLeft]] (metres)
function _densePoints(def) {
  const P = def.centreline, n = P.length, X = [], Y = [], WL = [], WR = [];
  const w0 = (def.width || 12) / 2, wa = def.widthAdd || 0;   // widthAdd: survey widths are measured conservatively
  const wl = p => (p.length >= 4 ? +p[3] : p.length === 3 ? p[2] / 2 : w0) + wa;
  const wr = p => (p.length >= 4 ? +p[2] : p.length === 3 ? p[2] / 2 : w0) + wa;
  for (let i = 0; i < n; i++) {            // centripetal Catmull-Rom, closed loop
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const t01 = Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5) || 1e-3;
    const t12 = Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5) || 1e-3;
    const t23 = Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5) || 1e-3;
    const m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.0));
    for (let k = 0; k < m; k++) {
      const t = k / m;
      const out = [0, 0];
      for (let c = 0; c < 2; c++) {
        const m1 = (p1[c] - p0[c]) / t01 - (p2[c] - p0[c]) / (t01 + t12) + (p2[c] - p1[c]) / t12;
        const m2 = (p2[c] - p1[c]) / t12 - (p3[c] - p1[c]) / (t12 + t23) + (p3[c] - p2[c]) / t23;
        const a = 2 * p1[c] - 2 * p2[c] + m1 * t12 + m2 * t12, b = -3 * p1[c] + 3 * p2[c] - 2 * m1 * t12 - m2 * t12;
        out[c] = a * t * t * t + b * t * t + m1 * t12 * t + p1[c];
      }
      X.push(out[0]); Y.push(out[1]);
      WL.push(wl(p1) + (wl(p2) - wl(p1)) * t); WR.push(wr(p1) + (wr(p2) - wr(p1)) * t);
    }
  }
  _smoothLoop(X, 4, 3); _smoothLoop(Y, 4, 3);              // remove survey noise (~1 m spacing here)
  return { X, Y, WL, WR, segs: null, closureError: 0 };
}

function _smoothLoop(A, half, passes) {
  const n = A.length, tmp = new Float64Array(n);
  for (let p = 0; p < passes; p++) {
    let acc = 0;
    for (let k = -half; k <= half; k++) acc += A[(k + n) % n];
    for (let i = 0; i < n; i++) {
      tmp[i] = acc / (2 * half + 1);
      acc += A[(i + half + 1) % n] - A[(i - half + n) % n];
    }
    for (let i = 0; i < n; i++) A[i] = tmp[i];
  }
}

// Periodic cosine interpolation of [[fraction, value], ...]
function _periodicInterp(keys, f) {
  if (!keys.length) return 0;
  if (keys.length === 1) return keys[0][1];
  let k = keys.length - 1;
  for (let i = 0; i < keys.length; i++) if (keys[i][0] <= f) k = i;
  const a = keys[k], b = keys[(k + 1) % keys.length];
  let span = b[0] - a[0]; if (span <= 0) span += 1;
  let t = f - a[0]; if (t < 0) t += 1;
  const u = Math.min(1, t / span), w = 0.5 - 0.5 * Math.cos(Math.PI * u);
  return a[1] + (b[1] - a[1]) * w;
}

function _inRange(f, a, b) { return a <= b ? (f >= a && f <= b) : (f >= a || f <= b); }

function compileTrack(def) {
  const D = Array.isArray(def.centreline) ? _densePoints(def) : _densePath(def);
  // ---- uniform resample
  const n0 = D.X.length, cum = new Float64Array(n0 + 1);
  for (let i = 0; i < n0; i++) { const j = (i + 1) % n0; cum[i + 1] = cum[i] + Math.hypot(D.X[j] - D.X[i], D.Y[j] - D.Y[i]); }
  const Lraw = cum[n0];
  const scale = (def.lengthM && def.scaleToLength !== false) ? def.lengthM / Lraw : 1;
  const L = Lraw * scale, N = Math.round(L / TRACK_DS), ds = L / N;
  const T = {
    def, id: def.id, name: def.event, L, N, ds, scale, closureError: D.closureError,
    x: new Float32Array(N), y: new Float32Array(N), h: new Float32Array(N),
    tx: new Float32Array(N), ty: new Float32Array(N), nx: new Float32Array(N), ny: new Float32Array(N),
    kappa: new Float32Array(N), wl: new Float32Array(N), wr: new Float32Array(N),
    slope: new Float32Array(N), vcurv: new Float32Array(N), bank: new Float32Array(N),
    kerbL: new Uint8Array(N), kerbR: new Uint8Array(N), surfL: new Uint8Array(N), surfR: new Uint8Array(N),
    barL: new Float32Array(N), barR: new Float32Array(N), aero: new Uint8Array(N), bridge: new Uint8Array(N),
    names: [], corners: [], grip: def.grip ?? 1,          // surface grip (street circuits: dusty public roads)
  };
  // racing width: survey widths are edge-of-paint and conservative; real Grade-1 circuits are 12-15 m wide, which a
  // 22-car field needs to race side by side. Widen 12 %, at least 12.5 m (street circuits 10 m).
  const wMin = ((def.env && def.env.theme) === 'street' ? 10 : 12.5) / 2, wK = def.widthScale ?? 1.12, widen = h => Math.max(wMin, h * wK);
  {
    let j = 0;
    for (let i = 0; i < N; i++) {
      const target = i * ds / scale;
      while (cum[j + 1] < target) j++;
      const t = (target - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]), a = j % n0, b = (j + 1) % n0;
      T.x[i] = (D.X[a] + (D.X[b] - D.X[a]) * t) * scale; T.y[i] = (D.Y[a] + (D.Y[b] - D.Y[a]) * t) * scale;
      T.wl[i] = widen(D.WL[a] + (D.WL[b] - D.WL[a]) * t); T.wr[i] = widen(D.WR[a] + (D.WR[b] - D.WR[a]) * t);
    }
  }
  // ---- tangents, normals (left), curvature
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    let dx = T.x[b] - T.x[a], dy = T.y[b] - T.y[a]; const l = Math.hypot(dx, dy) || 1;
    T.tx[i] = dx / l; T.ty[i] = dy / l; T.nx[i] = -T.ty[i]; T.ny[i] = T.tx[i];
  }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    T.kappa[i] = _wrapA(Math.atan2(T.ty[b], T.tx[b]) - Math.atan2(T.ty[a], T.tx[a])) / (2 * ds);
  }
  { const k = Array.from(T.kappa); _smoothLoop(k, 2, 2); T.kappa.set(k); }

  // ---- segment tags -> per-sample data
  const segs = D.segs;
  const segAt = f => { if (!segs) return null; let lo = 0, hi = segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].f0 <= f) lo = m; else hi = m - 1; } return segs[lo]; };
  // elevation keyframes
  let hKeys = [];
  if (Array.isArray(def.elevation)) hKeys = def.elevation.map(p => [p[0], p[1]]);
  else if (segs) for (const s of segs) if (s.tags.h !== undefined) hKeys.push([s.f1 % 1, s.tags.h]);
  hKeys.sort((a, b) => a[0] - b[0]);
  const hArr = new Array(N);
  for (let i = 0; i < N; i++) hArr[i] = _periodicInterp(hKeys, i / N);
  _smoothLoop(hArr, Math.round(20 / ds), 3);
  T.h.set(hArr);

  // runoff & kerbs
  const ro = def.runoff || {}, roW = ro.width ?? 14, roS = SURF_NAME[ro.surface || 'grass'] ?? SURF.GRASS;
  for (let i = 0; i < N; i++) { T.surfL[i] = T.surfR[i] = roS; T.barL[i] = T.wl[i] + roW; T.barR[i] = T.wr[i] + roW; }
  const mark = (f0, f1, fn) => { const i0 = Math.floor(((f0 % 1 + 1) % 1) * N), cnt = Math.round((((f1 - f0) % 1 + 1) % 1) * N); for (let k = 0; k <= cnt; k++) fn((i0 + k) % N); };
  const mpf = 1 / L; // metres -> fraction
  let anyKerbTag = false;
  if (segs) for (const s of segs) {
    const tg = s.tags;
    if (tg.n) T.names.push({ f: (s.f0 + s.f1) / 2, name: tg.n });
    if (tg.ro) { const sf = SURF_NAME[tg.ro]; mark(s.f0 - 30 * mpf, s.f1 + 60 * mpf, i => { T.surfL[i] = T.surfR[i] = sf; const extra = tg.ro === 'gravel' ? 8 : 4; T.barL[i] = Math.max(T.barL[i], T.wl[i] + roW + extra); T.barR[i] = Math.max(T.barR[i], T.wr[i] + roW + extra); }); }
    if (tg.k) {
      anyKerbTag = true;
      if (s.type === 'S') {
        mark(s.f0, s.f1, i => { if (tg.k !== 'R') T.kerbL[i] = 1; if (tg.k !== 'L') T.kerbR[i] = 1; });
      } else {
        const insideLeft = s.ang > 0;
        if (tg.k === 'in' || tg.k === 'both') mark(s.f0 - 8 * mpf, s.f1 + 6 * mpf, i => { if (insideLeft) T.kerbL[i] = 1; else T.kerbR[i] = 1; });
        if (tg.k === 'out' || tg.k === 'both') mark(s.f0 + (s.f1 - s.f0) * 0.45, s.f1 + 28 * mpf, i => { if (insideLeft) T.kerbR[i] = 1; else T.kerbL[i] = 1; });
      }
    }
    if (tg.aero && s.type === 'S') mark(s.f0, s.f1, i => { T.aero[i] = 1; });
  }
  if (Array.isArray(def.kerbs)) { anyKerbTag = true; for (const [f0, f1, side] of def.kerbs) mark(f0, f1, i => { if (side !== 'R') T.kerbL[i] = 1; if (side !== 'L') T.kerbR[i] = 1; }); }
  if (!anyKerbTag || def.kerbs === 'auto') {             // automatic: inside of every real corner
    for (let i = 0; i < N; i++) { const k = T.kappa[i]; if (Math.abs(k) > 1 / 220) { if (k > 0) T.kerbL[i] = 1; else T.kerbR[i] = 1; } }
  }
  if (Array.isArray(def.banking)) {
    const B = new Array(N).fill(0);
    for (const [f0, f1, deg] of def.banking) mark(f0, f1, i => { B[i] = deg * Math.PI / 180; });
    _smoothLoop(B, Math.round(15 / ds), 2);
    for (let i = 0; i < N; i++) T.bank[i] = B[i] * Math.sign(T.kappa[i] || 1);     // stored signed: >0 tilts toward the left
  }
  if (Array.isArray(def.aeroZones)) for (const [f0, f1] of def.aeroZones) mark(f0, f1, i => { T.aero[i] = 1; });
  if (!T.aero.some(v => v)) {                            // automatic straight-mode zones: >=350 m of near-straight
    T.autoAero = true;                                   // refined from the racing line once it is known
    let run = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
      run = Math.abs(T.kappa[i]) < 1 / 450 ? run + 1 : 0;
      if (run * ds > 300) for (let k = 0; k < run - 15 / ds; k++) T.aero[(i - k + N) % N] = 1;
    }
  }
  // corner list (for names / AI): local maxima of |kappa|
  for (let i = 0; i < N; i++) {
    const k = Math.abs(T.kappa[i]);
    if (k < 1 / 300) continue;
    let isMax = true;
    for (let o = -12; o <= 12 && isMax; o++) if (o && Math.abs(T.kappa[(i + o + N) % N]) > k) isMax = false;
    if (isMax) T.corners.push(i);
  }

  // ---- self-crossings (figure-of-eight) -> automatic bridge with clearance
  T.crossings = _findCrossings(T);
  for (const [ia, ib] of T.crossings) {
    const over = ib, under = ia;                         // later section goes over by default
    const need = 7.5 - (T.h[over] - T.h[under]);
    const R = Math.round(220 / ds);
    if (need > 0) for (let o = -R; o <= R; o++) { const i = (over + o + N) % N; T.h[i] += need * (0.5 + 0.5 * Math.cos(Math.PI * o / R)); }
    const B = Math.round((T.wl[under] + roW + 10) / ds);
    for (let o = -B; o <= B; o++) { const i = (over + o + N) % N; T.bridge[i] = 1; T.barL[i] = T.wl[i] + 0.6; T.barR[i] = T.wr[i] + 0.6; T.surfL[i] = T.surfR[i] = SURF.RUNOFF; }
  }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    T.slope[i] = (T.h[b] - T.h[a]) / (2 * ds);
    T.vcurv[i] = (T.h[b] - 2 * T.h[i] + T.h[a]) / (ds * ds);
  }
  { const v = Array.from(T.vcurv); _smoothLoop(v, 4, 2); T.vcurv.set(v); }

  // ---- sectors, overtake detection, pit lane
  T.sectors = def.sectors || [1 / 3, 2 / 3];
  T.detect = def.overtakeDetection || [0.965];
  const pit = Object.assign({ side: def.dir === 'ccw' ? 'L' : 'R', entry: 0.955, exit: 0.05, limitKph: 80 }, def.pit || {});
  T.pit = pit;
  pit.sign = pit.side === 'L' ? 1 : -1;
  pit.sEntry = pit.entry * L; pit.sExit = pit.exit * L;
  pit.len = (pit.sExit - pit.sEntry + L) % L;
  pit.limit = pit.limitKph / 3.6;
  let ramp = def.pit && def.pit.ramp ? Math.min(def.pit.ramp, pit.len * 0.3) : Math.min(150, pit.len * 0.22);     // a circuit can ask for a longer, gentler entry/exit
  if (def.pit && def.pit.zoneM) ramp = clamp((pit.len - def.pit.zoneM) / 2, 60, pit.len * 0.3);                  // ...or give the real length of its 80 km/h zone (Pit IN to Pit OUT)
  // entry road (leaving the track to the Pit IN line) and exit road (Pit OUT line to rejoining): the same length unless the
  // circuit also gives inM, the real length of its entry road; the exit road then takes what is left after the zone
  pit.rampIn = pit.rampOut = ramp;
  if (def.pit && def.pit.zoneM && def.pit.inM != null) { pit.rampIn = clamp(def.pit.inM, 40, pit.len - def.pit.zoneM - 40); pit.rampOut = Math.max(40, pit.len - def.pit.zoneM - pit.rampIn); }
  const pw = i => pit.sign > 0 ? T.wl[i] : T.wr[i];
  const pitRel = i => ((i * ds - pit.sEntry) % L + L) % L;
  let pwMax = 0; for (let i = 0; i < N; i++) if (pitRel(i) < pit.len) pwMax = Math.max(pwMax, pw(i));
  pit.laneOff = pwMax + 10.5;                            // |d| of pit-lane centre (clear of the widest track section)
  pit.wallOff = pwMax + 3.2;                             // pit wall between track and lane
  pit.outerOff = pit.laneOff + 7.0;                      // outer edge of the entry/exit corridors (garages start here)
  pit.boxStart = pit.rampIn + 40; pit.boxSpacing = (pit.len - pit.rampIn - pit.rampOut - 80) / 22;
  // inner-corner limits: anything beyond this lateral offset would fold over itself (tight hairpins)
  T.inL = new Float32Array(N); T.inR = new Float32Array(N); T.foldL = new Uint8Array(N); T.foldR = new Uint8Array(N);
  {
    const ks = Array.from(T.kappa); _smoothLoop(ks, 6, 2);
    const rawL = ks.map(k => k > 1e-4 ? 0.9 / k : 1e4), rawR = ks.map(k => k < -1e-4 ? -0.9 / k : 1e4), W = 15;
    for (let i = 0; i < N; i++) {
      let mL = 1e4, mR = 1e4;
      for (let o = -W; o <= W; o++) { const j = (i + o + N) % N; mL = Math.min(mL, rawL[j]); mR = Math.min(mR, rawR[j]); }
      T.inL[i] = Math.max(T.wl[i] + 1.6, mL); T.inR[i] = Math.max(T.wr[i] + 1.6, mR);
      T.foldL[i] = mL < T.wl[i] + 1.6 ? 1 : 0; T.foldR[i] = mR < T.wr[i] + 1.6 ? 1 : 0;   // inside of a hairpin tighter than the road is wide
      T.barL[i] = Math.min(T.barL[i], T.inL[i]); T.barR[i] = Math.min(T.barR[i], T.inR[i]);
    }
  }
  // pit lane geometry (after the inner-corner clamp so nothing pulls it back):
  //   entry/exit corridors -> barrier pushed out beyond the lane; lane section -> pit wall between track and lane
  for (let i = 0; i < N; i++) {
    let rel = pitRel(i); if (rel > L - 15) rel -= L;
    if (rel < -15 || rel > pit.len + 15) continue;
    const lane = rel >= pit.rampIn && rel <= pit.len - pit.rampOut;
    const off = lane ? pit.wallOff : Math.max(pit.sign > 0 ? T.barL[i] : T.barR[i], pit.outerOff);
    if (pit.sign > 0) { T.barL[i] = off; T.inL[i] = Math.max(T.inL[i], pit.outerOff + 8); T.surfL[i] = SURF.RUNOFF; T.kerbL[i] = 0; }
    else { T.barR[i] = off; T.inR[i] = Math.max(T.inR[i], pit.outerOff + 8); T.surfR[i] = SURF.RUNOFF; T.kerbR[i] = 0; }
  }
  pit.rel = pitRel;
  // through a tight corner on the pit side the lane must hug the track: a lateral offset beyond the corner's radius
  // would fold the (s, d) path back on itself. pit.lim[i] = largest usable |d| on the pit side.
  pit.lim = new Float32Array(N);
  for (let i = 0; i < N; i++) { let k = 0; for (let o = -5; o <= 5; o++) k = Math.max(k, pit.sign * T.kappa[(i + o + N) % N]); pit.lim[i] = k > 1e-4 ? 0.8 / k : 1e4; }
  for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 2 * N; k++) {                       // ease in/out: at most 0.35 m per metre
    const i = pass ? (2 * N - 1 - k) % N : k % N, j = pass ? (i + 1) % N : (i - 1 + N) % N;
    pit.lim[i] = Math.min(pit.lim[i], pit.lim[j] + 0.35 * ds);
  }
  { const A = Array.from(pit.lim, v => Math.min(v, 60)); _smoothLoop(A, 4, 3); for (let i = 0; i < N; i++) pit.lim[i] = A[i] >= 59.9 ? 1e4 : A[i] * 0.88; }   // smooth curve, no kinks (and still inside the fold radius)
  _neighbourClamp(T);
  // theme-based defaults
  const env = Object.assign({ theme: 'park', trees: 600, night: false }, def.env || {});
  T.env = env;
  _racingLine(T);
  return T;
}

// Where another part of the circuit runs close by (hairpin legs, parallel straights, Monaco's hillside loops),
// run-off and grass must stop half-way: otherwise one section's grass slope ends up above the other's tarmac.
// For each sample and side a ray is cast outwards; at the first neighbouring road it hits, the barrier is pulled
// in to the half-way line and the grass slope ends there at the mean height of the two roads.
function _neighbourClamp(T) {
  const N = T.N, ds = T.ds, skip = Math.round(50 / ds), p = T.pit, R = 1.5;
  T.terrL = new Float32Array(N); T.terrR = new Float32Array(N); T.terrHL = new Float32Array(N).fill(NaN); T.terrHR = new Float32Array(N).fill(NaN);
  // raster of road bands (+1.5 m): each cell remembers up to two far-apart sections, so a lookup answers "whose road is this?"
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < N; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); y0 = Math.min(y0, T.y[i]); y1 = Math.max(y1, T.y[i]); }
  x0 -= 40; y0 -= 40; x1 += 40; y1 += 40;
  const GW = Math.ceil((x1 - x0) / R) + 1, GH = Math.ceil((y1 - y0) / R) + 1, A = new Int16Array(GW * GH).fill(-1), B = new Int16Array(GW * GH).fill(-1);
  const far = (a, b) => { let o = a > b ? a - b : b - a; if (N - o < o) o = N - o; return o >= skip; };
  for (let j = 0; j < N; j++) {
    const x = T.x[j], y = T.y[j], nx = T.nx[j], ny = T.ny[j], tx = T.tx[j], ty = T.ty[j];
    for (let d = -(T.wr[j] + 1.5); d <= T.wl[j] + 1.5; d += 0.7) for (let u = -ds * 0.6; u <= ds * 0.6; u += 0.7) {
      const c = Math.floor((x + nx * d + tx * u - x0) / R) + Math.floor((y + ny * d + ty * u - y0) / R) * GW, a = A[c];
      if (a < 0) A[c] = j; else if (a !== j && far(a, j) && (B[c] < 0 || !far(B[c], j))) B[c] = j;
    }
  }
  const hit = (i, px, py) => {
    const cx = Math.floor((px - x0) / R), cy = Math.floor((py - y0) / R); if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) return -1;
    const c = cx + cy * GW, a = A[c]; if (a >= 0 && far(a, i)) return a; const b = B[c]; return b >= 0 && far(b, i) ? b : -1;
  };
  const inPit = i => { let r = p.rel(i); if (r > T.L - 15) r -= T.L; return r > -15 && r < p.len + 15; };
  for (const s of [1, -1]) {
    const W = s > 0 ? T.wl : T.wr, BAR = s > 0 ? T.barL : T.barR, IN = s > 0 ? T.inL : T.inR, TER = s > 0 ? T.terrL : T.terrR, TH = s > 0 ? T.terrHL : T.terrHR, cl = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const w = W[i], pitSide = inPit(i) && s === p.sign;
      let outer = Math.min(BAR[i] + 80, IN[i]);
      for (let t = w + 1; t <= outer + 4; t += 1) {
        const j = hit(i, T.x[i] + T.nx[i] * s * t, T.y[i] + T.ny[i] * s * t); if (j < 0) continue;
        const m = (w + t) / 2;
        outer = Math.max(w + 0.5, Math.min(outer, m + Math.min(2, t - m - 0.5)));
        TH[i] = (T.h[i] + T.h[j]) / 2;
        if (!pitSide && BAR[i] > m - 0.3) { BAR[i] = Math.max(w + 0.8, m - 0.3); cl[i] = 1; }
        break;
      }
      TER[i] = Math.max(outer, Math.min(BAR[i], IN[i]));
    }
    // ramp the pulled-in barriers back out (1 m per metre) so they join the original barrier line without a gap
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 2 * N; k++) {
      const i = pass ? (2 * N - 1 - k) % N : k % N, j = pass ? (i + 1) % N : (i - 1 + N) % N;
      if (cl[j] && BAR[i] > BAR[j] + ds && !(inPit(i) && s === p.sign)) { BAR[i] = Math.max(W[i] + 0.8, BAR[j] + ds); cl[i] = 1; TER[i] = Math.max(TER[i], BAR[i]); }
    }
  }
}

function _findCrossings(T) {
  const N = T.N, cell = 30, grid = new Map(), out = [];
  const key = (cx, cy) => cx * 73856093 ^ cy * 19349663;
  for (let i = 0; i < N; i++) {
    const cx = Math.floor(T.x[i] / cell), cy = Math.floor(T.y[i] / cell), k = key(cx, cy);
    if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
  }
  const seen = new Set();
  for (let i = 0; i < N; i++) {
    const i2 = (i + 1) % N, cx = Math.floor(T.x[i] / cell), cy = Math.floor(T.y[i] / cell);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const list = grid.get(key(cx + ox, cy + oy)); if (!list) continue;
      for (const j of list) {
        const sep = Math.min(Math.abs(i - j), N - Math.abs(i - j)); if (sep < 40) continue;
        const j2 = (j + 1) % N;
        if (_segX(T.x[i], T.y[i], T.x[i2], T.y[i2], T.x[j], T.y[j], T.x[j2], T.y[j2])) {
          const a = Math.min(i, j), b = Math.max(i, j), id = Math.round(a / 30) + ':' + Math.round(b / 30);
          if (!seen.has(id)) { seen.add(id); out.push([a, b]); }
        }
      }
    }
  }
  return out;
}
function _segX(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

// Minimum-curvature racing line by multi-scale elastic-band relaxation within track bounds.
function _racingLine(T) {
  const N = T.N, d = new Float32Array(N), lo = new Float32Array(N), hi = new Float32Array(N);
  for (let i = 0; i < N; i++) { lo[i] = -(T.wr[i] - 1.25 + (T.kerbR[i] ? 0.7 : 0)); hi[i] = T.wl[i] - 1.25 + (T.kerbL[i] ? 0.7 : 0); }   // drivers use the inside kerbs
  // Minimum-curvature line: Gauss-Seidel on the bi-Laplacian (minimises the sum of squared second
  // differences, i.e. squared curvature) with box constraints, coarse-to-fine. A plain neighbour-midpoint
  // update would instead converge to the shortest path, which hugs every inside kerb.
  const P = (j, ax) => ax ? T.y[j] + T.ny[j] * d[j] : T.x[j] + T.nx[j] * d[j];
  for (const [st, it] of [[24, 60], [12, 120], [6, 250], [3, 500], [2, 600], [1, 500]]) {
    for (let k = 0; k < it; k++) for (let i = 0; i < N; i++) {
      const a = (i - st + N) % N, b = (i + st) % N, a2 = (i - 2 * st + N) % N, b2 = (i + 2 * st) % N;
      const mx = (4 * (P(a, 0) + P(b, 0)) - P(a2, 0) - P(b2, 0)) / 6, my = (4 * (P(a, 1) + P(b, 1)) - P(a2, 1) - P(b2, 1)) / 6;
      const tgt = (mx - T.x[i]) * T.nx[i] + (my - T.y[i]) * T.ny[i];
      const v = d[i] + 0.6 * (tgt - d[i]);
      d[i] = v < lo[i] ? lo[i] : v > hi[i] ? hi[i] : v;
    }
  }
  T.lineD = d;
  T.lx = new Float32Array(N); T.ly = new Float32Array(N); T.lk = new Float32Array(N); T.lds = new Float32Array(N);
  for (let i = 0; i < N; i++) { T.lx[i] = T.x[i] + T.nx[i] * d[i]; T.ly[i] = T.y[i] + T.ny[i] * d[i]; }
  for (let i = 0; i < N; i++) {
    const b = (i + 1) % N; T.lds[i] = Math.hypot(T.lx[b] - T.lx[i], T.ly[b] - T.ly[i]);
    const a2 = (i - 4 + N) % N, b2 = (i + 4) % N;           // 8 m baseline: the car sees curvature over its own length
    const h1 = Math.atan2(T.ly[i] - T.ly[a2], T.lx[i] - T.lx[a2]), h2 = Math.atan2(T.ly[b2] - T.ly[i], T.lx[b2] - T.lx[i]);
    const len = Math.hypot(T.lx[b2] - T.lx[a2], T.ly[b2] - T.ly[a2]) * 0.5 || 1;
    T.lk[i] = _wrapA(h2 - h1) / len;
  }
  { const k = Array.from(T.lk); _smoothLoop(k, 3, 3); T.lk.set(k); }
  // banking: the point-mass planners see an equivalent flatter corner (grip boost ~ 1 + 1.5 sin(theta) when turning into the bank)
  for (let i = 0; i < N; i++) if (T.bank[i] && T.bank[i] * T.lk[i] > 0) T.lk[i] /= 1 + 1.5 * Math.sin(Math.abs(T.bank[i]));
  if (T.autoAero) {                                      // straight mode wherever the racing line is near-straight for 300 m+
    const ds = T.ds, K = Array.from(T.lk, Math.abs); _smoothLoop(K, Math.round(12 / ds), 2);
    T.aero.fill(0); let run = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
      run = K[i] < 1 / 320 ? run + 1 : 0;
      if (run * ds > 300) for (let k = 0; k < run - 15 / ds; k++) T.aero[(i - k + N) % N] = 1;
    }
  }
  // apexes of the racing line (braking targets for AI)
  const ap = [];
  for (let i = 0; i < N; i++) {
    const k = Math.abs(T.lk[i]); if (k < 1 / 900) continue;
    let isMax = true;
    for (let o = -8; o <= 8 && isMax; o++) if (o && Math.abs(T.lk[(i + o + N) % N]) > k) isMax = false;
    if (isMax && (!ap.length || i - ap[ap.length - 1] > 6)) ap.push(i);
  }
  T.apex = ap;
  T.nextApex = new Int32Array(N);
  for (let i = 0, k = 0; i < N; i++) {                   // index into T.apex of the next apex at/after i
    while (k < ap.length && ap[k] < i) k++;
    T.nextApex[i] = k < ap.length ? k : 0;
  }
}

// ---- runtime helpers
function trackIdx(T, s) { if (s < 0 || s >= T.L) s = ((s % T.L) + T.L) % T.L; const i = (s / T.ds) | 0; return i < T.N ? i : T.N - 1; }
function fwdDist(T, a, b) { let d = b - a; if (d < 0) d += T.L; if (d < 0 || d >= T.L) d = ((d % T.L) + T.L) % T.L; return d; }
function sampleTrack(T, s, out) {                         // interpolated centre-line frame at arc-length s
  s = ((s % T.L) + T.L) % T.L;
  const f = s / T.ds, i = Math.floor(f) % T.N, j = (i + 1) % T.N, t = f - Math.floor(f);
  out.x = T.x[i] + (T.x[j] - T.x[i]) * t; out.y = T.y[i] + (T.y[j] - T.y[i]) * t; out.h = T.h[i] + (T.h[j] - T.h[i]) * t;
  let tx = T.tx[i] + (T.tx[j] - T.tx[i]) * t, ty = T.ty[i] + (T.ty[j] - T.ty[i]) * t; const l = Math.hypot(tx, ty) || 1;
  out.tx = tx / l; out.ty = ty / l; out.nx = -out.ty; out.ny = out.tx;
  out.kappa = T.kappa[i] + (T.kappa[j] - T.kappa[i]) * t; out.lineD = T.lineD[i] + (T.lineD[j] - T.lineD[i]) * t;
  out.slope = T.slope[i]; out.vcurv = T.vcurv[i]; out.bank = T.bank[i]; out.i = i;
  return out;
}
// Project a world point onto the centre-line, searching locally around a hint index.
function projectToTrack(T, px, py, hint, out, wide) {
  const N = T.N, R = wide ? N : 60;
  let best = 1e18, bi = hint;
  const start = wide ? 0 : hint - R, end = wide ? N : hint + R, step = wide ? 4 : 1;
  for (let k = start; k < end; k += step) { const i = ((k % N) + N) % N, dx = px - T.x[i], dy = py - T.y[i], d2 = dx * dx + dy * dy; if (d2 < best) { best = d2; bi = i; } }
  if (wide) for (let k = bi - 6; k <= bi + 6; k++) { const i = ((k % N) + N) % N, dx = px - T.x[i], dy = py - T.y[i], d2 = dx * dx + dy * dy; if (d2 < best) { best = d2; bi = i; } }
  // refine on the segment towards the better neighbour
  const a = (bi - 1 + N) % N, b = (bi + 1) % N;
  const ex = T.x[b] - T.x[a], ey = T.y[b] - T.y[a], el2 = ex * ex + ey * ey;
  let t = ((px - T.x[a]) * ex + (py - T.y[a]) * ey) / el2; t = Math.max(0, Math.min(1, t));
  const s = (((bi - 1) * T.ds + t * 2 * T.ds) % T.L + T.L) % T.L;
  sampleTrack(T, s, out);
  out.s = s; out.d = (px - out.x) * out.nx + (py - out.y) * out.ny;
  return out;
}
