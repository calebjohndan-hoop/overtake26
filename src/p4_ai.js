// =====================================================================================
//  6. AI — point-mass "track-space" model sharing the player's powertrain, aero, tyre and
//     ERS numbers. Lateral position is a commanded offset from the centre-line (no spins).
// =====================================================================================
let AI_MU_CAL = 0.90;                 // maps the 4-wheel tyre model to an effective point-mass friction
const AI_DIFF = [0.935, 0.962, 0.982, 0.997];
const AI_WEAR_PER_M = 0.034 / 5000;   // soft-tyre wear per metre at severity 1 (calibrated against the player model)

function pmCornerSpeed(k, mu, m, ClA) {
  k = Math.abs(k); if (k < 1e-5) return 120;
  const a = 0.5 * RHO * ClA / m; let v2 = 2500;
  for (let it = 0; it < 4; it++) {
    const muE = mu * loadSensMu(m * (GRAV + a * v2) / 4), den = k - muE * a;
    v2 = den <= 1e-6 ? 14400 : Math.min(14400, muE * GRAV / den);
  }
  return Math.sqrt(v2);
}
function pmDecel(v, mu, m, ClA, CdA) {
  const q = 0.5 * RHO * v * v, DF = q * ClA;
  return (mu * loadSensMu((m * GRAV + DF) / 4) * (m * GRAV + DF) + q * CdA) / m;
}
function pmBrakeDist(v1, v2, mu, m, ClA, CdA) {
  if (v1 <= v2) return 0;
  let d = 0; const n = 6, dv = (v1 - v2) / n;
  for (let i = 0; i < n; i++) { const v = v2 + (i + 0.5) * dv; d += v / pmDecel(v, mu, m, ClA, CdA) * dv; }
  return d;
}
const _plan = { brake: false, vHere: 0 };
function aiSpeedPlan(T, s, v, mu, sp, m, late, cache, apexScale) {
  const i = trackIdx(T, s), N = T.N;
  if (cache && (Math.abs(cache.mu - mu) > 0.002 || Math.abs(cache.m - m) > 2 || !cache.v)) { cache.mu = mu; cache.m = m; cache.v = new Float32Array(T.apex.length).fill(-1); cache.vh = new Float32Array(N).fill(-1); }
  let vh = cache ? cache.vh[i] : -1;
  if (vh < 0) {
    let kmax = 0; for (let o = 0; o < 7; o++) kmax = Math.max(kmax, Math.abs(T.lk[(i + o) % N]));
    vh = pmCornerSpeed(kmax, mu, m, sp.ClA_c); if (cache) cache.vh[i] = vh;
  }
  if (apexScale && T.apex.length) { const k = T.nextApex[i]; if (((T.apex[k] - i + N) % N) * T.ds < 70) vh *= apexScale[k]; }
  _plan.vHere = vh; _plan.brake = false;
  if (T.apex.length) {
    const k0 = T.nextApex[i];
    for (let n = 0; n < 4; n++) {
      const ai = T.apex[(k0 + n) % T.apex.length], dist = ((ai - i + N) % N) * T.ds;
      if (dist > 1000) break;
      const ak = (k0 + n) % T.apex.length;
      let vA = cache ? cache.v[ak] : -1;
      if (vA < 0) { vA = pmCornerSpeed(T.lk[ai], mu, m, sp.ClA_c); if (cache) cache.v[ak] = vA; }
      if (apexScale) vA *= apexScale[ak];
      if (v > vA && pmBrakeDist(v, vA, mu * 0.985, m, sp.ClA_c, sp.CdA_c) >= dist - 1 + (late || 0)) { _plan.brake = true; break; }
    }
  }
  return _plan;
}
// Racing-line speed profile (for the on-track line display and lap-time estimate)
function speedProfile(T, sp, mu, m) {
  const N = T.N, v = new Float32Array(N);
  for (let i = 0; i < N; i++) v[i] = pmCornerSpeed(T.lk[i], mu, m, sp.ClA_c);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {                  // acceleration (forward)
      const j = (i + 1) % N, vi = Math.max(v[i], 5), DF = 0.5 * RHO * vi * vi * sp.ClA_c;
      const P = sp.iceW + kTaperKW(vi * 3.6, false) * 1000 * 0.45;
      const F = Math.min(P * sp.eta / vi, mu * (m * GRAV * 0.55 + DF * (1 - sp.bal)));
      const a = (F - 0.5 * RHO * vi * vi * (T.aero[i] ? sp.CdA_s : sp.CdA_c) - m * GRAV * T.slope[i]) / m;
      v[j] = Math.min(v[j], Math.sqrt(Math.max(1, vi * vi + 2 * a * T.lds[i])));
    }
    for (let i = N - 1; i >= 0; i--) {             // braking (backward)
      const j = (i + 1) % N, d = pmDecel(v[j], mu, m, sp.ClA_c, sp.CdA_c);
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * d * T.lds[i]));
    }
  }
  let t = 0; for (let i = 0; i < N; i++) t += T.lds[i] / Math.max(1, v[i]);
  return { v, lapTime: t };
}

// The wing level with the fastest ideal lap here: what the teams run, and the player's "Auto"
function bestWing(T) {
  const t = [-1, 0, 1].map(w => { const sp = makeCarSpec(benchTeam()); setWing(sp, w); return speedProfile(T, sp, (T.grip || 1) * TYRE.mu0 * AI_MU_CAL, REGS.minMassKg + 50).lapTime; });
  return t.indexOf(Math.min(...t)) - 1;
}

// Driving styles. Every driver has their own, the same every race (it comes from the name), each axis -1..1:
//  brake   early and smooth .. late and hard: braking point up to 3 m either way, 1.8% more or less mid-corner grip
//  line    wide and flowing .. tight to the apex: up to 0.8 m off the racing line through the corners
//  attack  smooth, kind to the tyres .. aggressive: corner grip -0.6..+0.6%, tyre wear -15..+15%, mistakes x0.5..x1.5
//  racer   patient .. bold: starts a pass from further back, commits to closer calls, defends earlier
// On top of that the line and the braking points move a little every lap, so no two laps are the same.
function driverStyle(name) {
  let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296 * 2 - 1; };
  r(); return { brake: r(), line: r(), attack: r(), racer: r() };
}
function styleName(st) {
  const w = [[st.brake, 'late braker', 'smooth on the brakes'], [st.line, 'tight lines', 'wide, flowing lines'], [st.attack, 'aggressive', 'easy on the tyres'], [st.racer, 'bold racer', 'patient racer']]
    .filter(([v]) => Math.abs(v) > 0.45).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 2).map(([v, hi, lo]) => v > 0 ? hi : lo);
  return w.join(', ') || 'all-rounder';
}

class AICar extends CarBase {
  constructor(team, driver, idx) {
    super(team, driver, idx);
    this.isPlayer = false; this.skill = driver.skill; this.dTarget = 0; this.latV = 0; this.thr = 0; this.brk = 0;
    this.passSide = 0; this.passTarget = null; this.passTimer = 0; this.launch = 1; this.react = 0; this.follow = false; this.followV = 0;
    this.wakeMu = 1; this.startD = 0; this.startS = 0; this.yieldT = 0; this.pitThr = 0.68; this.boxRel = 0; this.pitD0 = 0; this.late = 0;
    this.spin = 0; this.steerVis = 0; this.mistakeT = 0;
    this.style = driverStyle(driver.name); this.late = 3 * this.style.brake; this.jitD = 0; this.lineOwn = 0;
  }
  muEff() {
    const c = COMPOUNDS[this.compound];
    return TYRE.mu0 * AI_MU_CAL * this.skill * cmpMu(c) * tyreTempGrip(this.avgTemp(), c) * tyreWearGrip(this.avgWear()) * this.wakeMu;
  }
}

function aiTraffic(car, W, dt) {
  const T = W.T, L = T.L, i = trackIdx(T, car.s);
  if (car.style && car.styleLap !== car.lap) { car.styleLap = car.lap; car.jitD = (Math.random() - 0.5) * 0.7; car.laneOwn = (((Math.sin((car.lap + 1) * 12.9898 + car.style.racer * 78.233) * 43758.5453) % 1 + 1) % 1 - 0.5) * 3.2; car.late = 3 * car.style.brake + (Math.random() - 0.5) * 3; }   // this lap's line and braking points
  // the line that suits this driver and this car: a car with power but little downforce is best on a tight, V-shaped line (square
  // the corner off, straight-line the exit), a high-downforce car on a wide, flowing one carrying speed through the middle
  const carLine = car.team ? clamp(((car.team.power ?? 1) - (car.team.aero ?? 1)) * 10, -1, 1) : 0;
  car.lineOwn = car.style ? car.jitD + clamp(car.style.line * 0.8 + carLine * 0.6, -1, 1) * Math.sign(T.lk[i]) * Math.min(1.3, Math.abs(T.lk[i]) * 170) : 0;
  // on the straights each driver picks their own lane this lap, back on to their line in good time for the next corner
  if (car.style) { const ap = T.apex.length ? T.apex[T.nextApex[i]] : i, toAp = ((ap - i + T.N) % T.N) * T.ds; car.lineOwn += (car.laneOwn || 0) * smooth01((toAp - 150 - car.v * 3) / 150) * smooth01(1 - Math.abs(T.lk[i]) * 400); }
  let want = T.lineD[i] + car.lineOwn;
  if (W.session.type === 'race' && car.prog < 650) want = lerp(car.startD, want, smooth01(car.prog / 650));   // hold grid lane at the start
  let blocker = null, bGap = 1e9; const cands = []; car.follow = false; let yieldNow = false;
  if (car.tuckT > 0) car.tuckT -= dt;
  for (const o of W.cars) {
    if (o === car || o.retired || o.pitState || o.hidden) continue;
    const ds = fwdDist(T, car.s, o.s), back = L - ds, dd = o.d - car.d;
    // a car ahead is an obstacle if it overlaps us now, or sits where we are steering to (racing line converging into its lane)
    const closingO = car.v - o.v, tReach = closingO > 0.5 ? Math.min(2, ds / closingO) : 0;   // where will it be (sideways) when we get there?
    const ddPred = dd + ((o.dRate || 0) - (car.dRate || 0)) * tReach;
    const crossing = tReach > 0 && Math.sign(ddPred) !== Math.sign(dd) && Math.abs(dd) < 9;      // our lines cross before we reach it
    const intoIt = ds < 70 && ((Math.abs(o.d - (car.dTarget ?? car.d)) < 2.2 || Math.abs(ddPred) < 2.2) && Math.abs(dd) < 4.5 || crossing);
    const tucked = car.tuckT > 0 && o === car.tuckOn && ds < 70;              // gave up a pass: slot in behind that car
    const latB = o.ai ? 2.15 : 2.8;                                                      // a human-driven car gets more room
    if (ds < 80 && (Math.abs(dd) < latB || intoIt || tucked || (W.sc && ds < 60)) && (o !== car.passTarget || Math.abs(dd) < 1.9)) { cands.push([o, ds]); if (ds < bGap) { blocker = o; bGap = ds; } }   // under the SC: queue behind anyone ahead   // the car being passed is still an obstacle until we are alongside
    if (back < 120 && o.prog - car.prog > L * 0.5 && W.session.type === 'race') yieldNow = true;  // being lapped
  }
  if (W.scCar && !W.scCar.gone) { const ds = fwdDist(T, car.s, W.scCar.s); if (ds < 150 && ds < bGap) { blocker = W.scCar; bGap = ds; } }
  if (W.sc) { car.passSide = 0; car.passTarget = null; }
  if (blocker) {
    const gap = bGap - 5.4, closing = car.v - blocker.v;
    const bold = car.style ? car.style.racer : 0;
    if (!car.passSide && !car.yellow && !W.sc && !blocker.isSC && gap < 28 + 10 * bold && (closing > 0.3 - 0.15 * bold || gap < 6)) {
      const ap = T.apex.length ? T.apex[T.nextApex[i]] : i, pref = T.lk[ap] > 0 ? 1 : -1;
      const roomL = T.wl[i] - 1.2 - (blocker.d + 2.4), roomR = (blocker.d - 2.4) + T.wr[i] - 1.2;
      let side = 0;
      if (pref > 0 && roomL > 0) side = 1; else if (pref < 0 && roomR > 0) side = -1;
      else if (roomL > roomR && roomL > 0) side = 1; else if (roomR > 0) side = -1;
      // only commit if we can get alongside before we reach it (lateral move ~3 m/s), otherwise follow and wait
      if (side && Math.abs(blocker.d + side * 2.55 - car.d) / 3.0 > gap / Math.max(0.5, closing) + 0.3 + 0.15 * bold) side = 0;
      if (side) { car.passSide = side; car.passTarget = blocker; car.passTimer = 5 + Math.random() * 2; }
    }
    const safe = 2.5 + car.v * 0.16;
    if (gap < safe) { car.follow = true; car.followV = Math.max(0, blocker.v + (gap - safe) * 1.2); }
    // never be closer than our own braking distance to the car ahead's speed (it may brake earlier / harder, e.g. a
    // cautious human in the wet): v_allowed^2 = v_ahead^2 + 2 * decel * usable gap
    // brake lights: the car ahead is braking -> brake with it instead of trusting our own braking point
    const aheadBraking = (blocker.ctl ? blocker.ctl.brk > 0.35 : blocker.brk > 0.5) || (blocker.brkLight && !blocker.ai);
    if (aheadBraking && gap < 8 + car.v * 0.75) { car.follow = true; car.followV = Math.min(car.follow && car.followV ? car.followV : 1e9, Math.max(0, blocker.v + (gap - 6) * 0.25)); }   // brake with it; slower only if too close (no accordion down a queue)
    if (closing > 0 && gap < 90 && (!car.passSide || Math.abs(blocker.d - car.d) < 2.0)) {   // still overlapping the car we are passing -> keep braking distance
      const dec = 0.8 * pmDecel(car.v, car.muEff() * (W.aiMul || 1), car.mass, car.spec.ClA_c, car.spec.CdA_c);
      // assume the car ahead can brake harder than we will (a human, an AI-driven player or anyone already on the brakes)
      // the car ahead's stopping distance at the deceleration it is actually pulling now (or harder for humans/braking cars)
      const aB = Math.max(dec * (blocker.ai && !aheadBraking ? 1 : 1.28), -(blocker.accEst || 0));
      const vAllowed = Math.sqrt(Math.max(0, blocker.v * blocker.v * (dec / aB) + 2 * dec * Math.max(0, gap - 2)));
      if (vAllowed < car.v + 0.5) { car.follow = true; car.followV = Math.min(car.follow && car.followV ? car.followV : 1e9, vAllowed); }
    }
  }
  for (const [o, ds] of cands) {                  // the other cars ahead in our lane limit our speed too (the nearest may be one beside us)
    if (o === blocker) continue;
    const gap = ds - 5.4, closing = car.v - o.v;
    const oBraking = (o.ctl ? o.ctl.brk > 0.35 : o.brk > 0.5) || (o.brkLight && !o.ai);
    if (oBraking && gap < 8 + car.v * 0.75) { car.followV = Math.min(car.follow && car.followV ? car.followV : 1e9, Math.max(0, o.v + (gap - 6) * 0.25)); car.follow = true; }
    if (closing > 0 && gap < 90 && (!car.passSide || Math.abs(o.d - car.d) < 2.0)) {
      const dec = 0.8 * pmDecel(car.v, car.muEff() * (W.aiMul || 1), car.mass, car.spec.ClA_c, car.spec.CdA_c);
      const aB = Math.max(dec * (o.ai && !oBraking ? 1 : 1.28), -(o.accEst || 0));
      const vAllowed = Math.sqrt(Math.max(0, o.v * o.v * (dec / aB) + 2 * dec * Math.max(0, gap - 2)));
      if (vAllowed < car.v + 0.5) { car.follow = true; car.followV = Math.min(car.follow && car.followV ? car.followV : 1e9, vAllowed); }
    }
  }
  if (car.yellow && car.passSide) { car.passSide = 0; car.passTarget = null; }
  if (car.passSide) {
    const t = car.passTarget, rel = fwdDist(T, t.s, car.s), ahead = rel < L / 2 ? rel : rel - L;
    car.passTimer -= dt;
    // no dive-bombs: not ahead by the braking point of the next corner -> abort and tuck in behind
    const apx = T.apex.length ? T.apex[T.nextApex[i]] : i, toApex = ((apx - i + T.N) % T.N) * T.ds;
    const lapping = car.prog - t.prog > L * 0.5;                    // a car we are lapping must give way: no need to back out of the move
    const late = !lapping && ahead < 2.5 && toApex < 70 + car.v * car.v / 38 && Math.abs(T.lk[apx]) > 1 / 250;
    if (late) { car.tuckOn = t; car.tuckT = 2.5; }
    if (late || ahead > 8 || ahead < -45 || car.passTimer <= 0 || t.pitState || t.retired) { car.passSide = 0; car.passTarget = null; }
    else want = t.d + car.passSide * (t.ai ? 2.55 : 3.3);
  }
  // defending: with a quicker car close behind on the approach to a braking zone, cover the inside (one move)
  car.defending = false;
  if (W.session.type === 'race' && !car.passSide && !yieldNow && T.apex.length && Math.abs(T.lk[i]) < 1 / 400) {
    const ap = T.apex[T.nextApex[i]], toApex = ((ap - i + T.N) % T.N) * T.ds;
    if (toApex > 70 && toApex < 320) for (const o of W.cars) {
      if (o === car || o.retired || o.pitState || o.hidden) continue;
      const back = fwdDist(T, o.s, car.s);
      if (back > 5 && back < 22 + 8 * (car.style ? car.style.racer : 0) && o.v > car.v + 0.5 && o.prog <= car.prog + 1) { want = T.lk[ap] > 0 ? T.wl[i] - 1.6 : -(T.wr[i] - 1.6); car.defending = true; break; }
    }
  }
  if (W.session.type === 'race' && !car.passSide && !car.defending && !W.sc && blocker && !blocker.isSC && bGap < 35 && Math.abs(blocker.d - car.d) < 1.6 && Math.abs(T.lk[i]) < 1 / 500) {
    const s = car.wakeSide || (car.wakeSide = T.apex.length && T.lk[T.apex[T.nextApex[i]]] > 0 ? 1 : -1); want = blocker.d + s * 1.2;
  } else car.wakeSide = 0;
  if (car.wideT > 0) { car.wideT -= dt; want = T.lk[i] > 0 ? -(T.wr[i] - 1.3) : T.wl[i] - 1.3; }   // ran wide after a mistake
  if (yieldNow) want = T.lineD[i] + (T.lineD[i] > 0 ? -3.5 : 3.5);
  car.yieldT = yieldNow ? 1 : 0;
  for (const o of W.cars) {                       // keep a car-width apart when side by side
    if (o === car || o.retired || o.pitState || o.hidden) continue;
    const ds = fwdDist(T, car.s, o.s), sd = ds < L / 2 ? ds : ds - L;
    const sbs = 2.75 + Math.min(0.7, Math.abs(T.kappa[i]) * 110) + (o.ai ? 0 : 0.5);         // side by side: more room in corners / next to a human
    const closeLat = Math.max(0, Math.sign(o.d - car.d) * ((car.dRate || 0) - (o.dRate || 0)));   // converging sideways: act early
    const od = o.ai ? o.d : o.d + clamp((o.dRate || 0) * 0.5, -2.5, 2.5);                    // a human: where they are steering to in half a second
    if (Math.abs(sd) < (o.ai ? 7.5 : 9) && Math.abs(car.d - od) < sbs + closeLat * 0.8) want = od + (car.d >= o.d ? 1 : -1) * sbs;
  }
  // heading for the pit entry
  if (car.wantPit) { const toEntry = fwdDist(T, car.s, T.pit.sEntry); if (toEntry < 300) want = T.pit.sign * ((T.pit.sign > 0 ? T.wl[i] : T.wr[i]) - 1.6); }
  car.dTarget = clamp(want, -T.wr[i] + 1.05, T.wl[i] - 1.05);
  for (const o of W.cars) {                       // squeezed against the edge with a car alongside -> lift and tuck in behind
    if (o === car || o.retired || o.pitState || o.hidden) continue;
    const ds = fwdDist(T, car.s, o.s), sd = ds < L / 2 ? ds : ds - L;
    if (Math.abs(sd) < 6.5 && sd > -2.5 && Math.abs(car.dTarget - o.d) < (o.ai ? 2.3 : 3.0) && Math.abs(car.d - o.d) < (o.ai ? 3.2 : 3.8)) { car.followV = Math.min(car.follow && car.followV ? car.followV : 1e9, Math.max(0, o.v - 1.5)); car.follow = true; }
  }
}

function aiStep(car, dt, W) {
  const T = W.T, sp = car.spec, m = car.mass, i = trackIdx(T, car.s);
  if (car.pitState) { pitStep(car, dt, W); return; }
  if (car.react > 0) { car.react -= dt; return; }
  if (car.spinOut) { aiSpinStep(car, dt, W, i); return; }
  if (car.failing) {                                             // mechanical failure: no drive, light braking, steer off the racing line
    const F = car.failing, side = F.side, tgt = side > 0 ? T.wl[i] + 2.2 : -(T.wr[i] + 2.2);
    car.v = Math.max(0, car.v - (3.5 + 0.0005 * car.v * car.v) * dt); car.thr = 0; car.brk = 0.3; car.brkLight = 1;
    car.latV = clamp((tgt - car.d) * 1.2, -2.5, 2.5); car.d += car.latV * dt; car.s = (car.s + car.v * dt) % T.L;
    if (car.v < 0.5) {
      car.v = 0; car.failing = null; car.retired = true; car.brokenDown = true;
      W.onMessage && W.onMessage(null, `<b>${car.driver.code}</b> stops — ${F.why}`);
      if (Math.random() < 0.35) deploySC(W, `${car.driver.code} stopped on track`); else deployVSC(W, `${car.driver.code} stopped`);
    }
    return;
  }
  const offLine = Math.abs(car.d - T.lineD[i] - (car.lineOwn || 0)), att = car.style ? car.style.attack : 0;   // the driver's own line is not 'off line'
  let mu = car.muEff() * (T.grip || 1) * (1 - 0.06 * Math.min(1, offLine / 3.5)) * (W.aiMul || 1) * (1 + 0.006 * att - 0.018 * (car.style ? car.style.brake : 0));   // late brakers: less mid-corner grip (V-shaped corners)
  if (car.mistakeT > 0) { car.mistakeT -= dt; mu *= 0.93; }
  if (!car.puncture && car.avgWear() > 0.95 && Math.random() < dt * 0.02) puncture(W, car, Math.floor(Math.random() * 4));   // worn through
  if (car.puncture) mu *= 0.55;
  if (car.susp) mu *= 0.85;
  if (car.damage) mu *= 1 - 0.1 * car.damage;                        // a damaged front wing costs grip in the corners
  const plan = aiSpeedPlan(T, car.s, car.v, mu, sp, m, car.late, car.pcache || (car.pcache = {}));
  // driver error: occasionally brakes late, locks up and runs wide (more often for lower-rated drivers)
  // A real F1 driver makes one or two of these in a race (a lock-up, a run wide), a top driver often none; a braking
  // zone only counts once the car has been off the brakes for a while, so brake modulation doesn't roll the dice again.
  if (plan.brake && (car.offBrkT ?? 9) > 1.5 && W.session.type === 'race' && car.v > 35 && Math.random() < (0.0012 + (1 - car.skill) * 0.12) * (1 + 0.5 * att)) { car.lateT = 0.18 + Math.random() * 0.2; car.mistakeT = 1.6; car.wideT = 1.4; car.lockup = 0.5; if (Math.random() < 0.3) trackLimitOffence(W, car); }
  car.offBrkT = plan.brake ? 0 : (car.offBrkT ?? 9) + dt;
  if (car.lateT > 0) { car.lateT -= dt; plan.brake = false; }
  if (car.lockup > 0) car.lockup -= dt;
  let vCap = plan.vHere * (car.yieldT ? 0.97 : 1);
  if (W.vsc || W.redFlag) { vCap = Math.min(vCap, vscSpeed(W, i) * (W.redFlag ? 0.8 : 1)); car.passSide = 0; }
  else if (car.yellow) vCap *= 0.97;
  if (W.sc && W.sc.state !== 'gone') {                          // in the queue: the Safety Car's pace (no accordion); nobody close ahead: close up at 93%
    const inQ = fwdDist(T, car.s, W.sc.s) < 60 || W.cars.some(o => o !== car && !o.retired && !o.pitState && fwdDist(T, car.s, o.s) < 60);
    vCap = Math.min(vCap, inQ ? scSpeed(W, i) * 1.1 : plan.vHere * 0.93);
  }
  if (car.follow) vCap = Math.min(vCap, car.followV);
  if (car.puncture) vCap = Math.min(vCap, 44);                    // a flat tyre: limp back to the pits
  if (car.susp) vCap = Math.min(vCap, 58);
  if (car.wantPit) { const toIn = fwdDist(T, car.s, (T.pit.sEntry + T.pit.rampIn) % T.L) - 3; if (toIn < 600) vCap = Math.min(vCap, pitInV(T.pit, toIn)); }   // brake for the pit entry from the track
  // active aero
  const zone = T.aero[i] === 1 && !plan.brake && Math.abs(T.lk[i]) < 1 / 450;
  car.aeroBlend = clamp(car.aeroBlend + (zone ? 1 : -1.6) * dt / REGS.aero.moveTime, 0, 1);
  const ClA = lerp(sp.ClA_c, sp.ClA_s, car.aeroBlend) * car.wakeDF * (1 - 0.16 * (car.damage || 0)), CdA = lerp(sp.CdA_c, sp.CdA_s, car.aeroBlend) * car.towDrag;
  const v = car.v, vk = v * 3.6, q = 0.5 * RHO * v * v, DF = q * ClA;
  const harvRoom = (REGS.harvestPerLapMJ + (car.otUsedLap ? REGS.overtakeExtraMJ : 0)) * 1e6 - car.harvLap;
  const canHarv = harvRoom > 0 && car.soc < REGS.esCapacityMJ * 1e6;
  let a, Pdep = 0, Ph = 0, Pice = 0;
  if (plan.brake || v > vCap + 0.4) {
    const dec = pmDecel(v, mu, m, sp.ClA_c, sp.CdA_c) * 0.98;
    a = plan.brake ? -dec : Math.max(-dec, (vCap - v) * 4);
    car.thr = 0; car.brk = plan.brake ? 1 : 0.35;
    if (canHarv) Ph = Math.min(350e3, -a * m * v * 0.45);
  } else {
    car.thr = 1; car.brk = 0;
        const em = W.session.type === 'quali' ? 2 : 1;
    if (car.soc > 1000 || car.otPool > 0) Pdep = kTaperKW(vk, car.otActive) * 1000 * (car.otActive ? 1 : deployFrac(ERS_MODES[em], vk) * ersSocScale(em, car.soc));
    if (canHarv && em === 1 && vk > ersClipAbove(1, car.soc) && !car.otActive) Ph = ersClipKW(1, car.soc) * 1000;
    Pice = sp.iceW * (0.80 + 0.20 * Math.min(1, v / 45));
    const latUse = Math.min(0.98, v * v * Math.abs(T.lk[i]) / (mu * (GRAV + DF / m)));
    // traction incl. rearward load transfer under acceleration: F = mu*(Wr + F*h/L)
    const muT = mu / AI_MU_CAL * 0.95 * loadSensMu((m * GRAV + DF) / 4);
    const Ftr = muT * (m * GRAV * 0.55 + DF * (1 - sp.bal)) / (1 - muT * sp.h / sp.L) * Math.sqrt(1 - latUse * latUse);
    const F = Math.min((Pice + Pdep - Ph) * sp.eta / Math.max(v, 3), Ftr) * car.launch;
    a = (F - q * CdA - sp.crr * (m * GRAV + DF) - m * GRAV * T.slope[i]) / m;
    if (v + a * dt > vCap) a = (vCap - v) / dt;
    if (car.fuel <= 0) a = Math.min(a, -0.5);
  }
  car._grd = null;
  // last-moment guard: whatever the plan said, never close on a car ahead in our lane faster than we can still stop for it
  for (const o of W.cars) {
    if (o === car || o.retired || o.pitState || o.hidden) continue;
    const ds = fwdDist(T, car.s, o.s);
    if (ds > 45 || Math.abs(o.d - car.d) > 2.45) continue;
    const closing = v - o.v; if (closing <= 0) continue;
    const aReq = closing * closing / (2 * Math.max(0.3, ds - 6.0)) + Math.max(0, -(o.accEst || 0));
    if (-a < aReq) { a = -Math.min(aReq * 1.1, pmDecel(v, mu, m, sp.ClA_c, sp.CdA_c) * 1.4 + 6); car.thr = 0; if (aReq > 6) car.brk = 1; car._grd = o; }
  }
  car.launch = Math.min(1, car.launch + dt * 0.08);
  car.v = Math.max(0, v + a * dt);
  car.gLong = a / GRAV;
  // lateral
  const maxLat = Math.min(1.0 + 0.032 * car.v, 0.12 + 0.4 * car.v), err = car.dTarget - car.d;   // a (nearly) stopped car can't move sideways
  car.latV = clamp(err * 1.6, -maxLat, maxLat);
  for (const o of W.cars) {                       // ...and never move sideways into a car alongside; if one is coming across at us, give way
    if (o === car || o.retired || o.pitState || o.hidden) continue;
    const ds = fwdDist(T, car.s, o.s), sd = ds < T.L / 2 ? ds : ds - T.L, dd = o.d - car.d;
    const hu = !o.ai, win = hu ? 3.8 : 2.9;                                     // a human may swerve at us: see it coming a little earlier
    if (Math.abs(sd) > (hu ? 7.0 : 6.0) || Math.abs(dd) > win) continue;
    const toward = Math.sign(dd) * car.latV, comes = -Math.sign(dd) * ((o.dRate || 0) - car.latV);
    if (toward > 0 && Math.abs(dd) < 2.6) car.latV = 0;
    if (comes > 0.6 && Math.abs(dd) < win) { const away = -Math.sign(dd), edge = away > 0 ? T.wl[i] - 1.05 - car.d : car.d + T.wr[i] - 1.05; if (edge > 0.2) car.latV = away * Math.min(maxLat * (hu ? 1.6 : 1), Math.max(Math.abs(car.latV), comes)); if (hu && edge < 1.0 && sd > -3) { car.v = Math.max(0, car.v - 11 * dt); car.brk = 1; car.brkLight = 1; } }   // out of road: brake and drop in behind
  }
  car.d += car.latV * dt;
  const kc = T.kappa[i], fac = Math.hypot(1 - kc * car.d, car.latV / Math.max(car.v, 1));
  car.s = (car.s + car.v * dt / Math.max(0.5, fac)) % T.L;
  // energy, fuel, tyres
  if (Pdep > 0) { let E = Pdep * dt / 0.95; if (car.otActive && car.otPool > 0) { const t = Math.min(car.otPool, E); car.otPool -= t; E -= t; } car.soc = Math.max(0, car.soc - E); }
  if (Ph > 0 && canHarv) { car.soc = Math.min(REGS.esCapacityMJ * 1e6, car.soc + Ph * dt * 0.9); car.harvLap += Ph * dt; }
  car.fuel = Math.max(0, car.fuel - dt * (Pice * car.thr / (ETA_ICE * LHV) + 0.00025));
  const c = COMPOUNDS[car.compound], latU = Math.min(1, car.v * car.v * Math.abs(T.lk[i]) / (mu * (GRAV + DF / m)));
  const dw = AI_WEAR_PER_M * c.wear * (car.style ? 1 + 0.15 * car.style.attack : 1) * (c.wet ? 1 + 6 * Math.max(0, 0.3 - TRACK_WET) : 1) * (T.def.tyreSeverity ?? 1) * (W.wearScale || 1) * car.v * dt * (0.55 + 0.9 * latU + (plan.brake ? 0.4 : 0));
  const Teq = c.opt - 4 + 14 * (latU - 0.35) * c.heat + (W.session.type === 'quali' ? 4 : 0) - (c.wet ? 6 * TRACK_WET : 32 * TRACK_WET) + (c.wet ? 40 * Math.max(0, 0.3 - TRACK_WET) : 0);
  for (let k = 0; k < 4; k++) { car.tyreW[k] = Math.min(1, car.tyreW[k] + dw * (k >= 2 ? 1.05 : 0.95)); car.tyreT[k] += (Teq - car.tyreT[k]) * dt / 22; }
  car.rpm = 9500 + 2800 * smooth01((car.v % 25) / 25) * car.thr; car.brkLight = car.brk > 0.5 ? 1 : 0;
}

// ---------------- pit lane (AI, and the player while the car is under pit-lane control) ----------------
const pitMu = (car, T) => (car.muEff ? car.muEff() : TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS[car.compound] || COMPOUNDS.M)) * (T.grip || 1);
// Into the pit entry real drivers brake gently and are on the limiter before the line: in the 2025-26 OpenF1 data they
// brake at about 0.8-2 g (1.5 typical) and reach the limit 0-75 m (about 25) before Pit IN, not at 4 g right on the line
const PIT_IN_DECEL = 14.7, PIT_IN_EARLY = 25;
const pitInV = (p, toIn) => Math.sqrt(p.limit * p.limit + 2 * PIT_IN_DECEL * Math.max(0, toIn - PIT_IN_EARLY));
function pitStep(car, dt, W) {
  const T = W.T, p = T.pit, rel = fwdDist(T, p.sEntry, car.s);
  const lane = p.sign * p.laneOff, boxLane = p.sign * (p.laneOff + 3.4);
  if (car.pitState === 2) {
    car.v = 0; car.pitTimer -= dt;
    if (car.pitTimer <= 0 && !W.cars.some(o => o.pitFree && o.pitState && o.pitState !== 2 && o.v > 4 && fwdDist(T, o.s, car.s) < 22)) car.pitState = 3;   // the crew holds the car while someone drives past
    return;
  }
  let vT, dT, stopA = 0, stopV = 0.8, exitRoad = false;
  if (rel < p.rampIn) {                                             // off the throttle into the entry, then brake like for a corner to cross the line at the limit
    const toLine = p.rampIn - 3 - rel, mu = pitMu(car, T), sp = car.spec;
    vT = pitInV(p, toLine);
    if (car.v > p.limit && pmBrakeDist(car.v, p.limit, mu * 0.8, car.mass, sp.ClA_c, sp.CdA_c) >= toLine - 1)   // a little short of the car's limit
    { stopA = Math.min(pmDecel(car.v, mu, car.mass, sp.ClA_c, sp.CdA_c), Math.max(pmDecel(car.v, mu * 0.85, car.mass, sp.ClA_c, sp.CdA_c), (car.v * car.v - p.limit * p.limit) / (2 * Math.max(0.05, toLine)))); stopV = p.limit - 0.05; }
    dT = lerp(car.pitD0, lane, smooth01(rel / p.rampIn));
  }
  else if (rel > p.len - p.rampOut) {                                // merge back: aim inside the track edge (edge interpolated, no 2 m steps)
    const f = car.s / T.ds, i0 = Math.floor(f) % T.N, i1 = (i0 + 1) % T.N, W = p.sign > 0 ? T.wl : T.wr, edge = lerp(W[i0], W[i1], f - Math.floor(f));
    dT = p.tunnel ? p.tunnel.d(rel) : lerp(lane, p.sign * (edge - 1.7), smooth01((rel - (p.len - p.rampOut)) / p.rampOut));
    // past the limit line it is full throttle, but never faster than the car could still brake from for the corner ahead
    const pl = aiSpeedPlan(T, car.s, car.v, pitMu(car, T), car.spec, car.mass, 0, car.pitPlan || (car.pitPlan = {}));
    vT = Math.min(70, pl.vHere, pl.brake ? car.v - 4 : 70); exitRoad = true;
    if (p.tunnel) vT = Math.min(70, p.tunnel.vmax(rel), rel > p.len - p.tunnel.merge ? vT : 70);   // its own road: its own bends, the track's only where it merges
  }
  else { vT = p.limit; dT = lane; }
  if (car.pitState === 1) {
    const toBox = car.boxRel - rel;
    if (toBox < 35) dT = lerp(lane, boxLane, smooth01(1 - toBox / 35));
    if (toBox <= 0.25) { car.pitState = 2; car.v = 0; doPitService(car, W); return; }
    // on the limiter until ~35 m out, then a steady stop (~0.7 g, about 3.2 s from 80 km/h, as at Spa 2026) on the marks
    const need = car.v * car.v / (2 * Math.max(0.05, toBox - 0.25)); if (need > 7) stopA = Math.max(stopA, Math.min(need, 28));
  } else if (car.pitState === 3 && rel < car.boxRel + 24) dT = lerp(boxLane, lane, smooth01((rel - car.boxRel) / 24));   // steer out of the box
  if (!(p.tunnel && exitRoad)) {                                 // a tight bend in the pit lane (entry/exit around a corner): slow for it (a tunnel road has its own vmax)
    // v is the pace along the track's distance; at offset d the car's own path is g = 1 - kappa*d times as long, so it really
    // moves at v*g on a radius of R*g and pulls v*v*g/R sideways, kept to ~1.1 g. On the inside of a hairpin the path is
    // short, so the car keeps up a real pace along the track, as Spa's pit exit road does inside La Source
    const ki = Math.abs(T.kappa[trackIdx(T, car.s)]), inside = Math.sign(T.kappa[trackIdx(T, car.s)]) === Math.sign(car.d) ? 1 : -1;
    if (ki > 0.004) { const g = Math.max(4 * ki, 1 - inside * ki * Math.abs(car.d)); vT = Math.min(vT, Math.sqrt(11 / (ki * g))); }
  }
  if (car.ai) {                                                    // don't drive through a human in the lane; after 8 s behind one who won't move, go past
    let held = false;
    for (const o of W.cars) { if (o.ai || !o.pitState || o.pitState === 2 || o.retired) continue; const g = fwdDist(T, car.s, o.s); if (g < 40 && Math.abs(o.d - car.d) < 2) { held = true; if ((car.pitHeld || 0) < 8) vT = Math.min(vT, Math.max(0, o.v + (g - 8) * 0.8)); } }
    car.pitHeld = held ? (car.pitHeld || 0) + dt : 0;
  }
  // out of the box: a steady launch, ~0.7 g, up to the limiter (about 3.3 s, as at Spa 2026); past the exit line it is full power, ~1.3 g
  const launch = car.pitState === 3 && !exitRoad;
  const vNext = car.v + (exitRoad ? clamp((vT - car.v) * 6, -28, 13) : launch ? clamp((vT - car.v) * 6, -28, 7) : clamp((vT - car.v) * 3, -28, 9)) * dt;
  car.v = stopA ? Math.max(Math.min(stopV, car.v), Math.min(vNext, car.v - stopA * dt)) : Math.max(0, vNext);
  if (p.lim) {                                                      // hug the track through a tight corner (limit interpolated along s)
    const f = car.s / T.ds, i0 = Math.floor(f) % T.N, li = lerp(p.lim[i0], p.lim[(i0 + 1) % T.N], f - Math.floor(f));
    const q = dT * p.sign, gap = li - q;                              // smooth minimum near the limit (no kink), untouched elsewhere
    if (gap < 6) dT = p.sign * lerp((q + li - Math.sqrt(gap * gap + 4)) / 2, q, smooth01((gap - 3) / 3));
  }
  // real sideways speed along the (smooth) pit-lane path: the pose turns the car into the direction it travels
  if (car.railT > 0) { car.railT -= dt; dT = car.d + clamp(dT - car.d, -4 * dt, 4 * dt); }   // the AI has just taken over from a person: ease onto the path
  car.latV = (dT - car.d) / dt; car.d = dT;
  car.s = (car.s + car.v * dt / (p.tunnel && exitRoad ? p.tunnel.J(rel) : 1)) % T.L;   // the tunnel road is its own road: advance by its length
  if (p.tunnel) {                                                   // under the track: the car runs below the surface
    const r2 = fwdDist(T, p.sEntry, car.s), d0 = p.tunnel.depth(r2); car.tunSlope = (p.tunnel.depth(r2 + 1) - d0); car.tunH = car.pitState ? d0 : 0;
  }
  if (car.pitState === 3 && rel > p.len - 0.5) { car.pitState = 0; car.wantPit = false; car.passSide = 0; car.tunH = 0; car.tunSlope = 0; if (car.onPitExit) car.onPitExit(); }
}
function enterPit(car, W) {
  const T = W.T; if (fwdDist(T, T.pit.sEntry, car.s) > T.pit.rampIn) return;   // only from the pit entry itself (not after a jump in position)
  car.pitState = 1; car.pitD0 = car.d; car.wantPit = false; car.pitSpeeding = false;
  car.boxRel = T.pit.boxStart + car.boxIndex * T.pit.boxSpacing;
  for (const o of W.cars) if (o.ai && o !== car && !o.pitState && !o.retired && Math.abs((o.prog - car.prog) / Math.max(20, car.v)) < 2.5) o.coverT = W.time;   // a rival this close has to answer the stop
}
function doPitService(car, W) {
  const base = car.local ? 2.35 : 2.25;
  let t = base + Math.min(1.5, -Math.log(Math.random() + 1e-9) * 0.25), slow = -1, slowT = 0;
  if (car.ai && Math.random() < 0.04) { slowT = rand(1.5, 4); slow = Math.floor(Math.random() * 4); t += slowT; }   // a sticky wheel nut
  const wd = car.wingD ? Math.max(car.wingD[0], car.wingD[1]) : (car.damage || 0);
  const wing = car.pitWing != null ? car.pitWing : wd > 0.05;                                  // player's choice, otherwise any real damage
  let work = t, wingT = 0;
  if (wing) { wingT = 6 + 2.5 * wd + Math.random(); work = Math.max(t, wingT); car.wingD = [0, 0]; }   // nose change runs alongside the tyres
  if (W.session.type !== 'race') { car.floorDmg = 0; car.susp = null; car.suspPull = 0; }       // the garage has time to repair everything
  updateDamage(car);                                                                           // in a race floor damage stays: it can't be fixed in a stop
  car.flat = null; car.boFlag = null;
  if (car.ai && car.susp) { car.retired = true; car.wantPit = false; W.onMessage && W.onMessage(null, `<b>${car.driver.code}</b> retires in the garage — suspension damage`); }
  const pen = car.penalty > 0 && !car.finished ? car.penalty : 0;                                              // a time penalty is served before anyone touches the car
  if (pen) { car.penServed = (car.penServed || 0) + pen; car.penalty = 0; if (W.onMessage) W.onMessage(car, `Serving ${pen} s penalty in the pit box`); }
  car.pitTimer = pen + work; car.lastStopTime = work; car.bestStop = Math.min(car.bestStop || 99, work); car.stops++;
  car.pitPlan = { t0: W.time, pen, total: pen + work, work, wing, wingT, slow, slowT, oldCmp: car.compound };
  car.pitWing = null;
  if (car.ai && !COMPOUNDS[car.nextCompound || 'M'].wet !== !bestTyreFor(TRACK_WET + (car.wxBias || 0))) car.nextCompound = aiNextCompound(car, W);   // the track went wet / dry since the call: fit what suits it now
  car.fitTyres(car.nextCompound || 'M'); car.wearAtLap = 0; car.puncture = false;
  if (W.session.type !== 'race' && car.fuel0) { car.fuel = Math.max(car.fuel, car.fuel0); car.lowFuelCall = false; }   // no refuelling in races; practice/quali runs refuel in the garage
  if (W.onMessage) W.onMessage(car, `${car.driver.code} pits — ${COMPOUNDS[car.compound].name}${wing ? ' + new front wing' : ''} (${work.toFixed(1)} s)`);
}

// ---------------- strategy ----------------
function aiChooseStart(car, W) {
  const wt = bestTyreFor(TRACK_WET); if (wt) return wt;
  const r = Math.random(); let c = r < 0.5 ? 'M' : r < 0.8 ? 'S' : 'H';
  if (!W.needTwo) while (c !== 'H' && aiTyreLife(W, c) * 1.2 < W.session.laps) c = c === 'S' ? 'M' : 'H';   // no compulsory stop: start on a tyre that lasts the race (usable to ~0.86 wear)
  return c;
}
function aiTyreLife(W, c) { const T = W.T; return 0.7 / (AI_WEAR_PER_M * COMPOUNDS[c].wear * (T.def.tyreSeverity ?? 1) * (W.wearScale || 1) * T.L * 1.05); }   // laps to ~0.7 wear
function aiNextCompound(car, W) {
  const rem = W.session.laps - car.lap, life = c => aiTyreLife(W, c);
  const wt = bestTyreFor(TRACK_WET + (car.wxBias || 0)); if (wt) return wt;
  let pick = life('M') >= rem * 1.02 ? (life('S') >= rem * 1.1 && rem < 8 ? 'S' : 'M') : 'H';
  if (W.needTwo && car.used.size < 2 && car.used.has(pick)) pick = car.compound === 'H' ? 'M' : 'H';
  return pick;
}
// Weather calls (each driver reads the crossover a little differently).
function aiWeatherCall(car, W, rem) {
  const bias = car.wxBias ?? (car.wxBias = rand(-0.05, 0.05)), wetNow = TRACK_WET + bias, want = bestTyreFor(wetNow), isWet = COMPOUNDS[car.compound].wet;
  const box = c => { car.wantPit = true; car.nextCompound = c; return true; };
  if (want && !isWet) return box(want);
  if (want === 'W' && car.compound === 'I' && wetNow > 0.74) return box('W');
  if (want === 'I' && car.compound === 'W' && wetNow < 0.55) return box('I');
  if (!want && isWet && wetNow < 0.13) return box(rem > 14 ? 'M' : 'S');
  return false;
}
// The weather call is also made before the pit entry (not only at the line, just after it), so a change in the conditions costs part of a lap, not a whole one.
function aiWeatherHook(W, car) {
  if (W.role === 'guest' || W.session.type !== 'race' || W.session.state !== 'race' || car.pitState || car.wantPit || car.retired || car.finished || W.flag || W.session.laps - car.lap <= 1) return;
  if (car.ai) aiWeatherCall(car, W, W.session.laps - car.lap); else if (W.players && W.players.includes(car)) playerPitWall(W, car, true);
}
function aiPitDecision(car, W) {
  if (car.pitState || car.wantPit || W.session.type !== 'race' || W.flag) return;
  const rem = W.session.laps - car.lap;
  if (rem <= 1) return;
  if (car.wingD && Math.max(car.wingD[0], car.wingD[1]) >= 0.3 && !W.vsc) { car.wantPit = true; car.nextCompound = aiNextCompound(car, W); return; }   // box for a new front wing
  if (W.sc && W.sc.state === 'out' && car.avgWear() > 0.28 && rem > 3) { car.wantPit = true; car.nextCompound = aiNextCompound(car, W); return; }   // a cheap stop under the Safety Car
  if (aiWeatherCall(car, W, rem)) return;
  const wear = car.avgWear();
  // The two-compound rule: a lapped car takes the flag when the leader does, so count the laps the leader has left.
  // Teams plan the stop well before that: a window that depends on the starting tyre (softs come in earliest).
  const owe = W.needTwo && car.used.size < 2 && ![...car.used].some(c => COMPOUNDS[c].wet);
  const remLead = Math.min(rem, W.session.laps - W.cars.reduce((m, c) => c.retired ? m : Math.max(m, c.lap), 0));
  if (owe && car.planLap == null) car.planLap = Math.round(W.session.laps * (car.compound === 'S' ? rand(0.3, 0.48) : car.compound === 'M' ? rand(0.4, 0.66) : rand(0.5, 0.82)));
  const mustTwo = owe && (remLead <= 3 || car.lap + 1 >= car.planLap);
  const sev = W.T.def.tyreSeverity ?? 1, ws = W.wearScale || 1;
  const model = AI_WEAR_PER_M * COMPOUNDS[car.compound].wear * sev * ws * W.T.L;
  const perLap = Math.max(model * 0.5, wear - (car.wearAtLap ?? 0)); car.wearAtLap = wear;   // measured wear over the last lap
  const lapsLeftOnSet = (0.86 - wear) / perLap;
  const cover = car.coverT > W.time - 0.9 * W.T.L / 60 && wear > 0.35 && rem > 2 && (owe || lapsLeftOnSet < rem);   // the car it was fighting has stopped: bring the planned stop forward before the fresh tyres pay off
  if (mustTwo || cover || ((wear > car.pitThr || wear + perLap > car.pitThr + 0.1) && lapsLeftOnSet < rem)) { car.wantPit = true; car.nextCompound = aiNextCompound(car, W); }
}

// ---------------- interactions ----------------
function computeWake(W) {
  const T = W.T, L = T.L, cars = W.cars;
  for (const c of cars) {
    let best = 1e9;
    for (const o of cars) {
      if (o === c || o.retired || o.pitState || c.pitState) continue;
      const ds = fwdDist(T, c.s, o.s);
      if (ds < 70 && ds > 3 && Math.abs(o.d - c.d) < 2.0 && ds < best) best = ds;
    }
    c.towDrag = best < 70 ? 1 - 0.27 * (1 - best / 70) * Math.min(1, best / 8) : 1;
    c.wakeDF = best < 40 ? 1 - 0.10 * (1 - best / 40) : 1;
    c.wakeMu = best < 40 ? 1 - 0.025 * (1 - best / 40) : 1;
    c.towGap = best;
  }
}
function resolveAICollisions(W) {
  const T = W.T, L = T.L, cars = W.cars;
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    if (!A.ai || !B.ai || A.retired || B.retired || (A.pitState > 0) !== (B.pitState > 0)) continue;
    const ds = fwdDist(T, A.s, B.s), sd = ds < L / 2 ? ds : ds - L, dd = B.d - A.d;
    if (Math.abs(sd) < 5.3 && Math.abs(dd) < 1.95) {
      if (Math.abs(sd) > 2.2) {
        const back = sd > 0 ? A : B, front = sd > 0 ? B : A;
        back.s = (front.s - 5.3 + L) % L; back.v = Math.max(Math.min(back.v, front.v * 0.985), back.v - 30 / SIM_HZ);   // no instant stop: at most ~3 g
      } else { const push = (1.95 - Math.abs(dd)) * 0.5 * (dd >= 0 ? 1 : -1); A.d -= push; B.d += push; }
    }
  }
}
const _cc = {};
const CAR_CIRCLES = [1.8, 0.1, -1.7];
// Local physics cars vs everything else. AI on the authoritative side gets pushed in track space;
// another local car shares the impulse; network cars are treated as immovable from our side.
function playerCarCollisions(W) {
  const T = W.T;
  for (const P of W.players) {
    const pit = P.pitState > 0 && P.pitFree; if ((P.pitState && !pit) || P.retired) continue;
    for (const o of W.cars) {
      if (o === P || o.retired || o.hidden || (o.pitState > 0) !== pit || (pit && o.ai && o.pitHeld > 8)) continue;
      const ox = o.local ? o.x : o.pose.x, oy = o.local ? o.y : o.pose.y, oyaw = o.local ? o.psi : o.pose.yaw;
      const dx0 = ox - P.x, dy0 = oy - P.y; if (dx0 * dx0 + dy0 * dy0 > 64) continue;
      const pc = Math.cos(P.psi), ps = Math.sin(P.psi), ac = Math.cos(oyaw), as = Math.sin(oyaw), r = 0.98;
      let best = 0, nx = 0, ny = 0, cx = 0, cy = 0, hitA = 0, hitB = 0;
      for (const oa of CAR_CIRCLES) for (const ob of CAR_CIRCLES) {
        const px = P.x + pc * oa, py = P.y + ps * oa, qx = ox + ac * ob, qy = oy + as * ob;
        const dx = px - qx, dy = py - qy, d = Math.hypot(dx, dy) || 1e-3, pen = 2 * r - d;
        if (pen > best) { best = pen; nx = dx / d; ny = dy / d; cx = (px + qx) / 2; cy = (py + qy) / 2; hitA = oa; hitB = ob; }
      }
      if (best <= 0) continue;
      const share = !pit && (o.ai || o.local) ? 0.55 : 1.0;      // in the pit lane the other car holds its line
      P.x += nx * best * share; P.y += ny * best * share;
      sampleTrack(T, o.s, _cc);
      let ovx, ovy;
      if (o.local) { ovx = o.vx * ac - o.vy * as; ovy = o.vx * as + o.vy * ac; if (!pit) { o.x -= nx * best * 0.45; o.y -= ny * best * 0.45; } }
      else { ovx = o.v * _cc.tx + (o.latV || 0) * _cc.nx; ovy = o.v * _cc.ty + (o.latV || 0) * _cc.ny; }
      if (o.ai && !pit) { o.s = (o.s - (nx * _cc.tx + ny * _cc.ty) * best * 0.45 + T.L) % T.L; o.d -= (nx * _cc.nx + ny * _cc.ny) * best * 0.45; const oi = trackIdx(T, o.s); o.d = clamp(o.d, -(Math.min(T.barR[oi], T.inR[oi]) - 1.1), Math.min(T.barL[oi], T.inL[oi]) - 1.1); }   // shoved, but never through the barrier
      const pvx = P.vx * pc - P.vy * ps, pvy = P.vx * ps + P.vy * pc;
      const rel = (pvx - ovx) * nx + (pvy - ovy) * ny;
      if (rel < 0) {
        const mP = P.mass, mA = o.mass, j = -(1.25) * rel / (1 / mP + 1 / mA);
        const dvx = j * nx / mP, dvy = j * ny / mP;
        P.vx += dvx * pc + dvy * ps; P.vy += -dvx * ps + dvy * pc;
        P.r += ((cx - P.x) * j * ny - (cy - P.y) * j * nx) / P.spec.Iz * 0.5;
        if (o.ai) o.v = Math.max(0, o.v - j * (nx * _cc.tx + ny * _cc.ty) / mA);
        if (o.local) { const ux = -j * nx / mA, uy = -j * ny / mA; o.vx += ux * ac + uy * as; o.vy += -ux * as + uy * ac; o.impact = Math.max(o.impact || 0, Math.min(1, -rel / 8)); }
        P.impact = Math.max(P.impact || 0, Math.min(1, -rel / 8));
        W.impact = Math.max(W.impact || 0, P.impact);
        // damage for both cars, by where each one was hit: a nose into a car breaks the front wing (on the side that
        // touched), a hit on the rear tyre can cut it, side-by-side contact scrapes the floor and can cut a tyre or bend
        // the suspension. A glancing hit at a big speed difference counts as much as a square one.
        const closing = -rel, dvRel = Math.hypot(pvx - ovx, pvy - ovy), sev = Math.max(closing, dvRel * 0.6);
        const latP = (cx - P.x) * -ps + (cy - P.y) * pc, latO = (cx - ox) * -as + (cy - oy) * ac;
        const sideP = Math.abs(nx * -ps + ny * pc), sideO = Math.abs(nx * -as + ny * ac);
        contactDamage(W, P, hitA, latP, sideP, sev, closing * 1.2);
        if (Math.max(closing, dvRel * 0.7) > 3 && W.fxEvents && W.fxEvents.length < 16) W.fxEvents.push({ x: cx, y: cy, h: P.pose.h, vx: (pvx + ovx) / 2, vy: (pvy + ovy) / 2, mag: Math.max(closing, dvRel * 0.7) });   // sparks and debris for the renderer              // a glancing hit at a big speed difference is as serious as a square one
        // a hard hit to the side or the rear corner of an AI car spins it
        if (o.ai && !pit && !o.spinOut && !o.failing && W.session.type === 'race') {
          // the speed difference decides it: a tap on the rear corner or the side at 25+ km/h turns the car round. A square hit
          // on the middle of the gearbox pushes the car along instead: the rear corner is the outer ~0.55 m of the rear (|lat| > 0.45)
          const side = Math.abs(nx * _cc.nx + ny * _cc.ny), dv = Math.hypot(pvx - ovx, pvy - ovy); o._lastHit = { closing, dv, side, hitA, hitB, latO, t: W.time };
          if (closing > 1 && (dv > 13 || (dv > 7 && (side > 0.45 || (hitB < -1 && Math.abs(latO) > 0.45))))) {
            const dir = Math.sign((nx * _cc.nx + ny * _cc.ny) * (hitB < 0 ? -1 : 1) || (Math.random() - 0.5));
            o.spinOut = { t: 0, dir, rate: 2.6 + Math.random() * 1.4, said: false }; o.spunAt = W.time;
            o.latV = (o.latV || 0) - (nx * _cc.nx + ny * _cc.ny) * Math.min(4, closing * 0.25);
          }
        }
        // damage after the spin check: a hit hard enough to break the suspension still spins the car first (it then pulls off)
        if (pit) pitContact(W, P, o, closing);
        else if (o.ai || o.local) { contactDamage(W, o, hitB, latO, sideO, sev, closing * 1.2); stewardContact(W, P, o, Math.max(closing, dvRel * 0.7), nx, ny, pvx, pvy, ovx, ovy); }
      }
    }
  }
  stewardDecide(W);
}
// Spun AI car: slides on, rotating, braking hard with smoke; stops; turns round at walking pace; rejoins.
function aiSpinStep(car, dt, W, i) {
  const T = W.T, S = car.spinOut; S.t += dt;
  const bl = Math.min(T.barL[i], T.inL[i]) - 1.2, br = Math.min(T.barR[i], T.inR[i]) - 1.2;
  if (!S.said) { S.said = true; W.onMessage && W.onMessage(car, `${car.driver.code} SPINS`); }
  car.thr = 0; car.brk = 1; car.brkLight = 1;
  if (!S.stopped) {
    car.v = Math.max(0, car.v - (8 + 0.0025 * car.v * car.v) * dt);
    car.spinYaw = (car.spinYaw || 0) + S.dir * S.rate * Math.exp(-S.t * 0.75) * dt;   // the rotation dies away as it slides: about half a turn to one turn
    car.latV = (car.latV || 0) * Math.exp(-dt * 1.2);
    car.lockup = car.v > 3 ? 0.3 : 0;
    if (car.v < 0.4 || S.t > 6) { S.stopped = true; S.tStop = S.t; car.v = 0; car.latV = 0; }
  } else if (S.t - S.tStop > 1.2) {                                // gather it up: turn round at walking pace
    const target = Math.round((car.spinYaw || 0) / (2 * Math.PI)) * 2 * Math.PI, e = target - car.spinYaw;
    car.spinYaw += Math.sign(e) * Math.min(Math.abs(e), 1.1 * dt);
    car.v = Math.min(5, car.v + 2 * dt);
    if (Math.abs(e) < 0.03) { car.spinYaw = 0; car.spinOut = null; car.react = 0.4; car.v = 6; }
  }
  car.d = clamp(car.d + (car.latV || 0) * dt, -br, bl);
  car.s = (car.s + car.v * dt) % T.L;
}
// Stewards. Each contact in a race is looked at: who closed the gap? Each car's speed toward the other along the
// contact normal (n points from B to A) says who drove into whom - the car behind running into the one ahead, or the
// car that moved across into the other. If one car supplied 65 % or more of it, that car caused the collision;
// otherwise it is a racing incident. Decisions come ~7 s later, as from race control: 5 s, or 10 s for a big hit or
// one that damaged or stopped the other car.
function stewardContact(W, A, B, closing, nx, ny, avx, avy, bvx, bvy) {
  if (W.session.type !== 'race' || W.session.state !== 'race' || W.role === 'guest' || closing < 3) return;
  const inc = W.incidents || (W.incidents = { pend: [], last: {}, log: [] }), key = Math.min(A.idx, B.idx) + ':' + Math.max(A.idx, B.idx);
  const open = inc.pend.find(q => q.key === key);
  if (open || W.time - (inc.last[key] ?? -99) < 6) { if (open) open.closing = Math.max(open.closing, closing); return; }   // the same incident, still going on
  inc.last[key] = W.time;
  const aIn = Math.max(0, -(avx * nx + avy * ny)), bIn = Math.max(0, bvx * nx + bvy * ny), fa = aIn / (aIn + bIn + 1e-6);
  const at = fa >= 0.65 ? A : fa <= 0.35 ? B : null, vic = at === A ? B : at === B ? A : null;
  const rec = { key, t: W.time, closing, at, vic, share: at === A ? fa : 1 - fa, codes: `${A.driver.code} and ${B.driver.code}` };
  inc.pend.push(rec); inc.log.push(rec);
  W.onMessage && W.onMessage(null, `INCIDENT — ${rec.codes} · under investigation`);
}
function stewardDecide(W, now) {                               // now: decide everything still open (the race is being classified)
  const inc = W.incidents; if (!inc || !inc.pend.length) return;
  for (let k = inc.pend.length - 1; k >= 0; k--) {
    const p = inc.pend[k]; if (!now && W.time - p.t < 7) continue;
    inc.pend.splice(k, 1);
    if (!p.at || p.closing < 4.5) { p.verdict = 'NFA'; W.onMessage && W.onMessage(null, `INCIDENT — ${p.codes} · no further action`); continue; }
    if (p.at.retired && !p.at.failing) { p.verdict = 'NFA (retired)'; W.onMessage && W.onMessage(null, `INCIDENT — ${p.codes} · no further action (${p.at.driver.code} retired)`); continue; }
    const severe = p.closing >= 9 || ((p.vic.damage || 0) >= 0.25) || p.vic.retired || !!p.vic.failing || (p.vic.spunAt ?? -99) >= p.t - 0.5, sec = severe ? 10 : 5;
    p.verdict = sec + ' s ' + p.at.driver.code;
    givePenalty(W, p.at, sec, `causing a collision with ${p.vic.driver.code}`);
  }
}
// ---------------- damage ----------------
// Each car carries: front wing left/right (0-1: 0.3+ = a piece hanging off, 0.7+ = that side of the wing gone),
// floor damage (lost downforce), punctures per wheel and bent/broken suspension. car.damage is the resulting aero
// loss (0-1) used by the physics, the AI and the stewards. Damage happens in every session, as in real F1; only the
// race brings out the Safety Car / VSC or retires the car.
const WHEEL_NAME = ['FRONT LEFT', 'FRONT RIGHT', 'REAR LEFT', 'REAR RIGHT'];
function updateDamage(car) {
  const w = car.wingD || [0, 0], hi = Math.max(w[0], w[1]), lo = Math.min(w[0], w[1]);
  car.damage = Math.min(1, 0.6 * hi + 0.4 * lo + 0.5 * (car.floorDmg || 0));
}
function wingHit(W, car, side, k) {
  if (!(k > 0)) return;
  const w = car.wingD || (car.wingD = [0, 0]), before = w[side]; w[side] = Math.min(1, before + k);
  const nm = side ? 'RIGHT' : 'LEFT', msg = t => W.onMessage && W.onMessage(car, t);
  if (car.ai) { if (before < 0.3 && w[side] >= 0.3) msg(`${car.driver.code} — front wing damage`); return; }
  if (before < 0.7 && w[side] >= 0.7) msg(`FRONT WING — ${nm} SIDE BROKEN OFF · downforce lost`);
  else if (before < 0.3 && w[side] >= 0.3) msg(`FRONT WING — ${nm} ENDPLATE HANGING OFF · box for a new wing`);
  else if (before < 0.1 && w[side] >= 0.1) msg(`FRONT WING DAMAGE — ${nm} SIDE (${Math.round(w[side] * 100)}%)`);
}
function puncture(W, car, wheel) {
  const f = car.flat || (car.flat = [0, 0, 0, 0]); if (f[wheel]) return;
  f[wheel] = 1; car.puncture = true; car.flatSince = W.time;
  if (car.ai) { car.wantPit = true; car.nextCompound = aiNextCompound(car, W); W.onMessage && W.onMessage(car, `${car.driver.code} PUNCTURE`); }
  else {
    if ((W.autopilot && car === W.players[0] || car.autopilot) && !car.pitRequest && W.session.type === 'race') car.pitRequest = aiNextCompound(car, W);   // the AI driving for you boxes at once
    W.onMessage && W.onMessage(car, `PUNCTURE — ${WHEEL_NAME[wheel]} · box this lap`);
  }
}
function suspensionHit(W, car, wheel, broken) {
  if (car.retired || (car.susp && (car.susp.broken || !broken))) return;
  car.susp = { wheel, broken };
  if (car.ai) {
    if (broken) { if (!car.failing) car.failing = { side: car.d > 0 ? 1 : -1, why: 'suspension damage' }; }
    else { car.wantPit = true; car.nextCompound = aiNextCompound(car, W); W.onMessage && W.onMessage(car, `${car.driver.code} — suspension damage`); }
    return;
  }
  if (broken && W.session.type === 'race') { car.retired = true; car.retiring = car.d > 0 ? 1 : -1; W.onMessage && W.onMessage(car, `SUSPENSION BROKEN — ${WHEEL_NAME[wheel]} · car retired`); deployVSC(W, 'Car stopped on track'); return; }
  car.suspPull = (wheel % 2 === 0 ? 1 : -1) * 0.012;           // bent track rod: the car pulls toward the damaged corner
  W.onMessage && W.onMessage(car, `SUSPENSION DAMAGE — ${WHEEL_NAME[wheel]} · the car is pulling ${wheel % 2 === 0 ? 'left' : 'right'}`);
}
// a contact with another car. part: which of the car's contact circles touched (CAR_CIRCLES: 1.8 nose, 0.1 side, -1.7 rear);
// lat: where along the car's width (+ left); sideways: 1 = the contact pushed the car sideways; sev: impact speed (m/s)
function contactDamage(W, car, part, lat, sideways, sev, vn) {
  if (W.damageMode === 'off' || car.retired || !(sev > 2)) return;
  if (W.time - (car.dmgT ?? -9) < 0.5) return;               // one crash = one damage event (contacts last several frames)
  car.dmgT = W.time;
  const side = lat >= 0 ? 0 : 1, wheelArea = part > 1 || part < -1;
  if (part > 1) {                                             // nose: the front wing breaks on the side that touched
    const k = (sev - 1.5) * 0.075, both = Math.abs(lat) < 0.3;
    wingHit(W, car, side, k * (both ? 0.7 : 1)); if (both) wingHit(W, car, 1 - side, k * 0.7);
    if (sideways > 0.6 && sev > 4 && Math.random() < clamp((sev - 4) * 0.05, 0, 0.4)) puncture(W, car, side);
  } else if (part < -1) {                                     // struck at the rear: the other car's wing cuts the rear tyre
    if (Math.abs(lat) > 0.45 && Math.random() < clamp((sev - 3) * 0.1, 0, 0.6)) puncture(W, car, 2 + side);   // a square hit lands on the gearbox / crash structure, not a tyre
    car.floorDmg = Math.min(1, (car.floorDmg || 0) + Math.max(0, sev - 3) * 0.015);
  } else {                                                    // side by side: sidepod and floor; wheel-to-wheel can cut a tyre
    car.floorDmg = Math.min(1, (car.floorDmg || 0) + Math.max(0, sev - 2) * 0.022);
    if (sideways > 0.6 && sev > 3.5 && Math.random() < clamp(0.08 + (sev - 3.5) * 0.05, 0, 0.45)) puncture(W, car, (Math.random() < 0.5 ? 0 : 2) + side);
  }
  if (wheelArea && sideways > 0.5 && sev > 8 && Math.random() < clamp(0.2 + (sev - 8) * 0.06, 0, 0.8)) suspensionHit(W, car, (part > 1 ? 0 : 2) + side, sev > 15);
  updateDamage(car);
  heavyImpact(W, car, vn);
}
// a wall hit: vn = speed into the wall, side 0 = wall on the car's left
function wallDamage(W, car, vn, side) {
  if (W.damageMode === 'off' || car.retired || vn < 3) return;
  if (W.time - (car.dmgT ?? -9) < 0.5) return;
  car.dmgT = W.time;
  wingHit(W, car, side, (vn - 3) * 0.05);
  if (vn > 7 && Math.random() < (vn - 7) * 0.06) puncture(W, car, side);
  if (vn > 11 && Math.random() < (vn - 11) * 0.05) suspensionHit(W, car, side, vn > 20);
  updateDamage(car);
  heavyImpact(W, car, vn);
}
function heavyImpact(W, car, vn) {                            // a huge impact ends the race (race only: SC / VSC)
  if (W.session.type !== 'race' || car.retired) return;
  if (vn > 24) {                                               // several big accidents at once (a multi-car pile-up) stop the race
    const log = W.crashLog || (W.crashLog = []); if (!log.some(e => e.c === car && W.time - e.t < 20)) log.push({ c: car, t: W.time });
    while (log.length && W.time - log[0].t > 20) log.shift();
    if (log.length >= 3 && redFlagCheck(W, 'multiple accidents')) { if (vn > 38 && !car.ai) { car.retired = true; car.vx = car.vy = car.r = 0; W.onMessage && W.onMessage(car, 'HEAVY IMPACT — car retired'); } return; }
  }
  if (vn > 38 && car.ai) { if (!car.failing) car.failing = { side: car.d > 0 ? 1 : -1, why: 'accident damage' }; if (vn > 52) redFlagCheck(W, `${car.driver.code} heavy accident`); }
  else if (vn > 38) { car.retired = true; car.vx = car.vy = car.r = 0; W.onMessage && W.onMessage(car, 'HEAVY IMPACT — car retired'); if (vn > 52 && redFlagCheck(W, 'Heavy accident')) return; deploySC(W, 'Accident'); }
  else if (vn > 24) deployVSC(W, 'Accident');
}
// kept for older callers: a generic hit on the nose
function addDamage(W, P, amt, vn) { if (amt > 0) { wingHit(W, P, Math.random() < 0.5 ? 0 : 1, amt); updateDamage(P); } heavyImpact(W, P, vn); }
function playerWalls(W, P) {
  const T = W.T, i = P.ti, half = 1.0;
  const out = P.d > 0 ? P.d - (T.barL[i] - half) : -P.d - (T.barR[i] - half);
  if (out <= 0) return;
  const sg = P.d > 0 ? 1 : -1; wallPush(W, P, out, P.tp.nx * sg, P.tp.ny * sg, sg);
}
function wallPush(W, P, out, nx, ny, sg) {                              // n: outward normal, into the wall
  P.x -= nx * out; P.y -= ny * out;
  const c = Math.cos(P.psi), s = Math.sin(P.psi);
  let wx = P.vx * c - P.vy * s, wy = P.vx * s + P.vy * c;
  const vn = wx * nx + wy * ny;
  if (vn > 0) {
    wx -= 1.3 * vn * nx; wy -= 1.3 * vn * ny;
    const vt = wx * -ny + wy * nx, f = Math.min(1, 0.15 + vn * 0.02); wx -= f * vt * -ny * 0.5; wy -= f * vt * nx * 0.5;
    P.vx = wx * c + wy * s; P.vy = -wx * s + wy * c; P.r *= 0.6; P.r += -sg * vn * 0.02;
    P.impact = Math.max(P.impact || 0, Math.min(1, vn / 10)); W.impact = Math.max(W.impact || 0, P.impact); P.wallHit = vn;
    if (vn > 3 && W.fxEvents && W.fxEvents.length < 16) W.fxEvents.push({ x: P.x + nx * 0.9, y: P.y + ny * 0.9, h: P.pose.h, vx: P.vx * c, vy: P.vx * s, mag: vn });
    wallDamage(W, P, vn, sg > 0 ? 0 : 1);
    for (let k = 0; k < 3; k++) P.w[k] = P.vx / P.spec.R;
  }
}

// ---------------- timing ----------------
const MARK = 20;
function setupMarkers(W) { const n = Math.ceil(W.T.L / MARK) * (W.session.laps + 4); for (const c of W.cars) { c.markT = new Float64Array(n); c.lastMark = -1; } }
function updateTiming(W, car, prevS, dt) {
  const T = W.T, L = T.L, moved = fwdDist(T, prevS, car.s);
  if (moved <= 0 || moved > L / 2) return;
  const t0 = W.time - dt, at = b => { const f = fwdDist(T, prevS, b); return f > 0 && f <= moved ? t0 + dt * f / moved : -1; };
  for (let k = 0; k < 2; k++) {
    const tc = at(T.sectors[k] * L);
    if (tc >= 0 && car.cp === k) { if (car.timing) { car.secTimes[k] = tc - car.secStart; W.onSector && W.onSector(car, k, car.secTimes[k]); } car.secStart = tc; car.cp = k + 1; }
  }
  for (const f of T.detect) { const tc = at(f * L); if (tc >= 0) overtakeDetection(W, car); }
  if (T.pit && at((T.pit.sEntry - 600 + L) % L) >= 0) aiWeatherHook(W, car);
  const tl = at(0.0001);
  if (tl >= 0 && car.cp === 2) {
    if (car.timing) {
      const lt = tl - car.lapStart; car.secTimes[2] = tl - car.secStart;
      car.lastLap = lt; car.lapTimes.push({ t: lt, valid: car.lapValid, lap: car.lap + 1, cmp: car.compound, fresh: !car.tyreAge }); if (car.tele) car.tele.laps[car.lap] = { t: lt, valid: car.lapValid };
      if (car.lapValid && lt < car.bestLap) car.bestLap = lt;
      for (let k = 0; k < 3; k++) if (car.lapValid && car.secTimes[k] < car.bestSec[k]) car.bestSec[k] = car.secTimes[k];
      W.onLap && W.onLap(car, lt);
    }
    car.lap++; car.lapStart = tl; car.secStart = tl; car.cp = 0; car.timing = true; car.lapValid = true;
    car.harvLap = 0; car.otUsedLap = false; car.tyreAge++;
    if (W.session.type === 'race') {
      if (!car.finished) (car.posLap || (car.posLap = []))[car.lap] = car.lap ? 1 + W.cars.filter(o => o !== car && o.lap >= car.lap).length : car.gridPos;   // place at the line, for the lap chart ([0]: the grid)
      if (!W.flag && car.lap >= W.session.laps) { W.flag = true; W.onMessage && W.onMessage(null, 'CHEQUERED FLAG'); }
      if (W.flag && !car.finished && car.lap >= 1) { car.finished = true; car.finishTime = tl - W.raceStart; car.finishLaps = car.lap; W.finishOrder.push(car); twoCompoundCheck(W, car); }
      aiPitDecisionHook(W, car);
    }
  }
  car.prog = car.lap * L + car.s;
  if (car.markT) {
    const mi = Math.floor((car.prog + L) / MARK);
    if (mi > car.lastMark && mi < car.markT.length) { for (let k = Math.max(0, car.lastMark + 1); k <= mi; k++) car.markT[k] = W.time; car.lastMark = mi; }
  }
}
function aiPitDecisionHook(W, car) { if (car.ai) aiPitDecision(car, W); else if (W.players && W.players.includes(car)) playerPitWall(W, car); }
function gapBetween(a, b) {                        // time a is behind b (b ahead), via shared distance markers
  const m = a.lastMark; if (m < 0 || !b.markT || m > b.lastMark) return NaN;
  return a.markT[m] - b.markT[m];
}
function overtakeDetection(W, car) {
  car.otActive = false; car.otPool = 0;
  if (W.session.type !== 'race' || car.lap + 1 < REGS.overtakeFromLap || W.sc || W.vsc || W.time < (W.otResumeT || 0)) { car.otArmed = false; return; }   // off under SC / VSC and for a lap after a Safety Car restart
  const ahead = W.order ? W.order[W.order.indexOf(car) - 1] : null;
  const g = W.role === 'guest' ? car.interval : ahead ? gapBetween(car, ahead) : NaN;
  const was = car.otArmed;
  car.otArmed = isFinite(g) && g < REGS.overtakeGapS && g > 0;
  if (car.local && car.otArmed && !was && W.onMessage) W.onMessage(car, 'OVERTAKE MODE ARMED');
}
function activateOvertake(car) {
  if (!car.otArmed || car.otActive) return false;
  car.otArmed = false; car.otActive = true; car.otPool = REGS.overtakeExtraMJ * 1e6; car.otUsedLap = true; return true;
}
function sessionBoardTimes(W) {
  const out = [];
  for (const e of W.entries) {
    if (e.human) { const c = W.cars.find(x => x.entry === e); if (c && isFinite(c.qualiTime ?? c.bestLap)) out.push(c.qualiTime ?? c.bestLap); }
    else if (W.session.type === 'quali' && W.aiQuali && isFinite(W.aiQuali[e.idx])) out.push(W.aiQuali[e.idx]);
  }
  return out;
}
function computeOrder(W) {
  const cars = W.cars.slice();
  if (W.session.type === 'race') {
    // laps completed first, then who crossed the line first: a lapped car taking the flag just after the leader stays
    // behind every lead-lap car (a finished car's place is frozen at the line it crossed)
    const L = W.T.L, out = c => c.retired && !c.finished, at = c => c.finished ? (c.finishLaps ?? c.lap) * L : c.prog;
    cars.sort((a, b) => {
      if (out(a) !== out(b)) return out(a) ? 1 : -1;
      if (a.finished && b.finished && at(a) === at(b)) return W.finishOrder.indexOf(a) - W.finishOrder.indexOf(b);
      return at(b) - at(a) || b.finished - a.finished;
    });
    const lead = cars[0];
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k]; c.pos = k + 1;
      if (k === 0) { c.gap = 0; c.interval = 0; continue; }
      const lapsDown = Math.floor((lead.prog - c.prog) / W.T.L);
      c.lapsDown = c.finished ? 0 : lapsDown;
      c.gap = gapBetween(c, lead); c.interval = gapBetween(c, cars[k - 1]);
    }
  } else {
    cars.sort((a, b) => (a.qualiTime ?? a.bestLap) - (b.qualiTime ?? b.bestLap));
    // position on the full timing board (simulated AI flying laps + every human's best lap); no lap yet -> no position
    const times = sessionBoardTimes(W);
    for (const c of cars) { const t = c.qualiTime ?? c.bestLap; c.pos = isFinite(t) ? 1 + times.filter(x => x < t).length : 0; }
    if (W.qk && W.session.type === 'quali') { const rows = qualiRows(W); for (const c of cars) { const k = rows.findIndex(r => r.entry === c.entry); c.pos = k >= 0 && isFinite(rows[k].time) ? k + 1 : 0; } }   // knockout: the board's order
  }
  W.order = cars;
}

// ---------------- qualifying: AI flying laps simulated with the same model ----------------
function simulateFlyingLap(W, car, cmp = 'S') {
  const T = W.T, sim = new AICar(car.team, car.driver, -1);
  if (W.autoWing != null) setWing(sim.spec, W.autoWing);
  sim.skill = car.skill; sim.fitTyres(cmp); sim.tyreT = Array(4).fill(COMPOUNDS[cmp].opt);
  sim.fuel = 8; sim.s = T.L - 700; sim.d = T.lineD[trackIdx(T, sim.s)]; sim.v = 70; sim.dTarget = sim.d;
  const fakeW = { T, cars: [sim], session: { type: 'quali' }, wearScale: 1, aiMul: W.aiMul, time: 0 };
  const dt = 1 / 60; let t = 0, start = -1, prev = sim.s;
  for (let n = 0; n < 60 * 400; n++) {
    aiTraffic(sim, fakeW, dt); aiStep(sim, dt, fakeW); t += dt;
    const moved = fwdDist(T, prev, sim.s), f = fwdDist(T, prev, 0.0001);
    if (f > 0 && f <= moved) { const tc = t - dt + dt * f / moved; if (start < 0) { start = tc; sim.harvLap = 0; } else return tc - start; }
    prev = sim.s;
  }
  return 999;
}
