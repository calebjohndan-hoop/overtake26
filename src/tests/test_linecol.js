// Racing-line assist colours: count colour runs shorter than 8 m (visible stripes / speckles) on every circuit.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const p6 = fs.readFileSync(path.join(dir, process.env.P6 || 'p6_render.js'), 'utf8');
const a0 = p6.indexOf("    const PAL = "), PCBLOCK = a0 >= 0 ? p6.slice(a0, p6.indexOf("const pc = i => PAL[cls[i]];") + "const pc = i => PAL[cls[i]];".length) : (l => l.slice(l.indexOf("const pc")))(p6.split(String.fromCharCode(10)).find(x => x.includes("const pc = i =>")));
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8')); let tot = 0, totRuns = 0;
for (const def of cal) {
  const T = compileTrack(def), N = T.N, sp = makeCarSpec(TEAMS[0]), profileV = speedProfile(T, sp, T.grip * TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS.M), sp.mass + 70).v;
  ${PCBLOCK}
  const kls = []; for (let i = 0; i < N; i++) { const c = pc(i); kls.push(c[0] > 0.9 && c[1] < 0.2 ? 'R' : c[0] > 0.9 ? 'Y' : 'G'); }
  let start = 0; while (start < N && kls[start] === kls[(start - 1 + N) % N]) start++;
  const runs = []; let len = 0, cur = kls[start % N];
  for (let k = 0; k < N; k++) { const c = kls[(start + k) % N]; if (c === cur) len++; else { runs.push([cur, len * T.ds]); cur = c; len = 1; } } runs.push([cur, len * T.ds]);
  const short = runs.filter(r => r[1] < 8).length; tot += short; totRuns += runs.length;
  console.log(def.id.padEnd(12), 'colour runs', String(runs.length).padStart(4), 'shorter than 8 m', String(short).padStart(4));
}
console.log('TOTAL runs', totRuns, 'short', tot);
})();`);
