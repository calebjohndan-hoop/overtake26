// =====================================================================================
//  9. SETTINGS, INPUT (keyboard + gamepads, two local players), AUDIO
// =====================================================================================
const SETTINGS = (() => {
  const d = { weather: 'clear', photo: true, track: 'monza', team: 'vireo', name: 'Player', code: 'YOU', length: '10', difficulty: 1, wear: 'scaled', startCompound: 'M', fuel: 'std', startPos: 0,
    assists: { tc: 1, abs: true, steer: true, autoGear: true, autoAero: true, line: true }, quality: 'high', volume: 0.55, cam: 0, hud: true,
    p2: { name: 'Player 2', code: 'P2', team: 'altair', cam: 0, assists: { tc: 2, abs: true, steer: true, autoGear: true, autoAero: true, line: true } },
    mp: { name: '', transport: 'peer', laps: '5', difficulty: 1, grid: 'mid', ai: true, peerHost: '' },
    wheel: { on: false, id: '', steer: { axis: 0, center: 0, left: -0.2 }, thr: { axis: -1, rest: 1, full: -1 }, brk: { axis: -1, rest: 1, full: -1 } } };
  try { const s = JSON.parse(localStorage.getItem('ot26.settings') || '{}'); return mergeSaved(d, s); } catch (e) { return d; }
})();
const saveSettings = () => { try { localStorage.setItem('ot26.settings', JSON.stringify(SETTINGS)); } catch (e) {} };
const STATE = { mode: 'menu', paused: false, W: null, weekend: null, resultsShown: false, pads: 0, acc: 0, split: false };
const KEYS = {};
const mkInput = () => ({ thr: 0, brk: 0, steer: 0, aeroLatch: false, ot: false, up: false, down: false, kb: { thr: 0, brk: 0, steer: 0 } });
const INPUTS = [mkInput(), mkInput()], INPUT = INPUTS[0];
const KB_MAP = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], gu: ['KeyE', 'ShiftLeft'], gd: ['KeyQ', 'ControlLeft'], ot: ['Space'], ers: ['KeyR'], aero: ['KeyX'], cam: ['KeyC'], pit: ['KeyP'], wing: ['KeyO'], reset: ['Backspace'], lim: ['KeyI'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], gu: ['ShiftRight'], gd: ['ControlRight'], ot: ['Enter', 'Numpad0'], ers: ['Slash', 'Numpad1'], aero: ['Period', 'Numpad2'], cam: ['Comma', 'Numpad3'], pit: ['Quote', 'Numpad4'], wing: ['Semicolon', 'Numpad6'], reset: ['Delete', 'Numpad5'], lim: ['Backslash', 'Numpad7'] },
];
const keyFor = (p, act) => STATE.split ? KB_MAP[p][act] : KB_MAP[0][act].concat(p === 0 ? KB_MAP[1][act] : []);
const limKey = p => (STATE.split && p === 1 ? '\\' : 'I') + (STATE.pads ? ' / L3' : '') + (TOUCH.on && p === 0 ? ' / LIM' : '');   // what this player presses for the pit limiter
const approach = (v, t, rate, dt) => v < t ? Math.min(t, v + rate * dt) : Math.max(t, v - rate * dt);
const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace', 'Tab', 'F8', 'Slash', 'Quote']);

// Menus from the keyboard and gamepad: everything clickable can be tabbed to; Enter / Space or the pad's A button presses it.
const menuOpen = () => STATE.mode === 'menu' || !!(STATE.paused || STATE.overlay || STATE.resultsShown);
const MENU_ITEMS = '#menu a, .chip, .tile, .rd, .team, .minit i';
function menuTabs() {
  document.querySelectorAll(MENU_ITEMS).forEach(e => { e.tabIndex = 0; e.setAttribute('role', 'button'); if (e.title) e.setAttribute('aria-label', e.title); if (e.matches('.chip')) e.setAttribute('aria-pressed', e.classList.contains('sel')); });
}
const menuFocusable = () => [...document.querySelectorAll('#menu [tabindex], #overlay [tabindex], #menu button, #overlay button, #menu input, #menu select, #overlay summary, #menu summary')].filter(e => e.getClientRects().length && !e.disabled);
function menuPress(e) {                                     // the click may redraw the page: put the focus back on the same item
  const k = menuFocusable().indexOf(e); e.click();
  if (!e.isConnected) { menuTabs(); const n = menuFocusable()[k]; if (n) n.focus(); }
}
function menuStep(d) { const L = menuFocusable(), k = L.indexOf(document.activeElement); if (L.length) L[k < 0 ? 0 : (k + d + L.length) % L.length].focus(); }
addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && menuOpen() && e.target.matches && e.target.matches(MENU_ITEMS)) { e.preventDefault(); menuPress(e.target); } });
for (const id of ['menu', 'overlay']) new MutationObserver(menuTabs).observe(document.getElementById(id), { childList: true, subtree: true });

addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  if (STATE.mode === 'session' && (STATE.replay || !menuOpen()) && (PREVENT.has(e.code) || e.ctrlKey)) e.preventDefault();   // Ctrl is gear down: Ctrl+S / Ctrl+D must not open browser dialogs
  if (e.repeat) return;
  KEYS[e.code] = true; onKey(e.code);
});
addEventListener('keyup', e => { KEYS[e.code] = false; });
addEventListener('blur', () => { for (const k in KEYS) KEYS[k] = false; if (STATE.mode === 'session' && !STATE.paused && !STATE.resultsShown && !(STATE.W && STATE.W.net)) togglePause(); });

function onKey(code) {
  if (STATE.mode !== 'session') return;
  if (code === 'Escape') { escAction(); return; }
  if (STATE.replay) { if (code === 'Space') replayCmd('play'); else if (code === 'ArrowLeft') replayCmd('back'); else if (code === 'ArrowRight') replayCmd('fwd'); else if (code === 'KeyC') replayCmd('cam'); return; }
  if (STATE.paused) return;
  const W = STATE.W; if (!W) return;
  for (let p = 0; p < W.players.length; p++) {
    for (const act of ['gu', 'gd', 'ot', 'ers', 'aero', 'cam', 'pit', 'wing', 'reset', 'lim']) if (keyFor(p, act).includes(code)) playerAction(p, act);
  }
  const A = SETTINGS.assists;
  switch (code) {
    case 'KeyL': toggleAssist('line'); break;
    case 'Digit1': toggleAssist('tc'); break; case 'Digit2': toggleAssist('abs'); break; case 'Digit3': toggleAssist('steer'); break;
    case 'Digit4': toggleAssist('autoGear'); break; case 'Digit5': toggleAssist('autoAero'); break;
    case 'BracketLeft': case 'BracketRight': adjustBias(0, code === 'BracketRight' ? 0.005 : -0.005); break;
    case 'KeyF': doFlashback(); break;
    case 'F8': W.autopilot = !W.autopilot; hudMsg(0, W.autopilot ? 'AI DRIVER ON — F8 to take over' : 'You have control', 2); break;
    case 'KeyM': SETTINGS.volume = SETTINGS.volume > 0 ? 0 : 0.55; if (AUD.master) AUD.master.gain.value = SETTINGS.volume; saveSettings(); hudMsg(0, SETTINGS.volume ? 'Sound on' : 'Muted', 1); break;
    case 'KeyH': SETTINGS.hud = !SETTINGS.hud; saveSettings(); document.body.classList.toggle('nohud', !SETTINGS.hud); break;
    case 'KeyK': toggleCommentary(); break;
  }
}
function playerAction(p, act) {
  const W = STATE.W, P = W.players[p], I = INPUTS[p]; if (!P) return;
  const A = p === 1 ? SETTINGS.p2.assists : SETTINGS.assists;
  switch (act) {
    case 'gu': I.up = true; break; case 'gd': I.down = true; break;
    case 'ot': if (P.otArmed) I.ot = true; else if (!P.otActive) hudMsg(p, W.session.type !== 'race' ? 'Overtake mode is race-only' : 'Overtake not armed — be within 1.0 s at a detection point', 1.6); break;
    case 'aero':
      if (A.autoAero) { hudMsg(p, 'Straight mode is automatic (assist 5)', 1.4); break; }
      if (!I.aeroLatch && !W.T.aero[trackIdx(W.T, P.s)]) { hudMsg(p, 'Straight mode: not in a designated zone', 1.4); break; }
      I.aeroLatch = !I.aeroLatch; break;
    case 'ers': P.ersMode = (P.ersMode + 1) % 3; hudMsg(p, 'ERS · ' + ERS_MODES[P.ersMode].name, 1.2); break;
    case 'cam': { const v = R3.views[p]; if (v) { v.mode = (v.mode + 1) % CAM_NAMES.length; v.init = false; if (p === 0) SETTINGS.cam = v.mode; else SETTINGS.p2.cam = v.mode; saveSettings(); hudMsg(p, 'Camera · ' + CAM_NAMES[v.mode], 1); } break; }
    case 'pit': cyclePit(p); break;
    case 'wing': toggleWing(p); break;
    case 'lim': if (A.autoLim) { hudMsg(p, 'The pit limiter is automatic (driver aids)', 1.4); break; } P.pitLim = !P.pitLim; hudMsg(p, P.pitLim ? `PIT LIMITER ON — ${Math.round(W.T.pit.limit * 3.6)} km/h` : 'Pit limiter off', 1.4); break;
    case 'reset': recoverCar(p); break;
    case 'fb': doFlashback(); break;
  }
}
function adjustBias(p, d) {
  const P = STATE.W && STATE.W.players[p]; if (!P) return;
  P.bb = clamp(Math.round(((P.bb ?? P.spec.brakeBias) + d) * 1000) / 1000, 0.50, 0.66);
  hudMsg(p, `BRAKE BIAS ${(P.bb * 100).toFixed(1)}% FRONT`, 1.1);
}
function doFlashback() {
  const W = STATE.W; if (!W || STATE.paused || STATE.resultsShown) return;
  if (W.net) { hudMsg(0, 'Flashback is off in online races', 1.5); return; }
  const back = flashback(W, 3.9);
  if (!back) { hudMsg(0, 'Nothing to rewind yet', 1.2); return; }
  STATE.acc = 0;
  for (const v of R3.views) v.init = false;
  if (W.session.type !== 'race') for (const P of W.players) if (P.timing) P.lapValid = false;
  hudMsg(0, `FLASHBACK ⟲ ${back.toFixed(1)} s${W.session.type !== 'race' ? ' · lap invalidated' : ''} · used ${W.fbUsed}`, 1.8, 'purple');
}
function toggleAssist(k) {
  const A = SETTINGS.assists;
  if (k === 'tc') A.tc = (A.tc + 1) % 3; else A[k] = !A[k];
  saveSettings(); if (STATE.W) STATE.W.assists = A;
  if (R3.line) R3.line.visible = A.line;
  const names = { tc: 'Traction control', abs: 'ABS', steer: 'Steering assist', autoGear: 'Automatic gears', autoAero: 'Automatic straight mode', autoLim: 'Automatic pit limiter', line: 'Racing line' };
  hudMsg(0, `${names[k]}: ${k === 'tc' ? ['OFF', 'MEDIUM', 'HIGH'][A.tc] : A[k] ? 'ON' : 'OFF'}`, 1.3);
  if (k === 'autoAero') INPUT.aeroLatch = false;
}
// Pit plan: P cycles the next tyre (Stay out -> Soft -> Medium -> Hard -> Inter -> Wet), O toggles a new front wing.
// The choice can still change in the pit lane until the car stops in its box.
function cyclePit(p) {
  const W = STATE.W, P = W.players[p], h = HUD.players[p];
  if (W.session.type !== 'race') { hudMsg(p, 'Pit calls are for the race', 1.5); return; }
  if (P.pitState >= 2 || P.retired) return;
  if (h) h.pbT = 5;
  if (P.pitState === 1) { const seq = ['S', 'M', 'H', 'I', 'W'], i = (seq.indexOf(P.nextCompound) + 1) % seq.length; P.pitRequest = P.nextCompound = seq[i]; return; }
  const seq = [null, 'S', 'M', 'H', 'I', 'W'], i = (seq.indexOf(P.pitRequest) + 1) % seq.length; P.pitRequest = seq[i];
  hudMsg(p, P.pitRequest ? `BOX THIS LAP — ${COMPOUNDS[P.pitRequest].name.toUpperCase()}` : 'Box call cancelled', 1.5);
}
function toggleWing(p) {
  const W = STATE.W, P = W && W.players[p], h = HUD.players[p];
  if (!P || W.session.type !== 'race' || P.pitState >= 2 || P.retired) return;
  P.pitWing = !(P.pitWing != null ? P.pitWing : (P.damage || 0) > 0.05);
  if (h) h.pbT = 5; hudMsg(p, P.pitWing ? 'Front wing: REPLACE at the stop' : 'Front wing: KEEP', 1.3);
}
function pitLifeLaps(W, c) {                                   // rough stint length of a fresh set at this circuit
  const T = W.T, sev = T.def.tyreSeverity ?? 1, ws = W.wearScale || 1;
  return 0.7 / (AI_WEAR_PER_M * COMPOUNDS[c].wear * sev * ws * T.L * 1.05);
}
function recoverCar(p) {
  const W = STATE.W, P = W.players[p], T = W.T; if (!P || P.pitState || P.retired) return;
  P.placeAt(T, P.s, T.lineD[trackIdx(T, P.s)], Math.min(P.v, 12)); if (W.session.type !== 'race') P.lapValid = false;
  hudMsg(p, 'Car reset to track', 1.2);
}
const gpPrev = [];
// ---------------- touch controls (phones / tablets): steering pad left, pedals right ----------------
const TOUCH = { on: false, steer: 0, thr: 0, brk: 0, sid: null, sx: 0, el: null };
function initTouch() {
  if (TOUCH.el || !(('ontouchstart' in window) || navigator.maxTouchPoints > 0)) return;
  const pad = document.createElement('div'); pad.className = 'touch hidden';
  pad.innerHTML = `<div class="tsteer"><span>◀ DRAG TO STEER ▶</span><i class="knob"></i></div>
    <div class="tped"><div class="tb tbrk">BRAKE</div><div class="tb tgas">GAS</div></div>
    <div class="tsmall"><div class="ts" data-t="ot">OT</div><div class="ts" data-t="pit">PIT</div><div class="ts" data-t="lim">LIM</div><div class="ts" data-t="cam">CAM</div><div class="ts" data-t="fb">⟲</div><div class="ts" data-t="pause">II</div></div>`;
  document.body.appendChild(pad); TOUCH.el = pad; TOUCH.on = true;
  const steer = pad.querySelector('.tsteer'), knob = pad.querySelector('.knob');
  const setKnob = () => { knob.style.transform = `translateX(${-TOUCH.steer * 70}px)`; };
  steer.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; TOUCH.sid = t.identifier; TOUCH.sx = t.clientX; }, { passive: false });
  steer.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === TOUCH.sid) { TOUCH.steer = clamp(-(t.clientX - TOUCH.sx) / 85, -1, 1); setKnob(); } }, { passive: false });
  const endS = e => { for (const t of e.changedTouches) if (t.identifier === TOUCH.sid) { TOUCH.sid = null; TOUCH.steer = 0; setKnob(); } };
  steer.addEventListener('touchend', endS); steer.addEventListener('touchcancel', endS);
  for (const [cls, key] of [['.tgas', 'thr'], ['.tbrk', 'brk']]) {
    const b = pad.querySelector(cls);
    b.addEventListener('touchstart', e => { e.preventDefault(); TOUCH[key] = 1; b.classList.add('on'); }, { passive: false });
    const up = e => { e.preventDefault(); TOUCH[key] = 0; b.classList.remove('on'); };
    b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
  }
  pad.querySelectorAll('.ts').forEach(b => b.addEventListener('touchstart', e => {
    e.preventDefault(); const a = b.dataset.t;
    if (a === 'pause') { if (STATE.mode === 'session') escAction(); }
    else if (STATE.mode === 'session' && !STATE.paused && STATE.W) playerAction(0, a);
  }, { passive: false }));
}
// Gamepad rumble (the browser's only force feedback): kerbs, lock-ups and wheelspin, impacts, rev limiter
function rumble(dt) {
  const W = STATE.W; if (!W || STATE.mode !== 'session' || STATE.paused || SETTINGS.rumble === false) return;
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(g => g && g.connected && g.vibrationActuator) : [];
  if (!pads.length) return;
  RUMBLE.t -= dt; if (RUMBLE.t > 0) return; RUMBLE.t = 0.1;
  W.players.forEach((P, k) => {
    const gp = STATE.split ? pads[Math.min(k, pads.length - 1)] : pads[0]; if (!gp || P.pitState) return;
    const slip = P.sl ? Math.max(...P.sl) : 0, imp = P.impact || 0;
    const strong = clamp(imp * 1.2 + (slip > 1.2 ? 0.35 : 0) + (P.offTrack ? 0.25 : 0), 0, 1);
    const weak = clamp((P.kerb ? 0.35 + 0.15 * P.kerb : 0) + (P.absAct > 0.3 ? 0.3 : 0) + (P.rpm > P.spec.revLimit - 200 ? 0.15 : 0), 0, 1);
    if (strong > 0.02 || weak > 0.02) try { gp.vibrationActuator.playEffect('dual-rumble', { duration: 120, strongMagnitude: strong, weakMagnitude: weak }); } catch (e) {}
  });
}
const RUMBLE = { t: 0 };
function readInput(dt) {
  rumble(dt);
  const W = STATE.W, nPlayers = W ? W.players.length : 1;
  for (let p = 0; p < nPlayers; p++) {
    const I = INPUTS[p], kb = I.kb, v = W && W.players[p] ? W.players[p].v : 0, any = list => list.some(c => KEYS[c]);
    const l = any(keyFor(p, 'left')), r = any(keyFor(p, 'right')), u = any(keyFor(p, 'up')), d = any(keyFor(p, 'down'));
    kb.thr = approach(kb.thr, u ? 1 : 0, u ? 3.2 : 7, dt); kb.brk = approach(kb.brk, d ? 1 : 0, d ? 5.5 : 9, dt);
    const tgt = (l ? 1 : 0) - (r ? 1 : 0), rate = tgt === 0 ? 5.5 : (kb.steer !== 0 && Math.sign(tgt) !== Math.sign(kb.steer) ? 8 : 1.8 + 3.2 / (1 + v / 22));
    kb.steer = approach(kb.steer, tgt, rate, dt);
    I.thr = kb.thr; I.brk = kb.brk; I.steer = kb.steer;
    if (p === 0 && TOUCH.on) { if (Math.abs(TOUCH.steer) > Math.abs(I.steer)) I.steer = TOUCH.steer; I.thr = Math.max(I.thr, TOUCH.thr); I.brk = Math.max(I.brk, TOUCH.brk); }
  }
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(g => g && g.connected);
  STATE.pads = pads.length;
  pads.forEach((gp, k) => {
    const p = STATE.split ? (pads.length === 1 ? 1 : Math.min(1, k)) : 0;
    const I = INPUTS[p], Wh = SETTINGS.wheel;
    if (Wh.on && netTxt(gp.id, 80) === Wh.id) {                       // calibrated steering wheel + pedals (non-standard axes)
      const ax = gp.axes, span = (Wh.steer.left - Wh.steer.center) || 0.2;
      const st = clamp(((ax[Wh.steer.axis] || 0) - Wh.steer.center) / span * 0.5, -1, 1);   // 90 deg = half of an F1-style +-180 deg lock
      if (Math.abs(st) > Math.abs(I.steer)) I.steer = st;
      const ped = c => c.axis < 0 ? 0 : clamp(((ax[c.axis] ?? c.rest) - c.rest) / ((c.full - c.rest) || 1), 0, 1);
      I.thr = Math.max(I.thr, ped(Wh.thr)); I.brk = Math.max(I.brk, ped(Wh.brk));
    } else {
    const ax = gp.axes[0] || 0, dz = 0.07;
    let sx = Math.abs(ax) < dz ? 0 : (Math.abs(ax) - dz) / (1 - dz) * Math.sign(ax); sx = Math.sign(sx) * Math.pow(Math.abs(sx), 1.6);
    if (Math.abs(sx) > Math.abs(I.steer)) I.steer = -sx;
    I.thr = Math.max(I.thr, gp.buttons[7] ? gp.buttons[7].value : 0); I.brk = Math.max(I.brk, gp.buttons[6] ? gp.buttons[6].value : 0);
    }
    const prev = gpPrev[gp.index] || [], pr = i => gp.buttons[i] && gp.buttons[i].pressed && !prev[i];
    if (pr(9) && STATE.mode === 'session') escAction();
    if (STATE.mode === 'session' && !STATE.paused && W && W.players[p]) {
      if (pr(0)) playerAction(p, 'ot'); if (pr(2)) playerAction(p, 'aero'); if (pr(1)) playerAction(p, 'ers'); if (pr(3)) playerAction(p, 'cam');
      if (pr(5)) I.up = true; if (pr(4)) I.down = true; if (pr(8)) playerAction(p, 'pit'); if (pr(10)) playerAction(p, 'lim'); if (pr(12)) toggleAssist('line'); if (pr(13)) playerAction(p, 'reset'); if (pr(14)) doFlashback(); if (pr(15)) adjustBias(p, (P => (P.bb ?? P.spec.brakeBias) >= 0.6 ? -0.03 : 0.005)(W.players[p]));
    }
    if (menuOpen() && !STATE.replay) { if (pr(12) || pr(14)) menuStep(-1); if (pr(13) || pr(15)) menuStep(1); const f = document.activeElement; if (pr(0) && f && f !== document.body) menuPress(f); }
    gpPrev[gp.index] = gp.buttons.map(b => b.pressed);
  });
}

// V8 engine voice: a flat-plane 90-degree V8 (the 2006-13 F1 layout) built from its firing events.
// Each cylinder releases an exhaust blowdown pulse into its own bank's pipe and draws an intake pulse from
// the shared airbox. Pipes are delay lines with an inverting open-end reflection, so their resonances stay
// fixed while the firing harmonics sweep through them, as on a real car. Small fixed differences between
// cylinders and cycle-to-cycle combustion scatter give the half-order rasp; turbulent flow noise rides on
// each pulse. Self-contained so it can run in an AudioWorklet, a ScriptProcessor or Node.
class V8Voice {
  constructor(fs, seed) {
    this.fs = fs;
    this.fireAng = [0, 90, 180, 270, 360, 450, 540, 630];   // flat-plane crank: banks alternate every 90 deg
    this.bankOf = [0, 1, 0, 1, 0, 1, 0, 1];
    this.ph = new Float64Array(8).fill(1e9); this.amp = new Float64Array(8); this.W = new Float64Array(8).fill(80);
    this.iph = new Float64Array(8).fill(1e9); this.iamp = new Float64Array(8);
    this.bias = new Float64Array(8); this.evE = new Float64Array(8); this.evI = new Float64Array(8);
    this.theta = 0; this.rpm = 6000; this.rpmT = 6000; this.load = 0; this.loadT = 0; this.vol = 0; this.volT = 0;
    this.tone = 0; this.toneT = 0; this.lim = 0; this.cutT = 0; this.blipT = 0; this.popOn = 1; this.overAge = 9;
    this.M = 2048; this.pipe = [new Float64Array(2048), new Float64Array(2048)]; this.wi = 0; this.D = [140, 147];
    this.loss = [0, 0]; this.yPrev = [0, 0]; this.burst = [0, 0]; this.nlp = [0, 0, 0]; this.bl = [0, 0];
    this.dcX = 0; this.dcY = 0; this.lpO = 0; this.lpO2 = 0; this.mlp = 0;
    const k = t => 1 - Math.exp(-1 / (fs * t));
    this.gEx = 2.8; this.gIn = 0.3; this.gMech = 1; this.drive = 1.2; this.dbg = null;
    this.kR = k(0.010); this.kL = k(0.018); this.kV = k(0.030); this.kT = k(0.25);
    this.cLoss = 1 - Math.exp(-2 * Math.PI * 2600 / fs); this.cN = 1 - Math.exp(-2 * Math.PI * 4500 / fs);
    this.cB = 1 - Math.exp(-2 * Math.PI * 1800 / fs); this.cH = 1 - Math.exp(-2 * Math.PI * 700 / fs); this.th1 = 0; this.gTurb = 0.11; this.bodyLp = 0; this.bodyLp2 = 0; this.gBody = 2; this.gSec = 3; this.cBody = 1 - Math.exp(-2 * Math.PI * 320 / fs); this.kBurst = Math.exp(-1 / (fs * 0.012));
    this.bq = [this.bp(300, 1.2), this.bp(1300, 2.0), this.bp(3000, 1.6)];   // airbox, trumpets, induction hiss
    this.seed(seed || 1);
  }
  bp(f, q) {
    const w = 2 * Math.PI * f / this.fs, a = Math.sin(w) / (2 * q), a0 = 1 + a;
    return { b0: a / a0, b2: -a / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }
  bqRun(f, x) { const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; }
  rnd() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.732; }
  seed(s) {
    this.s = (Math.imul(s | 0, 2654435761) >>> 0) || 0x9e3779b9;
    for (let i = 0; i < 8; i++) {
      this.bias[i] = 0.14 * this.gauss();                                  // this cylinder runs a touch rich/lean
      const tb = 1.4 * this.gauss();                                        // and its valve timing is slightly off
      this.evE[i] = (this.fireAng[i] + 140 + tb + 720) % 720;              // exhaust valve opens ~140 deg after TDC
      this.evI[i] = (this.fireAng[i] + 372 + tb + 720) % 720;              // intake opens just after the overlap
    }
    const sp = this.fs / 48000;                                             // pipe lengths: ~1.2 m of hot gas per bank
    this.D = [Math.round(200 * sp * (1 + 0.02 * this.gauss())), Math.round(213 * sp * (1 + 0.02 * this.gauss()))];
  }
  set(o) {
    if (o.rpm !== undefined) this.rpmT = Math.max(800, Math.min(19500, o.rpm));
    if (o.load !== undefined) this.loadT = Math.max(0, Math.min(1, o.load));
    if (o.vol !== undefined) this.volT = Math.max(0, Math.min(1.5, o.vol));
    if (o.tone !== undefined) this.toneT = o.tone;
    if (o.lim !== undefined) this.lim = o.lim ? 1 : 0;
    if (o.cut) this.cutT = o.cut;                                           // seconds of ignition cut (upshift)
    if (o.blip) this.blipT = o.blip;                                        // seconds of throttle blip (downshift)
    if (o.pops !== undefined) this.popOn = o.pops;
    if (o.seed !== undefined) this.seed(o.seed);
    if (o.snap) { this.rpm = this.rpmT; this.load = this.loadT; }
  }
  fireCyl(i, past) {
    const load = Math.max(this.load, this.blipT > 0 ? 0.7 : 0), rpm = this.rpm;
    let a;
    if (load < 0.06 && rpm < 8200) {                                         // idle: the ECU keeps it lit, lumpy and uneven
      a = (0.24 + 0.05 * this.bias[i] * 4) * (1 + 0.22 * this.gauss());
    } else if (load < 0.06) {                                                // overrun: fuel cut, only pumping pulses...
      a = 0.09 * (1 + 0.35 * this.gauss());
      const pp = this.popOn * Math.min(1, Math.max(0, (rpm - 8500) / 7000)) * (0.002 + 0.016 * Math.exp(-this.overAge / 0.9));
      if (this.rnd() < pp) { a = 1.3 + 0.7 * this.rnd(); this.burst[this.bankOf[i]] = 0.7 + 0.5 * this.rnd(); }   // ...and unburnt fuel popping
    } else {
      const sc = 0.05 + 0.11 * (1 - load) * (rpm < 8000 ? 1.4 : 1);         // combustion scatter grows at part load
      a = (0.16 + 0.84 * Math.pow(load, 0.8)) * (1 + this.bias[i]) * (1 + sc * this.gauss());
      if (this.cutT > 0) a *= 0.18;
      if (this.lim && this.rnd() < 0.55) a *= 0.06;                          // rev limiter cutting sparks
    }
    this.amp[i] = Math.max(0, a); this.W[i] = 78 * (1 + 0.04 * this.gauss()); this.ph[i] = past - 0.6 * this.gauss();
  }
  render(out, n) {
    const fs = this.fs, dt = 1 / fs, M = this.M - 1;
    if (this.volT === 0 && this.vol < 1e-4) { this.vol = 0; for (let j = 0; j < n; j++) out[j] = 0; return; }   // silent: skip the work
    const cO = 1 - Math.exp(-2 * Math.PI * (10000 - 5500 * this.tone) / fs);  // helmet / airbox muffling onboard
    for (let j = 0; j < n; j++) {
      this.rpm += (this.rpmT - this.rpm) * this.kR; this.load += (this.loadT - this.load) * this.kL;
      this.vol += (this.volT - this.vol) * this.kV; this.tone += (this.toneT - this.tone) * this.kT;
      if (this.cutT > 0) this.cutT -= dt; if (this.blipT > 0) this.blipT -= dt;
      this.overAge = this.load < 0.06 && this.blipT <= 0 && this.rpm >= 8200 ? this.overAge + dt : 0;
      const rpm = this.rpm, dth = rpm * 6 * dt, th0 = this.theta, th1 = th0 + dth, wrap = th1 >= 720;
      for (let i = 0; i < 8; i++) {
        let e = this.evE[i];
        if ((e > th0 && e <= th1) || (wrap && e + 720 <= th1)) this.fireCyl(i, th1 - (e > th0 ? e : e + 720));
        e = this.evI[i];
        if ((e > th0 && e <= th1) || (wrap && e + 720 <= th1)) { this.iph[i] = th1 - (e > th0 ? e : e + 720); this.iamp[i] = (0.25 + 0.75 * Math.max(this.load, this.blipT > 0 ? 0.7 : 0)) * (1 + 0.5 * this.bias[i]); }
      }
      this.theta = wrap ? th1 - 720 : th1;
      let uA = 0, uB = 0, ui = 0;
      for (let i = 0; i < 8; i++) {
        const p = this.ph[i], w = this.W[i];
        if (p < w) {
          if (p > 0) { const s = Math.sin(Math.PI * Math.pow(p / w, 0.7)), v = this.amp[i] * s * s; if (this.bankOf[i]) uB += v; else uA += v; }
          this.ph[i] = p + dth;
        }
        const q = this.iph[i];
        if (q < 170) { if (q > 0) { const s = Math.sin(Math.PI * q / 170); ui += this.iamp[i] * s * s; } this.iph[i] = q + dth; }
      }
      // turbulent flow noise rides on the pulses; pops add a short burst of broadband crackle
      this.nlp[0] += (this.rnd() * 2 - 1 - this.nlp[0]) * this.cN; this.nlp[1] += (this.rnd() * 2 - 1 - this.nlp[1]) * this.cN;
      this.nlp[2] += (this.rnd() * 2 - 1 - this.nlp[2]) * this.cN;
      let ex = 0, turb = 0;
      for (let b = 0; b < 2; b++) {
        const u = b ? uB : uA, nz = this.nlp[b];
        let bx = 0; if (this.burst[b] > 1e-4) { this.bl[b] += ((this.rnd() * 2 - 1) - this.bl[b]) * this.cB; bx = this.bl[b] * this.burst[b] * 0.45; this.burst[b] *= this.kBurst; }
        const x = u + bx;
        const buf = this.pipe[b], d = buf[(this.wi - this.D[b]) & M];
        this.loss[b] += (d - this.loss[b]) * this.cLoss;
        const y = x - 0.5 * this.loss[b]; buf[this.wi] = y;
        ex += y - this.yPrev[b]; this.yPrev[b] = y;                          // radiated pressure ~ d(volume flow)/dt
        turb += nz * u;                                                      // turbulent jet noise follows the flow
      }
      this.wi = (this.wi + 1) & M;
      this.th1 += (turb - this.th1) * this.cH; turb -= this.th1;            // keep the hiss above ~700 Hz
      const iin = ui * (1 + 0.35 * this.nlp[2]);
      const ia = this.bqRun(this.bq[0], iin), ib = this.bqRun(this.bq[1], iin), ic = this.bqRun(this.bq[2], this.nlp[2] * ui);
      const intake = ia * 0.9 + ib * 0.75 + ic * 0.22;
      // mechanical: valvetrain and gear chatter, a faint high texture locked to engine speed
      this.mlp += ((this.rnd() * 2 - 1) - this.mlp) * 0.5; const mech = (this.rnd() * 2 - 1 - this.mlp) * (rpm / 18000) * 0.012;
      // body: the flow itself, low-passed, carries the half-order beat of uneven cylinders; a flat-plane V8 also shakes
      // at twice crank speed (unbalanced secondary forces), which the chassis and airbox turn into a low growl
      this.bodyLp += (uA + uB + 0.5 * ui - this.bodyLp) * this.cBody; this.bodyLp2 += (this.bodyLp - this.bodyLp2) * this.cBody;
      const r12 = rpm / 12000, sec = Math.sin(this.theta * 0.0349066) + 0.35 * Math.sin(this.theta * 0.0698132 + 0.6);
      const body = this.gBody * this.bodyLp2 * (0.5 + 0.5 * this.load) + this.gSec * sec * r12 * r12 * (0.35 + 0.65 * this.load) * 0.02;
      const onb = this.tone;
      let s = body + (this.gEx * ex + this.gTurb * turb) * (1 - 0.35 * onb) + this.gIn * intake * (0.6 + onb) * (0.4 + 0.6 * this.load) * (rpm / 12000) + this.gMech * mech;
      if (this.dbg) { this.dbg.ex = Math.max(this.dbg.ex, Math.abs(ex)); this.dbg.tu = Math.max(this.dbg.tu || 0, Math.abs(turb)); this.dbg.in = Math.max(this.dbg.in, Math.abs(intake)); this.dbg.m = Math.max(this.dbg.m, Math.abs(mech)); }
      this.dcY = s - this.dcX + 0.9975 * this.dcY; this.dcX = s; s = this.dcY;   // DC blocker
      this.lpO += (s - this.lpO) * cO; this.lpO2 += (this.lpO - this.lpO2) * cO; s = this.lpO2;
      if (this.dbg) this.dbg.pre = Math.max(this.dbg.pre, Math.abs(s));
      s = Math.tanh(s * this.drive) / this.drive;
      out[j] = s * this.vol;
    }
  }
}
// Drivetrain state -> V8 voice parameters. The 2026 power unit revs to ~12.9k; the V8 sound is scaled to ~15.7k
// (deeper than the 18k scream of the 2006-13 cars) so shifts keep their real ratios. Upshifts cut the ignition for a few milliseconds and
// downshifts blip the throttle, like the real gearbox and engine maps.
const V8_RPM = 1.22;
function v8Drive(st, rpm, thr, gear, revLimit) {
  const o = { rpm: rpm * V8_RPM, load: thr, lim: rpm > revLimit - 80 && thr > 0.5 };
  if (st.gear !== undefined && gear !== st.gear && gear > 0 && st.gear > 0) {
    if (gear > st.gear) o.cut = 0.028;
    else if (thr < 0.5) o.blip = 0.07;
  }
  st.gear = gear; return o;
}
// AI cars run a simplified model with no gearbox: derive revs from road speed with an auto-box and hysteresis.
function v8AiRpm(st, v, thr, sp) {
  const k = 30 / Math.PI / (sp.R || 0.36), r = g => v * sp.gears[g] * k;
  let g = st.g || 1;
  while (g < 8 && r(g) > sp.upshift) g++;
  while (g > 1 && r(g - 1) < sp.upshift - 900) g--;
  st.g = g;
  return Math.max(r(g), thr > 0.1 && g === 1 ? 5200 + 4800 * thr : sp.idle);
}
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
const AUD = {};
const _aDir = new THREE.Vector3();
const ONBOARD_CAMS = [2, 3, 4, 7, 8];
function initAudio() {
  if (AUD.ctx) { if (AUD.ctx.state === 'suspended') AUD.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(); AUD.ctx = ctx;
    // mix bus -> gentle compressor (glues engine, tyres and wind) -> volume -> brick-wall limiter so High never clips
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -1; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12; lim.connect(ctx.destination);
    const master = ctx.createGain(); master.gain.value = SETTINGS.volume; master.connect(lim); AUD.master = master;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.2; comp.connect(master);
    const eg = ctx.createGain(); eg.gain.value = 0; eg.connect(comp);                       // engine bus
    const kw = ctx.createOscillator(); kw.type = 'sine'; const kg = ctx.createGain(); kg.gain.value = 0; kw.connect(kg).connect(comp); kw.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), dd = buf.getChannelData(0); for (let i = 0; i < dd.length; i++) dd[i] = Math.random() * 2 - 1;
    const noise = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(comp); s.start(); g.__f = fl; return g; };
    Object.assign(AUD, { eg, kw, kg, voices: [], tyre: noise('bandpass', 1150, 7), wind: noise('lowpass', 450, 0.6), kerb: noise('lowpass', 130, 1.2), crowd: noise('bandpass', 700, 0.4) });
    AUD.tyreF = AUD.tyre.__f;
    // kerb rumble: the tyres drum over the kerb's ridges, so it buzzes at road speed / ridge spacing
    const kOsc = ctx.createOscillator(); kOsc.type = 'sawtooth'; kOsc.frequency.value = 40; const kLp = ctx.createBiquadFilter(); kLp.type = 'lowpass'; kLp.frequency.value = 420; kLp.Q.value = 0.9;
    const kG = ctx.createGain(); kG.gain.value = 0; kOsc.connect(kLp).connect(kG).connect(comp); kOsc.start(); Object.assign(AUD, { kOsc, kG });
    // one-shot effects, synthesised once: three crash variants, the pit-stop wheel gun, the gearshift clack
    const mkBuf = (sec, fn, seed) => { const n = Math.round(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); fn(d, ctx.sampleRate, seed);
      let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); const f = Math.round(ctx.sampleRate * 0.006);
      for (let i = 0; i < n; i++) d[i] = d[i] / (pk || 1) * Math.min(1, (n - 1 - i) / f); return b; };
    const fx = ctx.createGain(); fx.gain.value = 1; fx.connect(comp);
    AUD.fx = fx; AUD.sfx = { crash: [0, 1, 2].map(k => mkBuf(0.9, sfxCrash, k)), gun: mkBuf(0.42, sfxGun), shift: mkBuf(0.06, sfxShift) };
    // Engine voices: [0] is the player's car, [1..3] follow the nearest cars. Each runs the V8 model on the audio
    // thread (AudioWorklet); browsers without worklets run the same code in a ScriptProcessor.
    const makeVoice = i => {
      let node, post;
      if (AUD.wk) { node = new AudioWorkletNode(ctx, 'v8-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { seed: i * 7 + 3 } }); post = o => node.port.postMessage(o); }
      else { const v = new V8Voice(ctx.sampleRate, i * 7 + 3); node = ctx.createScriptProcessor(1024, 0, 1); node.onaudioprocess = e => v.render(e.outputBuffer.getChannelData(0), e.outputBuffer.length); post = o => v.set(o); }
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 16000; lp.Q.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0; const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      node.connect(lp); (pan ? lp.connect(pan) : lp).connect(g); g.connect(eg);
      return { node, post, lp, g, pan, st: {}, car: null, d: null, vr: 0 };
    };
    const startVoices = () => { if (AUD.voices.length) return; for (let i = 0; i < 4; i++) AUD.voices.push(makeVoice(i)); };
    const src = V8Voice.toString() + `
class V8Proc extends AudioWorkletProcessor {
  constructor(o) { super(); this.v = new V8Voice(sampleRate, (o.processorOptions || {}).seed || 1); this.port.onmessage = e => this.v.set(e.data); }
  process(inp, out) { const c = out[0] && out[0][0]; if (c) this.v.render(c, c.length); return true; }
}
registerProcessor('v8-engine', V8Proc);`;
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
      ctx.audioWorklet.addModule(url).then(() => { AUD.wk = true; startVoices(); }, e => { console.warn('AudioWorklet unavailable, engine runs on the main thread', e); startVoices(); });
    } else startVoices();
    document.addEventListener('visibilitychange', () => { if (!AUD.ctx) return; if (document.hidden) AUD.ctx.suspend(); else if (STATE.mode === 'session') AUD.ctx.resume(); });
    // If the game stops drawing frames (window covered, debugger, long hitch) the sound must not drone on at the last revs.
    setInterval(() => { if (!AUD.lastNow || performance.now() / 1000 - AUD.lastNow < 0.4) return; const t = ctx.currentTime; for (const g of [AUD.eg, AUD.kg, AUD.tyre, AUD.wind, AUD.kerb, AUD.crowd]) if (g) g.gain.setTargetAtTime(0, t, 0.05); }, 200);
  } catch (e) { console.warn('audio unavailable', e); }
}
function playFx(buf, gain, rate = 1, when = 0) {
  if (!AUD.fx || !buf) return; const ctx = AUD.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
  (AUD.fxLog || (AUD.fxLog = [])).push([+ctx.currentTime.toFixed(2), +buf.duration.toFixed(2), +gain.toFixed(2)]); if (AUD.fxLog.length > 60) AUD.fxLog.shift();
  s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(AUD.fx); s.start(ctx.currentTime + Math.max(0, when)); s.onended = () => { s.disconnect(); g.disconnect(); };
}
function beep(f, dur, vol = 0.08) { if (!AUD.ctx) return; const o = AUD.ctx.createOscillator(), g = AUD.ctx.createGain(); o.frequency.value = f; g.gain.value = vol; o.connect(g).connect(AUD.master); o.start(); o.stop(AUD.ctx.currentTime + dur); }
function updateAudio(W) {
  if (!AUD.eg || !W || !W.player) return;
  const P = W.player, t = AUD.ctx.currentTime, k = 0.035, silent = STATE.paused || P.retired || STATE.mode !== 'session';
  const now = performance.now() / 1000, dtA = Math.min(0.1, Math.max(1 / 240, now - (AUD.lastNow || now))); AUD.lastNow = now;
  AUD.eg.gain.setTargetAtTime(silent ? 0 : COMM.speaking ? 0.6 : 1, t, 0.12);           // dip the engines under the commentator
  const view = R3.views[0], cam = view && view.cam, onb = !!view && ONBOARD_CAMS.includes(view.mode), V = AUD.voices;
  const sp = P.spec || {}, S = W.session || {}, gridRev = S.type === 'race' && (S.state === 'grid' || S.state === 'lights');
  if (V[0]) {
    const thr = P.ctl ? P.ctl.thr : 0, rpm = P.rpm || sp.idle;
    const o = v8Drive(V[0].st, rpm, thr, P.gear, sp.revLimit || 12900); if (P.pitState && P.pitLim && P.v > W.T.pit.limit - 1 && thr > 0.3) o.lim = true; o.vol = silent ? 0 : 1; o.tone = onb ? 1 : 0;
    V[0].post(o);
    const dc = cam ? Math.hypot(cam.position.x - P.pose.x, cam.position.z + P.pose.y) : 6;          // TV / heli cams hear it from afar
    V[0].g.gain.setTargetAtTime(2.0 * Math.min(1, 18 / (dc + 8)), t, 0.08);
  }
  AUD.kw.frequency.setTargetAtTime(500 + P.v * 48, t, k); AUD.kg.gain.setTargetAtTime(silent ? 0 : 0.010 * (P.deployW || 0) / 350e3 + 0.006 * Math.min(1, (P.harvestW || 0) / 300e3), t, k);
  const slip = P.sl ? Math.max(P.sl[0], P.sl[1], P.sl[2], P.sl[3]) : 0, lock = P.kap && P.ctl && P.ctl.brk > 0.3 ? -Math.min(P.kap[0], P.kap[1], P.kap[2], P.kap[3]) : 0;
  // tyres: a scrub that rises in pitch as they slide further past the limit, and a screech when a wheel locks under braking
  const scr = clamp((slip - 0.9) * 0.2, 0, 0.1), lk = clamp((lock - 0.12) * 0.6, 0, 0.12);
  AUD.tyre.gain.setTargetAtTime(silent || P.v < 5 || (P.pitState && !P.pitFree) ? 0 : Math.max(scr, lk), t, 0.03);
  if (AUD.tyreF) AUD.tyreF.frequency.setTargetAtTime(lk > scr ? 1450 + 250 * Math.sin(now * 23) : 950 + 420 * clamp(slip - 1, 0, 1), t, 0.04);
  if (!silent) {
    const imp = P.impact || 0;                                                  // crash: on the rising edge of a new impact
    if (imp > (AUD.lastImp || 0) + 0.06 && imp > 0.1 && now - (AUD.crashT || 0) > 0.25) { AUD.crashT = now; playFx(AUD.sfx.crash[Math.floor(Math.random() * 3)], 0.25 + 0.95 * imp, 0.88 + Math.random() * 0.24); }
    AUD.lastImp = imp;
    if (P.gear > 0 && AUD.lastGear > 0 && P.gear !== AUD.lastGear && !P.pitState) playFx(AUD.sfx.shift, onb ? 0.16 : 0.07, P.gear > AUD.lastGear ? 1 : 0.85);
    if (P.pitState === 2 && AUD.lastPit !== 2) {                               // wheel guns: four off, then four on before the release
      const work = P.pitTimer || 2.4, g = onb ? 0.32 : 0.45;
      for (const [k, o] of [0.05, 0.11, 0.16, 0.23].entries()) { playFx(AUD.sfx.gun, g * (0.8 + 0.2 * (k % 2)), 0.95 + 0.1 * Math.random(), o); if (work > 1.6) playFx(AUD.sfx.gun, g * (0.8 + 0.2 * (k % 2)), 0.95 + 0.1 * Math.random(), work - 0.75 + o * 0.8); }
    }
  }
  AUD.lastGear = P.gear; AUD.lastPit = P.pitState;
  AUD.wind.gain.setTargetAtTime(silent ? 0 : Math.min(0.11, (P.v / 95) ** 2 * 0.09), t, 0.1);
  const kerbAmt = silent || !P.kerb || P.v < 3 ? 0 : Math.min(1, P.kerb / 2) * Math.min(1, P.v / 25);
  AUD.kerb.gain.setTargetAtTime(0.18 * kerbAmt, t, 0.02);
  if (AUD.kOsc) { AUD.kOsc.frequency.setTargetAtTime(clamp(P.v / 0.9, 6, 140), t, 0.02); AUD.kG.gain.setTargetAtTime(0.16 * kerbAmt, t, 0.02); }
  AUD.crowd.gain.setTargetAtTime(silent ? 0 : 0.012, t, 0.5);
  if (V.length < 2) return;
  // Nearby cars: the closest three to the camera each get an engine, panned by bearing, quieter and duller with
  // distance (and through the helmet onboard), and Doppler-shifted by how fast they close or pull away.
  const lx = cam ? cam.position.x : P.pose.x, ly = cam ? -cam.position.z : P.pose.y;
  let fx = Math.cos(P.pose.yaw), fy = Math.sin(P.pose.yaw);
  if (cam) { cam.getWorldDirection(_aDir); const l = Math.hypot(_aDir.x, _aDir.z); if (l > 1e-3) { fx = _aDir.x / l; fy = -_aDir.z / l; } }
  const near = [];
  if (!silent) for (const c of W.cars) { if (c === P || c.retired || c.hidden) continue; const d = Math.hypot(c.pose.x - lx, c.pose.y - ly); if (d < 170) near.push([d, c]); }
  near.sort((a, b) => a[0] - b[0]); const pick = near.slice(0, V.length - 1).map(e => e[1]), free = [];
  for (let i = 1; i < V.length; i++) if (!V[i].car || !pick.includes(V[i].car)) { V[i].car = null; free.push(V[i]); }
  for (const c of pick) if (!V.some(v => v.car === c)) { const v = free.shift(); if (v) { v.car = c; v.st = {}; v.d = null; v.vr = 0; v.post({ seed: (c.idx || 0) + 11, snap: true }); } }
  for (let i = 1; i < V.length; i++) {
    const v = V[i], c = v.car;
    if (!c) { v.post({ vol: 0 }); v.g.gain.setTargetAtTime(0, t, 0.08); continue; }
    const dx = c.pose.x - lx, dy = c.pose.y - ly, d = Math.max(1, Math.hypot(dx, dy)), csp = c.spec || sp;
    if (v.d != null) v.vr += ((d - v.d) / dtA - v.vr) * 0.35; v.d = d;
    const dop = 343 / (343 + clamp(v.vr, -90, 90));
    let thr = c.ai ? (c.thr ?? 0.6) : (c.ctl ? c.ctl.thr : 0.6), o;
    if (gridRev && c.v < 1) { thr = 0.32; o = { rpm: (7300 + 700 * Math.sin(now * 2.3 + (c.idx || 0) * 1.7)) * V8_RPM, load: thr }; }  // revving on the grid
    else if (c.pitState) o = { rpm: (c.v < 1 ? csp.idle : 6500 + c.v * 40) * V8_RPM, load: c.v < 1 ? 0 : 0.25 };
    else if (c.ai) o = { rpm: v8AiRpm(v.st, c.v, thr, csp) * V8_RPM, load: thr };
    else o = v8Drive(v.st, c.rpm || 9000, thr, c.gear, csp.revLimit || 12900);
    o.rpm *= dop; o.vol = 1; o.tone = 0; v.post(o);
    v.g.gain.setTargetAtTime(1.6 * Math.min(1, 7 / d) * clamp((170 - d) / 40, 0, 1), t, 0.06);
    v.lp.frequency.setTargetAtTime((onb ? 2800 : 15000) * clamp(1 - d / 420, 0.3, 1), t, 0.1);
    if (v.pan) v.pan.pan.setTargetAtTime(clamp((dx * fy - dy * fx) / d, -0.9, 0.9), t, 0.05);
  }
}

// =====================================================================================
// 10. HUD — per-player panels (full or compact for split-screen) + shared tower/map/lights
// =====================================================================================
const $ = id => document.getElementById(id);
// HUD elements are written many times a second; skipping writes that would not change anything avoids
// re-running style, layout and paint for the whole overlay every frame.
const _TC = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'), _CN = Object.getOwnPropertyDescriptor(Element.prototype, 'className'), _IH = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
function lazyDom(el) {
  if (!el || el.__lazy) return el; el.__lazy = true;
  Object.defineProperty(el, 'textContent', { configurable: true, get() { return _TC.get.call(this); }, set(v) { v = v == null ? '' : String(v); this.__ih = null; if (_TC.get.call(this) !== v) _TC.set.call(this, v); } });
  Object.defineProperty(el, 'className', { configurable: true, get() { return _CN.get.call(this); }, set(v) { v = String(v); if (_CN.get.call(this) !== v) _CN.set.call(this, v); } });
  Object.defineProperty(el, 'innerHTML', { configurable: true, get() { return _IH.get.call(this); }, set(v) { v = String(v); if (this.__ih !== v) { this.__ih = v; _IH.set.call(this, v); } } });
  return el;
}
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const tyreCol = (T, c) => { const lo = c.opt - c.win, hi = c.opt + c.win; return T < lo - 20 ? '#3d8bff' : T < lo ? '#78c8ff' : T <= hi ? '#31d67b' : T <= hi + 15 ? '#ffae2e' : '#ff3d3d'; };
// HUD_COLOURS_BEGIN
// Colour states for HUD readouts that sit on a threshold. Each is smoothed or held so it can't flash between colours:
// the energy-flow arrow follows net battery power averaged over ~0.25 s, with a +-12 kW dead zone and a 0.25 s hold;
// the ERS ring turns red below 15 % charge and back above 17 %; the live delta keeps its colour inside +-0.03 s.
function hudColours(st, W, P, best, now) {
  const dt = Math.min(0.1, Math.max(0, now - (st.t ?? now))); st.t = now;
  const net = (P.deployW || 0) - (P.harvestW || 0);
  st.net = st.net === undefined ? net : st.net + (net - st.net) * (1 - Math.exp(-dt / 0.25));
  const want = st.net > 12e3 ? 'dep' : st.net < -12e3 ? 'harv' : '';
  if (st.flow === undefined) st.flow = want;
  if (want !== st.flow) { st.flowT = (st.flowT || 0) + dt; if (st.flowT >= 0.25) { st.flow = want; st.flowT = 0; } } else st.flowT = 0;
  const cap = REGS.esCapacityMJ * 1e6, f = P.soc / cap;
  st.low = st.low ? f < 0.17 : f < 0.15;
  const cmp = COMPOUNDS[P.compound];
  st.wing = P.aeroBlend > 0.6 ? true : P.aeroBlend < 0.4 ? false : !!st.wing;              // wing tag: STRAIGHT above 60 % open, CORNER below 40 %
  return { wing: st.wing, flow: st.flow, flowKW: Math.abs(st.net) / 1000, ers: P.otActive ? 'ot' : st.low ? 'low' : 'ok', tyre: [0, 1, 2, 3].map(i => tyreCol(P.tyreT[i], cmp)),
    delta: d => { if (st.dl === undefined || Math.abs(d) > 0.03) st.dl = d < 0 ? 'neg' : 'late'; return st.dl; } };
}
// Reference-lap time at distance s. The trace holds, for each 10 m bucket, the lap time on leaving it; reading a
// bucket raw makes the delta jump by the bucket's duration at every boundary, so interpolate across the bucket.
function deltaRef(best, s) {
  const u = s / 10, k = Math.floor(u), b = best[k]; if (!(b > 0)) return 0;
  const a = k > 0 ? best[k - 1] : 0; return a > 0 || k === 0 ? a + (b - a) * (u - k) : b;
}
// HUD_COLOURS_END
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
class PlayerHUD {
  constructor(p, rect, compact) {
    this.p = p; this.msgs = []; this.t = 0; this.trace = null; this.best = null; this.secState = ['', '', '']; this.secTimes = [0, 0, 0];
    const r = this.root = el('div', 'phud' + (compact ? ' compact' : ''));
    Object.assign(r.style, { left: rect[0] * 100 + '%', top: (1 - rect[1] - rect[3]) * 100 + '%', width: rect[2] * 100 + '%', height: rect[3] * 100 + '%' });
    r.innerHTML = `
      <div class="pos-card"><div class="pos"><span class="pn">--</span><small class="pt">/22</small></div><div class="lapc">LAP <b class="lap">1</b><span class="laps">/--</span></div></div>
      <div class="time-card"><div class="tc-head"><span class="sess">RACE</span><span class="pen"></span><span class="valid"></span></div><div class="cur num">0:00.000</div><div class="delta num"></div>
        <div class="tl num"><span>LAST <b class="last">--</b></span><span>BEST <b class="best">--</b></span></div><div class="secs"><i></i><i></i><i></i></div></div>
      <div class="battle"><div class="ahead"><small>AHEAD</small><b class="num">--</b><span class="acode"></span></div><div class="behind"><small>BEHIND</small><b class="num">--</b><span class="bcode"></span></div></div>
      <div class="msgs"></div>
      <div class="pitcall hidden"></div>
      <div class="pitboard hidden"><div class="pb-h">PIT STOP PLAN<small>${compact && p === 1 ? "' tyre · ; wing" : 'P tyre · O wing'}</small></div><div class="pb-t"></div><div class="pb-w"></div><div class="pb-s"></div></div>
      <div class="flagp hidden"><i></i><b></b></div>
      <div class="coach hidden"><small class="ck">BRAKING GUIDE</small><b class="cw">FLAT OUT</b><span class="ct"><small class="ctl">NEXT CORNER</small><b class="cs num">--</b></span></div>
      <div class="cluster">
        <svg class="dial" viewBox="0 0 200 200"><circle class="trk" cx="100" cy="100" r="86"/><circle class="rpm" cx="100" cy="100" r="86"/><circle class="ers-trk" cx="100" cy="100" r="72"/><circle class="ers" cx="100" cy="100" r="72"/></svg>
        <div class="dial-in"><div class="gear num">N</div><div class="spd num">0</div><div class="u">KM/H</div></div>
        <div class="leds">${'<i></i>'.repeat(15)}</div>
        <div class="tags"><span class="t aero">CORNER</span><span class="t ot">OVERTAKE</span></div>
        <div class="ers-info"><b class="ersmode">BALANCED</b><span class="erstxt num">4.00 MJ</span><span class="flow">—</span></div>
      </div>
      <div class="status">
        <div class="car"><div class="ty ty0"></div><div class="ty ty1"></div><div class="ty ty2"></div><div class="ty ty3"></div><div class="cmp">M</div><div class="chassis"></div></div>
        <div class="kv"><span>FUEL</span><b class="fuel num">--</b></div><div class="kv"><span class="fdl">TO FINISH</span><b class="fdelta num">--</b></div>
        <div class="kv"><span>BRAKES</span><b class="brk num">--</b></div><div class="kv"><span>BIAS</span><b class="bbv num">--</b></div><div class="kv"><span>AIDS</span><b class="aids">--</b></div>
      </div>`;
    $('hud').appendChild(r);
    const q = s => r.querySelector(s);
    this.e = { pn: q('.pn'), pt: q('.pt'), lap: q('.lap'), laps: q('.laps'), sess: q('.sess'), valid: q('.valid'), cur: q('.cur'), delta: q('.delta'), last: q('.last'), best: q('.best'), secs: [...r.querySelectorAll('.secs i')],
      pen: q('.tc-head .pen'), ahead: q('.ahead b'), behind: q('.behind b'), acode: q('.acode'), bcode: q('.bcode'), battle: q('.battle'), msgs: q('.msgs'), pit: q('.pitcall'), pb: q('.pitboard'), pbt: q('.pb-t'), pbw: q('.pb-w'), pbs: q('.pb-s'),
      gear: q('.gear'), spd: q('.spd'), rpm: q('.rpm'), ers: q('.ers'), leds: [...r.querySelectorAll('.leds i')], aero: q('.aero'), ot: q('.ot'), ersmode: q('.ersmode'), erstxt: q('.erstxt'), flow: q('.flow'),
      coach: q('.coach'), cw: q('.cw'), cs: q('.cs'), ck: q('.ck'), ctl: q('.ctl'), chassis: q('.chassis'), flagp: q('.flagp'), flagt: q('.flagp b'), bbv: q('.bbv'),
      ty: [0, 1, 2, 3].map(i => q('.ty' + i)), cmp: q('.cmp'), fuel: q('.fuel'), fdelta: q('.fdelta'), fdl: q('.fdl'), brk: q('.brk'), aids: q('.aids') };
    for (const v of Object.values(this.e)) (Array.isArray(v) ? v : [v]).forEach(lazyDom);
    this.pbT = 0;
    this.e.pb.onclick = ev => {                                  // the pit board is clickable too
      const W = STATE.W, P = W && W.players[this.p], t = ev.target.closest('[data-pc],[data-pw]'); if (!P || !t || P.pitState >= 2) return;
      this.pbT = 5;
      if (t.dataset.pw) { toggleWing(this.p); return; }
      const c = t.dataset.pc;
      if (P.pitState === 1) P.pitRequest = P.nextCompound = c; else P.pitRequest = P.pitRequest === c ? null : c;
    };
    const C = 2 * Math.PI * 86, C2 = 2 * Math.PI * 72; this.C = C; this.C2 = C2;
    this.e.rpm.style.strokeDasharray = `0 ${C}`; this.e.ers.style.strokeDasharray = `0 ${C2}`;
  }
  destroy() { this.root.remove(); }
  // Braking coach: next corner's target speed from the racing-line profile, and whether to brake / lift / push now.
  updateCoach(W, P, A) {
    const e = this.e, prof = W.profile && W.profile.v, T = W.T, S = W.session;
    const show = (cls, k, w, l, v) => { e.coach.className = 'coach ' + cls; e.ck.textContent = k; e.cw.textContent = w; e.ctl.textContent = l; e.cs.textContent = v; };
    if (P.retired || P.finished) { e.coach.classList.add('hidden'); this.coachSt = undefined; return; }
    if (P.pitState && !(W.autopilot && P === W.players[0] || P.autopilot)) {   // driving the pit lane yourself: the limiter and the speed against the limit
      const lim = Math.round(T.pit.limit * 3.6), kph = Math.round(P.v * 3.6), rel = fwdDist(T, T.pit.sEntry, P.s);
      if (rel > T.pit.len - T.pit.rampOut) { show('vsc', 'PIT EXIT', 'GO', 'NO LIMIT', kph); return; }
      const to = P.boxRel - rel, side = T.pit.laneOff + 3.4 - P.d * T.pit.sign;                    // your own box: how far, and which way to steer
      if (P.pitState === 1 && to < 70 && to > -12) { show(P.v * 3.6 > lim + 0.5 ? 'vsc brake' : 'vsc', 'YOUR BOX', to < -2.6 ? `BACK UP ${Math.round(-to)} m` : `STOP IN ${Math.max(0, Math.round(to))} m`, Math.abs(side) < 1.9 ? 'ON LINE' : side * T.pit.sign > 0 ? '◄ STEER LEFT' : 'STEER RIGHT ►', kph); return; }
      const zone = rel < T.pit.rampIn ? 'LIMIT LINE ' + Math.max(0, Math.round(T.pit.rampIn - rel)) + ' m' : P.pitState === 2 ? 'IN THE BOX' : 'LIMIT ' + lim + ' km/h';
      show(P.v * 3.6 > lim + 0.5 ? 'vsc brake' : 'vsc', 'PIT LANE', P.pitLim ? 'LIMITER ON' : 'LIMITER OFF · ' + limKey(this.p), zone, kph); return;
    }
    if (S.type === 'race' && S.state === 'formation' && !P.pitState) {   // formation lap: where the grid slot is
      const toSlot = fwdDist(T, P.s, P.formSlotS), near = (P.formDist || 0) > T.L * 0.55;
      show('vsc form', 'FORMATION LAP', P.formParked ? 'ON GRID' : 'NO OVERTAKING', near ? 'GRID SLOT P' + P.gridPos : 'YOUR SLOT', near && !P.formParked ? Math.round(toSlot) + ' m' : 'P' + P.gridPos); return;
    }
    if (S.type === 'race' && S.state === 'red' && !P.pitState) {      // red flag: slow down, back to the pits
      const ref = vscSpeed(W, trackIdx(T, P.s)) * 0.8, over = P.v > ref * 1.1 + 2;
      show('red' + (over ? ' brake' : ''), 'RED FLAG', over ? 'SLOW DOWN' : 'RED FLAG', 'MAX SPEED', Math.round(ref * 3.6)); return;
    }
    if (W.sc && W.sc.state !== 'gone' && !P.pitState) {   // Safety Car: hold position, keep the queue tight
      const i = trackIdx(T, P.s), ref = (prof ? prof[i] : P.v) * 0.78;
      show('vsc', 'SAFETY CAR', P.scOwed ? 'GIVE BACK' : 'NO OVERTAKING', 'MAX SPEED', Math.round(ref * 3.6)); return;
    }
    if (W.vsc && !P.pitState) {                  // VSC: stay above the minimum time (positive delta), as on a real steering wheel
      const ref = vscSpeed(W, trackIdx(T, P.s)), dl = P.vscDelta ?? 1, over = dl < 0;
      show('vsc' + (over ? ' brake' : ''), 'VIRTUAL SC', over ? 'SLOW DOWN' : 'VSC', 'DELTA · ' + Math.round(ref * 3.6) + ' km/h', (dl >= 0 ? '+' : '') + dl.toFixed(1)); return;
    }
    if (P.owed && !P.pitState) {                                        // told to give a place back
      show('lift', 'STEWARDS', 'GIVE BACK', 'LET BY ' + P.owed.code, Math.max(0, 10 - (W.time - P.owed.t)).toFixed(0) + ' s'); return;
    }
    if (!A.line || !prof || P.pitState || S.state === 'grid' || S.state === 'lights' || S.state === 'preform') { e.coach.classList.add('hidden'); this.coachSt = undefined; return; }
    const i0 = trackIdx(T, P.s), v = P.v, look = Math.max(160, v * v / 50 + 90), n = Math.ceil(look / T.ds);
    let vmin = 1e9, dmin = 0, best = 'PUSH', urgency = -1e9;
    for (let k = 1; k <= n; k += 2) {
      const vp = prof[(i0 + k) % T.N], dist = k * T.ds;
      if (vp < vmin) { vmin = vp; dmin = dist; }
      const need = (v * v - vp * vp) / (2 * (24 + 0.0035 * v * v));      // aero-assisted braking estimate
      if (vp < v - 2) urgency = Math.max(urgency, need - dist);
    }
    if (urgency > -v * 0.15) best = 'BRAKE'; else if (urgency > -v * 0.6) best = 'LIFT';
    // hysteresis: a braking cue shows at once, a lift cue after 50 ms, but the panel only calms down once the calmer
    // state has held for 0.35 s, so it never flashes between colours on the edge of a threshold
    const rank = { PUSH: 0, LIFT: 1, BRAKE: 2 }, now = W.time;
    if (this.coachSt === undefined) { this.coachSt = best; this.coachUp = this.coachDown = null; }
    if (rank[best] > rank[this.coachSt]) { if (this.coachUp == null) this.coachUp = now; if (best === 'BRAKE' || now - this.coachUp >= 0.05) { this.coachSt = best; this.coachUp = null; } } else this.coachUp = null;
    if (rank[best] < rank[this.coachSt]) { if (this.coachDown == null) this.coachDown = now; if (now - this.coachDown >= 0.35) { this.coachSt = best; this.coachDown = null; } } else this.coachDown = null;
    best = this.coachSt;
    const tgt = best === 'PUSH' && vmin > v - 2 ? null : vmin;
    const corner = vmin < v * 0.9 || vmin < 70;                         // a real corner in range (not just the end of the look-ahead on a straight)
    show(best.toLowerCase(), 'BRAKING GUIDE', { PUSH: 'FLAT OUT', LIFT: 'LIFT', BRAKE: 'BRAKE' }[best], best !== 'PUSH' ? 'CORNER km/h' : corner || tgt ? 'NEXT CORNER' : 'STRAIGHT', best === 'PUSH' && !corner && !tgt ? '—' : Math.round((tgt || vmin) * 3.6));
  }
  updatePitBoard(W, P) {
    const e = this.e, S = W.session, T = W.T;
    const toEntry = fwdDist(T, P.s, T.pit.sEntry);
    const show = S.type === 'race' && !P.retired && !P.finished && (this.pbT > 0 || P.pitState === 1 || P.pitState === 2 || (P.pitRequest && !P.pitState && toEntry < 900));
    e.pb.className = show ? 'pitboard' : 'pitboard hidden'; this.root.classList.toggle('pb-open', show); if (!show) return;
    const sel = P.pitState ? P.nextCompound : P.pitRequest, wet = TRACK_WET;
    e.pbt.innerHTML = ['S', 'M', 'H', 'I', 'W'].map(c => {
      const slick = c !== 'I' && c !== 'W', note = slick && wet > 0.25 ? 'TOO WET' : !slick && wet < 0.12 ? 'WET ONLY' : '~' + Math.max(1, Math.round(pitLifeLaps(W, c))) + ' LAPS';
      return `<span class="pbc ${sel === c ? 'sel' : ''}" data-pc="${c}"><i style="--tc:${COMPOUNDS[c].color}"></i>${COMPOUNDS[c].name.toUpperCase()}<small>${note}</small></span>`;
    }).join('');
    const dmg = P.damage || 0, wing = P.pitWing != null ? P.pitWing : dmg > 0.05;
    e.pbw.innerHTML = `<span class="pbw ${wing ? 'on' : ''}" data-pw="1">FRONT WING · ${dmg > 0.01 ? Math.round(dmg * 100) + '% DAMAGE' : 'NO DAMAGE'} · <b>${wing ? 'REPLACE (+6–9 s)' : 'KEEP'}</b></span>`;
    let st;
    if (P.pitState === 2) { const pl = P.pitPlan, el = pl ? W.time - pl.t0 : 0; st = pl && el < pl.pen ? `SERVING PENALTY · ${(pl.pen - el).toFixed(1)} s` : `STATIONARY · ${Math.max(0, el - (pl ? pl.pen : 0)).toFixed(1)} s`; }
    else if (P.pitState === 1) { const to = Math.round(P.boxRel - fwdDist(T, T.pit.sEntry, P.s)); st = to < -2 ? 'PIT LANE · BOX MISSED' : `PIT LANE · BOX IN ${Math.max(0, to)} M`; }
    else if (P.pitState === 3) st = 'RELEASED';
    else st = (P.pitRequest ? `BOX THIS LAP${toEntry < 2500 ? ' · ' + Math.round(toEntry) + ' M' : ''}` : 'STAY OUT') + ` · IF YOU BOX: ~P${rejoinPos(W, P)}`;
    e.pbs.textContent = st; e.pbs.className = 'pb-s ' + (P.pitState === 2 ? 'live' : P.pitRequest || P.pitState ? 'box' : '');
  }
  msg(text, dur = 3, kind = '') {
    const m = el('div', 'm ' + kind, text); this.e.msgs.prepend(m); this.msgs.push({ el: m, t: dur });
    while (this.msgs.length > 3) this.msgs.shift().el.remove();
  }
  update(W, P, dt) {
    const S = W.session, T = W.T, e = this.e, A = P.inputIdx === 1 ? SETTINGS.p2.assists : SETTINGS.assists;
    for (let i = this.msgs.length - 1; i >= 0; i--) { const m = this.msgs[i]; m.t -= dt; if (m.t < 0.5) m.el.style.opacity = Math.max(0, m.t / 0.5); if (m.t <= 0) { m.el.remove(); this.msgs.splice(i, 1); } }
    if (P.timing && !P.pitState && this.trace) { const b = Math.floor(P.s / 10); if (b < this.trace.length) this.trace[b] = W.time - P.lapStart; }
    const V = R3.views[this.p]; this.root.classList.toggle('cock', !STATE.split && V && V.mode === 3 && V.car === P);
    e.gear.textContent = P.pitState === 2 ? 'N' : P.gear === -1 ? 'R' : P.gear === 0 ? 'N' : P.gear;
    e.spd.textContent = Math.round(P.v * 3.6);
    const rf = clamp((P.rpm - 4000) / (P.spec.revLimit - 4000), 0, 1);
    const rq = Math.round(rf * 200); if (rq !== this.rq) { this.rq = rq; e.rpm.style.strokeDasharray = `${rq / 200 * this.C * 0.75} ${this.C}`; }
    const lf = clamp((P.rpm - 9200) / (P.spec.upshift - 9200), 0, 1);
    if (this.ledN === undefined || Math.abs(lf * 15 - this.ledN) > 0.8) this.ledN = Math.round(lf * 15);   // a lit LED holds through rev jitter
    const on = this.ledN;
    const limOn = P.pitState && P.pitLim && P.v > T.pit.limit - 1, blink = W.time % 0.3 < 0.15;   // on the limiter: every LED flashes, as on the real wheel
    e.leds.forEach((l, i) => l.className = limOn ? (blink ? 'b' : '') : i < on ? (i < 5 ? 'g' : i < 10 ? 'r' : 'b') : '');
    this.updateCoach(W, P, A);
    if (this.prevPit === 2 && P.pitState !== 2 && P.pitPlan) hudMsg(this.p, `PIT STOP ${P.pitPlan.work.toFixed(2)} s${P.pitPlan.pen ? ` (+${P.pitPlan.pen} s penalty)` : ''}${P.pitPlan.wing ? ' · NEW FRONT WING' : ''}`, 3.5, 'good');
    this.prevPit = P.pitState; this.pbT = Math.max(0, this.pbT - dt);
    this.t += dt; if (this.t < 0.08) return; this.t = 0;
    this.updatePitBoard(W, P);
    const cap = REGS.esCapacityMJ * 1e6;
    const HC = hudColours(this.hc || (this.hc = {}), W, P, this.best, W.time); this.HC = HC;
    e.ers.style.strokeDasharray = `${(P.soc / cap) * this.C2 * 0.75} ${this.C2}`; e.ers.style.stroke = HC.ers === 'ot' ? '#b65cff' : HC.ers === 'low' ? '#ff3d3d' : '#ffd23f';
    e.ersmode.textContent = ERS_MODES[P.ersMode].name; e.erstxt.textContent = (P.soc / 1e6).toFixed(2) + ' MJ';
    e.flow.textContent = HC.flow === 'dep' ? `▲ ${Math.round(HC.flowKW / 10) * 10} kW` : HC.flow === 'harv' ? `▼ ${Math.round(HC.flowKW / 10) * 10} kW` : '—';
    e.flow.className = 'flow ' + HC.flow;
    const zone = T.aero[trackIdx(T, P.s)] === 1;
    e.aero.textContent = HC.wing ? 'STRAIGHT' : zone ? 'ZONE' : 'CORNER'; e.aero.className = 't aero ' + (HC.wing ? 'on' : zone ? 'zone' : '');
    e.ot.textContent = P.otActive ? 'OVERTAKE ON' : 'OVERTAKE'; e.ot.className = 't ot ' + (P.otActive ? 'on' : P.otArmed ? 'armed' : '');
    const cmp = COMPOUNDS[P.compound];
    for (let i = 0; i < 4; i++) { const fl = P.flat && P.flat[i]; e.ty[i].style.background = fl ? '#111' : tyreCol(P.tyreT[i], cmp); e.ty[i].innerHTML = fl ? '<b style="color:#ff4040">FLAT</b><small>PUNCTURE</small>' : `<b>${Math.round(P.tyreT[i])}°</b><small>${Math.round((1 - P.tyreW[i]) * 100)}%</small>`; }
    e.chassis.style.background = P.damage > 0.05 ? `linear-gradient(180deg, rgba(255,${Math.round(200 - 160 * P.damage)},40,.85) 0 22%, rgba(255,255,255,.1) 22%)` : '';
    e.cmp.textContent = cmp.id; e.cmp.style.borderColor = cmp.color; e.cmp.style.color = cmp.color;
    e.fuel.textContent = P.fuel.toFixed(1) + ' kg';
    if (S.type === 'race') { const need = (S.laps - Math.max(0, P.lap) - P.s / T.L) * W.fuelPerLap, d = (P.fuel - need) / W.fuelPerLap; e.fdelta.textContent = (d >= 0 ? '+' : '') + d.toFixed(2) + ' laps'; e.fdelta.className = 'fdelta num ' + (d < 0 ? 'neg' : 'posv'); e.fdl.textContent = 'TO FINISH'; }
    else { e.fdelta.textContent = (P.fuel / W.fuelPerLap).toFixed(1) + ' laps'; e.fdl.textContent = 'RANGE'; }
    e.bbv.textContent = ((P.bb ?? P.spec.brakeBias) * 100).toFixed(1) + '%';
    {
      const f = P.flagState || '', txt = { yellow: 'YELLOW FLAG · no overtaking', blue: 'BLUE FLAG · let the leader by', vsc: 'VIRTUAL SAFETY CAR · keep a positive delta', sc: W.sc && W.sc.state === 'in' ? 'SAFETY CAR IN THIS LAP' : 'SAFETY CAR · no overtaking',
        bo: 'BLACK & ORANGE · box for repairs', red: 'RED FLAG · race suspended', form: 'FORMATION LAP · no overtaking' }[f];
      e.flagp.className = 'flagp ' + (txt ? (f === 'sc' ? 'vsc' : f) : 'hidden'); if (txt) e.flagt.textContent = txt;
    }
    e.brk.textContent = Math.round((P.brakeT[0] + P.brakeT[1]) / 2) + ' / ' + Math.round((P.brakeT[2] + P.brakeT[3]) / 2) + '°';
    e.aids.textContent = [A.tc ? 'TC' + A.tc : '', A.abs ? 'ABS' : '', A.steer ? 'STR' : ''].filter(Boolean).join(' ') || 'NONE';
    // position / laps
    const tot = S.type === 'race' ? W.cars.length : S.type === 'quali' ? W.entries.length : W.players.length;
    e.pn.textContent = P.pos ? P.pos : '--'; e.pt.textContent = '/' + tot;
    const qk = S.type === 'quali' && W.qk;
    e.lap.textContent = S.type === 'race' ? clamp(P.lap + 1, 1, S.laps) : qk ? clamp(P.lap - Math.min(qk.part, 2) * QK_LAPS, 0, QK_LAPS) : Math.max(0, P.lap); e.laps.textContent = S.type === 'race' ? '/' + S.laps : S.type === 'quali' ? '/' + (qk ? QK_LAPS : S.maxLaps) : '';
    e.sess.textContent = S.type === 'race' ? (W.flag ? 'FINAL LAP · FLAG' : 'RACE') : qk ? (W.cfg.sprintQ ? 'SPRINT QUALI · ' : 'QUALIFYING · ') + (qk.out[P.entry.idx] != null ? 'OUT' : qkName(W, qk.part)) : S.type === 'quali' ? 'QUALIFYING' : 'TIME TRIAL';
    e.cur.textContent = P.pitState ? (P.pitState === 2 ? `STOP ${Math.max(0, P.pitTimer).toFixed(1)}` : 'PIT LANE') : S.type === 'race' && S.state === 'red' ? 'RED FLAG' : P.timing ? fmtTime(W.time - P.lapStart) : (S.type === 'race' && S.state !== 'race' ? ({ formation: 'FORMATION LAP', preform: 'GRID', red: 'RED FLAG' }[S.state] || 'GRID') : 'OUT LAP');
    e.valid.textContent = P.lapValid ? '' : 'INVALID'; e.cur.classList.toggle('inv', !P.lapValid);
    if (S.type === 'race' && P.penalty > 0) { e.pen.textContent = `+${P.penalty}s PEN`; e.pen.className = 'pen on'; }
    else if (S.type === 'race' && P.tlWarn > 0) { e.pen.textContent = `TRACK LIMITS ${Math.min(P.tlWarn, REGS.trackLimitWarnings)}/${REGS.trackLimitWarnings}`; e.pen.className = 'pen warnc'; }
    else { e.pen.textContent = ''; e.pen.className = 'pen'; }
    if (this.best && P.timing && !P.pitState) { const ref = deltaRef(this.best, P.s); if (ref > 0) { const d = (W.time - P.lapStart) - ref; e.delta.textContent = fmtGap(d); e.delta.className = 'delta num ' + (this.HC ? this.HC.delta(d) : d < 0 ? 'neg' : 'late'); } }
    else e.delta.textContent = '';
    e.last.textContent = P.lastLap ? fmtTime(P.lastLap) : '--'; e.best.textContent = isFinite(P.bestLap) ? fmtTime(P.bestLap) : '--';
    e.secs.forEach((s, k) => { s.className = this.secState[k] || ''; s.textContent = this.secTimes[k] ? this.secTimes[k].toFixed(3) : 'S' + (k + 1); });
    if (S.type === 'race' && W.order) {
      const k = W.order.indexOf(P), ah = W.order[k - 1], bh = W.order[k + 1];
      e.battle.classList.remove('hidden');
      e.ahead.textContent = ah ? (isFinite(P.interval) ? '+' + P.interval.toFixed(1) : '--') : 'LEAD'; e.acode.textContent = ah ? ah.driver.code : ''; e.acode.style.borderColor = ah ? ah.team.c1 : 'transparent';
      e.behind.textContent = bh ? (isFinite(bh.interval) ? '-' + bh.interval.toFixed(1) : '--') : ''; e.bcode.textContent = bh ? bh.driver.code : ''; e.bcode.style.borderColor = bh ? bh.team.c1 : 'transparent';
    } else e.battle.classList.add('hidden');
    if (P.pitState) { e.pit.classList.remove('hidden'); e.pit.textContent = fwdDist(T, T.pit.sEntry, P.s) > T.pit.len - T.pit.rampOut ? 'PIT EXIT' : P.pitState === 2 ? `PIT STOP · ${COMPOUNDS[P.nextCompound].name.toUpperCase()}` : P.pitFree && !P.pitLim ? `PIT LANE · LIMIT ${T.pit.limitKph} KM/H · PRESS ${limKey(this.p)} FOR THE LIMITER` : `PIT LIMITER · ${T.pit.limitKph} KM/H`; }
    else if (P.pitRequest) { e.pit.classList.remove('hidden'); e.pit.textContent = `BOX THIS LAP · ${COMPOUNDS[P.pitRequest].name.toUpperCase()}`; }
    else e.pit.classList.add('hidden');
  }
}
const HUD = { players: [], tt: 0, mm: null, mctx: null };
function hudMsg(p, text, dur = 3, kind) { const h = HUD.players[p] || HUD.players[0]; if (h) h.msg(text, dur, kind); }
function hudBanner(text, kind = '', dur = 3.5) {
  const b = $('banner'); b.className = 'banner show ' + kind; b.innerHTML = text; clearTimeout(HUD.bt); HUD.bt = setTimeout(() => b.className = 'banner', dur * 1000);
}
// ---------------- broadcast commentary, voice spotter and proximity radar ----------------
// Commentary: a lead commentator calls the race (start, overtakes, pit stops, fastest laps, Safety Car, failures, the final
// lap and the result) with captions, spoken through the browser's speech synthesis when available. Spotter: short
// "car left / car right / clear" calls while a car is alongside you. Both can be switched off (Settings, pause menu, K).
const COMM = { q: [], speaking: false, last: -1e9, voice: undefined, capT: 0, st: null, spot: 0, spotT: 0, spotSince: 0, radarT: 0 };
const _last = n => { const w = n.split(' ').slice(-1)[0]; return /[a-z]/i.test(w) ? w : n; };   // surname ("Player 2" has none)
const _cname = c => !c ? '' : c.local ? (c.driver && c.driver.name && c.driver.name !== 'Player' ? _last(c.driver.name) : 'you') : (c.driver && c.driver.name ? _last(c.driver.name) : c.driver.code);
const _pick = a => a[Math.floor(Math.random() * a.length)];
const _ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
function commVoice() {
  if (COMM.voice !== undefined || !('speechSynthesis' in window)) return COMM.voice || null;
  const vs = speechSynthesis.getVoices(); if (!vs.length) return null;
  COMM.voice = vs.find(v => /en-GB/i.test(v.lang) && /male|daniel|george|ryan|arthur|thomas/i.test(v.name)) || vs.find(v => /en-GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  return COMM.voice;
}
function commSay(text, pri = 1) {                                  // queue a line; the queue never builds up a backlog of stale news
  if (SETTINGS.commentary === false || !text) return;
  if (COMM.q.some(x => x.text === text)) return;
  COMM.q.push({ text, pri, t: performance.now() });
  (COMM.log || (COMM.log = [])).push(text); if (COMM.log.length > 60) COMM.log.shift();
  COMM.q.sort((a, b) => b.pri - a.pri || a.t - b.t);
  if (COMM.q.length > 3) COMM.q.length = 3;
}
function commSpeak(text, rate, onend) {
  const vol = SETTINGS.volume ?? 0.55;
  if (!('speechSynthesis' in window) || vol <= 0) { setTimeout(onend, 900 + text.split(' ').length * 330); return; }
  const u = new SpeechSynthesisUtterance(text.replace(/<[^>]+>/g, ''));
  const v = commVoice(); if (v) u.voice = v; u.lang = (v && v.lang) || 'en-GB'; u.rate = rate; u.pitch = 1; u.volume = Math.min(1, vol * 1.5);
  let done = false; const fin = () => { if (!done) { done = true; onend(); } };
  u.onend = fin; u.onerror = fin; setTimeout(fin, 1500 + text.split(' ').length * 420);  // some voices never fire onend
  try { speechSynthesis.speak(u); } catch (e) { fin(); }
}
function commCaption(text, who) {
  const el = $('comm'); if (!el) return;
  el.querySelector('b').textContent = who; el.querySelector('span').innerHTML = text; el.classList.add('show'); COMM.capT = performance.now() + 2400 + text.split(' ').length * 300;
}
function commStop() { COMM.q.length = 0; COMM.speaking = false; try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {} const el = $('comm'); if (el) el.classList.remove('show'); }
function commPump() {
  const now = performance.now(), el = $('comm');
  if (el && COMM.capT && now > COMM.capT) { el.classList.remove('show'); COMM.capT = 0; }
  if (STATE.paused || STATE.mode !== 'session' || COMM.speaking || !COMM.q.length || now - COMM.last < 700) return;
  const it = COMM.q.shift(); if (now - it.t > 9000 && it.pri < 3) return;          // old news: drop it
  COMM.speaking = true; COMM.last = now; commCaption(it.text, 'COMMENTARY');
  commSpeak(it.text, 1.07, () => { COMM.speaking = false; COMM.last = performance.now(); });
}
function commSpot(text) {                                          // spotter calls are short and jump the queue
  if (SETTINGS.spotter !== true) return;
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
  COMM.speaking = true; COMM.last = performance.now(); commCaption(text, 'SPOTTER');
  commSpeak(text, 1.25, () => { COMM.speaking = false; COMM.last = performance.now(); });
}
// messages from race control / the simulation
function commOnMsg(W, c, raw) {
  if (SETTINGS.commentary === false) return;
  const t = String(raw).replace(/<[^>]+>/g, ''), S = W.session;
  const lead = () => W.cars.find(x => x.pos === 1);
  if (/^LIGHTS OUT/.test(t)) commSay(_pick(['Lights out, and away we go!', 'And it\'s lights out — the race is on!', 'Five lights… and they\'re away!']), 3);
  else if (/SAFETY CAR DEPLOYED/.test(t)) commSay(`The Safety Car is out${t.replace(/SAFETY CAR DEPLOYED[\s·]*/, '').trim() ? ' — ' + t.replace(/SAFETY CAR DEPLOYED[\s·]*/, '').trim() : ''}. The field will bunch up behind it.`, 3);
  else if (/SAFETY CAR IN THIS LAP/.test(t)) commSay('The Safety Car will come in at the end of this lap. Get ready for the restart!', 2);
  else if (/VIRTUAL SAFETY CAR/.test(t)) commSay(`Virtual Safety Car${t.replace(/VIRTUAL SAFETY CAR[\s·]*/, '').trim() ? ' — ' + t.replace(/VIRTUAL SAFETY CAR[\s·]*/, '').trim() : ''}. Everyone has to slow to the delta.`, 3);
  else if (/^GREEN FLAG/.test(t)) commSay(_pick(['Green flag — we are racing again!', 'And we\'re back to racing!']), 3);
  else if (/slowing on track/.test(t)) { const m = t.match(/^(\w+) is slowing on track — (.*)$/); commSay(m ? `Oh no — ${_cname(W.cars.find(x => x.driver.code === m[1]))} is slowing on track. That looks like ${m[2]}.` : t, 3); }
  else if (/stops —/.test(t)) { const m = t.match(/^(\w+) stops — (.*)$/); if (m) commSay(`${_cname(W.cars.find(x => x.driver.code === m[1]))} pulls off and stops. Race over for them.`, 2); }
  else if (/CHEQUERED FLAG/.test(t)) { const L = lead(); if (L) commSay(`${_cname(L) === 'you' ? 'You take the chequered flag and win' : _cname(L) + ' takes the chequered flag and wins'} the ${W.sprint ? 'Sprint' : W.T.def.event}!`, 3); }
  else if (c && /^KNOCKED OUT IN (S?Q\d) — P(\d+)/.test(t)) { const m = t.match(/^KNOCKED OUT IN (S?Q\d) — P(\d+)/); commSay(`That is the end of the session for you — knocked out in ${m[1]}, P${m[2]}.`, 2); }
  else if (c && /^END OF (S?Q\d) — P(\d+), through/.test(t)) { const m = t.match(/^END OF (S?Q\d) — P(\d+)/); commSay(`Through in P${m[2]}. On to the next part!`, 2); }
  else if (c && /^END OF S?Q3 — P(\d+)/.test(t)) { const n = +t.match(/P(\d+)/)[1]; commSay(n === 1 ? 'Pole position! What a lap!' : `You will start P${n}.`, 3); }
  else if (c && / SPINS$/.test(t)) commSay(_pick([`${_cname(c)} spins!`, `Oh, and ${_cname(c)} is round! Spun out.`, `${_cname(c)} goes for a spin!`]), 3);
  else if (/^INCIDENT — /.test(t)) {
    const m = t.match(/^INCIDENT — (\w+) and (\w+) · (.*)$/), nm = k => _cname(W.cars.find(x => x.driver.code === k)) || k;
    if (m && /investigation/.test(m[3])) commSay(_pick([`Contact between ${nm(m[1])} and ${nm(m[2])}! The stewards are looking at that one.`, `They've touched — ${nm(m[1])} and ${nm(m[2])}. That incident is under investigation.`]), 2);
    else if (m && /no further action/.test(m[3])) commSay(_pick(['No further action from the stewards — a racing incident.', 'The stewards call it a racing incident. No penalty.']), 1);
  }
  else if (c && !c.local && /FRONT WING DAMAGE/.test(t) && W.incidents && W.incidents.pend.some(p => p.at === c || p.vic === c)) commSay(_pick([`And ${_cname(c)} has front wing damage from that.`, `${_cname(c)} has come off worse there — that front wing is broken.`]), 1);
  else if (c && c.local && /DAMAGE/.test(t)) commSay(_pick(['Contact! That\'s front wing damage — you\'ll need to think about the pits.', 'A touch there, and the front wing is damaged.']), 2);
  else if (c && c.local && /HEAVY IMPACT/.test(t)) commSay('A huge impact! That will be the end of the race.', 3);
  else if (c && /SECOND TIME PENALTY/.test(t) && (c.local || (c.pos && c.pos <= 6) || /causing a collision/.test(t))) { const m = t.match(/(\d+) SECOND TIME PENALTY — (.*)/), n = m ? (['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][+m[1]] || m[1]) : 'A'; commSay(`${n}-second time penalty for ${c.local ? 'you' : _cname(c)}${m && m[2] ? ' — ' + m[2] : ''}.`, 2); }
  else if (c && c.local && /^Track limits — warning/.test(t)) commSay(_pick(['That\'s a track limits warning. Careful now.', 'Wide there — a warning for track limits.']), 1);
  else if (c && c.local && /BLACK & WHITE FLAG/.test(t)) commSay('Black and white flag — one more and it\'s a penalty.', 2);
  else if (c && /PUNCTURE/.test(t) && (c.local || (c.pos && c.pos <= 10))) commSay(`A puncture for ${_cname(c)}! That's going to hurt.`, 2);
}
function commOnLap(W, c, lt) {
  if (SETTINGS.commentary === false || !W.raceStart) return;
  const S = W.session, st = COMM.st; if (!st || !c.lapValid) return;
  if (lt < (st.best ?? Infinity)) {
    const first = !isFinite(st.best ?? Infinity); st.best = lt;
    if (S.type === 'race' && !first && c.lap > 1) commSay(`Fastest lap for ${_cname(c)} — ${fmtTime(lt)}.`, c.local ? 2 : 1);
    if (S.type !== 'race') commSay(`${_cname(c) === 'you' ? 'You go' : _cname(c) + ' goes'} to the top of the times with a ${fmtTime(lt)}.`, c.local ? 2 : 1);
  }
}
function commUpdate(W, dt) {
  commPump();
  if (!W || STATE.paused || STATE.replay) return;
  const S = W.session, P = W.players[0];
  if (!COMM.st || COMM.st.W !== W) COMM.st = { W, intro: false, prev: new Map(), pit: new Map(), lastCheck: 0, lastPass: -99, leadLap: 0, finalCalled: false, finishSaid: false, gapLap: 0, best: undefined };
  const st = COMM.st;
  if (SETTINGS.commentary !== false) {
    if (!st.intro && (S.state === 'grid' || S.state === 'preform' || S.state === 'formation' || S.state === 'lights' || S.state === 'running' || S.type !== 'race')) {
      st.intro = true;
      if (S.type === 'race') commSay(`Welcome to the ${W.sprint ? 'Sprint at the ' : ''}${W.T.def.event} at ${W.T.def.venue}. ${S.laps} laps ahead${W.sprint ? ', points for the top eight' : ''}${P && P.gridPos ? `, and you line up ${_ord(P.gridPos)} on the grid` : ''}.`, 2);
      else if (S.type === 'quali') commSay(W.cfg.sprintQ ? `Sprint Qualifying is underway at ${W.T.def.venue}. Mediums for SQ1, and the slowest six go out.` : `Q1 is underway at ${W.T.def.venue}. The slowest six go out — every tenth counts now.`, 2);
      else commSay(`Practice is live at ${W.T.def.venue}. Time to learn the circuit.`, 1);
    }
    if (S.type === 'race' && S.state === 'race' && W.time - W.raceStart > 4 && W.time - st.lastCheck > 0.5) {
      st.lastCheck = W.time;
      // overtakes (not pit-stop shuffles): A now holds the place B held half a second ago, and B is behind A on track
      for (const A of W.cars) {
        if (A.retired || A.pitState || !A.pos) continue;
        const was = st.prev.get(A); if (was && A.pos < was) {
          const B = W.cars.find(x => st.prev.get(x) === A.pos && x !== A);
          const pk = B ? A.driver.code + B.driver.code : '', pr = st.pairT || (st.pairT = new Map());
          if (B && !B.retired && !B.pitState && B.pos > A.pos && W.time - st.lastPass > 4 && W.time - (pr.get(pk) ?? -99) > 25 && W.time - (pr.get((B ? B.driver.code : '') + A.driver.code) ?? -99) > 25 && (A.pos <= 10 || A.local || B.local)) {
            st.lastPass = W.time; pr.set(pk, W.time);
            const pos = A.pos, a = _cname(A), b = _cname(B);
            if (A.local) commSay(_pick([`You're past ${b}! Up to ${_ord(pos)}.`, `Great move — you take ${_ord(pos)} from ${b}.`]), 2);
            else if (B.local) commSay(_pick([`${a} gets by you. Down to ${_ord(B.pos)}.`, `${a} takes the place from you — you drop to ${_ord(B.pos)}.`]), 2);
            else if (pos === 1) commSay(_pick([`${a} takes the lead from ${b}!`, `A change at the front — ${a} leads!`]), 3);
            else commSay(_pick([`${a} goes past ${b} for ${_ord(pos)}.`, `There's the move — ${a} is through on ${b}, up to ${_ord(pos)}.`, `${a} gets the job done on ${b}. That's ${_ord(pos)}.`]), 1);
          }
        }
      }
      for (const A of W.cars) st.prev.set(A, A.pos);
      // pit stops for the front-runners and for you
      for (const A of W.cars) {
        const ps = st.pit.get(A) || 0, now = A.pitState || 0;
        if (!ps && now && (A.local || A.pos <= 8)) commSay(A.local ? 'You\'re in the pit lane — the crew are ready.' : `${_cname(A)} comes into the pits from ${_ord(A.pos)}.`, 1);
        if (ps && !now && (A.local || A.pos <= 8) && !A.retired) commSay(`${A.local ? 'You rejoin' : _cname(A) + ' rejoins'} in ${_ord(A.pos)}${A.compound && COMPOUNDS[A.compound] ? ' on the ' + COMPOUNDS[A.compound].name.toLowerCase() + 's' : ''}.`, 1);
        st.pit.set(A, now);
      }
      // laps: the final lap, and the gap at the front every few laps
      const L = W.cars.find(x => x.pos === 1), Z = W.cars.find(x => x.pos === 2);
      if (L && L.lap > st.leadLap) {
        st.leadLap = L.lap;
        if (!st.finalCalled && L.lap === S.laps - 1 && S.laps > 1) { st.finalCalled = true; commSay(`The white flag — final lap! ${_cname(L) === 'you' ? 'You lead' : _cname(L) + ' leads'}.`, 3); }
        else if (Z && L.lap >= 2 && L.lap - st.gapLap >= 3 && isFinite(Z.interval)) { st.gapLap = L.lap; commSay(`Lap ${L.lap + 1} of ${S.laps}: ${_cname(L) === 'you' ? 'you lead' : _cname(L) + ' leads'} ${_cname(Z) === 'you' ? 'you' : _cname(Z)} by ${Math.max(0.1, Z.interval).toFixed(1)} seconds.`, 1); }
      }
      if (P && P.finished && !st.finishSaid) { st.finishSaid = true; if (P.pos > 1) commSay(`And you take the flag in ${_ord(P.pos)}.${P.pos <= 3 ? ' A podium finish!' : P.pos <= 10 ? ' Points on the board.' : ''}`, 2); }
    }
  }
  // spotter: a car overlapping you on either side
  if (P && SETTINGS.spotter === true && S.state !== 'grid' && !P.pitState && !P.retired && W.players.length === 1) {
    let l = false, r = false;
    for (const o of W.cars) {
      if (o === P || o.retired || o.pitState || o.hidden) continue;
      const ds = fwdDist(W.T, P.s, o.s), sd = ds < W.T.L / 2 ? ds : ds - W.T.L, dd = o.d - P.d;
      if (Math.abs(sd) < 5.4 && Math.abs(dd) > 0.9 && Math.abs(dd) < 4.6) { if (dd > 0) l = true; else r = true; }
    }
    const now = l && r ? 3 : l ? 1 : r ? 2 : 0;
    if (now !== COMM.spot) {
      if (now) { if (W.time - COMM.spotT > 0.8) { commSpot(now === 3 ? 'Three wide!' : now === 1 ? 'Car left' : 'Car right'); COMM.spotT = W.time; } COMM.spotSince = W.time; }
      else if (COMM.spot && W.time - COMM.spotSince > 0.7) commSpot('Clear');
      COMM.spot = now;
    }
  }
  // proximity radar (single player): you in the middle, cars within 30 m drawn to scale
  const cv = $('radar');
  if (cv) {
    const on = SETTINGS.radar !== false && P && W.players.length === 1 && !P.pitState && S.state !== 'grid';
    if (!on) { cv.classList.remove('show'); return; }
    if ((COMM.radarT = (COMM.radarT || 0) + 1) % 3) return;
    const g = cv.getContext('2d'), Wd = cv.width, H = cv.height, sc = H / 64, near = [];
    for (const o of W.cars) {
      if (o === P || o.retired || o.pitState || o.hidden) continue;
      const ds = fwdDist(W.T, P.s, o.s), sd = ds < W.T.L / 2 ? ds : ds - W.T.L, dd = o.d - P.d;
      if (Math.abs(sd) < 30 && Math.abs(dd) < 14) near.push([sd, dd, Math.abs(sd) < 5.4 && Math.abs(dd) < 4.6]);
    }
    cv.classList.toggle('show', near.length > 0);
    if (!near.length) return;
    g.clearRect(0, 0, Wd, H);
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(Wd / 2, 4); g.lineTo(Wd / 2, H - 4); g.moveTo(4, H / 2); g.lineTo(Wd - 4, H / 2); g.stroke();
    const car = (x, y, col) => { g.fillStyle = col; g.beginPath(); g.roundRect ? g.roundRect(x - 1.0 * sc, y - 2.8 * sc, 2.0 * sc, 5.6 * sc, 3) : g.rect(x - 1.0 * sc, y - 2.8 * sc, 2.0 * sc, 5.6 * sc); g.fill(); };
    for (const [sd, dd, side] of near) car(Wd / 2 - dd * sc, H / 2 - sd * sc, side ? '#ff8a1f' : 'rgba(235,240,248,.9)');
    car(Wd / 2, H / 2, '#3fd0ff');
  }
}
function toggleCommentary(force) {
  SETTINGS.commentary = force ?? SETTINGS.commentary === false; saveSettings();
  if (!SETTINGS.commentary) commStop();
  hudMsg(0, SETTINGS.commentary ? 'Commentary on — K to turn off' : 'Commentary off — K to turn on', 1.6);
}
function setupHud(W) {
  for (const h of HUD.players) h.destroy(); HUD.players = [];
  const split = W.players.length > 1;
  W.players.forEach((P, k) => { HUD.players.push(new PlayerHUD(k, R3.views[k] ? R3.views[k].rect : [0, 0, 1, 1], split)); });
  for (const h of HUD.players) { h.trace = new Float32Array(Math.ceil(W.T.L / 10) + 2); }
  document.body.classList.toggle('split', split); document.body.classList.toggle('nohud', !SETTINGS.hud);
  HUD.mm = $('minimap'); HUD.mctx = HUD.mm.getContext('2d'); prepMinimap(W.T);
  $('tower').innerHTML = '';
}
function prepMinimap(T) {
  const c = document.createElement('canvas'); c.width = HUD.mm.width; c.height = HUD.mm.height; const g = c.getContext('2d');
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < T.N; i++) { minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minY = Math.min(minY, T.y[i]); maxY = Math.max(maxY, T.y[i]); }
  const pad = 30, sc = Math.min((c.width - pad * 2) / (maxX - minX), (c.height - pad * 2) / (maxY - minY));
  const ox = (c.width - (maxX - minX) * sc) / 2, oy = (c.height - (maxY - minY) * sc) / 2;
  HUD.mmTf = (x, y) => [ox + (x - minX) * sc, c.height - (oy + (y - minY) * sc)];
  const path = new Path2D(); for (let i = 0; i <= T.N; i += 2) { const [px, py] = HUD.mmTf(T.x[i % T.N], T.y[i % T.N]); i ? path.lineTo(px, py) : path.moveTo(px, py); }
  g.lineJoin = 'round'; g.shadowColor = 'rgba(34,227,189,.5)'; g.shadowBlur = 14; g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 14; g.stroke(path); g.shadowBlur = 0;
  g.strokeStyle = '#e8edf2'; g.lineWidth = 5; g.stroke(path);
  const S1 = new Path2D(); for (let i = trackIdx(T, T.sectors[0] * T.L) - 1, k = 0; k < 10; k++) { const j = (i + k) % T.N; }
  const tick = (f, col, r) => { const i = trackIdx(T, f * T.L), [px, py] = HUD.mmTf(T.x[i], T.y[i]); g.fillStyle = col; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); };
  tick(0, '#ffffff', 7); tick(T.sectors[0], '#ffd23f', 5); tick(T.sectors[1], '#ffd23f', 5);
  HUD.mmBase = c;
}
function drawMinimap(W) {
  const g = HUD.mctx, c = HUD.mm; g.clearRect(0, 0, c.width, c.height); g.drawImage(HUD.mmBase, 0, 0);
  const list = W.cars.slice().sort((a, b) => (a.isHuman ? 1 : 0) - (b.isHuman ? 1 : 0));
  for (const car of list) {
    if (car.retired || car.hidden) continue;
    const [px, py] = HUD.mmTf(car.pose.x, car.pose.y), me = car.local;
    g.fillStyle = car.team.c1; g.beginPath(); g.arc(px, py, me ? 11 : car.isHuman ? 9 : 7, 0, 7); g.fill();
    g.lineWidth = me ? 4 : 2; g.strokeStyle = me ? '#ffffff' : car.isHuman ? '#22e3bd' : 'rgba(0,0,0,.6)'; g.stroke();
    if (me || car.isHuman) { g.fillStyle = '#fff'; g.font = '800 18px "Barlow Condensed", system-ui'; g.fillText(car.driver.code, px + 13, py + 6); }
  }
}
function renderTower(W) {
  const S = W.session; let html;
  if (!HUD.prevPos) HUD.prevPos = {};
  if (S.type === 'race') {
    const rows = W.order || W.cars, lap = clamp((rows[0].lap || 0) + 1, 1, S.laps);
    html = `<div class="th"><span class="brandmini">O26</span><span>LAP <b>${lap}</b>/${S.laps}</span></div>` + rows.map(c => {
      const g = c.pos === 1 ? (c.finished ? 'FIN' : 'LEADER') : c.finished ? 'FIN' : c.retired ? 'OUT' : c.pitState ? 'PIT' : c.lapsDown > 0 ? `+${c.lapsDown} LAP` : isFinite(c.interval) ? '+' + c.interval.toFixed(1) : '';
      const cm = COMPOUNDS[c.compound], prev = HUD.prevPos[c.idx], ch = prev ? prev.p - c.pos : 0;
      if (!prev || prev.p !== c.pos) HUD.prevPos[c.idx] = { p: c.pos, t: performance.now(), d: prev ? prev.p - c.pos : 0 };
      const rec = HUD.prevPos[c.idx], arrow = performance.now() - rec.t < 4000 && rec.d ? (rec.d > 0 ? '<i class="up">▲</i>' : '<i class="dn">▼</i>') : '';
      return `<div class="r ${c.local ? 'me' : ''} ${c.isHuman && !c.local ? 'human' : ''}"><span class="p">${c.pos}</span><i class="c" style="background:${c.team.c1}"></i><span class="code">${c.driver.code}${arrow}</span><span class="g num">${(c.damage || 0) > 0.12 && !c.retired ? '<i class="dmg" title="front wing damage">DMG</i>' : ''}${c.penalty > 0 ? `<i class="pen">+${c.penalty}</i>` : ''}${g}${c.otActive ? '<i class="ot">⚡</i>' : ''}</span><span class="tyre" style="--tc:${cm.color}">${cm.id}</span></div>`;
    }).join('');
  } else {
    const rows = qualiBoard(W);
    html = `<div class="th"><span class="brandmini">O26</span><span>${S.type === 'quali' ? (W.qk ? (W.cfg.sprintQ ? 'SPRINT QUALI · ' : 'QUALIFYING · ') + qkName(W, W.qk.part) : 'QUALIFYING') : 'TIME TRIAL'}</span></div>` + rows.map((r, k) => {
      const e = r.entry, out = W.qk && S.type === 'quali' && r.part < Math.min(W.qk.part, 2), g = !isFinite(r.time) ? 'NO TIME' : k === 0 || out ? fmtTime(r.time) : '+' + (r.time - rows[0].time).toFixed(3);
      return `<div class="r ${e.human ? 'me' : ''}"${out ? ' style="opacity:.5"' : ''}><span class="p">${k + 1}</span><i class="c" style="background:${e.team.c1}"></i><span class="code">${e.driver.code}</span><span class="g num">${g}</span><span></span></div>`;
    }).join('');
  }
  $('tower').innerHTML = html;
}
function qualiBoard(W) { return qualiRows(W); }               // display only: positions come from computeOrder (one source of truth)
function updateHud(W, dt) {
  if (TOUCH.el) TOUCH.el.classList.toggle('hidden', STATE.mode !== 'session' || STATE.paused || STATE.resultsShown || W.players.length > 1);
  W.players.forEach((P, k) => HUD.players[k] && HUD.players[k].update(W, P, dt));
  HUD.mt = (HUD.mt || 0) + dt; if (HUD.mt >= 1 / 20) { HUD.mt = 0; drawMinimap(W); }     // the map does not need the full frame rate
  HUD.tt += dt; if (HUD.tt > 0.25) { HUD.tt = 0; renderTower(W); }
  const S = W.session, lh = $('lights');
  lh.classList.toggle('hidden', !(S.type === 'race' && (S.state === 'lights' || S.state === 'grid')));
  lh.classList.toggle('blue', S.type === 'race' && S.state === 'grid' && !!S.blue && S.t < 5.2);   // 2026: the grid panels flash blue before the start
  [...lh.children].forEach((e, k) => e.classList.toggle('on', k < S.lights));
  lazyDom($('topinfo')).innerHTML = `<b>${W.T.def.venue.toUpperCase()}</b><span>${W.T.def.event}</span>${W.net ? `<span class="net">${W.role === 'host' ? 'HOSTING' : 'ONLINE'} · ${W.net.peerCount()} ${W.net.peerCount() === 1 ? 'PEER' : 'PEERS'}${W.net.ping != null ? ' · ' + W.net.ping + ' ms' : ''}</span>` : ''}${W.autopilot ? '<span class="ai">AI DRIVING</span>' : ''}`;
}
