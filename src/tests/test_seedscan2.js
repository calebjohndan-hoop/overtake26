// Seeded race starts: per seed, player contacts and the slowest the player / field got after the first 8 s
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path');
let seed = 1; Math.random = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const src = ['simhz0.js','p1_core.js','p2_track.js','p3_physics.js','p4_ai.js','p4a_pitdrive.js','p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR,'calendar.json'),'utf8'));
const ids = process.argv[2].split(','), a = +process.argv[3], b = +process.argv[4], secs = +(process.argv[5] || 60);
for (const id of ids) for (let sd = a; sd <= b; sd++) {
  seed = sd * 7919;
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'race', laps: 3, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 12 });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
  const P = W.player, ev = []; let touches = 0, heavy = 0, lastImp = 0, minP = 1e9, minPAt = 0, minF = 1e9, minFWho = '', aiHits = 0;
  for (let n = 0; n < SIM_HZ * secs; n++) {
    worldStep(W, 1/SIM_HZ, {thr:0,brk:0,steer:0});
    if ((P.impact || 0) > 0.25 && (P.impact || 0) > lastImp + 0.1) { touches++; if (P.impact >= 0.8) heavy++; let near = null, bd = 1e9; for (const o of W.cars) { if (o === P) continue; const d = Math.hypot(o.pose.x - P.x, o.pose.y - P.y); if (d < bd) { bd = d; near = o; } } const sdv = ((near.s - P.s + W.T.L * 1.5) % W.T.L) - W.T.L / 2;
      ev.push('t=' + (W.time - W.raceStart).toFixed(1) + ' imp=' + P.impact.toFixed(2) + ' s=' + Math.round(P.s) + ' ' + near.driver.code + ' sd=' + sdv.toFixed(1) + ' dd=' + (near.d - P.d).toFixed(2) + ' vP=' + Math.round(P.v*3.6) + ' vO=' + Math.round(near.v*3.6) + ' dRP=' + (P.dRate||0).toFixed(1) + ' dRO=' + (near.dRate||0).toFixed(1) + ' brkP=' + (P.ctl ? P.ctl.brk : 0).toFixed(2) + ' brkO=' + (near.brk||0).toFixed(2) + ' passO=' + (near.passSide||0) + (near.passTarget === P ? '(P)' : '') + ' folO=' + (near.follow ? Math.round(near.followV*3.6) : '-') + ' kap=' + (W.T.kappa[trackIdx(W.T, P.s)]*1000).toFixed(1)); }
    lastImp = P.impact || 0;
    if (W.session.state === 'race' && W.time - W.raceStart > 8) { if (P.v < minP) { minP = P.v; minPAt = Math.round(P.s); } for (const c of W.cars) if (c !== P && !c.retired && c.pitState === 0 && c.v < minF) { minF = c.v; minFWho = c.driver.code + '@' + Math.round(c.s); } }
  }
  console.log(id.padEnd(10), 'seed', String(sd).padStart(3), 'touch', touches, 'heavy', heavy, 'minP', Math.round(minP*3.6), '@', minPAt, 'minField', Math.round(minF*3.6), minFWho, ev.length ? '| ' + ev.join(' ; ') : '');
}
})();
`);
