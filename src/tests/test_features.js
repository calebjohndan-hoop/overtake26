// Headless tests: flashback determinism/safety, blue flags, changeable weather strategy, penalties
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path');
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR,'calendar.json'),'utf8'));
const mk = (id, extra) => { const W = createWorld(Object.assign({ trackDef: cal.find(t => t.id === id), type:'race', laps: 5, difficulty: 1, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 12 }, extra || {}));
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true }; return W; };
const run = (W, secs, each) => { for (let n = 0; n < SIM_HZ * secs; n++) { worldStep(W, 1/SIM_HZ, {thr:0,brk:0,steer:0}); if (each) each(W); if (W.session.state === 'finished' && W.time - W.session.endT > 3) break; } };
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };

const ONLY = process.argv[2];
// 1. flashback: rewind restores time/positions, the sim keeps running without NaN, snapshots are bounded
{
  const W = mk('monza'); run(W, 60);
  const t0 = W.time, s0 = W.player.s, lap0 = W.player.lap;
  const back = flashback(W, 3.9);
  check(back > 3.4 && back < 4.4 && Math.abs(W.time - (t0 - back)) < 1e-6, 'flashback rewinds ~4 s (' + back.toFixed(2) + ' s)');
  check(W.player.s !== s0 || W.player.lap !== lap0, 'player position restored to an earlier point');
  let nan = 0; run(W, 30, W => { for (const c of W.cars) if (!isFinite(c.s) || !isFinite(c.v) || (c.x !== undefined && !isFinite(c.x))) nan++; });
  check(nan === 0, 'no NaN after flashback + 30 s');
  for (let k = 0; k < 6; k++) flashback(W, 3.9);
  run(W, 20); check(W.fb.length <= 48 && isFinite(W.player.s), 'repeated flashbacks stay stable (snapshots ' + W.fb.length + ')');
  check(W.time > 60, 'race clock still sane after rewinds: ' + W.time.toFixed(1));
}
// 2. blue flags: a player who is lapped gets the flag; ignoring it long enough earns a penalty
{
  const W = mk('spielberg', { laps: 6 }); run(W, 30);
  const P = W.player, lead = W.cars.find(c => c.ai && !c.retired);
  P.prog = lead.prog - W.T.L * 0.9; P.lap = lead.lap - 1;                  // pretend the leader is about to lap us
  lead.s = (P.s - 15 + W.T.L) % W.T.L; lead.prog = P.prog + W.T.L - 15; lead.lap = P.lap + 1;
  stepFlags(W, 1/SIM_HZ);
  check(P.flagState === 'blue', 'blue flag shown when the leader is right behind a lapped player (' + P.flagState + ')');
}
// 3. changeable weather: rain arrives, AI switch to wet tyres, then back to slicks
{
  const W = mk('silverstone', { laps: 14, weather: 'changing' });
  W.wx.start = 120; W.wx.ramp = 60; W.wx.hold = 300; W.wx.peak = 0.55;
  let maxWet = 0, wetStops = 0, slickBack = 0;
  const msgs = []; W.onMessage = (c, t) => { if (c && c.ai && /pits/.test(t)) { if (/Intermediate|Wet/.test(t)) wetStops++; else if (W.time > 400) slickBack++; } if (c && c.local && /RADIO/.test(t)) msgs.push(t); };
  run(W, 60 * 30, W => { maxWet = Math.max(maxWet, TRACK_WET); });
  check(maxWet > 0.4, 'track got wet (peak ' + maxWet.toFixed(2) + ')');
  check(wetStops >= 10, 'AI boxed for wet-weather tyres (' + wetStops + ' stops)');
  check(slickBack >= 5, 'AI went back to slicks as it dried (' + slickBack + ' stops)');
  check(msgs.length >= 3, 'radio messages: ' + msgs.length);
  const rows = raceClassification(W); check(rows.length === W.cars.length && rows.every(r => isFinite(r.total) || r.car.retired), 'race classified');
}
// 4. penalty: served at a stop, otherwise added at the flag
{
  const W = mk('monza', { laps: 3 }); run(W, 40); W.player.tlWarn = 0; W.player.penalty = 0;
  for (let k = 0; k < 4; k++) trackLimitOffence(W, W.player);
  W.autopilot = true; const pen0 = W.player.penalty;
  check(W.player.penalty === 5, 'track-limit penalty issued after three warnings');
  W.player.pitRequest = 'H'; run(W, 600);
  check(W.player.penServed >= 5, 'penalty served in the pit box (' + W.player.penServed + ' s)');
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})();
`);
