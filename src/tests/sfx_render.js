// Render the one-shot effects to WAV and check them: normalised peak, no NaN, decay to silence, spectral centroid.
process.env.OUT = process.argv[2] || 'v8_out';
const S = require('./sfx_synth.js'), { wav, spectrum } = require('./v8_render.js'), SR = 48000;
const mk = (sec, fn, seed) => { const d = new Float32Array(Math.round(sec * SR)); fn(d, SR, seed); let pk = 0, nan = 0; for (const v of d) { if (!isFinite(v)) nan++; pk = Math.max(pk, Math.abs(v)); } for (let i = 0; i < d.length; i++) d[i] /= pk || 1; return { d, nan }; };
const clips = { crash0: mk(0.9, S.sfxCrash, 0), crash1: mk(0.9, S.sfxCrash, 1), crash2: mk(0.9, S.sfxCrash, 2), gun: mk(0.42, S.sfxGun), shift: mk(0.06, S.sfxShift) };
for (const [k, { d, nan }] of Object.entries(clips)) {
  const tail = d.subarray(d.length - Math.round(0.02 * SR)); let tp = 0; for (const v of tail) tp = Math.max(tp, Math.abs(v));
  let rms = 0; for (const v of d) rms += v * v; rms = Math.sqrt(rms / d.length);
  const N = 2048, sp = spectrum(d.length >= N ? d : Float32Array.from({ length: N }, (_, i) => d[i] || 0), 0, Math.max(N, d.length), N); let num = 0, den = 0; for (let j = 1; j < N / 2; j++) { const p = Math.pow(10, sp[j] / 10); num += p * j * SR / N; den += p; }
  console.log(k.padEnd(7), 'len', (d.length / SR).toFixed(2) + 's', 'rms', rms.toFixed(3), 'tail peak', tp.toFixed(3), 'centroid', Math.round(num / den) + 'Hz', 'NaN', nan);
}
// one listening file: three crashes, a pit stop (4 guns off, 4 guns on), and an upshift sequence
const seq = new Float32Array(SR * 6), put = (c, at, g) => { const o = Math.round(at * SR); for (let i = 0; i < c.d.length && o + i < seq.length; i++) seq[o + i] += c.d[i] * g; };
put(clips.crash0, 0.1, 0.5); put(clips.crash1, 1.0, 0.8); put(clips.crash2, 2.0, 1.0);
for (const [j, o] of [0, 0.07, 0.12, 0.18].entries()) { put(clips.gun, 3.0 + o, 0.3); put(clips.gun, 4.4 + o, 0.3); }
for (let k = 0; k < 6; k++) put(clips.shift, 5.1 + k * 0.14, 0.4);
let pk = 0; for (const v of seq) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < seq.length; i++) seq[i] *= 0.89 / pk;
wav('sfx_demo.wav', [seq]); console.log('demo written');
