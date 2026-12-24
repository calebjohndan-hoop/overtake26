// Lapped cars at the flag: a car a lap down that takes the flag just after the leader must still be classified behind
// every car on the lead lap (real F1: laps completed first, then time), both live (computeOrder) and in the result.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');
const fs = require('fs'), path = require('path');
let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(__SRCDIR, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(__SRCDIR,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(__SRCDIR,'calendar.json'),'utf8'));
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };
const W = createWorld({ trackDef: cal.find(t => t.id === 'monza'), type: 'race', laps: 10, difficulty: 1, playerTeam: 'vireo', playerName: 'T', startCompound: 'M' });
const L = W.T.L, [A, B, C] = W.cars.filter(c => c.ai), cross = (car, t) => { car.s = 0.5; car.v = 80; car.cp = 2; W.time = t; updateTiming(W, car, L - 0.5, 0.0125); };
for (const c of W.cars) { c.timing = true; c.lapStart = 0; c.secStart = 0; c.cp = 0; }
W.session.state = 'race'; W.raceStart = 0; W.needTwo = false;
A.lap = 9; B.lap = 9; C.lap = 8;                          // A leads, B on the lead lap 50 s behind, C a lap down just behind A
for (const c of W.cars) if (c !== A && c !== B && c !== C) { c.lap = 5; c.prog = 5 * L; }
B.s = L - 3500; B.prog = 9 * L + B.s;
cross(A, 1000); cross(C, 1010);                          // A takes the flag, C (a lap down) crosses 10 s later and is finished
check(A.finished && C.finished && !B.finished, 'leader and the lapped car have taken the flag');
computeOrder(W);
check(B.pos < C.pos, 'live order: the lead-lap car still running is ahead of the lapped car already finished (B P' + B.pos + ', C P' + C.pos + ')');
B.lap = 9; cross(B, 1050);
computeOrder(W);
check(A.pos === 1 && B.pos === 2 && C.pos === 3, 'live order after B finishes: A, B, C (got ' + [A, B, C].map(c => c.pos).join(',') + ')');
const rows = raceClassification(W), pos = c => rows.find(r => r.car === c).pos;
check(pos(A) === 1 && pos(B) === 2 && pos(C) === 3, 'result: A, B, C (got ' + [A, B, C].map(pos).join(',') + ')');
check(rows.find(r => r.car === C).lapsDown === 1, 'result: the lapped car is shown one lap down');
A.retired = true;                                         // the winner runs dry / crashes on the cool-down lap
const r2 = raceClassification(W), w = r2.find(r => r.car === A);
check(w.pos === 1 && !w.dnf && w.points === 25, 'a finisher who stops on the cool-down lap keeps the win and the points');
computeOrder(W); check(A.pos === 1, 'live order: the finisher stays P1');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exitCode = fails ? 1 : 0;
})();`);
