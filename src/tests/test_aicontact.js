// How often do AI cars overlap each other (bodies touching), with what closing speed? Full-field races, AI only.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8')); let total = 0, hard = 0;
for (const id of (process.argv[2] || 'monza,monaco,silverstone,spa,baku,budapest').split(',')) {
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'race', laps: +(process.argv[3] || 5), difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 21 });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
  const T = W.T, seen = new Map(); let n = 0, h = 0, worst = 0;
  for (let k = 0; k < SIM_HZ * 60 * 12 && W.session.state !== 'finished'; k++) {
    worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0}); if (k % 2) continue;
    const A = W.cars.filter(c => c.ai && !c.retired && !c.pitState && !c.hidden);
    for (let a = 0; a < A.length; a++) for (let b = a + 1; b < A.length; b++) {
      const p = A[a], q = A[b]; let ds = q.s - p.s; if (ds > T.L / 2) ds -= T.L; if (ds < -T.L / 2) ds += T.L;
      if (Math.abs(ds) > 6 || Math.abs(q.d - p.d) > 2.4) continue;
      const dx = q.pose.x - p.pose.x, dy = q.pose.y - p.pose.y; if (dx * dx + dy * dy > 36) continue;
      // body overlap test with the same circles the player collision uses
      let pen = 0; const pc = Math.cos(p.pose.yaw), ps = Math.sin(p.pose.yaw), qc = Math.cos(q.pose.yaw), qs = Math.sin(q.pose.yaw);
      for (const oa of CAR_CIRCLES) for (const ob of CAR_CIRCLES) pen = Math.max(pen, 1.96 - Math.hypot(p.pose.x + pc * oa - q.pose.x - qc * ob, p.pose.y + ps * oa - q.pose.y - qs * ob));
      if (pen <= 0.05) continue;
      const key = p.idx + '-' + q.idx; if (W.time - (seen.get(key) ?? -9) < 3) { seen.set(key, W.time); continue; } seen.set(key, W.time);
      const closing = Math.abs((ds > 0 ? p.v - q.v : q.v - p.v)); n++; if (closing > 4) h++; worst = Math.max(worst, closing);
    }
  }
  total += n; hard += h; console.log(id.padEnd(11), 'AI-AI body overlaps', n, 'with closing > 4 m/s', h, 'worst closing', worst.toFixed(1), 'm/s');
}
console.log('TOTAL', total, 'hard', hard);
})();`);
