// Telemetry recorder, CSV export and the ot26Driver hook, headless:
// a 25-line line-following controller drives practice laps at Monza through window.ot26Driver,
// then the 20 Hz recording, the lap table, the lap trace and the CSV are checked, and a flashback trims the recording.
// node src/tests/test_telemetry.js [track]
const fs = require('fs'), path = require('path'), SRC = path.join(__dirname, '..');
let seed = 5; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
eval(['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') + `
;(function () {
  TEAMS.push(...JSON.parse(fs.readFileSync(path.join(SRC, 'teams.json'), 'utf8')));
  const cal = JSON.parse(fs.readFileSync(path.join(SRC, 'calendar.json'), 'utf8')), id = process.argv[2] || 'monza';
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type: 'practice', difficulty: 2, playerTeam: 'vireo', playerName: 'T', startCompound: 'M', damage: 'off' });
  W.assists = { tc: 1, abs: true, steer: true, autoGear: true, autoAero: true }; W.onMessage = () => {};
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  // the example controller from the README: follow the racing line, slow for the curvature ahead
  let calls = 0;
  globalThis.ot26Driver = o => {
    calls++;
    const k = Math.min(19, Math.max(0, Math.round(o.v * 0.25 / 10))), look = o.ahead[k];
    const steer = 0.15 * (look.lineD - o.d) - 4 * o.heading + o.v * o.v * look.curvature / 32;
    let vMax = 95;
    for (const a of o.ahead) vMax = Math.min(vMax, Math.sqrt(Math.max(0, 2.6 * 9.81 / Math.max(Math.abs(a.curvature), 1e-4)) + 2 * 20 * a.dist));
    const vC = Math.sqrt(2.6 * 9.81 / Math.max(Math.abs(o.ahead[0].curvature), 1e-4));
    vMax = Math.min(vMax, vC + 8);
    return o.v < vMax - 2 ? { thr: 1, brk: 0, steer } : o.v > vMax + 2 ? { thr: 0, brk: 1, steer } : { thr: 0.4, brk: 0, steer };
  };
  const P = W.players[0], inp = { thr: 0, brk: 0, steer: 0 };
  let off = 0, steps = 0;
  for (; steps < 120 * 330 && P.lapTimes.length < 2; steps++) { worldStep(W, 1 / 120, inp); if (P.offTrack) off++; if (steps % 30 === 0) recordFlashback(W); }
  ok(calls > 1000, 'the driver hook drove the car (' + calls + ' calls)');
  ok(P.lapTimes.length >= 2, 'the hook completed ' + P.lapTimes.length + ' timed laps: ' + P.lapTimes.map(l => l.t.toFixed(2) + ' s').join(', '));
  ok(off / steps < 0.06, 'mostly on the track (' + (100 * off / steps).toFixed(1) + ' % of the time off)');
  const R = P.tele, C = TELE_COLS.length, hz = R.n / W.time;
  ok(Math.abs(hz - 20) < 0.5, 'recorded at ' + hz.toFixed(2) + ' Hz (' + R.n + ' samples, ' + C + ' channels)');
  const lapKeys = Object.keys(R.laps).map(Number);
  ok(lapKeys.length === P.lapTimes.length && lapKeys.every(k => Math.abs(R.laps[k].t - P.lapTimes.find(l => l.t === R.laps[k].t).t) < 1e-9), 'lap table matches the timing: laps ' + lapKeys.join(', '));
  const L = teleLap(P, lapKeys[lapKeys.length - 1]), vmax = Math.max(...L.v);
  ok(L.d.length > 15 * R.laps[lapKeys[lapKeys.length - 1]].t && L.d[L.d.length - 1] > W.T.L * 0.97, 'lap trace covers the lap (' + L.d.length + ' samples to ' + L.d[L.d.length - 1].toFixed(0) + ' of ' + W.T.L.toFixed(0) + ' m, top ' + vmax.toFixed(0) + ' km/h)');
  ok(L.thr.some(x => x > 0.9) && L.brk.some(x => x > 0.9), 'throttle and brake channels carry the inputs');
  const csv = teleCSV(W).split(NL), head = csv[0].split(',');
  ok(csv.length === R.n + 1 && head.length === C + 3, 'CSV: header + ' + (csv.length - 1) + ' rows, ' + head.length + ' columns');
  ok(csv.slice(1).every(l => l.split(',').length === head.length), 'every CSV row has every column');
  const row = csv.find(l => l.split(',')[2] === String(lapKeys[0])).split(','), col = n => row[head.indexOf(n)];
  ok(col('lap_final_s') === R.laps[lapKeys[0]].t.toFixed(3) && col('lap_valid') !== '', "rows carry their lap's final time and validity (" + col('lap_final_s') + ' s)');
  const n0 = R.n, t0 = W.time, back = flashback(W, 3); worldStep(W, 1 / 120, inp);
  ok(back > 0.4 && R.n < n0 && R.buf[(R.n - 1) * C] <= W.time + 1e-3, 'a ' + back.toFixed(2) + ' s flashback drops the undone samples (' + n0 + ' -> ' + R.n + ')');
  globalThis.ot26Driver = () => { throw new Error('boom'); }; const ce = console.error; console.error = () => {};
  worldStep(W, 1 / 120, inp); console.error = ce;
  ok(globalThis.ot26Driver === null, 'a driver that throws is switched off and the controls go back to the player');
  globalThis.ot26Driver = () => ({ thr: NaN, brk: 7, steer: -9 }); const c = extDriver(W, P);
  ok(c.thr === 0 && c.brk === 1 && c.steer === -1, 'out-of-range driver output is clamped');
  globalThis.ot26Driver = null;
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exitCode = fails ? 1 : 0;
})();`);
