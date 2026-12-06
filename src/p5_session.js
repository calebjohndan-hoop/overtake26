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
  P.x = _pp.x + _pp.nx * car.d; P.y = _pp.y + _pp.ny * car.d; P.h = _pp.h - car.d * Math.tan(_pp.bank || 0);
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
  P.pitch = Math.atan(_pp.slope) - (car.gLong || 0) * 0.006;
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
    Object.assign(this, c.meta);
    if (this.usedStr !== c.meta.usedStr) { this.used = new Set(c.meta.usedStr.split('')); }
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
  const f = a[12], nf = x => x < 0 ? (x === -1 ? NaN : x) : x;
  return { idx: a[0], x: a[1], y: a[2], h: a[3], yaw: a[4], pitch: a[5], roll: a[6], steer: a[7], s: a[8], d: a[9], v: a[10], aero: a[11],
    meta: { brkLight: f & 1, harvestFlag: !!(f & 2), pitState: (f >> 2) & 3, retired: !!(f & 16), finished: !!(f & 32), otActive: !!(f & 64), hidden: !!(f & 128),
      compound: a[13], rpm: a[14], lap: a[15], pos: a[16], interval: nf(a[17]), gap: nf(a[18]), lapsDown: a[19], stops: a[20], bestLap: a[21] > 0 ? a[21] : Infinity,
      lastLap: a[22], penalty: a[23], gear: a[24], thr: a[25], finishTime: a[26], usedStr: a[27], prog: a[28], netWear: a[29] / 100, tlWarn: a[30] } };
}

function estimateRaceFuelPerLap(T) {
  const team = TEAMS[0], sim = new AICar(team, team.drivers[0], -1);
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
  const pace = e => e.team.power + e.team.aero - e.team.drag + (e.human ? 0.985 : e.driver.skill);
  const order = entries.slice().sort((a, b) => pace(b) - pace(a) + (Math.random() - 0.5) * 0.012);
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
  const fullLaps = cfg.trackDef.laps || 50;
  if (cfg.type === 'race') {
    W.wearScale = cfg.wearMode === 'real' ? 1 : clamp(fullLaps / Math.max(1, cfg.laps), 1, 8);
    W.needTwo = cfg.laps >= 8 && TRACK_WET === 0 && cfg.weather !== 'changing';   // the two-compound rule does not apply in a wet race
  }
  if (cfg.weather === 'changing') W.wx = makeWeatherPlan(W, cfg);
  W.entries = buildEntries(cfg);
  W.fuelPerLap = cfg.fuelPerLap || estimateRaceFuelPerLap(T);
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
  computeOrder(W);
  return W;
}

function setupSolo(W) {
  const T = W.T, P = W.players[0];
  P.fitTyres(W.cfg.startCompound || 'S'); P.tyreT = [TYRE.blanketC, TYRE.blanketC, TYRE.blanketC, TYRE.blanketC];
  P.fuel = P.fuel0 = W.session.type === 'quali' ? Math.max(4, W.fuelPerLap * 3.2) : Math.max(12, W.fuelPerLap * 10);
  P.soc = REGS.esCapacityMJ * 1e6;
  P.boxRel = T.pit.boxStart + P.boxIndex * T.pit.boxSpacing;           // start in the garage, roll out along the pit lane
  P.s = (T.pit.sEntry + P.boxRel) % T.L; P.d = T.pit.sign * (T.pit.laneOff + 3.4); P.v = 0; P.pitState = 3; P.pitD0 = P.d;
  P.cp = 0; P.lap = 0; P.timing = false;
  P.onPitExit = () => { P.placeAt(T, P.s, P.d, P.v); };
  trackPose(P, T, 0); P.savePose();
  W.session.state = 'running'; W.session.maxLaps = W.session.type === 'quali' ? 6 : 999;
  if (W.session.type === 'quali') { W.aiQuali = null; W.aiQ = null; }
}
// Qualifying is live: each AI driver's flying lap is simulated in the background (one every few ticks) and posted on
// the timing board during the session - a first run, then an improved second run - as in a real qualifying hour.
function stepAiQuali(W) {
  const Q = W.aiQ || (W.aiQ = { todo: W.entries.filter(e => !e.human), final: {}, plan: {}, show: {} });
  W.aiQuali = Q.show;
  if (Q.todo.length && W.tick % 20 === 0) {
    const e = Q.todo.shift(), c = new AICar(e.team, e.driver, e.idx); c.skill = e.driver.skill;
    const t = simulateFlyingLap(W, c) * (1 + (srand() - 0.5) * 0.004), ref = W.T.L / 52;
    Q.final[e.idx] = t; Q.plan[e.idx] = [ref * (1.3 + srand() * 2.2), ref * (4.2 + srand() * 2.3), t * (1.003 + srand() * 0.007)];
  }
  if (W.tick % 30 === 0) for (const k in Q.plan) { const [a, b, first] = Q.plan[k]; if (W.time > b) Q.show[k] = Q.final[k]; else if (W.time > a) Q.show[k] = first; }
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
}

// Penalties: P.penalty = seconds still to serve. Served by waiting in the pit box at the next stop
// (P.penServed), otherwise added to the race time at the flag, as in the F1 Sporting Regulations.
function givePenalty(W, P, sec, why) {
  P.penalty = (P.penalty || 0) + sec; P.penTotal = (P.penTotal || 0) + sec;
  W.onMessage && W.onMessage(P, `${sec} SECOND TIME PENALTY — ${why}`);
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
  if (S.type !== 'race' || S.state !== 'race') { for (const P of W.players) P.flagState = ''; return; }
  if (W.tick % 15 === 0) W.stopped = W.cars.filter(c => !c.pitState && !c.finished && (c.brokenDown || (!c.retired && c.v < 6 && W.time - W.raceStart > 8)));
  const st = W.stopped || [];
  const yellowAhead = c => st.some(o => { if (o === c) return false; const d = fwdDist(T, c.s, o.s); return d > 0.5 && d < 320; });
  if (W.tick % 30 === 0) for (const c of W.cars) if (c.ai && !c.retired) c.yellow = yellowAhead(c);
  for (const P of W.players) {
    if (P.retired || P.finished || P.pitState) { P.flagState = ''; continue; }
    let f = W.sc && W.sc.state !== 'gone' ? 'sc' : W.vsc ? 'vsc' : yellowAhead(P) ? 'yellow' : '';
    if (!f) for (const o of W.cars) {
      if (o === P || o.retired || o.pitState || o.finished) continue;
      if (o.prog - P.prog > L * 0.5 && fwdDist(T, o.s, P.s) < Math.max(25, o.v * 1.0)) { f = 'blue'; break; }
    }
    P.flagState = f;
    if (f === 'blue') {
      P.blueT = (P.blueT || 0) + h;
      if (P.blueT > 12 && !P.blueWarned) { P.blueWarned = true; W.onMessage && W.onMessage(P, 'BLUE FLAGS — let the faster car through (warning)'); }
      if (P.blueT > 24) { P.blueT = 0; P.blueWarned = false; givePenalty(W, P, 5, 'ignoring blue flags'); }
    } else P.blueT = Math.max(0, (P.blueT || 0) - h * 0.5);
  }
}

// ---------------- Flashback (offline sessions): rewind the whole world a few seconds ----------------
const FB_REF = new Set(['team', 'driver', 'spec', 'entry', 'T', 'pcache', 'passTarget', 'onPitExit', 'markT', 'ghostRec', 'humanId']);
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
  const snap = { time: W.time, tick: W.tick, flag: W.flag, finishOrder: W.finishOrder.slice(), vsc: fbClone(W.vsc, 0), vscCount: W.vscCount, failAt: W.failAt,
    raceStart: W.raceStart, session: fbClone(W.session, 0), wet: TRACK_WET, wx: fbClone(W.wx, 0), sc: fbClone(W.sc, 0), scCount: W.scCount, cars: W.cars.map(fbSnapCar) };
  (W.fb || (W.fb = [])).push(snap); if (W.fb.length > 48) W.fb.shift();
}
function flashback(W, secs) {
  if (W.role !== 'solo' || !W.fb || !W.fb.length || W.session.state === 'finished') return 0;
  let k = W.fb.length - 1; while (k > 0 && W.fb[k].time > W.time - secs) k--;
  const S = W.fb[k]; if (!S || W.time - S.time < 0.5) return 0;
  const back = W.time - S.time;
  W.cars.forEach((c, i) => { const cs = S.cars[i]; for (const key of Object.keys(cs)) c[key] = FB_REF.has(key) ? cs[key] : fbClone(cs[key], 0); });
  Object.assign(W, { time: S.time, tick: S.tick, flag: S.flag, finishOrder: S.finishOrder.slice(), vsc: fbClone(S.vsc, 0), vscCount: S.vscCount, failAt: S.failAt, raceStart: S.raceStart,
    session: fbClone(S.session, 0), wx: fbClone(S.wx, 0), sc: fbClone(S.sc, 0), scCount: S.scCount, fbLast: S.time });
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
  W.onMessage && W.onMessage(null, `<b>SAFETY CAR DEPLOYED</b> ${why}`);
}
function scSpeed(W, i) { const v = W.profile ? W.profile.v[i] : Math.min(88, pmCornerSpeed(W.T.lk[i], TYRE.mu0 * AI_MU_CAL, 800, 4.95)); return Math.max(20, Math.min(v * 0.62, 62)); }
function stepSC(W, h) {
  const C = W.sc; if (!C || W.role === 'guest') return;
  const T = W.T, i = trackIdx(T, C.s); C.t += h;
  const lead = (W.order || W.cars).find(c => !c.retired && !c.pitState && !c.finished);
  const gapLead = lead ? fwdDist(T, lead.s, C.s) : 999;
  let vt = scSpeed(W, i);
  if (C.state === 'out' && gapLead > 80 && gapLead < T.L / 2) vt *= 0.7;        // wait for the leader to catch up
  C.v += clamp(vt - C.v, -12 * h, 6 * h);
  C.s = (C.s + C.v * h) % T.L; C.d = T.lineD[i] * 0.3;
  if (C.state === 'out' && C.t > 70 && gapLead < 60) { C.state = 'in'; W.onMessage && W.onMessage(null, '<b>SAFETY CAR IN THIS LAP</b>'); }
  if (C.state === 'in') {
    const toEntry = fwdDist(T, C.s, T.pit.sEntry);
    if (toEntry < 8 || toEntry > T.L - 30) { C.state = 'gone'; C.goneAt = W.time; }
  }
  if (C.state === 'gone') {                                    // racing resumes when the leader crosses the line
    if (lead && fwdDist(T, (lead.s - lead.v * h + T.L) % T.L, 0.01) <= lead.v * h + 0.02) { W.sc = null; W.onMessage && W.onMessage(null, '<b>GREEN FLAG</b> racing resumes'); return; }
  }
  // players: no overtaking under the Safety Car. A pass must be handed back within ~6 s, otherwise 5 s penalty.
  // (A short grace period after deployment covers cars that were already alongside.)
  for (const P of W.players) {
    if (P.pitState || P.retired || P.finished || C.t < 4) { P.scAhead = null; P.scOwed = null; continue; }
    const ahead = new Set(W.cars.filter(o => o !== P && !o.retired && !o.pitState && o.prog > P.prog).map(o => o.idx));
    if (P.scOwed) {
      if (ahead.has(P.scOwed.idx)) { P.scOwed = null; W.onMessage && W.onMessage(P, 'Place given back — thank you'); }
      else if (W.time - P.scOwed.t > 6) { givePenalty(W, P, 5, 'overtaking under the Safety Car'); P.scOwed = null; }
    } else if (P.scAhead) for (const idx of P.scAhead) if (!ahead.has(idx)) {
      const o = W.cars.find(c => c.idx === idx); if (!o || o.pitState || o.retired || o.finished) continue;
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
  if (W.vsc) { W.vsc.t = Math.max(W.vsc.t, 18); return; }
  W.vsc = { t: rand(26, 38), ending: false }; W.vscCount = (W.vscCount || 0) + 1;
  for (const P of W.players) { P.vscOver = 0; P.vscWarn = 0; }
  W.onMessage && W.onMessage(null, `<b>VIRTUAL SAFETY CAR</b> ${why}`);
}
function stepVSC(W, h) {
  if (!W.vsc) return;
  const V = W.vsc; V.t -= h;
  if (!V.ending && V.t < 6) { V.ending = true; W.onMessage && W.onMessage(null, '<b>VSC ENDING</b>'); }
  if (V.t <= 0) { W.vsc = null; W.onMessage && W.onMessage(null, '<b>GREEN FLAG</b> racing resumes'); return; }
  for (const P of W.players) {
    if (P.pitState || P.retired || P.finished) continue;
    const ref = vscSpeed(W, trackIdx(W.T, P.s));
    P.vscOver = P.v > ref * 1.1 + 2 ? (P.vscOver || 0) + h : Math.max(0, (P.vscOver || 0) - h * 0.5);
    if (P.vscOver > 1.5) {
      P.vscOver = 0; P.vscWarn = (P.vscWarn || 0) + 1;
      if (P.vscWarn >= 2) { P.vscOver = -4; givePenalty(W, P, 5, 'exceeding the VSC delta'); }
      else W.onMessage && W.onMessage(P, 'VSC — too fast! Slow to the delta (final warning)');
    }
  }
}
// occasional mechanical failure for an AI car (stops at the roadside, brings out the VSC)
function stepFailures(W, h) {
  const S = W.session; if (W.role === 'guest' || S.type !== 'race' || S.state !== 'race') return;
  if (W.failAt === undefined) W.failAt = S.laps >= 4 && Math.random() < 0.3 ? W.time + rand(40, Math.max(60, S.laps * W.T.L / 60 * 0.8)) : -1;
  if (W.failAt < 0 || W.time < W.failAt) return;
  W.failAt = -1;
  const pool = W.cars.filter(c => c.ai && !c.retired && !c.pitState && !c.finished); if (!pool.length) return;
  const c = pool[Math.floor(Math.random() * pool.length)], i = trackIdx(W.T, c.s), side = c.d > 0 ? 1 : -1;
  const why = ['power unit failure', 'hydraulics', 'gearbox failure', 'electrical problem'][Math.floor(Math.random() * 4)];
  c.failing = { side, why };                                     // loses drive: coasts down with brake lights, pulls off the line, then stops
  W.onMessage && W.onMessage(null, `<b>${c.driver.code}</b> is slowing on track — ${why}`);
}
function stepLocalPlayer(W, P, h, input, racing) {
  if (!P.pitState && !P.retired && W.onMessage) {           // facing / driving the wrong way round the lap: warn the driver
    const ii = trackIdx(W.T, P.s), he = Math.cos(P.psi - Math.atan2(W.T.ty[ii], W.T.tx[ii]));
    P.wrongT = he < -0.35 && P.v > 2 ? (P.wrongT || 0) + h : 0;
    if (P.wrongT > 0.8 && W.time - (P.wrongMsgT ?? -9) > 3) { P.wrongMsgT = W.time; W.onMessage(P, 'WRONG WAY — turn the car around'); }
  }
  const T = W.T, prevS = P.s;
  if (P.retired) return;
  if (P.pitState) { pitStep(P, h, W); if (P.pitState) trackPose(P, T, h); }
  else if (!racing) {                                     // on the grid: brakes held, engine revs
    P.vx = P.vy = P.r = 0; P.w = [0, 0, 0]; P.rpm += ((input.thr > 0.1 ? 5000 + input.thr * 6500 : P.spec.idle) - P.rpm) * 0.08; P.gear = 1;
  } else {
    const auto = W.autopilot && P === W.players[0] || P.autopilot;
    const raw = auto ? autopilot(P, T, W) : input;
    const A0 = (W.assistsFor && W.assistsFor(P)) || W.assists;
    const A = auto ? Object.assign({}, A0, { steer: true, tc: Math.max(1, A0.tc), abs: true, autoGear: true, autoAero: true }) : A0;
    const ctl = playerControls(P, raw, A, h);
    P.wearScale = W.wearScale;
    for (let k = 0; k < PHYS_SUB; k++) { P.step(h / PHYS_SUB, T, ctl); playerWalls(W, P); }
    if (input.ot) activateOvertake(P);
    if (W.session.type === 'race' && W.session.state === 'race') {   // a car stopped on track for a while -> VSC
      P.stopT = P.v < 3 ? (P.stopT || 0) + h : 0;
      if (P.stopT > 4) { P.stopT = -30; deployVSC(W, 'Car stopped on track'); }
    }
    if (auto) {                                               // AI driver gets itself out of the gravel/wall
      P.stuckT = P.v < 2 ? (P.stuckT || 0) + h : 0;
      if (P.stuckT > 2.5) { P.stuckT = 0; P.placeAt(T, P.s, T.lineD[trackIdx(T, P.s)], 6); }
    }
    {                                                          // drove into the pit-lane corridor beyond the wall line -> it's a pit stop
      const rel = T.pit.rel(trackIdx(T, P.s));
      if (!P.pitRequest && rel < T.pit.ramp && P.d * T.pit.sign > T.pit.wallOff + 0.5 && W.session.type !== 'quali') P.pitRequest = P.compound;
    }
    if (W.session.type !== 'race' && !P.pitState && !P.lowFuelCall && P.fuel0 && P.fuel < W.fuelPerLap * 1.25) {   // practice/quali: called in to refuel
      P.lowFuelCall = true; if (!P.pitRequest) P.pitRequest = P.compound; W.onMessage && W.onMessage(P, 'BOX THIS LAP — fuel low, refuel in the garage');
    }
    if (P.pitRequest) {
      const f = fwdDist(T, prevS, T.pit.sEntry);
      const rel = T.pit.rel(trackIdx(T, P.s));
      if ((f > 0 && f <= fwdDist(T, prevS, P.s) + 0.01 && P.d * T.pit.sign > -4) || (rel < T.pit.ramp * 0.8 && P.d * T.pit.sign > T.pit.wallOff + 0.5)) {
        P.nextCompound = P.pitRequest; P.v = Math.max(5, P.vx); enterPit(P, W);
        P.onPitExit = () => { P.placeAt(T, P.s, P.d, P.v); P.pitRequest = null; };
      }
    }
    const pr = T.pit.rel(trackIdx(T, P.s)), pitCorridor = P.d * T.pit.sign > 0 && (pr < T.pit.ramp + 20 || (pr > T.pit.len - T.pit.ramp - 20 && pr < T.pit.len + 30) || (P.pitRequest && fwdDist(T, P.s, T.pit.sEntry) < 150));
    if (P.offTrack && !P.wasOff && P.v > 12 && !pitCorridor) trackLimitOffence(W, P);   // crossing the line into/out of the pit lane is not a track-limits offence
    P.wasOff = P.offTrack;
    if (P.fuel <= 0 && P.v < 1) { P.stall = (P.stall || 0) + h; if (P.stall > 4) { P.retired = true; W.onMessage && W.onMessage(P, 'OUT OF FUEL — retired'); } }
  }
  if (racing) updateTiming(W, P, prevS, h);
  if (!P.pitState) P.updatePose(T);
  if (W.session.type !== 'race' && P.timing && !P.pitState) {           // ghost samples of the lap in progress
    const t = W.time - P.lapStart, r = P.ghostRec || (P.ghostRec = []);
    if (r.length && t < r[r.length - 1][0]) { if (t < 0.5) r.length = 0; else while (r.length && r[r.length - 1][0] > t) r.pop(); }   // new lap / flashback
    if (!r.length || t - r[r.length - 1][0] >= 0.05) { const q = P.pose; r.push([t, q.x, q.y, q.h, q.yaw, q.pitch, q.roll]); }
  }
  input.ot = false;
}

function worldStep(W, h, inputs) {
  if (!Array.isArray(inputs)) inputs = [inputs];
  const S = W.session, T = W.T, guest = W.role === 'guest';
  W.tick++; W.time += h;
  for (const c of W.cars) c.savePose();
  if (W.net) W.net.preStep(W, h);
  if (S.type === 'race' && !guest) {
    if (S.state === 'grid') { S.t -= h; if (S.t <= 0) { S.state = 'lights'; S.lights = 0; S.t = 0.9; } }
    else if (S.state === 'lights') {
      S.t -= h;
      if (S.t <= 0) {
        if (S.lights < 5) { S.lights++; S.t = S.lights === 5 ? rand(0.5, 2.4) : 1.0; W.onLight && W.onLight(S.lights); }
        else {
          S.state = 'race'; S.lights = 0; W.raceStart = W.time; W.onMessage && W.onMessage(null, 'LIGHTS OUT — GO!');
          for (const c of W.cars) if (c.ai) { c.react = rand(0.15, 0.30); c.launch = rand(0.92, 1.0); }
        }
      }
    }
  }
  const racing = S.type !== 'race' || S.state === 'race' || S.state === 'finished';
  W.players.forEach((P, k) => stepLocalPlayer(W, P, h, inputs[k] || inputs[0], racing));
  // ---------------- AI (authoritative side only) ----------------
  for (const c of W.cars) {
    if (!c.ai || c.retired) continue;
    if (!racing) { trackPose(c, T, 0); continue; }
    const prevS = c.s;
    if ((W.tick + c.idx) % 3 === 0) aiTraffic(c, W, h * 3);
    aiStep(c, h, W);
    if (c.otArmed && c.passSide && T.aero[trackIdx(T, c.s)]) activateOvertake(c);
    if (c.wantPit && !c.pitState) { const f = fwdDist(T, prevS, T.pit.sEntry); if (f > 0 && f <= fwdDist(T, prevS, c.s) + 0.01) enterPit(c, W); }
    updateTiming(W, c, prevS, h);
    trackPose(c, T, h);
  }
  if (W.tick % 6 === 0) computeWake(W);
  if (racing && S.type === 'race') { stepFailures(W, h); stepVSC(W, h); stepSC(W, h); stepFlags(W, h); }
  if (W.sc) W.scCar = Object.assign(W.scCar || { ai: false, brk: 0, brkLight: 0, isSC: true }, { s: W.sc.s, d: W.sc.d, v: W.sc.v, gone: W.sc.state === 'gone' }); else W.scCar = null;
  if (racing) stepWeather(W, h);
  if (racing && S.type === 'race') { if (!guest) resolveAICollisions(W); playerCarCollisions(W); }
  if (W.tick % 12 === 0) { if (guest) { W.order = W.cars.slice().sort((a, b) => (a.pos || 99) - (b.pos || 99)); } else computeOrder(W); }
  if (W.net) W.net.postStep(W, h);
  // ---------------- session end ----------------
  if (S.type === 'race' && S.state === 'race' && W.players.length && W.players.every(P => P.finished || P.retired)) { S.state = 'finished'; S.endT = W.time; }
  const P0 = W.players[0];
  if (S.type === 'quali' && S.state === 'running' && W.role !== 'guest') stepAiQuali(W);
  if (S.type === 'quali' && P0 && P0.lap > S.maxLaps && S.state === 'running') S.state = 'ended';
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
    let t = c.finished ? c.finishTime : NaN, est = false;
    if (!c.finished && !c.retired) { const avg = Math.max(10, c.prog / Math.max(1, now)); t = now + (laps * L - c.prog) / avg; est = true; }
    return { car: c, idx: c.idx, total: (c.retired ? Infinity : t + c.penalty), est, laps: c.retired ? Math.max(0, c.lap) : laps };
  });
  rows.sort((a, b) => a.total - b.total);
  const lead = rows[0].total;
  rows.forEach((r, k) => { r.pos = k + 1; r.gap = r.total - lead; r.points = r.car.retired ? 0 : (POINTS[k] || 0); });
  let fl = null; for (const r of rows) if (!fl || r.car.bestLap < fl.car.bestLap) fl = r;
  if (fl && fl.pos <= 10 && W.session.laps >= 5) fl.fastest = true;
  return rows;
}
function qualiClassification(W) {
  if (W.aiQ) {                                                  // session over: everyone's best (final) lap counts
    const Q = W.aiQ; W.aiQ = null; W.aiQuali = {};
    for (const e of W.entries) if (!e.human) {
      if (Q.final[e.idx] == null) { const c = new AICar(e.team, e.driver, e.idx); c.skill = e.driver.skill; Q.final[e.idx] = simulateFlyingLap(W, c) * (1 + (srand() - 0.5) * 0.004); }
      W.aiQuali[e.idx] = Q.final[e.idx];
    }
  }
  if (!W.aiQuali) {
    W.aiQuali = {};
    for (const e of W.entries) if (!e.human) {
      const c = new AICar(e.team, e.driver, e.idx); c.skill = e.driver.skill;
      W.aiQuali[e.idx] = simulateFlyingLap(W, c) * (1 + (srand() - 0.5) * 0.004);
    }
  }
  const P = W.players[0];
  const rows = W.entries.map(e => ({ entry: e, time: e.human ? P.bestLap : W.aiQuali[e.idx] }));
  rows.sort((a, b) => (isFinite(a.time) ? a.time : 1e9) - (isFinite(b.time) ? b.time : 1e9));
  const best = rows[0].time;
  rows.forEach((r, k) => { r.pos = k + 1; r.gap = r.time - best; });
  return rows;
}
// Red flags: decided by race control (filled in with the race procedures)
function redFlagCheck(W, why) { return false; }
