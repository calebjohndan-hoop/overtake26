// A/B: AI-drive practice laps with the player physics from P3 (default p3_physics.js). Prints best lap per circuit.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
const files = ['simhz0.js', 'p1_core.js', 'p2_track.js', process.env.P3 || 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'];
let seed = 12345; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);   // same randomness in both runs
eval(files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8')); const out = [];
for (const id of (process.argv[2] || 'monza,spa,silverstone,monaco,suzuka,lasvegas').split(',')) {
  seed = 12345;
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'practice', laps:0, difficulty:2, playerTeam:'vireo', playerName:'T', startCompound:'S' });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
  const P = W.player; let laps = 0, best = 1e9; W.onLap = (c, lt) => { if (c === P) { laps++; if (laps > 1) best = Math.min(best, lt); } };
  for (let n = 0; n < SIM_HZ * 600 && laps < 3; n++) worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
  out.push(id + ' ' + best.toFixed(3));
}
console.log(out.join(' | '));
})();`);
