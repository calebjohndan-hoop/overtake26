// Stewards and contact damage.
//  1. Fault rules on synthetic contacts (rear-end, side-swipe into a car, both moving in = racing incident).
//  2. Full races with a careless player who ignores traffic (BLIND autopilot) and runs into cars: incidents,
//     verdicts, penalties, damage to both cars, AI repair stops, and that every race still finishes cleanly.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
let seed = 4242; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// ---- 1. fault rules
{
  const W = createWorld({ trackDef: cal.find(t => t.id === 'monza'), type:'race', laps: 3, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M' });
  W.session.state = 'race'; const msgs = []; W.onMessage = (c, t) => msgs.push([c, t]);
  const A = W.cars[0], B = W.cars[1], C = W.cars[2], D = W.cars[3];
  // rear-end: A (behind, 70 m/s) into B (ahead, 60 m/s); n points from B to A = backwards along +x travel
  stewardContact(W, A, B, 10, -1, 0, 70, 0, 60, 0);
  // side-swipe: C on a straight line, D moves across into it at 3 m/s; n points D->C = +y
  stewardContact(W, C, D, 3.6, 0, 1, 60, 0, 60, 3);
  // both move in: a racing incident
  stewardContact(W, W.cars[4], W.cars[5], 5, 0, 1, 60, -2.5, 60, 2.5);
  const L = W.incidents.log;
  ok(L[0].at === A && L[0].vic === B, 'rear-end: the car behind is blamed');
  ok(L[1].at === D && L[1].vic === C, 'side-swipe: the car that moved across is blamed');
  ok(L[2].at === null, 'both cars moved in: racing incident, nobody blamed');
  ok(msgs.filter(m => /under investigation/.test(m[1])).length === 3, 'three incidents noted by race control');
  W.time += 8; stewardDecide(W);
  ok((A.penalty || 0) === 10, 'rear-end at 36 km/h closing: 10 s penalty (' + (A.penalty || 0) + ')');
  ok((D.penalty || 0) === 0, 'light side touch under 16 km/h closing: no penalty (' + (D.penalty || 0) + ')');
  ok(msgs.some(m => /no further action/.test(m[1])), 'racing incident: no further action');
  stewardContact(W, A, B, 12, -1, 0, 70, 0, 58, 0); stewardContact(W, A, B, 14, -1, 0, 70, 0, 56, 0);
  ok(W.incidents.pend.length <= 1, 'a long contact is one incident, not many');
}
// ---- 2. careless driver races
const _ap0 = autopilot; autopilot = (car, T, world) => _ap0(car, T, world ? Object.assign({}, world, { cars: [car] }) : world);
let incT = 0, penT = 0, aiDmgT = 0, repairT = 0, dnfT = 0;
for (const id of (process.argv[2] || 'monza,monaco,silverstone,budapest').split(',')) {
  seed = 4242 + id.length;
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'race', laps: 4, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 14 });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
  const P = W.player, msgs = []; W.onMessage = (c, t) => msgs.push(t);
  const dmgSeen = new Map(); let nan = false, n = 0;
  for (; n < SIM_HZ * 60 * 9 && W.session.state !== 'finished'; n++) {
    worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
    if (n % 60 === 0) for (const c of W.cars) { if (c.ai && (c.damage || 0) > 0.05) dmgSeen.set(c.idx, Math.max(dmgSeen.get(c.idx) || 0, c.damage)); if (!isFinite(c.s) || !isFinite(c.v) || (c.local && !isFinite(c.x))) nan = true; }
  }
  raceClassification(W);
  const L = (W.incidents && W.incidents.log) || [], repairs = W.cars.filter(c => c.ai && dmgSeen.has(c.idx) && c.stops > 0).length, dnfs = msgs.filter(t => /stops — accident damage/.test(t)).length;
  const pens = msgs.filter(t => /causing a collision/.test(t));
  incT += L.length; penT += pens.length; aiDmgT += dmgSeen.size; repairT += repairs; dnfT += dnfs;
  console.log(id.padEnd(11), 'incidents', L.length, '| verdicts', L.map(r => r.verdict || 'pending').join(', ') || '-', '| AI cars damaged', dmgSeen.size, '(worst ' + Math.round(100 * Math.max(0, ...dmgSeen.values())) + '%)', '| AI repair stops', repairs, '| AI DNF', dnfs, '| player pen', P.penTotal || 0, 's', '| finished', W.session.state === 'finished', '| NaN', nan);
  ok(W.session.state === 'finished' && !nan, id + ': race finishes, no NaN'); ok(!L.some(r => !r.verdict), id + ': every incident decided by the time of the result');
}
ok(incT > 0 && penT > 0 && aiDmgT > 0, 'careless driving brings incidents (' + incT + '), penalties (' + penT + ') and AI damage (' + aiDmgT + ' cars)');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
})();`);
