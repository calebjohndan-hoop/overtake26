// The player's car after it is moved, rewound, repaired or caught speeding: quick checks without driving a race.
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '..');
let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
const mk = (type, id) => { const W = createWorld({ trackDef: cal.find(t => t.id === id), type, laps: 5, difficulty: 1, playerTeam:'halcyon', playerName:'T', startCompound:'M' });
  W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true }; W.msgs = []; W.onMessage = (c, t) => W.msgs.push(t); return W; };
const go = (W, s, inp) => { for (let k = 0; k < s * SIM_HZ; k++) worldStep(W, 1 / SIM_HZ, inp || { thr:0, brk:0, steer:0 }); };
const W = mk('race', 'spa'), P = W.players[0], T = W.T;
go(W, 12); assert.strictEqual(W.session.state, 'race'); go(W, 3, { thr:1, brk:0, steer:0 });

// moved to another part of the lap: the car sits on the road there, not at the height it came from
P.placeAt(T, T.L * 0.4, 0, 0); assert(Math.abs(P.pose.h - sampleTrack(T, T.L * 0.4, {}).h) < 0.01, 'height after a move');

// a flashback undoes the crash: the first damage of the race and the incident with the stewards
for (let k = 0; k < 8; k++) { recordFlashback(W); go(W, 0.3); }
P.wingD = [0.8, 0]; P.damage = 0.5; P.floorDmg = 0.3; P.flat = [1, 0, 0, 0]; P.susp = { wheel: 0, broken: false }; P.suspPull = 0.012;
W.incidents = { pend: [{ t: W.time, at: P, vic: W.cars[1] }], last: { '0:1': W.time }, log: [] };
assert(flashback(W, 1.5) > 0); assert(!P.damage && !(P.wingD && P.wingD[0]) && !P.flat && !P.susp && !P.suspPull && !P.floorDmg, 'damage gone');
assert.strictEqual(W.incidents.pend.length, 0); assert.deepStrictEqual(W.incidents.last, {});

// after the flag the result stands: a stop can't serve a penalty any more, and speeding costs nothing
P.finished = true; P.penalty = 10; doPitService(P, W); assert.strictEqual(P.penalty, 10); pitSpeeding(W, P, 40); assert.strictEqual(P.penalty, 10); P.finished = false; P.penalty = 0;

// speeding: 5 s just over 80 km/h, 10 s more at 100 km/h or above (otherwise flat out beats the limiter), once each
P.pitState = 1; P.boxRel = T.pit.boxStart + 200; P.pitSpeeding = 0; P.nextCompound = 'H'; P.s = (T.pit.sEntry + T.pit.rampIn + 5) % T.L; P.d = T.pit.sign * T.pit.laneOff; const rel1 = T.pit.rampIn + 5;
P.v = T.pit.limit + 0.1; pitRules(W, P, rel1, 1e-3); assert.strictEqual(P.penalty, 0); P.v = T.pit.limit + 1; pitRules(W, P, rel1, 1e-3); pitRules(W, P, rel1, 1e-3); assert.strictEqual(P.penalty, 5);
P.v = 40; pitRules(W, P, rel1, 1e-3); pitRules(W, P, rel1, 1e-3); assert.strictEqual(P.penalty, 15, W.msgs.slice(-3).join());

// the garage repairs everything in practice
const Q = mk('practice', 'monza'), D = Q.players[0]; D.floorDmg = 0.4; D.susp = { wheel: 0, broken: true }; D.suspPull = 0.012; doPitService(D, Q); assert(!D.floorDmg && !D.susp && !D.suspPull, 'repaired');

// the AI driving the player's car boxes for a puncture
const R = mk('race', 'monza'), C = R.players[0]; R.autopilot = true; puncture(R, C, 0); assert(C.pitRequest, 'puncture: box call');

// an AI car queues behind a human who is stopped in the pit lane
const A = R.cars.find(c => c.ai), lane = R.T.pit.sign * R.T.pit.laneOff, s0 = R.T.pit.sEntry + R.T.pit.rampIn + 30;
C.pitState = 1; C.v = 0; C.s = (s0 + 60) % R.T.L; C.d = lane; A.pitState = 1; A.boxRel = 1e4; A.pitD0 = lane; A.d = lane; A.s = s0 % R.T.L; A.v = 22;
for (let k = 0; k < 6 * SIM_HZ; k++) pitStep(A, 1 / SIM_HZ, R);
assert(fwdDist(R.T, A.s, C.s) < 30 && A.v < 0.5, 'queued ' + fwdDist(R.T, A.s, C.s).toFixed(1) + ' m behind at ' + A.v.toFixed(1));

// the automatic limiter keeps a full-throttle pit lane at 80 km/h without a penalty
const L = mk('race', 'monza'), H = L.players[0]; go(L, 12); L.assists.autoLim = true;
const pl = L.T.pit; H.pitRequest = 'H'; H.placeAt(L.T, pl.sEntry + pl.rampIn - 60, pl.sign * pl.laneOff, 40); worldStep(L, 1 / SIM_HZ, { thr:1, brk:0, steer:0 }); assert.strictEqual(H.pitState, 1); H.penalty = 0;
let top = 0; for (let k = 0; k < 14 * SIM_HZ && fwdDist(L.T, pl.sEntry, H.s) < pl.len - pl.rampOut; k++) { worldStep(L, 1 / SIM_HZ, { thr:1, brk:0, steer:0 }); if (fwdDist(L.T, pl.sEntry, H.s) > pl.rampIn) top = Math.max(top, H.v); }
assert(!H.penalty && top * 3.6 < 80.5 && top * 3.6 > 75, 'auto limiter: ' + (top * 3.6).toFixed(1) + ' km/h, penalty ' + H.penalty); H.pitState = 0; H.pitFree = false; H.pitRequest = null;

// the place after a stop: never better than now, last of the runners when everyone is within the time it costs
const loss = pitLossS(L); assert(loss > 12 && loss < 35, 'pit loss ' + loss.toFixed(1)); L.vsc = {}; assert(pitLossS(L) < loss - 3, 'cheaper under the VSC'); L.vsc = null;
L.cars.forEach((c, k) => { c.prog = 5000 - k * 20; }); assert.strictEqual(rejoinPos(L, L.cars[3]), L.cars.filter(c => !c.retired).length); L.cars.forEach((c, k) => { c.prog = 90000 - k * 4000; }); assert.strictEqual(rejoinPos(L, L.cars[3]), 4);

// strategy: an AI car due a stop answers a rival's stop; one that needs no more stops stays out
const B = L.cars.filter(c => c.ai && !c.retired), [r1, r2, r3] = B; L.session.laps = 20; L.wearScale = 0.2; L.needTwo = true; L.flag = false;
for (const c of [r1, r2, r3]) { c.pitState = 0; c.wantPit = false; c.lap = 6; c.planLap = 15; c.pitThr = 0.8; c.wearAtLap = 0.4; c.tyreW = [0.42, 0.42, 0.42, 0.42]; c.wingD = null; c.v = 60; c.used = new Set(['M']); c.coverT = undefined; }
r1.prog = 30000; r2.prog = 29950; r3.prog = 28000; r1.s = L.T.pit.sEntry + 1; enterPit(r1, L); assert(r2.coverT === L.time && r3.coverT !== L.time, 'only the car in the fight reacts');
aiPitDecision(r2, L); aiPitDecision(r3, L); assert(r2.wantPit && !r3.wantPit, 'covered by ' + r2.wantPit + ', other ' + r3.wantPit);

// Safety Car: no penalty for passing a car that is stopping or pitting, and no VSC on top of it
const G = L.players[0]; G.pitState = 0; G.retired = G.finished = false; G.penalty = 0; L.sc = { t: 20, state: 'out', s: 0, v: 40, d: 0 }; L.time += 10;
const slow = L.cars.find(c => c.ai && !c.retired && !c.pitState && c !== r1); L.cars.forEach((c, k) => { c.prog = 50000 - k * 100; }); slow.prog = 60000; G.prog = 55000; G.scAhead = null; G.scOwed = null; scRules(L);
slow.prog = 54000; slow.failing = { side: 1 }; scRules(L); assert(!G.scOwed, 'failing car'); slow.failing = null; G.scAhead = new Set([slow.idx]); scRules(L); assert(G.scOwed, 'a running car is owed the place');
slow.pitState = 1; L.time += 7; scRules(L); assert(!G.scOwed && !G.penalty, 'it pitted'); deployVSC(L, 'test'); assert(!L.vsc, 'no VSC under the Safety Car'); L.sc = null;

// 90 % rule: retiring on the last lap is classified behind the cars a lap ahead, retiring early is not
L.session.laps = 10; L.sprint = false; L.incidents = null; L.cars.forEach((c, k) => { c.dsq = c.retired = false; c.finished = true; c.finishLaps = 10; c.finishTime = 900 + k; c.penalty = 0; c.lap = 10; });
const late = L.cars[0], early = L.cars[1]; for (const c of [late, early]) { c.finished = false; c.retired = true; } late.lap = 9; early.lap = 3; L.cars[2].finishLaps = 8;
const rc = raceClassification(L), at = c => rc.find(r => r.car === c); assert.strictEqual(at(late).pos, 20); assert(!at(late).nc && at(early).nc && at(early).pos === 22 && at(L.cars[2]).pos === 21);
L.cars.slice(12).forEach(c => { c.finished = false; c.retired = true; c.lap = 1; }); const r9 = raceClassification(L).find(r => r.car === late); assert(r9.pos === 10 && r9.points === 1, 'scores: P' + r9.pos);

// online: the lights wait for a guest that has not sent its car yet, but not for ever
const N = mk('race', 'monza'), g1 = N.cars[5]; N.net = { preStep() {}, postStep() {} }; N.session.state = 'grid'; N.session.t = 7; g1.net = true;
const hold = s => { for (let k = 0; k < s * SIM_HZ && N.session.state === 'grid'; k++) worldStep(N, 1 / SIM_HZ, { thr:0, brk:0, steer:0 }); };
N.time = 0; hold(20); assert.strictEqual(N.session.state, 'grid', 'held for the guest'); hold(20); assert.strictEqual(N.session.state, 'lights', 'starts after 30 s anyway');

console.log('ALL PASSED');
})();`);
