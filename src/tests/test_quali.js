// Knockout qualifying: Q1 and Q2 each drop the slowest 6 of 22, Q3 sets the top 10; the grid runs Q3, then Q2, then Q1.
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = fs.existsSync(path.join(__dirname, 'p5_session.js')) ? __dirname : path.join(__dirname, '..');
const src = ['simhz0.js', 'p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
eval(src + `
;(function(){
TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
const W = createWorld({ trackDef: cal.find(t => t.id === 'spielberg'), type:'quali', laps: 5, difficulty: 1, playerTeam:'halcyon', playerName:'T', startCompound:'S' });
const msgs = []; W.onMessage = (c, t) => msgs.push(t);
worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
assert(W.qk && W.qk.part === 0, 'knockout starts in Q1');
const P = W.players[0];
P.lapTimes.push({ t: 1, valid: true }, { t: 2, valid: false });   // a fastest Q1 lap (the deleted one does not count)
qkEndPart(W);
assert.strictEqual(W.qk.part, 1);
assert.strictEqual(Object.keys(W.qk.out).length, 6, 'six out in Q1');
assert(/END OF Q1 — P1, through to Q2/.test(msgs.join()), msgs);
P.lapTimes.push({ t: 999, valid: true }, { t: 999, valid: true });   // slowest in Q2
qkEndPart(W);
assert(/KNOCKED OUT IN Q2 — P16/.test(msgs.join()), msgs);
assert.strictEqual(W.session.state, 'ended', 'the session ends once the player is out');
const rows = qualiClassification(W);
assert.strictEqual(rows.length, 22);
assert.deepStrictEqual([10, 6, 6], [2, 1, 0].map(p => rows.filter(r => r.part === p).length), 'Q3 10, Q2-out 6, Q1-out 6');
assert(rows.every((r, k) => k === 0 || r.part < rows[k - 1].part || (r.part === rows[k - 1].part && r.time >= rows[k - 1].time)), 'grid: by part reached, then time');
assert.strictEqual(rows[15].entry.human, P.entry.human, 'player 16th');
console.log('ALL PASSED');
})();`);
// Sprint Qualifying: SQ labels, Mediums for SQ1/SQ2 (slower AI times), Softs in SQ3
eval(src + `
;(function(){
TEAMS.length = 0; TEAMS.push(...JSON.parse(fs.readFileSync(path.join(dir,'teams.json'),'utf8')));
const cal = JSON.parse(fs.readFileSync(path.join(dir,'calendar.json'),'utf8'));
const W = createWorld({ trackDef: cal.find(t => t.id === 'spielberg'), type:'quali', laps: 5, difficulty: 1, playerTeam:'halcyon', playerName:'T', startCompound:'M', sprintQ: true });
const msgs = []; W.onMessage = (c, t) => msgs.push(t);
worldStep(W, 1 / SIM_HZ, {thr:0,brk:0,steer:0});
const P = W.players[0];
P.lapTimes.push({ t: 1, valid: true }, { t: 1, valid: true }); qkEndPart(W);
P.lapTimes.push({ t: 1, valid: true }, { t: 1, valid: true }); qkEndPart(W);
assert(/END OF SQ1 — P1, through to SQ2/.test(msgs[0]) && /END OF SQ2 — P1, through to SQ3 on Softs/.test(msgs[1]), msgs);
assert.strictEqual(P.compound, 'S', 'Softs for SQ3');
assert(W.qk.mF > 1.002, 'Mediums are slower: ' + W.qk.mF);
TRACK_WET = 0.4; assert.strictEqual(qkTyre(W, 2), null, 'no slicks in the wet'); TRACK_WET = 0;
console.log('SPRINT QUALI PASSED');
})();`);
