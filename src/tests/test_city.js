// City buildings: every wall style has its picture, the cities use only known styles, and the ground under them never rises above the road beside it.
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..');
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p6o_buildings.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const THREE = {};
eval(src + `
;(function(){
let bad = 0; const check = (ok, what) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const py = fs.readFileSync(path.join(dir, 'make_walls.py'), 'utf8'), order = [...py.match(/^ORDER = \\[(.*?)\\]/m)[1].matchAll(/'(\\w+)'/g)].map(m => m[1]), cuts = [...py.slice(py.indexOf('CUT = {')).matchAll(/^ '(\\w+)': \\(\\[(.*?)\\], \\[(.*?)\\],/gm)];
check(WALL_NAMES.length === 16 && WALL_NAMES.join() === order.join(), 'same 16 walls in the game and in make_walls.py');
for (const [, n, x, y] of cuts) check(WALLS[n][2] === x.split(',').length - 1 && WALLS[n][3] === y.split('(').length - 1, n + ': windows and floors as cut from the picture');
check(cuts.length === 16, 'every wall is cut from a picture');
for (const f of ['walls.jpg', 'walls_m.jpg']) check(fs.existsSync(path.join(dir, '..', WALL_DIR, f)), f + ' is there');
const known = n => n in WALLS && !/shop|lobby/.test(n), cal = JSON.parse(fs.readFileSync(path.join(dir, 'calendar.json'), 'utf8'));
for (const id in CITY) check(Object.keys(CITY[id].mix).every(known) && cal.some(t => t.id === id && t.env.theme === 'street'), id + ': known walls, a street circuit');
for (const def of cal.filter(t => t.env.theme === 'street')) {
  const T = compileTrack(def); let low = 1e9, worst = 0; for (let i = 0; i < T.N; i++) low = Math.min(low, T.h[i]); low -= 1.2;
  for (let i = 0; i < T.N; i += 60) for (const s of [1, -1]) for (let d = 12; d < 160; d += 4) { const h = cityGround(T, T.x[i] + T.nx[i] * s * d, T.y[i] + T.ny[i] * s * d, low); if (!Number.isFinite(h) || h < low - 0.01) worst++; }
  check(!worst, def.id.padEnd(10) + ' ground height is sound everywhere beside the lap');
}
process.exit(bad ? 1 : 0);
})();`);
