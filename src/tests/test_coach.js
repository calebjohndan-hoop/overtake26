// Braking-coach colour stability: run AI-drive laps and evaluate the HUD coach state every frame (60 Hz), counting
// flickers (a state that changes and changes back within 10 frames) - each one is a visible colour flash.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path'), dir = __SRCDIR;
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const p7 = fs.readFileSync(path.join(dir, process.env.P7 || 'p7_ui.js'), 'utf8');
const body = p7.slice(p7.indexOf('  updateCoach(W, P, A) {'), p7.indexOf('  updatePitBoard(W, P) {'));
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
class FakeHud { constructor() { const cls = new Set(['hidden']); this.e = { coach: { classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) }, set className(v) { cls.clear(); v.split(' ').forEach(c => c && cls.add(c)); }, get className() { return [...cls].join(' '); } }, cw: { textContent: '' }, cs: { textContent: '' }, ck: { textContent: '' }, ctl: { textContent: '' } }; }
${body} }
let tot = 0, totF = 0, totSec = 0;
for (const id of (process.argv[2] || 'monza,monaco,silverstone,spa,suzuka,yasmarina').split(',')) {
  const W = createWorld({ trackDef: cal.find(t => t.id === id), type:'race', laps: 3, difficulty: 2, playerTeam:'vireo', playerName:'T', startCompound:'M', startPos: 10 });
  W.autopilot = true; W.assists = { tc:1, abs:true, steer:true, autoGear:true, autoAero:true, line: true };
  const P = W.player; W.profile = speedProfile(W.T, P.spec, W.T.grip * TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS[P.compound] || COMPOUNDS.M), P.mass);
  const H = new FakeHud(); let acc = 0, seq = [], f = 0;
  for (let n = 0; n < SIM_HZ * 150; n++) {
    worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0}); acc += 1 / SIM_HZ; if (acc < 1 / 60) continue; acc -= 1 / 60; f++;
    if (W.session.state !== 'race') continue;
    H.updateCoach(W, P, W.assists); const st = H.e.coach.classList.contains('hidden') ? '-' : H.e.cw.textContent;
    if (!seq.length || seq[seq.length - 1][0] !== st) seq.push([st, f]);
  }
  let flick = 0; for (let k = 2; k < seq.length; k++) if (seq[k][0] === seq[k - 2][0] && seq[k][1] - seq[k - 1][1] < 10) flick++;
  const sec = (seq.length ? f - seq[0][1] : 0) / 60; tot += seq.length - 1; totF += flick; totSec += sec;
  console.log(id.padEnd(12), 'coach changes', String(seq.length - 1).padStart(4), 'flickers (<10 frames)', String(flick).padStart(4), 'over', sec.toFixed(0), 's');
}
console.log('TOTAL changes', tot, 'flickers', totF, 'per minute', (totF / totSec * 60).toFixed(1));
})();
`);
