// =====================================================================================
// 12. SESSIONS, SCREENS & MENUS
// =====================================================================================
const TRACK_CACHE = new Map();
const getTrack = def => { if (!TRACK_CACHE.has(def.id)) TRACK_CACHE.set(def.id, compileTrack(def)); return TRACK_CACHE.get(def.id); };
const raceLapsFor = (def, len) => String(len).endsWith('%') ? Math.max(3, Math.round(def.laps * parseFloat(len) / 100)) : +len;
const sprintLapsFor = (def, len) => Math.max(3, Math.round(raceLapsFor(def, len) * sprintFullLaps(def) / (def.laps || 50)));
// a race weekend starts with Sprint Qualifying at a sprint round (unless its Sprint is already run), else with Qualifying
const weekendStart = (def, sprintDone) => startSession('quali', def && def.sprint && !sprintDone ? { sprintQ: true, startCompound: 'M' } : null);
const pbKey = id => 'ot26.pb.' + id;
const teamById = id => TEAMS.find(t => t.id === id) || TEAMS[0];


// ---------------- Season: every championship round in order, championship points kept between visits ----------------
const SEASON_KEY = 'ot26.season';
const seasonRounds = () => CALENDAR.filter(t => t.round != null && !t.custom);   // championship rounds only: no imported circuits, no circuits off the 2026 calendar
const raceDay = t => t.date ? new Date(t.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';   // the 2026 race date
function seasonLoad() { try { const s = cleanData(JSON.parse(localStorage.getItem(SEASON_KEY) || 'null')); if (!s || !s.pts) return null;
  if (!s.v) { s.v = 2; s.round = 1 + Math.max(-1, ...(s.races || []).map(r => seasonRounds().findIndex(t => t.id === r.id))); }   // saved before the calendar changed: carry on after the last race driven
  return s; } catch (e) {} return null; }
function seasonSave(s) { try { localStorage.setItem(SEASON_KEY, JSON.stringify(s)); } catch (e) {} }
function seasonNew() { const s = { v: 2, round: 0, pts: {}, tpts: {}, races: [], team: SETTINGS.team, started: Date.now() }; seasonSave(s); return s; }
// everyone on the grid as {key, name, team}; the player takes the second seat of their team
function seasonField(team) {
  const out = [];
  for (const t of TEAMS) for (let k = 0; k < 2; k++) {
    if (t.id === team && k === 1) out.push({ key: 'PLAYER', name: SETTINGS.name, team: t, me: true });
    else out.push({ key: t.drivers[k].code, name: t.drivers[k].name, team: t });
  }
  return out;
}
// Standings: points, then countback (most wins, then most 2nd places, ...), as in F1.
const seasonCb = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 99) !== (b[i] ?? 99)) return (a[i] ?? 99) - (b[i] ?? 99); return 0; };
function seasonTable(s, team) {
  const fin = k => ((s.fin || {})[k] || []).slice().sort((a, b) => a - b);
  return seasonField(team).map(f => ({ ...f, p: s.pts[f.key] || 0, f: fin(f.key) })).sort((a, b) => b.p - a.p || seasonCb(a.f, b.f));
}
function seasonTeams(s, team) {
  const field = seasonField(team);
  return TEAMS.map(t => ({ t, p: s.tpts[t.id] || 0, f: field.filter(d => d.team === t).flatMap(d => (s.fin || {})[d.key] || []).sort((a, b) => a - b) })).sort((a, b) => b.p - a.p || seasonCb(a.f, b.f));
}
function seasonApply(W, rows) {
  const s = seasonLoad(); if (!s || W.seasonDone) return null;
  W.seasonDone = true;
  const top = [];
  for (const r of rows) {
    const key = r.car.local ? 'PLAYER' : r.car.driver.code, p = r.points || 0;
    s.pts[key] = (s.pts[key] || 0) + p; s.tpts[r.car.team.id] = (s.tpts[r.car.team.id] || 0) + p;
    if (!W.sprint) (s.fin || (s.fin = {}))[key] = [...(s.fin[key] || []), r.car.dsq || (r.nc ?? r.dnf) ? 99 : r.pos];   // Grand Prix finishing positions, for the countback
    if (top.length < 3) top.push(r.car.local ? SETTINGS.name : r.car.driver.name);
  }
  const me = rows.find(r => r.car.local), res = me ? (me.car.dsq ? 'DSQ' : me.dnf ? 'DNF' : me.pos) : '-';
  if (W.sprint) { s.sp = { id: W.T.id, me: res, pts: me ? me.points || 0 : 0 }; seasonSave(s); return s; }   // the Sprint scores; the round goes on to the Grand Prix
  const sp = s.sp && s.sp.id === W.T.id ? s.sp : null; delete s.sp;
  s.races.push({ id: W.T.id, venue: W.T.def.venue, top, me: res, pts: me ? me.points || 0 : 0, sp: sp ? sp.pts : undefined });
  s.round = Math.min(seasonRounds().length, s.round + 1); seasonSave(s);
  return s;
}
// The title is decided once nobody can catch the leader: at most 25 points a Grand Prix (43 a team) and 8 a Sprint (15 a team).
function seasonClinched(s, table, gp, sprint) {
  const left = seasonRounds().slice(s.round).reduce((a, t) => a + gp + (t.sprint && !(s.sp && s.sp.id === t.id) ? sprint : 0), 0);
  return s.races.length && table[0].p - table[1].p > left ? seasonRounds().length - s.round : null;   // rounds still to run
}
function seasonHTML() {
  const s = seasonLoad();
  if (!s) return `<div class="two"><div class="panel"><div class="kicker">2026 WORLD CHAMPIONSHIP</div><h2>Season mode</h2>
    <p class="note">Race all ${seasonRounds().length} rounds of 2026 in calendar order: qualifying then the Grand Prix at each, and at the six sprint weekends Sprint Qualifying and a Sprint first. Championship points for drivers and constructors: 25-18-15-12-10-8-6-4-2-1 in a Grand Prix, 8-7-6-5-4-3-2-1 in a Sprint. Your progress is saved in this browser. Race length, difficulty, weather and aids come from the Race page.</p>
    <p class="note">You drive for <b>${teamById(SETTINGS.team).name}</b> (change it in the Garage before starting).</p>
    <button class="primary go" data-act="season-new">Start the season <span>›</span></button></div><div class="panel"></div></div>`;
  const team = s.team || SETTINGS.team, done = s.round >= seasonRounds().length;
  const drivers = seasonTable(s, team);
  const teams = seasonTeams(s, team);
  const wdc = done ? null : seasonClinched(s, drivers, 25, 8), wcc = done ? null : seasonClinched(s, teams, 43, 15), togo = n => `with ${n} round${n === 1 ? '' : 's'} to go`;
  const next = seasonRounds()[s.round], myPos = drivers.findIndex(d => d.me) + 1;
  return `<div class="two season"><div class="panel">
    <div class="kicker">2026 WORLD CHAMPIONSHIP · ${done ? 'COMPLETE' : 'ROUND ' + (s.round + 1) + ' OF ' + seasonRounds().length}</div>
    <h2>${done ? (myPos === 1 ? 'World Champion!' : 'Season complete') : next.event}</h2>
    <p class="note">${done ? `You finished <b>${ordinal(myPos)}</b> with ${drivers[myPos - 1].p} points.` : `${next.venue}, ${next.country} · ${raceDay(next)}${next.sprint ? ' · Sprint weekend' : ''} · ${(next.lengthM / 1000).toFixed(3)} km · ${s.races.length ? `you are <b>${ordinal(myPos)}</b> with ${drivers[myPos - 1].p} pts` : 'the season opener'}`}</p>
    ${wdc ? `<p class="note"><b>${drivers[0].me ? 'You are' : drivers[0].name + ' is'}</b> World Champion ${togo(wdc)}.</p>` : ''}${wcc ? `<p class="note"><b>${teams[0].t.name}</b> have won the constructors' championship ${togo(wcc)}.</p>` : ''}
    ${done ? '' : `<button class="primary go" data-act="season-go">Go to round ${s.round + 1} — ${next.sprint && !(s.sp && s.sp.id === next.id) ? 'Sprint qualifying' : 'qualifying'} <span>›</span></button>`}
    <div class="sec"><label>Constructors</label><div class="stand">${teams.map((x, k) => `<div class="sr ${x.t.id === team ? 'me' : ''}"><span class="p">${k + 1}</span><i style="background:${x.t.c1}"></i><span class="n">${x.t.name}</span><b class="num">${x.p}</b></div>`).join('')}</div></div>
    <div class="sec"><label>Results</label>${s.races.length ? s.races.map((r, k) => `<div class="sres"><span>R${k + 1} ${r.venue}</span><span>${r.top[0] || ''}</span><b>You: ${r.me === '-' ? '-' : typeof r.me === 'number' ? 'P' + r.me : r.me}${r.pts ? ' · +' + r.pts : ''}${r.sp ? ' · sprint +' + r.sp : ''}</b></div>`).join('') : '<p class="note">No rounds raced yet.</p>'}</div>
    <button data-act="season-reset" class="ghostbtn">Abandon season</button></div>
    <div class="panel"><div class="sec"><label>Drivers' championship</label><div class="stand">${drivers.map((d, k) => `<div class="sr ${d.me ? 'me' : ''}"><span class="p">${k + 1}</span><i style="background:${d.team.c1}"></i><span class="n">${d.name}<small>${d.team.short || d.team.name}</small></span><b class="num">${d.p}</b></div>`).join('')}</div></div></div></div>`;
}

// best-lap ghosts persist per circuit (compact: 10 samples a second, cm precision)
function loadGhost(id) {
  try { const g = cleanData(JSON.parse(localStorage.getItem('ot26.ghost.' + id) || 'null')); if (!g || !g.s || !g.s.length) return null; return { t: g.t, s: g.s.map(r => [r[0], r[1], r[2], r[3], r[4] / 1000, r[5] / 1000, r[6] / 1000]) }; } catch (e) { return null; }
}
function saveGhost(id, G) {
  const out = [], r2 = v => Math.round(v * 100) / 100;
  for (let k = 0; k < G.s.length; k += 2) { const q = G.s[k]; out.push([r2(q[0]), r2(q[1]), r2(q[2]), r2(q[3]), Math.round(q[4] * 1000), Math.round(q[5] * 1000), Math.round(q[6] * 1000)]); }
  try { localStorage.setItem('ot26.ghost.' + id, JSON.stringify({ t: G.t, s: out })); } catch (e) {}
}
function confirmReset() { const now = Date.now(); if (MENU.resetAsk && now - MENU.resetAsk < 3000) { MENU.resetAsk = 0; return true; } MENU.resetAsk = now; const b = document.querySelector('[data-act="season-reset"]'); if (b) b.textContent = 'Click again to confirm'; return false; }
// ---------------- Instant replay (last 90 s, from the pause menu) ----------------
const RP_CAMS = [['TV', 5], ['CHASE', 0], ['ACTION', 10], ['T-CAM', 2], ['HELICAM', 9], ['ONBOARD', 3], ['REAR', 8]];
function startReplay() {
  const W = STATE.W, R = W && W.rp; if (!R || R.count < 60) { hudMsg(0, 'Nothing to replay yet', 1.2); return; }
  const oldest = R.t[(R.head - R.count + R.cap) % R.cap], newest = R.t[(R.head - 1 + R.cap) % R.cap];
  STATE.replay = { t: Math.max(oldest, newest - 25), oldest, newest, speed: 1, playing: true, cam: 0, focus: W.cars.indexOf(W.players[0]),
    saved: W.cars.map(c => ({ pose: Object.assign({}, c.pose), prev: Object.assign({}, c.prev), hidden: c.hidden })), modes: R3.views.map(v => ({ mode: v.mode, car: v.car })) };
  STATE.paused = true; $('overlay').classList.add('hidden'); $('hud').classList.add('hidden');
  R3.views.forEach(v => { v.mode = RP_CAMS[0][1]; v.init = false; });
  setViews(1);
  const bar = $('replaybar') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'replaybar' }));
  bar.classList.remove('hidden');
  bar.onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; replayCmd(b.dataset.r); };
  drawReplayBar();
}
function replayCmd(c) {
  const P = STATE.replay; if (!P) return; const W = STATE.W;
  if (c === 'play') P.playing = !P.playing;
  else if (c === 'back') P.t = Math.max(P.oldest, P.t - 5);
  else if (c === 'fwd') P.t = Math.min(P.newest, P.t + 5);
  else if (c === 'speed') P.speed = P.speed === 1 ? 0.5 : P.speed === 0.5 ? 0.25 : 1;
  else if (c === 'cam') { P.cam = (P.cam + 1) % RP_CAMS.length; R3.views[0].mode = RP_CAMS[P.cam][1]; R3.views[0].init = false; }
  else if (c === 'prev' || c === 'next') { const n = W.cars.length; P.focus = (P.focus + (c === 'next' ? 1 : n - 1)) % n; R3.views[0].init = false; }
  else if (c === 'exit') { exitReplay(); return; }
  drawReplayBar();
}
function drawReplayBar() {
  const P = STATE.replay, W = STATE.W, bar = $('replaybar'); if (!P || !bar) return;
  const car = W.cars[P.focus];
  bar.innerHTML = `<b class="rl">● REPLAY</b><span class="rt num">${(P.t - P.newest).toFixed(1)} s</span>
    <button data-r="back">⏪ 5s</button><button data-r="play">${P.playing ? '❚❚' : '▶'}</button><button data-r="fwd">5s ⏩</button>
    <button data-r="speed">${P.speed}×</button><button data-r="cam">${RP_CAMS[P.cam][0]}</button>
    <button data-r="prev">◀</button><span class="rc">${car.driver.code}</span><button data-r="next">▶</button><button data-r="exit" class="x">EXIT</button>`;
}
function exitReplay() {
  const P = STATE.replay, W = STATE.W; if (!P) return;
  W.cars.forEach((c, i) => { const s = P.saved[i]; if (!s) return; Object.assign(c.pose, s.pose); Object.assign(c.prev, s.prev); c.hidden = s.hidden; });
  setViews(W.players.length);
  P.modes.forEach((m, k) => { if (R3.views[k]) { R3.views[k].mode = m.mode; R3.views[k].car = m.car; R3.views[k].init = false; } });
  STATE.replay = null; const bar = $('replaybar'); if (bar) bar.classList.add('hidden');
  $('hud').classList.remove('hidden'); STATE.paused = true; showPause();
}
function replayFrame(W, dt, now) {
  const P = STATE.replay, R = W.rp;
  if (P.playing) { P.t += dt * P.speed; if (P.t >= P.newest) { P.t = P.newest; P.playing = false; drawReplayBar(); } }
  // locate the two recorded frames around P.t (ring buffer in time order)
  let lo = 0, hi = R.count - 1; const at = k => (R.head - R.count + k + R.cap) % R.cap;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.t[at(m)] <= P.t) lo = m; else hi = m; }
  const ka = at(lo), kb = at(hi), u = clamp((P.t - R.t[ka]) / Math.max(1e-6, R.t[kb] - R.t[ka]), 0, 1), F = R.F, n = R.n;
  W.cars.forEach((c, i) => {
    if (i >= n) return;
    const a = ka * n * F + i * F, b = kb * n * F + i * F, B = R.buf, q = c.pose;
    q.x = lerp(B[a], B[b], u); q.y = lerp(B[a + 1], B[b + 1], u); q.h = lerp(B[a + 2], B[b + 2], u); q.yaw = _lerpA(B[a + 3], B[b + 3], u);
    q.pitch = lerp(B[a + 4], B[b + 4], u); q.roll = lerp(B[a + 5], B[b + 5], u); q.steer = lerp(B[a + 6], B[b + 6], u); q.spin = lerp(B[a + 7], B[b + 7], u);
    Object.assign(c.prev, q); c.hidden = B[a + 8] < 0.5;
  });
  const v = R3.views[0]; v.car = W.cars[P.focus];
  updateCarVisuals(1, now);
  updateView(v, dt, W.T, 1, W.session);
  updateSunShadow(v.car);
  renderViews();
  if ((P.tick = (P.tick || 0) + 1) % 6 === 0) { const t = $('replaybar') && $('replaybar').querySelector('.rt'); if (t) t.textContent = (P.t - P.newest).toFixed(1) + ' s'; }
}

const sessionProfile = W => speedProfile(W.T, W.players[0].spec, W.T.grip * TYRE.mu0 * AI_MU_CAL * cmpMu(COMPOUNDS[W.players[0].compound] || COMPOUNDS.M), W.players[0].mass);
// ad boards, cars and screens are drawn once and kept: their lettering must be here first
const fontWait = Promise.race([Promise.all(['600', '700', '800', '900', 'italic 900'].map(w => document.fonts.load(w + ' 40px "Barlow Condensed"'))).catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
function startSession(type, over, isNet) {
  initAudio();
  $('loading').classList.remove('hidden'); $('overlay').classList.add('hidden');
  setTimeout(async () => {
    try {
      { const d0 = (over && over.trackDef) || CALENDAR.find(t => t.id === SETTINGS.track); $('loading').textContent = 'Loading circuit & photo assets';
        await Promise.all([fontWait, wallsWait(d0, 9000), photoWait(skyKindFor(d0, (over && over.weather) || (isNet && NET.lobby ? NET.lobby.cfg.weather : SETTINGS.weather) || 'clear'), 9000)]); $('loading').textContent = 'Building circuit'; }
      const def = (over && over.trackDef) || CALENDAR.find(t => t.id === SETTINGS.track);
      const cfg = Object.assign({ trackDef: def, type, playerTeam: SETTINGS.team, playerName: SETTINGS.name, playerCode: SETTINGS.code, difficulty: SETTINGS.difficulty,
        laps: raceLapsFor(def, SETTINGS.length), wearMode: SETTINGS.wear, startCompound: type === 'quali' ? 'S' : SETTINGS.startCompound, fuelMode: SETTINGS.fuel, startPos: SETTINGS.startPos || 0, weather: SETTINGS.weather || 'clear', damage: SETTINGS.damage || 'on', formation: !isNet && type === 'race' && (SETTINGS.formation || 'on') === 'on' }, over || {});
      cfg.trackDef = def; cfg.compiled = getTrack(def);
      if (cfg.onlyHumans && cfg.grid) cfg.onlyGrid = true;
      cfg.wing = (SETTINGS.wing || {})[def.id];                // the player's saved wing level here (none: Auto)
      const W = createWorld(cfg);
      W.assists = SETTINGS.assists; W.assistsFor = P => P.inputIdx === 1 ? SETTINGS.p2.assists : SETTINGS.assists;
      STATE.W = W; STATE.paused = false; STATE.overlay = false; STATE.resultsShown = false; STATE.split = W.players.length > 1; STATE.view = 'race';
      if (isNet && NET.lobby) { W.net = new NetGame(W, NET.lobby); NET.lobby.inRace = true; }
      W.onMessage = (c, t) => {
        commOnMsg(W, c, t);
        if (c && c.local) hudMsg(c.inputIdx, t, /PENALTY/.test(t) ? 4 : 2.6, /PENALTY|DAMAGE|retired|WRONG WAY/.test(t) ? 'bad' : /warning|BLACK|VSC|Serving/.test(t) ? 'warn' : '');
        else if (!c) { hudBanner(t, /CHEQUERED/.test(t) ? 'flag' : /LIGHTS|GREEN FLAG/.test(t) ? 'go' : /SAFETY CAR|VSC|stops on track/.test(t) ? 'vsc' : ''); if (W.role === 'host') netRelay(t); }
        else if (/PENALTY|Serving/.test(t)) hudMsg(0, `${c.driver.code} · ${t}`, 2.6, 'warn');
        else if (/pits/.test(t) && c.pos && c.pos <= 3) hudMsg(0, t, 2.2);
      };
      W.onLight = n => { setStartLights(n); beep(440, 0.12); };
      W.sb = [Infinity, Infinity, Infinity];
      W.onSector = (c, k, t) => {
        const valid = c.lapValid;
        if (valid && t < W.sb[k]) { W.sb[k] = t; if (c.local) HUD.players[c.inputIdx].secState[k] = 'purple'; }
        else if (c.local) HUD.players[c.inputIdx].secState[k] = valid && t < (c.pbSec ? c.pbSec[k] : Infinity) ? 'green' : 'yellow';
        if (c.local) { c.pbSec = c.pbSec || [Infinity, Infinity, Infinity]; if (valid) c.pbSec[k] = Math.min(c.pbSec[k], t); HUD.players[c.inputIdx].secTimes[k] = t; }
      };
      W.onLap = (c, lt) => {
        commOnLap(W, c, lt);
        W.onSector(c, 2, c.secTimes[2]);
        if (!c.local) { if (c.lapValid && lt <= Math.min(...W.cars.map(x => x.bestLap)) && W.session.type === 'race' && c.lap > 0 && W.raceStart) hudBanner(`<b>FASTEST LAP</b> ${c.driver.name} · ${fmtTime(lt)}`, 'purple', 3); return; }
        const H = HUD.players[c.inputIdx], valid = c.lapValid;
        if (valid && (lt <= c.bestLap + 1e-6 || !H.best)) H.best = H.trace.slice();
        H.msg(`LAP ${fmtTime(lt)}${valid ? '' : ' · DELETED'}`, 3, valid ? 'good' : 'bad');
        if (valid && W.session.type !== 'race' && W.players.length === 1) { const pb = +(localStorage.getItem(pbKey(W.T.id)) || 0); if (!pb || lt < pb) { try { localStorage.setItem(pbKey(W.T.id), lt.toFixed(3)); } catch (e) {} H.msg('NEW PERSONAL BEST', 3, 'purple'); } }
        if (valid && W.session.type === 'practice' && W.players.length === 1 && c.ghostRec && c.ghostRec.length > 50 && (!W.ghost || lt < W.ghost.t)) {
          W.ghost = { t: lt, s: c.ghostRec.slice() }; saveGhost(W.T.id, W.ghost); H.msg('GHOST UPDATED', 2, 'purple');
        }
        H.trace = new Float32Array(Math.ceil(W.T.L / 10) + 2); H.secState = ['', '', '']; H.secTimes = [0, 0, 0];
      };
      if (type === 'quali') { qualiClassification(W); W.aiQ = { todo: [], final: W.aiQuali, show: {} }; }   // the rivals' laps, simulated while loading
      W.profile = sessionProfile(W);
      R3.weather = TRACK_WET > 0 ? 'wet' : (W.cfg.weather === 'overcast' || W.cfg.weather === 'changing') ? 'overcast' : 'clear'; R3.wetness = TRACK_WET;
      R3.dynWx = W.cfg.weather === 'changing'; R3.sunBase = undefined;
      if (type === 'practice' && W.players.length === 1) W.ghost = loadGhost(def.id);
      R3.perf = null; R3.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, R3.q.pr)); onResize();   // every session starts at full quality
      buildWorld(W.T, W.profile.v); syncCars(W); setStartLights(0);
      if (R3.line) R3.line.visible = SETTINGS.assists.line;
      setViews(W.players.length);
      W.players.forEach((P, k) => { const v = R3.views[k]; v.car = P; v.mode = k === 0 ? (SETTINGS.cam || 0) : (SETTINGS.p2.cam || 0); v.yaw = P.pose.yaw; v.init = false; v.intro = type === 'race' ? 5 : 0; });
      setupHud(W);
      STATE.mode = 'session'; INPUTS.forEach(I => { I.aeroLatch = false; I.thr = I.brk = I.steer = 0; });
      $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
      $('help').innerHTML = STATE.split ? '<b>P1</b> WASD · Space overtake · R ERS · C cam  ·  <b>P2</b> Arrows · Enter overtake · / ERS · , cam  ·  <b>Esc</b> pause' : '<b>W/S</b> throttle/brake · <b>A/D</b> steer · <b>Space</b> overtake · <b>R</b> ERS · <b>P</b> box · <b>I</b> pit limiter · <b>C</b> camera · <b>F</b> flashback · <b>[ ]</b> brake bias · <b>F8</b> AI drive · <b>Esc</b> pause';
      hudBanner(type === 'race' ? `<b>${def.event.toUpperCase()}${W.sprint ? ' · SPRINT' : ''}</b> · ${cfg.laps} LAPS` : type === 'quali' ? (cfg.sprintQ ? `<b>SPRINT QUALIFYING · SQ1</b> · ${QK_LAPS} timed laps per part · Mediums in SQ1 and SQ2, Softs in SQ3` : `<b>QUALIFYING · Q1</b> · ${QK_LAPS} timed laps per part · 6 out in Q1 and Q2`) : `<b>TIME TRIAL</b> · ${def.venue}`, '', 4);
      if (W.T.def.layout === 'approximated layout') hudMsg(0, `${def.venue}: approximated layout`, 4);
      $('loading').textContent = 'Preparing shaders';
      await precompileScene();
      STATE.acc = 0; lastT = performance.now();
    } catch (e) { showError(e); }
    $('loading').classList.add('hidden'); $('loading').textContent = 'Building circuit';
  }, 40);
}
// Esc / Start / pause button: pause during a session; while watching the cool-down (results already shown) it
// brings the results screen back, which has Race again / Menu; on a results screen it does nothing.
function escAction() {
  if (STATE.mode !== 'session' || !STATE.W) return;
  if (STATE.replay) { exitReplay(); return; }        // Esc, Start and the touch pause button all leave a replay (never unpause the race behind it)
  if (!STATE.resultsShown) { togglePause(); return; }
  if (STATE.view === 'race' && STATE.W.session.type === 'race') showRaceResults();
}
function togglePause() {
  if (STATE.mode !== 'session') return;
  const online = STATE.W && STATE.W.net;
  if (online) { STATE.overlay = !STATE.overlay; if (STATE.overlay) showPause(); else $('overlay').classList.add('hidden'); return; }
  STATE.paused = !STATE.paused;
  if (STATE.paused) { commStop(); showPause(); } else $('overlay').classList.add('hidden');
}
function showPause() {
  const W = STATE.W, S = W.session, A = SETTINGS.assists, P = W.players[0], online = !!W.net;
  const o = $('overlay'); o.className = 'overlay';
  const end = S.type === 'race' ? `<button data-a="retire">Retire</button>` : `<button data-a="endsess">End session${S.type === 'quali' ? ' · results' : ''}</button>`;
  o.innerHTML = `<div class="card pause"><div class="kicker">${online ? 'ONLINE · RACE CONTINUES' : 'PAUSED'}</div><h2>${W.T.def.event}</h2><div class="sub">${W.T.def.venue} · ${S.type.toUpperCase()}${W.T.def.layout === 'approximated layout' ? ' · approximated layout' : ''}</div>
    <div class="grid2"><div>
    <div class="sec"><label>Driver aids</label>
      <span class="chip ${A.tc ? 'sel' : ''}" data-a="as" data-k="tc">Traction ${['off', 'medium', 'high'][A.tc]}</span><span class="chip ${A.abs ? 'sel' : ''}" data-a="as" data-k="abs">ABS</span><span class="chip ${A.steer ? 'sel' : ''}" data-a="as" data-k="steer">Steering assist</span>
      <span class="chip ${A.autoGear ? 'sel' : ''}" data-a="as" data-k="autoGear">Auto gears</span><span class="chip ${A.autoAero ? 'sel' : ''}" data-a="as" data-k="autoAero">Auto straight mode</span><span class="chip ${A.autoLim ? 'sel' : ''}" data-a="as" data-k="autoLim">Auto pit limiter</span><span class="chip ${A.line ? 'sel' : ''}" data-a="as" data-k="line">Racing line</span></div>
    ${S.type === 'race' ? `<div class="sec"><label>Pit call</label>${[null, 'S', 'M', 'H', 'I', 'W'].map(c => `<span class="chip ${P.pitRequest === c ? 'sel' : ''}" data-a="pit" data-c="${c || ''}">${c ? '<i class="tdot" style="--tc:' + COMPOUNDS[c].color + '"></i>' + COMPOUNDS[c].name : 'Stay out'}</span>`).join('')}</div>` : ''}
    ${S.type === 'race' ? `<div class="sec"><label>Front wing at the stop${(P.damage || 0) > 0.01 ? ' · ' + Math.round(P.damage * 100) + '% damage' : ''}</label>${[['auto', 'Auto (if damaged)'], ['true', 'Replace'], ['false', 'Keep']].map(([v, n]) => `<span class="chip ${String(P.pitWing ?? 'auto') === v ? 'sel' : ''}" data-a="wing" data-v="${v}">${n}</span>`).join('')}</div>` : ''}
    </div><div>
    <div class="sec"><label>Wing level${S.type === 'race' ? ' · locked for the race' : ' · changing it deletes the lap in progress'}</label>${S.type === 'race' || online ? `<span class="chip sel">${WING_NAMES[P.spec.wing + 1]}${(SETTINGS.wing || {})[W.T.id] == null ? ' (auto)' : ''}</span>` : [null, -1, 0, 1].map(w => `<span class="chip ${(SETTINGS.wing || {})[W.T.id] == w ? 'sel' : ''}" data-a="wingl" data-w="${w ?? ''}">${w == null ? 'Auto · ' + WING_NAMES[W.autoWing + 1].split(' ')[0].toLowerCase() : WING_NAMES[w + 1]}</span>`).join('')}</div>
    <div class="sec"><label>ERS deployment</label>${ERS_MODES.map((m, i) => `<span class="chip ${P.ersMode === i ? 'sel' : ''}" data-a="ers" data-i="${i}">${m.name}</span>`).join('')}</div>
    <div class="sec"><label>Camera</label>${CAM_NAMES.map((n, i) => `<span class="chip ${R3.views[0].mode === i ? 'sel' : ''}" data-a="cam" data-i="${i}">${n}</span>`).join('')}</div>
    <div class="sec"><label>Broadcast</label><span class="chip ${SETTINGS.commentary !== false ? 'sel' : ''}" data-a="bc" data-k="commentary">Commentary</span><span class="chip ${SETTINGS.spotter === true ? 'sel' : ''}" data-a="bc" data-k="spotter">Voice spotter</span><span class="chip ${SETTINGS.radar !== false ? 'sel' : ''}" data-a="bc" data-k="radar">Proximity radar</span></div>
    </div></div>
    ${teleTraceHTML(W)}
    <div class="btns"><button class="primary" data-a="resume">Resume</button>${teleBtn(W)}${W.rp && W.rp.count > 60 && W.players.length === 1 ? '<button data-a="replay">Instant replay</button>' : ''}${online ? '' : '<button data-a="restart">Restart</button>'}${end}<button data-a="menu">${online ? 'Leave race' : 'Quit to menu'}</button></div>
    <details><summary>Controls</summary>${controlsTable()}</details></div>`;
  o.onclick = e => {
    const t = e.target.closest('[data-a]'); if (!t) return;
    const a = t.dataset.a;
    if (a === 'resume') togglePause();
    else if (a === 'replay') startReplay();
    else if (a === 'tele') teleDownload(W);
    else if (a === 'as') { toggleAssist(t.dataset.k); showPause(); }
    else if (a === 'pit') { if (P.pitState === 1) { if (t.dataset.c) P.pitRequest = P.nextCompound = t.dataset.c; } else if (!P.pitState) P.pitRequest = t.dataset.c || null; showPause(); }
    else if (a === 'wing') { P.pitWing = t.dataset.v === 'auto' ? null : t.dataset.v === 'true'; showPause(); }
    else if (a === 'ers') { P.ersMode = +t.dataset.i; showPause(); }
    else if (a === 'wingl') {                                   // a setup change: saved for this circuit, the lap in progress doesn't count
      const w = t.dataset.w === '' ? null : +t.dataset.w, M = SETTINGS.wing = SETTINGS.wing || {};
      if (w == null) delete M[W.T.id]; else M[W.T.id] = w; saveSettings();
      if ((w ?? W.autoWing) !== P.spec.wing) { setWing(P.spec, w ?? W.autoWing); P.pcache = null; P.lapValid = false; W.profile = sessionProfile(W); }
      showPause();
    }
    else if (a === 'bc') { const k = t.dataset.k; if (k === 'commentary') toggleCommentary(); else { SETTINGS[k] = k === 'spotter' ? SETTINGS.spotter !== true : SETTINGS.radar === false; saveSettings(); } showPause(); }
    else if (a === 'cam') { R3.views[0].mode = +t.dataset.i; R3.views[0].init = false; SETTINGS.cam = R3.views[0].mode; saveSettings(); showPause(); }
    else if (a === 'restart') startSession(S.type, Object.assign({}, W.cfg, { compiled: null, grid: S.type === 'race' && W.cfg.grid ? W.cfg.grid : undefined }));
    else if (a === 'retire') { for (const p of W.players) if (!p.finished) { p.retired = true; p.retiring = p.d > 0 ? 1 : -1; } STATE.paused = false; STATE.overlay = false; o.classList.add('hidden'); }
    else if (a === 'endsess') { STATE.paused = false; endSolo(); }
    else if (a === 'menu') { if (online) netLeave(); toMenu(online ? 'mp' : 'home'); }
  };
}
// ---------------- Telemetry: CSV download and the last-lap vs best-lap speed trace in the pause menu ----------------
const teleBtn = W => W.players.some(p => p.tele && p.tele.n > 20) ? '<button data-a="tele">Telemetry CSV</button>' : '';
function teleDownload(W) {
  const a = document.createElement('a'), stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  a.href = URL.createObjectURL(new Blob([teleCSV(W)], { type: 'text/csv' })); a.download = `overtake26_${W.T.id}_${W.session.type}_${stamp}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function teleTraceHTML(W) {
  const P = W.players[0], R = P.tele; if (!R) return '';
  const laps = Object.entries(R.laps).map(([k, v]) => ({ lap: +k, ...v })); if (!laps.length) return '';
  const last = laps.reduce((a, b) => b.lap > a.lap ? b : a), best = laps.filter(l => l.valid).reduce((a, b) => !a || b.t < a.t ? b : a, null);
  const Wd = 600, H = 120, L = W.T.L, vTop = 360;
  const line = (lap, col) => { const d = teleLap(P, lap.lap); return `<polyline fill="none" stroke="${col}" stroke-width="1.4" points="${d.d.map((x, i) => (x / L * Wd).toFixed(1) + ',' + (H - d.v[i] * H / vTop).toFixed(1)).join(' ')}"/>`; };
  const pedal = (lap, col) => { const d = teleLap(P, lap.lap); return `<polyline fill="none" stroke="${col}" stroke-width="1" opacity=".8" points="${d.d.map((x, i) => (x / L * Wd).toFixed(1) + ',' + (H + 20 - d.thr[i] * 16).toFixed(1)).join(' ')}"/><polyline fill="none" stroke="var(--red)" stroke-width="1" opacity=".8" points="${d.d.map((x, i) => (x / L * Wd).toFixed(1) + ',' + (H + 40 - d.brk[i] * 16).toFixed(1)).join(' ')}"/>`; };
  const secs = W.T.sectors.map(f => `<line x1="${(f * Wd).toFixed(1)}" x2="${(f * Wd).toFixed(1)}" y1="0" y2="${H + 40}" stroke="var(--line)"/>`).join('');
  const showBest = best && best.lap !== last.lap;
  return `<div class="sec"><label>Speed trace · lap ${last.lap} ${fmtTime(last.t)}${last.valid ? '' : ' (deleted)'}${showBest ? ` <span style="color:var(--purple)">· best lap ${best.lap} ${fmtTime(best.t)}</span>` : ''}</label>
    <svg viewBox="0 0 ${Wd} ${H + 42}" style="width:100%;height:auto;display:block;background:rgba(0,0,0,.25);border-radius:6px">${secs}
    ${[100, 200, 300].map(v => `<text x="3" y="${(H - v * H / vTop - 2).toFixed(0)}" fill="var(--mut)" font-size="9">${v}</text><line x1="0" x2="${Wd}" y1="${(H - v * H / vTop).toFixed(1)}" y2="${(H - v * H / vTop).toFixed(1)}" stroke="var(--line)" stroke-dasharray="2 4"/>`).join('')}
    ${showBest ? line(best, 'var(--purple)') : ''}${line(last, 'var(--acc)')}${pedal(last, 'var(--green)')}</svg>
    <small style="color:var(--mut)">km/h over the lap · below: throttle (green) and brake (red) of the last lap · full data: Telemetry CSV</small></div>`;
}
function endSolo() {
  const W = STATE.W; STATE.resultsShown = true; STATE.paused = true;
  if (W.session.type === 'practice') { toMenu('race'); return; }
  const rows = qualiClassification(W), o = $('overlay'); o.className = 'overlay';
  o.innerHTML = `<div class="card wide"><div class="kicker">${W.cfg.sprintQ ? 'SPRINT QUALIFYING' : 'QUALIFYING'} · CLASSIFICATION</div><h2>${W.T.def.event}</h2><div class="sub">AI laps are simulated flying laps with the same car model as yours.</div>
    <div class="restable">${rows.map(r => `<div class="rr ${r.entry.human ? 'me' : ''}"><span class="p">${r.pos}</span><i class="c" style="background:${r.entry.team.c1}"></i><span class="n">${r.entry.driver.name}<small>${r.entry.team.name}</small></span><span class="t num">${isFinite(r.time) ? fmtTime(r.time) : 'NO TIME'}</span><span class="g num">${r.part < 2 && W.qk ? qkName(W, r.part) : r.pos > 1 && isFinite(r.time) ? '+' + r.gap.toFixed(3) : ''}</span></div>`).join('')}</div>
    <div class="btns">${STATE.weekend ? `<button class="primary" data-a="race">Start the ${W.cfg.sprintQ ? 'Sprint' : 'race'} from this grid</button>` : ''}<button data-a="again">Run qualifying again</button>${teleBtn(W)}<button data-a="menu">Menu</button></div></div>`;
  o.onclick = e => {
    const t = e.target.closest('[data-a]'); if (!t) return;
    if (t.dataset.a === 'race') startSession('race', Object.assign({ grid: rows.map(r => r.entry.idx) }, W.cfg.sprintQ ? { sprint: true, laps: sprintLapsFor(W.T.def, SETTINGS.length) } : {}));
    else if (t.dataset.a === 'again') startSession('quali', W.cfg.sprintQ ? { sprintQ: true, startCompound: 'M' } : null);
    else if (t.dataset.a === 'tele') teleDownload(W);
    else toMenu('home');
  };
}
// Driver of the Day (places gained, with a bonus for the win and the fastest lap, minus penalties) and the fastest pit stop.
function raceAwardsHTML(rows) {
  const run = rows.filter(r => !r.dnf && !r.car.dsq && r.car.posLap), score = r => r.car.posLap[0] - r.pos + (r.pos === 1 ? 4 : 0) + (r.fastest ? 1 : 0) - (r.car.penTotal || 0) / 5;
  if (!run.length) return '';
  const d = run.reduce((a, b) => score(b) > score(a) ? b : a), st = rows.filter(r => r.car.bestStop).sort((a, b) => a.car.bestStop - b.car.bestStop)[0];
  return `<p class="note awards"><b>Driver of the Day</b> ${d.car.driver.name} · P${d.car.posLap[0]} to P${d.pos}${st ? ` &nbsp;|&nbsp; <b>Fastest stop</b> ${st.car.team.name} (${st.car.driver.code}) · ${st.car.bestStop.toFixed(2)} s` : ''}</p>`;
}
// Race analysis on the results screen: every car's place at the end of each lap (dots: new tyres), then your own laps.
function raceAnalysisHTML(W, rows) {
  const run = rows.filter(r => r.car.posLap && r.car.posLap.length > 1), n = Math.max(...run.map(r => r.car.posLap.length)) - 1, me = rows.find(r => r.car.local);
  if (!run.length) return '';
  const Wd = 600, rh = 16, x = l => 62 + l / n * (Wd - 124), y = p => 10 + (p - 0.5) * rh, H = 26 + W.cars.length * rh, every = Math.ceil(n / 12);
  const car = r => {
    const c = r.car, pts = c.posLap.map((p, l) => [x(l), y(p)]), end = pts[pts.length - 1], line = pts.map(p => p.map(v => v.toFixed(1)).join()).join(' ');
    return `<g class="${c.local ? 'me' : ''}"><title>${c.driver.name}: P${c.posLap[0]} on the grid, ${c.dsq ? 'disqualified' : r.dnf ? 'retired' : 'finished P' + r.pos}</title><polyline class="hit" points="${line}"/><polyline points="${line}"/>
      ${c.lapTimes.filter(t => t.fresh && c.posLap[t.lap]).map(t => `<circle cx="${x(t.lap).toFixed(1)}" cy="${y(c.posLap[t.lap])}" r="4" fill="${COMPOUNDS[t.cmp].color}"/>`).join('')}
      <text x="54" y="${pts[0][1] + 4}" text-anchor="end">${c.posLap[0]} ${c.driver.code}</text><text x="${end[0] + 8}" y="${end[1] + 4}">${r.dnf ? 'OUT ' + c.driver.code : c.posLap[c.posLap.length - 1] + ' ' + c.driver.code}</text></g>`;
  };
  const laps = me ? me.car.lapTimes : [], best = Math.min(...laps.filter(l => l.valid).map(l => l.t));
  return `<details class="ana" ${W.res0.ana ? 'open' : ''}><summary>Race analysis</summary><label>Position by lap · dots: new tyres, in the compound's colour</label>
    <svg class="lapchart" viewBox="0 0 ${Wd} ${H}" role="img" aria-label="Position of every car at the end of each lap">${Array.from({ length: n + 1 }, (_, l) => l % every ? '' : `<line x1="${x(l)}" x2="${x(l)}" y1="10" y2="${H - 16}"/><text x="${x(l)}" y="${H - 3}" text-anchor="middle">${l || 'GRID'}</text>`).join('')}
    ${[...run].sort((a, b) => !!a.car.local - !!b.car.local).map(car).join('')}</svg>
    ${laps.length ? `<label>Your laps</label><table class="ctl laps"><tr><th>Lap</th><th>Time</th><th>Place</th><th>Tyre</th></tr>${laps.map(l => `<tr class="${l.valid && l.t === best ? 'best' : ''}"><td>${l.lap}</td><td class="num">${fmtTime(l.t)}${l.valid ? '' : ' (track limits)'}</td><td>${me.car.posLap && me.car.posLap[l.lap] ? 'P' + me.car.posLap[l.lap] : ''}</td><td>${COMPOUNDS[l.cmp].name}${l.fresh ? ' · new' : ''}</td></tr>`).join('')}</table>` : ''}</details>`;
}
function showRaceResults() {
  const W = STATE.W; STATE.resultsShown = true; STATE.view = 'podium'; $('hud').classList.add('hidden'); W.res0 = W.res0 || {};
  const rows = raceClassification(W).filter(r => r.car), o = $('overlay'); o.className = 'overlay clear';
  const season = 'season' in W.res0 ? W.res0.season : (W.res0.season = STATE.season && !W.net && W.players.length === 1 ? seasonApply(W, rows) : null);   // points are added once, however often this screen opens
  showroomPodium(rows.slice(0, 3).map(r => ({ team: r.car.team, driver: r.car.driver })));
  const me = rows.find(r => r.car.local);
  const fmtR = r => r.car.dsq ? 'DSQ' : r.dnf ? 'DNF' : r.pos === 1 ? fmtTime(r.total) : r.lapsDown ? `+${r.lapsDown} lap${r.lapsDown > 1 ? 's' : ''}` : `+${r.gap.toFixed(3)}${r.est ? '*' : ''}`;
  o.innerHTML = `<div class="results"><div class="podium-title"><div class="kicker">${W.sprint ? 'SPRINT' : 'RACE'} RESULT · ${W.session.laps} LAPS</div><h1>${W.T.def.event.toUpperCase()}</h1>
      ${me ? `<div class="you">${me.car.dsq ? 'DSQ' : me.dnf ? 'DNF' : ordinal(me.pos)}<small>${me.car.driver.name}${me.points ? ' · +' + me.points + ' PTS' : ''}</small></div>` : ''}
      <div class="top3">${rows.slice(0, 3).map(r => `<div><b>${r.pos}</b><i style="background:${r.car.team.c1}"></i>${r.car.driver.name}<small>${r.car.team.name}</small></div>`).join('')}</div></div>
    <div class="card wide side">${raceAwardsHTML(rows)}${raceAnalysisHTML(W, rows)}<div class="restable">${rows.map(r => `<div class="rr ${r.car.local ? 'me' : ''} ${r.car.isHuman && !r.car.local ? 'human' : ''}"><span class="p">${r.pos}</span><i class="c" style="background:${r.car.team.c1}"></i><span class="n">${r.car.driver.name}<small>${r.car.team.short}${r.car.style ? ' · ' + styleName(r.car.style) : ''} · ${[...r.car.used].join('-') || '—'} · ${r.car.stops} stop${r.car.stops === 1 ? '' : 's'}${r.car.penServed ? ' · ' + r.car.penServed + 's pen served in pits' : ''}</small></span><span class="t num">${fmtR(r)}${r.car.penalty ? `<i class="penr">+${r.car.penalty}s</i>` : ''}</span><span class="g num">${isFinite(r.car.bestLap) ? fmtTime(r.car.bestLap) : ''}${r.fastest ? '<i class="fl">FL</i>' : ''}</span><span class="pts">${r.points || ''}</span></div>`).join('')}</div>
    ${W.players[0].dsq && !W.players[0].retired ? '<p class="warn">Disqualified: you did not use two different dry tyre compounds (the rule for a dry race).</p>' : ''}
    ${W.fbUsed ? `<p class="note">Flashbacks used: ${W.fbUsed}</p>` : ''}
    <p class="note">Times include unserved time penalties (red). * finishing gap projected from pace when you crossed the line.${W.net ? ' Results update as other players finish.' : ''}</p>
    ${season ? `<p class="note">Championship: you are <b>${ordinal(seasonTable(season, season.team || SETTINGS.team).findIndex(d => d.me) + 1)}</b> with ${season.pts.PLAYER || 0} pts after ${season.races.length} round${season.races.length === 1 ? '' : 's'}.</p>` : ''}
    <div class="btns">${W.sprint && STATE.weekend ? '<button class="primary" data-a="gpq">Go to Grand Prix qualifying</button>' : season ? '<button class="primary" data-a="season">Continue season</button>' : W.net ? '' : '<button class="primary" data-a="again">Race again</button>'}<button data-a="watch">Watch cool-down <small>(Esc: back here)</small></button>${teleBtn(W)}<button data-a="menu">Menu</button></div></div></div>`;
  o.onclick = e => {
    if (e.target.closest('.ana summary')) W.res0.ana = !W.res0.ana;   // stays open when an online result refreshes
    const t = e.target.closest('[data-a]'); if (!t) return;
    if (t.dataset.a === 'again') startSession('race', Object.assign({}, W.cfg, { compiled: null }));
    else if (t.dataset.a === 'season') { STATE.season = false; toMenu('season'); }
    else if (t.dataset.a === 'gpq') weekendStart(W.T.def, true);
    else if (t.dataset.a === 'tele') teleDownload(W);
    else if (t.dataset.a === 'watch') { o.classList.add('hidden'); STATE.view = 'race'; $('hud').classList.remove('hidden'); W.autopilot = true; for (const p of W.players) p.autopilot = true; hudMsg(0, 'Cool-down lap · Esc for the results', 4); }
    else { if (W.net) netLeave(); toMenu(W.net ? 'mp' : 'home'); }
  };
  if (W.net) { clearInterval(STATE.resT); STATE.resT = setInterval(() => { if (STATE.W !== W || !STATE.resultsShown || STATE.view !== 'podium') return clearInterval(STATE.resT); const sc = o.querySelector('.side'); if (sc && W.netResults) { const y = sc.scrollTop; showRaceResults(); const n = o.querySelector('.side'); if (n) n.scrollTop = y; } }, 3000); }
}
function toMenu(page) {
  STATE.mode = 'menu'; STATE.paused = false; STATE.W = null; STATE.resultsShown = false; STATE.split = false; commStop(); COMM.st = null;
  $('overlay').classList.add('hidden'); $('hud').classList.add('hidden'); $('menu').classList.remove('hidden');
  for (const h of HUD.players) h.destroy(); HUD.players = [];
  for (const v of R3.cars) { R3.scene.remove(v.root); disposeCarVisual(v); } R3.cars = [];
  if (AUD.eg) AUD.eg.gain.value = 0;
  if (NET.lobby) NET.lobby.started = false, NET.lobby.inRace = false;
  menuShowCar(); renderMenu(page || MENU.page);
}
function showError(e) {
  console.error(e);
  let b = $('errbox'); if (!b) { b = el('div'); b.id = 'errbox'; document.body.appendChild(b); b.onclick = () => b.remove(); }
  b.textContent = 'Error: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : e) + '\n(click to dismiss)';
}
window.addEventListener('error', e => showError(e.error || e.message));

function controlsTable() {
  const rows = [['Throttle / brake', 'W / S', '↑ / ↓', 'RT / LT'], ['Steer', 'A / D', '← / →', 'Left stick'], ['Overtake mode (when armed)', 'Space', 'Enter', 'A'],
    ['Straight mode (manual aero)', 'X', '.', 'X'], ['ERS mode', 'R', '/', 'B'], ['Gear up / down (manual)', 'E / Q', 'R-Shift / R-Ctrl', 'RB / LB'],
    ['Box call · Soft → Medium → Hard → Inter → Wet → cancel', 'P', "'", 'View'], ['Pit limiter (80 km/h)', 'I', '\\', 'L-stick press'], ['Camera', 'C', ',', 'Y'], ['Reset car to track', 'Backspace', 'Delete', 'D-pad ↓'],
    ['Racing line / aids 1-5', 'L · 1-5', '', 'D-pad ↑'], ['Brake bias rearward / forward', '[ / ]', '', 'D-pad →'], ['Flashback (rewind ~4 s, offline)', 'F', '', 'D-pad ←'],
    ['AI drives your car', 'F8', '', ''], ['Commentary on / off', 'K', '', ''], ['Pause', 'Esc', 'Esc', 'Start']];
  return `<table class="ctl"><tr><th>Action</th><th>Player 1 / solo</th><th>Player 2 (split)</th><th>Gamepad</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td><kbd>${r[1]}</kbd></td><td>${r[2] ? '<kbd>' + r[2] + '</kbd>' : ''}</td><td>${r[3]}</td></tr>`).join('')}</table>
  <p class="note">Solo: arrow keys also drive. Split-screen: with one gamepad connected it drives player 2; with two, pad 1 → P1 and pad 2 → P2. Hold brake when stopped for reverse.</p>`;
}

// ---------------- main menu ----------------
const MENU = { page: 'home', raceMode: 'weekend', mpTab: 'online', joinCode: '' };
function menuShowCar(teamId) { const t = teamById(teamId || SETTINGS.team); showroomCars([{ team: t, driver: t.drivers[1], second: true, pos: [0, 0.08, 0], yaw: 0.6 }]); STATE.view = 'menu'; }
function renderMenu(page) {
  MENU.page = page || MENU.page;
  const team = teamById(SETTINGS.team), m = $('menu'), SCR = '.panel, .rounds, .stand, .garage .teams';
  const keep = !page || page === MENU.prevPage ? [m.scrollTop, ...[...m.querySelectorAll(SCR)].map(e => e.scrollTop)] : null;   // re-rendering the same page (an option clicked): keep every list where it was
  MENU.prevPage = MENU.page;
  const tabs = [['home', 'Home'], ['race', 'Race'], ['season', 'Season'], ['mp', 'Multiplayer'], ['garage', 'Garage'], ['settings', 'Settings'], ['rules', 'Rulebook']];
  m.innerHTML = `<header class="topbar"><div class="logo">OVERTAKE<b>26</b><small>GRAND PRIX SIMULATOR</small></div>
    <nav>${tabs.map(([k, n]) => `<a class="${MENU.page === k ? 'on' : ''}" data-page="${k}">${n}</a>`).join('')}</nav>
    <div class="profile"><i style="background:linear-gradient(135deg,${team.c1} 60%,${team.c2} 60%)"></i><div><b>${SETTINGS.name}</b><small>${team.name} · #${team.drivers[1].num}</small></div>${STATE.pads ? '<span class="pad">🎮 ' + STATE.pads + '</span>' : ''}</div></header>
    <section class="page">${pageHTML(MENU.page)}</section>`;
  m.onclick = menuClick; m.oninput = menuInput;
  if (keep) { m.scrollTop = keep[0]; m.querySelectorAll(SCR).forEach((e, k) => { if (keep[k + 1]) e.scrollTop = keep[k + 1]; }); }
  if (MENU.page === 'race') drawPreview(CALENDAR.find(t => t.id === SETTINGS.track) || CALENDAR[0]);
  if (MENU.page === 'mp' && NET.lobby) { const c = $('chatlog'); if (c) c.scrollTop = 1e6; }
}
const chip = (group, val, label, cur) => `<span class="chip ${String(cur) === String(val) ? 'sel' : ''}" data-set="${group}" data-v="${val}">${label}</span>`;
function trackStrip(sel) {
  return `<div class="rounds">${CALENDAR.map(t => `<div class="rd ${t.id === sel ? 'sel' : ''}" data-track="${t.id}"><span class="no">${t.round ?? '·'}</span><span class="vn">${t.venue}<small>${t.country}${t.date ? ' · ' + raceDay(t) : ''}${t.sprint ? ' · <b class="spr">Sprint</b>' : ''}</small></span><span class="badge ${t.layout !== 'approximated layout' ? 'rec' : ''}">${t.layout === 'survey' ? 'Real data' : t.layout === 'approximated layout' ? 'Approx.' : t.layout}</span></div>`).join('')}</div>`;
}
function pageHTML(p) {
  const def = CALENDAR.find(t => t.id === SETTINGS.track) || CALENDAR[0], A = SETTINGS.assists;
  if (p === 'home') return `<div class="hero"><div class="kicker">2026 SEASON · ${seasonRounds().length} ROUNDS · NEW-ERA RULES</div><h1>Active aero.<br>Electric punch.<br><span>Overtake mode.</span></h1>
      <p>A physics-first Grand Prix simulator: 750 kW hybrid power units, Straight and Corner aero modes, tyre temperature and wear, and full race weekends.</p></div>
    <div class="tiles">
      <div class="tile big" data-go="weekend"><small>RACE WEEKEND</small><b>Grand Prix</b><span>${def.sprint ? 'Sprint weekend' : 'Qualifying then the race'} at ${def.venue}</span></div>
      <div class="tile" data-page="season"><small>CHAMPIONSHIP</small><b>Season</b><span>${((s, R) => s ? (s.round >= R.length ? 'Season complete' : 'Round ' + (s.round + 1) + ' · ' + R[s.round].venue) : 'All ' + R.length + ' rounds, points & standings')(seasonLoad(), seasonRounds())}</span></div>
      <div class="tile" data-go="quick"><small>JUMP IN</small><b>Quick race</b><span>Straight to the grid</span></div>
      <div class="tile" data-go="tt"><small>SOLO</small><b>Time trial</b><span>Chase your best lap</span></div>
      <div class="tile accent" data-page="mp"><small>WITH FRIENDS</small><b>Multiplayer</b><span>Online lobby or split-screen</span></div>
      <div class="tile" data-page="garage"><small>YOUR TEAM</small><b>Garage</b><span>${teamById(SETTINGS.team).name}</span></div>
    </div>`;
  if (p === 'race') {
    const laps = raceLapsFor(def, SETTINGS.length), pb = +(localStorage.getItem(pbKey(def.id)) || 0);
    return `<div class="two">${trackStrip(def.id)}<div class="panel">
      <div class="seg">${[['weekend', 'Grand Prix weekend'], ['quick', 'Quick race'], ['tt', 'Time trial']].map(([k, n]) => `<a class="${MENU.raceMode === k ? 'on' : ''}" data-rmode="${k}">${n}</a>`).join('')}</div>
      <div class="evhead"><div><div class="kicker">ROUND ${def.round ?? '–'} · ${def.country.toUpperCase()}${def.date ? ' · ' + raceDay(def).toUpperCase() : ''}${def.sprint ? ' · SPRINT WEEKEND' : ''}</div><h2>${def.event}</h2></div><span class="badge ${def.layout === 'reconstructed' ? 'rec' : ''}">${def.layout}</span></div>
      <div class="evbody"><canvas id="preview" width="760" height="560"></canvas><div class="facts">
        <div><b class="num">${(def.lengthM / 1000).toFixed(3)}</b><span>km lap</span></div><div><b class="num">${def.laps}</b><span>race laps</span></div>${def.sprint ? `<div><b class="num">${sprintFullLaps(def)}</b><span>sprint laps</span></div>` : ''}<div><b class="num">${pb ? fmtTime(pb) : '—'}</b><span>your best</span></div></div></div>
      <div class="sec"><label>Weather</label>${Object.entries(WEATHER).map(([k, w]) => chip('weather', k, w.label, SETTINGS.weather || 'clear')).join('')}${WEATHER[SETTINGS.weather] && WEATHER[SETTINGS.weather].wet ? '<span class="hint">Wet track: slicks are auto-swapped for the right wet tyre</span>' : ''}</div>
      ${MENU.raceMode !== 'tt' ? `<div class="sec"><label>Race length · ${laps} laps</label>${['3', '5', '10', '25%', '50%', '100%'].map(v => chip('length', v, v.endsWith('%') ? v : v + ' laps', SETTINGS.length)).join('')}</div>
      <div class="sec row"><div><label>AI difficulty</label>${['Easy', 'Medium', 'Hard', 'Expert'].map((n, i) => chip('difficulty', i, n, SETTINGS.difficulty)).join('')}</div><div><label>Tyre wear</label>${chip('wear', 'scaled', 'Scaled', SETTINGS.wear)}${chip('wear', 'real', 'Realistic', SETTINGS.wear)}</div><div><label>Damage</label>${chip('damage', 'on', 'On', SETTINGS.damage || 'on')}${chip('damage', 'off', 'Off', SETTINGS.damage || 'on')}</div><div><label>Formation lap</label>${chip('formation', 'on', 'On', SETTINGS.formation || 'on')}${chip('formation', 'off', 'Off', SETTINGS.formation || 'on')}</div></div>
      <div class="sec row"><div><label>Starting tyre</label>${['S', 'M', 'H', 'I', 'W'].map(c => chip('startCompound', c, `<i class="tdot" style="--tc:${COMPOUNDS[c].color}"></i>${COMPOUNDS[c].name}`, SETTINGS.startCompound)).join('')}</div><div><label>Fuel</label>${chip('fuel', 'lean', 'Lean', SETTINGS.fuel)}${chip('fuel', 'std', 'Standard', SETTINGS.fuel)}${chip('fuel', 'safe', 'Safe', SETTINGS.fuel)}</div></div>
      ${MENU.raceMode === 'quick' ? `<div class="sec"><label>Grid slot</label>${chip('startPos', 0, 'By pace', SETTINGS.startPos)}${[1, 5, 10, 15, 22].map(p => chip('startPos', p, 'P' + p, SETTINGS.startPos)).join('')}</div>` : ''}` :
      `<div class="sec"><label>Tyre</label>${['S', 'M', 'H', 'I', 'W'].map(c => chip('startCompound', c, `<i class="tdot" style="--tc:${COMPOUNDS[c].color}"></i>${COMPOUNDS[c].name}`, SETTINGS.startCompound)).join('')}</div>`}
      <div class="sec"><label>Driver aids</label>${chip('tc', 0, 'TC off', A.tc)}${chip('tc', 1, 'TC medium', A.tc)}${chip('tc', 2, 'TC high', A.tc)}<span class="chip ${A.abs ? 'sel' : ''}" data-as="abs">ABS</span><span class="chip ${A.steer ? 'sel' : ''}" data-as="steer">Steering assist</span><span class="chip ${A.autoGear ? 'sel' : ''}" data-as="autoGear">Auto gears</span><span class="chip ${A.autoAero ? 'sel' : ''}" data-as="autoAero">Auto aero</span><span class="chip ${A.autoLim ? 'sel' : ''}" data-as="autoLim">Auto pit limiter</span><span class="chip ${A.line ? 'sel' : ''}" data-as="line">Line</span></div>
      <button class="primary go" data-start="1">${MENU.raceMode === 'weekend' ? (def.sprint ? 'Start Sprint qualifying' : 'Start qualifying') : MENU.raceMode === 'quick' ? 'Start race' : 'Start time trial'} <span>›</span></button></div></div>`;
  }
  if (p === 'mp') return mpHTML(def);
  if (p === 'season') return seasonHTML();
  if (p === 'garage') {
    const team = teamById(SETTINGS.team);
    return `<div class="two garage"><div class="teams">${TEAMS.map(t => `<div class="team ${t.id === team.id ? 'sel' : ''}" data-team="${t.id}"><i style="background:linear-gradient(135deg,${t.c1} 55%,${t.c2} 55%,${t.c2} 70%,${t.c3 || '#fff'} 70%)"></i><b>${t.name}</b><small>${t.drivers.map(d => d.name).join(' · ')}</small><span class="perf"><em style="width:${Math.max(4, 100 - teamGap(t) * 45).toFixed(0)}%"></em></span></div>`).join('')}</div>
      <div class="panel"><div class="kicker">YOUR SEAT · #${team.drivers[1].num}</div><h2>${team.name}</h2><p class="note">You take the second seat. Teammate: <b>${team.drivers[0].name}</b>. The bar shows the car's one-lap pace against the field.</p>
      <div class="sec row"><div><label>Driver name</label><input type="text" id="inName" aria-label="Driver name" value="${SETTINGS.name.replace(/"/g, '')}" maxlength="20"></div><div><label>Code</label><input type="text" id="inCode" aria-label="Driver code" value="${SETTINGS.code}" maxlength="3"></div></div>
      <div class="sec"><label>Livery</label><div class="liv"><i style="background:${team.c1}"></i><i style="background:${team.c2}"></i><i style="background:${team.c3 || '#fff'}"></i><span>${(team.pattern || 'sweep').toUpperCase()} · ${(team.finish || 'gloss').toUpperCase()}</span></div></div>
      <p class="note">All teams, drivers and sponsors are fictional.</p></div></div>`;
  }
  if (p === 'settings') {
    const P2 = SETTINGS.p2.assists;
    return `<div class="two"><div class="panel">
      <div class="sec"><label>Graphics quality ${SETTINGS.quality !== R3.quality ? '<em class="warn">· reload to apply</em>' : ''}</label>${['low', 'medium', 'high', 'ultra'].map(q => chip('quality', q, q[0].toUpperCase() + q.slice(1), SETTINGS.quality)).join('')}<p class="note">Low: no shadows · Medium: shadows · High: film picture (reflections in the wet, motion blur, lens blur, glow) · Ultra: the same with 4K shadows and 2× resolution.</p>${SETTINGS.quality !== R3.quality ? '<button data-act="reload">Reload now</button>' : ''}</div>
      <div class="sec row"><div><label>Photo sky & textures</label>${chip('photo', 'true', 'On', String(SETTINGS.photo !== false))}${chip('photo', 'false', 'Off', String(SETTINGS.photo !== false))}</div><div><label>Dynamic resolution</label>${chip('dynRes', 'true', 'On', String(SETTINGS.dynRes !== false))}${chip('dynRes', 'false', 'Off', String(SETTINGS.dynRes !== false))}</div><div><label>Car model</label>${chip('carModel', 'true', 'Detailed', String(SETTINGS.carModel !== false))}${chip('carModel', 'false', 'Classic', String(SETTINGS.carModel !== false))}</div></div>
      <div class="sec row"><div><label>Sun glare</label>${chip('glare', 'true', 'On', String(SETTINGS.glare !== false))}${chip('glare', 'false', 'Off', String(SETTINGS.glare !== false))}</div><div><label>Motion blur</label>${chip('mblur', 'true', 'On', String(SETTINGS.mblur !== false))}${chip('mblur', 'false', 'Off', String(SETTINGS.mblur !== false))}</div></div>
      <div class="sec row"><div><label>Race commentary</label>${chip('commentary', 'true', 'On', String(SETTINGS.commentary !== false))}${chip('commentary', 'false', 'Off', String(SETTINGS.commentary !== false))}</div><div><label>Voice spotter</label>${chip('spotter', 'true', 'On', String(SETTINGS.spotter === true))}${chip('spotter', 'false', 'Off', String(SETTINGS.spotter === true))}</div><div><label>Proximity radar</label>${chip('radar', 'true', 'On', String(SETTINGS.radar !== false))}${chip('radar', 'false', 'Off', String(SETTINGS.radar !== false))}</div></div>
      <div class="sec row"><div><label>Mirrors (onboard cams)</label>${[['true', 'On'], ['panel', 'On + panel in cockpit'], ['false', 'Off']].map(([v, n]) => chip('mirror', v, n, String(SETTINGS.mirror ?? true))).join('')}</div><div><label>Gamepad rumble</label>${chip('rumble', 'true', 'On', String(SETTINGS.rumble !== false))}${chip('rumble', 'false', 'Off', String(SETTINGS.rumble !== false))}</div><div><label>Ghost car</label>${chip('ghost', 'true', 'On', String(SETTINGS.ghost !== false))}${chip('ghost', 'false', 'Off', String(SETTINGS.ghost !== false))}</div><div><label>Pit stop camera</label>${chip('pitCam', 'true', 'On', String(SETTINGS.pitCam !== false))}${chip('pitCam', 'false', 'Off', String(SETTINGS.pitCam !== false))}</div></div>
      <p class="note">Photo assets: CC0 HDRI skies and ground textures from Poly Haven (~10 MB, cached by the browser). The Detailed car is modelled in code to 2026 sizes and painted in each team's livery; Classic is the simple car for slow computers. Dynamic resolution lowers render scale on slower GPUs to keep 60 fps.</p>
      <div class="sec"><label>Volume</label>${[0, 0.25, 0.55, 0.85].map((v, i) => chip('volume', v, ['Off', 'Low', 'Medium', 'High'][i], SETTINGS.volume)).join('')}</div>
      <div class="sec row"><div><label>Cockpit field of view</label>${[[56, 'Narrow'], [66, 'Standard'], [76, 'Wide']].map(([v, n]) => chip('cockpitFov', v, n, SETTINGS.cockpitFov || 66)).join('')}</div><div><label>Halo pillar in cockpit</label>${chip('pillar', 'true', 'On', String(SETTINGS.pillar !== false))}${chip('pillar', 'false', 'Off', String(SETTINGS.pillar !== false))}</div></div>
      <div class="sec"><label>Default camera</label>${CAM_NAMES.map((n, i) => chip('cam', i, n, SETTINGS.cam)).join('')}</div>
      <div class="sec"><label>Steering wheel & pedals</label><p class="note">${SETTINGS.wheel.on ? 'Calibrated: ' + SETTINGS.wheel.id.slice(0, 48) : 'Browsers expose wheels with arbitrary axis layouts, so calibrate once (any USB wheel the browser sees as a gamepad). Tip: turn the steering assist off when using a wheel. Force feedback is not available in browsers.'}</p><button data-act="wheelcal">Calibrate wheel</button>${SETTINGS.wheel.on ? ' <button data-act="wheeloff">Disable wheel</button>' : ''}</div>
      <div class="sec"><label>Player 2 aids (split-screen)</label>${[0, 1, 2].map(v => `<span class="chip ${P2.tc === v ? 'sel' : ''}" data-p2tc="${v}">TC ${['off', 'med', 'high'][v]}</span>`).join('')}${['abs', 'steer', 'autoGear', 'autoAero', 'autoLim'].map(k => `<span class="chip ${P2[k] ? 'sel' : ''}" data-p2as="${k}">${{ abs: 'ABS', steer: 'Steering assist', autoGear: 'Auto gears', autoAero: 'Auto aero', autoLim: 'Auto pit limiter' }[k]}</span>`).join('')}</div>
      </div><div class="panel">${controlsTable()}</div></div>`;
  }
  if (p === 'rules') return `<div class="two"><div class="panel"><div class="kicker">2026-STYLE REGULATIONS</div><h2>What is modelled</h2><ul class="list">${REG_ASSUMPTIONS.map(a => `<li>${a}</li>`).join('')}</ul></div>
    <div class="panel"><div class="kicker">CIRCUIT DATA</div><h2>Tracks are data</h2><p class="note">Every circuit is a JSON object (centre-line, width, elevation, kerbs, sectors, pit lane, aero zones). Export one, edit it or paste real centre-line data, and load it back.</p>
    <p class="note">All 25 circuits use real data. 15 centre-lines and widths come from the TUMFTM racetrack-database by the Technical University of Munich, LGPL-3.0 — github.com/TUMFTM/racetrack-database (downsampled, widened by 1 m per side). Melbourne, Jeddah, Miami, Monaco, Madrid, Baku, Singapore, Las Vegas, Lusail and Yas Marina use current layouts rebuilt from OpenF1 position data (openf1.org) of the 2026 (Yas Marina: 2025) qualifying sessions: the fastest laps were averaged, limited to physically possible curvature for the speeds the real cars carried, and converted from the racing line back to a centre-line. Elevation for every circuit comes from the same OpenF1 data. Track widths there, run-off and scenery are approximations. Banking is modelled at Zandvoort (turns 3 and 14).</p>
    <p class="note">Weather: light rain ≈ intermediate conditions, heavy rain ≈ full-wet conditions. Slicks lose up to ~55% grip in standing water; intermediates are best on a damp track, full wets in heavy rain; wet tyres overheat and wear fast on a dry track. Kerbs and grass get slippery. The two-compound rule does not apply in a wet race.</p>
    <p class="note"><b>Penalties.</b> Track limits: three warnings (black-and-white flag on the third), then a 5 s time penalty for every further offence. Exceeding the VSC delta twice and ignoring blue flags also earn 5 s. So does going over 80 km/h in the pit lane, with 10 s more at 20 km/h or more over the limit: press <b>I</b> for the limiter, or turn on the automatic one under driver aids. You drive the pit lane yourself: steer in, stop on the marks of your own box and drive out again. Crossing the solid entry or exit line, blocking the fast lane, pulling out in front of a car or hitting one costs 5 s; driving the wrong way costs 10 s. An unserved penalty shows as <b>+5s PEN</b> in your timing panel and on the tower; it is served by waiting in the pit box at your next stop, otherwise it is added to your race time at the flag.</p>
    <p class="note"><b>Flags & Virtual Safety Car.</b> Yellow: a car is stopped ahead — no overtaking (the AI obeys). Blue: a car a lap ahead is right behind you — let it by. A heavy crash or a stopped car brings out the VSC: hold the delta speed shown in the coach box, no overtaking. AI cars can retire with mechanical failures.</p>
    <p class="note"><b>Safety Car.</b> A heavy crash (or some mechanical failures) brings out the Safety Car: it picks up the leader, the field queues behind it, nobody may overtake — a pass must be handed back within ~6 s or it costs 5 s. Stops under the Safety Car are cheap, so the AI takes them. "Safety Car in this lap" warns of the restart; racing resumes when the leader crosses the line.</p>
    <p class="note"><b>Replay, mirror, rumble.</b> The pause menu has an instant replay of the last 90 s (TV, chase, T-cam, helicopter, onboard and rear cameras, 1×/0.5×/0.25×, any car). Onboard cameras show a rear-view mirror. Gamepads rumble on kerbs, lock-ups, wheelspin and impacts (browsers cannot drive wheel force feedback). Mirror, rumble and ghost can be switched off in Settings.</p>
    <p class="note"><b>Damage.</b> Heavy contact damages the front wing (less downforce, understeer); a new wing at your next stop costs a few seconds. A very hard impact ends your race. Damage can be switched off on the Race page.</p>
    <p class="note"><b>Changeable weather.</b> A shower arrives during the session: listen to the radio, watch the crossover (intermediates beat slicks above ~22% track water, full wets above ~66%) and time your stops. The track dries slower than it gets wet.</p>
    <p class="note"><b>Flashback</b> (F, offline only) rewinds the last ~4 s. In practice and qualifying it invalidates the lap. <b>Brake bias</b> ([ and ]) moves the front share of braking 0.5% at a time. <b>Season</b>: every round of the calendar in order with drivers' and constructors' standings saved in your browser. <b>Time trial ghost</b>: your best lap per circuit is replayed as a translucent car.</p>
    <p class="note">Photographic sky and ground textures from Poly Haven (CC0), loaded at runtime from dl.polyhaven.org; the game falls back to procedural textures offline.</p>
    <div class="btns"><button data-act="export">Export ${def.venue} JSON</button><button data-act="import">Load track JSON…</button></div>
    <p class="note">Constants: min mass ${REGS.minMassKg} kg · ICE ${REGS.iceKW} kW · MGU-K ${REGS.mguKkW} kW · store ${REGS.esCapacityMJ} MJ · harvest ${REGS.harvestPerLapMJ} MJ/lap · Corner ClA ${REGS.aero.corner.ClA}/CdA ${REGS.aero.corner.CdA} · Straight ClA ${REGS.aero.straight.ClA}/CdA ${REGS.aero.straight.CdA}</p></div></div>`;
  return '';
}
function mpHTML(def) {
  const L = NET.lobby, mp = SETTINGS.mp;
  const tabs = `<div class="seg">${[['online', 'Online'], ['split', 'Split-screen']].map(([k, n]) => `<a class="${MENU.mpTab === k ? 'on' : ''}" data-mptab="${k}">${n}</a>`).join('')}</div>`;
  if (MENU.mpTab === 'split') {
    const t2 = teamById(SETTINGS.p2.team);
    return `<div class="two">${trackStrip(def.id)}<div class="panel">${tabs}<div class="kicker">TWO PLAYERS · ONE SCREEN</div><h2>${def.event}</h2>
      <div class="sec row"><div><label>Player 1</label><div class="pl"><i style="background:${teamById(SETTINGS.team).c1}"></i>${SETTINGS.name} · ${teamById(SETTINGS.team).short}</div><p class="note">Keys: WASD, Space, R, C</p></div>
      <div><label>Player 2 name</label><input type="text" id="inP2" aria-label="Player 2 name" value="${SETTINGS.p2.name.replace(/"/g, '')}" maxlength="20"><p class="note">Keys: arrows, Enter, /, ,</p></div></div>
      <div class="sec"><label>Player 2 team</label><div class="minit">${TEAMS.map(t => `<i class="${t.id === t2.id ? 'sel' : ''}" data-p2team="${t.id}" title="${t.name}" style="background:linear-gradient(135deg,${t.c1} 60%,${t.c2} 60%)"></i>`).join('')}</div></div>
      <div class="sec row"><div><label>Race length</label>${['3', '5', '10', '25%'].map(v => chip('length', v, v.endsWith('%') ? v : v + ' laps', SETTINGS.length)).join('')}</div><div><label>AI field</label>${chip('mpai', 'on', '20 AI cars', mp.ai ? 'on' : 'off')}${chip('mpai', 'off', 'Just us', mp.ai ? 'on' : 'off')}</div></div>
      <div class="sec"><label>Grid</label>${[['mid', 'Mid-pack'], ['back', 'Back'], ['front', 'Front'], ['pace', 'By pace']].map(([k, n]) => chip('mpgrid', k, n, mp.grid)).join('')}</div>
      <p class="note">${STATE.pads} gamepad${STATE.pads === 1 ? '' : 's'} detected. One pad → player 2; two pads → one each.</p>
      <button class="primary go" data-act="split">Start split-screen race <span>›</span></button></div></div>`;
  }
  if (!L) {
    return `<div class="two">${trackStrip(def.id)}<div class="panel">${tabs}<div class="kicker">ONLINE · PEER-TO-PEER</div><h2>Race your friends</h2>
      <p class="note">One player hosts and shares a 5-letter room code. The host runs race control and the AI field; each player's car is simulated on their own machine.</p>
      <div class="sec row"><div><label>Your name</label><input type="text" id="inName" aria-label="Driver name" value="${SETTINGS.name.replace(/"/g, '')}" maxlength="20"></div><div><label>Connection</label>${chip('mptr', 'peer', 'Internet', mp.transport)}${chip('mptr', 'local', 'This device', mp.transport)}</div></div>
      <div class="cards2"><div class="sub-card"><b>Host a lobby</b><p class="note">Uses the track selected on the left.</p><button class="primary" data-act="host">Create lobby</button></div>
      <div class="sub-card"><b>Join a lobby</b><input type="text" id="inJoin" aria-label="Room code" placeholder="ROOM CODE" maxlength="5" value="${MENU.joinCode}" style="text-transform:uppercase;letter-spacing:.3em;font-weight:800"><button class="primary" data-act="join">Join</button></div></div>
      <p class="note">Internet play connects through the free public PeerJS broker (only to exchange connection details) and Google STUN; strict corporate/mobile NATs can block direct connections. "This device" links two windows/tabs of this page for local testing.</p>
      <details><summary>Advanced</summary><label>Custom PeerJS server (optional)</label><input type="text" id="inPeerHost" aria-label="Custom PeerJS server" value="${mp.peerHost}" placeholder="https://your-peer-server.example:9000/"></details></div></div>`;
  }
  const host = L.role === 'host', me = host ? L.me : L.players.find(p => p.id === L.myId);
  const cfg = L.cfg || {}, tdef = CALENDAR.find(t => t.id === cfg.track) || def;
  return `<div class="two lobby"><div class="panel"><div class="kicker">LOBBY · ${L.kind === 'local' ? 'THIS DEVICE' : 'INTERNET'}</div>
      <div class="code"><small>ROOM CODE</small><b>${L.code}</b>${host ? '<button data-act="copy">Copy</button>' : ''}</div>
      <div class="status ${/Error|Refused|left/.test(L.status) ? 'bad' : ''}">${L.status || ''}${L.ping != null ? ' · ' + L.ping + ' ms' : ''}</div>
      <div class="plist">${(L.players || []).map(p => { const t = teamById(p.team); return `<div class="pl ${p.id === (host ? 'host' : L.myId) ? 'me' : ''}"><i style="background:linear-gradient(135deg,${t.c1} 60%,${t.c2} 60%)"></i><b>${p.name}</b><small>${t.short}${p.host ? ' · HOST' : ''}</small><span class="rdy ${p.ready ? 'on' : ''}">${p.ready ? 'READY' : 'NOT READY'}</span></div>`; }).join('')}</div>
      <div class="chat"><div id="chatlog">${(L.chat || []).map(c => c.sys ? `<div class="sys">${c.text}</div>` : `<div><b>${c.name}:</b> ${c.text.replace(/</g, '&lt;')}</div>`).join('')}</div><input type="text" id="inChat" aria-label="Chat message" placeholder="Say something… (Enter)" maxlength="140"></div>
      <div class="btns">${host ? `<button class="primary go" data-act="mpstart" ${L.players.length < 1 ? 'disabled' : ''}>Start race (${L.players.length} driver${L.players.length === 1 ? '' : 's'}) <span>›</span></button>` : `<button class="primary" data-act="ready">${me && me.ready ? 'Not ready' : 'Ready'}</button>`}<button data-act="leave">Leave</button></div></div>
    <div class="panel"><div class="kicker">RACE SETTINGS ${host ? '' : '· SET BY HOST'}</div><h2>${tdef.event}</h2>
      ${host ? `<div class="sec"><label>Circuit</label><select id="selTrack" aria-label="Circuit">${CALENDAR.map(t => `<option value="${t.id}" ${t.id === cfg.track ? 'selected' : ''}>${t.round ?? ''} · ${t.venue}</option>`).join('')}</select></div>
      <div class="sec"><label>Laps</label>${['3', '5', '10', '25%'].map(v => chip('lcfg-laps', v, v.endsWith('%') ? v : v + ' laps', cfg.laps)).join('')}</div>
      <div class="sec row"><div><label>AI field</label>${chip('lcfg-ai', 'true', 'On', String(cfg.ai))}${chip('lcfg-ai', 'false', 'Humans only', String(cfg.ai))}</div><div><label>AI difficulty</label>${['Easy', 'Med', 'Hard', 'Expert'].map((n, i) => chip('lcfg-difficulty', i, n, cfg.difficulty)).join('')}</div></div>
      <div class="sec"><label>Weather</label>${Object.entries(WEATHER).map(([k, w]) => chip('lcfg-weather', k, w.label, cfg.weather || 'clear')).join('')}</div>
      <div class="sec"><label>Human grid slots</label>${[['mid', 'Mid-pack'], ['back', 'Back'], ['front', 'Front'], ['pace', 'By pace']].map(([k, n]) => chip('lcfg-grid', k, n, cfg.grid)).join('')}</div>` :
      `<p class="note">${tdef.venue} · ${cfg.laps} laps · AI ${cfg.ai ? 'on (' + ['easy', 'medium', 'hard', 'expert'][cfg.difficulty] + ')' : 'off'} · grid: ${cfg.grid}</p>`}
      <div class="sec"><label>Your team</label><div class="minit">${TEAMS.map(t => `<i class="${t.id === SETTINGS.team ? 'sel' : ''}" data-team="${t.id}" title="${t.name}" style="background:linear-gradient(135deg,${t.c1} 60%,${t.c2} 60%)"></i>`).join('')}</div></div>
      <p class="note">Up to ${NET_MAX} drivers. Each human takes a seat in their chosen team (teammates allowed). Pause does not stop an online race.</p></div></div>`;
}
function lobbyChanged() { if (STATE.mode === 'menu' && MENU.page === 'mp') { const ch = document.activeElement && document.activeElement.id; const v = ch && $(ch) ? $(ch).value : null; renderMenu('mp'); if (ch && $(ch)) { $(ch).value = v; $(ch).focus(); } } }
function menuInput(e) {
  if (e.target.id === 'inName') { SETTINGS.name = netTxt(e.target.value.trim(), 20) || 'Player'; SETTINGS.mp.name = SETTINGS.name; saveSettings(); }
  if (e.target.id === 'inCode') { SETTINGS.code = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 3) || 'YOU'; saveSettings(); }
  if (e.target.id === 'inP2') { SETTINGS.p2.name = netTxt(e.target.value.trim(), 20) || 'Player 2'; SETTINGS.p2.code = SETTINGS.p2.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'P2'; saveSettings(); }
  if (e.target.id === 'inJoin') MENU.joinCode = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (e.target.id === 'inPeerHost') { SETTINGS.mp.peerHost = netTxt(e.target.value.trim(), 80); saveSettings(); }
  if (e.target.id === 'selTrack' && NET.lobby) { NET.lobby.cfg.track = e.target.value; SETTINGS.track = e.target.value; lobbySync(); }
}
addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target && e.target.id === 'inChat') { netChat(e.target.value.trim()); e.target.value = ''; }
  if (e.key === 'Enter' && e.target && e.target.id === 'inJoin') menuClick({ target: document.querySelector('[data-act="join"]') });
});
function menuClick(e) {
  const t = e.target.closest && e.target.closest('[data-page],[data-track],[data-team],[data-set],[data-as],[data-go],[data-rmode],[data-mptab],[data-act],[data-start],[data-p2team],[data-p2tc],[data-p2as]'); if (!t) return;
  const d = t.dataset; initAudio();
  if (d.page) { renderMenu(d.page); return; }
  if (d.track) { SETTINGS.track = d.track; saveSettings(); if (NET.lobby && NET.lobby.role === 'host') { NET.lobby.cfg.track = d.track; lobbySync(); } else renderMenu(); return; }
  if (d.team) { SETTINGS.team = d.team; saveSettings(); menuShowCar(); netUpdateMe(); renderMenu(); return; }
  if (d.p2team) { SETTINGS.p2.team = d.p2team; saveSettings(); menuShowCar(d.p2team); renderMenu(); return; }
  if (d.p2tc) { SETTINGS.p2.assists.tc = +d.p2tc; saveSettings(); renderMenu(); return; }
  if (d.p2as) { SETTINGS.p2.assists[d.p2as] = !SETTINGS.p2.assists[d.p2as]; saveSettings(); renderMenu(); return; }
  if (d.rmode) { MENU.raceMode = d.rmode; renderMenu(); return; }
  if (d.mptab) { MENU.mpTab = d.mptab; renderMenu(); return; }
  if (d.go) { MENU.raceMode = d.go; if (d.go === 'weekend' || d.go === 'quick' || d.go === 'tt') renderMenu('race'); return; }
  if (d.set) {
    const k = d.set, v = d.v;
    if (k.startsWith('lcfg-')) { const key = k.slice(5); NET.lobby.cfg[key] = key === 'ai' ? v === 'true' : key === 'difficulty' ? +v : v; lobbySync(); return; }
    if (k === 'tc') SETTINGS.assists.tc = +v; else if (k === 'mptr') SETTINGS.mp.transport = v; else if (k === 'mpai') SETTINGS.mp.ai = v === 'on'; else if (k === 'mpgrid') SETTINGS.mp.grid = v;
    else if (k === 'mirror') SETTINGS.mirror = v === 'panel' ? v : v === 'true'; else if (k === 'cockpitFov') SETTINGS.cockpitFov = +v;
    else if (k === 'pillar' || k === 'rumble' || k === 'ghost' || k === 'pitCam' || k === 'glare' || k === 'mblur' || k === 'commentary' || k === 'spotter' || k === 'radar') SETTINGS[k] = v === 'true';
    else if (k === 'carModel') { SETTINGS.carModel = v === 'true'; if (SETTINGS.carModel) loadCarModels(); menuShowCar(); }
    else if (k === 'photo' || k === 'dynRes') { SETTINGS[k] = v === 'true'; if (k === 'dynRes' && !SETTINGS.dynRes && R3.renderer) { R3.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, R3.q.pr)); onResize(); } }
    else SETTINGS[k] = ['difficulty', 'startPos', 'volume', 'cam'].includes(k) ? +v : v;
    if (k === 'volume' && AUD.master) AUD.master.gain.value = +v;
    saveSettings(); renderMenu(); return;
  }
  if (d.as) { SETTINGS.assists[d.as] = !SETTINGS.assists[d.as]; saveSettings(); renderMenu(); return; }
  if (d.start) { STATE.season = false; STATE.weekend = MENU.raceMode === 'weekend'; if (MENU.raceMode === 'weekend') weekendStart(CALENDAR.find(x => x.id === SETTINGS.track)); else startSession(MENU.raceMode === 'quick' ? 'race' : 'practice'); return; }
  const def = CALENDAR.find(x => x.id === SETTINGS.track) || CALENDAR[0];
  switch (d.act) {
    case 'reload': location.reload(); break;
    case 'season-new': seasonNew(); renderMenu('season'); break;
    case 'season-reset': if (confirmReset()) { localStorage.removeItem(SEASON_KEY); renderMenu('season'); } break;
    case 'season-go': { const s = seasonLoad(); if (!s || s.round >= seasonRounds().length) break; if (s.team && s.team !== SETTINGS.team) { SETTINGS.team = s.team; saveSettings(); }
      const r = seasonRounds()[s.round]; SETTINGS.track = r.id; STATE.season = true; STATE.weekend = true; MENU.raceMode = 'weekend'; saveSettings(); weekendStart(r, s.sp && s.sp.id === r.id); break; }
    case 'wheeloff': SETTINGS.wheel.on = false; saveSettings(); renderMenu(); break;
    case 'wheelcal': wheelWizard(); break;
    case 'host': netHost(SETTINGS.mp.transport); break;
    case 'join': { const code = ($('inJoin') && $('inJoin').value || '').trim(); if (code.length >= 4) netJoin(code, SETTINGS.mp.transport); break; }
    case 'leave': netLeave(); renderMenu('mp'); break;
    case 'copy': navigator.clipboard && navigator.clipboard.writeText(NET.lobby.code); break;
    case 'ready': { const L = NET.lobby; L.ready = !L.ready; netUpdateMe(); break; }
    case 'mpstart': netStartRace(); break;
    case 'split': {
      const humans = [{ id: 'p1', name: SETTINGS.name, code: SETTINGS.code, team: SETTINGS.team, local: true }, { id: 'p2', name: SETTINGS.p2.name, code: SETTINGS.p2.code, team: SETTINGS.p2.team, local: true }];
      const cfg = { humans, laps: raceLapsFor(def, SETTINGS.length), humanGrid: SETTINGS.mp.grid, onlyHumans: !SETTINGS.mp.ai, startCompound2: 'M' };
      const entries = buildEntries(cfg); cfg.grid = makeGrid(cfg, entries); if (cfg.onlyHumans) cfg.grid = cfg.grid.filter(i => entries[i].human);
      STATE.weekend = false; startSession('race', cfg); break;
    }
    case 'export': { const blob = new Blob([JSON.stringify(def, null, 1)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = def.id + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); break; }
    case 'import': {
      const fi = $('fileIn'); fi.value = '';
      fi.onchange = () => { const f = fi.files[0]; if (!f) return; if (f.size > 5e6) return showError(new Error('This circuit file is larger than 5 MB')); f.text().then(txt => {
        try {
          const dd = JSON.parse(txt), list = (Array.isArray(dd) ? dd : [dd]).slice(0, 40).map(safeDef);
          for (const tr of list) {
            if (CALENDAR.some(c => c.id === tr.id && !c.custom)) tr.id += '-custom';   // an edited copy never replaces a championship circuit
            tr.event = tr.event || tr.id; tr.venue = tr.venue || tr.id; tr.country = tr.country || ''; tr.layout = tr.layout || 'imported'; tr.laps = tr.laps || 50; tr.round = tr.round ?? 99; tr.custom = true;
            TRACK_CACHE.delete(tr.id); compileTrack(tr); const k = CALENDAR.findIndex(c => c.id === tr.id); if (k >= 0) CALENDAR[k] = tr; else CALENDAR.push(tr);
            if (!tr.lengthM) tr.lengthM = Math.round(getTrack(tr).L); SETTINGS.track = tr.id;
          }
          try { const keep = JSON.parse(localStorage.getItem('ot26.custom') || '[]').filter(k => !list.some(t => t.id === k.id)); localStorage.setItem('ot26.custom', JSON.stringify(keep.concat(list))); } catch (e) {}
          renderMenu('race');
        } catch (err) { showError(err); }
      }); };
      fi.click(); break;
    }
  }
}
function wheelWizard() {
  const o = $('overlay'); o.className = 'overlay';
  const snap = () => (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean).map(g => ({ id: g.id, axes: [...g.axes] }));
  const steps = ['Centre the wheel and take your feet off both pedals.', 'Press and hold the THROTTLE pedal fully.', 'Press and hold the BRAKE pedal fully.', 'Turn the wheel 90° to the LEFT and hold it.'];
  let k = 0, base = null; const W0 = SETTINGS.wheel;
  const biggest = () => { const now = snap(); let best = null; now.forEach((g, gi) => g.axes.forEach((v, a) => { const b = base[gi] ? base[gi].axes[a] : 0, dlt = Math.abs(v - b); if (!best || dlt > best.d) best = { d: dlt, id: g.id, axis: a, rest: b, now: v }; })); return best; };
  const show = (msg) => { o.innerHTML = `<div class="card"><div class="kicker">STEERING WHEEL · STEP ${k + 1} / 4</div><h2>Calibrate</h2><p>${steps[k]}</p><p class="note">${msg || (snap().length ? snap().length + ' controller(s) detected: ' + snap().map(g => g.id.slice(0, 40)).join(', ') : 'No controller detected yet — press any wheel button.')}</p><div class="btns"><button class="primary" data-w="next">Next</button><button data-w="cancel">Cancel</button></div></div>`; };
  show();
  o.onclick = e => {
    const t = e.target.closest('[data-w]'); if (!t) return;
    if (t.dataset.w === 'cancel') { o.classList.add('hidden'); return; }
    if (k === 0) { base = snap(); if (!base.length) { show('No controller found. Press a button on the wheel, then Next.'); return; } k++; show(); return; }
    const b = biggest(); if (!b || b.d < 0.15) { show('No clear movement detected — try again.'); return; }
    if (k === 1) W0.thr = { axis: b.axis, rest: b.rest, full: b.now };
    if (k === 2) W0.brk = { axis: b.axis, rest: b.rest, full: b.now };
    if (k === 3) { W0.steer = { axis: b.axis, center: b.rest, left: b.now }; W0.id = netTxt(b.id, 80); W0.on = true; saveSettings(); o.innerHTML = `<div class="card"><h2>Wheel ready</h2><p class="note">Steering axis ${W0.steer.axis}, throttle axis ${W0.thr.axis}, brake axis ${W0.brk.axis}. Consider turning the steering assist off.</p><div class="btns"><button class="primary" data-w="cancel">Done</button></div></div>`; renderMenu(); return; }
    k++; show();
  };
}
function drawPreview(def) {
  const c = $('preview'); if (!c) return; const g = c.getContext('2d');
  let T; try { T = getTrack(def); } catch (e) { g.fillStyle = '#f66'; g.fillText('Track failed to compile: ' + e.message, 20, 30); return; }
  g.clearRect(0, 0, c.width, c.height);
  const ph = 90, W0 = c.width, H0 = c.height - ph - 10;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < T.N; i++) { minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minY = Math.min(minY, T.y[i]); maxY = Math.max(maxY, T.y[i]); }
  const pad = 40, sc = Math.min((W0 - 2 * pad) / (maxX - minX), (H0 - 2 * pad) / (maxY - minY)), ox = (W0 - (maxX - minX) * sc) / 2, oy = (H0 - (maxY - minY) * sc) / 2;
  const tf = (x, y) => [ox + (x - minX) * sc, H0 - (oy + (y - minY) * sc)];
  const run = (pred, style, width, off, blur) => { g.strokeStyle = style; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowBlur = blur || 0; g.shadowColor = style; g.beginPath(); let on = false; for (let k = 0; k <= T.N; k++) { const i = k % T.N; if (!pred(i)) { on = false; continue; } const d = off ? off(i) : 0, [px, py] = tf(T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d); on ? g.lineTo(px, py) : g.moveTo(px, py); on = true; } g.stroke(); g.shadowBlur = 0; };
  run(() => true, 'rgba(255,255,255,.06)', 26); run(() => true, '#e8edf2', 8, null, 18); run(i => T.aero[i], '#22e3bd', 8);
  const P = T.pit; run(i => fwdDist(T, P.sEntry, i * T.ds) < P.len, '#ffb02e', 3, i => P.tunnel && P.rel(i) > P.len - P.rampOut ? P.tunnel.d(P.rel(i)) : P.sign * (P.laneOff + 2));
  for (const f of T.sectors) { const i = trackIdx(T, f * T.L), [px, py] = tf(T.x[i], T.y[i]); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(px, py, 8, 0, 7); g.fill(); }
  { const [px, py] = tf(T.x[0], T.y[0]); g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 10, 0, 7); g.fill(); }
  g.font = '700 17px "Barlow Condensed", system-ui'; g.fillStyle = 'rgba(230,236,242,.7)';
  if (T.names.length < 30) for (const n of T.names) { const i = trackIdx(T, n.f * T.L), [px, py] = tf(T.x[i] + T.nx[i] * 40, T.y[i] + T.ny[i] * 40); g.fillText(n.name.toUpperCase(), px - g.measureText(n.name).width / 2, py); }
  let hmin = 1e9, hmax = -1e9; for (let i = 0; i < T.N; i++) { hmin = Math.min(hmin, T.h[i]); hmax = Math.max(hmax, T.h[i]); }
  const y0 = c.height - ph, span = Math.max(4, hmax - hmin);
  const gr = g.createLinearGradient(0, y0, 0, y0 + ph); gr.addColorStop(0, 'rgba(34,227,189,.35)'); gr.addColorStop(1, 'rgba(34,227,189,0)');
  g.fillStyle = gr; g.strokeStyle = '#22e3bd'; g.lineWidth = 2; g.beginPath(); g.moveTo(20, y0 + ph);
  for (let i = 0; i < T.N; i += 4) g.lineTo(20 + (W0 - 40) * i / T.N, y0 + ph - 10 - (T.h[i] - hmin) / span * (ph - 30));
  g.lineTo(W0 - 20, y0 + ph); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#8d97a5'; g.font = '600 15px system-ui'; g.fillText(`ELEVATION ${(hmax - hmin).toFixed(0)} M`, 24, y0 + 16);
}

// =====================================================================================
// 13. MAIN LOOP — fixed-timestep simulation, interpolated rendering
// =====================================================================================
const SIM_DT = 1 / SIM_HZ, ZERO_IN = [mkInput(), mkInput()];
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.1, (now - lastT) / 1000)); lastT = Math.max(lastT, now);
  readInput(dt);
  try {
    const W = STATE.W;
    if (STATE.mode !== 'session' || !W) { renderShowroom(dt, 'menu'); return; }
    const PF = STATE.prof; let pt = PF ? performance.now() : 0; const mark = PF ? k => { const t = performance.now(); PF[k] = (PF[k] || 0) + t - pt; pt = t; } : null;
    if (PF) PF.frames = (PF.frames || 0) + 1;
    if (!STATE.paused) {
      STATE.acc += dt; let steps = 0;
      const ins = STATE.overlay || STATE.resultsShown && STATE.view === 'podium' ? ZERO_IN : INPUTS;
      while (STATE.acc >= SIM_DT && steps < 10) { worldStep(W, SIM_DT, ins); STATE.acc -= SIM_DT; steps++; INPUTS.forEach(I => I.up = I.down = false); }
      if (steps >= 10) STATE.acc = 0;
      if (PF) { PF.steps = (PF.steps || 0) + steps; mark('sim'); }
      W.players.forEach((P, k) => { const A = k === 1 ? SETTINGS.p2.assists : SETTINGS.assists, I = INPUTS[k]; if (!A.autoAero && I.aeroLatch && P.wasAeroOpen && !P.aeroOpen) I.aeroLatch = false; P.wasAeroOpen = P.aeroOpen; });
      const S = W.session;
      if (S.type === 'race' && S.state === 'race' && R3.lightsOn !== 0) { setStartLights(0); R3.lightsOn = 0; }
      else if (S.type === 'race' && S.state === 'lights') R3.lightsOn = S.lights;
      if (S.type === 'race' && S.state === 'finished' && !STATE.resultsShown && W.time - S.endT > 3) showRaceResults();
      if (S.type === 'quali' && S.state === 'ended' && !STATE.resultsShown) endSolo();
    }
    if (STATE.replay) { hidePitCrew(W); replayFrame(W, dt, now); updateAudio(W); return; }
    if (STATE.view === 'podium') { renderShowroom(dt, 'podium'); updateAudio(W); return; }
    const alpha = STATE.paused ? 1 : STATE.acc / SIM_DT;
    updatePitCrew(W); updateCarVisuals(alpha, now); mark && mark('cars');
    updateGhost(W); updateSafetyCar(W, now); updateFlagPanels(W, now);
    R3.views.forEach(v => updateView(v, dt, W.T, alpha, W.session));
    updateSunShadow(W.players[0]); mark && mark('view');
    updateParticles(W, STATE.paused ? 0 : dt, W.players[0]); mark && mark('fx');
    updateHud(W, dt); commUpdate(W, dt); mark && mark('hud');
    updateAudio(W); mark && mark('audio');
    renderViews(); mark && mark('render');
    if (!STATE.paused && SETTINGS.dynRes !== false) adaptResolution(dt);
  } catch (e) { STATE.paused = true; showError(e); }
}
function boot() {
  try {
    TEAMS.push(...JSON.parse(document.getElementById('data-teams').textContent));
    CALENDAR.push(...JSON.parse(document.getElementById('data-calendar').textContent));
    try { for (let t of JSON.parse(localStorage.getItem('ot26.custom') || '[]')) try { t = safeDef(t); const k = CALENDAR.findIndex(c => c.id === t.id); if (k >= 0) CALENDAR[k] = t; else CALENDAR.push(t); } catch (e) {} } catch (e) {}
    CALENDAR.sort((a, b) => (a.round ?? 99) - (b.round ?? 99));
    initRenderer(SETTINGS.quality); makeTextures(); showroomCars([]); STATE.view = 'menu'; renderMenu('home'); initTouch();
    setTimeout(async () => { await fontWait; loadCarModels(); if (STATE.view === 'menu' && STATE.mode !== 'session') menuShowCar(); }, 50);      // the menu is up at once, the car follows when it is built
    setTimeout(() => { const d0 = CALENDAR.find(t => t.id === SETTINGS.track) || CALENDAR[0]; const k = skyKindFor(d0, SETTINGS.weather || 'clear'); preloadPhoto([k]); }, 600);
    requestAnimationFrame(frame);
    window.__OT26 = { STATE, SETTINGS, R3, NET, COMM, AUD, initAudio, updateAudio, startSession, CALENDAR, INPUT, INPUTS, dbg: { buildWorld, getTrack, speedProfile, makeCarSpec, updateSunShadow, updatePitCrew, frame, deploySC, deployVSC, worldStep, updateHud, updateCarVisuals, updateView, renderViews, updateParticles, renderShowroom, showRaceResults, endSolo, raceClassification, readInput, netHost, netJoin, netStartRace, toMenu, renderMenu, SIM_DT } };
  } catch (e) { showError(e); }
}
document.fonts && document.fonts.ready.then(() => { if (STATE.mode === 'menu') renderMenu(); });
boot();
