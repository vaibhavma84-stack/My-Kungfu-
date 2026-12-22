/* Renders photographs of a known object on the mat, so the reconstruction can be
   measured against the truth. Grey for the engine, colour for the app test. */
const S3 = require('../app/engine.js');
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
// A jug-like thing: round body with a waist, a box foot, a ring handle (a real hole).
function sdf(x, y, z) {
  const qx = Math.abs(x) - 28, qy = Math.abs(y) - 22, qz = Math.abs(z - 7) - 7;
  const foot = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 2;
  const body = Math.hypot(x, y, (z - 42) * 0.9) - 26;
  const head = Math.hypot(x + 4, y, z - 74) - 15;
  const r = Math.hypot(x - 28, z - 46) - 17, ring = Math.hypot(r, y) - 5.5;
  return smin(smin(smin(foot, body, 6), head, 8), ring, 3);
}
const hash = (a, b, c) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647 - 1); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), f = x - a, g = y - b, h = z - c; let s = 0;
  for (let k = 0; k < 8; k++) s += hash(a + (k & 1), b + (k >> 1 & 1), c + (k >> 2)) * (k & 1 ? f : 1 - f) * (k & 2 ? g : 1 - g) * (k & 4 ? h : 1 - h);
  return s;
}
/* cam: azimuth and elevation in degrees, distance mm. tex 0..1: how patterned the object is. */
function shoot({ az, el, dist, w, h, f, k1 = 0, tex = 1, seed = 1, noiseAmp = 3, jitter = true }) {
  const R = S3.rng(seed * 9973 + 5), j = () => jitter ? R() - 0.5 : 0, a = az * Math.PI / 180, e = el * Math.PI / 180;
  const C = [dist * Math.cos(e) * Math.cos(a), dist * Math.cos(e) * Math.sin(a), dist * Math.sin(e)], T = [j() * 20, j() * 20, 32 + j() * 14];
  let F = T.map((v, i) => v - C[i]); let l = Math.hypot(...F); F = F.map(v => v / l);
  let X = [F[1], -F[0], 0]; l = Math.hypot(...X); X = X.map(v => v / l); const Y = [F[1] * X[2] - F[2] * X[1], F[2] * X[0] - F[0] * X[2], F[0] * X[1] - F[1] * X[0]];
  const ro = j() * 0.15, x2 = X.map((v, i) => v * Math.cos(ro) + Y[i] * Math.sin(ro)), y2 = Y.map((v, i) => v * Math.cos(ro) - X[i] * Math.sin(ro));
  const M = S3.matRaster(), L = Math.max(w, h), rgb = new Uint8ClampedArray(w * h * 4), g = new Float32Array(w * h), exp = 1 + j() * 0.16;
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const xd = (u + 0.5 - w / 2) / (f * L), yd = (v + 0.5 - h / 2) / (f * L); let x = xd, y = yd;
    for (let k = 0; k < 4; k++) { const s = 1 + k1 * (x * x + y * y); x = xd / s; y = yd / s; }
    let d = [0, 1, 2].map(i => F[i] + x * x2[i] + y * y2[i]); const n = Math.hypot(...d); d = d.map(q => q / n);
    let t = dist - 110, hit = false; const end = dist + 110;
    // bounding ball first
    const oc = [C[0], C[1], C[2] - 45], bq = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2];
    if (bq * bq - (oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - 62 * 62) > 0) for (let k = 0; k < 90 && t < end; k++) { const s = sdf(C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t); if (s < 0.03) { hit = true; break; } t += s * 0.9; }
    let c;
    const tp = d[2] < 0 ? -C[2] / d[2] : 1e9;
    if (hit && t < tp) {
      const p = [0, 1, 2].map(i => C[i] + d[i] * t), q = sdf(...p), N = [sdf(p[0] + .1, p[1], p[2]) - q, sdf(p[0], p[1] + .1, p[2]) - q, sdf(p[0], p[1], p[2] + .1) - q], m = Math.hypot(...N);
      const sh = 0.55 + 0.45 * Math.max(0, (N[0] * 0.3 + N[1] * 0.4 + N[2] * 0.86) / m), z = noise(p[0] / 3, p[1] / 3, p[2] / 3) * 0.6 + noise(p[0] / 1.3 + 50, p[1] / 1.3, p[2] / 1.3) * 0.4;
      const b = (1 - tex) * 0.5 + tex * Math.max(0, Math.min(1, (z - 0.5) * 2.2 + 0.5)); c = [230 * b + 20, 120 * b + 30, 70 * b + 40].map(q => q * sh);
    } else if (tp < 1e4) {
      const X = C[0] + d[0] * tp, Y = C[1] + d[1] * tp, mx = (X + S3.MATW / 2) * 2 - 0.5, my = (S3.MATH / 2 - Y) * 2 - 0.5, xi = Math.floor(mx), yi = Math.floor(my);
      if (Math.abs(X) < 105 && Math.abs(Y) < 148) {
        let m = 1; if (xi >= 0 && yi >= 0 && xi < M.w - 1 && yi < M.h - 1) { const p = mx - xi, q = my - yi, i = yi * M.w + xi; m = (M.a[i] * (1 - p) + M.a[i + 1] * p) * (1 - q) + (M.a[i + M.w] * (1 - p) + M.a[i + M.w + 1] * p) * q; }
        const sh = 1 - 0.35 * Math.exp(-Math.max(0, Math.hypot(X, Y) - 30) / 18); c = [25 + 200 * m, 25 + 198 * m, 25 + 190 * m].map(q => q * sh);
      } else { const q = 90 + 60 * noise(X / 14, Y / 60, 0); c = [q, q * 0.8, q * 0.6]; }
    } else { const q = 60 + 130 * noise(d[0] * 9, d[1] * 9, d[2] * 9); c = [q, q, q * 1.1]; }
    const i = v * w + u, nz = (R() + R() - 1) * noiseAmp * 2; for (let k = 0; k < 3; k++) rgb[i * 4 + k] = c[k] * exp + nz; rgb[i * 4 + 3] = 255;
    g[i] = rgb[i * 4] * 0.299 + rgb[i * 4 + 1] * 0.587 + rgb[i * 4 + 2] * 0.114;
  }
  return { w, h, g, rgb, C };
}
/* A walk round the object: a low ring, a high ring. */
function walk(low = 18, high = 12) {
  const v = []; for (let i = 0; i < low; i++) v.push({ az: i * 360 / low, el: 33 + (i % 3) * 3, dist: 420 + (i % 4) * 12 });
  for (let i = 0; i < high; i++) v.push({ az: i * 360 / high + 7, el: 60 + (i % 2) * 5, dist: 400 + (i % 3) * 14 }); return v;
}
module.exports = { sdf, shoot, walk };
