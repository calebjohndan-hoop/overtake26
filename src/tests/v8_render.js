// Offline render + analysis of the V8 voice: writes WAV clips and reports pitch, spectrum, clicks and levels.
const __SRCDIR = require('fs').existsSync(require('path').join(__dirname, 'p1_core.js')) ? __dirname : require('path').join(__dirname, '..');   // sources live one folder up
const fs = require('fs'), path = require('path');
const V8Voice = require(process.env.DSP || './v8_dsp.js');
const SR = 48000, OUT = process.env.OUT || path.join(__SRCDIR, 'v8_out');
fs.mkdirSync(OUT, { recursive: true });

function wav(file, ch) {                       // ch: array of Float32Array (mono or stereo)
  const n = ch[0].length, nc = ch.length, b = Buffer.alloc(44 + n * nc * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * nc * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(nc, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * nc * 2, 28); b.writeUInt16LE(nc * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * nc * 2, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(ch[c][i] * 32767))), 44 + (i * nc + c) * 2);
  fs.writeFileSync(path.join(OUT, file), b);
}
// timeline: fn(t) -> params, called at 60 Hz like the game does
function render(sec, fn, seed = 7) {
  const v = new V8Voice(SR, seed), out = new Float32Array(Math.round(sec * SR)), blk = SR / 60;
  for (let k = 0, t = 0; k < out.length; k += blk, t += 1 / 60) {
    const p = fn(t); if (p) v.set(p);
    v.render(out.subarray(k, Math.min(out.length, k + blk)), Math.min(blk, out.length - k));
  }
  return out;
}
function stats(name, x) {
  let pk = 0, ss = 0, jumps = 0, nan = 0, maxd = 0;
  for (let i = 0; i < x.length; i++) { const a = x[i]; if (!Number.isFinite(a)) nan++; pk = Math.max(pk, Math.abs(a)); ss += a * a; if (i) { const d = Math.abs(a - x[i - 1]); maxd = Math.max(maxd, d); } }
  const rms = Math.sqrt(ss / x.length);
  // click detector: a sample-to-sample step far outside the local signal slope
  for (let i = 64; i < x.length - 64; i += 1) { const d = Math.abs(x[i] - x[i - 1]); if (d > 0.35 && d > 8 * Math.abs(x[i - 1] - x[i - 2]) && d > 8 * Math.abs(x[i + 1] - x[i])) jumps++; }
  console.log(name.padEnd(14), 'peak', pk.toFixed(3), 'rms', rms.toFixed(3), 'crest', (pk / rms).toFixed(1), 'maxStep', maxd.toFixed(3), 'clicks', jumps, 'NaN', nan);
  return { pk, rms };
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const ur = re[i + j], ui = im[i + j], vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci, vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
      re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
// averaged magnitude spectrum (dB) of a steady segment
function spectrum(x, from, to, N = 16384) {
  const acc = new Float64Array(N / 2); let cnt = 0;
  for (let s = from; s + N <= to; s += N / 2) { const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im);
    for (let k = 0; k < N / 2; k++) acc[k] += re[k] * re[k] + im[k] * im[k]; cnt++; }
  return Array.from(acc, v => 10 * Math.log10(v / cnt + 1e-20));
}
function orders(name, x, rpm, from, to) {
  const N = 16384, sp = spectrum(x, from, to, N), hz = SR / N, f1 = rpm / 60;   // f1 = 1st engine order
  const band = (f) => { const k = Math.round(f / hz); let m = -999; for (let j = k - 2; j <= k + 2; j++) m = Math.max(m, sp[j]); return m; };
  const ref = band(f1 * 4), row = [];
  for (const o of [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12]) row.push(o + ':' + (band(f1 * o) - ref).toFixed(0));
  // spectral centroid
  let num = 0, den = 0; for (let k = 1; k < sp.length; k++) { const p = Math.pow(10, sp[k] / 10); num += p * k * hz; den += p; }
  // strongest peak
  let bk = 1; for (let k = 2; k < sp.length; k++) if (sp[k] > sp[bk]) bk = k;
  console.log(name.padEnd(14), 'firing', (f1 * 4).toFixed(0) + 'Hz', 'peak@', (bk * hz).toFixed(0) + 'Hz', 'centroid', (num / den).toFixed(0) + 'Hz', '| orders dB vs firing:', row.join(' '));
}

const lerp = (a, b, u) => a + (b - a) * Math.max(0, Math.min(1, u));
const clips = {};
clips.idle = render(3, t => ({ rpm: 5900, load: 0.02, vol: 1, snap: t === 0 }));
clips.sweep = render(5, t => ({ rpm: lerp(6000, 18000, (t - 0.5) / 4), load: 1, vol: 1, snap: t === 0 }));
clips.steady15k = render(2, t => ({ rpm: 15000, load: 1, vol: 1, snap: t === 0 }));
clips.steady10k = render(2, t => ({ rpm: 10000, load: 1, vol: 1, snap: t === 0 }));
clips.part = render(2, t => ({ rpm: 12000, load: 0.3, vol: 1, snap: t === 0 }));
clips.overrun = render(3, t => ({ rpm: t < 0.5 ? 17000 : lerp(17000, 9000, (t - 0.5) / 2.2), load: t < 0.5 ? 1 : 0, vol: 1, snap: t === 0 }));
clips.limiter = render(2, t => ({ rpm: 18000, load: 1, lim: true, vol: 1, snap: t === 0 }));
clips.onboard = render(5, t => ({ rpm: lerp(6000, 18000, (t - 0.5) / 4), load: 1, vol: 1, tone: 1, snap: t === 0 }));
for (const k in clips) stats(k, clips[k]);
orders('steady15k', clips.steady15k, 15000, SR * 0.5, SR * 2);
orders('steady10k', clips.steady10k, 10000, SR * 0.5, SR * 2);
orders('part12k', clips.part, 12000, SR * 0.5, SR * 2);
orders('idle', clips.idle, 5900, SR * 0.5, SR * 3);
if (process.env.WAV) for (const k in clips) wav(k + '.wav', [clips[k]]);
module.exports = { render, stats, wav, orders, spectrum, SR };
