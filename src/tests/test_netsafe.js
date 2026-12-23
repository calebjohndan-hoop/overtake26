// Peer data is untrusted: names, codes and teams from the network must come out as plain text and a known team.
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = fs.existsSync(path.join(__dirname, 'p8_net.js')) ? __dirname : path.join(__dirname, '..');
const guard = 'const clamp = (v, a, b) => Math.min(b, Math.max(a, v));' + fs.readFileSync(path.join(dir, 'p1a_guard.js'), 'utf8');
const src = guard + fs.readFileSync(path.join(dir, 'p8_net.js'), 'utf8').split('\n').filter(l => /^function netMe/.test(l)).join('\n');
const TEAMS = [{ id: 'vireo' }, { id: 'kairos' }];
const { netTxt, netMe, safeDef, mergeSaved, boldOnly } = new Function('TEAMS', src + '; return { netTxt, netMe, safeDef, mergeSaved, boldOnly };')(TEAMS);
const bad = netMe({ name: '<img src=x onerror=alert(1)>', code: '"><s', team: 'nope', id: 'host', ready: true });
assert.deepStrictEqual(Object.keys(bad).sort(), ['code', 'name', 'team']);          // no id / ready / other fields get through
assert(!/[<>"']/.test(bad.name + bad.code), bad);
assert.strictEqual(bad.team, 'vireo');
assert.strictEqual(netMe({ name: 'Ana', code: 'ana', team: 'kairos' }).code, 'ANA');
assert.strictEqual(netMe(null).name, 'Player');
assert.strictEqual(netTxt('x'.repeat(50), 20).length, 20);
const p5 = fs.readFileSync(path.join(dir, 'p5_session.js'), 'utf8'), dc = p5.slice(p5.indexOf('function decodeCar'), p5.indexOf('// ----', p5.indexOf('function decodeCar')));
const decodeCar = new Function(dc + '; return decodeCar;')();
const evil = Array(31).fill('<img src=x onerror=alert(1)>'), d = decodeCar(evil);
assert(!JSON.stringify(d).includes('<'), 'no text in a car state'); assert.strictEqual(d.meta.compound, 'M'); assert.strictEqual(decodeCar(null).x, 0);
// shared circuits: plain text everywhere, sane sizes, broken ones refused
const sq = [[0, 0], [800, 0], [800, 800], [0, 800]], ok = safeDef(JSON.parse('{"__proto__":{"x":1},"id":"a<b>","event":"<img onerror=1>","laps":1e9,"env":{"theme":"\\"><script>","trees":1e9},"centreline":' + JSON.stringify(sq) + '}'));
assert(!/[<>]/.test(JSON.stringify(ok)) && ok.laps === 200 && ok.env.trees === 3000 && ok.x === undefined, ok);
for (const c of [null, 'x', [[0, 0]], [[0, 0], [1, 'a'], [2, 2], [3, 3]], sq.map(p => p.map(v => v * 100)), { path: [['S', 1e9]] }]) assert.throws(() => safeDef({ id: 'a', centreline: c }));
for (const t of JSON.parse(fs.readFileSync(path.join(dir, 'calendar.json'), 'utf8'))) assert.deepStrictEqual(safeDef(t).centreline, t.centreline, t.id);      // every real circuit passes unchanged
// saved settings: damaged values fall back, text stays plain
const st = mergeSaved({ name: 'Player', cam: 0, p2: { name: 'P2' } }, { name: 5, cam: { a: 1 }, p2: 'x', extra: '<b>' });
assert.deepStrictEqual(st, { name: '5', cam: 0, p2: { name: 'P2' }, extra: 'b' }); assert.deepStrictEqual(mergeSaved({ a: 1 }, null), { a: 1 });
assert.strictEqual(boldOnly('<b>BOX</b> <<b>img src=x onerror=alert(1)>'), '<b>BOX</b> img src=x onerror=alert(1)>'); assert.strictEqual(boldOnly('<img src=x onerror=alert(1) '), '&lt;img src=x onerror=alert(1) ');
const fl = fs.readFileSync(path.join(dir, 'p8_net.js'), 'utf8'), flood = new Function(fl.slice(fl.indexOf('function netFlood'), fl.indexOf('function hostMsg')) + '; return netFlood;')(), Lb = {};
assert.strictEqual(Array.from({ length: 200 }, () => flood(Lb, 'a', 'st')).filter(x => !x).length, 90); assert.strictEqual(Array.from({ length: 20 }, () => flood(Lb, 'b', 'chat')).filter(x => !x).length, 6);
console.log('test_netsafe PASS');
