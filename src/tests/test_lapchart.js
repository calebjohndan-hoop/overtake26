// Lap chart data: at every lap the cars that crossed the line hold places 1..n, once each, and the last lap is the finishing order.
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '..');
let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
const W = createWorld({ trackDef: cal.find(t => t.id === 'spielberg'), type:'race', laps: 4, difficulty: 1, playerTeam:'halcyon', playerName:'T', startCompound:'M' });
W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
W.players[0].pitRequest = 'H';
while (W.time < 600 && !W.cars.every(c => c.finished || c.retired)) worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
for (let l = 1; l <= 4; l++) {
  const p = W.cars.map(c => c.posLap && c.posLap[l]).filter(Boolean).sort((a, b) => a - b);
  assert(p.length > 10 || l > 3, 'cars recorded on lap ' + l); assert.deepStrictEqual(p, p.map((_, k) => k + 1), 'places on lap ' + l);
}
assert.deepStrictEqual(W.cars.map(c => c.posLap[0]).sort((a, b) => a - b), W.cars.map((_, k) => k + 1), 'grid slots');
const lead = W.finishOrder.filter(c => c.finishLaps === 4);
lead.forEach((c, k) => assert.strictEqual(c.posLap[4], k + 1, c.driver.code));
const P = W.players[0]; assert(P.stops >= 1 && P.lapTimes.some(l => l.fresh && l.cmp === P.compound), 'the stop shows as new tyres');
assert(W.cars.every(c => !c.lapTimes[0] || !c.lapTimes[0].fresh || c.stops), 'no new tyres on lap 1 without a stop');
console.log('ALL PASSED', lead.length, 'cars on the lead lap');
})();`);
