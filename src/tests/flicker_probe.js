// Flicker probes, run in the game page after a circuit's world is built.
//  zfight: render, nudge the camera 2 mm, render again; pixels that jump in colour are surfaces fighting for depth.
//  shadow: keep the camera still and move the shadow centre a few cm, as it does every frame while driving;
//          pixels that change are shadows crawling (old: unsnapped centre, new: the game's updateSunShadow).
const O = window.__OT26, R3 = O.R3, D = O.dbg;
const gl = R3.renderer.getContext();
function grab() {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return { w, h, px };
}
function diff(A, B, x0 = 0, y0 = 0, x1 = 1, y1 = 1) {
  let n = 0, tot = 0;
  for (let y = Math.floor(y0 * A.h); y < Math.floor(y1 * A.h); y++) for (let x = Math.floor(x0 * A.w); x < Math.floor(x1 * A.w); x++) {
    const i = (y * A.w + x) * 4; tot++;
    if (Math.max(Math.abs(A.px[i] - B.px[i]), Math.abs(A.px[i + 1] - B.px[i + 1]), Math.abs(A.px[i + 2] - B.px[i + 2])) > 40) n++;
  }
  return n / tot;
}
function render(cam) { R3.renderer.setScissorTest(false); R3.renderer.setViewport(0, 0, R3.renderer.domElement.width / R3.renderer.getPixelRatio(), R3.renderer.domElement.height / R3.renderer.getPixelRatio()); R3.renderer.render(R3.scene, cam); return grab(); }
function poseAt(T, s, d, up, ahead) {
  const at = (s, d) => { const i = Math.round((((s % T.L) + T.L) % T.L) / T.ds) % T.N; return [T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d, T.h[i]]; };
  const [x, y, h] = at(s, d), [lx, ly, lh] = at(s + ahead, d * 0.5);
  return { pos: [x, h + up, -y], look: [lx, lh + up * 0.4, -ly] };
}
window.__flick = (id, nearOld, nearNew, kind) => {
  const def = O.CALENDAR.find(t => t.id === id), T = D.getTrack(def), sp = D.makeCarSpec({ aero: 1, drag: 1, power: 1 });
  if (!R3.world || R3._flickId !== id) { D.buildWorld(T, D.speedProfile(T, sp, T.grip * 2.3 * 0.9 * 0.978, sp.mass + 70).v); R3._flickId = id; }
  if (R3.fx) for (const k in R3.fx) if (R3.fx[k] && R3.fx[k].points) R3.fx[k].points.visible = false;
  const cam = R3.views[0].cam, res = { id, zOld: 0, zNew: 0, shOld: 0, shNew: 0, n: 0 };
  const up = kind === 'cockpit' ? 0.95 : 2.2, ahead = kind === 'cockpit' ? 40 : 14;
  for (let k = 0; k < 8; k++) {
    const s = (k + 0.37) * T.L / 8, P = poseAt(T, s, 0, up, ahead);
    cam.position.set(...P.pos); cam.up.set(0, 1, 0); cam.lookAt(...P.look); cam.fov = 60;
    D.updateSunShadow({ pose: { x: P.pos[0], y: -P.pos[2], h: P.pos[1] - up } });
    for (const [near, key] of [[nearOld, 'zOld'], [nearNew, 'zNew']]) {
      cam.near = near; cam.updateProjectionMatrix();
      const A = render(cam); cam.position.x += 0.002; cam.position.z += 0.0013; cam.updateMatrixWorld(); const B = render(cam); cam.position.x -= 0.002; cam.position.z -= 0.0013; cam.updateMatrixWorld();
      res[key] += diff(A, B, 0, 0.1, 1, 0.62);                       // ground band from mid-distance to the horizon
    }
    cam.near = nearNew; cam.updateProjectionMatrix();
    // shadows: move the focus 1.3 cm at a time, as a car at ~3 km/h per frame would; old = centre follows the car exactly
    const fx = P.pos[0], fy = -P.pos[2], fh = P.pos[1] - up;
    const old = (x) => { const c = R3.sun.target.position.set(x, fh, -fy); R3.sun.position.copy(c).addScaledVector(R3.sunDir, 400); R3.sun.target.updateMatrixWorld(); };
    let prev = null, so = 0, sn = 0;
    for (let j = 0; j < 4; j++) { old(fx + j * 0.013); const F = render(cam); if (prev) so += diff(prev, F); prev = F; }
    prev = null;
    for (let j = 0; j < 4; j++) { D.updateSunShadow({ pose: { x: fx + j * 0.013, y: fy, h: fh } }); R3.sun.target.updateMatrixWorld(); const F = render(cam); if (prev) sn += diff(prev, F); prev = F; }
    res.shOld += so / 3; res.shNew += sn / 3; res.n++;
  }
  for (const k of ['zOld', 'zNew', 'shOld', 'shNew']) res[k] = +(100 * res[k] / res.n).toFixed(3);   // % of pixels flipping
  return res;
};
window.__flickReady = true;
