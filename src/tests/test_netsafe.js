// Peer data is untrusted: names, codes and teams from the network must come out as plain text and a known team.
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = fs.existsSync(path.join(__dirname, 'p8_net.js')) ? __dirname : path.join(__dirname, '..');
const src = fs.readFileSync(path.join(dir, 'p8_net.js'), 'utf8').split('\n').filter(l => /^const netTxt|^function netMe/.test(l)).join('\n');
const TEAMS = [{ id: 'vireo' }, { id: 'kairos' }];
const { netTxt, netMe } = new Function('TEAMS', src + '; return { netTxt, netMe };')(TEAMS);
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
console.log('test_netsafe PASS');
