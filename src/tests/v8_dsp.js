// V8 engine voice: a flat-plane 90-degree V8 (the 2006-13 F1 layout) built from its firing events.
// Each cylinder releases an exhaust blowdown pulse into its own bank's pipe and draws an intake pulse from
// the shared airbox. Pipes are delay lines with an inverting open-end reflection, so their resonances stay
// fixed while the firing harmonics sweep through them, as on a real car. Small fixed differences between
// cylinders and cycle-to-cycle combustion scatter give the half-order rasp; turbulent flow noise rides on
// each pulse. Self-contained so it can run in an AudioWorklet, a ScriptProcessor or Node.
class V8Voice {
  constructor(fs, seed) {
    this.fs = fs;
    this.fireAng = [0, 90, 180, 270, 360, 450, 540, 630];   // flat-plane crank: banks alternate every 90 deg
    this.bankOf = [0, 1, 0, 1, 0, 1, 0, 1];
    this.ph = new Float64Array(8).fill(1e9); this.amp = new Float64Array(8); this.W = new Float64Array(8).fill(80);
    this.iph = new Float64Array(8).fill(1e9); this.iamp = new Float64Array(8);
    this.bias = new Float64Array(8); this.evE = new Float64Array(8); this.evI = new Float64Array(8);
    this.theta = 0; this.rpm = 6000; this.rpmT = 6000; this.load = 0; this.loadT = 0; this.vol = 0; this.volT = 0;
    this.tone = 0; this.toneT = 0; this.lim = 0; this.cutT = 0; this.blipT = 0; this.popOn = 1; this.overAge = 9;
    this.M = 2048; this.pipe = [new Float64Array(2048), new Float64Array(2048)]; this.wi = 0; this.D = [140, 147];
    this.loss = [0, 0]; this.yPrev = [0, 0]; this.burst = [0, 0]; this.nlp = [0, 0, 0]; this.bl = [0, 0];
    this.dcX = 0; this.dcY = 0; this.lpO = 0; this.lpO2 = 0; this.mlp = 0;
    const k = t => 1 - Math.exp(-1 / (fs * t));
    this.gEx = 2.8; this.gIn = 0.3; this.gMech = 1; this.drive = 1.2; this.dbg = null;
    this.kR = k(0.010); this.kL = k(0.018); this.kV = k(0.030); this.kT = k(0.25);
    this.cLoss = 1 - Math.exp(-2 * Math.PI * 2600 / fs); this.cN = 1 - Math.exp(-2 * Math.PI * 4500 / fs);
    this.cB = 1 - Math.exp(-2 * Math.PI * 1800 / fs); this.cH = 1 - Math.exp(-2 * Math.PI * 700 / fs); this.th1 = 0; this.gTurb = 0.11; this.bodyLp = 0; this.bodyLp2 = 0; this.gBody = 2; this.gSec = 3; this.cBody = 1 - Math.exp(-2 * Math.PI * 320 / fs); this.kBurst = Math.exp(-1 / (fs * 0.012));
    this.bq = [this.bp(300, 1.2), this.bp(1300, 2.0), this.bp(3000, 1.6)];   // airbox, trumpets, induction hiss
    this.seed(seed || 1);
  }
  bp(f, q) {
    const w = 2 * Math.PI * f / this.fs, a = Math.sin(w) / (2 * q), a0 = 1 + a;
    return { b0: a / a0, b2: -a / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }
  bqRun(f, x) { const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; }
  rnd() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.732; }
  seed(s) {
    this.s = (Math.imul(s | 0, 2654435761) >>> 0) || 0x9e3779b9;
    for (let i = 0; i < 8; i++) {
      this.bias[i] = 0.14 * this.gauss();                                  // this cylinder runs a touch rich/lean
      const tb = 1.4 * this.gauss();                                        // and its valve timing is slightly off
      this.evE[i] = (this.fireAng[i] + 140 + tb + 720) % 720;              // exhaust valve opens ~140 deg after TDC
      this.evI[i] = (this.fireAng[i] + 372 + tb + 720) % 720;              // intake opens just after the overlap
    }
    const sp = this.fs / 48000;                                             // pipe lengths: ~1.2 m of hot gas per bank
    this.D = [Math.round(200 * sp * (1 + 0.02 * this.gauss())), Math.round(213 * sp * (1 + 0.02 * this.gauss()))];
  }
  set(o) {
    if (o.rpm !== undefined) this.rpmT = Math.max(800, Math.min(19500, o.rpm));
    if (o.load !== undefined) this.loadT = Math.max(0, Math.min(1, o.load));
    if (o.vol !== undefined) this.volT = Math.max(0, Math.min(1.5, o.vol));
    if (o.tone !== undefined) this.toneT = o.tone;
    if (o.lim !== undefined) this.lim = o.lim ? 1 : 0;
    if (o.cut) this.cutT = o.cut;                                           // seconds of ignition cut (upshift)
    if (o.blip) this.blipT = o.blip;                                        // seconds of throttle blip (downshift)
    if (o.pops !== undefined) this.popOn = o.pops;
    if (o.seed !== undefined) this.seed(o.seed);
    if (o.snap) { this.rpm = this.rpmT; this.load = this.loadT; }
  }
  fireCyl(i, past) {
    const load = Math.max(this.load, this.blipT > 0 ? 0.7 : 0), rpm = this.rpm;
    let a;
    if (load < 0.06 && rpm < 8200) {                                         // idle: the ECU keeps it lit, lumpy and uneven
      a = (0.24 + 0.05 * this.bias[i] * 4) * (1 + 0.22 * this.gauss());
    } else if (load < 0.06) {                                                // overrun: fuel cut, only pumping pulses...
      a = 0.09 * (1 + 0.35 * this.gauss());
      const pp = this.popOn * Math.min(1, Math.max(0, (rpm - 8500) / 7000)) * (0.002 + 0.016 * Math.exp(-this.overAge / 0.9));
      if (this.rnd() < pp) { a = 1.3 + 0.7 * this.rnd(); this.burst[this.bankOf[i]] = 0.7 + 0.5 * this.rnd(); }   // ...and unburnt fuel popping
    } else {
      const sc = 0.05 + 0.11 * (1 - load) * (rpm < 8000 ? 1.4 : 1);         // combustion scatter grows at part load
      a = (0.16 + 0.84 * Math.pow(load, 0.8)) * (1 + this.bias[i]) * (1 + sc * this.gauss());
      if (this.cutT > 0) a *= 0.18;
      if (this.lim && this.rnd() < 0.55) a *= 0.06;                          // rev limiter cutting sparks
    }
    this.amp[i] = Math.max(0, a); this.W[i] = 78 * (1 + 0.04 * this.gauss()); this.ph[i] = past - 0.6 * this.gauss();
  }
  render(out, n) {
    const fs = this.fs, dt = 1 / fs, M = this.M - 1;
    if (this.volT === 0 && this.vol < 1e-4) { this.vol = 0; for (let j = 0; j < n; j++) out[j] = 0; return; }   // silent: skip the work
    const cO = 1 - Math.exp(-2 * Math.PI * (10000 - 5500 * this.tone) / fs);  // helmet / airbox muffling onboard
    for (let j = 0; j < n; j++) {
      this.rpm += (this.rpmT - this.rpm) * this.kR; this.load += (this.loadT - this.load) * this.kL;
      this.vol += (this.volT - this.vol) * this.kV; this.tone += (this.toneT - this.tone) * this.kT;
      if (this.cutT > 0) this.cutT -= dt; if (this.blipT > 0) this.blipT -= dt;
      this.overAge = this.load < 0.06 && this.blipT <= 0 && this.rpm >= 8200 ? this.overAge + dt : 0;
      const rpm = this.rpm, dth = rpm * 6 * dt, th0 = this.theta, th1 = th0 + dth, wrap = th1 >= 720;
      for (let i = 0; i < 8; i++) {
        let e = this.evE[i];
        if ((e > th0 && e <= th1) || (wrap && e + 720 <= th1)) this.fireCyl(i, th1 - (e > th0 ? e : e + 720));
        e = this.evI[i];
        if ((e > th0 && e <= th1) || (wrap && e + 720 <= th1)) { this.iph[i] = th1 - (e > th0 ? e : e + 720); this.iamp[i] = (0.25 + 0.75 * Math.max(this.load, this.blipT > 0 ? 0.7 : 0)) * (1 + 0.5 * this.bias[i]); }
      }
      this.theta = wrap ? th1 - 720 : th1;
      let uA = 0, uB = 0, ui = 0;
      for (let i = 0; i < 8; i++) {
        const p = this.ph[i], w = this.W[i];
        if (p < w) {
          if (p > 0) { const s = Math.sin(Math.PI * Math.pow(p / w, 0.7)), v = this.amp[i] * s * s; if (this.bankOf[i]) uB += v; else uA += v; }
          this.ph[i] = p + dth;
        }
        const q = this.iph[i];
        if (q < 170) { if (q > 0) { const s = Math.sin(Math.PI * q / 170); ui += this.iamp[i] * s * s; } this.iph[i] = q + dth; }
      }
      // turbulent flow noise rides on the pulses; pops add a short burst of broadband crackle
      this.nlp[0] += (this.rnd() * 2 - 1 - this.nlp[0]) * this.cN; this.nlp[1] += (this.rnd() * 2 - 1 - this.nlp[1]) * this.cN;
      this.nlp[2] += (this.rnd() * 2 - 1 - this.nlp[2]) * this.cN;
      let ex = 0, turb = 0;
      for (let b = 0; b < 2; b++) {
        const u = b ? uB : uA, nz = this.nlp[b];
        let bx = 0; if (this.burst[b] > 1e-4) { this.bl[b] += ((this.rnd() * 2 - 1) - this.bl[b]) * this.cB; bx = this.bl[b] * this.burst[b] * 0.45; this.burst[b] *= this.kBurst; }
        const x = u + bx;
        const buf = this.pipe[b], d = buf[(this.wi - this.D[b]) & M];
        this.loss[b] += (d - this.loss[b]) * this.cLoss;
        const y = x - 0.5 * this.loss[b]; buf[this.wi] = y;
        ex += y - this.yPrev[b]; this.yPrev[b] = y;                          // radiated pressure ~ d(volume flow)/dt
        turb += nz * u;                                                      // turbulent jet noise follows the flow
      }
      this.wi = (this.wi + 1) & M;
      this.th1 += (turb - this.th1) * this.cH; turb -= this.th1;            // keep the hiss above ~700 Hz
      const iin = ui * (1 + 0.35 * this.nlp[2]);
      const ia = this.bqRun(this.bq[0], iin), ib = this.bqRun(this.bq[1], iin), ic = this.bqRun(this.bq[2], this.nlp[2] * ui);
      const intake = ia * 0.9 + ib * 0.75 + ic * 0.22;
      // mechanical: valvetrain and gear chatter, a faint high texture locked to engine speed
      this.mlp += ((this.rnd() * 2 - 1) - this.mlp) * 0.5; const mech = (this.rnd() * 2 - 1 - this.mlp) * (rpm / 18000) * 0.012;
      // body: the flow itself, low-passed, carries the half-order beat of uneven cylinders; a flat-plane V8 also shakes
      // at twice crank speed (unbalanced secondary forces), which the chassis and airbox turn into a low growl
      this.bodyLp += (uA + uB + 0.5 * ui - this.bodyLp) * this.cBody; this.bodyLp2 += (this.bodyLp - this.bodyLp2) * this.cBody;
      const r12 = rpm / 12000, sec = Math.sin(this.theta * 0.0349066) + 0.35 * Math.sin(this.theta * 0.0698132 + 0.6);
      const body = this.gBody * this.bodyLp2 * (0.5 + 0.5 * this.load) + this.gSec * sec * r12 * r12 * (0.35 + 0.65 * this.load) * 0.02;
      const onb = this.tone;
      let s = body + (this.gEx * ex + this.gTurb * turb) * (1 - 0.35 * onb) + this.gIn * intake * (0.6 + onb) * (0.4 + 0.6 * this.load) * (rpm / 12000) + this.gMech * mech;
      if (this.dbg) { this.dbg.ex = Math.max(this.dbg.ex, Math.abs(ex)); this.dbg.tu = Math.max(this.dbg.tu || 0, Math.abs(turb)); this.dbg.in = Math.max(this.dbg.in, Math.abs(intake)); this.dbg.m = Math.max(this.dbg.m, Math.abs(mech)); }
      this.dcY = s - this.dcX + 0.9975 * this.dcY; this.dcX = s; s = this.dcY;   // DC blocker
      this.lpO += (s - this.lpO) * cO; this.lpO2 += (this.lpO - this.lpO2) * cO; s = this.lpO2;
      if (this.dbg) this.dbg.pre = Math.max(this.dbg.pre, Math.abs(s));
      s = Math.tanh(s * this.drive) / this.drive;
      out[j] = s * this.vol;
    }
  }
}
if (typeof module !== 'undefined') module.exports = V8Voice;
