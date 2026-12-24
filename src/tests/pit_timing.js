// Pit-lane timing, measured the way the timing loops see it. A 5-lap race where every AI car makes one stop (spread over
// laps 1-3), on one circuit or all of them. Reports the speed at the pit-entry speed line, the time from the Pit IN line to
// the Pit OUT line (the speed-limit zone, stop included), the whole pit road from leaving the track to rejoining, the time a
// stop costs against staying out, the time it loses from 300 m before the pit road to 300 m after it (pit lap minus the
// same car's next lap, the way the real stops are measured from OpenF1 data), and the speed at which cars rejoin.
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
  const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
  eval(src + `
  ;(function(){
  TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR, 'teams.json'), 'utf8')));
  const def = cal.find(t => t.id === arg); if (!def) { console.log('no circuit', arg); process.exit(2); }
  // contact damage off: a puncture or a broken suspension would add a stop or end the run in the middle of the measurement
  const W = createWorld({ trackDef: def, type: 'race', laps: 5, difficulty: 2, playerTeam: 'vireo', playerName: 'T', startCompound: 'M', startPos: 0, wearMode: 'real', damage: 'off' });
  W.autopilot = true; W.assists = { tc: 1, abs: true, steer: true, autoGear: true, autoAero: true }; W.onMessage = () => {};
  const P = W.T.pit, h = 1 / SIM_HZ, rec = new Map(), thru = [], open = new Map(), stopLap = c => 1 + (c.idx % 3);
  const L = W.T.L, A = (P.sEntry - 300 + L) % L, B = (P.sExit + 300) % L, ab = new Map();   // 300 m before the pit road leaves the track, 300 m after it rejoins
  const past = (s0, s1, X) => ((s0 - X) % L + L) % L > L / 2 && ((s1 - X) % L + L) % L < L / 2;
  for (let n = 0; n < SIM_HZ * 60 * 20; n++) {
    const s0 = W.cars.map(c => c.s);
    worldStep(W, h, { thr: 0, brk: 0, steer: 0 });
    if (W.session.state === 'finished') break;
    if (W.session.state !== 'race') continue;
    for (const [k, c] of W.cars.entries()) {
      if (c.retired || !c.ai) continue;
      let q = ab.get(c); if (!q) ab.set(c, q = { runs: [], cur: null });
      const at = X => W.time - (((c.s - X) % L + L) % L) / Math.max(1, c.v);
      if (past(s0[k], c.s, A)) q.cur = { t: at(A), pit: false };
      if (q.cur && c.pitState) q.cur.pit = true;
      if (q.cur && past(s0[k], c.s, B)) { q.runs.push({ dt: at(B) - q.cur.t, pit: q.cur.pit }); q.cur = null; }
      if (c.lap === stopLap(c) && !c.pitState && !rec.has(c) && !c.wantPit) { c.wantPit = true; c.nextCompound = 'H'; }
      const rel = fwdDist(W.T, P.sEntry, c.s); let r = rec.get(c);
      if (c.pitState && !r) rec.set(c, r = { t0: W.time });
      if (r && !r.done) {
        if (c.pitState === 1 && r.vLine == null && rel >= P.rampIn) { r.vLine = c.v * 3.6; r.tIn = W.time; }
        if (c.pitState === 3 && r.tOut == null && rel > P.len - P.rampOut) r.tOut = W.time;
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
  const lost = [];
  for (const q of ab.values()) { const i = q.runs.findIndex(r => r.pit); if (i >= 0 && q.runs[i + 1] && !q.runs[i + 1].pit) lost.push(q.runs[i].dt - q.runs[i + 1].dt); }
  const unfinished = [...rec].filter(([c, r]) => !r.done && !c.retired).length, ok = all.length >= 18 && lineMax <= P.limitKph + 0.5 && !nan && !unfinished;
  console.log((ok ? 'PASS ' : 'FAIL ') + arg.padEnd(11), 'stops', String(all.length).padStart(2), '| at the speed line', f('vLine').toFixed(1), 'km/h (max', lineMax.toFixed(1) + ') | Pit IN to Pit OUT', f('zone').toFixed(1),
    's | whole pit road', f('road').toFixed(1), 's | a stop costs', (f('road') - med(thru)).toFixed(1), 's | loses', med(lost).toFixed(1), 's from 300 m before to 300 m after | rejoin at', f('vOut').toFixed(0), 'km/h', unfinished ? '| UNFINISHED ' + unfinished : '', nan ? '| NaN' : '');
  process.exit(ok ? 0 : 1);
  })();
  `);
}
