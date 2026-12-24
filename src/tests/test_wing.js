// Wing level setup: AI-drive laps Monza and Monaco in the full physics on each wing level.
// Low downforce must be fastest at Monza and high at Monaco, matching the "Auto" pick that the AI field runs.
// node src/tests/test_wing.js
const fs = require('fs'), path = require('path'), SRC = path.join(__dirname, '..');
let seed = 5; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
eval(['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') + `
;(function () {
  TEAMS.push(...JSON.parse(fs.readFileSync(path.join(SRC, 'teams.json'), 'utf8')));
  const cal = JSON.parse(fs.readFileSync(path.join(SRC, 'calendar.json'), 'utf8'));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const lap = (id, wing) => {
    seed = 5;
    const W = createWorld({ trackDef: cal.find(t => t.id === id), type: 'practice', difficulty: 2, playerTeam: 'vireo', playerName: 'T', startCompound: 'M', damage: 'off', wing });
    W.assists = { tc: 1, abs: true, steer: true, autoGear: true, autoAero: true }; W.onMessage = () => {}; W.autopilot = true;
    const P = W.players[0], inp = { thr: 0, brk: 0, steer: 0 };
    for (let n = 0; n < 120 * 300 && P.lapTimes.length < 2; n++) worldStep(W, 1 / 120, inp);
    return { W, P, t: Math.min(...P.lapTimes.map(l => l.t)) };
  };
  for (const [id, want] of [['monza', -1], ['monaco', 1]]) {
    const r = [-1, 0, 1].map(w => lap(id, w)), t = r.map(x => x.t), fastest = t.indexOf(Math.min(...t)) - 1;
    console.log(id + ': low ' + t[0].toFixed(2) + ' s, standard ' + t[1].toFixed(2) + ' s, high ' + t[2].toFixed(2) + ' s');
    ok(fastest === want, id + ': ' + WING_NAMES[want + 1] + ' is fastest on AI-drive');
    ok(r[1].W.autoWing === want, id + ': Auto picks ' + WING_NAMES[r[1].W.autoWing + 1]);
    ok(r[0].P.spec.wing === -1 && r[2].P.spec.wing === 1 && lap(id, undefined).P.spec.wing === want, id + ': the player runs the chosen level, or Auto when none is saved');
  }
  const W = createWorld({ trackDef: cal.find(t => t.id === 'monaco'), type: 'race', laps: 3, difficulty: 2, playerTeam: 'vireo', playerName: 'T', startCompound: 'M', damage: 'off', wing: -1 });
  ok(W.cars.filter(c => c.ai).every(c => c.spec.wing === 1) && W.players[0].spec.wing === -1, 'in a race the AI field runs Auto (high at Monaco) and the player keeps their own');
  const c = W.cars.find(c => c.ai), base = makeCarSpec(c.team);
  ok(Math.abs(c.spec.ClA_c / base.ClA_c - 1.10) < 1e-9 && Math.abs(c.spec.CdA_s / base.CdA_s - 1.13) < 1e-9, 'high wing: +10% downforce, +13% drag on the team\\'s own aero');
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exitCode = fails ? 1 : 0;
})();`);
