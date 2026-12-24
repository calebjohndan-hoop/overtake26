// Driver styles: every AI driver drives one car alone for 4 laps at Monza (and Suzuka), all with the same skill, so
// only the style differs. Checks the styles show on track and cost or gain only a little pace:
//  tight-line drivers sit further inside at the apexes than wide-line drivers; late brakers start braking later;
//  the same driver's line and braking points change from lap to lap; the spread of lap times from style alone is small.
// node src/tests/test_styles.js
const fs = require('fs'), path = require('path'), SRC = path.join(__dirname, '..');
let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
eval(['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') + `
;(function () {
  TEAMS.push(...JSON.parse(fs.readFileSync(path.join(SRC, 'teams.json'), 'utf8')));
  const cal = JSON.parse(fs.readFileSync(path.join(SRC, 'calendar.json'), 'utf8'));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  const corr = (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0, syy = 0; for (let k = 0; k < n; k++) { sxy += (x[k] - mx) * (y[k] - my); sxx += (x[k] - mx) ** 2; syy += (y[k] - my) ** 2; } return sxy / Math.sqrt(sxx * syy); };
  for (const id of ['monza', 'suzuka']) {
    const T = compileTrack(cal.find(t => t.id === id)), team = Object.assign({}, TEAMS[0], { power: 1, aero: 1, drag: 1 }), rows = [];   // one neutral car for all: only the style differs
    const apexes = Array.from(T.apex).filter(a => Math.abs(T.lk[a]) > 1 / 300), slow = apexes.reduce((a, b) => Math.abs(T.lk[b]) > Math.abs(T.lk[a]) ? b : a);
    for (const t of TEAMS) for (const drv of t.drivers) {
      const car = new AICar(team, drv, -1); car.skill = 0.99; car.fitTyres('M'); car.fuel = 30;
      car.s = T.L - 400; car.d = T.lineD[trackIdx(T, car.s)]; car.v = 60; car.dTarget = car.d; car.prog = 1e4;   // past the start, where the AI holds its grid lane
      const W = { T, cars: [car], session: { type: 'race' }, wearScale: 0, aiMul: 1, time: 0 };
      const dt = 1 / 60; let t = 0, prev = car.s, lapStart = -1, braking = false; const laps = [], inside = [], brakeAt = [], offs = [];
      for (let n = 0; n < 60 * 500 && laps.length < 4; n++) {
        aiTraffic(car, W, dt); aiStep(car, dt, W); t += dt; W.time = t;
        const moved = fwdDist(T, prev, car.s), f = fwdDist(T, prev, 0.0001);
        if (f > 0 && f <= moved) { if (lapStart >= 0) laps.push(t - lapStart); lapStart = t; car.lap++; inside.push([]); brakeAt.push([]); offs.push([]); }
        if (lapStart >= 0) {
          const i = trackIdx(T, car.s), j = trackIdx(T, prev);
          for (const a of apexes) if (fwdDist(T, prev, a * T.ds) > 0 && fwdDist(T, prev, a * T.ds) <= moved) inside[inside.length - 1].push(Math.sign(T.lk[a]) * (car.d - T.lineD[a]));
          offs[offs.length - 1].push(car.d - T.lineD[i]);
          const b = car.brk > 0.5; if (b && !braking) brakeAt[brakeAt.length - 1].push(car.s); braking = b;
        }
        prev = car.s;
      }
      const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
      const firstBrake = brakeAt.slice(0, 4).map(l => l.find(s => fwdDist(T, s, slow * T.ds) < 350) ?? NaN);   // where braking starts for the slowest corner
      rows.push({ code: drv.code, st: car.style, lap: mean(laps.slice(1)), inside: mean(inside.slice(0, 4).flat()), lapsIn: offs.slice(0, 4).map(mean), brake: mean(firstBrake), brakes: firstBrake });
    }
    const st = k => rows.map(r => r.st[k]);
    const cLine = corr(st('line'), rows.map(r => r.inside)), cBrake = corr(st('brake'), rows.map(r => r.brake));
    ok(cLine > 0.8, id + ': tight-line drivers run further inside at the apexes (correlation ' + cLine.toFixed(2) + ')');
    ok(cBrake > 0.6, id + ': late brakers start braking later (correlation ' + cBrake.toFixed(2) + ', spread ' + (Math.max(...rows.map(r => r.brake)) - Math.min(...rows.map(r => r.brake))).toFixed(1) + ' m)');
    const lineVar = mean2(rows.map(r => sd(r.lapsIn))), brakeVar = mean2(rows.map(r => sd(r.brakes)));
    ok(lineVar > 0.1 && brakeVar > 0.4, id + ': each driver changes line and braking point lap to lap (' + lineVar.toFixed(2) + ' m, ' + brakeVar.toFixed(2) + ' m)');
    const lt = rows.map(r => r.lap), spread = (Math.max(...lt) - Math.min(...lt)) / mean2(lt) * 100;
    ok(spread < 0.8, id + ': lap times from style alone within ' + spread.toFixed(2) + '% (' + Math.min(...lt).toFixed(2) + '-' + Math.max(...lt).toFixed(2) + ' s)');
  }
  function mean2(a) { return a.reduce((x, y) => x + y, 0) / a.length; }
  function sd(a) { const m = mean2(a); return Math.sqrt(mean2(a.map(x => (x - m) ** 2))); }
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exitCode = fails ? 1 : 0;
})();`);
