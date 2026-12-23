// =====================================================================================
//  8f. NIGHT AND CITY — floodlight map and lamps, night reflections, city blocks with real facades and a skyline
// =====================================================================================
// brightness under the floodlights, seen from above: a pool below every tower, fading to dark away from the lap
const LAMP_GLSL = 'uniform sampler2D uLamp; uniform vec4 uLampB; uniform float uNight; float lampK(vec2 w) { vec2 q = (w - uLampB.xy) * uLampB.zw; return uNight < 0.5 ? 1.0 : mix(0.035, 1.3, texture2D(uLamp, vec2(q.x, 1.0 - q.y)).r); }\n';
Object.assign(SURFACE, { night: { value: 0 }, lamp: { value: null }, lampB: { value: new THREE.Vector4(0, 0, 1, 1) } });
const lampUniforms = sh => Object.assign(sh.uniforms, { uLamp: SURFACE.lamp, uLampB: SURFACE.lampB, uNight: SURFACE.night });
function lampMap(T, night, spots) {                               // spots: [x, z] of the lit patches
  SURFACE.night.value = night ? 1 : 0; if (SURFACE.lamp.value) { SURFACE.lamp.value.dispose(); SURFACE.lamp.value = null; } if (!night) return;
  const b = R3.bounds, m = 160, x0 = b.minX - m, z0 = -b.maxY - m, sx = b.maxX - b.minX + 2 * m, sz = b.maxY - b.minY + 2 * m, S = 1024, X = x => (x - x0) / sx * S, Z = z => (z - z0) / sz * S; SURFACE.lampB.value.set(x0, z0, 1 / sx, 1 / sz);
  SURFACE.lamp.value = canvasTex(S, S, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
    g.beginPath(); for (let i = 0; i <= T.N; i += 3) g.lineTo(X(T.x[i % T.N]), Z(-T.y[i % T.N])); g.closePath();
    for (const [w, a] of [[230, 0.05], [150, 0.07], [96, 0.1], [62, 0.15], [40, 0.18]]) { g.lineWidth = w / Math.min(sx, sz) * S; g.strokeStyle = `rgba(255,255,255,${a})`; g.stroke(); }
    for (const [x, z] of spots) { const r = 27, gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(0.5, 'rgba(255,255,255,.17)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.translate(X(x), Z(z)); g.scale(S / sx, S / sz); g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); }
  }, false, false);
}
// lamp banks on the towers, far brighter than paper white so the camera flares, each with a halo in the damp air
function floodLamps(G, list) {
  if (!list.length) return;
  const tex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#15171a'; g.fillRect(0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) { const r = g.createRadialGradient(16 + x * 32, 16 + y * 32, 2, 16 + x * 32, 16 + y * 32, 15); r.addColorStop(0, '#fff'); r.addColorStop(0.6, '#fff'); r.addColorStop(1, '#22252a'); g.fillStyle = r; g.fillRect(x * 32, y * 32, 32, 32); } });
  scatter(G, new THREE.BoxGeometry(3.4, 1.5, 0.4), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 0.97, 0.9).multiplyScalar(LOOK.on ? 16 : 1), toneMapped: false }), list.map(m => ({ m })), { recv: false });
  const halo = canvasTex(128, 128, (g, w, h) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let k = 0; k <= 10; k++) r.addColorStop(k / 10, `rgba(255,255,255,${Math.pow(1 - k / 10, 3.2)})`); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(m => [m.elements[12], m.elements[13], m.elements[14]]), 3));
  G.add(new THREE.Points(g, new THREE.PointsMaterial({ map: halo, color: new THREE.Color(0.8, 0.88, 1).multiplyScalar(LOOK.on ? 0.9 : 0.3), size: 17, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
}
// what car paint mirrors at night: two rows of lamps along the track, a dim sky, lit tarmac
function nightEnv() {
  const s = new THREE.Scene(), box = (c, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.018, 0.022, 0.034), side: THREE.BackSide })); s.add(dome);
  const road = new THREE.Mesh(new THREE.CircleGeometry(300, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.11, 0.115, 0.125) })); road.rotation.x = -Math.PI / 2; road.position.y = -2; s.add(road);
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + 0.2; box([26, 25, 23], 11, 5, Math.cos(a) * 90, 42 + (k % 2) * 16, Math.sin(a) * 90); }
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; box([0.5, 0.42, 0.3], 26, 10 + (k * 7 % 5) * 6, Math.cos(a) * 200, 14, Math.sin(a) * 200); }
  return s;
}
