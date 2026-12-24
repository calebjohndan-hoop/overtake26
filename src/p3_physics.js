// =====================================================================================
//  5. CAR ENTITIES — shared timing/strategy state, then the full-physics player car
// =====================================================================================
class CarBase {
  constructor(team, driver, idx) {
    this.team = team; this.driver = driver; this.idx = idx; this.spec = makeCarSpec(team);
    this.s = 0; this.d = 0; this.v = 0; this.prog = 0; this.lap = 0; this.cp = 0; this.sector = 0;
    this.lapStart = 0; this.secStart = 0; this.secTimes = [0, 0, 0]; this.bestSec = [Infinity, Infinity, Infinity];
    this.lastLap = 0; this.bestLap = Infinity; this.lapTimes = []; this.lapValid = true; this.timing = false;
    this.finished = false; this.finishTime = 0; this.retired = false; this.penalty = 0; this.tlWarn = 0;
    this.stops = 0; this.used = new Set(); this.compound = 'M'; this.tyreT = [70, 70, 70, 70]; this.tyreW = [0, 0, 0, 0]; this.tyreAge = 0;
    this.fuel = 10; this.soc = REGS.esCapacityMJ * 1e6; this.harvLap = 0; this.otArmed = false; this.otActive = false; this.otPool = 0; this.otUsedLap = false;
    this.aeroBlend = 0; this.aeroOpen = false; this.pitState = 0; this.pitTimer = 0; this.wantPit = false; this.nextCompound = 'M';
    this.towDrag = 1; this.wakeDF = 1; this.gap = 0; this.interval = 0; this.pos = 0; this.markT = null; this.lastMark = -1;
    this.pose = { x: 0, y: 0, h: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, spin: 0 }; this.prev = Object.assign({}, this.pose);
    this.rpm = 0; this.gear = 0; this.brkLight = 0;
  }
  get mass() { return this.spec.mass + this.fuel; }
  fitTyres(c) { this.compound = c; this.tyreW = [0, 0, 0, 0]; this.tyreT = [TYRE.blanketC, TYRE.blanketC, TYRE.blanketC, TYRE.blanketC]; this.tyreAge = 0; this.used.add(c); }
  avgWear() { return (this.tyreW[0] + this.tyreW[1] + this.tyreW[2] + this.tyreW[3]) / 4; }
  avgTemp() { return (this.tyreT[0] + this.tyreT[1] + this.tyreT[2] + this.tyreT[3]) / 4; }
  savePose() { Object.assign(this.prev, this.pose); }
}

const _tp2 = {};
class PlayerCar extends CarBase {
  constructor(team, driver, idx) {
    super(team, driver, idx);
    this.isPlayer = true;
    const sp = this.spec;
    this.WP = [[sp.a, sp.tf / 2], [sp.a, -sp.tf / 2], [-sp.b, sp.tr / 2], [-sp.b, -sp.tr / 2]];
    this.x = 0; this.y = 0; this.psi = 0; this.vx = 0; this.vy = 0; this.r = 0; this.w = [0, 0, 0];
    this.delta = 0; this.gear = 1; this.rpm = sp.idle; this.shiftT = 0; this.axF = 0; this.ayF = 0;
    this.Fz = [0, 0, 0, 0]; this.mu = [0, 0, 0, 0]; this.kap = [0, 0, 0, 0]; this.tanA = [0, 0, 0, 0]; this.sl = [0, 0, 0, 0];
    this.vl = [0, 0, 0, 0]; this.vt = [0, 0, 0, 0]; this.Vd = [4, 4, 4, 4]; this.surf = [0, 0, 0, 0]; this.Ps = [0, 0, 0, 0];
    this.brakeT = [350, 350, 300, 300]; this.tp = {}; this.ti = 0; this.ersMode = 1; this.deployW = 0; this.harvestW = 0;
    this.tcAct = 0; this.absAct = 0; this.kerb = 0; this.offTrack = false; this.wasOff = false; this.wallHit = 0;
    this.revT = 0; this.wAng = [0, 0, 0, 0]; this.gx = 0; this.gy = 0; this.auto = null;
    this.ctl = { thr: 0, brk: 0, delta: 0, tc: 1, abs: true, autoGear: true, aeroOpen: false, up: false, down: false };
  }
  placeAt(T, s, d, v) {
    sampleTrack(T, s, this.tp); sampleTrack(T, s, _tp2);   // tp too: the pose takes its height from it
    this.x = _tp2.x + _tp2.nx * d; this.y = _tp2.y + _tp2.ny * d; this.psi = Math.atan2(_tp2.ty, _tp2.tx);
    this.vx = v; this.vy = 0; this.r = 0; this.w = [v / this.spec.R, v / this.spec.R, v / this.spec.R];
    this.delta = 0; this.axF = 0; this.ayF = 0; this.ti = _tp2.i; this.s = ((s % T.L) + T.L) % T.L; this.d = d; this.v = Math.abs(v);
    if (v > 1) { let g = 1; while (g < 8 && v * this.spec.gears[g] / this.spec.R * 30 / Math.PI > 11500) g++; this.gear = g; } else this.gear = 1;
    this.updatePose(T); this.savePose();
  }
  updatePose(T) {
    const tp = this.tp.x !== undefined ? this.tp : sampleTrack(T, this.s, _tp2);
    const dpsi = _wrapA(this.psi - Math.atan2(tp.ty, tp.tx));
    const P = this.pose; P.x = this.x; P.y = this.y; P.h = tp.h - this.d * Math.tan(tp.bank || 0) - (this.tunH || 0) + (this.kerb ? Math.sin(performance.now() * 0.09) * 0.012 * this.kerb : 0);
    P.yaw = this.psi; P.pitch = Math.atan(tp.slope - (this.tunH ? this.tunSlope || 0 : 0)) * Math.cos(dpsi) + this.axF * 0.0002; P.roll = -Math.atan(tp.slope) * Math.sin(dpsi) + this.ayF * 0.0005 - (tp.bank || 0) * Math.cos(dpsi);
    P.steer = this.delta;
    for (let i = 0; i < 3; i++) this.wAng[i] = (this.wAng[i] || 0);
    P.spin = this.wAng[2];
  }

  // One fixed physics step. c = controls after driver aids (thr, brk, delta, tc, abs, autoGear, aeroOpen, up/down)
  step(h, T, c) {
    const sp = this.spec, m = this.mass, tp = this.tp;
    projectToTrack(T, this.x, this.y, this.ti, tp, false); this.ti = tp.i; this.s = tp.s; this.d = tp.d;
    const i0 = tp.i, thd = Math.atan2(tp.ty, tp.tx), dpsi = _wrapA(this.psi - thd);
    const vx = this.vx, vy = this.vy, r = this.r, speed = Math.hypot(vx, vy);
    this.v = speed;

    // ---------------- active aero (Corner <-> Straight mode) ----------------
    // braking or leaving the zone closes the wing at once; a lift or steering input must last 0.15 s to close it, and it
    // waits 0.3 s after any change before reopening, so it never flutters open-shut-open on a brief lift
    const can = c.aeroOpen && T.aero[i0] === 1 && vx > 30, ok = can && c.brk < 0.05 && Math.abs(this.delta) < 0.05 && c.thr > 0.6;
    this.aeroSince = (this.aeroSince ?? 9) + h;
    if (!can || c.brk >= 0.05) { if (this.aeroOpen) this.aeroSince = 0; this.aeroOpen = false; this.aeroT = 0; }
    else if (this.aeroOpen) { this.aeroT = ok ? 0 : (this.aeroT || 0) + h; if (this.aeroT > 0.15) { this.aeroOpen = false; this.aeroT = 0; this.aeroSince = 0; } }
    else if (ok && this.aeroSince > 0.3) { this.aeroOpen = true; this.aeroSince = 0; }
    const want = this.aeroOpen;
    const mv = h / REGS.aero.moveTime;
    this.aeroBlend = clamp(this.aeroBlend + clamp((want ? 1 : 0) - this.aeroBlend, -mv * 1.6, mv), 0, 1);
    const ab = this.aeroBlend;
    const dmg = this.damage || 0, ClA = lerp(sp.ClA_c, sp.ClA_s, ab) * this.wakeDF * (1 - 0.16 * dmg), CdA = lerp(sp.CdA_c, sp.CdA_s, ab) * this.towDrag;
    const DF = 0.5 * RHO * vx * vx * ClA, drag = 0.5 * RHO * vx * Math.abs(vx) * CdA;

    // ---------------- vertical loads: weight + aero + load transfer + crest/compression ----------------
    // banking: part of the cornering load presses the car into the surface, gravity pulls it toward the inside
    const bk = tp.bank || 0, W = m * clamp(GRAV * Math.cos(bk) + vx * vx * tp.vcurv + (bk ? Math.max(0, this.ayF * Math.sign(bk)) * Math.sin(Math.abs(bk)) : 0), 2, 26);
    const lonT = m * this.axF * sp.h / sp.L;
    const latF = m * this.ayF * sp.h * sp.rollF / sp.tf, latR = m * this.ayF * sp.h * (1 - sp.rollF) / sp.tr;
    const bal = sp.bal - 0.07 * dmg;                       // a damaged front wing loses front load first -> understeer
    const Fzf = (W * sp.b / sp.L + DF * bal - lonT) * 0.5, Fzr = (W * sp.a / sp.L + DF * (1 - bal) + lonT) * 0.5;
    const Fz = this.Fz;
    Fz[0] = Math.max(80, Fzf - latF); Fz[1] = Math.max(80, Fzf + latF); Fz[2] = Math.max(80, Fzr - latR); Fz[3] = Math.max(80, Fzr + latR);

    // ---------------- surface under each wheel; track limits ----------------
    const cd = Math.cos(dpsi), sd = Math.sin(dpsi), WP = this.WP;
    let kerb = 0, onTrack = 0, offDrag = 0, inLimits = 0;
    const cmp = COMPOUNDS[this.compound];
    for (let i = 0; i < 4; i++) {
      const di = this.d + WP[i][0] * sd + WP[i][1] * cd;
      let sf = SURF.ASPHALT;
      if (this.pitState) { onTrack++; inLimits++; }                          // the pit lane is asphalt all over
      else if (di > T.wl[i0]) sf = (di - T.wl[i0] < 1.4 && T.kerbL[i0]) ? SURF.KERB : T.surfL[i0];
      else if (di < -T.wr[i0]) sf = (-di - T.wr[i0] < 1.4 && T.kerbR[i0]) ? SURF.KERB : T.surfR[i0];
      else onTrack++;
      if (!this.pitState && di <= T.wl[i0] + 0.25 && di >= -T.wr[i0] - 0.25) inLimits++;      // a tyre still touching the white line is on track
      this.surf[i] = sf; if (sf === SURF.KERB) kerb++;
      offDrag += SURF_DRAG[sf];
      this.mu[i] = TYRE.mu0 * cmpMu(cmp) * tyreTempGrip(this.tyreT[i], cmp) * tyreWearGrip(this.tyreW[i]) * loadSensMu(Fz[i]) * SURF_MU[sf] * T.grip * (sf === SURF.KERB ? 1 - 0.35 * TRACK_WET : sf === SURF.GRASS ? 1 - 0.4 * TRACK_WET : 1);
      if (this.flat && this.flat[i]) this.mu[i] *= 0.32;                 // puncture: the carcass is on the rim
      if (this.susp && this.susp.wheel === i) this.mu[i] *= 0.82;          // bent suspension: wrong camber and toe on that corner
    }
    this.kerb = kerb; this.offTrack = inLimits === 0;

    // ---------------- steering & wheel kinematics ----------------
    this.delta += clamp(c.delta - this.delta, -2.6 * h, 2.6 * h);
    const cdl = Math.cos(this.delta), sdl = Math.sin(this.delta);
    for (let i = 0; i < 4; i++) {
      const vxw = vx - r * WP[i][1], vyw = vy + r * WP[i][0];
      if (i < 2) { this.vl[i] = vxw * cdl + vyw * sdl; this.vt[i] = -vxw * sdl + vyw * cdl; }
      else { this.vl[i] = vxw; this.vt[i] = vyw; }
      this.Vd[i] = Math.max(Math.abs(this.vl[i]), 4);
      this.tanA[i] = clamp(this.vt[i] / this.Vd[i], -3, 3);
    }

    // ---------------- gearbox ----------------
    if (this.shiftT > 0) this.shiftT -= h;
    let ratio = this.gear === 0 ? 0 : sp.gears[Math.abs(this.gear)];
    const wEW = Math.abs(this.w[2]) * ratio, idleW = sp.idle * Math.PI / 30;
    if (this.gear >= 1 && this.shiftT <= 0) {
      const rpmNow = wEW * 30 / Math.PI;
      if (c.autoGear) {
        if (rpmNow > sp.upshift && this.gear < 8) { this.gear++; this.shiftT = 0.045; }
        else if (this.gear > 1 && rpmNow * sp.gears[this.gear - 1] / ratio < sp.upshift - 650 && rpmNow < 9300) { this.gear--; this.shiftT = 0.045; }
      } else {
        if (c.up && this.gear < 8) { this.gear++; this.shiftT = 0.045; }
        if (c.down && this.gear > 1 && rpmNow * sp.gears[this.gear - 1] / ratio < sp.revLimit) { this.gear--; this.shiftT = 0.045; }
      }
      ratio = sp.gears[this.gear];
    }
    c.up = c.down = false;

    // ---------------- engine, clutch, MGU-K ----------------
    let thr = this.fuel > 0 ? c.thr : 0;
    const clutchW = (5200 + 4800 * thr) * Math.PI / 30;
    let engW, locked = true;
    if (this.gear === 0) { engW = idleW + thr * 700; locked = false; }
    else if (wEW < (thr > 0.05 ? clutchW : idleW)) { engW = thr > 0.05 ? clutchW : idleW; locked = false; }
    else engW = Math.abs(this.w[2]) * sp.gears[Math.abs(this.gear)];
    const rpm = engW * 30 / Math.PI;
    this.rpm += (rpm - this.rpm) * 0.35;
    let Tice = thr > 0 && rpm < sp.revLimit ? Math.min(interp(ENGINE_CURVE, rpm), sp.iceW / Math.max(engW, 60)) * thr : 0;
    if (this.shiftT > 0.02) Tice *= 0.25;
    const Teb = (thr < 0.05 && locked) ? -(8 + rpm * 0.0022) : 0;
    const vk = Math.abs(vx) * 3.6, mode = ERS_MODES[this.ersMode];
    let Pdep = 0, Pclip = 0;
    if (this.gear >= 1 && locked && thr > 0.92 && rpm > 6000 && (this.soc > 1000 || this.otPool > 0))
      Pdep = kTaperKW(vk, this.otActive) * 1000 * (this.otActive ? 1 : deployFrac(mode, vk) * ersSocScale(this.ersMode, this.soc));
    const harvRoom = (REGS.harvestPerLapMJ + (this.otUsedLap ? REGS.overtakeExtraMJ : 0)) * 1e6 - this.harvLap;
    const canHarv = harvRoom > 0 && this.soc < REGS.esCapacityMJ * 1e6;
    if (canHarv && this.gear >= 1 && locked) {
      if (thr > 0.92 && vk > ersClipAbove(this.ersMode, this.soc) && !this.otActive) Pclip = ersClipKW(this.ersMode, this.soc) * 1000;  // "super-clipping"
      else if (thr < 0.05 && c.brk < 0.05 && vk > 60) Pclip = 110e3;                            // lift-off regen
    }
    const Tcrank = Tice + Teb + (locked ? (Pdep - Pclip) / Math.max(engW, 100) : 0);
    let Tdrive = this.gear === 0 ? 0 : Tcrank * ratio * sp.eta * (this.gear < 0 ? -1 : 1);

    // ---------------- traction control (caps drive torque at the target slip) ----------------
    this.tcAct = 0;
    if (c.tc > 0 && Tdrive > 0) {
      // target combined slip just inside the friction circle -> keeps lateral grip for the corner
      const sMax = c.tc === 2 ? 0.80 : 0.95, fr = c.tc === 2 ? 0.97 : 0.99;
      let cap = 0;
      for (let i = 2; i < 4; i++) {
        const sy = Math.abs(this.tanA[i]) / TYRE.tanAPeak, sx = Math.sqrt(Math.max(0.0025, sMax * sMax - sy * sy));
        tyreForce(sx * TYRE.kPeak, this.tanA[i], Fz[i], this.mu[i], _tf); cap += Math.max(0, _tf.fx);
      }
      cap *= sp.R * fr;
      if (Tdrive > cap) { const f = cap / Tdrive; this.tcAct = 1 - f; Tdrive = cap; Tice *= f; Pdep *= f; }
    }

    // ---------------- brakes (by-wire rear with regen blending), ABS ----------------
    const bT = this.bT || (this.bT = [0, 0, 0, 0]);
    let Preg = 0; this.absAct = 0;
    if (c.brk > 0.002) {
      const p = Math.pow(c.brk, 1.25), Tmax = 2 * (sp.brakeTF + sp.brakeTR) * 1.15;
      const bb = this.bb ?? sp.brakeBias;                     // driver-set brake bias (front share)
      for (let i = 0; i < 4; i++) bT[i] = Tmax * (i < 2 ? bb : 1 - bb) * 0.5 * p * brakeDiscMu(this.brakeT[i]);
      // regen first on the rear axle (MGU-K, 350 kW max)
      const wr = Math.abs(this.w[2]);
      if (canHarv && this.gear >= 1 && wr > 5) {
        const Treg = Math.min(bT[2] + bT[3], 350e3 / wr * 0.95);
        Preg = Treg * wr; const k = 1 - Treg / (bT[2] + bT[3] + 1e-6);
        this.bTreg = Treg; bT[2] *= k; bT[3] *= k; bT[2] += Treg * 0.5; bT[3] += Treg * 0.5;   // total axle torque unchanged
      } else this.bTreg = 0;
      if (c.abs) for (let i = 0; i < 4; i++) {
        const sy = Math.abs(this.tanA[i]) / TYRE.tanAPeak, sx = Math.sqrt(Math.max(0.0025, 0.92 * 0.92 - sy * sy));
        tyreForce(-sx * TYRE.kPeak, this.tanA[i], Fz[i], this.mu[i], _tf);
        let cap = Math.abs(_tf.fx) * sp.R * 0.985;
        if (i >= 2 && Tdrive < 0) cap = Math.max(0, cap + Tdrive * 0.5);          // engine braking shares the rear budget
        if (bT[i] > cap) { this.absAct = Math.max(this.absAct, 1 - cap / bT[i]); bT[i] = cap; }
        if (this.bTreg) Preg = Math.min(Preg, (bT[2] + bT[3]) * Math.abs(this.w[2]));
      }
    } else { bT[0] = bT[1] = bT[2] = bT[3] = 0; this.bTreg = 0; }

    // ---------------- wheel spin dynamics (semi-implicit about the tyre slope) ----------------
    const R = sp.R, eps = 0.002;
    for (let i = 0; i < 2; i++) {
      const V = this.Vd[i], w0 = this.w[i], k0 = (w0 * R - this.vl[i]) / V;
      tyreForce(k0, this.tanA[i], Fz[i], this.mu[i], _tf); const f0 = _tf.fx;
      tyreForce(k0 + eps, this.tanA[i], Fz[i], this.mu[i], _tf); const dF = Math.max(0, (_tf.fx - f0) / eps);
      const den = sp.Iw + h * R * R * dF / V, wf = w0 + h * (-R * f0) / den, dB = h * bT[i] / den;
      this.w[i] = Math.abs(wf) <= dB ? 0 : wf - Math.sign(wf) * dB;
    }
    {
      const V2 = this.Vd[2], V3 = this.Vd[3], w0 = this.w[2];
      const k2 = (w0 * R - this.vl[2]) / V2, k3 = (w0 * R - this.vl[3]) / V3;
      tyreForce(k2, this.tanA[2], Fz[2], this.mu[2], _tf); const f2 = _tf.fx;
      tyreForce(k2 + eps, this.tanA[2], Fz[2], this.mu[2], _tf); const d2 = Math.max(0, (_tf.fx - f2) / eps);
      tyreForce(k3, this.tanA[3], Fz[3], this.mu[3], _tf); const f3 = _tf.fx;
      tyreForce(k3 + eps, this.tanA[3], Fz[3], this.mu[3], _tf); const d3 = Math.max(0, (_tf.fx - f3) / eps);
      const Ieff = sp.Ir + (locked ? sp.Ie * ratio * ratio : 0);
      const den = Ieff + h * R * R * (d2 / V2 + d3 / V3);
      const wf = w0 + h * (Tdrive - R * (f2 + f3)) / den, dB = h * (bT[2] + bT[3]) / den;
      this.w[2] = Math.abs(wf) <= dB ? 0 : wf - Math.sign(wf) * dB;
    }

    // ---------------- tyre forces -> chassis ----------------
    let Fx = 0, Fy = 0, Mz = 0;
    for (let i = 0; i < 4; i++) {
      const wi = this.w[i < 2 ? i : 2], V = this.Vd[i], kap = clamp((wi * R - this.vl[i]) / V, -1.5, 3);
      tyreForce(kap, this.tanA[i], Fz[i], this.mu[i], _tf);
      this.kap[i] = kap; this.sl[i] = _tf.s;
      let bx, by;
      if (i < 2) { bx = _tf.fx * cdl - _tf.fy * sdl; by = _tf.fx * sdl + _tf.fy * cdl; } else { bx = _tf.fx; by = _tf.fy; }
      Fx += bx; Fy += by; Mz += WP[i][0] * by - WP[i][1] * bx;
      this.Ps[i] = Math.abs(_tf.fx * (wi * R - this.vl[i])) + Math.abs(_tf.fy * this.vt[i]);   // sliding power
      this.wAng[i] += wi * h;
    }
    Fx -= drag + sp.crr * (W + DF) * Math.tanh(vx * 2);
    if (this.flat) Fx -= (this.flat[0] + this.flat[1] + this.flat[2] + this.flat[3]) * 1100 * Math.tanh(vx * 0.5);   // a flat tyre drags like a brake
    Fx -= m * GRAV * tp.slope * cd; Fy += m * GRAV * tp.slope * sd;
    if (bk) { const Fb = m * GRAV * Math.sin(bk); Fx += Fb * sd; Fy += Fb * cd; }      // car y = left; bk > 0 = left edge low: gravity pulls left
    if (offDrag > 0 && speed > 0.2) { const f = offDrag * 0.25 * m * GRAV * Math.tanh(speed / 3); Fx -= f * vx / speed; Fy -= f * vy / speed; }

    const ax = Fx / m, ay = Fy / m;
    this.vx += (ax + r * vy) * h;
    this.vy += (ay - r * vx) * h;
    this.r += Mz / sp.Iz * h;
    if (speed < 1.2 && thr < 0.05 && Math.abs(Tdrive) < 1) { this.vy *= 0.92; this.r *= 0.92; if (c.brk > 0.05) { this.vx *= 0.9; } }
    this.psi += this.r * h;
    const cps = Math.cos(this.psi), sps = Math.sin(this.psi);
    this.x += (this.vx * cps - this.vy * sps) * h; this.y += (this.vx * sps + this.vy * cps) * h;
    const kf = 1 - Math.exp(-h / 0.04);
    this.axF += (ax - this.axF) * kf; this.ayF += (ay - this.ayF) * kf;
    this.gx = ax / GRAV; this.gy = ay / GRAV;

    // ---------------- thermal: tyres & brakes; wear ----------------
    const vabs = Math.abs(vx), ws = this.wearScale || 1;
    for (let i = 0; i < 4; i++) {
      const vli = Math.abs(this.vl[i]);
      const heat = TYRE.kSlide * this.Ps[i] * cmp.heat + TYRE.kRoll * Fz[i] * vli * cmp.heat;
      const cool = (TYRE.coolH0 + TYRE.coolH1 * vli) * (1 + 2.2 * TRACK_WET) * (this.tyreT[i] - (T_TRACK - 14 * TRACK_WET));
      this.tyreT[i] += h * (heat - cool) / TYRE.heatC;
      const over = Math.max(0, this.tyreT[i] - (cmp.opt + cmp.win));
      this.tyreW[i] = Math.min(1, this.tyreW[i] + h * cmp.wear * ws * (TYRE.wearSlide * this.Ps[i] + TYRE.wearRoll * Fz[i] * vli) * (1 + over * 0.04));
      const wi = Math.abs(this.w[i < 2 ? i : 2]), Pb = (i < 2 ? bT[i] : Math.max(0, bT[i] - (this.bTreg || 0) * 0.5)) * wi;
      this.brakeT[i] += h * (0.92 * Pb - (8 + 0.45 * vabs) * (this.brakeT[i] - T_AIR)) / 2200;
    }

    // ---------------- energy store, Overtake pool, fuel ----------------
    if (Pdep > 0) {
      let E = Pdep * h / 0.95;
      if (this.otActive && this.otPool > 0) { const t = Math.min(this.otPool, E); this.otPool -= t; E -= t; }
      this.soc = Math.max(0, this.soc - E);
    }
    const Ph = Pclip + Preg;
    if (Ph > 0) { this.soc = Math.min(REGS.esCapacityMJ * 1e6, this.soc + Ph * h * 0.9); this.harvLap += Ph * h; }
    this.deployW = Pdep; this.harvestW = Ph;
    this.fuel = Math.max(0, this.fuel - h * (Math.max(0, Tice) * engW / (ETA_ICE * LHV) + 0.00025));
    this.brkLight = c.brk > 0.05 ? 1 : 0;
  }
}

// Driver aids & input shaping -> physical controls
function playerControls(car, raw, A, h) {
  const c = car.ctl, sp = car.spec, speed = car.v;
  let thr = raw.thr, brk = raw.brk;
  // reverse gear: hold brake while stopped
  if (car.gear >= 1 && speed < 0.6 && brk > 0.5 && thr < 0.05) { car.revT += h; if (car.revT > 0.6) { car.gear = -1; car.revT = 0; } } else if (car.gear >= 1) car.revT = 0;
  if (car.gear === -1) { if (thr > 0.1 && car.vx > -0.8) { car.gear = 1; } else { const t = brk; brk = thr; thr = t; } }
  c.thr = thr; c.brk = brk;
  let delta;
  if (A.steer) {
    // Steering assist = yaw-rate controller. The stick requests a share of the maximum yaw rate the tyres can
    // sustain at this speed; front slip is commanded from feed-forward + yaw-error feedback, which produces
    // automatic countersteer when the rear lets go and stops the driver over-rotating the car.
    const Vx = Math.max(Math.abs(car.vx), 3), cmp = COMPOUNDS[car.compound];
    const betaF = Math.atan2(car.vy + sp.a * car.r, Vx) * Math.sign(car.vx || 1);
    const aPk = Math.atan(TYRE.tanAPeak) * 0.97;
    const amax = TYRE.mu0 * cmpMu(cmp) * 0.9 * (GRAV + 0.5 * RHO * Vx * Vx * sp.ClA_c / car.mass);
    const rMax = amax / Vx, rDes = raw.steer * rMax * 0.92;
    const frac = clamp(raw.steer * 0.9 + 1.6 * (rDes - car.r) * Vx / amax, -1, 1);
    const w = smooth01((speed - 3) / 10);
    delta = lerp(raw.steer * sp.lock, betaF + frac * aPk, w);
  } else {
    delta = raw.steer * sp.lock / (1 + Math.pow(speed / 32, 2) * 1.1);
  }
  if (raw.delta !== undefined) delta = raw.delta;           // autopilot provides a road-wheel angle directly
  if (car.suspPull && speed > 3) delta += car.suspPull;     // bent suspension pulls the car to one side
  c.delta = clamp(delta, -sp.lock, sp.lock);
  c.tc = A.tc; c.abs = A.abs; c.autoGear = A.autoGear;
  c.aeroOpen = A.autoAero ? true : raw.aeroLatch;
  if (raw.up) c.up = true; if (raw.down) c.down = true;
  return c;
}

// Autopilot for the full-physics car (demo mode; also used to validate the physics against the AI model).
// Lateral: pure-pursuit curvature -> lateral-force command through the steering assist (which countersteers).
// Longitudinal: the AI braking-point planner, finishing the braking before turn-in.
const _ap = {};
function autopilot(car, T, world) {
  const sp = car.spec, v = Math.max(car.vx, 2);
  // traffic awareness: pick a passing side and hold station behind a blocker
  let follow = Infinity, liftK = 1;                              // liftK: fraction of the planned corner speed (never compounds)
  if (world && world.cars && world.cars.length > 1) {
    let blk = null, bg = 1e9; const cands = [];
    const i = trackIdx(T, car.s), line = T.lineD[i];
    // no side-by-side moves into a corner: within braking distance of the next apex, fall back onto the line
    const ap = T.apex.length ? T.apex[T.nextApex[i]] : i, toApex = ((ap - i + T.N) % T.N) * T.ds;
    const cornerNear = toApex < 90 + car.v * car.v / 40 || Math.abs(T.lk[i]) > 1 / 300;
    for (const o of world.cars) {
      if (o === car || o.retired || o.pitState || o.hidden) continue;
      const ds = fwdDist(T, car.s, o.s);
      const tReach = car.v - o.v > 0.5 ? Math.min(2, ds / (car.v - o.v)) : 0, ddPred = o.d - car.d + ((o.dRate || 0) - (car.dRate || 0)) * tReach;
      // anything within 3 m sideways (now or by the time we reach it) is "ahead": follow it, don't squeeze past;
      // going into a corner, anything within 4.5 m: half alongside at the turn-in the lines meet at the apex
      const crossing = tReach > 0 && Math.sign(ddPred) !== Math.sign(o.d - car.d) && Math.abs(o.d - car.d) < 9;   // lines cross before we get there
      if (ds < 90 && (Math.abs(o.d - (car.d + (car.apOffset || 0) * 0.5)) < 3.0 || Math.abs(o.d - car.d) < 2.6 || (ds < 70 && (Math.abs(ddPred) < 3.0 && Math.abs(o.d - car.d) < 5 || crossing)) || world.sc || (cornerNear && ds < 40 && Math.abs(o.d - car.d) < 4.5))) { cands.push([o, ds]); if (ds < bg) { blk = o; bg = ds; } }
    }
    if (world.scCar && !world.scCar.gone) { const ds = fwdDist(T, car.s, world.scCar.s); if (ds < 150) { cands.push([world.scCar, ds]); if (ds < bg) { blk = world.scCar; bg = ds; } } }
    car.apGap = bg;                                            // nearest car (or Safety Car) ahead in our lane
    if (blk && !cornerNear && !world.sc) {
      const roomL = T.wl[i] - 1.2 - (blk.d + 3.3), roomR = (blk.d - 3.3) + T.wr[i] - 1.2;
      if (!car.apSide || car.apSideT <= 0) { car.apSide = roomL > roomR ? 1 : -1; car.apSideT = 4; }
      const room = car.apSide > 0 ? roomL : roomR;
      const tgtD = blk.d + car.apSide * 3.3;                                                     // pass with a clear car-width of air...
      const mirror = world.cars.some(o => {                                                      // ...and only if nobody is coming up on that side
        if (o === car || o === blk || o.retired || o.pitState || o.hidden) return false;
        const back = fwdDist(T, o.s, car.s), side = (o.d - car.d) * car.apSide;
        return back < 35 && o.v > car.v - 1 && side > 0.5 && side < Math.abs(tgtD - car.d) + 2.5;
      });
      if (room > 0 && !mirror) car.apOffset = clamp(tgtD - line, -8, 8);
    } else if (cornerNear) car.apOffset = (car.apOffset || 0) * 0.985;
    for (const [b, bd] of cands) {                             // every car ahead in (or coming into) our lane limits our speed, not just the nearest
      const gap = bd - 5.4, want = 6 + (cornerNear ? car.v * 0.15 : 0); let f = Infinity;   // into a braking zone drop back: the AI ahead can out-brake us mid-turn
      if (gap < want + car.v * 0.25) f = b.v + (gap - want) * 0.8;   // a proper gap: the car ahead can stop suddenly
      if (car.v > b.v) {                                     // keep a braking distance to the car ahead
        const dec = 0.75 * pmDecel(car.v, TYRE.mu0 * cmpMu(COMPOUNDS[car.compound]) * AI_MU_CAL * (T.grip || 1), car.mass, sp.ClA_c, sp.CdA_c);
        const aB = Math.max(dec, -(b.accEst || 0));                // the car ahead may already be braking harder than we would
        f = Math.min(f, Math.sqrt(Math.max(0, b.v * b.v * (dec / aB) + 2 * dec * Math.max(0, gap - 6))));
      }
      if ((b.brkLight || b.brk > 0.5) && gap < 8 + car.v * 0.75) f = Math.min(f, Math.max(0, b.v - 1 + gap * 0.15));   // brake lights ahead
      follow = Math.min(follow, f);
    }
    if (blk) {
    } else car.apOffset = (car.apOffset || 0) * 0.98;
    car.apSideT = (car.apSideT || 0) - 1 / SIM_HZ;
  }
  // blue flags: a car about to lap us is close behind -> move off the racing line and ease off so it can go by
  let blue = false;
  if (world && world.cars && world.session && world.session.type === 'race' && world.session.state === 'race' && !car.pitState) {
    for (const o of world.cars) {
      if (o === car || o.retired || o.pitState || o.finished || o.hidden) continue;
      if (o.prog - car.prog > T.L * 0.5 && fwdDist(T, o.s, car.s) < Math.max(40, o.v * 1.5)) { blue = true; break; }
    }
  }
  car.apBlue = clamp((car.apBlue || 0) + (blue ? 1 : -1) / SIM_HZ, 0, 1);   // ~1 s to move across, ~1 s back
  const look = 8 + v * 0.40;
  sampleTrack(T, car.s + look, _ap);
  const ai = _ap.i, off = lerp(car.apOffset || 0, _ap.lineD > 0 ? -3.5 : 3.5, car.apBlue);
  let dT = clamp(_ap.lineD + off, -T.wr[ai] + 1.15, T.wl[ai] - 1.15);   // never aim past the white lines
  if (car.pitRequest && !car.pitState && T.pit) {                     // called in: ease across to the pit-entry side, inside the white line
    const toE = fwdDist(T, car.s, T.pit.sEntry);
    if (toE < 340) dT = lerp(dT, T.pit.sign * ((T.pit.sign > 0 ? T.wl[ai] : T.wr[ai]) - 2.1), smooth01((340 - toE) / 220));
  }
  if (world && world.cars) {                                  // side by side: never steer into a car alongside; no room -> lift
    let lo = -T.wr[ai] + 1.15, hi = T.wl[ai] - 1.15; const lo0 = lo, hi0 = hi;   // the lifts below are for cars; the track edges alone are not a reason to lift
    for (const o of world.cars) {
      if (o === car || o.retired || o.pitState || o.hidden) continue;
      const ds = fwdDist(T, car.s, o.s), sd = ds < T.L / 2 ? ds : ds - T.L, dd = o.d - car.d;
      if (sd > -10 && sd < 16 && Math.abs(dd) < 6) car.apNearT = 1.5;                          // racing wheel to wheel or right behind: leave a margin
      const latClose = Math.max(0, Math.sign(dd) * ((car.dRate || 0) - (o.dRate || 0)));   // closing on it sideways: look ~0.9 s ahead
      const mirror = sd < -9 && sd > -35 && o.v > car.v + 2 && Math.abs(dd) < 4.5 + latClose * 0.9;   // mirrors: a faster car closing from behind owns its lane
      const closingO = car.v - o.v, soon = sd > 9 && closingO > 1 && sd < 9 + closingO * 1.3 && Math.abs(dd) > 1.4 && Math.abs(dd) < 6.5;   // we'll be alongside it within ~1.3 s: keep our side, don't let the line sweep across it
      if (!mirror && !soon && (Math.abs(sd) > 9 || Math.abs(dd) > 3.4 + latClose * 0.9)) continue;
      const yawRel = Math.abs(Math.sin(car.psi - Math.atan2(_ap.ty, _ap.tx))), gapW = 2.7 + 2.2 * yawRel + Math.min(0.8, Math.abs(T.kappa[ai]) * 120);   // angled car / corner: more room
      if (dd > 0) hi = Math.min(hi, o.d - gapW); else lo = Math.max(lo, o.d + gapW);
      if (sd > -2.5 && Math.abs(dd) < 2.5) follow = Math.min(follow, Math.max(0, o.v - 1.5));
      if (sd > -3 && latClose > 2 && Math.abs(dd) < 2.6 + latClose * 0.6) follow = Math.min(follow, Math.max(0, o.v - 2));   // our line goes through it: drop in behind
      const conv = Math.sign(dd) * ((car.dRate || 0) - (o.dRate || 0));                     // closing sideways on a car alongside -> lift, tighten the line
      if (Math.abs(sd) < 6.5 && Math.abs(dd) < 3.8 && conv > 1.2) liftK = Math.min(liftK, Math.abs(dd) < 2.9 ? 0.86 : 0.94);
    }
    const dFree = dT;
    dT = lo <= hi ? clamp(dT, lo, hi) : clamp(car.d, -T.wr[ai] + 1.15, T.wl[ai] - 1.15);
    const dPred = car.d + (car.dRate || 0) * 0.8;                                               // where our sideways momentum takes us in ~0.8 s
    if (lo <= hi && hi < hi0 && dPred > hi + 0.1) { dT = Math.min(dT, hi - (dPred - hi)); liftK = Math.min(liftK, 0.8); }
    if (lo <= hi && lo > lo0 && dPred < lo - 0.1) { dT = Math.max(dT, lo + (lo - dPred)); liftK = Math.min(liftK, 0.8); }
    if ((hi < hi0 || lo > lo0) && Math.abs(dT - dFree) > 0.4) liftK = Math.min(liftK, Math.abs(dT - dFree) > 1.5 ? 0.9 : 0.95);   // held off our line by a car: lift so we can hold the tighter line
  }
  if (car.retiring) dT = car.retiring > 0 ? T.wl[ai] + 1.5 : -(T.wr[ai] + 1.5);   // retired at speed: off the racing line, past the white line
  const tx = _ap.x + _ap.nx * dT, ty = _ap.y + _ap.ny * dT;
  const dx = tx - car.x, dy = ty - car.y, c = Math.cos(car.psi), s = Math.sin(car.psi);
  const lx = dx * c + dy * s, ly = -dx * s + dy * c, ld2 = Math.max(1, lx * lx + ly * ly);
  const kcmd = 2 * ly / ld2;
  const cmp = COMPOUNDS[car.compound];
  const muEst = (T.grip || 1) * TYRE.mu0 * cmpMu(cmp) * AI_MU_CAL * tyreWearGrip(car.avgWear()) * Math.min(1, tyreTempGrip(car.avgTemp(), cmp));
  const amax = muEst * (GRAV + 0.5 * RHO * v * v * sp.ClA_c / car.mass);
  let u = v * v * kcmd / amax + 0.3 * (kcmd * v - car.r) * v / amax;
  const w = smooth01((car.v - 3) / 10);
  const steer = clamp(lerp(Math.atan(sp.L * kcmd) / sp.lock, u, w), -1, 1);
  const offLine = Math.min(0.12, 0.03 * Math.abs(car.apOffset || 0));            // off the racing line = tighter arc = slower
  let vcMin = 0; { const i0 = trackIdx(T, car.s); for (let k = 0; k < 90; k += 3) vcMin = Math.min(vcMin, T.vcurv[(i0 + k) % T.N]); }
  const crest = clamp(1 + car.v * car.v * vcMin / GRAV * 0.9, 0.72, 1);         // crests unload the car: brake earlier
  // corner-by-corner learning: where the car ran wide or touched a wall, take that corner a little slower next time
  if (!car.apLearn || car.apLearn.length !== T.apex.length) car.apLearn = Float32Array.from(T.apex, ai => Math.abs(T.lk[ai]) > 1 / 50 ? 0.96 : Math.abs(T.lk[ai]) > 1 / 90 ? 0.99 : 1);   // start a touch cautious in tight corners (tested clean on all 24 circuits)
  if (T.apex.length) {
    const i = trackIdx(T, car.s), k = T.nextApex[i], prevK = (k - 1 + T.apex.length) % T.apex.length;
    const sincePrev = ((i - T.apex[prevK] + T.N) % T.N) * T.ds;
    const ranWide = (car.wallHit > 2 && car.wallHit !== car.apWall) || (car.offTrack && !car.apWasOff);
    if (ranWide) { const ak = sincePrev < 120 ? prevK : k; car.apLearn[ak] = Math.max(0.78, car.apLearn[ak] * 0.95); }
    car.apWall = car.wallHit; car.apWasOff = car.offTrack;
  }
  car.apNearT = Math.max(0, (car.apNearT || 0) - 1 / SIM_HZ);                    // clear air: use 98% of the grip; in traffic 95%
  const tgt = aiSpeedPlan(T, car.s, car.v, muEst * (car.apMargin || ((car.apNearT || 0) > 0 ? 0.95 : 0.98) - 0.16 * TRACK_WET) * (1 - offLine) * crest, sp, car.mass, -(12 + 0.22 * car.v), null, car.apLearn);
  let thr = 0, brk = 0;
  const vHere = Math.min(tgt.vHere * liftK * (1 - 0.03 * (car.apBlue || 0)), follow, world && world.vsc ? vscSpeed(world, trackIdx(T, car.s)) : 1e9, world && world.sc && world.sc.state !== 'gone' ? (car.apGap < 60 ? scSpeed(world, trackIdx(T, car.s)) * 1.1 : tgt.vHere * 0.93) : 1e9);
  if (tgt.brake) brk = 1;
  else if (car.v > vHere + 0.5) { brk = clamp((car.v - vHere) * 0.25, 0, car.v - vHere > 4 ? 1 : 0.6); }   // well over the safe speed: full braking
  else thr = clamp((vHere - car.v) * 0.5 + 0.5 - Math.max(0, Math.abs(u) - 0.85) * 2, 0, 1);
  if (car.apBlue > 0 && !tgt.brake && tgt.vHere > car.v * 1.03) thr = Math.min(thr, 1 - 0.65 * car.apBlue);   // blue flag on a flat-out stretch (straight or fast curve): ease right off so the leader can go by
  {                                                          // running out of road on the exit: ease off instead of hitting the wall
    const ii = trackIdx(T, car.s), room = (car.d > 0 ? T.wl[ii] : T.wr[ii]) - Math.abs(car.d), drift = Math.sign(car.d) * (car.d - (car.apPrevD ?? car.d));
    car.apPrevD = car.d;
    if (drift > 0 && room < 1.6) thr *= clamp(room / 1.6, 0.2, 1);
  }
  {                                                          // spun round (a hit, a mistake): stop, turn round on full lock, then rejoin
    const ii = trackIdx(T, car.s), he = Math.atan2(Math.sin(car.psi - Math.atan2(T.ty[ii], T.tx[ii])), Math.cos(car.psi - Math.atan2(T.ty[ii], T.tx[ii])));
    if (Math.abs(he) > 1.75) car.apRecover = true; else if (Math.abs(he) < 0.45) car.apRecover = false;
    if (car.apRecover) {
      const turn = -Math.sign(he) || 1;
      if (car.vx > 4.5) return { thr: 0, brk: 1, steer: turn, aeroLatch: true };              // still sliding the wrong way: scrub the speed off first
      return { thr: 0.32, brk: 0, steer: turn, aeroLatch: true };                             // walking pace on full lock until we face the right way
    }
  }
  return { thr, brk, steer, aeroLatch: true };
}
