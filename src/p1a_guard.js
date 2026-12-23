// =====================================================================================
//  1b. GUARD — everything that comes from outside (other players, shared circuit files, saved data) passes through here
// =====================================================================================
// Names and labels end up in the page as HTML: keep plain text.
const netTxt = (v, n) => String(v ?? '').replace(/[<>&"'`]/g, '').slice(0, n);
// Race banners may use bold, nothing else.
const boldOnly = v => String(v ?? '').slice(0, 300).replace(/<(?!\/?b>)[^>]*>/g, '').replace(/</g, '&lt;').replace(/&lt;(\/?b)>/g, '<$1>');
// Deep copy with plain text, finite numbers, a size limit and no keys that could change how objects work.
function cleanData(v, depth = 0, n = { left: 200000 }) {
  if (--n.left < 0 || depth > 8) throw new Error('too much data');
  if (typeof v === 'string') return netTxt(v, 80);
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (Array.isArray(v)) return v.map(x => cleanData(x, depth + 1, n));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) if (!/^(__proto__|constructor|prototype)$/.test(k)) o[netTxt(k, 80)] = cleanData(v[k], depth + 1, n); return o; }
  return typeof v === 'boolean' ? v : null;
}
// A circuit from another player or a file: a sane size, so that it cannot freeze the game.
function safeDef(d) {
  d = cleanData(d); if (!d || !d.id) throw new Error('track needs "id"');
  const num = (k, a, b) => { if (d[k] != null) d[k] = clamp(+d[k] || a, a, b); }, C = d.centreline, bad = v => !Number.isFinite(v) || Math.abs(v) > 50000;
  num('laps', 1, 200); num('lengthM', 500, 30000); if (d.round != null) d.round = +d.round || 0;
  let len = 0;
  if (Array.isArray(C)) { if (C.length < 4 || C.some(p => !Array.isArray(p) || p.some(bad))) throw new Error('"centreline" needs at least 4 points of numbers'); C.forEach((p, i) => { const q = C[(i + 1) % C.length]; len += Math.hypot(p[0] - q[0], p[1] - q[1]); }); }
  else if (C && Array.isArray(C.path) && C.path.length) for (const p of C.path) { if (!Array.isArray(p) || bad(p[1])) throw new Error('"path" has a segment without a length'); len += p[0] === 'S' ? Math.abs(p[1]) : Math.abs(p[1] * (+p[2] || 0)) * Math.PI / 180; }
  else throw new Error('track needs "centreline"');
  if (!(len > 200 && len < 60000)) throw new Error('the lap must be between 200 m and 60 km long');
  if (d.env && d.env.trees != null) d.env.trees = clamp(+d.env.trees || 0, 0, 3000);
  return d;
}
const safeCfg = c => Object.fromEntries(Object.entries(c || {}).filter(([, v]) => v === null || typeof v !== 'object').map(([k, v]) => [k, typeof v === 'string' ? netTxt(v, 40) : v]));
// Saved settings laid over the defaults: text stays plain text, groups stay groups, a damaged value falls back to its default.
function mergeSaved(def, saved) {
  const o = Object.assign({}, def); if (!saved || typeof saved !== 'object') return o;
  for (const [k, v] of Object.entries(cleanData(saved))) {
    const d = def[k], group = x => x !== null && typeof x === 'object';
    if (d === undefined) o[k] = v; else if (group(d)) { if (group(v)) o[k] = mergeSaved(d, v); } else if (!group(v) && v !== null) o[k] = typeof d === 'string' ? String(v) : v;
  }
  return o;
}
