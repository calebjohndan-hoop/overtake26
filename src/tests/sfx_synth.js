// One-shot sound effects, synthesised once into buffers at start-up (no audio files to download).
function sfxRng(seed) { let s = (seed * 2654435761 >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// Crash: a low body thud, the crunch of carbon (filtered noise), and debris pinging off in the first half-second.
function sfxCrash(d, sr, seed) {
  const r = sfxRng(seed + 1), n = d.length, pings = [];
  for (let j = 0; j < 16; j++) pings.push({ t: Math.pow(r(), 1.6) * 0.55, f: 1100 + r() * 3300, k: 25 + r() * 45, a: 0.08 + r() * 0.22 });
  let lp = 0, bp1 = 0, bp2 = 0, ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, w = r() * 2 - 1;
    ph += 2 * Math.PI * (38 + 95 * Math.exp(-t * 16)) / sr;
    const thud = Math.sin(ph) * Math.exp(-t * 8.5);
    lp += (w - lp) * 0.32; const crunch = lp * Math.exp(-t * 13) * (t < 0.004 ? t / 0.004 : 1);
    bp1 += (w - bp1) * 0.12; bp2 += (bp1 - bp2) * 0.12; const scrape = (bp1 - bp2) * Math.exp(-t * 3.5) * 0.9;
    let deb = 0; for (const p of pings) if (t >= p.t) { const u = t - p.t; deb += p.a * Math.sin(2 * Math.PI * p.f * u) * Math.exp(-u * p.k); }
    d[i] = thud * 0.95 + crunch * 0.9 + scrape + deb;
  }
}
// Pit-stop wheel gun: the hammer mechanism knocking ~30 times a second over the whine of the air motor.
function sfxGun(d, sr) {
  const r = sfxRng(7), n = d.length; let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, env = Math.min(1, t / 0.01) * Math.min(1, (n / sr - t) / 0.05);
    ph += 2 * Math.PI * (175 + 40 * Math.min(1, t * 6)) / sr; const motor = ((ph / (2 * Math.PI)) % 1) * 2 - 1;
    const k = t * 31, u = (k - Math.floor(k)) / 31;                            // time since the last hammer blow
    lp += ((r() * 2 - 1) - lp) * 0.55;
    const knock = (Math.sin(2 * Math.PI * 3100 * u) * 0.7 + (r() * 2 - 1 - lp) * 0.6) * Math.exp(-u * 160);
    d[i] = (motor * 0.22 + knock) * env;
  }
}
// Gearshift: the dog rings slamming home - a sharp click over a short low knock.
function sfxShift(d, sr) {
  const r = sfxRng(3), n = d.length; let lp = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, w = r() * 2 - 1; lp += (w - lp) * 0.5; d[i] = (w - lp) * Math.exp(-t * 420) * 0.8 + Math.sin(2 * Math.PI * 105 * t) * Math.exp(-t * 55) * 0.6; }
}
if (typeof module !== 'undefined') module.exports = { sfxCrash, sfxGun, sfxShift };
