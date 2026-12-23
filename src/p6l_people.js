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
