// Aero-zone maps: any zone or gap shorter than 15 m makes the HUD tag (and the wing) blink as the car crosses it.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
eval(['p1_core.js', 'p2_track.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + `
;(function(){
const cal = JSON.parse(fs.readFileSync(path.join(dir, 'calendar.json'), 'utf8')); let bad = 0;
for (const def of cal) {
  const T = compileTrack(def), N = T.N; let start = 0; while (start < N && T.aero[start] === T.aero[(start - 1 + N) % N]) start++;
  const runs = []; let cur = T.aero[start % N], len = 0;
  for (let k = 0; k < N; k++) { const i = (start + k) % N, v = T.aero[i]; if (v === cur) len++; else { runs.push([cur, len * T.ds, ((i - len + N) % N) * T.ds]); cur = v; len = 1; } }
  runs.push([cur, len * T.ds, 0]);
  const sh = runs.filter(r => r[1] < 15); bad += sh.length;
  if (sh.length) console.log(def.id.padEnd(12), sh.map(r => (r[0] ? 'zone ' : 'gap ') + r[1].toFixed(1) + ' m at s=' + Math.round(r[2])).join(', '));
}
console.log('short aero-zone fragments:', bad);
})();`);
