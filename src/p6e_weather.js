// =====================================================================================
//  8e. RAIN — falling drops drawn on the graphics card, soft puffs for spray, smoke and dust
//      (the wet tarmac is in the ground shader, its reflections and the drops on the lens in the picture pipeline)
// =====================================================================================
// a wisp of water or smoke: a few soft blobs broken up by noise
function puffTex() {
  return TEX.puff || (TEX.puff = canvasTex(128, 128, (g, w, h) => { const n = noiseData(128, 4, 57), im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 63.5, y - 63.5) / 63.5, k = (y * w + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = 255 * Math.pow(Math.max(0, 1 - r), 1.4) * clamp(n[y * w + x] * 2.2 - 0.45, 0, 1); } g.putImageData(im, 0, 0); }));
}
