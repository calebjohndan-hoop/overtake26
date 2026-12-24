// HUD colour stability: drive AI-drive laps and evaluate every colour-coded HUD element each frame (60 Hz), counting
// flashes - a colour that changes and changes back within 10 frames (1/6 s).
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const p7 = fs.readFileSync(path.join(dir, process.env.P7 || 'p7_ui.js'), 'utf8');
const tyreColSrc = p7.split(String.fromCharCode(10)).find(l => l.startsWith('const tyreCol = '));
const hudCls = (() => { const a = p7.indexOf('// HUD_COLOURS_BEGIN'), b = p7.indexOf('// HUD_COLOURS_END'); return a >= 0 ? p7.slice(a, b) : ''; })();
eval(src + '\n' + tyreColSrc + '\n' + hudCls + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
const tot = {};
for (const id of (process.argv[2] || 'monza,monaco,silverstone,suzuka').split(',')) {
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'race', laps: 4, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 10 });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true, line: true };
  const P = W.player, T = W.T, cap = REGS.esCapacityMJ * 1e6, st = {}, seqs = {}; let acc = 0, f = 0, best = null, trace = new Float32Array(Math.ceil(T.L / 10) + 2), lapSeen = P.lap;
  const push = (k, v) => { const s = seqs[k] || (seqs[k] = []); if (!s.length || s[s.length - 1][0] !== v) s.push([v, f]); };
  for (let n = 0; n < SIM_HZ * 200; n++) {
    worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0}); acc += 1 / SIM_HZ; if (acc < 1 / 60) continue; acc -= 1 / 60; f++;
    if (W.session.state !== 'race') continue;
    if (P.lap !== lapSeen) { if (P.lap >= 1) best = trace.slice(); trace = new Float32Array(trace.length); lapSeen = P.lap; }
    if (P.timing) trace[Math.floor(P.s / 10)] = W.time - P.lapStart;
    const cmp = COMPOUNDS[P.compound], H = typeof hudColours === 'function' ? hudColours(st, W, P, best, f / 60) : null;
    push('flow', H ? H.flow : (P.deployW > 1000 ? 'dep' : P.harvestW > 1000 ? 'harv' : ''));
    push('ersRing', H ? H.ers : (P.otActive ? 'ot' : P.soc < 0.15 * cap ? 'low' : 'ok'));
    for (let i = 0; i < 4; i++) push('tyre' + i, H ? H.tyre[i] : tyreCol(P.tyreT[i], cmp));
    if (best && P.timing && !P.pitState) { const ref = typeof deltaRef === 'function' ? deltaRef(best, P.s) : best[Math.floor(P.s / 10)]; if (ref > 0) { const d = (W.time - P.lapStart) - ref; push('delta', H ? H.delta(d) : (d < 0 ? 'neg' : 'late')); } }
    const zone = T.aero[trackIdx(T, P.s)] === 1; push('aero', (H ? H.wing : P.aeroBlend > 0.5) ? 'on' : zone ? 'zone' : '');
    push('ot', P.otActive ? 'on' : P.otArmed ? 'armed' : ''); push('flag', P.flagState || '');
  }
  const row = [];
  for (const k in seqs) { const s = seqs[k]; let fl = 0; for (let j = 2; j < s.length; j++) if (s[j][0] === s[j - 2][0] && s[j][1] - s[j - 1][1] < 10) fl++; row.push(k + ' ' + fl); tot[k] = (tot[k] || 0) + fl; }
  console.log(id.padEnd(12), 'flashes:', row.join(' | '));
}
console.log('TOTAL flashes:', Object.entries(tot).map(([k, v]) => k + ' ' + v).join(' | '));
})();
`);
