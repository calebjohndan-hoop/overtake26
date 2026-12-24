const SIM_HZ = 120, PHYS_SUB = 2;          // world tick 120 Hz; player cars integrate at 240 Hz
// =====================================================================================
//  7. SESSION MANAGER — practice / qualifying / race; solo, split-screen and online roles.
//     Car kinds:  PlayerCar (local human, full physics) · AICar (simulated here)
//                 NetCar (state streamed from the network: remote humans, or AI mirrored on guests)
// =====================================================================================
const _pp = {};
const _pa = {}, _pb = {};
function sampleSmooth(T, s, out) {                               // cubic Hermite through the samples (positions + tangents): C1, no corners
  s = ((s % T.L) + T.L) % T.L;
  const f = s / T.ds, i = Math.floor(f) % T.N, j = (i + 1) % T.N, t = f - Math.floor(f), ds = T.ds;
  const h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
  const d00 = 6 * t * t - 6 * t, d10 = 3 * t * t - 4 * t + 1, d01 = -6 * t * t + 6 * t, d11 = 3 * t * t - 2 * t;
  out.x = h00 * T.x[i] + h10 * ds * T.tx[i] + h01 * T.x[j] + h11 * ds * T.tx[j];
  out.y = h00 * T.y[i] + h10 * ds * T.ty[i] + h01 * T.y[j] + h11 * ds * T.ty[j];
  let tx = d00 * T.x[i] + d10 * ds * T.tx[i] + d01 * T.x[j] + d11 * ds * T.tx[j], ty = d00 * T.y[i] + d10 * ds * T.ty[i] + d01 * T.y[j] + d11 * ds * T.ty[j];
  const l = Math.hypot(tx, ty) || 1; out.tx = tx / l; out.ty = ty / l; out.nx = -out.ty; out.ny = out.tx;
  return out;
}
function trackPose(car, T, dt) {
  sampleTrack(T, car.s, _pp);
  const P = car.pose;
  P.x = _pp.x + _pp.nx * car.d; P.y = _pp.y + _pp.ny * car.d; P.h = _pp.h - car.d * Math.tan(_pp.bank || 0) - (car.tunH || 0);   // tunH: in a pit-exit tunnel
  // heading = direction of travel. Pit lane: the tangent of the car's own path (same interpolation, 1 m either side,
  // with its lane change d' = latV / v), so it is exact through lane changes and tight corners alike.
  const tanYaw = Math.atan2(_pp.ty, _pp.tx);
  let yo;
  if (car.pitState) {
    const kk = Math.abs(_pp.kappa || 0), wS = smooth01((kk - 0.012) / 0.02);                 // tight pit-lane bend: follow a smooth curve through the samples
    if (wS > 0) { sampleSmooth(T, car.s, _pa); P.x = lerp(P.x, _pa.x + _pa.nx * car.d, wS); P.y = lerp(P.y, _pa.y + _pa.ny * car.d, wS); }
    const samp = wS > 0.5 ? sampleSmooth : sampleTrack, dd = (car.latV || 0) / Math.max(car.v, 0.6);
    samp(T, car.s + 1, _pa); samp(T, car.s - 1, _pb);
    const ax = _pa.x + _pa.nx * (car.d + dd), ay = _pa.y + _pa.ny * (car.d + dd), bx = _pb.x + _pb.nx * (car.d - dd), by = _pb.y + _pb.ny * (car.d - dd), hy = Math.atan2(ay - by, ax - bx);
    yo = Math.atan2(Math.sin(hy - tanYaw), Math.cos(hy - tanYaw));
  } else yo = Math.atan2(car.latV || 0, Math.max(car.v, 3));
  P.yaw = tanYaw + yo + (car.spinYaw || 0);                        // a spun car points where the spin left it
  P.pitch = Math.atan(_pp.slope - (car.tunH ? car.tunSlope || 0 : 0)) + (car.gLong || 0) * 0.002;      // nose down on the brakes, tail down on the power
  P.roll = clamp(car.v * car.v * T.lk[_pp.i] * 0.0011, -0.05, 0.05) - (_pp.bank || 0);
  const kPath = dt > 0 && car._yo != null ? (yo - car._yo) / dt / Math.max(car.v, 1) : 0; car._yo = yo;   // curvature of the lane change
  const steerT = clamp(Math.atan(3.6 * (T.lk[_pp.i] + kPath)) * 1.2, -0.35, 0.35);
  P.steer = dt > 0 ? (P.steer || 0) + (steerT - (P.steer || 0)) * Math.min(1, dt * 12) : steerT;
  car.spin = (car.spin || 0) + car.v / 0.36 * dt; P.spin = car.spin;
  if (car.local) { car.x = P.x; car.y = P.y; car.psi = P.yaw; }
}

// ---------------- network car (remote human, or AI mirrored on a guest) ----------------
class NetCar extends CarBase {
  constructor(team, driver, idx, human) { super(team, driver, idx); this.isPlayer = !!human; this.net = true; this.buf = []; this.thr = 0; this.latV = 0; this.usedStr = ''; }
  push(a, t) { this.buf.push({ t, a }); if (this.buf.length > 40) this.buf.shift(); }
  sample(t, dt) {
    const b = this.buf; if (!b.length) return false;
    let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--;
    const A = b[Math.max(0, i - 1)], B = b[i];
    const u = B.t > A.t ? clamp((t - A.t) / (B.t - A.t), 0, 1) : 1, a = A.a, c = B.a, P = this.pose;
    P.x = lerp(a.x, c.x, u); P.y = lerp(a.y, c.y, u); P.h = lerp(a.h, c.h, u);
    P.yaw = a.yaw + _wrapA(c.yaw - a.yaw) * u; P.pitch = lerp(a.pitch, c.pitch, u); P.roll = lerp(a.roll, c.roll, u); P.steer = lerp(a.steer, c.steer, u);
    const L = this.T ? this.T.L : 1e9; let ds = c.s - a.s; if (ds < -L / 2) ds += L; else if (ds > L / 2) ds -= L; this.s = (((a.s + ds * u) % L) + L) % L;
    this.d = lerp(a.d, c.d, u); this.v = lerp(a.v, c.v, u); this.aeroBlend = lerp(a.aero, c.aero, u);
    this.spin = (this.spin || 0) + this.v / 0.36 * dt; P.spin = this.spin;
    if (this.usedStr !== c.meta.usedStr) this.used = new Set(c.meta.usedStr);
    Object.assign(this, c.meta);
    return true;
  }
}
// compact wire format shared by snapshots (host -> guests) and own-car states (guest -> host)
const _r2 = x => Math.round(x * 100) / 100, _r3 = x => Math.round(x * 1000) / 1000, _fin = x => isFinite(x) ? _r3(x) : -1;
function encodeCar(c) {
  const P = c.pose, thr = c.ctl ? c.ctl.thr : (c.thr || 0);
  const harv = c.ctl ? (c.harvestW > 60e3 && thr > 0.5) : (thr > 0.5 && c.v * 3.6 > 300);
  const flags = (c.brkLight ? 1 : 0) | (harv ? 2 : 0) | ((c.pitState || 0) << 2) | (c.retired ? 16 : 0) | (c.finished ? 32 : 0) | (c.otActive ? 64 : 0) | (c.hidden ? 128 : 0);
  return [c.idx, _r2(P.x), _r2(P.y), _r2(P.h), _r3(P.yaw), _r3(P.pitch), _r3(P.roll), _r3(P.steer), _r2(c.s), _r2(c.d), _r2(c.v), _r2(c.aeroBlend), flags,
    c.compound, Math.round(c.rpm || 0), c.lap, c.pos || 0, _fin(c.interval), _fin(c.gap), c.lapsDown || 0, c.stops, _fin(c.bestLap), _r3(c.lastLap || 0),
    c.penalty || 0, c.gear || 0, _r2(thr), _r3(c.finishTime || 0), [...c.used].join(''), _r2(c.prog), Math.round(c.avgWear() * 100), c.tlWarn || 0];
}
function decodeCar(a) {
  a = Array.from({ length: 31 }, (_, i) => { const v = Array.isArray(a) ? a[i] : 0; return i === 13 ? (/^[SMHIW]$/.test(v) ? v : 'M') : i === 27 ? String(v ?? '').replace(/[^SMHIW]/g, '').slice(0, 5) : Number.isFinite(+v) ? +v : 0; });   // sent by another player: numbers and known tyres only
  const f = a[12], nf = x => x < 0 ? (x === -1 ? NaN : x) : x;
  return { idx: a[0], x: a[1], y: a[2], h: a[3], yaw: a[4], pitch: a[5], roll: a[6], steer: a[7], s: a[8], d: a[9], v: a[10], aero: a[11],
    meta: { brkLight: f & 1, harvestFlag: !!(f & 2), pitState: (f >> 2) & 3, retired: !!(f & 16), finished: !!(f & 32), otActive: !!(f & 64), hidden: !!(f & 128),
      compound: a[13], rpm: a[14], lap: a[15], pos: a[16], interval: nf(a[17]), gap: nf(a[18]), lapsDown: a[19], stops: a[20], bestLap: a[21] > 0 ? a[21] : Infinity,
      lastLap: a[22], penalty: a[23], gear: a[24], thr: a[25], finishTime: a[26], usedStr: a[27], prog: a[28], netWear: a[29] / 100, tlWarn: a[30] } };
}

function estimateRaceFuelPerLap(T, wing) {
  const team = benchTeam(), sim = new AICar(team, team.drivers[0], -1);
  setWing(sim.spec, wing || 0);
  sim.fitTyres('M'); sim.tyreT = [100, 100, 100, 100]; sim.fuel = 60; sim.s = T.L - 700; sim.d = T.lineD[trackIdx(T, sim.s)]; sim.v = 60; sim.dTarget = sim.d;
  const fw = { T, cars: [sim], session: { type: 'practice' }, wearScale: 1, aiMul: 0.97 };
  let prev = sim.s, started = false, f0 = 0;
  for (let n = 0; n < 60 * 400; n++) {
    aiTraffic(sim, fw, 1 / 60); aiStep(sim, 1 / 60, fw);
    const moved = fwdDist(T, prev, sim.s), f = fwdDist(T, prev, 0.0001);
    if (f > 0 && f <= moved) { if (!started) { started = true; f0 = sim.fuel; } else return f0 - sim.fuel; }
    prev = sim.s;
  }
  return 1.4;
}

// Seats: 11 teams x 2. Each human takes their team's second seat, then the first, then any free seat.
function buildEntries(cfg) {
  const entries = []; let idx = 0;
  for (const team of TEAMS) for (let k = 0; k < 2; k++) entries.push({ team, driver: team.drivers[k], seat: k, idx: idx++, human: null });
  const humans = cfg.humans || [{ id: 'p1', name: cfg.playerName, code: cfg.playerCode, team: cfg.playerTeam, local: true }];
  for (const h of humans) {
    let e = entries.find(e => e.team.id === h.team && e.seat === 1 && !e.human) || entries.find(e => e.team.id === h.team && !e.human) || entries.slice().reverse().find(e => !e.human);
    e.human = h;
    e.driver = { name: h.name || 'Player', code: (h.code || 'YOU').toUpperCase().slice(0, 3), num: e.team.drivers[e.seat].num, skill: 1, nat: '' };
  }
  return entries;
}
// Grid by car pace, with humans placed according to the host's choice.
function makeGrid(cfg, entries) {
  const pace = e => -teamGap(e.team) - 37 * (1 - (e.human ? 0.985 : e.driver.skill));   // % behind, as the flying lap measures it (1 skill point ≈ 0.37%)
  const order = entries.slice().sort((a, b) => pace(b) - pace(a) + (Math.random() - 0.5) * 0.44);
  const hum = order.filter(e => e.human), ai = order.filter(e => !e.human);
  const mode = cfg.humanGrid || (cfg.startPos ? 'fixed' : 'pace');
  if (mode === 'pace') return order.map(e => e.idx);
  let out = ai.slice();
  if (mode === 'fixed') { out.splice(clamp(cfg.startPos - 1, 0, out.length), 0, ...hum); }
  else if (mode === 'front') out = hum.concat(ai);
  else if (mode === 'back') out = ai.concat(hum);
  else { hum.forEach((h, k) => out.splice(clamp(Math.round(out.length * 0.45) + k * 2, 0, out.length), 0, h)); }   // mid-pack
  return out.map(e => e.idx);
}

function createWorld(cfg) {
  const T = cfg.compiled || compileTrack(cfg.trackDef);
  RHO = RHO0 * (T.def.air || 1);
  const role = cfg.role || 'solo';
  TRACK_WET = (WEATHER[cfg.weather] || WEATHER.clear).wet;
  // slicks requested on a wet track -> the right wet-weather tyre (the menu shows this as "auto")
  if (TRACK_WET > 0.22 && !COMPOUNDS[cfg.startCompound || 'M'].wet) cfg.startCompound = bestTyreFor(TRACK_WET);
  if (TRACK_WET > 0.22 && cfg.startCompound2 && !COMPOUNDS[cfg.startCompound2].wet) cfg.startCompound2 = bestTyreFor(TRACK_WET);
  const W = {
    T, cfg, role, cars: [], entries: [], players: [], player: null, time: 0, tick: 0, flag: false, finishOrder: [], order: null,
    session: { type: cfg.type, laps: cfg.laps || 0, state: 'running', t: 0, lights: 0 },
    aiMul: AI_DIFF[cfg.difficulty ?? 1], damageMode: cfg.damage || 'on', vsc: null, wearScale: 1, needTwo: false, autopilot: false,
    onMessage: null, onLap: null, onSector: null, impact: 0, raceStart: 0, net: null, netResults: null,
  };
  W.sprint = cfg.type === 'race' && !!cfg.sprint;
  const fullLaps = W.sprint ? sprintFullLaps(cfg.trackDef) : cfg.trackDef.laps || 50;
  if (cfg.type === 'race') {
    W.wearScale = cfg.wearMode === 'real' ? 1 : clamp(fullLaps / Math.max(1, cfg.laps), 1, 8);
    W.needTwo = !W.sprint && cfg.laps >= 8 && TRACK_WET === 0 && cfg.weather !== 'changing';   // the two-compound rule does not apply in a wet race, nor in a Sprint
  }
  if (cfg.weather === 'changing') W.wx = makeWeatherPlan(W, cfg);
  W.entries = buildEntries(cfg);
  W.autoWing = bestWing(T);
  W.fuelPerLap = cfg.fuelPerLap || estimateRaceFuelPerLap(T, Math.max(W.autoWing, cfg.wing ?? -1));   // more drag burns more: fuel for the thirstier of the field's wing and the player's
  let li = 0;
  const mk = e => {
    let c;
    if (e.human && e.human.local) { c = new PlayerCar(e.team, e.driver, e.idx); c.local = true; c.inputIdx = li++; c.humanId = e.human.id; W.players.push(c); }
    else if (e.human || role === 'guest') { c = new NetCar(e.team, e.driver, e.idx, !!e.human); c.T = T; if (e.human) c.humanId = e.human.id; }
    else { c = new AICar(e.team, e.driver, e.idx); c.ai = true; c.skill = e.driver.skill; }
    c.boxIndex = e.idx; c.entry = e; c.isHuman = !!e.human;
    return c;
  };
  if (cfg.type === 'race') {
    if (!cfg.grid) cfg.grid = makeGrid(cfg, W.entries);
    for (const e of W.entries) if (!cfg.onlyHumans || cfg.grid.includes(e.idx)) W.cars.push(mk(e));
    setupRace(W);
  } else { W.cars.push(mk(W.entries.find(e => e.human && e.human.local))); setupSolo(W); }
  W.player = W.players[0];
  for (const c of W.cars) setWing(c.spec, c === W.players[0] && cfg.wing != null ? cfg.wing : W.autoWing);
  computeOrder(W);
  return W;
}

function setupSolo(W) {
  const T = W.T, P = W.players[0];
  P.fitTyres(W.cfg.startCompound || 'S'); P.tyreT = [TYRE.blanketC, TYRE.blanketC, TYRE.blanketC, TYRE.blanketC];
  P.fuel = P.fuel0 = W.session.type === 'quali' ? Math.max(4, W.fuelPerLap * (QK_LAPS + 2)) : Math.max(12, W.fuelPerLap * 10);
  P.soc = REGS.esCapacityMJ * 1e6;
  P.boxRel = T.pit.boxStart + P.boxIndex * T.pit.boxSpacing;           // start in the garage, roll out along the pit lane
  P.s = (T.pit.sEntry + P.boxRel) % T.L; P.d = T.pit.sign * (T.pit.laneOff + 3.4); P.v = 0; P.pitState = 3; P.pitD0 = P.d;
  P.cp = 0; P.lap = 0; P.timing = false;
  P.onPitExit = () => { if (!P.pitFree) P.placeAt(T, P.s, P.d, P.v); };
  trackPose(P, T, 0); P.savePose();
  W.session.state = 'running'; W.session.maxLaps = W.session.type === 'quali' ? 6 : 999;
  if (W.session.type === 'quali') { W.aiQuali = null; W.aiQ = null; W.qk = null; }
}
// Qualifying is live: each AI driver's flying lap is simulated in the background (one every few ticks) and posted on
// the timing board during the session - a first run, then an improved one.
// Knockout, as in 2026 with 22 cars: Q1 and Q2 each drop the slowest 6, the top 10 fight for pole in Q3.
// shortcut: a part is the player's next 2 timed laps, with no clock or garage stop between parts; add session timers if wanted.
const QK_LEFT = [16, 10], QK_LAPS = 2, QK_EVO = [0.006, 0.003, 0];   // cars through after Q1/Q2, timed laps per part, track evolution
const qkName = (W, p) => (W.cfg.sprintQ ? 'SQ' : 'Q') + (Math.min(p, 2) + 1);
const qkTyre = (W, p) => W.cfg.sprintQ && !bestTyreFor(TRACK_WET) ? (p < 2 ? 'M' : 'S') : null;   // Sprint Qualifying: Mediums in SQ1 and SQ2, Softs in SQ3
function qkAiTime(W, k, p) {                                     // an AI car's best in part p: its flying lap, track evolution, the compound it must run
  const K = W.qk;
  if (qkTyre(W, p) === 'M' && K.mF == null) { const sp = makeCarSpec(benchTeam()), lap = c => speedProfile(W.T, sp, (W.T.grip || 1) * TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS[c]), REGS.minMassKg + 10).lapTime; K.mF = lap('M') / lap('S'); }   // ideal-lap ratio: one simulated lap each is too noisy
  // changeable weather: the AI laps were simulated at the start, so scale them by how much slower the track is in this part
  if (W.wx && !(K.wf || (K.wf = {}))[p]) { const l = speedProfile(W.T, makeCarSpec(benchTeam()), (W.T.grip || 1) * TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS[bestTyreFor(TRACK_WET) || 'S']), REGS.minMassKg + 10).lapTime; K.wf[p] = l / (K.wf0 || (K.wf0 = l)); }
  return W.aiQ.final[k] * (W.wx ? K.wf[p] : 1) * (1 + QK_EVO[p] + (srand() - 0.5) * 0.003) * (qkTyre(W, p) === 'M' ? K.mF : 1);
}
const aiQualiLap = (W, e) => { const c = new AICar(e.team, e.driver, e.idx); c.skill = e.driver.skill; return simulateFlyingLap(W, c, bestTyreFor(TRACK_WET) || 'S') * (1 + (srand() - 0.5) * 0.004); };
function stepAiQuali(W) {
  const Q = W.aiQ || (W.aiQ = { todo: W.entries.filter(e => !e.human), final: {}, show: {} });
  const K = W.qk || (W.qk = { part: 0, t0: W.time, out: {}, times: [{}, {}, {}], plan: {} });
  W.aiQuali = Q.show;
  if (Q.todo.length && W.tick % 20 === 0) { const e = Q.todo.shift(); Q.final[e.idx] = aiQualiLap(W, e); }
  if (W.tick % 30 !== 0 || K.part > 2) return;
  const ref = W.T.L / 52, el = W.time - K.t0 - (K.part === 0 ? ref : 0);   // Q1 starts with an out-lap
  for (const k in Q.final) {
    if (K.out[k] != null) continue;
    const t = K.times[K.part][k] ?? (K.times[K.part][k] = qkAiTime(W, k, K.part));
    const [a, b, first] = K.plan[k] || (K.plan[k] = [ref * (0.4 + srand() * 0.8), ref * (1.3 + srand() * 0.6), t * (1.002 + srand() * 0.006)]);
    if (el > b) Q.show[k] = t; else if (el > a) Q.show[k] = first;
  }
}
function qkHumanTime(W, e, p) {                                  // a human's best valid lap in part p
  const c = W.cars.find(x => x.entry === e); if (!c) return Infinity;
  const v = c.lapTimes.slice(p * QK_LAPS, (p + 1) * QK_LAPS).filter(l => l.valid).map(l => l.t);
  return v.length ? Math.min(...v) : Infinity;
}
// The timing board: cars still running first (by their time in the current part), then the knocked-out cars by their last time.
function qualiRows(W) {
  const K = W.qk, quali = W.session.type === 'quali', show = W.aiQuali || {};
  const rows = W.entries.filter(e => quali || e.human).map(e => {
    const part = K && quali ? (K.out[e.idx] ?? Math.min(K.part, 2)) : 0, c = e.human && W.cars.find(x => x.entry === e);
    const time = e.human ? (K && quali ? qkHumanTime(W, e, part) : c ? c.qualiTime ?? c.bestLap : Infinity) : (K && part < K.part ? K.times[part][e.idx] : show[e.idx]) ?? Infinity;
    return { entry: e, time, part };
  });
  rows.sort((a, b) => b.part - a.part || (isFinite(a.time) ? a.time : 1e9) - (isFinite(b.time) ? b.time : 1e9));
  return rows;
}
function qkEndPart(W, quiet) {
  const K = W.qk, p = K.part, Q = W.aiQ;
  for (const e of W.entries) if (!e.human) {
    if (Q.final[e.idx] == null) Q.final[e.idx] = aiQualiLap(W, e);
    if (K.out[e.idx] == null && K.times[p][e.idx] == null) K.times[p][e.idx] = qkAiTime(W, e.idx, p);
  }
  for (const k in K.times[p]) Q.show[k] = K.times[p][k];       // close the part: every car's time in it stands
  const rows = qualiRows(W).filter(r => r.part === p);
  if (p < 2) rows.slice(QK_LEFT[p]).forEach(r => { K.out[r.entry.idx] = p; });
  K.part = p + 1;
  for (const P of W.players) if (K.out[P.entry.idx] == null) { P.fuel = Math.max(P.fuel, P.fuel0); const tt = P.tyreT; P.fitTyres(qkTyre(W, K.part) || P.compound); P.tyreT = tt; }   // as after a stop in the garage: fuel and a fresh set
  if (!quiet && W.onMessage) for (const P of W.players) {
    const k = rows.findIndex(r => r.entry === P.entry) + 1;
    W.onMessage(P, p === 2 ? `END OF ${qkName(W, 2)} — P${k}` : K.out[P.entry.idx] != null ? `KNOCKED OUT IN ${qkName(W, p)} — P${k}` : `END OF ${qkName(W, p)} — P${k}, through to ${qkName(W, p + 1)}${qkTyre(W, p + 1) && qkTyre(W, p + 1) !== qkTyre(W, p) ? ' on Softs' : ''}`);
  }
  K.t0 = W.time; K.plan = {}; Q.show = {}; W.aiQuali = Q.show;
  if (K.part > 2 || W.players.every(P => K.out[P.entry.idx] != null)) W.session.state = 'ended';
}

function setupRace(W) {
  const T = W.T, cfg = W.cfg;
  const order = cfg.grid.map(i => W.cars.find(c => c.idx === i)).filter(Boolean);
  for (const c of W.cars) if (!order.includes(c)) order.push(c);
  const fuelLaps = W.session.laps + 0.6;
  order.forEach((car, k) => {
    const s = (T.L - 12 - k * 8) % T.L, i = trackIdx(T, s), side = (k % 2 === 0 ? 1 : -1);
    const d = clamp(T.lineD[i] * 0.3 + side * 2.3, -T.wr[i] + 1.3, T.wl[i] - 1.3);
    car.gridPos = k + 1; car.startD = d; car.lap = -1; car.cp = 2; car.timing = false; car.prog = s - T.L;
    car.soc = REGS.esCapacityMJ * 1e6;
    if (car.local) {
      car.fitTyres((car.inputIdx === 1 && cfg.startCompound2) || cfg.startCompound || 'M');
      const fm = { lean: 0.97, std: 1.0, safe: 1.04 }[cfg.fuelMode || 'std'];
      car.fuel = Math.min(REGS.fuelMaxKg * 1.5, W.fuelPerLap * fuelLaps * fm + 0.6);
      car.placeAt(T, s, d, 0); car.gear = 1;
    } else {
      car.fitTyres(car.ai ? aiChooseStart(car, W) : 'M'); car.fuel = W.fuelPerLap * fuelLaps * 1.03 + 0.8;
      car.s = s; car.d = d; car.dTarget = d; car.v = 0; car.pitThr = rand(0.62, 0.74); trackPose(car, T, 0);
    }
    car.savePose();
  });
  setupMarkers(W);
  W.session.state = 'grid'; W.session.t = cfg.gridTime ?? 5.0; W.session.lights = 0;
  W.formOrder = order;
  for (const car of order) { car.formSlotS = car.ai ? car.s : car.s; car.form = null; }
  if (cfg.formation && W.role === 'solo') {
    W.session.state = 'preform'; W.session.t = cfg.gridTime ?? 4.0;
    for (const car of order) if (car.local) car.fuel += W.fuelPerLap * 0.35;   // the formation lap is driven on race fuel
  }
}

// Penalties: P.penalty = seconds still to serve. Served by waiting in the pit box at the next stop
// (P.penServed), otherwise added to the race time at the flag, as in the F1 Sporting Regulations.
// Over the pit-lane limit: a 5 s time penalty in the race (as the stewards give), a reprimand in practice and qualifying
function pitSpeeding(W, P, v, n) {
  if (P.finished) return;                                       // the finish line runs through the pit lane: the race is over
  const kph = (v * 3.6).toFixed(1);
  if (W.session.type === 'race') givePenalty(W, P, n === 2 ? 10 : 5, `${n === 2 ? 'dangerous ' : ''}speeding in the pit lane (${kph} km/h)`);
  else W.onMessage && W.onMessage(P, `PIT LANE SPEEDING — ${kph} km/h, limit ${Math.round(W.T.pit.limit * 3.6)}`);
}
// What a stop costs in seconds against staying out, and the place the car would come out in. Under a Safety Car or VSC the
// field is slower, so the same stop costs less. shortcut: traffic and the rivals' own stops are not counted.
function pitLossS(W) {
  const T = W.T, p = T.pit, k = W.sc || W.vsc ? 0.6 : 1; let lane = 0, road = 0;
  for (let r = 0; r < p.len; r += T.ds) { const v = Math.max(10, W.profile ? W.profile.v[trackIdx(T, p.sEntry + r)] : 60), z = r > p.rampIn && r < p.len - p.rampOut; road += T.ds / (v * k); lane += T.ds / (z ? Math.min(v, p.limit) : Math.min(v, (v + p.limit) / 2)); }
  return Math.max(0, lane - road) + 4.5;                        // stationary time plus braking into the box and the launch
}
function rejoinPos(W, P) {
  const lap = P.bestLap < 1e4 ? P.bestLap : W.T.L / 60, d = (pitLossS(W) + (P.penalty || 0)) * W.T.L / lap * (W.sc || W.vsc ? 0.6 : 1);
  return 1 + W.cars.filter(o => o !== P && !o.retired && o.prog > P.prog - d).length;
}
function givePenalty(W, P, sec, why) {
  P.penalty = (P.penalty || 0) + sec; P.penTotal = (P.penTotal || 0) + sec;
  W.onMessage && W.onMessage(P, `${sec} SECOND TIME PENALTY — ${why}`);
}
// The pit wall for a player's car, called as it crosses the line. With the AI driving, the engineer runs the strategy
// with the same calls as the AI teams; driving yourself, the radio reminds you of the two-compound rule in time.
function playerPitWall(W, P, wxOnly) {
  if (W.session.type !== 'race' || W.session.state !== 'race' || P.retired || P.finished || P.pitState || W.flag) return;
  const msg = t => W.onMessage && W.onMessage(P, t);
  if (W.autopilot && P === W.players[0] || P.autopilot) {
    if (P.pitRequest || W.role === 'guest') return;
    if (P.pitThr == null) P.pitThr = 0.7;
    P.wantPit = false; if (wxOnly) aiWeatherCall(P, W, W.session.laps - P.lap); else aiPitDecision(P, W);
    if (P.wantPit) { P.wantPit = false; P.pitRequest = P.nextCompound; msg(`BOX THIS LAP — ${COMPOUNDS[P.pitRequest].name.toUpperCase()}`); }
    return;
  }
  if (wxOnly) return;
  if (!W.needTwo || P.used.size >= 2 || [...P.used].some(c => COMPOUNDS[c].wet)) return;
  const lead = W.cars.reduce((m, c) => c.retired ? m : Math.max(m, c.lap), 0), rem = Math.min(W.session.laps - P.lap, W.session.laps - lead);
  if (rem <= 10 && !P.twoSaid) { P.twoSaid = true; msg('You still have to run a second dry compound — box before the flag or you will be disqualified'); }
  else if (rem <= 3 && !P.twoSaid2) { P.twoSaid2 = true; msg(`BOX NOW — second compound still to run, ${rem} laps left`); }
}
// At the flag: a dry race run on one compound only is a disqualification (unless wet tyres were used at some point).
function twoCompoundCheck(W, c) {
  if (!W.needTwo || W.role === 'guest' || c.used.size >= 2 || [...c.used].some(k => COMPOUNDS[k].wet)) return;
  c.dsq = true; W.onMessage && W.onMessage(c, 'DISQUALIFIED — only one dry tyre compound used in the race');
}
function trackLimitOffence(W, P) {
  const msg = t => W.onMessage && W.onMessage(P, t);
  if (W.session.type === 'race') {
    if (W.session.state !== 'race' || P.finished) return;
    P.tlWarn++;
    if (P.tlWarn > REGS.trackLimitWarnings) givePenalty(W, P, 5, 'track limits');
    else if (P.tlWarn === REGS.trackLimitWarnings) msg('BLACK & WHITE FLAG — track limits (final warning)');
    else msg(`Track limits — warning ${P.tlWarn}`);
  } else if (P.lapValid && P.timing) { P.lapValid = false; msg('LAP DELETED — track limits'); }
}

// ---------------- Changeable weather: a shower arrives, peaks, stops; the track wets fast and dries slowly ----------------
function makeWeatherPlan(W, cfg) {
  const lapS = W.T.L / 52, dur = cfg.type === 'race' ? Math.max(4, cfg.laps || 5) * lapS : 900;
  return { start: dur * rand(0.15, 0.4), ramp: rand(70, 160), hold: Math.max(90, dur * rand(0.2, 0.4)), peak: rand(0.4, 0.85), rain: 0, said: {}, t0: null };
}
function stepWeather(W, h) {
  const X = W.wx; if (!X || W.role === 'guest') return;
  if (X.t0 === null) X.t0 = W.time;
  const t = W.time - X.t0, raining = t > X.start && t < X.start + X.ramp + X.hold;
  const up = Math.min(1, (t - X.start) / X.ramp), down = Math.min(1, Math.max(0, (X.start + X.ramp + X.hold - t) / 25));
  X.rain = raining ? Math.max(0, Math.min(up, down)) * X.peak : 0;
  const rate = TRACK_WET < X.rain ? 0.0075 : 0.0021;      // water builds in ~1-2 min, a dry line takes several minutes
  TRACK_WET = Math.max(0, TRACK_WET + clamp(X.rain - TRACK_WET, -rate * h, rate * h));
  const say = (k, txt) => { if (X.said[k]) return; X.said[k] = 1; for (const P of W.players) W.onMessage && W.onMessage(P, 'RADIO · ' + txt); };
  if (t > X.start - 120 && t < X.start) say('fc', 'Rain expected in about two minutes');
  if (raining && X.rain > 0.05) say('rain', 'It is raining — the track is getting wet');
  if (TRACK_WET > 0.22) say('inter', 'Crossover: intermediates are faster than slicks now. Box?');
  if (TRACK_WET > 0.66) say('wets', 'Standing water — full wets are the tyre');
  if (X.said.rain && !raining) say('stop', 'The rain has stopped — the track will dry');
  if (X.said.inter && !raining && TRACK_WET < 0.2) say('dry', 'A dry line is appearing — slicks are faster again');
}

// ---------------- flags: yellow (car stopped ahead), blue (being lapped) ----------------
function stepFlags(W, h) {
  const T = W.T, L = T.L, S = W.session;
  if (S.type !== 'race' || S.state !== 'race') { for (const P of W.players) P.flagState = S.state === 'formation' ? 'form' : S.state === 'red' && !P.retired ? 'red' : ''; for (const c of W.cars) c.yellow = false; return; }
  if (W.tick % 15 === 0) W.stopped = W.cars.filter(c => !c.pitState && !c.finished && (c.brokenDown || (!c.retired && c.v < 6 && W.time - W.raceStart > 8)));
  const st = W.stopped || [];
  const yellowAhead = c => st.some(o => { if (o === c) return false; const d = fwdDist(T, c.s, o.s); return d > 0.5 && d < 320; });
  if (W.tick % 30 === 0) for (const c of W.cars) if (c.ai && !c.retired) c.yellow = yellowAhead(c);
  for (const P of W.players) {
    if (P.retired || P.finished || P.pitState) { P.flagState = ''; continue; }
    let f = W.sc && W.sc.state !== 'gone' ? 'sc' : W.vsc ? 'vsc' : P.boFlag ? 'bo' : yellowAhead(P) ? 'yellow' : '';
    let blueBy = null, bd = 1e9;
    if (!f) for (const o of W.cars) {
      if (o === P || o.retired || o.pitState || o.finished) continue;
      const d = fwdDist(T, o.s, P.s);
      if (o.prog - P.prog > L * 0.5 && d < Math.max(25, o.v * 1.0) && d < bd) { f = 'blue'; blueBy = o; bd = d; }
    }
    P.flagState = f;
    // Blue flags are about one car: the penalty is for holding up the same faster car past several flag panels.
    // Once it is by, the count starts again for the next one, so a driver who lets a whole train through is fine.
    if (f === 'blue') {
      if (P.blueBy !== blueBy.idx) { P.blueBy = blueBy.idx; P.blueT = 0; P.blueWarned = false; }
      P.blueT = (P.blueT || 0) + h;
      if (P.blueT > 8 && !P.blueWarned) { P.blueWarned = true; W.onMessage && W.onMessage(P, 'BLUE FLAGS — let the faster car through (warning)'); }
      if (P.blueT > 20) { P.blueT = 0; P.blueWarned = false; givePenalty(W, P, 5, 'ignoring blue flags'); }
    } else P.blueT = Math.max(0, (P.blueT || 0) - h * 0.5);
  }
}

// ---------------- Flashback (offline sessions): rewind the whole world a few seconds ----------------
const FB_REF = new Set(['team', 'driver', 'spec', 'entry', 'T', 'pcache', 'passTarget', 'onPitExit', 'markT', 'ghostRec', 'humanId', 'tele']);
function fbClone(v, depth) {
  if (v === null || typeof v !== 'object') return v;
  if (ArrayBuffer.isView(v)) return v.slice();
  if (v instanceof Set) return new Set(v);
  if (Array.isArray(v)) return v.map(x => fbClone(x, depth + 1));
  if (v.constructor !== Object || depth > 3) return v;       // cars and other class instances stay references
  const o = {}; for (const k in v) o[k] = fbClone(v[k], depth + 1); return o;
}
function fbSnapCar(c) { const s = {}; for (const k of Object.keys(c)) s[k] = FB_REF.has(k) ? c[k] : fbClone(c[k], 0); return s; }
function recordFlashback(W) {
  if (W.role !== 'solo' || W.session.state === 'finished') return;
  if (W.time - (W.fbLast ?? -9) < 0.25) return;
  W.fbLast = W.time;
  const snap = { time: W.time, tick: W.tick, flag: W.flag, finishOrder: W.finishOrder.slice(), vsc: fbClone(W.vsc, 0), vscCount: W.vscCount, failAt: Array.isArray(W.failAt) ? W.failAt.slice() : W.failAt,
    raceStart: W.raceStart, session: fbClone(W.session, 0), wet: TRACK_WET, wx: fbClone(W.wx, 0), sc: fbClone(W.sc, 0), scCount: W.scCount, qk: fbClone(W.qk, 0), cars: W.cars.map(fbSnapCar) };
  (W.fb || (W.fb = [])).push(snap); if (W.fb.length > 48) W.fb.shift();
}
function flashback(W, secs) {
  if (W.role !== 'solo' || !W.fb || !W.fb.length || W.session.state === 'finished' || W.session.state === 'red' || W.redFlag) return 0;
  let k = W.fb.length - 1; while (k > 0 && W.fb[k].time > W.time - secs) k--;
  const S = W.fb[k]; if (!S || W.time - S.time < 0.5) return 0;
  const back = W.time - S.time;
  W.cars.forEach((c, i) => { const cs = S.cars[i]; for (const key of Object.keys(cs)) c[key] = FB_REF.has(key) ? cs[key] : fbClone(cs[key], 0); });
  W.cars.forEach((c, i) => { for (const key of Object.keys(c)) if (!(key in S.cars[i])) delete c[key]; });   // state first created after the snapshot, such as damage
  if (W.incidents) { const I = W.incidents; I.pend = I.pend.filter(p => p.t <= S.time); for (const key in I.last) if (I.last[key] > S.time) delete I.last[key]; }
  Object.assign(W, { time: S.time, tick: S.tick, flag: S.flag, finishOrder: S.finishOrder.slice(), vsc: fbClone(S.vsc, 0), vscCount: S.vscCount, failAt: Array.isArray(S.failAt) ? S.failAt.slice() : S.failAt, raceStart: S.raceStart,
    session: fbClone(S.session, 0), wx: fbClone(S.wx, 0), sc: fbClone(S.sc, 0), scCount: S.scCount, qk: fbClone(S.qk, 0), fbLast: S.time });
  TRACK_WET = S.wet;
  W.fb.length = k + 1; W.fbUsed = (W.fbUsed || 0) + 1;
  for (const c of W.cars) c.savePose && c.savePose();
  trimReplay(W);
  return back;
}

// ---------------- Safety Car: leads the field round, no overtaking, the queue closes up, then it peels into the pits ----------------
function deploySC(W, why) {
  const S = W.session; if (W.role === 'guest' || S.type !== 'race' || S.state !== 'race' || W.flag) return;
  if (W.sc) return;
  W.vsc = null;
  const lead = (W.order || W.cars).find(c => !c.retired && !c.pitState && !c.finished); if (!lead) return;
  // it leaves the pit exit and is picked up by the leader
  W.sc = { s: (lead.s + 120) % W.T.L, v: 30, d: 0, t: 0, state: 'out', why, scCount: (W.scCount = (W.scCount || 0) + 1) };
  for (const P of W.players) { P.scAhead = null; P.scWarn = 0; }
  for (const c of W.cars) c.otArmed = c.otActive = false;
  W.onMessage && W.onMessage(null, `<b>SAFETY CAR DEPLOYED</b> · ${why}`);
}
function scSpeed(W, i) { const v = W.profile ? W.profile.v[i] : Math.min(88, pmCornerSpeed(W.T.lk[i], TYRE.mu0 * AI_MU_CAL, 800, 4.95)); return Math.max(20, Math.min(v * 0.62, 62)); }
// The queue has closed up: every running car within 80 m of the one in front of it (at most ~3 SC laps, for a straggler).
function scQueued(W) {
  const T = W.T, C = W.sc, b = W.cars.filter(c => !c.retired && !c.pitState && !c.finished && !c.hidden).map(c => fwdDist(T, c.s, C.s)).sort((x, y) => x - y);
  return b.every((d, k) => !k || d - b[k - 1] < 80);
}
function stepSC(W, h) {
  const C = W.sc; if (!C) return;
  if (W.role !== 'guest' && !driveSC(W, h)) return;
  scRules(W);
}
function driveSC(W, h) {                                       // false once the race has gone green
  const C = W.sc, T = W.T, i = trackIdx(T, C.s); C.t += h;
  const lead = (W.order || W.cars).find(c => !c.retired && !c.pitState && !c.finished);
  const gapLead = lead ? fwdDist(T, lead.s, C.s) : 999;
  let vt = scSpeed(W, i);
  if (C.state === 'out' && gapLead > 80 && gapLead < T.L / 2) vt *= 0.7;        // wait for the leader to catch up
  C.v += clamp(vt - C.v, -12 * h, 6 * h);
  C.s = (C.s + C.v * h) % T.L; C.d = T.lineD[i] * 0.3;
  if (C.state === 'out' && C.t > 70 && gapLead < 60 && (scQueued(W) || C.t > 3 * T.L / 40)) { C.state = 'in'; W.onMessage && W.onMessage(null, '<b>SAFETY CAR IN THIS LAP</b>'); }
  if (C.state === 'in') {
    const toEntry = fwdDist(T, C.s, T.pit.sEntry);
    if (toEntry < 8 || toEntry > T.L - 30) { C.state = 'gone'; C.goneAt = W.time; }
  }
  if (C.state === 'gone') {                                    // racing resumes when the leader crosses the line
    if (lead && fwdDist(T, (lead.s - lead.v * h + T.L) % T.L, 0.01) <= lead.v * h + 0.02) { W.sc = null; W.otResumeT = W.time + W.T.L / 60; W.onMessage && W.onMessage(null, '<b>GREEN FLAG</b> racing resumes'); return false; }
  }
  return true;
}
// Players: no overtaking under the Safety Car. A pass must be handed back within ~6 s, otherwise 5 s penalty.
// (A short grace period after deployment covers cars that were already alongside.)
function scRules(W) {
  const C = W.sc;
  for (const P of W.players) {
    if (P.pitState || P.retired || P.finished || C.t < 4) { P.scAhead = null; P.scOwed = null; continue; }
    const ahead = new Set(W.cars.filter(o => o !== P && !o.retired && !o.pitState && o.prog > P.prog).map(o => o.idx));
    const gone = o => !o || o.retired || o.pitState || o.finished || o.failing || o.spinOut || o.puncture;   // a car you can't give a place back to
    if (P.scOwed && gone(W.cars.find(c => c.idx === P.scOwed.idx))) P.scOwed = null;
    else if (P.scOwed) {
      if (ahead.has(P.scOwed.idx)) { P.scOwed = null; W.onMessage && W.onMessage(P, 'Place given back — thank you'); }
      else if (W.time - P.scOwed.t > 6) { givePenalty(W, P, 5, 'overtaking under the Safety Car'); P.scOwed = null; }
    } else if (P.scAhead) for (const idx of P.scAhead) if (!ahead.has(idx)) {
      const o = W.cars.find(c => c.idx === idx); if (gone(o)) continue;
      P.scOwed = { idx, t: W.time }; W.onMessage && W.onMessage(P, `NO OVERTAKING under the Safety Car — give the place back to ${o.driver.code}`);
      break;
    }
    P.scAhead = ahead;
  }
}

// ---------------- replay recording: every car's pose at 30 Hz, last 90 s (ring buffer) ----------------
function recordReplay(W) {
  if (W.time - (W.rpLast ?? -9) < 1 / 30) return; W.rpLast = W.time;
  const n = W.cars.length, F = 9, cap = 30 * 90;
  const R = W.rp || (W.rp = { buf: new Float32Array(cap * n * F), t: new Float64Array(cap), head: 0, count: 0, cap, n, F });
  const k = R.head, o = k * n * F;
  for (let i = 0; i < n; i++) {
    const c = W.cars[i], p = c.pose, b = o + i * F;
    R.buf[b] = p.x; R.buf[b + 1] = p.y; R.buf[b + 2] = p.h; R.buf[b + 3] = p.yaw; R.buf[b + 4] = p.pitch; R.buf[b + 5] = p.roll; R.buf[b + 6] = p.steer || 0; R.buf[b + 7] = p.spin || 0;
    R.buf[b + 8] = (c.hidden || (c.retired && !c.local && !c.brokenDown)) ? 0 : 1;
  }
  R.t[k] = W.time; R.head = (k + 1) % cap; R.count = Math.min(cap, R.count + 1);
}
function trimReplay(W) {                                       // after a flashback, forget the frames that no longer happened
  const R = W.rp; if (!R) return;
  while (R.count > 0 && R.t[(R.head - 1 + R.cap) % R.cap] > W.time + 1e-6) { R.head = (R.head - 1 + R.cap) % R.cap; R.count--; }
  W.rpLast = R.count ? R.t[(R.head - 1 + R.cap) % R.cap] : -9;
}

// ---------------- Virtual Safety Car ----------------
// Everyone holds ~60% of the racing-line speed; no overtaking. Players must not run faster than the VSC delta.
function vscSpeed(W, i) { const v = W.profile ? W.profile.v[i] : Math.min(88, pmCornerSpeed(W.T.lk[i], TYRE.mu0 * AI_MU_CAL, 800, 4.95)); return Math.max(18, v * 0.6); }
function deployVSC(W, why) {
  const S = W.session; if (W.role === 'guest' || S.type !== 'race' || S.state !== 'race' || W.flag) return;
  if (W.sc) return;                                             // the Safety Car already covers it
  if (W.vsc) { W.vsc.t = Math.max(W.vsc.t, 18); return; }
  W.vsc = { t: rand(26, 38), ending: false }; W.vscCount = (W.vscCount || 0) + 1;
  for (const P of W.players) { P.vscOver = 0; P.vscWarn = 0; P.vscDelta = 1.0; P.vscNeg = 0; }
  for (const c of W.cars) c.otArmed = c.otActive = false;
  W.onMessage && W.onMessage(null, `<b>VIRTUAL SAFETY CAR</b> · ${why}`);
}
function stepVSC(W, h) {
  if (!W.vsc) return;
  const V = W.vsc; if (W.role !== 'guest') V.t -= h;             // a guest's VSC ends when the host's does
  if (!V.ending && V.t < 6) { V.ending = true; W.onMessage && W.onMessage(null, '<b>VSC ENDING</b>'); }
  if (V.t <= 0) { W.vsc = null; W.onMessage && W.onMessage(null, '<b>GREEN FLAG</b> racing resumes'); return; }
  // As on a real steering wheel: a delta time against the FIA reference. Positive = slower than the minimum time (fine);
  // negative = too fast. Running negative for more than ~2 s in total brings a warning, then a 5 s penalty.
  for (const P of W.players) {
    if (P.pitState || P.retired || P.finished) continue;
    const ref = vscSpeed(W, trackIdx(W.T, P.s));
    P.vscDelta = clamp((P.vscDelta ?? 1) + h * (1 - P.v / ref), -5, 6);
    if (P.vscDelta < 0) {
      P.vscNeg = (P.vscNeg || 0) + h;
      if (P.vscNeg > 1.2 && !P.vscWarn) { P.vscWarn = 1; W.onMessage && W.onMessage(P, 'VSC DELTA NEGATIVE — slow down (warning)'); }
      if (P.vscNeg > 3 && P.vscWarn === 1) { P.vscWarn = 2; givePenalty(W, P, 5, 'exceeding the VSC delta'); }
    }
  }
}
// occasional mechanical failure for an AI car (stops at the roadside, brings out the VSC)
function stepFailures(W, h) {
  const S = W.session; if (W.role === 'guest' || S.type !== 'race' || S.state !== 'race') return;
  if (W.failAt === undefined) {               // real F1: about one mechanical retirement per Grand Prix (0, 1 or 2 is typical)
    W.failAt = [];
    const lam = S.laps >= 4 ? 0.9 * Math.min(1, S.laps / (W.T.def.laps || S.laps)) : 0, dur = S.laps * W.T.L / 60;
    let k = 0, p = Math.exp(-lam), cum = p; const u = Math.random();
    while (u > cum && k < 4) { k++; p *= lam / k; cum += p; }                       // Poisson draw of how many cars break down
    for (let j = 0; j < k; j++) W.failAt.push(W.time + rand(40, Math.max(60, dur * 0.9)));
    W.failAt.sort((a, b) => a - b);
  }
  if (!W.failAt.length || W.time < W.failAt[0]) return;
  W.failAt.shift();
  const pool = W.cars.filter(c => c.ai && !c.retired && !c.pitState && !c.finished); if (!pool.length) return;
  let u = Math.random() * pool.reduce((a, o) => a + (o.team.rel ?? 1), 0), c = pool[pool.length - 1];   // teams with newer power units break down more often
  for (const o of pool) if ((u -= o.team.rel ?? 1) < 0) { c = o; break; }
  const i = trackIdx(W.T, c.s), side = c.d > 0 ? 1 : -1;
  const why = ['power unit failure', 'hydraulics', 'gearbox failure', 'electrical problem'][Math.floor(Math.random() * 4)];
  c.failing = { side, why };                                     // loses drive: coasts down with brake lights, pulls off the line, then stops
  W.onMessage && W.onMessage(null, `<b>${c.driver.code}</b> is slowing on track — ${why}`);
}
// Gear, revs and pedals in the pit lane, where the car moves along a set path: for the engine sound, the dial and telemetry.
function pitRevs(P) {
  const sp = P.spec, k = 30 / Math.PI / sp.R, box = P.pitState === 2; let g = 1; while (g < 8 && P.v * sp.gears[g] * k > 11500) g++;
  P.gear = g; P.rpm = Math.max(sp.idle, P.v * sp.gears[g] * k); P.deployW = P.harvestW = P.kerb = 0;
  P.ctl = Object.assign({}, P.ctl, { thr: box ? 0 : 0.25, brk: 0 });
}
function stepLocalPlayer(W, P, h, input, racing) {
  if (!P.pitState && !P.retired && W.onMessage) {           // facing / driving the wrong way round the lap: warn the driver
    const ii = trackIdx(W.T, P.s), he = Math.cos(P.psi - Math.atan2(W.T.ty[ii], W.T.tx[ii]));
    P.wrongT = he < -0.35 && P.v > 2 ? (P.wrongT || 0) + h : 0;
    if (P.wrongT > 0.8 && W.time - (P.wrongMsgT ?? -9) > 3) { P.wrongMsgT = W.time; W.onMessage(P, 'WRONG WAY — turn the car around'); }
  }
  const T = W.T, prevS = P.s, SS = W.session, form = SS.state === 'formation', red = SS.state === 'red';
  if (P.retired) {                                            // retired while moving (broken suspension): coast to a stop at the side of the track
    if (P.retiring && P.vx > 0.5 && !P.pitState) {
      const raw = autopilot(P, T, W); raw.thr = 0; raw.brk = P.vx > 25 ? 0.4 : 0.08;
      const ctl = playerControls(P, raw, Object.assign({}, W.assists, { steer: true, abs: true, tc: 1, autoGear: true }), h);
      for (let k = 0; k < PHYS_SUB; k++) { P.step(h / PHYS_SUB, T, ctl); playerWalls(W, P); }
    }
    return;
  }
  const byAI = P === W.players[0] && (W.autopilot || typeof globalThis.ot26Driver === 'function') || P.autopilot;
  if (P.pitState && !byAI) pitDrive(W, P, h, input, (W.assistsFor && W.assistsFor(P)) || W.assists || {});
  else if (P.pitState) {                                      // the AI at the wheel: along the lane's set path
    if (P.pitFree) { P.pitFree = false; P.pitD0 = P.d; P.railT = 5; }
    pitStep(P, h, W); pitRevs(P); trackPose(P, T, h);
  }
  else if ((!racing && !form && !red) || (form && P.formParked)) {   // on the grid: brakes held, engine revs
    P.vx = P.vy = P.r = 0; P.w = [0, 0, 0]; P.rpm += ((input.thr > 0.1 ? 5000 + input.thr * 6500 : P.spec.idle) - P.rpm) * 0.08; P.gear = 1;
  } else if (form && (W.autopilot && P === W.players[0] || P.autopilot)) {   // AI driving the player's car: it drives the formation lap like the rest of the field
    if (!P.form) P.form = { dist: P.formDist || 0, delay: P.formDist ? 0 : 0.8 + (P.gridPos - 1) * 0.42, parked: false, stuck: 0 };
    aiFormationStep(P, h, W); P.formDist = P.form.dist; P.formParking = false;
    if (P.form.parked) { P.placeAt(T, P.formSlotS, P.startD, 0); P.formParked = true; } else P.placeAt(T, P.s, P.d, P.v);
    P.gear = P.v < 1 ? 1 : clamp(Math.ceil(P.v / 9), 1, 5);
    for (let k = 0; k < 4; k++) P.tyreT[k] += (COMPOUNDS[P.compound].opt - 22 - P.tyreT[k]) * h / 70;   // weaving and bursts of throttle put heat in the tyres
  } else if (form && P.formParking) {
    formationPark(W, P, h);
  } else {
    const auto = W.autopilot && P === W.players[0] || P.autopilot;
    const ext = !auto && P === W.players[0] && typeof globalThis.ot26Driver === 'function' ? extDriver(W, P) : null;
    const raw = auto ? autopilot(P, T, W) : ext || input;
    const A0 = (W.assistsFor && W.assistsFor(P)) || W.assists;
    const A = auto ? Object.assign({}, A0, { steer: true, tc: Math.max(1, A0.tc), abs: true, autoGear: true, autoAero: true }) : A0;
    const ctl = playerControls(P, raw, A, h);
    if (!byAI && A.autoLim && P.pitRequest && !form && !red) pitApproach(P, T, ctl);
    P.wearScale = W.wearScale;
    for (let k = 0; k < PHYS_SUB; k++) { P.step(h / PHYS_SUB, T, ctl); playerWalls(W, P); }
    if (input.ot) activateOvertake(P);
    if (form) formationPlayer(W, P, prevS);
    if (W.session.type === 'race' && W.session.state === 'race') {   // a car stopped on track for a while -> VSC
      P.stopT = P.v < 3 ? (P.stopT || 0) + h : 0;
      if (P.stopT > 4) { P.stopT = -30; deployVSC(W, 'Car stopped on track'); }
    }
    if (auto) {                                               // AI driver gets itself out of the gravel/wall
      P.stuckT = P.v < 2 ? (P.stuckT || 0) + h : 0;
      if (P.stuckT > 2.5) { P.stuckT = 0; P.placeAt(T, P.s, T.lineD[trackIdx(T, P.s)], 6); }
    }
    if (!form && !red) {                                       // drove into the pit-lane corridor beyond the wall line -> it's a pit stop
      const rel = T.pit.rel(trackIdx(T, P.s));
      if (auto && !P.pitRequest && rel < T.pit.rampIn && P.d * T.pit.sign > T.pit.wallOff + 0.5 && W.session.type !== 'quali') P.pitRequest = P.compound;
      if (!byAI && pitEntering(W, P)) { pitArrive(W, P); P.onPitExit = null; }
    }
    if (W.session.type !== 'race' && !P.pitState && !P.lowFuelCall && P.fuel0 && P.fuel < W.fuelPerLap * (W.qk && SS.type === 'quali' ? (Math.min(W.qk.part, 2) + 1) * QK_LAPS + 1 - P.lap : 1.25)) {   // practice/quali: called in to refuel (knockout: only if the part's laps would not be covered)
      P.lowFuelCall = true; if (!P.pitRequest) P.pitRequest = P.compound; W.onMessage && W.onMessage(P, 'BOX THIS LAP — fuel low, refuel in the garage');
    }
    if (byAI && P.pitRequest && !form && !red) {
      const f = fwdDist(T, prevS, T.pit.sEntry);
      const rel = T.pit.rel(trackIdx(T, P.s));
      if ((f > 0 && f <= fwdDist(T, prevS, P.s) + 0.01 && P.d * T.pit.sign > -4) || (rel < T.pit.rampIn * 0.8 && P.d * T.pit.sign > T.pit.wallOff + 0.5)) {
        P.nextCompound = P.pitRequest; P.v = Math.max(5, P.vx); enterPit(P, W);
        if ((W.autopilot && P === W.players[0] || P.autopilot) && !COMPOUNDS[P.nextCompound].wet !== !bestTyreFor(TRACK_WET + (P.wxBias || 0))) P.nextCompound = aiNextCompound(P, W);   // AI-driven: the track changed since the call
        P.onPitExit = () => { P.placeAt(T, P.s, P.d, P.v); P.pitRequest = null; };
      }
    }
    const pr = T.pit.rel(trackIdx(T, P.s)), pitCorridor = P.d * T.pit.sign > 0 && (pr < T.pit.rampIn + 20 || (pr > T.pit.len - T.pit.rampOut - 20 && pr < T.pit.len + 30) || (P.pitRequest && fwdDist(T, P.s, T.pit.sEntry) < 150));
    if (W.session.type === 'race' && W.session.state === 'race' && !P.finished) blackOrangeFlag(W, P, prevS);
    if (P.offTrack) P.lastOffT = W.time;
    if (P.offTrack && !P.wasOff && P.v > 12 && !pitCorridor && !form && !red) trackLimitOffence(W, P);   // crossing the line into/out of the pit lane is not a track-limits offence
    P.wasOff = P.offTrack;
    if (P.fuel <= 0 && P.v < 1) { P.stall = (P.stall || 0) + h; if (P.stall > 4 && !P.finished) { P.retired = true; W.onMessage && W.onMessage(P, 'OUT OF FUEL — retired'); } }
  }
  if (racing) updateTiming(W, P, prevS, h);
  if (!P.pitState || P.pitFree) P.updatePose(T);
  if (W.session.type !== 'race' && P.timing && !P.pitState) {           // ghost samples of the lap in progress
    const t = W.time - P.lapStart, r = P.ghostRec || (P.ghostRec = []);
    if (r.length && t < r[r.length - 1][0]) { if (t < 0.5) r.length = 0; else while (r.length && r[r.length - 1][0] > t) r.pop(); }   // new lap / flashback
    if (!r.length || t - r[r.length - 1][0] >= 0.05) { const q = P.pose; r.push([t, q.x, q.y, q.h, q.yaw, q.pitch, q.roll]); }
  }
  teleRecord(W, P);
  input.ot = false;
}

// ---------------- Telemetry: the local players' cars sampled at 20 Hz, for the CSV export and the lap trace ----------------
const TELE_COLS = ['time_s', 'lap', 'lap_time_s', 'dist_m', 'speed_kph', 'throttle', 'brake', 'steer_rad', 'gear', 'rpm', 'g_long', 'g_lat',
  'ers_mj', 'fuel_kg', 'tyre_temp_fl', 'tyre_temp_fr', 'tyre_temp_rl', 'tyre_temp_rr', 'tyre_wear_fl', 'tyre_wear_fr', 'tyre_wear_rl', 'tyre_wear_rr',
  'x_m', 'y_m', 'offset_m', 'off_track', 'in_pit'];
const TELE_HZ = 20, TELE_MAX = 150000;                         // 150k samples: over 2 hours, ~16 MB
function teleRecord(W, P) {
  const C = TELE_COLS.length, R = P.tele || (P.tele = { n: 0, buf: new Float32Array(4096 * C), laps: {} });
  while (R.n && R.buf[(R.n - 1) * C] > W.time + 1e-3) R.n--;    // a flashback rewound the clock: drop what it undid
  if ((R.n && W.time - R.buf[(R.n - 1) * C] < 1 / TELE_HZ - 1e-3) || R.n >= TELE_MAX) return;
  if ((R.n + 1) * C > R.buf.length) { const b = new Float32Array(R.buf.length * 2); b.set(R.buf); R.buf = b; }
  const c = P.ctl || {}, tT = P.tyreT, tW = P.tyreW;
  R.buf.set([W.time, P.lap, P.timing ? W.time - P.lapStart : NaN, P.s, P.v * 3.6, c.thr || 0, c.brk || 0, P.delta || 0, P.gear, P.rpm, P.gx || 0, P.gy || 0,
    P.soc / 1e6, P.fuel, tT[0], tT[1], tT[2], tT[3], tW[0], tW[1], tW[2], tW[3], P.pose.x, P.pose.y, P.d, P.offTrack ? 1 : 0, P.pitState ? 1 : 0], R.n++ * C);
}
// the samples of one lap: { d: distance, v: km/h, thr, brk } arrays (for the lap trace)
function teleLap(P, lap) {
  const R = P.tele, C = TELE_COLS.length, out = { d: [], v: [], thr: [], brk: [] };
  if (R) for (let k = 0; k < R.n; k++) { const o = k * C; if (R.buf[o + 1] !== lap || !(R.buf[o + 2] >= 0)) continue; out.d.push(R.buf[o + 3]); out.v.push(R.buf[o + 4]); out.thr.push(R.buf[o + 5]); out.brk.push(R.buf[o + 6]); }
  return out;
}
// CSV of every local player's telemetry, one row per sample; each row also carries its lap's final time and validity
const NL = String.fromCharCode(10);                            // (no backslash escapes: the headless tests eval this file inside a template string)
function teleCSV(W) {
  const C = TELE_COLS.length, lines = ['driver,' + TELE_COLS.join(',') + ',lap_final_s,lap_valid'];
  for (const P of W.players) {
    const R = P.tele; if (!R) continue;
    const name = String(P.driver.name).split(NL).join(' ').replace(/[",]/g, ' ');
    for (let k = 0; k < R.n; k++) {
      const o = k * C, row = [name];
      for (let j = 0; j < C; j++) { const v = R.buf[o + j]; row.push(Number.isFinite(v) ? +v.toFixed(j === 0 || j >= 22 ? 3 : j === 9 ? 0 : 4) : ''); }
      const L = R.laps[R.buf[o + 1]]; row.push(L ? L.t.toFixed(3) : '', L ? (L.valid ? 1 : 0) : '');
      lines.push(row.join(','));
    }
  }
  return lines.join(NL);
}

// ---------------- Your own driver: set window.ot26Driver = obs => ({ thr, brk, steer }) to drive player 1's car ----------------
// obs is in track coordinates: s along the lap, d to the left of the centre line, heading relative to the track (rad, + = left),
// the track ahead every 10 m (curvature, + = left, and the racing line's offset). thr/brk 0..1, steer -1 (right) .. 1 (left).
// The car's own aids (steering assist, traction control, ABS, auto gears) apply as set in the pause menu.
function extDriver(W, P) {
  const T = W.T, i = trackIdx(T, P.s), obs = {
    t: W.time, lap: P.lap, s: P.s, d: P.d, v: P.v, vx: P.vx, vy: P.vy, yawRate: P.r, heading: _wrapA(P.psi - Math.atan2(T.ty[i], T.tx[i])),
    widthLeft: T.wl[i], widthRight: T.wr[i], lineD: T.lineD[i], gear: P.gear, rpm: P.rpm, offTrack: P.offTrack, trackLength: T.L,
    ahead: Array.from({ length: 20 }, (_, k) => { const j = trackIdx(T, P.s + (k + 1) * 10); return { dist: (k + 1) * 10, curvature: T.kappa[j], lineD: T.lineD[j] }; })
  };
  let r;
  try { r = globalThis.ot26Driver(obs); } catch (e) { console.error('ot26Driver threw, control handed back:', e); globalThis.ot26Driver = null; return null; }
  const f = (x, lo) => clamp(Number.isFinite(+x) ? +x : 0, lo, 1);   // untrusted output: numbers only, inside the input range
  return { thr: f(r && r.thr, 0), brk: f(r && r.brk, 0), steer: f(r && r.steer, -1) };
}

function worldStep(W, h, inputs) {
  if (!Array.isArray(inputs)) inputs = [inputs];
  const S = W.session, T = W.T, guest = W.role === 'guest';
  W.tick++; W.time += h;
  for (const c of W.cars) c.savePose();
  if (W.net) W.net.preStep(W, h);
  if (S.type === 'race' && !guest) {
    if (S.state === 'preform') { S.t -= h; if (S.t <= 0) { S.state = 'formation'; S.formT = 0; W.onMessage && W.onMessage(null, '<b>FORMATION LAP</b> — follow the car ahead, no overtaking, then line up in your grid slot'); } }
    else if (S.state === 'formation') { S.formT += h; stepFormationEnd(W, h); }
    else if (S.state === 'red') stepRedFlag(W, h);
    else if (S.state === 'grid') {
      S.t -= h;
      if (W.net && W.time < 30 && S.t < 6 && W.cars.some(c => c.net && !c.lastSeen && !c.retired)) S.t = 6;   // a guest is still loading the circuit: hold the start, for 30 s at most
      if (S.blue && !S.blueSaid && S.t < 5.5) { S.blueSaid = true; W.onMessage && W.onMessage(null, 'GRID PANELS FLASH BLUE — the start is 5 seconds away'); }
      if (S.t <= 0) { S.state = 'lights'; S.lights = 0; S.t = 0.9; S.blue = false; S.blueSaid = false; }
    }
    else if (S.state === 'lights') {
      S.t -= h;
      if (S.t <= 0) {
        if (S.lights < 5) { S.lights++; S.t = S.lights === 5 ? rand(0.5, 2.4) : 1.0; W.onLight && W.onLight(S.lights); }
        else {
          S.state = 'race'; S.lights = 0; if (!W.restart) W.raceStart = W.time; W.restart = false; W.onMessage && W.onMessage(null, W.redCount ? 'LIGHTS OUT — the race is back on!' : 'LIGHTS OUT — GO!');
          for (const c of W.cars) if (c.ai) { c.react = rand(0.15, 0.30); c.launch = rand(0.92, 1.0); }
        }
      }
    }
  }
  const racing = S.type !== 'race' || S.state === 'race' || S.state === 'finished';
  const rolling = S.state === 'formation' || S.state === 'red';            // cars move, but no timing / racing rules
  W.players.forEach((P, k) => stepLocalPlayer(W, P, h, inputs[k] || inputs[0], racing));
  // ---------------- AI (authoritative side only) ----------------
  for (const c of W.cars) {
    if (!c.ai || c.retired) continue;
    if (S.state === 'formation') { aiFormationStep(c, h, W); trackPose(c, T, h); continue; }
    if (S.state === 'red') { aiStep(c, h, W); trackPose(c, T, h); continue; }
    if (!racing) { trackPose(c, T, 0); continue; }
    const prevS = c.s;
    if ((W.tick + c.idx) % 3 === 0) aiTraffic(c, W, h * 3);
    aiStep(c, h, W);
    if (c.otArmed && T.aero[trackIdx(T, c.s)]) activateOvertake(c);   // within 1 s at detection: use it to close the gap, not only once already alongside
    if (c.wantPit && !c.pitState) { const f = fwdDist(T, prevS, T.pit.sEntry); if (f > 0 && f <= fwdDist(T, prevS, c.s) + 0.01) enterPit(c, W); }
    updateTiming(W, c, prevS, h);
    trackPose(c, T, h);
  }
  if (W.tick % 6 === 0) computeWake(W);
  if (racing && S.type === 'race') { stepFailures(W, h); stepVSC(W, h); stepSC(W, h); stepFlags(W, h); if (S.state === 'race') stepPassRules(W, h); }
  else if (S.type === 'race' && rolling) stepFlags(W, h);
  if (W.sc) W.scCar = Object.assign(W.scCar || { ai: false, brk: 0, brkLight: 0, isSC: true }, { s: W.sc.s, d: W.sc.d, v: W.sc.v, gone: W.sc.state === 'gone' }); else W.scCar = null;
  if (racing) stepWeather(W, h);
  if ((racing || rolling) && S.type === 'race') { if (!guest) resolveAICollisions(W); playerCarCollisions(W); }
  if (W.tick % 12 === 0) { if (guest) { W.order = W.cars.slice().sort((a, b) => (a.pos || 99) - (b.pos || 99)); } else computeOrder(W); }
  if (W.net) W.net.postStep(W, h);
  // ---------------- session end ----------------
  if (S.type === 'race' && S.state === 'race' && W.players.length && W.players.every(P => P.finished || P.retired)) { S.state = 'finished'; S.endT = W.time; }
  const P0 = W.players[0];
  if (S.type === 'quali' && S.state === 'running' && W.role !== 'guest') stepAiQuali(W);
  if (S.type === 'quali' && W.qk && P0 && P0.lap > (W.qk.part + 1) * QK_LAPS && S.state === 'running' && W.role !== 'guest') qkEndPart(W);
  for (const c of W.cars) {                                    // measured motion of every car (what a driver sees ahead of them)
    c.dRate = c._dPrev == null ? 0 : (c.d - c._dPrev) / h; c._dPrev = c.d;
    const acc = c._vPrev == null ? 0 : (c.v - c._vPrev) / h; c._vPrev = c.v; c.accEst = (c.accEst || 0) + (acc - (c.accEst || 0)) * 0.25;
  }
  if (racing) { recordFlashback(W); recordReplay(W); }
}

// Classification at the end of a race: finished cars by time (+penalties), others extrapolated.
function raceClassification(W) {
  if (W.role === 'guest' && W.netResults) return W.netResults.map(r => Object.assign({}, r, { car: W.cars.find(c => c.idx === r.idx) }));
  stewardDecide(W, true);                                         // incidents still under investigation are decided before the result stands
  const L = W.T.L, laps = W.session.laps, now = W.time - W.raceStart;
  const rows = W.cars.map(c => {
    const dnf = c.retired && !c.finished;                        // a car that took the flag is classified, whatever happens on the cool-down lap
    let t = c.finished ? c.finishTime : NaN, est = false, n = c.finished ? (c.finishLaps ?? laps) : dnf ? Math.max(0, c.lap) : laps;
    if (!c.finished && !dnf) {                                   // still running: projected to the line it takes the flag at
      if (W.flag) n = Math.min(laps, c.lap + 1);
      const avg = Math.max(10, c.prog / Math.max(1, now)); t = now + (n * L - c.prog) / avg; est = true;
    }
    return { car: c, idx: c.idx, dnf, total: (dnf || c.dsq ? Infinity : t + c.penalty), est, laps: n };
  });
  // A car that stopped after 90 % of the winner's distance (whole laps) is classified, and can score.
  const win = Math.max(0, ...rows.filter(r => !r.dnf).map(r => r.laps)); for (const r of rows) r.nc = r.dnf && (!win || r.laps < Math.floor(win * 0.9));
  // disqualified cars last, then unclassified ones (by laps run), then laps completed, then time (a lapped car is behind the whole lead lap)
  const out = r => r.car.dsq ? 2 : r.nc ? 1 : 0;
  rows.sort((a, b) => out(a) - out(b) || (out(a) === 2 ? 0 : b.laps - a.laps) || (a.total === b.total ? 0 : a.total - b.total));
  const lead = rows[0].total, leadLaps = rows[0].laps;
  rows.forEach((r, k) => { r.pos = k + 1; r.gap = r.total - lead; r.lapsDown = out(r) ? 0 : Math.max(0, leadLaps - r.laps); r.points = r.nc || r.car.dsq ? 0 : ((W.sprint ? SPRINT_POINTS : POINTS)[k] || 0); });
  let fl = null; for (const r of rows) if (!fl || r.car.bestLap < fl.car.bestLap) fl = r;
  if (fl && fl.pos <= 10 && W.session.laps >= 5) fl.fastest = true;
  return rows;
}
function qualiClassification(W) {
  if (W.qk && W.aiQ) { while (W.qk.part <= 2) qkEndPart(W, true); }   // ended early: the parts still to run are decided by the AI times
  else if (!W.aiQuali) { W.aiQuali = {}; for (const e of W.entries) if (!e.human) W.aiQuali[e.idx] = aiQualiLap(W, e); }
  const rows = qualiRows(W), best = rows[0].time;
  rows.forEach((r, k) => { r.pos = k + 1; r.gap = r.time - best; });
  return rows;
}

// ---------------- Formation lap ----------------
// The field leaves the grid in order behind the pole-sitter, at a steady pace (weaving on the straights to warm the
// tyres), no overtaking, and each car stops in its own grid slot. When everyone is lined up the grid panels flash blue
// (the 2026 pre-start warning) and the five red lights come on.
function aiFormationStep(car, dt, W) {
  const T = W.T, L = T.L, i = trackIdx(T, car.s);
  const F = car.form || (car.form = { dist: 0, delay: 0.8 + (car.gridPos - 1) * 0.42, parked: false, stuck: 0 });
  car.lockup = 0; car.spinOut = null; car.failing = null;
  if (F.parked) { car.v = 0; car.thr = 0; car.brk = 1; car.brkLight = 1; car.rpm = 7000; return; }
  if (F.delay > 0) { F.delay -= dt; car.v = 0; car.rpm = 6500; return; }
  const toSlot = fwdDist(T, car.s, car.formSlotS), approach = F.dist > L * 0.55 && toSlot < 400;
  const mu0 = car.muEff ? car.muEff() : TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS[car.compound] || COMPOUNDS.M);
  const plan = aiSpeedPlan(T, car.s, car.v, mu0 * (T.grip || 1) * 0.75, car.spec, car.mass, car.late || 0, car.pcache || (car.pcache = {}));
  let vCap = Math.min(plan.vHere * 0.72, 50), passBy = null;
  for (const o of W.cars) {                                       // keep station on the car ahead (no overtaking)
    if (o === car || o.retired || o.pitState) continue;
    const gap = fwdDist(T, car.s, o.s); if (gap > 90 || Math.abs(o.d - car.d) > 3.4 && (F.dist < 60 || approach)) continue;   // the other grid column only matters leaving or parking: on the lap, weaving cars swing back into line
    const oParked = o.ai ? o.form && o.form.parked : o.formParked;
    if (approach && oParked && gap > toSlot) continue;            // a car already in a slot beyond ours is not in the way
    // a car that started behind us, or one that is crawling / stalled, may be passed to get back into grid order
    const onLap = F.dist > 60;                                   // queueing to pull away from the grid is not being held up
    if (!oParked && !approach && onLap && ((o.gridPos > car.gridPos && o.v < car.v + 1) || (o.v < 2 && F.stuck > 4))) { if (gap < 45 && (!passBy || gap < passBy.gap)) passBy = { o, gap }; continue; }
    const room = gap - (approach ? 7 : 22);                    // never faster than the speed it can still stop from behind the car ahead
    vCap = Math.min(vCap, room >= 0 ? Math.sqrt(o.v * o.v + 2 * 8 * room) : Math.max(0, o.v + room * 0.5));
  }
  if (approach) vCap = Math.min(vCap, Math.sqrt(2 * 4.5 * Math.max(0, toSlot - 0.15)));
  const a = car.v < vCap ? Math.min(4.5, (vCap - car.v) * 2) : Math.max(-14, (vCap - car.v) * 4);
  car.v = Math.max(0, car.v + a * dt); car.thr = a > 0.2 ? 0.45 : 0; car.brk = a < -2 ? 0.7 : 0; car.brkLight = car.brk > 0.3 ? 1 : 0;
  F.stuck = car.v < 0.4 && F.dist > 60 ? F.stuck + dt : approach && car.v < 0.4 ? F.stuck + dt : 0;
  let want = T.lineD[i];
  if (!approach && Math.abs(T.lk[i]) < 1 / 400 && car.v > 15) want += Math.sin(W.time * 1.7 + car.idx * 1.3) * 2.2;   // weaving: heat in the tyres
  if (passBy) { const o = passBy.o, room = (T.wl[i] - o.d) > (o.d + T.wr[i]) ? 1 : -1; want = o.d + room * 3.4; if (Math.abs(car.d - o.d) < 2.6 && passBy.gap < 9) vCap = Math.min(vCap, Math.max(o.v, 4)); }
  if (approach || F.dist < 40) want = car.startD;              // the field leaves the grid in its two columns
  want = clamp(want, -T.wr[i] + 1.2, T.wl[i] - 1.2);
  for (const o of W.cars) {                                       // never move across into a car alongside: fall into line when there is room
    if (o === car || o.retired || o.pitState) continue;
    const g = fwdDist(T, car.s, o.s), along = g > L / 2 ? g - L : g, side = Math.sign(want - car.d);
    if (!side || Math.abs(along) > 7.5) continue;
    const rel = (o.d - car.d) * side; if (rel > 0 && rel < Math.abs(want - car.d) + 2.4) want = car.d + side * Math.max(0, rel - 2.4);
  }
  const maxLat = Math.min(2.5, 0.2 + 0.15 * car.v);
  car.latV = clamp((want - car.d) * 1.2, -maxLat, maxLat); car.d += car.latV * dt;
  const ds = car.v * dt; car.s = (car.s + ds) % L; F.dist += ds;
  if (approach && (toSlot < 0.35 || toSlot > L - 20 || (F.stuck > 3 && toSlot < 150))) {   // in the slot (or nudged into it if something blocks the way)
    car.s = car.formSlotS; car.d = car.startD; car.dTarget = car.startD; car.v = 0; car.latV = 0; F.parked = true;
  }
  const c = COMPOUNDS[car.compound]; if (car.ai) for (let k = 0; k < 4; k++) car.tyreT[k] += (c.opt - 18 - car.tyreT[k]) * dt / 60;
  car.rpm = 6500 + car.v * 70;
}
function formationPlayer(W, P, prevS) {
  const T = W.T, L = T.L, mv = fwdDist(T, prevS, P.s);
  if (mv < 60) P.formDist = (P.formDist || 0) + mv;
  const toSlot = fwdDist(T, P.s, P.formSlotS);
  if (!P.formParking && !P.formParked && P.formDist > L * 0.55 && toSlot < 140) { P.formParking = true; W.onMessage && W.onMessage(P, `Lining up on the grid — slot P${P.gridPos}`); }
}
function formationPark(W, P, h) {                              // the last 140 m: the car is guided into its grid slot
  const T = W.T, toSlot = fwdDist(T, P.s, P.formSlotS), passed = toSlot > T.L - 40;
  let vT = passed ? 0 : Math.min(Math.max(P.v, 7), Math.sqrt(2 * 5 * Math.max(0, toSlot - 0.2))), blocked = false;
  for (const o of W.cars) {                                    // never drive into a car that is in the way
    if (o === P || o.retired || o.pitState) continue;
    const gap = fwdDist(T, P.s, o.s); if (gap > 70 || gap >= toSlot + 3 || Math.abs(o.d - P.d) > 2.4) continue;
    vT = Math.min(vT, Math.sqrt(2 * 6 * Math.max(0, gap - 7))); if (gap < 9.5) blocked = true;
  }
  P.formBlock = blocked && P.v < 1 ? (P.formBlock || 0) + h : 0;
  const v = Math.max(0, P.v + clamp(vT - P.v, -10 * h, 4 * h)), ds = passed ? 0 : Math.min(v * h, toSlot);
  if (passed || toSlot < 0.35 || (v < 0.05 && toSlot < 2) || P.formBlock > 2) { P.placeAt(T, P.formSlotS, P.startD, 0); P.formParked = true; P.formParking = false; P.gear = 1; return; }
  P.placeAt(T, P.s + ds, P.d + clamp(P.startD - P.d, -1.6 * h, 1.6 * h), v);
  P.rpm = 6000 + v * 90;
}
function stepFormationEnd(W, h) {
  const T = W.T, cars = W.cars.filter(c => !c.retired);
  if (W.session.formT > T.L / 18 + 90) for (const c of cars) {   // never let a formation lap hang: anyone still out is put in their slot
    if (c.ai && !(c.form && c.form.parked)) { c.s = c.formSlotS; c.d = c.startD; c.dTarget = c.startD; c.v = 0; c.latV = 0; c.form = Object.assign(c.form || {}, { parked: true }); trackPose(c, T, 0); }
    if (c.local && !c.formParked) { c.pitState = 0; c.placeAt(T, c.formSlotS, c.startD, 0); c.formParked = true; c.formParking = false; }
  }
  const aiDone = cars.every(c => !c.ai || (c.form && c.form.parked)), done = aiDone && cars.every(c => !c.local || c.formParked);
  if (!done) {
    if (aiDone) {                                             // a driver still out on the lap long after the field lined up is put on the grid
      W.formWait = (W.formWait || 0) + h;
      if (W.formWait > 40) for (const P of W.players) if (!P.formParked && !P.retired) { P.pitState = 0; P.placeAt(T, P.formSlotS, P.startD, 0); P.formParked = true; P.formParking = false; W.onMessage && W.onMessage(P, 'Car placed on its grid slot'); }
    }
    return;
  }
  for (const c of cars) {                                     // everybody is on the grid: the race starts from here
    c.lap = -1; c.cp = 2; c.timing = false; c.prog = c.s - T.L; c.lastMark = -1; if (c.markT) c.markT.fill(0);
    c.v = 0; if (c.local) { c.vx = c.vy = c.r = 0; c.wrongT = 0; } c.form = null; c.formParked = false;
  }
  for (const P of W.players) P.flagState = '';
  W.session.state = 'grid'; W.session.t = 6.5; W.session.blue = true; W.session.blueSaid = false;
}

// ---------------- Black and orange flag: a car with loose bodywork must pit for repairs ----------------
function blackOrangeFlag(W, P, prevS) {
  const T = W.T, w = P.wingD, hang = !!w && ((w[0] >= 0.3 && w[0] < 0.7) || (w[1] >= 0.3 && w[1] < 0.7));
  if (P.pitState) return;
  if (hang && !P.boFlag) { P.boFlag = { t: W.time, miss: 0 }; if (!P.pitRequest) P.pitRequest = P.compound; P.pitWing = true; W.onMessage && W.onMessage(P, 'BLACK & ORANGE FLAG — loose bodywork: box this lap for a new front wing'); }
  if (!hang && P.boFlag) { P.boFlag = null; return; }          // the loose piece has gone: nothing left hanging off
  if (!P.boFlag) return;
  const f = fwdDist(T, prevS, T.pit.sEntry), mv = fwdDist(T, prevS, P.s);
  if (f > 0 && f <= mv && mv < 60) {                          // drove past the pit entry
    P.boFlag.miss++;
    if (P.boFlag.miss === 1) { W.onMessage && W.onMessage(P, 'BLACK & ORANGE FLAG — pit NEXT lap or you will be disqualified'); if (!P.pitRequest) P.pitRequest = P.compound; }
    else { P.retired = true; P.dsq = true; P.vx = P.vy = P.r = 0; W.onMessage && W.onMessage(P, 'BLACK FLAG — disqualified for ignoring the black & orange flag'); }
  }
}

// ---------------- Overtaking rules: leaving the track to gain a place, passing under yellow ----------------
// As in a real race the driver is told to hand the place back; if it isn't given back within 10 s, 5 s penalty.
function stepPassRules(W, h) {
  if (W.sc && W.sc.state !== 'gone') return;                  // the Safety Car has its own rule
  for (const P of W.players) {
    if (P.retired || P.finished || P.pitState) { P.passWatch = null; P.owed = null; continue; }
    if (P.owed) {
      const o = W.cars.find(c => c.idx === P.owed.idx);
      if (!o || o.retired || o.pitState || o.finished) P.owed = null;
      else if (o.prog > P.prog) { P.owed = null; W.onMessage && W.onMessage(P, 'Place given back — no further action'); }
      else if (W.time - P.owed.t > 10) { givePenalty(W, P, 5, P.owed.why); P.owed = null; }
    }
    if (W.tick % 4) continue;
    const near = new Set();
    for (const o of W.cars) { if (o === P || o.retired || o.pitState || o.finished) continue; const dp = o.prog - P.prog; if (dp > 0 && dp < 120) near.add(o.idx); }
    if (P.passWatch && !P.owed) for (const idx of P.passWatch) {
      if (near.has(idx)) continue;
      const o = W.cars.find(c => c.idx === idx); if (!o || o.retired || o.pitState || o.finished || o.prog > P.prog || P.prog - o.prog > 60) continue;
      if (o.spinOut || o.failing || o.puncture || o.v < P.v * 0.55) continue;   // passing a stricken car is fair
      const off = W.time - (P.lastOffT ?? -99) < 1.2, why = off ? 'leaving the track and gaining an advantage' : P.flagState === 'yellow' ? 'overtaking under yellow flags' : null;
      if (!why) continue;
      if (P.owed && (W.cars.find(c => c.idx === P.owed.idx) || o).prog <= o.prog) continue;   // several places gained: give them all back (drop behind the last car passed)
      P.owed = { idx, t: W.time, why, code: o.driver.code, off };
    }
    if (P.owed && P.owed.t === W.time) W.onMessage && W.onMessage(P, `${P.owed.off ? 'You gained a place off the track' : 'Overtake under YELLOW'} — give the place back to ${P.owed.code}`);
    P.passWatch = near;
  }
}

// ---------------- Red flag ----------------
// A big accident (or several at once) stops the race: everyone slows and returns to the pit lane, teams may change
// tyres and repair damage, and the race resumes with a standing start from the grid in the running order.
function redFlagCheck(W, why) {
  const S = W.session;
  if (W.role !== 'solo' || S.type !== 'race' || S.state !== 'race' || W.flag || (W.redCount || 0) >= 1) return false;
  const lead = (W.order || W.cars).find(c => !c.retired); if (!lead || S.laps - lead.lap <= 2) return false;
  W.redCount = (W.redCount || 0) + 1; W.vsc = null; W.sc = null; W.scCar = null;
  W.redFlag = { t: 0, why };
  S.state = 'red';
  W.onMessage && W.onMessage(null, `<b>RED FLAG</b> — race suspended · ${why}`);
  return true;
}
function stepRedFlag(W, h) {
  const R = W.redFlag; if (!R) return; R.t += h;
  if (R.t < 7) return;
  const T = W.T, L = T.L, S = W.session;
  for (const c of W.cars) if (c.failing) { c.failing = null; c.retired = true; c.brokenDown = false; }
  const order = (W.order || W.cars).filter(c => !c.retired), n = Math.max(0, order.length ? order[0].lap : 0);
  order.forEach((car, k) => {
    const s = (L - 12 - k * 8) % L, i = trackIdx(T, s), side = k % 2 === 0 ? 1 : -1, d = clamp(T.lineD[i] * 0.3 + side * 2.3, -T.wr[i] + 1.3, T.wl[i] - 1.3);
    car.pitState = 0; car.tunH = 0; car.wantPit = false; car.onPitExit = null; car.spinOut = null; car.spinYaw = 0; car.react = 0; car.passSide = 0; car.passTarget = null; car.follow = false; car.yellow = false;
    car.lap = n - 1; car.cp = 2; car.timing = false; car.prog = (n - 1) * L + s; car.lastMark = -1; if (car.markT) car.markT.fill(0);   // lapped cars rejoin the lead lap
    car.wingD = [0, 0]; car.floorDmg = 0; car.flat = null; car.puncture = false; car.boFlag = null; car.owed = null; car.scOwed = null;
    if (car.susp && !car.susp.broken) { car.susp = null; car.suspPull = 0; }
    updateDamage(car);
    const owes = W.needTwo && car.used.size < 2;                    // teams use the free tyre change to tick off the second compound
    car.fitTyres(car.ai ? aiNextCompound(car, W) : (car.pitRequest || (owes ? aiNextCompound(car, W) : car.compound))); car.pitRequest = null; car.nextCompound = null;
    car.gridPos = k + 1; car.startD = d; car.formSlotS = s;
    if (car.local) { car.placeAt(T, s, d, 0); car.gear = 1; } else { car.s = s; car.d = d; car.dTarget = d; car.v = 0; car.latV = 0; trackPose(car, T, 0); }
    car.savePose && car.savePose();
  });
  W.redFlag = null; W.restart = true; W.fb && (W.fb.length = 0);
  for (const P of W.players) P.flagState = '';
  S.state = 'grid'; S.t = 7; S.blue = true; S.blueSaid = false; S.lights = 0;
  W.camCut = true;
  W.onMessage && W.onMessage(null, 'Cars in the pit lane — new tyres and repairs allowed · <b>STANDING RESTART</b> from the grid');
}
