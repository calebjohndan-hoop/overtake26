// A full-distance race measured the way a real Grand Prix is reported, so it can be held up against the real thing:
// lap times, race time, gaps at the flag, lapped cars, pit stops (lap, compounds, time in the lane, time stationary),
// stint lengths, tyre wear at the stop, on-track overtakes, top speed, retirements, Safety Car / VSC / red flags.
// node tests/race_vs_real.js [track] [laps] [seed]
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');
const fs = require('fs'), path = require('path');
let seed = +(process.argv[4] || 3); Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR,'calendar.json'),'utf8'));
const id = process.argv[2] || 'monza', def = cal.find(t => t.id === id), laps = +(process.argv[3] || def.laps);
const W = createWorld({ trackDef: def, type:'race', laps, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 0, wearMode: 'real' });
W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
const msgs = []; W.onMessage = (c, t) => msgs.push(W.time.toFixed(0) + ' ' + (c ? c.driver.code + ': ' : '') + t);
const fmt = t => isFinite(t) ? Math.floor(t / 60) + ':' + (t % 60).toFixed(3).padStart(6, '0') : '-';
const pit = new Map(), stints = new Map(), start = new Map(), wasPit = new Map(); let top = 0, topWho = '', overtakes = 0, lastOrder = null, sc = 0, vsc = 0, red = 0, wasSc = false, wasVsc = false;
for (const c of W.cars) { pit.set(c, []); stints.set(c, []); start.set(c, c.compound); }
const stintStart = new Map(W.cars.map(c => [c, 0]));
for (let n = 0; n < SIM_HZ * 60 * 150; n++) {
  worldStep(W, 1 / SIM_HZ, { thr:0, brk:0, steer:0 });
  const S = W.session; if (S.state === 'finished' && W.time - S.endT > 2) break;
  if (S.state !== 'race' && S.state !== 'finished') continue;
  if (W.sc && !wasSc) sc++; wasSc = !!W.sc; if (W.vsc && !wasVsc) vsc++; wasVsc = !!W.vsc;
  for (const c of W.cars) {
    if (!c.retired && !c.pitState && c.v > top) { top = c.v; topWho = c.driver.code; }
    const p = wasPit.get(c) || 0;
    if (!p && c.pitState) { pit.get(c).push({ lap: c.lap + 1, tIn: W.time, from: c.compound, wear: c.avgWear ? c.avgWear() : (c.tyreW.reduce((a, b) => a + b, 0) / 4), pen: c.penalty > 0 ? c.penalty : 0 }); }
    if (W.tick % 120 === 0 && !c.pitState && !c.retired) { const ahead = W.cars.some(o => o !== c && !o.pitState && !o.retired && o.prog > c.prog && o.prog - c.prog < c.v * 1.0); if (ahead) c._traffic = (c._traffic || 0) + 1 / (W.T.L / Math.max(20, c.v)); }
    if (c.pitState) {                                                // the 80 km/h zone, Pit IN line to Pit OUT line (where the pit-lane timing loops are)
      const e = pit.get(c)[pit.get(c).length - 1], rel = fwdDist(W.T, W.T.pit.sEntry, c.s);
      if (e && e.zIn == null && rel >= W.T.pit.rampIn) e.zIn = W.time;
      if (e && e.zIn != null && e.zOut == null && rel > W.T.pit.len - W.T.pit.rampOut) e.zOut = W.time;
    }
    if (p && !c.pitState) { const e = pit.get(c)[pit.get(c).length - 1]; if (e) { e.tOut = W.time; e.to = c.compound; e.stat = c.lastStopTime; } stints.get(c).push(c.lap + 1 - stintStart.get(c)); stintStart.set(c, c.lap + 1); }
    wasPit.set(c, c.pitState);
  }
  if (W.tick % 30 === 0 && W.time - W.raceStart > 8) {                // on-track passes: a pair swaps order with both cars running, close together, neither in the pits
    const run = W.cars.filter(c => !c.retired && !c.finished).sort((a, b) => b.prog - a.prog);
    const pos = new Map(run.map((c, k) => [c, k]));
    if (lastOrder) for (const [a, ka] of pos) for (const [b, kb] of pos) {
      if (a === b || ka > kb || !lastOrder.has(a) || !lastOrder.has(b)) continue;
      if (lastOrder.get(a) > lastOrder.get(b) && !a.pitState && !b.pitState && !wasPitRecently(a) && !wasPitRecently(b) && Math.abs(a.prog - b.prog) < 120 && !W.sc) overtakes++;
    }
    lastOrder = pos;
  }
}
function wasPitRecently(c) { const l = pit.get(c); const e = l[l.length - 1]; return e && (!e.tOut || W.time - e.tOut < 25); }
const R = raceClassification(W), lead = R[0];
const lt = c => c.lapTimes.map(x => x.t).filter(t => t > 0);
const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const leadLaps = lt(lead.car), green = leadLaps.slice(1).filter(t => t < med(leadLaps) * 1.04);
let fl = { t: Infinity }; for (const c of W.cars) c.lapTimes.forEach((x, k) => { if (x.t < fl.t && x.t > 0) fl = { t: x.t, who: c.driver.code, lap: k + 1 }; });
const spProf = speedProfile(W.T, W.cars.find(c => c.ai).spec, W.T.grip * TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS.S), W.cars.find(c => c.ai).spec.mass + 10);
let ideal = 0; for (let i = 0; i < W.T.N; i++) ideal += W.T.ds / Math.max(5, spProf.v[i]);
console.log('TRACK', id, 'laps', laps, 'length', W.T.L.toFixed(0) + ' m');
console.log('Ideal low-fuel soft lap (speed profile):', fmt(ideal));
console.log('Winner', lead.car.driver.code, 'race time', fmt(lead.total - (lead.car.penalty || 0)), '| leader median lap', fmt(med(leadLaps)), '| green-lap range', fmt(Math.min(...green)), '-', fmt(Math.max(...green)), '| lap 1', fmt(leadLaps[0]));
console.log('Fastest lap', fl.who, fmt(fl.t), 'on lap', fl.lap, '| top speed', (top * 3.6).toFixed(0), 'km/h', topWho);
console.log('Gaps:', [2, 3, 5, 10, 15, 20].map(p => R[p - 1] ? 'P' + p + ' ' + (R[p - 1].car.retired ? 'DNF' : R[p - 1].laps < laps || R[p - 1].gap > med(leadLaps) ? '+lap(s)' : '+' + R[p - 1].gap.toFixed(1)) : '').join(' | '));
const lapped = R.filter(r => !r.car.retired && r.car.finished && r.car.lap < lead.car.lap).length;
console.log('Lapped finishers', R.filter(r => !r.car.retired && (r.gap > med(leadLaps))).length, '| DNF', R.filter(r => r.car.retired).map(r => r.car.driver.code + '(' + (r.car.lap + 1) + ')').join(' ') || 'none', '| SC', sc, 'VSC', vsc);
const starts = {}; for (const [c, k] of start) starts[k] = (starts[k] || 0) + 1;
console.log('Start tyres', JSON.stringify(starts), '| on-track overtakes', overtakes);
const nst = {}; let lane = [], road = [], stat = [], stl = [];
for (const r of R) { const l = pit.get(r.car).filter(e => e.tOut); nst[l.length] = (nst[l.length] || 0) + 1; for (const e of l) { road.push(e.tOut - e.tIn - (e.pen || 0)); if (e.zOut) lane.push(e.zOut - e.zIn - (e.pen || 0)); stat.push(e.stat); } stl.push(...stints.get(r.car)); }
console.log('Stops per car', JSON.stringify(nst), '| pit lane time (Pit IN to Pit OUT) median', (med(lane) || 0).toFixed(1), 's (range', Math.min(...lane).toFixed(1), '-', Math.max(...lane).toFixed(1) + ') | whole pit road', (med(road) || 0).toFixed(1), 's | stationary median', (med(stat) || 0).toFixed(1), 's | stint length median', med(stl), 'laps, longest', Math.max(...stl));
for (const r of R.slice(0, 10)) console.log('  P' + r.pos, r.car.driver.code.padEnd(4), r.car.retired ? 'DNF' : ('+' + r.gap.toFixed(1)).padStart(7), '| start', start.get(r.car), '| stops', pit.get(r.car).filter(e => e.tOut).map(e => 'L' + e.lap + ' ' + e.from + '>' + e.to + ' (wear ' + (e.wear * 100).toFixed(0) + '%)').join(', ') || '-', '| best', fmt(r.car.bestLap), '| pen', r.car.penTotal || 0);
if (process.env.ALLCARS) {                                       // per-car pace: where does each car lose its time?
  console.log('car  team          skill  median   best     pen  laneTime(no pen)  trafficLaps  stops  tlWarn');
  for (const r of R) { const c = r.car, L = lt(c), tr = (c._traffic || 0); const ln = pit.get(c).filter(e => e.tOut).map(e => (e.tOut - e.tIn - (e.pen || 0)).toFixed(1)).join(',');
    console.log(c.driver.code.padEnd(4), (c.team.name || c.team.id).slice(0, 13).padEnd(13), (c.skill || 0).toFixed(3), fmt(med(L.slice(1))), fmt(c.bestLap), String(c.penTotal || 0).padStart(4), ln.padStart(14), String(tr).padStart(10), String(c.stops).padStart(6), String(c.tlWarn || 0).padStart(6), r.car.retired ? 'DNF' : '+' + r.gap.toFixed(1)); }
}
console.log('Messages:', msgs.filter(m => /SAFETY|VSC|RED|RETIRE|FAIL|PENALTY/.test(m)).slice(0, 12).join(' / '));
})();
`);
