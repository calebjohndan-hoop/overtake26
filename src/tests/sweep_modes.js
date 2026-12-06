// Mode sweep: drive the real menus and sessions in the page, stepping frames by hand, and collect every error.
const O = window.__OT26, D = O.dbg;
const ERR = window.__sweepErr = window.__sweepErr || [];
if (!window.__sweepHooked) {
  window.__sweepHooked = true;
  window.addEventListener('error', e => ERR.push('error: ' + (e.message || e) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
  window.addEventListener('unhandledrejection', e => ERR.push('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
  const ce = console.error.bind(console); console.error = (...a) => { ERR.push('console.error: ' + a.map(x => x && x.stack ? x.stack.split('\n').slice(0, 3).join(' | ') : String(x)).join(' ')); ce(...a); };
}
window.__t = window.__t || performance.now();
const box = () => { const b = document.getElementById('errbox'); return b ? b.textContent.slice(0, 300) : null; };
window.__step = (sec, budgetMs = 20000) => { const t0 = performance.now(); let n = 0; while (n < sec * 60 && performance.now() - t0 < budgetMs) { window.__t += 1000 / 60; D.frame(window.__t); n++; } return n; };
window.__waitSession = async () => { for (let i = 0; i < 160 && !(O.STATE.W && O.STATE.mode === 'session' && O.R3.world && document.getElementById('loading').classList.contains('hidden')); i++) await new Promise(r => setTimeout(r, 250)); return !!(O.STATE.W && O.STATE.mode === 'session'); };
window.__report = tag => { const W = O.STATE.W; const r = { tag, mode: O.STATE.mode, sess: W ? W.session.type + '/' + W.session.state : null, t: W ? +W.time.toFixed(1) : null, errs: ERR.length, errbox: box() }; if (ERR.length) r.lastErr = ERR.slice(-3); return r; };
window.__clickAll = (sel, filter) => { let n = 0; for (const el of [...document.querySelectorAll(sel)]) { if (filter && !filter(el)) continue; el.click(); n++; } return n; };
window.__sweepReady = true;
