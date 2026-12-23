// Every metre of every circuit must be in clear view of a TV camera, and cuts must not come too fast.
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..');
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p6g_tv.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const THREE = { Vector3: class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } } };
eval(src + `
;(function(){
let bad = 0;
for (const def of JSON.parse(fs.readFileSync(path.join(dir, 'calendar.json'), 'utf8')).filter((d, i) => i % (+process.env.OF || 1) === (+process.env.PART || 0))) {      // OF=4 PART=0..3: run in parts
  const T = compileTrack(def), t0 = Date.now(), cams = buildTvCams(T), ms = Date.now() - t0; let cur = null, unseen = 0, cuts = 0;
  for (let s = 0; s < T.L; s += 2) {
    if (!cur || tvSees(cur, s, T) < 0) { cur = cams.reduce((p, q) => tvSees(q, s, T) > tvSees(p, s, T) ? q : p); cuts++; if (tvSees(cur, s, T) < 0) cur = null; }
    if (!cur) unseen += 2;
  }
  let low = 0; for (const c of cams) for (let i = 0; i < T.N; i += 3) if (Math.hypot(T.x[i] - c.p.x, T.y[i] + c.p.z) < 35 && c.p.y < T.h[i] + 5) { low++; break; }      // a 4 m fence nearby must not reach the lens
  const gap = T.L / cuts, ok = unseen === 0 && low === 0 && gap > 90; if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + def.id.padEnd(12), 'cameras', String(cams.length).padStart(3), ' cuts per lap', String(cuts).padStart(3), ' metres per shot', gap.toFixed(0).padStart(4), ' unseen', unseen, ' below a fence', low, ' built in', ms, 'ms');
}
process.exit(bad ? 1 : 0);
})();`);
