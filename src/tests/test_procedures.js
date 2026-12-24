// Race procedures, as in a real Grand Prix: formation lap (the field lines up in its grid slots, then the start),
// red flag (race suspended, cars lined up in race order, standing restart), black & orange flag (loose bodywork
// must be repaired) and the "give the place back" rule for passing off the track.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path');
let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR,'calendar.json'),'utf8'));
const mk = (id, extra) => { seed = 7; _seed = 12345; const W = createWorld(Object.assign({ trackDef: cal.find(t => t.id === id), type:'race', laps: 5, difficulty: 1, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 12 }, extra || {}));
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true }; const msgs = []; W.onMessage = (c, t) => msgs.push((c ? c.driver.code + ': ' : '') + t); W.msgs = msgs; return W; };
const run = (W, secs, each, inp) => { for (let n = 0; n < SIM_HZ * secs; n++) { worldStep(W, 1/SIM_HZ, inp || {thr:0,brk:0,steer:0}); if (each && each(W) === false) break; if (W.session.state === 'finished' && W.time - W.session.endT > 3) break; } };
const nanIn = W => W.cars.some(c => !isFinite(c.s) || !isFinite(c.d) || !isFinite(c.v));
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };
const ONLY = process.argv[2];

// 1. Formation lap: the field drives a lap in grid order, parks in its slots, then the lights
for (const [id, sp] of (ONLY && ONLY !== 'form' ? [] : [['monza', 12], ['monaco', 12], ['silverstone', 12], ['monza', 10], ['spa', 9], ['baku', 15]])) {
  const W = mk(id, { formation: true, startPos: sp, laps: sp === 12 ? 5 : 10 }), P = W.player;
  check(W.session.state === 'preform', id + ': race opens with the field on the grid before the formation lap');
  let hurt = null, tForm = null, tGrid = null, nan = false, minGap = 99, offSlot = 0, order = null;
  run(W, 400, W => {
    if (nanIn(W)) nan = true;
    if (W.session.state === 'formation' && tForm == null) tForm = W.time;
    if (W.session.state === 'formation') for (const a of W.cars) for (const b of W.cars) { if (a === b || a.idx > b.idx) continue; const g = Math.hypot(a.pose.x - b.pose.x, a.pose.y - b.pose.y); if (g < minGap && (a.v > 3 || b.v > 3)) minGap = g; }
    if (W.session.state === 'grid' && tGrid == null) {
      tGrid = W.time;
      for (const c of W.cars) if (!c.retired && (Math.abs(fwdDist(W.T, c.s, c.formSlotS)) > 1.2 && fwdDist(W.T, c.s, c.formSlotS) < W.T.L - 1.2 || Math.abs(c.d - c.startD) > 0.6)) offSlot++;
      order = W.cars.filter(c => !c.retired).sort((a, b) => b.prog - a.prog).map(c => c.gridPos);
    }
    if (W.session.state === 'race') return false;
    if (!hurt) { const c = W.cars.find(c => c.damage > 0 || c.retired || c.puncture); if (c) hurt = c.driver.code + ' (' + W.session.state + ')'; }
  });
  check(!hurt, id + ' P' + sp + ': nobody damaged or retired on the formation lap' + (hurt ? ' — ' + hurt : ''));
  const lapT = W.T.L / 50;
  check(tForm != null && tGrid != null, id + ': formation lap ran and the field lined up (' + (tGrid && tForm ? (tGrid - tForm).toFixed(0) + ' s, a racing lap is ~' + lapT.toFixed(0) + ' s' : 'never') + ')');
  check(offSlot === 0, id + ': every car stopped in its own grid slot (' + offSlot + ' out of place)');
  check(order && order.every((g, k) => k === 0 || g > order[k - 1]), id + ': running order on the grid is the qualifying order');
  check(W.session.state === 'race', id + ': lights went out after the formation lap');
  check(!nan, id + ': no NaN during the formation lap');
  check(minGap > 1.2, id + ': no cars driving through each other on the formation lap (closest ' + minGap.toFixed(1) + ' m)');
  check(!(P.penTotal > 0) && !(P.tlWarn > 0), id + ': no penalties or track-limit warnings on the formation lap');
  check(W.msgs.some(m => /BLUE/.test(m)), id + ': grid panels flash blue before the start');
  let lapsOk = true; run(W, 40, W => { if (nanIn(W)) lapsOk = false; });
  check(lapsOk && W.cars.filter(c => !c.retired).every(c => c.lap >= 0), id + ': race under way after the start, every car timed from the line');
}

// 2. A player who never moves on the formation lap: the field gets round them, they are put in their slot
if (!ONLY || ONLY === 'stall') {
  const W = mk('spielberg', { formation: true }); W.autopilot = false;
  let tGrid = null; run(W, 400, W => { if (W.session.state === 'grid' && tGrid == null) tGrid = W.time; if (W.session.state === 'race') return false; });
  check(tGrid != null && W.player.formParked === false, 'stalled player: the field went round, the player was placed on the grid and the start went ahead');
}

// 3. Red flag: the race is stopped, the cars line up in race order and the race restarts from the grid
if (!ONLY || ONLY === 'red') {
  const W = mk('barcelona', { laps: 8 }); run(W, 120);
  const before = W.cars.filter(c => !c.retired).sort((a, b) => b.prog - a.prog), lead = before[0], raceStart = W.raceStart, leadLap = lead.lap;
  const fired = redFlagCheck(W, 'test accident');
  check(fired && W.session.state === 'red', 'red flag stops the race');
  let sawRed = false; run(W, 9, W => { if (W.player.flagState === 'red') sawRed = true; });
  check(sawRed, 'player sees the red flag');
  check(W.session.state === 'grid', 'after the suspension the field is on the grid for a standing restart (' + W.session.state + ')');
  const now = W.cars.filter(c => !c.retired).sort((a, b) => b.prog - a.prog);
  check(now.map(c => c.idx).join() === before.filter(c => !c.retired).map(c => c.idx).join(), 'restart grid is the running order at the red flag');
  check(now.every(c => !c.wingD || Math.max(c.wingD[0], c.wingD[1]) === 0), 'damage repaired during the suspension');
  let tRace = null; run(W, 30, W => { if (W.session.state === 'race' && tRace == null) { tRace = W.time; return false; } });
  check(tRace != null && W.raceStart === raceStart, 'standing restart, race clock keeps counting from the original start');
  check(redFlagCheck(W, 'again') === false, 'no second red flag in a short race');
  let nan = false; run(W, 900, W => { if (nanIn(W)) nan = true; });
  check(!nan && W.session.state === 'finished', 'race after the restart runs to the flag without NaN (' + W.session.state + ', leader on lap ' + (lead.lap + 1) + ' of ' + W.session.laps + ')');
  check(lead.lap >= leadLap, 'lap count carried over');
}

// 4. Black & orange flag: loose front wing -> the car must pit; ignoring it twice means a black flag
if (!ONLY || ONLY === 'bo') {
  const W = mk('spielberg', { laps: 10 }); run(W, 40); const P = W.player;
  P.wingD = [0.45, 0]; updateDamage(P);
  let pitted = false; run(W, 200, W => { if (P.pitState) pitted = true; if (pitted && !P.pitState) return false; });
  check(W.msgs.some(m => /BLACK & ORANGE/.test(m)), 'black & orange flag shown for a hanging front wing');
  check(pitted && Math.max(P.wingD[0], P.wingD[1]) === 0 && !P.boFlag && !P.retired, 'car pitted, new wing fitted, flag withdrawn');
  const W2 = mk('spielberg', { laps: 10 }); run(W2, 40); const Q = W2.player;
  Q.wingD = [0.45, 0]; updateDamage(Q);
  run(W2, 260, W => { Q.pitRequest = null; if (Q.retired) return false; });
  check(Q.retired && Q.dsq, 'driver who ignores it is disqualified (black flag)');
}

// 5. Passing off the track: told to give the place back, else a 5 s penalty
if (!ONLY || ONLY === 'pass') {
  const W = mk('barcelona', { laps: 8 }); run(W, 60); const P = W.player, T = W.T;
  const A = W.cars.filter(c => c.ai && !c.pitState && c.prog > P.prog && !W.cars.some(o => o !== c && o !== P && Math.abs(o.prog - c.prog) < 40)).sort((a, b) => a.prog - b.prog)[0];   // a car with no other within the 60 m jump
  P.placeAt(T, A.s - 30, A.d, A.v); run(W, 0.3);
  P.lastOffT = W.time; P.placeAt(T, A.s + 30, A.d, A.v + 1); run(W, 0.5);
  check(P.owed && P.owed.idx === A.idx, 'gaining a place off the track: told to give it back to ' + A.driver.code);
  const pen0 = P.penTotal || 0; run(W, 12, W => { if (!P.owed) return false; });
  const gaveBack = W.msgs.some(m => /given back/.test(m)), pen = (P.penTotal || 0) > pen0;
  check(gaveBack || pen, 'either the place is handed back or a 5 s penalty follows (' + (gaveBack ? 'given back' : pen ? 'penalty' : 'nothing') + ')');
}
// 6. Two dry compounds in a dry race: the AI plans its stop, a lapped car still stops in time, the AI-driven player
//    gets the pit call, a human gets the radio reminder, and a car that takes the flag on one compound is disqualified
if (!ONLY || ONLY === 'two') {
  const W = mk('barcelona', { laps: 20 }); run(W, 40); const P = W.player, S = W.session;
  check(W.needTwo, 'two-compound rule in force for a dry race');
  const ai = W.cars.filter(c => c.ai && !c.pitState && !c.retired), A = ai[0], B = ai[1], C = ai[2];
  A.lap = 8; A.used = new Set([A.compound]); A.planLap = 9; A.wantPit = false; aiPitDecision(A, W);
  check(A.wantPit && A.nextCompound !== A.compound, 'AI boxes in its planned window for a different compound (' + A.compound + ' > ' + A.nextCompound + ')');
  for (const c of W.cars) if (c !== B) c.lap = Math.max(c.lap, S.laps - 3);
  B.lap = S.laps - 6; B.used = new Set([B.compound]); B.planLap = 99; B.wantPit = false; aiPitDecision(B, W);
  check(B.wantPit, 'a lapped AI car stops for its second compound while the leader has 3 laps left');
  for (const c of W.cars) c.lap = 1;
  C.lap = 5; C.used = new Set([C.compound]); C.planLap = 99; C.wantPit = false; aiPitDecision(C, W);
  check(!C.wantPit, 'no stop before the window on fresh tyres');
  P.lap = 9; P.used = new Set(['M']); P.planLap = 10; P.pitRequest = null; playerPitWall(W, P);
  check(P.pitRequest && P.pitRequest !== 'M', 'AI driving the player car: the pit wall calls it in for a different compound (' + P.pitRequest + ')');
  W.autopilot = false; P.pitRequest = null; P.lap = S.laps - 9; W.msgs.length = 0; playerPitWall(W, P);
  check(W.msgs.some(m => /second dry compound/.test(m)), 'driving yourself: the radio warns that a second compound is still to run');
  W.autopilot = true; P.used = new Set(['M']); twoCompoundCheck(W, P); A.used = new Set(['M', 'H']); twoCompoundCheck(W, A);
  const R = raceClassification(W), rp = R.find(r => r.car === P);
  check(P.dsq && !A.dsq && rp.pos === R.length && rp.points === 0, 'one dry compound at the flag: disqualified, classified last, no points');
  const W2 = mk('barcelona', { laps: 20 }), Q = W2.player; Q.used = new Set(['M', 'I']); twoCompoundCheck(W2, Q);
  check(!Q.dsq, 'no disqualification once wet-weather tyres were used');
}

// 7. Blue flags with the AI driving the player's car: it moves off the line, the leader gets by, no penalty
if (!ONLY || ONLY === 'blue') {
  const W = mk('monza', { laps: 10 }); run(W, 40); const P = W.player, T = W.T;
  const L = W.cars.filter(c => c.ai && !c.pitState && !c.retired).sort((a, b) => b.prog - a.prog)[0];
  let s0 = 0; for (let i = 0, run0 = 0; i < T.N * 2; i++) { const k = i % T.N; run0 = Math.abs(T.lk[k]) < 1 / 1500 ? run0 + 1 : 0; if (run0 * T.ds > 600) { s0 = (k * T.ds - 560 + T.L) % T.L; break; } }   // the start of a long straight
  P.placeAt(T, s0 + 60, T.lineD[trackIdx(T, s0 + 60)], 75);
  L.lap = P.lap + 1; L.s = s0; L.d = T.lineD[trackIdx(T, s0)]; L.v = 82; L.prog = L.lap * T.L + L.s; trackPose(L, T, 0);
  const pen0 = P.penTotal || 0; let moved = 0, by = false;
  run(W, 30, W => { if (P.apBlue > 0.5) moved = Math.max(moved, Math.abs(P.d - T.lineD[trackIdx(T, P.s)])); if (L.prog - T.L > P.prog + 10) { by = true; return false; } });
  check(moved > 1.5, 'AI-driven player moves off the racing line for the car lapping it (' + moved.toFixed(1) + ' m)');
  check(by && (P.penTotal || 0) === pen0, "the leader gets by with no blue-flag penalty (" + (by ? "by" : "still behind") + ", pen " + ((P.penTotal || 0) - pen0) + ")");
  // the rule is about holding up one car: letting a train of leaders through one by one is fine, blocking one is not
  const [A, B] = W.cars.filter(c => c.ai && c !== L && !c.pitState && !c.retired);
  const behind = c => { c.lap = P.lap + 1; c.s = (P.s - 15 + T.L) % T.L; c.d = P.d; c.v = P.v; c.prog = c.lap * T.L + c.s; };
  const away = c => { c.lap = P.lap - 2; c.prog = c.lap * T.L + c.s; };
  const flags = secs => { for (let n = 0; n < SIM_HZ * secs; n++) stepFlags(W, 1 / SIM_HZ); };
  const pen1 = P.penTotal || 0; P.blueT = 0;
  for (const c of W.cars) if (c !== P && c !== A && c !== B) away(c);
  away(B); behind(A); flags(15); away(A); behind(B); flags(15);
  check((P.penTotal || 0) === pen1, 'two leaders let through one after the other (15 s each under blue): no penalty');
  flags(6);
  check((P.penTotal || 0) === pen1 + 5, 'holding the same car up for over 20 s: 5 s penalty for ignoring blue flags');
  // a leader coming up to lap the AI-driven player from 8 points round the lap: it gets by quickly every time
  const times = [];
  for (let k = 0; k < 8; k++) {
    const W = mk('monza', { laps: 10, startPos: 0 }), P = W.player, T = W.T; run(W, 25);
    const ais = W.cars.filter(c => c.ai && !c.pitState && !c.retired).sort((a, b) => b.prog - a.prog), L = ais[0];
    for (const c of ais) if (c !== L) { c.retired = true; c.hidden = true; }
    const s0 = T.L * k / 8; P.placeAt(T, s0 + 45, T.lineD[trackIdx(T, s0 + 45)], 60);
    L.lap = P.lap + 1; L.s = s0; L.d = T.lineD[trackIdx(T, s0)]; L.v = 62; L.prog = L.lap * T.L + L.s; trackPose(L, T, 0);
    const pen0 = P.penTotal || 0; let t = 0; run(W, 60, W => { t += 1 / SIM_HZ; if (L.prog - T.L > P.prog + 6) return false; });
    times.push((L.prog - T.L > P.prog + 6) && (P.penTotal || 0) === pen0 ? t : Infinity);
  }
  check(times.every(t => t < 20), 'lapped from 8 points round Monza: the leader gets by within 20 s every time, no penalty (' + times.map(t => isFinite(t) ? t.toFixed(0) : 'X').join(' ') + ' s)');
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})();
`);
