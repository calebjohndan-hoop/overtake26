// =====================================================================================
//  8l. PEOPLE AROUND THE TRACK — spectators, marshals and the podium, all made from the figure in p6j_crew.js
// =====================================================================================
Object.assign(PERSON_POSE, {
  watch: { hip: [0, 0.56], lean: 0.12, hands: [[0.3, 0.68, 0.09], [0.32, 0.68, -0.08]], feet: [[0.4, 0.09, 0.13], [0.42, 0.09, -0.12]], look: 0.03 },
  clap: { hip: [0, 0.56], lean: 0.02, hands: [[0.33, 1.02, 0.04], [0.34, 1.04, -0.03]], feet: [[0.4, 0.09, 0.15], [0.36, 0.09, -0.15]], look: 0 },
  phone: { hip: [0, 0.56], lean: 0.05, hands: [[0.34, 1.2, 0.05], [0.34, 1.2, -0.05]], feet: [[0.42, 0.09, 0.12], [0.3, 0.09, -0.14]], look: 0 },
  cheer: { hip: [0, 0.94], lean: -0.04, hands: [[0.12, 1.92, 0.3], [0.1, 1.9, -0.33]], feet: [[0, 0.09, 0.15], [0.05, 0.09, -0.15]], look: -0.12 },
  wave: { hip: [0, 0.94], lean: 0, hands: [[0.1, 1.95, 0.24], [0.1, 0.9, -0.26]], feet: [[0, 0.09, 0.12], [0.04, 0.09, -0.13]], look: -0.05 },
});
// the collected figures as one plain mesh with their colours in it (no team print)
Bystanders.prototype.bake = function () {
  const out = [], geo = {};
  for (const part in this.list) for (const [m, c] of this.list[part]) {
    const g = (geo[part] || (geo[part] = personGeo(part, false, false))).clone().applyMatrix4(m), C = g.attributes.color, t = g.attributes.tint; for (let i = 0; i < C.count; i++) { const k = t.getX(i); C.setXYZ(i, C.getX(i) * lerp(1, c.r, k), C.getY(i) * lerp(1, c.g, k), C.getZ(i) * lerp(1, c.b, k)); }
    for (const a of ['tint', 'surf', 'uv']) g.deleteAttribute(a); out.push(g);
  }
  return mergeGeometries(out);
};
// 16 seated and 16 standing spectators, photographed once from the front into a sheet (one cell is 1 m wide and 2 m high)
function crowdTex() {
  if (TEX.people) return TEX.people;
  const r = sideRnd(31), pick = a => a[r() * a.length | 0], top = ['#a3182b', '#d9711c', '#24406f', '#d9d9d6', '#2a6f66', '#cfae3a', '#23262c', '#5a5f69', '#e2e2df', '#93a5b5', '#bfb6a6', '#8f2430', '#47687f', '#3c5a45', '#c9a0a6', '#1d1f24'], B = new Bystanders();
  for (let k = 0; k < 32; k++) { const skin = pick(SKIN); B.add(k < 16 ? pick(['watch', 'watch', 'clap', 'phone']) : pick(['cheer', 'wave', 'stand', 'arms']), new THREE.Matrix4().makeRotationY((r() - 0.5) * 0.9).setPosition(0, k < 16 ? 2.02 : 0.02, k % 16 - 7.5), { suit: top[k % 16], legs: pick(['#27324a', '#3b4a68', '#4b4a48', '#1f2126', '#8a7f6d']), skin, hands: skin, cap: pick(top), plain: true, bare: r() < 0.55 }); }
  const w = 2048, h = 512, R = R3.renderer, rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-8, 8, 4, 0, 0.1, 20), geo = B.bake(), mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0), vec3(1.0 / 2.2));'); }; mat.customProgramCacheKey = () => 'crowdshot';
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 6, 2); sc.add(new THREE.Mesh(geo, mat), sun, new THREE.HemisphereLight(0xffffff, 0x8a8378, 2.4)); cam.position.set(8, 0, 0); cam.lookAt(0, 0, 0);
  const px = new Uint8Array(w * h * 4), cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(), su = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.setClearColor(0, 0); R.setRenderTarget(rt); R.clear(); R.render(sc, cam); R.readRenderTargetPixels(rt, 0, 0, w, h, px); R.setRenderTarget(null); R.setClearColor(cc, ca); R.shadowMap.autoUpdate = su; rt.dispose(); geo.dispose(); mat.dispose();
  return (TEX.people = canvasTex(w, h, g => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); g.putImageData(im, 0, 0); }));
}
// marshal post: raised stand with a roof behind the fence, two marshals in orange looking at the track
function marshalPost(K, G, p, side, n) {
  const M = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.h, -p.y), box = (sx, sy, sz, x, y, z, c, q) => K.add(new THREE.BoxGeometry(sx, sy, sz), c, q || [0.7, 0, 0], new THREE.Matrix4().makeTranslation(x, y, z).premultiply(M));
  box(2.4, 0.5, 2, 0, 0.25, 0, '#8f9499'); for (const x of [-1.12, 1.12]) for (const z of [-0.92, 0.92]) box(0.08, 2.1, 0.08, x, 1.5, z, '#d9dcdf', METAL);
  box(2.4, 0.75, 0.05, 0, 0.95, side * 0.95, '#ff6a14', [0.5, 0, 0.2]); box(2.4, 1.9, 0.05, 0, 1.45, -side * 0.95, '#e4e6e8'); box(2.7, 0.1, 2.3, 0, 2.55, 0, '#eceef0'); box(2.72, 0.16, 0.05, 0, 2.52, side * 1.16, '#ff6a14');
  for (const x of [-1.32, 1.36]) K.add(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 10), '#c81e1e', PAINT, new THREE.Matrix4().makeTranslation(x, 0.3, side * 0.7).premultiply(M));
  const B = new Bystanders(), look = k => ({ suit: '#f26a12', legs: k ? '#f26a12' : '#e8e8e4', skin: SKIN[(n + k * 2) % 6], hands: '#1b1d21', cap: k ? '#f4f4f0' : '#1c1e23', plain: true });
  [[-0.5, 'stand'], [0.55, 'arms']].forEach(([x, pose], k) => B.add(pose, new THREE.Matrix4().makeRotationY(-side * Math.PI / 2 + (k - 0.5) * 0.5).setPosition(x, 0.5, side * 0.4).premultiply(M), look(k)));
  const m = new THREE.Mesh(B.bake(), TEX.marshalMat || (TEX.marshalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }))); m.geometry.computeBoundingSphere(); m.boundingSphere = m.geometry.boundingSphere; m.visible = false; m.userData.keep = true; SIDE.people.push(m); G.add(m);
}
// ---------------- podium: the first three on the steps with their trophies, their cars parked behind, confetti ----------------
const PODIUM = [[1.0, 0], [0.7, 1.3], [0.5, -1.3]];                                                  // step height, place across; second stands on the winner's right
function podiumScene(rows) {
  const g = new THREE.Group(), S = R3.show, white = new THREE.MeshPhysicalMaterial({ color: 0xe9ebee, roughness: 0.35, clearcoat: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: 0x15191f, roughness: 0.5 });
  const wall = canvasTex(1536, 512, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#0d1a26'); q.addColorStop(1, '#0a1018'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 46px "Barlow Condensed", system-ui'; for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) { c.fillStyle = (x + y) % 3 ? 'rgba(255,255,255,.72)' : '#22e3bd'; c.fillText(SPONSORS[(x * 5 + y * 7) % SPONSORS.length], (x + 0.5) * w / 6, (y + 0.5) * h / 5, w / 6 - 24); } });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(17, 5.6), new THREE.MeshStandardMaterial({ map: wall, roughness: 0.7, emissive: 0xffffff, emissiveMap: wall, emissiveIntensity: 0.18 })); back.position.set(-7.6, 2.8, 0); back.rotation.y = Math.PI / 2; g.add(back);
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 5), dark); base.position.set(2.2, 0.08, 0); base.receiveShadow = true; g.add(base);
  PODIUM.forEach(([h, z], k) => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, h, 1.28), white); b.position.set(2, h / 2 + 0.16, z); b.castShadow = b.receiveShadow = true; g.add(b); const n = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.42), new THREE.MeshStandardMaterial({ map: canvasTex(128, 108, c => { c.fillStyle = '#e9ebee'; c.fillRect(0, 0, 128, 108); c.fillStyle = '#12161c'; c.font = '900 104px "Barlow Condensed", system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(k + 1), 64, 60); }), roughness: 0.4 })); n.position.set(2.656, h * 0.55 + 0.16, z); n.rotation.y = Math.PI / 2; g.add(n); });
  const people = {}, L = rows.map((r, k) => { const skin = SKIN[(r.driver && r.driver.num || k * 3 + 1) % SKIN.length]; return { suit: crewSuit(r.team), legs: crewSuit(r.team), skin, hands: skin, cap: r.team.c1 }; });
  for (const p of ['chest', 'pelvis', 'uarm', 'farm', 'hand', 'thigh', 'shin', 'boot', 'face', 'cap']) { const m = people[p] = new THREE.InstancedMesh(personGeo(p, true, false), personMaterial(), rows.length * 2); m.castShadow = true; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); g.add(m); }
  const cup = new THREE.LatheGeometry([[0, 0], [0.075, 0], [0.075, 0.05], [0.022, 0.08], [0.018, 0.14], [0.07, 0.2], [0.1, 0.32], [0.108, 0.4], [0.1, 0.4], [0.06, 0.24], [0, 0.2]].map(q => new THREE.Vector2(...q)), 28), cups = rows.map((_, k) => { const m = new THREE.Mesh(cup, new THREE.MeshStandardMaterial({ color: [0xffc94a, 0xdfe5ec, 0xd08a4e][k], metalness: 1, roughness: 0.16, envMapIntensity: 1.6 })); m.scale.setScalar(k ? 0.85 : 1.1); m.castShadow = true; g.add(m); return m; });
  const r = sideRnd(5), N = 420, bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.028), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.5 }), N), seed = Array.from({ length: N }, () => [r() * 9 - 3.5, r() * 7, r() * 11 - 5.5, 0.5 + r() * 0.6, r() * 6.28]); bits.frustumCulled = false;
  seed.forEach((_, i) => bits.setColorAt(i, new THREE.Color([rows[0].team.c1, rows[0].team.c2 || '#ffffff', '#ffffff', '#ffcf4a', '#22e3bd'][i % 5]))); g.add(bits);
  g.userData.tick = t => {
    for (const p in people) people[p].count = 0;
    rows.forEach((_, k) => {
      const u = smooth01(clamp(Math.sin(t * 1.1 + k * 1.9) * 1.6 + 0.4, 0, 1)), b = Math.sin(t * 2.2 + k) * 0.012, H = [lerp(0.3, 0.16, u), lerp(1.12, 1.86, u)], root = new THREE.Matrix4().makeRotationY(Math.sin(t * 0.5 + k * 2) * 0.22).setPosition(2, PODIUM[k][0] + 0.16, PODIUM[k][1]);
      posePerson({ hip: [0, 0.935 + b], lean: -0.03 * u, hands: [[H[0], H[1], 0.1], [H[0], H[1], -0.1]], feet: [[0, 0.09, 0.13], [0.03, 0.09, -0.14]], look: lerp(0.12, -0.22, u), cap: 'plain' }, root, (part, m) => { const M = people[part]; M.setMatrixAt(M.count, m); M.setColorAt(M.count++, _ccol.set(personColor(part, L[k]))); });
      cups[k].position.set(H[0] + 0.03, H[1] - 0.02, 0).applyMatrix4(root);
    });
    for (const p in people) { people[p].instanceMatrix.needsUpdate = true; people[p].instanceColor.needsUpdate = true; }
    seed.forEach(([x, y, z, v, a], i) => { _ce.set(t * 4 * v + a, a + t * 2, t * 3 + a); bits.setMatrixAt(i, _cm.compose(_cp.set(x + Math.sin(t + a) * 0.3, 7 - (y + t * v) % 7, z + Math.cos(t * 0.8 + a) * 0.3), _cq.setFromEuler(_ce), _cs.set(1, 1, 1))); }); bits.instanceMatrix.needsUpdate = true;
  };
  g.userData.tick(0); return g;
}
