// Hard hits spin AI cars: stage a player car hitting an AI car's rear corner at speed, then follow the AI car
// through the spin, the stop, turning round and rejoining. Checks the field avoids it and nothing goes NaN.
const __SRCDIR = require('path').join(__dirname, '..');
const fs = require('fs'), path = require('path');
let seed = 99; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR,'calendar.json'),'utf8'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
for (const [id, closing, lat] of [['monza', 16, 0.9], ['silverstone', 10, 1.2], ['spa', 6, 0]]) {
  seed = 99;                                                      // every case starts from the same random sequence, so one case does not depend on the others
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'race', laps: 3, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 10 });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
  const P = W.player, msgs = []; W.onMessage = (c, t) => msgs.push((c ? c.driver.code + ': ' : '') + t);
  for (let n = 0; n < SIM_HZ * 45; n++) worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
  const A = W.cars.find(c => c.ai && !c.pitState && c.pos === P.pos - 1) || W.cars.find(c => c.ai && c.pos === 2);
  const yaw = A.pose.yaw, tx = Math.cos(yaw), ty = Math.sin(yaw), nx = -ty, ny = tx;
  W.autopilot = false; P.x = A.pose.x - tx * 7.2 + nx * lat; P.y = A.pose.y - ty * 7.2 + ny * lat; P.psi = yaw; P.vx = A.v + closing; P.vy = 0; P.r = 0; for (let k = 0; k < P.w.length; k++) P.w[k] = P.vx / P.spec.R;
  let spun = false, maxYaw = 0, stopped = false, back = false, tBack = 0, nan = false, minGap = 99;
  for (let n = 0; n < SIM_HZ * 40; n++) {
    if (n === SIM_HZ) W.autopilot = true;
    worldStep(W, 1 / SIM_HZ, n < SIM_HZ ? {thr:1,brk:0,steer:0} : {thr:0,brk:0,steer:0});
    if (A.spinOut) { spun = true; maxYaw = Math.max(maxYaw, Math.abs(A.spinYaw || 0)); if (A.spinOut.stopped) stopped = true; }
    if (spun && !A.spinOut && !back) { back = true; tBack = n / SIM_HZ; }
    if (!isFinite(A.s) || !isFinite(A.d) || !isFinite(A.pose.yaw)) nan = true;
    if (spun && A.v < 6) for (const o of W.cars) { if (o === A || !o.ai || o.pitState) continue; const g = Math.hypot(o.pose.x - A.pose.x, o.pose.y - A.pose.y); if (g < minGap) minGap = g; }
  }
  const expectSpin = closing > 7 && lat > 0; console.log('  contact', JSON.stringify(A._lastHit));
  console.log(id.padEnd(11), 'closing', closing, 'm/s', '| spun', spun, '| max rotation', Math.round(maxYaw * 57.3) + ' deg', '| stopped', stopped, '| rejoined', back, back ? 'after ' + tBack.toFixed(1) + ' s' : '', '| v now', Math.round(A.v * 3.6), 'km/h', '| nearest AI while slow', minGap.toFixed(1), 'm', '| msgs', msgs.filter(m => /SPINS|INCIDENT|PENALTY/.test(m)).join(' / '));
  ok(spun === expectSpin, id + (expectSpin ? ': hard corner hit spins the car' : ': light hit does not spin it'));
  if (spun) { ok(stopped && back && A.v > 20, id + ': spun car stops, turns round and rejoins at speed'); ok(maxYaw > 1.2, id + ': it really rotates (' + Math.round(maxYaw * 57.3) + ' deg)'); ok(minGap > 2.2, id + ': the field gets past without hitting it'); }
  ok(!nan, id + ': no NaN');
}
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})();`);
