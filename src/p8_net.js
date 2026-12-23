// =====================================================================================
// 11. ONLINE MULTIPLAYER
//     Topology: one host + up to 7 guests (star). The host runs race control, timing and the
//     AI field; every client simulates its own car with full physics and streams its state.
//     Transports:  'peer'  — WebRTC data channels; PeerJS (public broker) only exchanges the
//                            connection offer, race data then flows peer-to-peer.
//                  'local' — BroadcastChannel between tabs/windows on the same device.
// =====================================================================================
// NET_VER: raise it whenever the wire format or the order of teams.json changes (cars are matched by grid seat)
const NET_VER = 3, NET_MAX = 8, SNAP_HZ = 20, STATE_HZ = 30;
function loadPeerJS() {
  return new Promise((res, rej) => {
    if (window.Peer) return res(window.Peer);
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'; s.crossOrigin = 'anonymous'; s.integrity = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
    s.onload = () => res(window.Peer); s.onerror = () => rej(new Error('Could not load the PeerJS library (check your connection)')); document.head.appendChild(s);
  });
}
class Emitter { constructor() { this.h = {}; } on(e, f) { this.h[e] = f; return this; } emit(e, ...a) { if (this.h[e]) this.h[e](...a); } }
class LocalTransport extends Emitter {
  constructor(code, isHost) {
    super(); this.code = code; this.isHost = isHost; this.id = isHost ? 'host' : 'g' + Math.random().toString(36).slice(2, 8);
    this.bc = new BroadcastChannel('ot26-room-' + code);
    this.bc.onmessage = e => {
      const d = e.data; if (d.from === this.id || (d.to && d.to !== this.id)) return;
      if (d.sys === 'join' && this.isHost) { this.bc.postMessage({ from: this.id, to: d.from, sys: 'welcome' }); this.emit('peer', d.from, true); }
      else if (d.sys === 'welcome' && !this.isHost) { if (!this.opened) { this.opened = true; this.emit('open'); } }
      else if (d.sys === 'leave') this.emit('peer', d.from, false);
      else if (d.msg) this.emit('msg', this.isHost ? d.from : 'host', d.msg);
    };
  }
  async open() { return this.id; }
  connectHost() { this.bc.postMessage({ from: this.id, to: 'host', sys: 'join' }); setTimeout(() => { if (!this.opened) this.emit('error', new Error('No host found with that code on this device')); }, 2500); }
  send(to, msg) { this.bc.postMessage({ from: this.id, to, msg }); }
  broadcast(msg) { this.bc.postMessage({ from: this.id, to: null, msg }); }
  close() { try { this.bc.postMessage({ from: this.id, sys: 'leave' }); this.bc.close(); } catch (e) {} }
}
class PeerTransport extends Emitter {
  constructor(code, isHost, server) { super(); this.code = code; this.isHost = isHost; this.server = server; this.conns = new Map(); }
  async open() {
    const Peer = await loadPeerJS();
    const o = { debug: 1, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] } };
    if (this.server) { try { const u = new URL(this.server.includes('://') ? this.server : 'https://' + this.server); Object.assign(o, { host: u.hostname, port: +(u.port || (u.protocol === 'https:' ? 443 : 80)), path: u.pathname || '/', secure: u.protocol === 'https:' }); } catch (e) {} }
    return new Promise((res, rej) => {
      this.peer = this.isHost ? new Peer('ot26-' + this.code.toLowerCase(), o) : new Peer(o);
      this.peer.on('open', id => { this.id = this.isHost ? 'host' : id; res(this.id); });
      this.peer.on('error', e => { const m = e.type === 'unavailable-id' ? 'That room code is already in use — try again' : e.type === 'peer-unavailable' ? 'No lobby found with that code' : (e.message || String(e)); this.emit('error', new Error(m)); rej(new Error(m)); });
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) {} });
      if (this.isHost) this.peer.on('connection', c => this.attach(c, c.peer));
    });
  }
  attach(c, pid) {
    if (this.isHost && this.conns.size >= NET_MAX + 2) return c.close();                // a full lobby plus two to tell that it is full
    c.on('open', () => { this.conns.set(pid, c); if (this.isHost) this.emit('peer', pid, true); else this.emit('open'); });
    c.on('data', d => this.emit('msg', this.isHost ? pid : 'host', d));
    c.on('close', () => { this.conns.delete(pid); this.emit('peer', pid, false); });
    c.on('error', e => this.emit('error', e));
  }
  connectHost() { const c = this.peer.connect('ot26-' + this.code.toLowerCase(), { reliable: true, serialization: 'json' }); this.attach(c, 'host'); }
  send(to, msg) { const c = this.conns.get(to); if (c && c.open) c.send(msg); }
  broadcast(msg) { for (const c of this.conns.values()) if (c.open) c.send(msg); }
  close() { try { this.peer.destroy(); } catch (e) {} }
}

// ---------------- lobby ----------------
const NET = { lobby: null };
const roomCode = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (const r of crypto.getRandomValues(new Uint8Array(5))) s += a[r % 32]; return s; };
function netMe(me) { me = me || {}; return { name: netTxt(me.name, 20) || 'Player', code: netTxt(me.code, 3).replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'P', team: TEAMS.some(t => t.id === me.team) ? me.team : TEAMS[0].id }; }
function lobbyMe() { return { name: (SETTINGS.mp.name || SETTINGS.name || 'Player').slice(0, 20), code: (SETTINGS.code || 'YOU').toUpperCase().slice(0, 3), team: SETTINGS.team }; }
async function netHost(kind) {
  netLeave();
  const code = roomCode(), t = kind === 'local' ? new LocalTransport(code, true) : new PeerTransport(code, true, SETTINGS.mp.peerHost);
  const L = NET.lobby = { role: 'host', code, t, kind, me: null, players: [], cfg: { track: SETTINGS.track, laps: SETTINGS.mp.laps, difficulty: SETTINGS.mp.difficulty, grid: SETTINGS.mp.grid, ai: SETTINGS.mp.ai, wear: SETTINGS.wear, weather: SETTINGS.weather || 'clear' }, chat: [], status: 'Opening lobby…' };
  lobbyChanged();
  try { await t.open(); } catch (e) { L.status = 'Error: ' + e.message; lobbyChanged(); return; }
  L.me = Object.assign({ id: 'host', host: true, ready: true }, lobbyMe()); L.players = [L.me]; L.status = 'Lobby open — share the code';
  t.on('peer', (id, joined) => {
    if (!joined) { L.players = L.players.filter(p => p.id !== id); netGameDrop(id); lobbySync(); }
  }).on('msg', (from, m) => hostMsg(from, m)).on('error', e => { L.status = 'Network: ' + e.message; lobbyChanged(); });
  lobbySync();
}
// one guest cannot swamp the lobby: per second at most 90 messages (a car sends 30), 6 of them of the kind that is passed on to everyone
function netFlood(L, from, t) {
  const F = L.flood || (L.flood = new Map()), now = performance.now(); let f = F.get(from); if (!f || now - f.t0 > 1000) F.set(from, f = { t0: now, n: 0, wide: 0 });
  return ++f.n > 90 || (/^(hello|upd|chat)$/.test(t) && ++f.wide > 6);
}
function hostMsg(from, m) {
  const L = NET.lobby; if (!L || !m || typeof m !== 'object' || netFlood(L, from, m.t)) return;
  const p = L.players.find(p => p.id === from);
  switch (m.t) {
    case 'hello':
      if (m.ver !== NET_VER) { L.t.send(from, { t: 'deny', why: 'Version mismatch — reload both games' }); return; }
      if (L.started) { L.t.send(from, { t: 'deny', why: 'Race already in progress' }); return; }
      if (L.players.length >= NET_MAX && !p) { L.t.send(from, { t: 'deny', why: 'Lobby is full' }); return; }
      { const me = netMe(m.me); if (p) Object.assign(p, me); else L.players.push(Object.assign({ id: from, ready: false }, me));
      L.chat.push({ sys: true, text: `${me.name} joined` }); lobbySync(); break; }
    case 'upd': if (p) { Object.assign(p, netMe(m.me), { ready: !!(m.me && m.me.ready) }); lobbySync(); } break;
    case 'chat': L.chat.push({ name: p ? p.name : '?', text: String(m.text).slice(0, 140) }); lobbySync(); break;
    case 'ping': L.t.send(from, { t: 'pong', c: m.c }); break;
    case 'st': if (STATE.W && STATE.W.net) STATE.W.net.onState(from, m); break;
    case 'bye': L.players = L.players.filter(q => q.id !== from); netGameDrop(from); lobbySync(); break;
  }
}
function lobbySync() { const L = NET.lobby; if (!L || L.role !== 'host') return; L.chat = L.chat.slice(-30); L.t.broadcast({ t: 'lobby', players: L.players, cfg: L.cfg, chat: L.chat }); lobbyChanged(); }
async function netJoin(code, kind) {
  netLeave();
  code = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  const t = kind === 'local' ? new LocalTransport(code, false) : new PeerTransport(code, false, SETTINGS.mp.peerHost);
  const L = NET.lobby = { role: 'guest', code, t, kind, players: [], cfg: {}, chat: [], status: 'Connecting…' };
  lobbyChanged();
  t.on('error', e => { L.status = 'Error: ' + e.message; lobbyChanged(); })
   .on('open', () => { L.status = 'Connected'; L.connected = true; t.send('host', { t: 'hello', ver: NET_VER, me: lobbyMe() }); lobbyChanged(); L.pingT = setInterval(() => t.send('host', { t: 'ping', c: performance.now() }), 2000); })
   .on('peer', (id, joined) => { if (id === 'host' && !joined) { L.status = 'Host left the lobby'; L.connected = false; lobbyChanged(); if (STATE.W && STATE.W.net) netHostGone(); } })
   .on('msg', (from, m) => guestMsg(m));
  try { L.myId = await t.open(); t.connectHost(); } catch (e) { L.status = 'Error: ' + e.message; lobbyChanged(); }
}
const asList = (v, n) => Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object') : [];
function guestMsg(m) {
  const L = NET.lobby; if (!L || !m || typeof m !== 'object') return;
  switch (m.t) {
    case 'lobby': L.players = asList(m.players, NET_MAX).map(p => Object.assign(netMe(p), { id: netTxt(p.id, 64), host: !!p.host, ready: !!p.ready })); L.cfg = safeCfg(m.cfg);
      L.chat = asList(m.chat, 30).map(c => ({ sys: !!c.sys, name: netTxt(c.name, 20), text: c.sys ? netTxt(c.text, 140) : String(c.text ?? '').slice(0, 140) }));   // chat lines are escaped where shown
      lobbyChanged(); break;
    case 'deny': L.status = 'Refused: ' + netTxt(m.why, 80); lobbyChanged(); break;
    case 'pong': L.ping = Math.round(performance.now() - m.c); if (STATE.W && STATE.W.net) STATE.W.net.ping = L.ping; break;
    case 'start': try { m.cfg = Object.assign(cleanData(m.cfg), { trackDef: m.cfg.trackDef ? safeDef(m.cfg.trackDef) : null }); } catch (e) { L.status = 'The host sent a race this game cannot open'; lobbyChanged(); break; }
      if (!m.cfg.trackDef && !CALENDAR.some(t => t.id === m.cfg.track)) { L.status = 'The host chose a circuit this game does not have'; lobbyChanged(); break; } m.cfg.laps = clamp(+m.cfg.laps || 5, 1, 200);
      m.cfg.humans = asList(m.cfg.humans, NET_MAX).map(h => Object.assign(netMe(h), { id: netTxt(h.id, 64) })); netBeginRace(m.cfg); break;
    case 'snap': if (STATE.W && STATE.W.net) STATE.W.net.onSnap(m); break;
    case 'res': if (STATE.W) for (const r of asList(m.rows, 40)) { const c = STATE.W.cars.find(c => c.idx === +r.idx); if (c) c.dsq = !!r.dsq; }
      if (STATE.W) STATE.W.netResults = asList(m.rows, 40).map(r => ({ idx: +r.idx, total: +r.total, est: !!r.est, pos: +r.pos, gap: +r.gap || 0, points: +r.points || 0, fastest: !!r.fastest, lapsDown: +r.lapsDown || 0, dnf: !!r.dnf })); break;
    case 'msg': if (STATE.W) hudBanner(boldOnly(m.text), netTxt(m.kind, 12), 3); break;   // host banners: bold only
    case 'end': if (STATE.W && STATE.W.net) netHostGone('The host closed the session'); break;
  }
}
function netUpdateMe() { const L = NET.lobby; if (!L) return; const me = lobbyMe(); if (L.role === 'host') { Object.assign(L.me, me); lobbySync(); } else if (L.connected) L.t.send('host', { t: 'upd', me: Object.assign(me, { ready: L.ready }) }); }
function netChat(text) { const L = NET.lobby; if (!L || !text) return; if (L.role === 'host') { L.chat.push({ name: L.me.name, text }); lobbySync(); } else L.t.send('host', { t: 'chat', text }); }
function netLeave() {
  const L = NET.lobby; if (!L) return;
  try { if (L.role === 'guest' && L.connected) L.t.send('host', { t: 'bye' }); if (L.role === 'host') L.t.broadcast({ t: 'end' }); } catch (e) {}
  clearInterval(L.pingT); setTimeout(() => L.t.close(), 150); NET.lobby = null;
}
addEventListener('beforeunload', e => { if (STATE.mode === 'session' && !STATE.paused && !STATE.resultsShown) e.preventDefault(); });   // Ctrl (gear down) + W (throttle) closes the tab: ask first
addEventListener('pagehide', () => netLeave());

// ---------------- starting the race ----------------
function netStartRace() {
  const L = NET.lobby; if (!L || L.role !== 'host') return;
  const def = CALENDAR.find(t => t.id === L.cfg.track) || CALENDAR[0];
  const cfg = { track: def.id, trackDef: CALENDAR.some(t => t.id === def.id && !t.custom) ? null : def, type: 'race', laps: raceLapsFor(def, String(L.cfg.laps)), difficulty: +L.cfg.difficulty,
    wearMode: L.cfg.wear, humanGrid: L.cfg.grid, humans: L.players.map(p => ({ id: p.id, name: p.name, code: p.code, team: p.team })), onlyHumans: !L.cfg.ai, fuelMode: 'std', weather: L.cfg.weather || 'clear' };
  const tmp = { humans: cfg.humans }; const entries = buildEntries(tmp);
  cfg.grid = makeGrid(cfg, entries);
  if (cfg.onlyHumans) cfg.grid = cfg.grid.filter(i => entries[i].human);
  L.started = true;
  L.t.broadcast({ t: 'start', cfg });
  netBeginRace(cfg);
}
function netBeginRace(wire) {
  const L = NET.lobby; if (!L) return;
  const def = wire.trackDef || CALENDAR.find(t => t.id === wire.track);
  const myId = L.role === 'host' ? 'host' : L.myId;
  const cfg = Object.assign({}, wire, { trackDef: def, role: L.role, humans: wire.humans.map(h => Object.assign({}, h, { local: h.id === myId })) });
  startSession('race', cfg, true);
}
function netGameDrop(id) {
  const W = STATE.W; if (!W || !W.net) return;
  const c = W.cars.find(c => c.humanId === id && !c.local);
  if (c) { c.retired = true; c.hidden = true; c.buf = []; hudBanner(`${c.driver.name} disconnected`, 'warn'); }
}
function netHostGone(text) { const W = STATE.W; if (!W) return; W.net.dead = true; hudBanner(text || 'Connection to the host lost', 'warn', 6); setTimeout(() => { if (STATE.W === W) toMenu('mp'); }, 5000); }

// ---------------- in-race sync ----------------
class NetGame {
  constructor(W, L) { this.W = W; this.L = L; this.role = L.role; this.acc = 0; this.off = {}; this.ping = L.ping ?? null; this.byIdx = {}; for (const c of W.cars) this.byIdx[c.idx] = c; this.lastState = null; this.resT = 0; }
  peerCount() { return this.role === 'host' ? this.L.players.length - 1 : (this.L.players.length || 1) - 1; }
  mapT(key, ts) { const est = this.W.time - ts; const o = this.off[key]; this.off[key] = o === undefined || est - o > 0.25 ? est : Math.min(est, o + 0.002); return ts + this.off[key]; }
  onState(from, m) {                                     // host <- guest own-car state
    if (!Number.isFinite(m.ts)) return;
    const car = this.W.cars.find(c => c.humanId === from && c.net); if (!car) return;
    car.push(decodeCar(m.car), this.mapT(from, m.ts)); car.lastSeen = this.W.time;
  }
  onSnap(m) {                                            // guest <- host snapshot
    if (!Number.isFinite(m.ts) || !Array.isArray(m.cars) || !m.s) return; m.s = cleanData(m.s);
    const W = this.W, S = W.session, t = this.mapT('host', m.ts);
    for (const a of m.cars) {
      const car = Array.isArray(a) && this.byIdx[+a[0]]; if (!car) continue;
      if (car.local) { a[16] = +a[16] || 0; a[17] = +a[17]; a[18] = +a[18]; a[19] = +a[19] || 0; car.pos = a[16]; car.interval = a[17] === -1 ? NaN : a[17]; car.gap = a[18] === -1 ? NaN : a[18]; car.lapsDown = a[19]; continue; }
      car.push(decodeCar(a), t);
    }
    const st = m.s;
    if (st.lights !== S.lights && st.lights > 0) { W.onLight && W.onLight(st.lights); }
    S.lights = st.lights;
    if (S.state !== 'race' && S.state !== 'finished' && st.state === 'race') { S.state = 'race'; W.raceStart = W.time - (st.raceT || 0); W.onMessage && W.onMessage(null, 'LIGHTS OUT — GO!'); }
    else if (S.state === 'grid' || S.state === 'lights') S.state = st.state === 'finished' ? 'race' : st.state;
    if (st.state === 'race' && S.state === 'race' && !W.players[0].finished) W.raceStart = t - st.raceT;   // the host's race clock: ours stops while the tab is hidden
    if (st.flag && !W.flag) { W.flag = true; W.onMessage && W.onMessage(null, 'CHEQUERED FLAG'); }
    if (st.wet !== undefined) { TRACK_WET = st.wet; if (W.wx) W.wx.rain = st.rain || 0; }
    if (st.vsc && !W.vsc) for (const P of W.players) { P.vscDelta = 1; P.vscNeg = P.vscWarn = 0; }
    W.vsc = st.vsc ? (W.vsc || { t: 30, ending: false }) : null;
    W.sc = st.sc || null;
  }
  preStep(W, h) {
    const delay = 0.11;
    for (const c of W.cars) {
      if (!c.net) continue;
      const key = this.role === 'host' ? c.humanId : 'host';
      if (this.role === 'host') {
        const keep = { pos: c.pos, interval: c.interval, gap: c.gap, lapsDown: c.lapsDown, markT: c.markT, lastMark: c.lastMark };
        if (c.sample(W.time - delay, h)) {
          Object.assign(c, keep); c.tyreW = [c.netWear, c.netWear, c.netWear, c.netWear];
          if (c.markT) { const mi = Math.floor((c.prog + W.T.L) / MARK); if (mi > c.lastMark && mi < c.markT.length) { for (let k = Math.max(0, c.lastMark + 1); k <= mi; k++) c.markT[k] = W.time; c.lastMark = mi; } }
          if (c.finished && !W.finishOrder.includes(c)) { c.finishLaps = c.lap; W.finishOrder.push(c); if (!W.flag) W.flag = true; twoCompoundCheck(W, c); }
          if (c.lastSeen && W.time - c.lastSeen > 8 && !c.retired) { c.retired = true; c.hidden = true; c.buf = []; hudBanner(`${c.driver.name} timed out`, 'warn'); }
        }
      } else { if (c.sample(W.time - delay, h)) c.tyreW = [c.netWear, c.netWear, c.netWear, c.netWear]; }
    }
  }
  postStep(W, h) {
    if (this.dead) return;
    this.acc += h;
    if (this.role === 'host') {
      if (this.acc >= 1 / SNAP_HZ) {
        this.acc = 0; const S = W.session;
        this.L.t.broadcast({ t: 'snap', ts: W.time, s: { state: S.state === 'finished' ? 'race' : S.state, lights: S.lights, flag: W.flag, raceT: W.time - W.raceStart, wet: TRACK_WET, rain: W.wx ? W.wx.rain : 0, vsc: !!W.vsc, sc: W.sc ? { s: W.sc.s, d: W.sc.d, v: W.sc.v, t: W.sc.t, state: W.sc.state } : null }, cars: W.cars.map(encodeCar) });
      }
      if (W.flag) { this.resT += h; if (this.resT > 2) { this.resT = 0; this.L.t.broadcast({ t: 'res', rows: raceClassification(W).map(r => ({ idx: r.idx, total: isFinite(r.total) ? r.total : 1e9, est: r.est, pos: r.pos, gap: isFinite(r.gap) ? r.gap : 0, points: r.points, fastest: !!r.fastest, lapsDown: r.lapsDown || 0, dnf: !!r.dnf, dsq: !!r.car.dsq })) }); } }
    } else if (this.acc >= 1 / STATE_HZ) {
      this.acc = 0;
      for (const P of W.players) this.L.t.send('host', { t: 'st', ts: W.time, car: encodeCar(P) });
    }
  }
}
function netRelay(text, kind) { const L = NET.lobby; if (L && L.role === 'host') L.t.broadcast({ t: 'msg', text, kind }); }
