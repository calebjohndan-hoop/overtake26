// Pit-lane timing, measured the way the timing loops see it. A 5-lap race where every AI car makes one stop (spread over
// laps 1-3), on one circuit or all of them. Reports the speed at the pit-entry speed line, the time from the Pit IN line to
// the Pit OUT line (the 80 km/h zone, stop included), the whole pit road from leaving the track to rejoining, the time a
// stop costs against staying out, and the speed at which cars rejoin.
// node tests/pit_timing.js [track|all]      (all: every circuit, 8 at a time)
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');
const fs = require('fs'), path = require('path'), cp = require('child_process');
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR, 'calendar.json'), 'utf8'));
const arg = process.argv[2] || 'monza';
if (arg === 'all') {                                               // fan out: one child process per circuit
  const ids = cal.map(t => t.id), out = {}; let next = 0, running = 0, bad = 0;
  const go = () => {
    while (running < 8 && next < ids.length) {
      const id = ids[next++]; running++;
      const ch = cp.fork(__filename, [id], { silent: true }); let buf = '';
      ch.stdout.on('data', d => buf += d); ch.stderr.on('data', d => buf += d);
      ch.on('exit', code => { out[id] = buf.trim(); if (code) bad++; running--; if (next < ids.length) go(); else if (!running) done(); });
    }
  };
  const done = () => { for (const id of ids) console.log(out[id]); console.log(bad ? bad + ' CIRCUIT(S) FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0); };
  go();
} else {
  let seed = 3; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
  eval(src + `
  ;(function(){
  TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR, 'teams.json'), 'utf8')));
  const def = cal.find(t => t.id === arg); if (!def) { console.log('no circuit', arg); process.exit(2); }
  // contact damage off: a puncture or a broken suspension would add a stop or end the run in the middle of the measurement
  const W = createWorld({ trackDef: def, type: 'race', laps: 5, difficulty: 2, playerTeam: 'vireo', playerName: 'T', startCompound: 'M', startPos: 0, wearMode: 'real', damage: 'off' });
  W.autopilot = true; W.assists = { tc: 1, abs: true, steer: true, autoGear: true, autoAero: true }; W.onMessage = () => {};
  const P = W.T.pit, h = 1 / SIM_HZ, rec = new Map(), thru = [], open = new Map(), stopLap = c => 1 + (c.idx % 3);
  for (let n = 0; n < SIM_HZ * 60 * 20; n++) {
    worldStep(W, h, { thr: 0, brk: 0, steer: 0 });
    if (W.session.state === 'finished') break;
    if (W.session.state !== 'race') continue;
    for (const c of W.cars) {
      if (c.retired || !c.ai) continue;
      if (c.lap === stopLap(c) && !c.pitState && !rec.has(c) && !c.wantPit) { c.wantPit = true; c.nextCompound = 'H'; }
      const rel = fwdDist(W.T, P.sEntry, c.s); let r = rec.get(c);
      if (c.pitState && !r) rec.set(c, r = { t0: W.time });
      if (r && !r.done) {
        if (c.pitState === 1 && r.vLine == null && rel >= P.ramp) { r.vLine = c.v * 3.6; r.tIn = W.time; }
        if (c.pitState === 3 && r.tOut == null && rel > P.len - P.ramp) r.tOut = W.time;
        if (!c.pitState) { r.done = true; r.road = W.time - r.t0; r.vOut = c.v * 3.6; r.zone = r.tOut - r.tIn; }
      }
      if (!c.pitState && r && r.done && c.lap > stopLap(c) + 1) {    // the same stretch on track, flat out, a lap after the stop
        const o = open.get(c);
        if (rel < 30 && !o) open.set(c, { t: W.time - rel / Math.max(1, c.v) });
        if (o && !o.done && rel > P.len && rel < P.len + 60) { o.done = true; thru.push(W.time - o.t - (rel - P.len) / Math.max(1, c.v)); }
      }
    }
  }
  const all = [...rec.values()].filter(r => r.done), med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const f = k => med(all.map(r => r[k])), lineMax = Math.max(...all.map(r => r.vLine)), nan = W.cars.some(c => !isFinite(c.s) || !isFinite(c.v));
  const unfinished = [...rec].filter(([c, r]) => !r.done && !c.retired).length, ok = all.length >= 18 && lineMax <= 80.5 && !nan && !unfinished;
  console.log((ok ? 'PASS ' : 'FAIL ') + arg.padEnd(11), 'stops', String(all.length).padStart(2), '| at the speed line', f('vLine').toFixed(1), 'km/h (max', lineMax.toFixed(1) + ') | Pit IN to Pit OUT', f('zone').toFixed(1),
    's | whole pit road', f('road').toFixed(1), 's | a stop costs', (f('road') - med(thru)).toFixed(1), 's | rejoin at', f('vOut').toFixed(0), 'km/h', unfinished ? '| UNFINISHED ' + unfinished : '', nan ? '| NaN' : '');
  process.exit(ok ? 0 : 1);
  })();
  `);
}
