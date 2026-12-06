// Spectrogram PNG of a WAV (first channel), 0..fmax Hz, for checking the render by eye.
const fs = require('fs'), zlib = require('zlib');
const [file, outPng, fmax = 6000, t0 = 0, t1 = 1e9] = process.argv.slice(2);
const b = fs.readFileSync(file), nc = b.readUInt16LE(22), sr = b.readUInt32LE(24), n = (b.length - 44) / 2 / nc;
const s0 = Math.floor(t0 * sr), s1 = Math.min(n, Math.floor(t1 * sr)), x = new Float64Array(s1 - s0);
for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(44 + ((i + s0) * nc) * 2) / 32768;
const N = 2048, hop = Math.max(128, Math.floor(x.length / 1400)), cols = Math.floor((x.length - N) / hop), H = 360, kmax = Math.floor(fmax / (sr / N));
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const h = i + j + len / 2, vr = re[h] * cr - im[h] * ci, vi = re[h] * ci + im[h] * cr;
      re[h] = re[i + j] - vr; im[h] = im[i + j] - vi; re[i + j] += vr; im[i + j] += vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
const img = Buffer.alloc((cols * 3 + 1) * H);
const col = v => { const t = Math.max(0, Math.min(1, v)); return [Math.round(255 * Math.min(1, t * 1.8)), Math.round(255 * Math.max(0, Math.min(1, t * 1.8 - 0.55))), Math.round(255 * Math.max(0, Math.min(1, (t - 0.75) * 4 + Math.max(0, 0.35 - t))))]; };
for (let c = 0; c < cols; c++) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = x[c * hop + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  fft(re, im);
  for (let y = 0; y < H; y++) {
    const k = Math.round((H - 1 - y) / (H - 1) * kmax), db = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-12);
    const [r, g, bb] = col((db + 40) / 70); const o = y * (cols * 3 + 1) + 1 + c * 3; img[o] = r; img[o + 1] = g; img[o + 2] = bb;
  }
}
const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const v of buf) r = t[(r ^ v) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cb = Buffer.alloc(4); cb.writeUInt32BE(crc(td)); return Buffer.concat([l, td, cb]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(cols, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync(outPng, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));
console.log('spectrogram', cols, 'x', H, 'hop', hop, '0-' + fmax + 'Hz', ((s1 - s0) / sr).toFixed(1) + 's');
