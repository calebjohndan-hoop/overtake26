// =====================================================================================
//  1. REGULATIONS (2026-style) — every number that encodes a rule lives here.
//     Items marked [ASSUMPTION] are my reading of the published 2026 framework or an
//     estimate where the public rules give no single figure. They are listed in-game too.
// =====================================================================================
const REGS = {
  minMassKg: 768,             // car + driver, without fuel
  fuelMaxKg: 70,              // [ASSUMPTION] typical race fuel load; tank size is not a fixed public number
  iceKW: 400,                 // ~400 kW ICE (fuel-energy-flow limited)
  mguKkW: 350,                // MGU-K up from 120 kW -> the ~50/50 ICE/electric split
  esCapacityMJ: 4.0,          // [ASSUMPTION] usable energy-store window
  harvestPerLapMJ: 8.5,       // [ASSUMPTION] max recovered energy per lap (FIA can vary by circuit)
  // MGU-K power ceiling vs car speed (km/h -> kW).               [ASSUMPTION] draft-rule shape
  kTaperNormal:   [[0, 350], [290, 350], [340, 100], [345, 0]],
  kTaperOverride: [[0, 350], [337.5, 350], [355, 0]],
  overtakeGapS: 1.0,          // within 1 s at a detection point -> Overtake mode armed
  overtakeExtraMJ: 0.5,       // [ASSUMPTION] extra deployable energy while Overtake mode is active
  overtakeFromLap: 2,         // [ASSUMPTION] disabled on the opening lap (as DRS was)
  // Active aero: two states. Straight mode only inside designated zones; closes on brake/steer.
  aero: { corner: { ClA: 4.95, CdA: 0.92 }, straight: { ClA: 1.9, CdA: 0.78 }, balance: 0.43, moveTime: 0.35 }, // [ASSUMPTION] coefficients
  wheelbase: 3.40, widthM: 1.90, wheelRadius: 0.36,
  pitLimitKph: 80,
  minCompoundsDry: 2,         // must use 2 different dry compounds in a race (enforced for races >= 8 laps)
  trackLimitWarnings: 3,      // 4th offence -> 5 s penalty, then every further offence
};
const REG_ASSUMPTIONS = [
  'Power split ~400 kW ICE + 350 kW MGU-K; no MGU-H. ICE power capped by fuel-energy flow, not rpm.',
  'MGU-K ceiling tapers with speed: 350 kW to 290 km/h, falling to 0 at 345 km/h. Overtake mode keeps 350 kW to 337.5 km/h, falling to 0 at 355 km/h (draft-rule shape; FIA tunes energy limits per event).',
  'Energy store: 4 MJ usable window; harvest limited to 8.5 MJ per lap (circuit-dependent in reality).',
  'Overtake mode replaces DRS: armed when within 1.0 s of the car ahead at a detection point, usable until the next detection point; adds the extended power curve plus a 0.5 MJ energy pool. Disabled on lap 1, under the Safety Car or VSC, and for a lap after a Safety Car restart.',
  'Active aero: Corner mode ClA 4.95 / CdA 0.92, Straight mode ClA 1.9 / CdA 0.78 (scaled by the wing level). Grip is set per circuit from its real 2026 pole, within ±7%, so a qualifying lap by the fastest AI car lands within about 1% of the real pole (1–2.3% at the few circuits where that limit is reached). Straight mode allowed for every car in designated zones, any lap; it closes on braking or steering.',
  'Car: 768 kg minimum with driver, 3.40 m wheelbase, 1.90 m width, narrower 18-inch tyres. Race fuel ~70 kg of sustainable fuel (no refuelling).',
  'Sporting: two different dry compounds required in races of 8+ laps; track-limit warnings x3 then 5 s penalties; 80 km/h pit limit.',
  'Calendar is the 2026 season as raced: 23 rounds from Melbourne (8 March) to Abu Dhabi (6 December). The Saudi Arabian GP was cancelled and the Bahrain GP was run at Sepang; Jeddah and Sakhir stay playable outside the championship.',
  'Weekends: qualifying is a knockout (Q1 and Q2 each drop six of the 22 cars, Q3 decides pole among ten). China, Miami, Canada, Britain, the Netherlands and Singapore are sprint weekends: Sprint Qualifying (Mediums in SQ1/SQ2, Softs in SQ3), a Sprint of about 100 km, then Qualifying and the Grand Prix.',
  'Points: Grand Prix 25-18-15-12-10-8-6-4-2-1, Sprint 8-7-6-5-4-3-2-1, no fastest-lap point; ties go to Grand Prix countback (most wins, then 2nd places...). The two-compound rule and its compulsory stop apply to the dry Grand Prix only.',
  'Teams are fictional but each mirrors a real 2026 team: colours, power-unit supplier, strengths and the pace order of the final standings (benchmark car to the 11th, newest team), and reliability by power unit.',
];

// =====================================================================================
//  2. TYRES, ENVIRONMENT, SHARED CONSTANTS
// =====================================================================================
const RHO0 = 1.20, GRAV = 9.81, T_AIR = 26, T_TRACK = 36, LHV = 43.0e6, ETA_ICE = 0.47;
let RHO = RHO0;                       // air density at the circuit: thinner at altitude (calendar 'air', Mexico City 0.80), set by createWorld
const COMPOUNDS = {
  S: { id: 'S', name: 'Soft',   color: '#ff3131', mu: 1.000, opt: 98,  win: 14, wear: 1.00, heat: 1.07 },
  M: { id: 'M', name: 'Medium', color: '#ffd21f', mu: 0.978, opt: 105, win: 15, wear: 0.60, heat: 1.00 },
  H: { id: 'H', name: 'Hard',   color: '#f2f2f2', mu: 0.957, opt: 115, win: 16, wear: 0.38, heat: 0.88 },
  I: { id: 'I', name: 'Intermediate', color: '#2fbf4f', mu: 1.0, opt: 78, win: 24, wear: 0.70, heat: 0.95, wet: true },
  W: { id: 'W', name: 'Wet',    color: '#2f7cff', mu: 1.0, opt: 68, win: 26, wear: 0.55, heat: 0.90, wet: true },
};
// Weather. TRACK_WET: 0 = dry, ~0.4 = damp / light rain (intermediates), ~0.8 = standing water (full wets).
// Grip of each compound vs water film (fraction of the dry slick peak). Slicks fall off fast; intermediates peak in
// damp conditions; full wets clear the most water but are slow and overheat on a drying track.
let TRACK_WET = 0;
const WEATHER = { clear: { wet: 0, label: 'Clear' }, overcast: { wet: 0, label: 'Overcast' }, light: { wet: 0.42, label: 'Light rain' }, heavy: { wet: 0.82, label: 'Heavy rain' }, changing: { wet: 0, label: 'Changeable', dynamic: true } };
function weatherMu(c) {
  const w = TRACK_WET;
  if (c.id === 'I') return 0.84 - 0.9 * (w - 0.42) * (w - 0.42);
  if (c.id === 'W') return 0.79 - 0.32 * (w - 0.85) * (w - 0.85);
  return 1 - 0.95 * w + 0.35 * w * w;
}
const cmpMu = c => c.mu * weatherMu(c);
const bestTyreFor = w => w < 0.22 ? null : w < 0.66 ? 'I' : 'W';
const TYRE = {
  mu0: 2.3, Fz0: 3500, loadSens: 0.11,   // peak friction at reference load, load sensitivity
  kPeak: 0.105, tanAPeak: Math.tan(0.092),// peak slip ratio and slip angle (~5.3 deg)
  C: 1.42,                                 // Pacejka-style shape: post-peak sliding ~0.84 of peak
  blanketC: 70,                            // tyre blankets
  heatC: 7000, coolH0: 25, coolH1: 2.4, kRoll: 0.036, kSlide: 0.28,
  wearSlide: 3.6e-8, wearRoll: 1.1e-10,
};
TYRE.B = Math.tan(Math.PI / (2 * TYRE.C));
const SURF_MU = [1.0, 0.92, 0.55, 0.45, 0.95];          // asphalt, kerb, grass, gravel, run-off asphalt
const SURF_DRAG = [0, 0, 0.22, 0.95, 0];                 // extra rolling drag in g
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];             // the Sprint: top 8 score
const sprintFullLaps = def => Math.ceil(100000 / (def.lengthM || 5000));   // the fewest laps that pass 100 km

function tyreTempGrip(T, c) {
  const lo = c.opt - c.win, hi = c.opt + c.win;
  if (T < lo) return 1 - 0.20 * Math.pow(Math.min(1, (lo - T) / 45), 1.25);
  if (T > hi) return 1 - 0.14 * Math.pow(Math.min(1, (T - hi) / 35), 1.3);
  const u = (T - c.opt) / c.win; return 1 - 0.025 * u * u;
}
function tyreWearGrip(W) { return W >= 1 ? 0.62 : 1 - 0.09 * W - (W > 0.72 ? 1.6 * (W - 0.72) * (W - 0.72) : 0); }

// Combined-slip tyre (normalised slip vector, Pacejka-shaped). Returns Fx (along wheel) and Fy (lateral).
const _tf = { fx: 0, fy: 0, s: 0 };
function tyreForce(kappa, tanA, Fz, mu, out) {
  const sx = kappa / TYRE.kPeak, sy = tanA / TYRE.tanAPeak, s = Math.hypot(sx, sy);
  out.s = s;
  if (s < 1e-7) { out.fx = 0; out.fy = 0; return out; }
  const F = mu * Fz * Math.sin(TYRE.C * Math.atan(TYRE.B * s));
  out.fx = F * sx / s; out.fy = -F * sy / s;
  return out;
}
function loadSensMu(Fz) { return Math.max(0.72, Math.min(1.12, 1 - TYRE.loadSens * (Fz / TYRE.Fz0 - 1))); }

// =====================================================================================
//  3. CAR SPECIFICATION, ENGINE / BRAKE / ERS CURVES
// =====================================================================================
const ENGINE_CURVE = [[0, 120], [3000, 165], [5000, 240], [7000, 300], [9000, 345], [10500, 365], [11500, 336], [12500, 306], [13000, 288], [14000, 240]]; // rpm -> Nm (wide open)
function interp(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) { const a = table[i - 1], b = table[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
  return table[table.length - 1][1];
}
function brakeDiscMu(T) { return T < 400 ? 0.72 + 0.28 * Math.max(0, T - 60) / 340 : T < 950 ? 1 : Math.max(0.6, 1 - (T - 950) * 0.0012); }
function kTaperKW(vKph, override) { return interp(override ? REGS.kTaperOverride : REGS.kTaperNormal, vKph); }

function makeCarSpec(team) {
  const wb = REGS.wheelbase, frontWeight = 0.45;
  return {
    team, mass: REGS.minMassKg, L: wb, a: wb * (1 - frontWeight), b: wb * frontWeight,
    h: 0.29, tf: 1.58, tr: 1.53, R: REGS.wheelRadius, Iw: 0.9, Ir: 2.4, Ie: 0.012, Iz: 1050,
    ClA_c: REGS.aero.corner.ClA * team.aero, CdA_c: REGS.aero.corner.CdA * team.drag,
    ClA_s: REGS.aero.straight.ClA * team.aero, CdA_s: REGS.aero.straight.CdA * team.drag,
    bal: REGS.aero.balance, iceW: REGS.iceKW * 1000 * team.power, kW: REGS.mguKkW * 1000,
    gears: [0, 19.16, 14.16, 11.23, 9.31, 7.76, 6.65, 5.71, 4.72], eta: 0.92,
    revLimit: 12900, upshift: 12350, idle: 4200,
    brakeTF: 4700, brakeTR: 3300, brakeBias: 0.575, rollF: 0.56, lock: 0.38, crr: 0.012,
  };
}
// Wing level (car setup): -1 low, 0 standard, +1 high downforce. Each step is 10% downforce and 13% drag, in both aero
// modes, so low wins on the long straights of Monza, Spa, Baku and Las Vegas and high on Monaco, Hungary and Singapore.
const WING_NAMES = ['Low downforce', 'Standard', 'High downforce'];
function setWing(sp, w) {
  const t = sp.team, A = REGS.aero, f = 1 + 0.10 * w, g = 1 + 0.13 * w;
  sp.wing = w; sp.ClA_c = A.corner.ClA * t.aero * f; sp.CdA_c = A.corner.CdA * t.drag * g; sp.ClA_s = A.straight.ClA * t.aero * f; sp.CdA_s = A.straight.CdA * t.drag * g;
}
// Deployment maps: share of the MGU-K ceiling used at low speed (<=180 km/h) and high speed (>=300 km/h).
// Deploying hard out of slow corners and saving at top speed is the efficient 2026 strategy.
const ERS_MODES = [
  { name: 'HARVEST',  lo: 0.45, hi: 0.00, clipKW: 150, clipAbove: 220 },
  { name: 'BALANCED', lo: 1.00, hi: 0.30, clipKW: 90,  clipAbove: 305 },
  { name: 'ATTACK',   lo: 1.00, hi: 1.00, clipKW: 0,   clipAbove: 999 },
];
const deployFrac = (mode, vk) => mode.lo + (mode.hi - mode.lo) * smooth01((vk - 180) / 120);
// BALANCED behaves like an ECU energy target: deploy fades and clipping grows as the store empties.
const ersSocScale = (m, soc) => m === 1 ? smooth01((soc / (REGS.esCapacityMJ * 1e6) - 0.04) / 0.40) : m === 0 ? 1 : (soc > 1000 ? 1 : 0);
const ersClipKW = (m, soc) => m === 1 ? 60 + 200 * (1 - soc / (REGS.esCapacityMJ * 1e6)) : ERS_MODES[m].clipKW;
const ersClipAbove = (m, soc) => m === 1 ? 300 - 60 * (1 - soc / (REGS.esCapacityMJ * 1e6)) : ERS_MODES[m].clipAbove;

// Small helpers
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const fmtTime = (t, ms = 3) => { if (!isFinite(t) || t <= 0) return '--:--.---'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(ms).padStart(ms + 3, '0')}`; };
const fmtGap = t => (t >= 0 ? '+' : '-') + Math.abs(t).toFixed(3);
const rand = (a, b) => a + Math.random() * (b - a);
let _seed = 12345; const srand = () => ((_seed = (_seed * 16807) % 2147483647) / 2147483647);

// Data loaded from the JSON blocks at start-up (see <script type="application/json"> in the page head)
const TEAMS = [];
const benchTeam = () => TEAMS.reduce((a, b) => teamGap(b) < teamGap(a) ? b : a);   // the fastest car: the reference for wing level and fuel use
const teamGap = t => 20 * (1 - t.power) + 12 * (1 - t.aero);   // % of lap time the car loses to a 1.0/1.0 car (fitted to simulated flying laps; drag barely matters)
const CALENDAR = [];
