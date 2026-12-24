// Record the player's drivetrain from a real headless race start + lap (autopilot), then render it through the
// V8 voice with the same parameter mapping the game uses. Also renders an AI car passing (stereo, doppler).
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path');
const V8Voice = require('./v8_dsp.js'), { v8Drive, v8AiRpm, V8_RPM } = require('./v8_drive.js');
const { stats, wav, orders, SR } = (() => { const m = require('./v8_render.js'); return m; })();
const dir = __SRCDIR, track = process.argv[2] || 'monza', SEC = +(process.argv[3] || 40);
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const log = [];
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
const W = createWorld({ trackDef: cal.find(t => t.id === track), type:'race', laps: 2, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'S', startPos: 6 });
W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true };
const P = W.player; let acc = 0, started = 0;
for (let n = 0; n < SIM_HZ * (SEC + 30); n++) {
  worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
  if (!started && W.session.state === 'race') started = W.time;
  if (!started && W.time < 0) continue;
  acc += 1 / SIM_HZ; if (acc < 1 / 60) continue; acc -= 1 / 60;
  // nearest AI car for the pass-by voice
  let best = null, bd = 1e9; for (const c of W.cars) { if (c === P || c.retired) continue; const d = Math.hypot(c.pose.x - P.pose.x, c.pose.y - P.pose.y); if (d < bd) { bd = d; best = c; } }
  const hx = Math.cos(P.pose.yaw), hy = Math.sin(P.pose.yaw);
  const ai = best ? { idx: best.idx, d: bd, v: best.v, thr: best.thr, cross: (hx * (best.pose.y - P.pose.y) - hy * (best.pose.x - P.pose.x)) / Math.max(1, bd) } : null;
  log.push({ t: W.time, state: W.session.state, rpm: P.rpm, thr: P.ctl.thr, gear: P.gear, v: P.v, lim: P.spec.revLimit, pit: P.pitState, ai, spec: null });
  if (log.length > (SEC + 6) * 60) break;
}
global.__spec = P.spec;
})();
`);
const sp = global.__spec;
// keep the last SEC seconds before the end but include the launch: start 3 s before lights out
const i0 = Math.max(0, log.findIndex(e => e.state === 'race') - 180), L = log.slice(i0, i0 + SEC * 60);
console.log(track, 'frames', L.length, 'gears', [...new Set(L.map(e => e.gear))].join(','), 'max rpm', Math.max(...L.map(e => e.rpm)).toFixed(0), 'vmax', (Math.max(...L.map(e => e.v)) * 3.6).toFixed(0));
const me = new V8Voice(SR, 3), them = new V8Voice(SR, 11), blk = SR / 60, n = L.length * blk;
const mono = new Float32Array(n), Lc = new Float32Array(n), Rc = new Float32Array(n), tmp = new Float32Array(blk), tmp2 = new Float32Array(blk);
const st = {}, ast = {}; let prevD = null, lpS = 0, lastIdx = -1, cuts = 0, blips = 0, lims = 0;
for (let f = 0; f < L.length; f++) {
  const e = L[f], o = v8Drive(st, e.rpm, e.thr, e.gear, e.lim); o.vol = 1; if (f === 0) o.snap = true;
  if (o.cut) cuts++; if (o.blip) blips++; if (o.lim) lims++;
  me.set(o); me.render(tmp, blk);
  let g = 0, pan = 0;
  if (e.ai && e.ai.d < 160) {
    if (e.ai.idx !== lastIdx) { them.set({ seed: e.ai.idx + 1 }); lastIdx = e.ai.idx; prevD = e.ai.d; }
    const vr = (e.ai.d - prevD) * 60; prevD = e.ai.d; const dop = 343 / (343 + Math.max(-80, Math.min(80, vr)));
    them.set({ rpm: v8AiRpm(ast, e.ai.v, e.ai.thr, sp) * V8_RPM * dop, load: e.ai.thr, vol: 1 });
    g = Math.min(1, 8 / Math.max(1, e.ai.d)) * 0.8 * Math.min(1, (160 - e.ai.d) / 30); pan = Math.max(-0.85, Math.min(0.85, -e.ai.cross));
  } else them.set({ vol: 0 });
  them.render(tmp2, blk);
  for (let j = 0; j < blk; j++) {
    const a = tmp[j] * 0.8, b = tmp2[j] * g, k = f * blk + j;
    mono[k] = a;
    const pl = Math.cos((pan + 1) * Math.PI / 4), pr = Math.sin((pan + 1) * Math.PI / 4);
    Lc[k] = a + b * pl; Rc[k] = a + b * pr;
  }
}
console.log('upshift cuts', cuts, 'downshift blips', blips, 'limiter frames', lims);
stats('lap mono', mono); stats('lap L', Lc);
wav('lap_' + track + '.wav', [Lc, Rc]);
