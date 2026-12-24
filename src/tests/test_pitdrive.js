// Driving the pit lane by hand: a simple driver steers in, stops on its marks and leaves again on every circuit, and each wrong move costs its penalty.
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '..'), only = process.argv.slice(2);
let seed = 11; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8')).filter(t => !only.length || only.includes(t.id));
const mk = id => { const W = createWorld({ trackDef: cal.find(t => t.id === id), type: 'race', laps: 5, difficulty: 1, playerTeam:'halcyon', playerName:'T', startCompound:'M' });
  W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true, autoLim:true }; W.msgs = []; W.onMessage = (c, t) => W.msgs.push(t);
  W.session.state = 'race'; W.raceStart = 0; W.failAt = []; for (const c of W.cars) if (c.ai) c.retired = true; return W; };
// steer to a line q (metres from the centre line, pit side +) through a point a little ahead
const steerTo = (W, P, qAt, back) => { const T = W.T, p = T.pit, o = {}, la = 5 + P.v * 0.55, s = P.s + la, q = qAt(fwdDist(T, p.sEntry, s)); sampleTrack(T, s, o);
  const x = o.x + o.nx * p.sign * q - P.x, y = o.y + o.ny * p.sign * q - P.y; return clamp(_wrapA(Math.atan2(y, x) - P.psi) * (P.v < 12 ? 2.6 : 1.5), -1, 1); };
const edge = (T, r) => { const i = trackIdx(T, T.pit.sEntry + r); return T.pit.sign > 0 ? T.wl[i] : T.wr[i]; };
const lane = (T, stop, P) => r => { const p = T.pit, ex = p.len - p.rampOut, i = trackIdx(T, p.sEntry + r); let q;
  if (r > p.len - 0.5) q = r > T.L / 2 ? edge(T, r) - 1.5 : edge(T, r) - 2.5;
  else if (r < p.rampIn || (r > ex && !p.tunnel)) { const L = pitLineQ(T, r), O = pitOpen(T), a = r < p.rampIn, ro = a ? p.rampIn : p.rampOut, op = a ? O.in : O.out, sq = a ? O.sqIn : O.sqOut, x = a ? r : p.len - r, u = (x - sq) / (op - sq); q = L == null ? lerp(edge(T, r) - 1.5, edge(T, r) + 2.6, smooth01(u)) : L + lerp(2.2, p.laneOff - 1.5 - p.wallOff, clamp((x - op) / (ro - op), 0, 1)); }
  else if (r > ex) return p.sign * p.tunnel.d(r);
  else q = p.laneOff - 1.5;
  if (stop && P.pitState === 1) q = lerp(q, p.laneOff + 3.4, smooth01((r - (P.boxRel - 30)) / 22));
  return Math.min(q, p.lim[i] * 1.02); };
const drive = (W, P, o) => { const p = W.T.pit, path = lane(W.T, o.stop, P); let t = 0, left = false; const seen = new Set();
  for (; t < 110 * SIM_HZ; t++) {
    const rel = fwdDist(W.T, p.sEntry, P.s), to = P.boxRel - rel; let thr = 0.8, brk = 0;
    if (P.pitState) { left = false; seen.add(P.pitState); } else if (seen.size) { left = true; break; }
    if (P.pitState === 1 && o.stop) { const v = Math.sqrt(2 * 9 * Math.max(0, to - 0.1)); if (P.v > v || to < 0.6) { thr = 0; brk = clamp((P.v - v) * 0.4 + 0.15, 0.2, 1); } }
    else if ((rel > W.T.L / 2 || rel < p.rampIn) && P.v > 22) { thr = 0; brk = P.v > 25 ? 0.3 : 0; }
    for (let a = 0; a < 30; a += 3) { const r2 = (rel + a) % W.T.L, d = p.sign * path(r2), i = trackIdx(W.T, p.sEntry + r2), kp = W.T.kappa[i], g = 1 - kp * (p.tunnel && r2 > p.len - p.rampOut ? path(r2) : d); if (r2 < p.len && Math.abs(kp) > 0.004) { const v = Math.sqrt(9 * Math.max(3, g / Math.abs(kp))) + a * 0.25; if (P.v > v) { thr = 0; brk = Math.max(brk, 0.35); } } }   // slow down for a tight bend
    if (rel > p.len - p.rampOut && rel < p.len) { const v = p.tunnel ? p.tunnel.vmax(rel) * 0.6 : 24; if (P.v > v) { thr = 0; brk = 0.3; } }
    worldStep(W, 1 / SIM_HZ, { thr, brk, steer: steerTo(W, P, path) });
  }
  return { seen, left, t: t / SIM_HZ }; };
const start = (W, P) => { const p = W.T.pit; P.pitRequest = 'H'; const r = -30; P.placeAt(W.T, p.sEntry + r, p.sign * (edge(W.T, r) - 1.8), 24); };

const bad = [];
for (const def of cal) {                                           // in, stop, out: no penalty, no damage
  const W = mk(def.id), P = W.players[0]; start(W, P); P.boxRel = 0; const r = drive(W, P, { stop: true });
  const ok = r.seen.has(2) && r.left && !P.penTotal && P.compound === 'H' && !(P.damage > 0.02) && !P.pitRequest;
  console.log(def.id.padEnd(12), ok ? 'ok ' : 'BAD', r.t.toFixed(1) + ' s', 'stop ' + (P.lastStopTime || 0).toFixed(2), 'pen ' + (P.penTotal || 0), 'states ' + [...r.seen], r.left ? '' : 'STUCK rel ' + fwdDist(W.T, W.T.pit.sEntry, P.s).toFixed(0) + ' q ' + pitQ(W.T, P).toFixed(1), ok ? '' : W.msgs.slice(-4).join(' | '));
  if (!ok) bad.push(def.id);
}
assert(!bad.length, 'pit stop by hand failed at ' + bad);
if (only.length && !only.includes("monza")) return;

const fresh = (rel, q, v, st) => { const W = mk('monza'), P = W.players[0], p = W.T.pit; P.placeAt(W.T, p.sEntry + rel, p.sign * q, v); P.boxRel = p.boxStart + 5 * p.boxSpacing; P.nextCompound = P.pitRequest = 'H'; if (st) Object.assign(P, { pitState: st, pitFree: true, pitFoul: {}, pitSide: 0 }); return [W, P, p]; };
const go = (W, s, f) => { for (let k = 0; k < s * SIM_HZ; k++) worldStep(W, 1 / SIM_HZ, typeof f === 'function' ? f() : f); };
{ // the steering is the driver's: full lock turns the car across the lane, and the walls hold it in
  const [W, P, p] = fresh(250, 17, 12, 1); go(W, 4, { thr: 0.3, brk: 0, steer: -1 }); const q = pitQ(W.T, P); assert(q > p.wallOff && q < p.laneOff + 7.5, 'inside the walls ' + q); assert(Math.abs(_wrapA(P.psi - Math.atan2(P.tp.ty, P.tp.tx))) > 0.3, 'turned'); }
{ // turning back onto the track over the solid entry line
  const [W, P, p] = fresh(p0().rampIn * 0.75, 14, 15, 1); go(W, 0.1, { thr: 0, brk: 0, steer: 0 }); go(W, 2.5, () => ({ thr: 0.2, brk: 0, steer: steerTo(W, P, () => 2) })); assert.strictEqual(P.penTotal, 5, W.msgs.join()); assert(/pit-entry line/.test(W.msgs.join())); assert.strictEqual(P.pitState, 0); }
function p0() { return compileTrack(cal.find(t => t.id === 'monza')).pit; }
{ // the wrong way
  const [W, P, p] = fresh(300, 17, 0, 1); P.psi += Math.PI; go(W, 4, { thr: 0.6, brk: 0, steer: 0 }); assert.strictEqual(P.penTotal, 10, W.msgs.join()); }
{ // parked in the fast lane
  const [W, P, p] = fresh(300, 17, 0, 1); go(W, 11, { thr: 0, brk: 0.4, steer: 0 }); assert(P.penTotal >= 5 && /blocking/.test(W.msgs.join()), W.msgs.join()); }
{ // off the marks: served, but the crew has to move
  const [W, P, p] = fresh(0, 17, 0, 1); P.placeAt(W.T, p.sEntry + P.boxRel + 1.8, p.sign * (p.laneOff + 2.6), 0); go(W, 0.2, { thr: 0, brk: 0.3, steer: 0 }); assert.strictEqual(P.pitState, 2); assert(/Off your marks/.test(W.msgs.join())); assert(P.pitTimer > 2.6); }
{ // pulling out in front of a car in the fast lane, and driving into one
  const [W, P, p] = fresh(0, 17, 0, 3), A = W.cars.find(c => c.ai); A.retired = false; A.pitState = 3; A.boxRel = 60; A.v = 22; A.d = p.sign * p.laneOff; P.stops = 1; P.placeAt(W.T, p.sEntry + 300, p.sign * (p.laneOff + 1.25), 6); P.psi += -p.sign * 0.35; A.s = (P.s - 9 + W.T.L) % W.T.L;
  go(W, 0.25, { thr: 0.4, brk: 0, steer: 0 }); assert(/unsafe release/.test(W.msgs.join()), W.msgs.join()); }
{ const [W, P, p] = fresh(300, 17, 20, 1), A = W.cars.find(c => c.ai); A.retired = false; A.pitState = 2; A.pitTimer = 30; A.v = 0; A.s = (P.s + 14) % W.T.L; A.d = P.d; go(W, 1.5, { thr: 0.5, brk: 0, steer: 0 });
  assert(/causing a collision/.test(W.msgs.join()), W.msgs.join()); assert(fwdDist(W.T, P.s, A.s) > 3.5 && fwdDist(W.T, P.s, A.s) < 60, 'stopped by the other car'); }
{ // the AI takes the wheel half-way: it still stops and leaves
  const [W, P, p] = fresh(p0().rampIn + 20, 20, 15, 1); go(W, 0.5, { thr: 0.2, brk: 0, steer: 0 }); W.autopilot = true; let s2 = false; for (let k = 0; k < 70 * SIM_HZ && P.pitState; k++) { worldStep(W, 1 / SIM_HZ, { thr: 0, brk: 0, steer: 0 }); s2 = s2 || P.pitState === 2; } assert(s2 && !P.pitState, 'AI took over'); }
console.log('test_pitdrive: all passed');
})();`);
