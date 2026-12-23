// =====================================================================================
//  8e. RAIN — falling drops drawn on the graphics card, soft puffs for spray, smoke and dust
//      (the wet tarmac is in the ground shader, its reflections and the drops on the lens in the picture pipeline)
// =====================================================================================
const RAIN_BOX = 44;
// streaks in a box that wraps around the camera; each is as long as the drop moves past the camera while the shutter is open
function rainMesh(n) {
  const s = new Float32Array(n * 12), c = new Float32Array(n * 8), I = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) { const a = Math.random(), b = Math.random(), d = Math.random(); for (let k = 0; k < 4; k++) { s.set([a, b, d], (i * 4 + k) * 3); c.set([k & 1 ? 1 : -1, k >> 1], (i * 4 + k) * 2); } I.set([0, 1, 2, 2, 1, 3].map(v => v + i * 4), i * 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s, 3)); g.setAttribute('corner', new THREE.BufferAttribute(c, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(0, -9, 0) }, uTime: SURFACE.time, uCol: { value: new THREE.Color() }, uOp: { value: 0.3 }, uH: { value: 900 } },
    vertexShader: `attribute vec2 corner; varying vec2 vQ; varying float vF; uniform vec3 uCam, uVel; uniform float uTime, uH;
void main() {
  const float B = ${RAIN_BOX}.0; vec3 fall = vec3(1.2, -9.5 - position.x * 2.0, 0.6) * uTime, p = mod(position * B + fall - uCam, B) - B * 0.5;
  vec4 a = viewMatrix * vec4(p + uCam, 1.0), b = viewMatrix * vec4(p + uCam + uVel * 0.022, 1.0); float z = -a.z;
  vec4 A = projectionMatrix * a, C = projectionMatrix * b; vec2 d = A.xy / max(A.w, 0.05) - C.xy / max(C.w, 0.05); d = length(d) > 1e-5 ? normalize(d) : vec2(0.0, 1.0);
  vec4 q = mix(A, C, corner.y); float px = max(0.0026 * projectionMatrix[1][1] * uH / max(z, 0.4), 1.1); q.xy += vec2(-d.y * uH * projectionMatrix[0][0] / (projectionMatrix[1][1] * uH), d.x) * corner.x * px / uH * q.w;
  vQ = corner; vF = smoothstep(0.5, 1.6, z) * (1.0 - smoothstep(B * 0.3, B * 0.5, length(p))); if (A.w < 0.1 || C.w < 0.1) q = vec4(0.0, 0.0, 2.0, 1.0); gl_Position = q;
}`,
    fragmentShader: 'varying vec2 vQ; varying float vF; uniform vec3 uCol; uniform float uOp; void main() { gl_FragColor = vec4(uCol, uOp * vF * (1.0 - vQ.x * vQ.x) * smoothstep(0.0, 0.25, vQ.y) * smoothstep(1.0, 0.6, vQ.y)); }' });
  const mesh = new THREE.Mesh(g, m), last = new THREE.Vector3(), U = m.uniforms; mesh.frustumCulled = false; mesh.renderOrder = 6;
  mesh.onBeforeRender = (r, sc, cam) => { U.uCam.value.setFromMatrixPosition(cam.matrixWorld); U.uH.value = window.innerHeight / 2; };
  mesh.userData.move = (cam, dt) => { if (dt > 0) { _v1.copy(cam.position).sub(last).divideScalar(dt); last.copy(cam.position); if (_v1.length() < 130) U.uVel.value.set(1.2, -10.5, 0.6).sub(_v1); } };   // seen from a moving camera the rain comes at you
  return mesh;
}
// a wisp of water or smoke: a few soft blobs broken up by noise
function puffTex() {
  return TEX.puff || (TEX.puff = canvasTex(128, 128, (g, w, h) => { const n = noiseData(128, 4, 57), im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 63.5, y - 63.5) / 63.5, k = (y * w + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = 255 * Math.pow(Math.max(0, 1 - r), 1.4) * clamp(n[y * w + x] * 2.2 - 0.45, 0, 1); } g.putImageData(im, 0, 0); }));
}
