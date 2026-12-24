// =====================================================================================
//  6b. DRIVING THE PIT LANE YOURSELF — the same car physics as on the track, between the pit wall and the garages.
//      You steer, brake, reverse and stop on your own marks; the rules are the stewards' (see pitRules).
//      q = distance from the centre line toward the pit side, rel = distance from the start of the pit entry.
// =====================================================================================
const pitQ = (T, P) => P.d * T.pit.sign, pitEdge = (T, i) => T.pit.sign > 0 ? T.wl[i] : T.wr[i];
// where the solid line between the track and the entry / exit road lies; null where there is none
function pitLineQ(T, rel) {
  const p = T.pit, ex = p.len - p.rampOut, O = pitOpen(T); let u;
  if (rel < p.rampIn) u = (rel - O.in) / (p.rampIn - O.in); else if (rel > ex && !p.tunnel) u = (p.len - rel - O.out) / (p.rampOut - O.out); else return null;
  if (u < 0) return null;
  const i = trackIdx(T, p.sEntry + rel), e = pitEdge(T, i) + 0.4;
  return Math.min(lerp(e, p.wallOff, smooth01(u)), Math.max(e, p.lim[i] - 3));
}
// how much of the entry and exit road has no solid line, where you may still change your mind: at least 45 m where the road is long enough.
// Where a hairpin squeezes the road onto the track (Austin's entry, Spa's exit) it only opens past the bend: sqIn / sqOut.
function pitOpen(T) {
  const p = T.pit; if (p.open) return p.open;
  const tight = r => { const i = trackIdx(T, p.sEntry + r); return p.lim[i] < pitEdge(T, i) + 5; }, O = { sqIn: 0, sqOut: 0 };
  for (let r = 0; r < p.rampIn * 0.8; r += 2) if (tight(r)) O.sqIn = r;
  for (let r = 0; r < p.rampOut * 0.8; r += 2) if (tight(p.len - r)) O.sqOut = r;
  const open = (L, sq) => sq + (L - sq) * clamp(45 / (L - sq), 0.35, 0.7);
  O.in = open(p.rampIn, O.sqIn); O.out = open(p.rampOut, O.sqOut);
  return p.open = O;
}
// the pit wall, the garage fronts and the walls of a tunnel road; a car standing across the lane is longer than it is wide
function pitWalls(W, P) {
  const T = W.T, p = T.pit, g = p.sign, i = P.ti, rel = fwdDist(T, p.sEntry, P.s), ex = p.len - p.rampOut, X = p.tunnel, q = pitQ(T, P);
  const a = P.psi - Math.atan2(P.tp.ty, P.tp.tx), size = th => Math.abs(Math.cos(a - th)) * 0.95 + Math.abs(Math.sin(a - th)) * 2.5;
  if (X && rel > ex && rel < p.len - X.merge) {                    // its own road: walls 4.7 m either side of its middle, along its own direction
    const dd = (X.d(rel + 1) - X.d(rel - 1)) / 2, l = Math.hypot(1, dd), off = (P.d - X.d(rel)) / l, out = Math.abs(off) - (X.hw - size(Math.atan(dd))), s = Math.sign(off);
    if (out > 0) wallPush(W, P, out, s * (P.tp.nx - dd * P.tp.tx) / l, s * (P.tp.ny - dd * P.tp.ty) / l, s);
    return;
  }
  const push = (out, sg) => { if (out > 0) wallPush(W, P, out, P.tp.nx * sg, P.tp.ny * sg, sg); };
  if (rel >= p.rampIn && rel <= ex) {
    push(p.wallOff + 0.15 + size(0) - q, -g);
    push(q - (Math.max(p.wallOff + 4, Math.min(p.laneOff + 7.4, p.lim[i] + 2.5)) - size(0)), g);
  } else if (q > 0) push(q - (Math.min(Math.max(g > 0 ? T.barL[i] : T.barR[i], p.outerOff), Math.max(p.lim[i] * 1.3, pitEdge(T, i) + 4)) - size(0)), g);
  else playerWalls(W, P);
}
// the limiter cuts the power at the limit; the automatic one (a driver aid) also brakes for the line
function pitLimiter(P, p, rel, ctl, auto) {
  const ex = p.len - p.rampOut; if (rel > ex) { P.pitLim = false; return; }
  if (auto) P.pitLim = true;
  if (auto && ctl.brk < 0.05) { const over = P.v - Math.max(p.limit - 0.05, rel < p.rampIn ? pitInV(p, p.rampIn - 3 - rel) : 0); if (over > 0.15) { ctl.brk = clamp(0.12 + over * 0.16, 0, 1); ctl.thr = 0; } }
  if (P.pitLim && P.gear > 0) ctl.thr *= clamp((p.limit - 0.05 - P.v) / 0.5, 0, 1);
}
// called in, close to the pit side and near the entry: the same aid starts braking on the track where the entry road is short
function pitApproach(P, T, ctl) {
  const p = T.pit, to = fwdDist(T, P.s, p.sEntry), rel = to > T.L / 2 ? to - T.L : to; if (rel > 320 || rel < -p.rampIn || pitQ(T, P) < pitEdge(T, P.ti) - 3.4) return;
  const over = P.v - pitInV(p, p.rampIn - 3 + rel); if (over > 0.15 && ctl.brk < 0.05) { ctl.brk = clamp(0.12 + over * 0.16, 0, 1); ctl.thr = 0; }
}
function pitPenalty(W, P, key, sec, why) {                          // each offence once per visit; only a warning outside the race
  const F = P.pitFoul || (P.pitFoul = {}); if (F[key] || P.finished) return; F[key] = true;
  if (W.session.type === 'race') givePenalty(W, P, sec, why); else W.onMessage && W.onMessage(P, `PIT LANE WARNING — ${why}`);
}
function pitRules(W, P, rel, h) {
  const T = W.T, p = T.pit, q = pitQ(T, P), ex = p.len - p.rampOut, zone = rel >= p.rampIn && rel <= ex, fast = q < p.laneOff + 1.7;
  if (zone) for (const [n, over] of [[1, 0.15], [2, 5.6]]) if (P.v > p.limit + over && (P.pitSpeeding || 0) < n) { P.pitSpeeding = n; pitSpeeding(W, P, P.v, n); }
  const line = pitLineQ(T, rel), side = line == null ? 0 : q < line - 0.2 ? -1 : q > line + 0.2 ? 1 : P.pitSide || 0;
  if (side < 0 && P.pitSide > 0) pitPenalty(W, P, 'line', 5, rel < p.rampIn ? 'crossing the pit-entry line' : 'crossing the pit-exit line');
  P.pitSide = side;
  // against the traffic: a car may be put back a few metres to its marks, no further
  const step = rel - (P.pitRel ?? rel); P.pitRel = rel; if (Math.abs(step) < 5) P.pitBack = step < 0 ? (P.pitBack || 0) - step : Math.max(0, (P.pitBack || 0) - step * 0.5);
  if (P.pitBack > 15) pitPenalty(W, P, 'back', 10, 'driving the wrong way in the pit lane');
  P.pitStill = zone && fast && P.v < 0.5 ? (P.pitStill || 0) + h : 0;
  if (P.pitStill > 10) pitPenalty(W, P, 'block', 5, 'blocking the pit lane');
  if (P.pitState === 3 && P.stops && !P.pitOut && q < p.laneOff + 1.2) {   // first metres in the fast lane after the stop
    P.pitOut = true;
    if (W.cars.some(o => { const g = fwdDist(T, o.s, P.s); return o !== P && o.pitState && o.pitState !== 2 && !o.retired && g < 14 && o.v > P.v + 3 && Math.abs(o.d * p.sign - p.laneOff) < 2.2; })) pitPenalty(W, P, 'release', 5, 'unsafe release');
  }
}
// other cars in the lane: solid, and a hit is the fault of whoever drove into the other
function pitContact(W, P, o, closing) {
  if (closing > 1.5 && P.v > (o.v || 0)) pitPenalty(W, P, 'hit' + o.idx, closing > 6 ? 10 : 5, `causing a collision in the pit lane with ${o.driver.code}`);
}
function pitArrive(W, P) {                                         // onto the entry road
  P.pitCalled = !!P.pitRequest; if (!P.pitRequest) P.pitRequest = P.compound;
  P.nextCompound = P.pitRequest; enterPit(P, W); if (!P.pitState) return;
  Object.assign(P, { pitFree: true, pitFoul: {}, pitSide: 0, pitRel: null, pitBack: 0, pitStill: 0, pitOut: false, pitMiss: false });
  const rel = fwdDist(W.T, W.T.pit.sEntry, P.s), line = pitLineQ(W.T, rel);
  if (line != null && rel > pitOpen(W.T).in + 0.12 * W.T.pit.rampIn) pitPenalty(W, P, 'line', 5, 'crossing the pit-entry line');   // dived in over the solid line
}
// is a car driven by a person turning into the pit entry?
function pitEntering(W, P) {
  const T = W.T, p = T.pit, rel = fwdDist(T, p.sEntry, P.s); if (rel >= p.rampIn || rel < pitOpen(T).sqIn) return false;
  return pitQ(T, P) > pitEdge(T, P.ti) + (P.pitRequest ? -0.6 : 0.9);
}
function pitDrive(W, P, h, input, A) {
  const T = W.T, p = T.pit;
  if (!P.pitFree) { const y = P.pose.yaw, r = P.pitState; P.placeAt(T, P.s, P.d, P.v); P.psi = y; Object.assign(P, { pitFree: true, pitFoul: P.pitFoul || {}, pitSide: 0, pitRel: null, pitBack: 0, pitStill: 0, pitOut: false, pitState: r }); }   // from the garage, or taking over from the AI
  if (P.pitState === 2) {                                          // on the jacks
    P.vx = P.vy = P.r = P.v = 0; P.w = [0, 0, 0]; P.gear = 1; P.rpm += ((input.thr > 0.1 ? 5000 + input.thr * 5000 : P.spec.idle) - P.rpm) * 0.08; Object.assign(P.ctl, { thr: 0, brk: 0 }); P.brkLight = 1;
    if ((P.pitTimer -= h) <= 0) P.pitState = 3;
    return;
  }
  const ctl = playerControls(P, input, A, h); ctl.aeroOpen = false;
  pitLimiter(P, p, fwdDist(T, p.sEntry, P.s), ctl, A.autoLim);
  for (let k = 0; k < PHYS_SUB; k++) { P.step(h / PHYS_SUB, T, ctl); pitWalls(W, P); }
  const rel = fwdDist(T, p.sEntry, P.s), q = pitQ(T, P), ex = p.len - p.rampOut, X = p.tunnel;
  if (X) { const d0 = X.depth(rel); P.tunH = d0; P.tunSlope = X.depth(rel + 1) - d0; }
  pitRules(W, P, rel, h);
  if (P.pitState === 1) {
    const da = rel - P.boxRel, dq = q - (p.laneOff + 3.4), off = Math.hypot(da, dq);
    if (P.v < 0.4 && Math.abs(da) < 2.6 && Math.abs(dq) < 1.9 && Math.cos(P.psi - Math.atan2(P.tp.ty, P.tp.tx)) > 0.85) {
      P.pitState = 2; P.v = 0; doPitService(P, W);
      const late = off > 0.9 ? (off - 0.9) * 0.6 : 0;                // the crew carries its guns and jacks to the car
      if (late) { P.pitTimer += late; P.pitPlan.total += late; P.pitPlan.work += late; P.lastStopTime = P.pitPlan.work; W.onMessage && W.onMessage(P, `Off your marks by ${off.toFixed(1)} m — the crew had to move (+${late.toFixed(1)} s)`); }
    } else if (da > 4 && !P.pitMiss) { P.pitMiss = true; W.onMessage && W.onMessage(P, 'You drove past your box — back up a few metres, or drive on'); }
  }
  // out of the lane: rejoined, stayed on the track side of the pit wall, turned back, or reached the end of the exit road
  const track = !(X && rel > ex) ? q < Math.min(pitEdge(T, P.ti), p.lim[P.ti] - 3) - 1 && (rel < p.rampIn || rel > ex) || (P.pitState === 1 && rel < p.rampIn + 8 && rel > p.rampIn && q < p.wallOff) : rel > p.len - X.merge && Math.abs(P.d) < pitEdge(T, P.ti) - 1;
  if (track || rel > p.len - 0.5) {
    const served = P.pitState === 3; P.pitState = 0; P.pitLim = false; P.tunH = P.tunSlope = 0; P.wantPit = false; P.pitFree = false;
    if (served) { if (P.onPitExit) { P.onPitExit(); P.onPitExit = null; } P.pitRequest = null; } else if (!P.pitCalled) P.pitRequest = null;   // drove through without stopping: the call stands, if there was one
  }
}
