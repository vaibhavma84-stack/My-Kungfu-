/* Where was the camera for each photo? Worked out from the photos alone: find
   the same details in several of them, then the one arrangement of cameras and
   points that explains them all. Plain JS; runs in a worker and in Node.
   Camera: Xc = R X + t, x right, y down, z forward. f is in units of the photo's
   longer side, shared by all photos, with one lens-bend term k1. */
(function (root) {
'use strict';
const S = {};
function rng(s) { s = s >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const mul = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
const tr = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const app = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function expR(x, y, z) { const a = Math.hypot(x, y, z); if (a < 1e-12) return [1, -z, y, z, 1, -x, -y, x, 1]; x /= a; y /= a; z /= a; const c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; }
const centre = c => app(tr(c.R), c.t).map(v => -v);
/* eigenvectors of a symmetric n x n matrix, smallest eigenvalue first (Jacobi) */
function eig(A, n) {
  A = Float64Array.from(A); const V = new Float64Array(n * n); for (let i = 0; i < n; i++) V[i * n + i] = 1;
  for (let sw = 0; sw < 40; sw++) { let off = 0, di = 0; for (let i = 0; i < n; i++) { di += Math.abs(A[i * n + i]); for (let j = i + 1; j < n; j++) off += Math.abs(A[i * n + j]); } if (off <= 1e-14 * di) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) { const g = A[p * n + q]; if (Math.abs(g) < 1e-300) continue; const th = (A[q * n + q] - A[p * n + p]) / (2 * g), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const a = A[k * n + p], b = A[k * n + q]; A[k * n + p] = c * a - s * b; A[k * n + q] = s * a + c * b; } for (let k = 0; k < n; k++) { const a = A[p * n + k], b = A[q * n + k]; A[p * n + k] = c * a - s * b; A[q * n + k] = s * a + c * b; } for (let k = 0; k < n; k++) { const a = V[k * n + p], b = V[k * n + q]; V[k * n + p] = c * a - s * b; V[k * n + q] = s * a + c * b; } } }
  return Array.from({ length: n }, (_, i) => i).sort((a, b) => A[a * n + a] - A[b * n + b]).map(i => ({ w: A[i * n + i], v: Array.from({ length: n }, (_, k) => V[k * n + i]) }));
}
function solveSym(A, b, n) {                 // Cholesky, in place; false if it breaks down
  for (let i = 0; i < n; i++) { for (let j = 0; j <= i; j++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; if (i === j) { if (!(s > 0)) return false; A[i * n + i] = Math.sqrt(s); } else A[i * n + j] = s / A[j * n + j]; } }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; } for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; } return true;
}

/* ---------- details worth recognising (SIFT) ---------- */
function gauss(a, w, h, s) {
  const r = Math.ceil(s * 3), k = new Float32Array(2 * r + 1); let t = 0; for (let i = -r; i <= r; i++) t += k[i + r] = Math.exp(-i * i / (2 * s * s)); for (let i = 0; i < k.length; i++) k[i] /= t;
  const m = new Float32Array(w * h), o = new Float32Array(w * h), row = new Float32Array(w + 2 * r);
  for (let y = 0; y < h; y++) { for (let x = -r; x < w + r; x++) row[x + r] = a[y * w + (x < 0 ? 0 : x >= w ? w - 1 : x)]; for (let x = 0; x < w; x++) { let v = 0; for (let i = 0; i <= 2 * r; i++) v += row[x + i] * k[i]; m[y * w + x] = v; } }
  for (let y = 0; y < h; y++) for (let i = -r; i <= r; i++) { const q = Math.min(h - 1, Math.max(0, y + i)) * w, g = k[i + r], p = y * w; for (let x = 0; x < w; x++) o[p + x] += m[q + x] * g; }
  return o;
}
/* g: grey 0..255. Returns {n, xy (pixels), size, d (n x 128 bytes)}, strongest first within each size. */
function features(g, w, h, most) {
  const K = [], sc = 3, s0 = 1.6; let base = gauss(g, w, h, Math.sqrt(s0 * s0 - 0.25)), W = w, H = h, f = 1;
  for (let o = 0; Math.min(W, H) > 40; o++) {
    const L = [base]; for (let i = 1; i < sc + 3; i++) { const a = s0 * 2 ** ((i - 1) / sc), b = s0 * 2 ** (i / sc); L.push(gauss(L[i - 1], W, H, Math.sqrt(b * b - a * a))); }
    const D = []; for (let i = 0; i < sc + 2; i++) { const d = new Float32Array(W * H), a = L[i], b = L[i + 1]; for (let k = 0; k < d.length; k++) d[k] = b[k] - a[k]; D.push(d); }
    for (let i = 1; i <= sc; i++) { const d = D[i], A = D[i - 1], B = D[i + 1];
      for (let y = 9; y < H - 9; y++) for (let x = 9; x < W - 9; x++) { const p = y * W + x, v = d[p]; if (v < 1.1 && v > -1.1) continue; const up = v > 0; let ok = true;
        for (let j = -1; j <= 1 && ok; j++) for (let k = -1; k <= 1; k++) { const q = p + j * W + k; if (up ? (A[q] >= v || B[q] >= v || (q !== p && d[q] >= v)) : (A[q] <= v || B[q] <= v || (q !== p && d[q] <= v))) { ok = false; break; } } if (!ok) continue;
        const xx = d[p + 1] + d[p - 1] - 2 * v, yy = d[p + W] + d[p - W] - 2 * v, xy = (d[p + W + 1] - d[p + W - 1] - d[p - W + 1] + d[p - W - 1]) / 4, det = xx * yy - xy * xy, t = xx + yy; if (det <= 0 || t * t * 10 > 121 * det) continue;
        const gx = (d[p + 1] - d[p - 1]) / 2, gy = (d[p + W] - d[p - W]) / 2, dx = -(yy * gx - xy * gy) / det, dy = -(xx * gy - xy * gx) / det; if (Math.abs(dx) > 0.8 || Math.abs(dy) > 0.8) continue; const c = Math.abs(v + 0.5 * (gx * dx + gy * dy)); if (c < 1.4) continue;
        K.push({ x: x + dx, y: y + dy, c, L: L[i], W, H, s: s0 * 2 ** (i / sc), f }); } }
    const src = L[sc], nW = W >> 1, nH = H >> 1; base = new Float32Array(nW * nH); for (let y = 0; y < nH; y++) for (let x = 0; x < nW; x++) base[y * nW + x] = src[2 * y * W + 2 * x]; W = nW; H = nH; f *= 2;
  }
  // the best of every neighbourhood first, so a busy carpet cannot use up the whole allowance
  K.sort((a, b) => b.c - a.c); const cell = new Map(), G = Math.max(w, h) / 24; for (const k of K) { const id = (k.y * k.f / G | 0) * 64 + (k.x * k.f / G | 0), n = cell.get(id) || 0; cell.set(id, n + 1); k.r = n; } K.sort((a, b) => a.r - b.r || b.c - a.c); K.length = Math.min(K.length, most);
  const xy = [], size = [], out = [], hist = new Float32Array(36), v = new Float32Array(128);
  for (const k of K) { const { L, W, H, s } = k, x0 = Math.round(k.x), y0 = Math.round(k.y), r = Math.round(4.5 * s); hist.fill(0);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const x = x0 + i, y = y0 + j; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const p = y * W + x, gx = L[p + 1] - L[p - 1], gy = L[p + W] - L[p - W]; let b = Math.round((Math.atan2(gy, gx) / (2 * Math.PI) + 1) * 36) % 36; hist[b] += Math.hypot(gx, gy) * Math.exp(-(i * i + j * j) / (4.5 * s * s)); }
    for (let q = 0; q < 2; q++) { let a = hist[35], z = hist[0]; for (let i = 0; i < 36; i++) { const c = hist[i], n = i < 35 ? hist[i + 1] : z; hist[i] = (a + c + n) / 3; a = c; } }
    const mx = Math.max(...hist);
    for (let b = 0; b < 36; b++) { const l = hist[(b + 35) % 36], c = hist[b], n = hist[(b + 1) % 36]; if (c < 0.8 * mx || c <= l || c < n || out.length >= most) continue; const an = (b + 0.5 * (l - n) / (l - 2 * c + n)) / 36 * 2 * Math.PI, ca = Math.cos(an), sa = Math.sin(an), hw = 3 * s, R = Math.round(hw * 1.4142 * 2.5); v.fill(0);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const u = (ca * i + sa * j) / hw + 1.5, t = (-sa * i + ca * j) / hw + 1.5; if (u <= -1 || t <= -1 || u >= 4 || t >= 4) continue; const x = x0 + i, y = y0 + j; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; const p = y * W + x, gx = L[p + 1] - L[p - 1], gy = L[p + W] - L[p - W]; let o = (Math.atan2(gy, gx) - an) / (2 * Math.PI) * 8; o -= Math.floor(o / 8) * 8; const m = Math.hypot(gx, gy) * Math.exp(-((u - 1.5) ** 2 + (t - 1.5) ** 2) / 8), ui = Math.floor(u), ti = Math.floor(t), oi = Math.floor(o), fu = u - ui, ft = t - ti, fo = o - oi;
        for (let e = 0; e < 8; e++) { const X = ui + (e & 1), Y = ti + (e >> 1 & 1); if (X < 0 || Y < 0 || X > 3 || Y > 3) continue; v[(Y * 4 + X) * 8 + (oi + (e >> 2)) % 8] += m * (e & 1 ? fu : 1 - fu) * (e & 2 ? ft : 1 - ft) * (e & 4 ? fo : 1 - fo); } }
      let q = 0; for (const e of v) q += e * e; q = Math.sqrt(q) || 1; let z = 0; for (let i = 0; i < 128; i++) z += v[i] = Math.min(v[i] / q, 0.2); const D = new Uint8Array(128); for (let i = 0; i < 128; i++) D[i] = Math.min(255, Math.round(Math.sqrt(v[i] / (z || 1)) * 512)); out.push(D); xy.push(k.x * k.f, k.y * k.f); size.push(s * k.f); } }
  const ord = size.map((_, i) => i).sort((a, b) => size[b] - size[a]), n = ord.length, d = new Uint8Array(n * 128), XY = new Float32Array(n * 2), Z = new Float32Array(n); ord.forEach((o, i) => { d.set(out[o], i * 128); XY[i * 2] = xy[o * 2]; XY[i * 2 + 1] = xy[o * 2 + 1]; Z[i] = size[o]; }); return { n, xy: XY, size: Z, d };   // biggest first
}
/* Mutual best matches that clearly beat the runner-up. */
function match(A, B, na, nb, ratio) {
  const a = A.d, b = B.d; na = Math.min(na, A.n); nb = Math.min(nb, B.n); const ba = new Int32Array(na).fill(-1), sb = new Int32Array(nb).fill(-1), bb = new Int32Array(nb).fill(-1), T = 262144, r2 = ratio * ratio;
  for (let i = 0; i < na; i++) { let s1 = -1, s2 = -1, k = -1; const o = i * 128; for (let j = 0; j < nb; j++) { const q = j * 128; let s = 0; for (let e = 0; e < 128; e += 8) s += a[o + e] * b[q + e] + a[o + e + 1] * b[q + e + 1] + a[o + e + 2] * b[q + e + 2] + a[o + e + 3] * b[q + e + 3] + a[o + e + 4] * b[q + e + 4] + a[o + e + 5] * b[q + e + 5] + a[o + e + 6] * b[q + e + 6] + a[o + e + 7] * b[q + e + 7]; if (s > s1) { s2 = s1; s1 = s; k = j; } else if (s > s2) s2 = s; if (s > sb[j]) { sb[j] = s; bb[j] = i; } } if (T - s1 < r2 * (T - s2) && s1 > 0.72 * T) ba[i] = k; }
  const o = []; for (let i = 0; i < na; i++) if (ba[i] >= 0 && bb[ba[i]] === i) o.push(i, ba[i]); return o;
}

/* ---------- two photos ---------- */
function rays(F, w, h, f) { const L = Math.max(w, h) * f, o = new Float64Array(F.n * 2); for (let i = 0; i < F.n; i++) { o[i * 2] = (F.xy[i * 2] + 0.5 - w / 2) / L; o[i * 2 + 1] = (F.xy[i * 2 + 1] + 0.5 - h / 2) / L; } return o; }
function fitE(P, Q, M, idx, loose) {
  let c = [0, 0, 0, 0], sp = 0, sq = 0; for (const i of idx) { c[0] += P[M[i * 2] * 2]; c[1] += P[M[i * 2] * 2 + 1]; c[2] += Q[M[i * 2 + 1] * 2]; c[3] += Q[M[i * 2 + 1] * 2 + 1]; } c = c.map(v => v / idx.length); for (const i of idx) { sp += Math.hypot(P[M[i * 2] * 2] - c[0], P[M[i * 2] * 2 + 1] - c[1]); sq += Math.hypot(Q[M[i * 2 + 1] * 2] - c[2], Q[M[i * 2 + 1] * 2 + 1] - c[3]); } sp = idx.length * 1.414 / sp; sq = idx.length * 1.414 / sq;
  const A = new Float64Array(81); for (const i of idx) { const x = (P[M[i * 2] * 2] - c[0]) * sp, y = (P[M[i * 2] * 2 + 1] - c[1]) * sp, u = (Q[M[i * 2 + 1] * 2] - c[2]) * sq, v = (Q[M[i * 2 + 1] * 2 + 1] - c[3]) * sq, r = [u * x, u * y, u, v * x, v * y, v, x, y, 1]; for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) A[a * 9 + b] += r[a] * r[b]; }
  const e = eig(A, 9)[0].v, E = mul([sq, 0, 0, 0, sq, 0, -sq * c[2], -sq * c[3], 1], mul(e, [sp, 0, -sp * c[0], 0, sp, -sp * c[1], 0, 0, 1]));
  if (loose) return { E };                  // any pair of cameras, lens unknown
  // nearest true essential matrix: two equal singular values and a zero
  const d = eig(mul(tr(E), E), 3), v1 = d[2].v, v2 = d[1].v, u1 = unit(app(E, v1)); let u2 = app(E, v2); u2 = unit(u2.map((q, i) => q - dot(u2, u1) * u1[i])); const o = []; for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o.push(u1[r] * v1[k] + u2[r] * v2[k]); return { E: o, u1, u2, v1, v2 };
}
function sampson(E, x, y, u, v) { const a = E[0] * x + E[1] * y + E[2], b = E[3] * x + E[4] * y + E[5], c = E[6] * x + E[7] * y + E[8], p = E[0] * u + E[3] * v + E[6], q = E[1] * u + E[4] * v + E[7], e = u * a + v * b + c; return e * e / (a * a + b * b + p * p + q * q); }
function verify(P, Q, M, thr, seed) {
  const n = M.length / 2; if (n < 16) return null; const r = rng(seed), t2 = thr * thr; let best = [], tries = 1200; const inl = E => { const o = []; for (let i = 0; i < n; i++) if (sampson(E, P[M[i * 2] * 2], P[M[i * 2] * 2 + 1], Q[M[i * 2 + 1] * 2], Q[M[i * 2 + 1] * 2 + 1]) < t2) o.push(i); return o; };
  for (let k = 0; k < tries; k++) { const s = new Set(); while (s.size < 8) s.add(r() * n | 0); let I = inl(fitE(P, Q, M, [...s], 1).E); if (I.length > best.length) { for (let z = 0; z < 2 && I.length >= 8; z++) { const J = inl(fitE(P, Q, M, I, 1).E); if (J.length <= I.length) break; I = J; } best = I; tries = Math.min(tries, Math.ceil(Math.log(0.005) / Math.log(1 - Math.min(0.999, (best.length / n) ** 8))) + 10); } }
  if (best.length < 16) return null; const o = []; for (const i of best) o.push(M[i * 2], M[i * 2 + 1]); return o;
}
/* The lens, from the photos alone: only with the right f does the link between two
   photos look like one rigid camera moved (two equal singular values). */
function guessLens(feats, pairs, f0) {
  const R = feats.map(f => rays(f, f.w, f.h, 1)), use = [...pairs].sort((a, b) => b.m.length - a.m.length).slice(0, 80), Fs = use.map(p => fitE(R[p.a], R[p.b], p.m, Array.from({ length: p.m.length / 2 }, (_, i) => i), 1).E), out = [];
  for (let f = 0.5; f < 2.2; f *= 1.025) { const c = Fs.map(F => { const E = F.map((v, i) => v * (i < 6 ? f : 1) * (i % 3 < 2 ? f : 1)), e = eig(mul(tr(E), E), 3); return Math.min(0.12, 1 - Math.sqrt(Math.max(0, e[1].w) / e[2].w)); }); out.push({ f, c: c.reduce((a, b) => a + b, 0) / c.length }); }
  out.sort((a, b) => a.c - b.c); const pick = []; for (const o of [...out, { f: f0 }]) if (pick.length < 3 && pick.every(p => Math.abs(Math.log(p / o.f)) > 0.12)) pick.push(o.f); if (S.log) S.log('lens guesses', out.slice(0, 4).map(o => o.f.toFixed(3) + ':' + o.c.toFixed(4)).join(' ')); return pick;
}
function tri2(a, x, b, y) {                  // middle of the closest approach of two rays, and their angle
  const A = centre(a), B = centre(b), p = unit(app(tr(a.R), x)), q = unit(app(tr(b.R), y)), w = A.map((v, i) => v - B[i]), k = dot(p, q), d = dot(p, w), e = dot(q, w), n = 1 - k * k; if (n < 1e-9) return null; const s = (k * e - d) / n, t = (e - k * d) / n; return { X: A.map((v, i) => (v + s * p[i] + B[i] + t * q[i]) / 2), ang: Math.acos(Math.min(1, k)) * 57.2958, front: s > 0 && t > 0 };
}
function relPose(P, Q, M) {
  const idx = Array.from({ length: M.length / 2 }, (_, i) => i), { u1, u2, v1, v2 } = fitE(P, Q, M, idx), u3 = cross(u1, u2), v3 = cross(v1, v2), U = [u1[0], u2[0], u3[0], u1[1], u2[1], u3[1], u1[2], u2[2], u3[2]], Vt = [...v1, ...v2, ...v3], W = [0, -1, 0, 1, 0, 0, 0, 0, 1]; let best = null; const a = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
  for (const w of [W, tr(W)]) for (const s of [1, -1]) { const b = { R: mul(U, mul(w, Vt)), t: u3.map(v => v * s) }; let n = 0; const g = []; for (const i of idx) { const r = tri2(a, [P[M[i * 2] * 2], P[M[i * 2] * 2 + 1], 1], b, [Q[M[i * 2 + 1] * 2], Q[M[i * 2 + 1] * 2 + 1], 1]); if (r && r.front) { n++; g.push(r.ang); } } if (!best || n > best.n) best = { n, a, b, ang: g.sort((x, y) => x - y)[g.length >> 1] || 0 }; } return best;
}

/* ---------- placing one more photo ---------- */
function quartic(c) {                        // real roots, highest power first
  if (Math.abs(c[0]) < 1e-14) return []; const a = c.map(v => v / c[0]), z = [[1, 0], [0.4, 0.9], [-0.65, 0.72], [-0.908, -0.297]];
  for (let it = 0; it < 60; it++) { let mv = 0; for (let i = 0; i < 4; i++) { let [x, y] = z[i], p = 1, q = 0; for (let k = 1; k < 5; k++) { const t = p * x - q * y + a[k]; q = p * y + q * x; p = t; } let u = 1, v = 0; for (let j = 0; j < 4; j++) if (j !== i) { const e = x - z[j][0], f = y - z[j][1], t = u * e - v * f; v = u * f + v * e; u = t; } const m = u * u + v * v || 1e-30, dx = (p * u + q * v) / m, dy = (q * u - p * v) / m; z[i] = [x - dx, y - dy]; mv += Math.abs(dx) + Math.abs(dy); } if (mv < 1e-12) break; } return z.filter(r => Math.abs(r[1]) < 1e-6 * (1 + Math.abs(r[0]))).map(r => r[0]);
}
function p3p(X, x) {
  const j = x.map(unit), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), a2 = d(X[1], X[2]) ** 2, b2 = d(X[0], X[2]) ** 2, c2 = d(X[0], X[1]) ** 2, A = dot(j[1], j[2]), B = dot(j[0], j[2]), G = dot(j[0], j[1]), q = (a2 - c2) / b2, p = (a2 + c2) / b2; if (!(b2 > 1e-12 && a2 > 1e-12 && c2 > 1e-12)) return [];
  const v = quartic([(q - 1) ** 2 - 4 * c2 / b2 * A * A, 4 * (q * (1 - q) * B - (1 - p) * A * G + 2 * c2 / b2 * A * A * B), 2 * (q * q - 1 + 2 * q * q * B * B + 2 * (b2 - c2) / b2 * A * A - 4 * p * A * B * G + 2 * (b2 - a2) / b2 * G * G), 4 * (-q * (1 + q) * B + 2 * a2 / b2 * G * G * B - (1 - p) * A * G), (1 + q) ** 2 - 4 * a2 / b2 * G * G]), o = [];
  for (const w of v) { if (w <= 0) continue; const u = ((q - 1) * w * w - 2 * q * B * w + 1 + q) / (2 * (G - w * A)), s = Math.sqrt(b2 / (1 + w * w - 2 * w * B)); if (!(u > 0 && s > 0)) continue; const Y = [j[0].map(e => e * s), j[1].map(e => e * s * u), j[2].map(e => e * s * w)];
    const fr = T => { const e = unit(T[1].map((g, i) => g - T[0][i])), n = unit(cross(e, T[2].map((g, i) => g - T[0][i]))), m = cross(n, e); return [e[0], m[0], n[0], e[1], m[1], n[1], e[2], m[2], n[2]]; }, R = mul(fr(Y), tr(fr(X))), t = app(R, X[0]).map((g, i) => Y[0][i] - g); if (R.every(Number.isFinite)) o.push({ R, t }); } return o;
}
/* obs: [{X, u, v}] with u,v already straightened and divided by f */
function pnp(obs, thr, seed) {
  const n = obs.length, r = rng(seed), t2 = thr * thr; let best = null, bi = [], tries = 1500; const inl = c => obs.filter(o => { const p = app(c.R, o.X), z = p[2] + c.t[2]; return z > 1e-6 && ((p[0] + c.t[0]) / z - o.u) ** 2 + ((p[1] + c.t[1]) / z - o.v) ** 2 < t2; });
  for (let k = 0; k < tries; k++) { const s = new Set(); while (s.size < 3) s.add(r() * n | 0); const e = [...s].map(i => obs[i]); for (const c of p3p(e.map(o => o.X), e.map(o => [o.u, o.v, 1]))) { const I = inl(c); if (I.length > bi.length) { best = c; bi = I; tries = Math.min(tries, Math.ceil(Math.log(0.001) / Math.log(1 - Math.min(0.999, (I.length / n) ** 3))) + 20); } } } return best && { c: best, n: bi.length };
}

/* ---------- the whole arrangement at once (bundle adjustment) ---------- */
/* st: {cams (or null), pts:[{X, o:[[cam,u,v]...]}], f, k}; u,v = pixels from centre / long side */
function bundle(st, iters, fixLens) {
  const id = [], cams = st.cams; cams.forEach((c, i) => { if (c) id.push(i); }); const slot = []; id.forEach((c, i) => slot[c] = i); const nc = id.length, N = nc * 6 + 2, HUB = 0.0012, pts = st.pts.filter(p => p.X); let lam = 1e-4;
  const cost = (C, X, f, k) => { let s = 0; for (let i = 0; i < pts.length; i++) for (const o of pts[i].o) { const c = C[o[0]]; if (!c) continue; const p = app(c.R, X[i]), z = p[2] + c.t[2], x = (p[0] + c.t[0]) / z, y = (p[1] + c.t[1]) / z, g = f * (1 + k * (x * x + y * y)), e = z > 0 ? Math.hypot(g * x - o[1], g * y - o[2]) : 1; s += e < HUB ? e * e : HUB * (2 * e - HUB); } return s; };
  let X = pts.map(p => p.X), cur = cost(cams, X, st.f, st.k);
  for (let it = 0; it < iters; it++) {
    const A = new Float64Array(N * N), b = new Float64Array(N), keep = [], f = st.f, k = st.k;
    for (let i = 0; i < pts.length; i++) {
      const V = [0, 0, 0, 0, 0, 0], g = [0, 0, 0], O = [], WL = [0, 0, 0, 0, 0, 0];
      for (const o of pts[i].o) { const c = cams[o[0]]; if (!c) continue; const R = c.R, p = app(R, X[i]), z = p[2] + c.t[2], x = (p[0] + c.t[0]) / z, y = (p[1] + c.t[1]) / z, r2 = x * x + y * y, s = 1 + k * r2, du = o[1] - f * s * x, dv = o[2] - f * s * y, e = Math.hypot(du, dv); if (z <= 0) continue; const w = e < HUB ? 1 : HUB / e, a = f * (s + 2 * k * x * x) / z, h = f * 2 * k * x * y / z, d = f * (s + 2 * k * y * y) / z, U = [a, h, -(a * x + h * y)], T = [h, d, -(h * x + d * y)];
        const J = [[U[1] * -p[2] + U[2] * p[1], U[0] * p[2] - U[2] * p[0], -U[0] * p[1] + U[1] * p[0], ...U], [T[1] * -p[2] + T[2] * p[1], T[0] * p[2] - T[2] * p[0], -T[0] * p[1] + T[1] * p[0], ...T]], P = [[0, 1, 2].map(q => U[0] * R[q] + U[1] * R[3 + q] + U[2] * R[6 + q]), [0, 1, 2].map(q => T[0] * R[q] + T[1] * R[3 + q] + T[2] * R[6 + q])], I = [[s * x, f * r2 * x], [s * y, f * r2 * y]], W = new Float64Array(18), off = slot[o[0]] * 6, res = [du, dv];
        for (let m = 0; m < 2; m++) { const j = J[m], q = P[m], l = I[m], e = res[m] * w; for (let a = 0; a < 6; a++) { b[off + a] += j[a] * e; for (let c = 0; c < 6; c++) A[(off + a) * N + off + c] += w * j[a] * j[c]; for (let c = 0; c < 3; c++) W[a * 3 + c] += w * j[a] * q[c]; for (let c = 0; c < 2; c++) { A[(off + a) * N + N - 2 + c] += w * j[a] * l[c]; A[(N - 2 + c) * N + off + a] += w * j[a] * l[c]; } } for (let a = 0; a < 2; a++) { b[N - 2 + a] += l[a] * e; for (let c = 0; c < 2; c++) A[(N - 2 + a) * N + N - 2 + c] += w * l[a] * l[c]; for (let c = 0; c < 3; c++) WL[a * 3 + c] += w * l[a] * q[c]; } V[0] += w * q[0] * q[0]; V[1] += w * q[0] * q[1]; V[2] += w * q[0] * q[2]; V[3] += w * q[1] * q[1]; V[4] += w * q[1] * q[2]; V[5] += w * q[2] * q[2]; for (let c = 0; c < 3; c++) g[c] += q[c] * e; } O.push([off, W]); }
      const m = 1 + lam, a = V[0] * m + 1e-12, d = V[3] * m + 1e-12, h = V[5] * m + 1e-12, B = V[1], C = V[2], E = V[4], D = a * (d * h - E * E) - B * (B * h - C * E) + C * (B * E - C * d); if (!(D > 0) || O.length < 2) { keep.push(null); continue; }
      const i0 = (d * h - E * E) / D, i1 = (C * E - B * h) / D, i2 = (B * E - C * d) / D, i3 = (a * h - C * C) / D, i4 = (B * C - a * E) / D, i5 = (a * d - B * B) / D, Y = O.map(([, W]) => { const y = new Float64Array(18); for (let r = 0; r < 6; r++) { const p = W[r * 3], q = W[r * 3 + 1], s = W[r * 3 + 2]; y[r * 3] = p * i0 + q * i1 + s * i2; y[r * 3 + 1] = p * i1 + q * i3 + s * i4; y[r * 3 + 2] = p * i2 + q * i4 + s * i5; } return y; }), YL = []; for (let r = 0; r < 2; r++) { const p = WL[r * 3], q = WL[r * 3 + 1], s = WL[r * 3 + 2]; YL.push(p * i0 + q * i1 + s * i2, p * i1 + q * i3 + s * i4, p * i2 + q * i4 + s * i5); }
      for (let q = 0; q < O.length; q++) { const oa = O[q][0], y = Y[q]; for (let r = 0; r < 6; r++) b[oa + r] -= y[r * 3] * g[0] + y[r * 3 + 1] * g[1] + y[r * 3 + 2] * g[2]; for (let s = 0; s < O.length; s++) { const ob = O[s][0], W = O[s][1]; for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) A[(oa + r) * N + ob + c] -= y[r * 3] * W[c * 3] + y[r * 3 + 1] * W[c * 3 + 1] + y[r * 3 + 2] * W[c * 3 + 2]; } for (let r = 0; r < 6; r++) for (let c = 0; c < 2; c++) { const v = y[r * 3] * WL[c * 3] + y[r * 3 + 1] * WL[c * 3 + 1] + y[r * 3 + 2] * WL[c * 3 + 2]; A[(oa + r) * N + N - 2 + c] -= v; A[(N - 2 + c) * N + oa + r] -= v; } }
      for (let r = 0; r < 2; r++) { b[N - 2 + r] -= YL[r * 3] * g[0] + YL[r * 3 + 1] * g[1] + YL[r * 3 + 2] * g[2]; for (let c = 0; c < 2; c++) A[(N - 2 + r) * N + N - 2 + c] -= YL[r * 3] * WL[c * 3] + YL[r * 3 + 1] * WL[c * 3 + 1] + YL[r * 3 + 2] * WL[c * 3 + 2]; } keep.push([[i0, i1, i2, i3, i4, i5], g, O, WL]); }
    for (let i = 0; i < N; i++) A[i * N + i] = A[i * N + i] * (1 + lam) + 1e-9; const big = 1e12, w1 = nc * 2e-4; if (fixLens) { A[(N - 2) * N + N - 2] += big; A[N * N - 1] += big; } else { A[N * N - 1] += w1; b[N - 1] -= w1 * k; }
    const x = Float64Array.from(b); if (!solveSym(A, x, N)) { lam = Math.max(lam * 10, 1e-6); if (lam > 1e8) break; continue; }
    const C = cams.slice(); id.forEach((c, i) => { const o = i * 6; C[c] = { ...cams[c], R: mul(expR(x[o], x[o + 1], x[o + 2]), cams[c].R), t: [cams[c].t[0] + x[o + 3], cams[c].t[1] + x[o + 4], cams[c].t[2] + x[o + 5]] }; }); const nf = f + x[N - 2], nk = k + x[N - 1];
    const NX = X.map((p, i) => { const K = keep[i]; if (!K) return p; const [v, g, O, WL] = K, r = g.slice(); for (const [o, W] of O) for (let c = 0; c < 3; c++) for (let a = 0; a < 6; a++) r[c] -= W[a * 3 + c] * x[o + a]; for (let c = 0; c < 3; c++) r[c] -= WL[c] * x[N - 2] + WL[3 + c] * x[N - 1]; return [p[0] + v[0] * r[0] + v[1] * r[1] + v[2] * r[2], p[1] + v[1] * r[0] + v[3] * r[1] + v[4] * r[2], p[2] + v[2] * r[0] + v[4] * r[1] + v[5] * r[2]]; }), n = nf > 0.3 && nf < 5 && Math.abs(nk) < 0.7 ? cost(C, NX, nf, nk) : Infinity;
    if (n < cur) { const g = (cur - n) / cur; id.forEach(c => cams[c] = C[c]); X = NX; st.f = nf; st.k = nk; cur = n; lam = Math.max(1e-9, lam / 8); if (g < 1e-4) break; } else { lam *= 10; if (lam > 1e6) break; }
  }
  pts.forEach((p, i) => p.X = X[i]); return cur;
}

/* feats: [{n,xy,w,h}], pairs: [{a,b,m:[i,j,...]}] checked matches, f0 first guess. */
function solve(feats, pairs, f0, tick) {
  const T = tick || (() => { }), n = feats.length, base = [0]; feats.forEach((f, i) => base.push(base[i] + f.n)); const par = new Int32Array(base[n]).map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (const p of pairs) for (let i = 0; i < p.m.length; i += 2) { const a = find(base[p.a] + p.m[i]), b = find(base[p.b] + p.m[i + 1]); if (a !== b) par[a] = b; }
  const G = new Map(); feats.forEach((f, c) => { const L = Math.max(f.w, f.h); for (let i = 0; i < f.n; i++) { const r = find(base[c] + i); if (!G.has(r)) G.set(r, []); G.get(r).push([c, (f.xy[i * 2] + 0.5 - f.w / 2) / L, (f.xy[i * 2 + 1] + 0.5 - f.h / 2) / L]); } });
  const pts = []; for (const o of G.values()) { if (o.length < 2) continue; const s = new Set(o.map(q => q[0])); if (s.size === o.length) pts.push({ X: null, o, all: o }); }
  const by = feats.map(() => []); for (const p of pts) for (const o of p.all) by[o[0]].push(p); const R = feats.map(f => rays(f, f.w, f.h, f0));
  const cand = [...pairs].sort((a, b) => b.m.length - a.m.length).slice(0, 60).map(p => ({ p, r: relPose(R[p.a], R[p.b], p.m) })).map(c => ({ ...c, s: c.r.ang < 4 ? 0 : Math.min(c.r.n, 300) * Math.min(c.r.ang, 14) })).sort((a, b) => b.s - a.s).filter(c => c.s > 0);
  let best = null;
  for (const c of cand.slice(0, 3)) {        // a poor first pair ruins everything: try a few
    for (const p of pts) { p.X = null; p.o = p.all; } const st = { cams: feats.map(() => null), pts, f: f0, k: 0 }; st.cams[c.p.a] = c.r.a; st.cams[c.p.b] = c.r.b; const failed = new Map();
    const un = (u, v) => { let x = u / st.f, y = v / st.f; const a = x, b = y; for (let i = 0; i < 6; i++) { const s = 1 + st.k * (x * x + y * y); x = a / s; y = b / s; } return [x, y, 1]; };
    const err = (p, o) => { const c = st.cams[o[0]], q = app(c.R, p.X), z = q[2] + c.t[2], x = (q[0] + c.t[0]) / z, y = (q[1] + c.t[1]) / z, s = st.f * (1 + st.k * (x * x + y * y)); return z > 0 ? Math.hypot(s * x - o[1], s * y - o[2]) : 1; };
    const grow = thr => { for (const p of pts) { if (p.X) continue; const o = p.all.filter(q => st.cams[q[0]]); if (o.length < 2) continue; let b = null; for (let i = 0; i < Math.min(o.length, 6); i++) for (let j = i + 1; j < Math.min(o.length, 6); j++) { const t = tri2(st.cams[o[i][0]], un(o[i][1], o[i][2]), st.cams[o[j][0]], un(o[j][1], o[j][2])); if (!t || !t.front || t.ang < 1.5 || (b && t.ang < b.ang && b.n > 2)) continue; p.X = t.X; const g = o.filter(q => err(p, q) < thr).length; if (g >= 2 && (!b || g > b.n || (g === b.n && t.ang > b.ang))) b = { X: t.X, n: g, ang: t.ang }; } p.X = b && b.X; if (b) p.o = p.all.filter(q => !st.cams[q[0]] || err(p, q) < thr); } };
    const clean = thr => { let bad = 0; for (const p of pts) { if (!p.X) continue; const o = p.all.filter(q => st.cams[q[0]] && err(p, q) < thr); let ang = 0; for (let i = 1; i < o.length; i++) { const a = centre(st.cams[o[0][0]]), b = centre(st.cams[o[i][0]]); ang = Math.max(ang, Math.acos(Math.min(1, dot(unit(a.map((v, k) => v - p.X[k])), unit(b.map((v, k) => v - p.X[k])))))); } if (o.length < 2 || ang < 0.026) { p.X = null; bad++; } else p.o = o; } return bad; };
    grow(0.006); bundle(st, 15, true); clean(0.005);
    for (; ;) {
      const have = st.cams.filter(Boolean).length; T(have / n); let bi = -1, bn = 0; feats.forEach((_, i) => { if (st.cams[i] || (failed.get(i) || 0) > have) return; const g = new Set(); let k = 0; for (const p of by[i]) if (p.X) { k++; const o = p.all.find(q => q[0] === i); g.add((o[1] * 10 + 9 | 0) * 20 + (o[2] * 10 + 9 | 0)); } const s = g.size * 10 + k; if (k >= 12 && s > bn) { bn = s; bi = i; } }); if (bi < 0) break;
      const ob = []; for (const p of by[bi]) if (p.X) { const o = p.all.find(q => q[0] === bi), r = un(o[1], o[2]); ob.push({ X: p.X, u: r[0], v: r[1] }); } const r = pnp(ob, 0.005 / st.f, bi + 7); if (!r || r.n < 12 || r.n < ob.length * 0.25) { failed.set(bi, have + 1); continue; }
      st.cams[bi] = r.c; const now = have + 1; grow(0.004); bundle(st, now < 8 || now % 5 === 0 ? 12 : 4, now < 4); clean(0.004); grow(0.004);
      st.cams.forEach((c, i) => { if (c && by[i].filter(p => p.X && p.o.some(o => o[0] === i)).length < 10) { st.cams[i] = null; failed.set(i, now + 1); } });
    }
    for (let i = 0; i < 3; i++) { grow(0.003); bundle(st, 25, false); clean(i ? 0.002 : 0.003); } const m = st.cams.filter(Boolean).length, P = pts.filter(p => p.X); let e = 0, q = 0; for (const p of P) for (const o of p.o) if (st.cams[o[0]]) { e += err(p, o) ** 2; q++; }
    const res = { m, f: st.f, k1: st.k, cams: st.cams.map(c => c && { R: c.R, t: c.t }), pts: P.map(p => ({ X: p.X, o: p.o.filter(o => st.cams[o[0]]).map(o => o[0]) })), rms: Math.sqrt(e / q) * 1000 }; if (!best || res.m > best.m) best = res; if (m >= n * 0.8) break;
  }
  return best;
}
/* Which pairs deserve the slow comparison: c[i] = quick matches for pair i. */
function choose(all, c, n) { const deg = new Array(n).fill(0); return all.map((p, i) => ({ ...p, c: c[i] })).filter(p => p.c >= 3).sort((x, y) => y.c - x.c).filter(p => (deg[p.a] < 14 || deg[p.b] < 14) && ++deg[p.a] && ++deg[p.b]); }
/* A right answer fits to about half a pixel and is held up by many points; a wrong
   one never manages both. (Measured on real sets: 0.42-0.49 right, 0.57-0.74 wrong.) */
const sound = r => !!r && r.rms < 0.54 && r.pts.length > r.m * 60;
/* Try likely lenses until one explains the photos. */
function solveAny(feats, pairs, known, tick) {
  pairs = pairs.filter(p => p.m.length >= 50); if (!pairs.length) return null; const list = []; for (const f of [...(known ? [known] : []), ...guessLens(feats, pairs, known || 0.72), 0.7, 0.82, 0.95, 1.08]) if (list.every(q => Math.abs(Math.log(q / f)) > 0.08)) list.push(f);
  let best = null; const val = r => r.m * Math.sqrt(r.pts.length) / r.rms; for (const f of list.slice(0, 6)) { const r = solve(feats, pairs, f, tick); if (S.log) S.log('try', f.toFixed(3), r && [r.m, r.f.toFixed(4), r.pts.length, r.rms.toFixed(3)]); if (r && (!best || val(r) > val(best))) best = r; if (sound(best) && best.m >= feats.length * 0.8) break; } if (best) best.sound = sound(best); return best;
}
Object.assign(S, { solveAny, choose, guessLens, features, match, rays, verify, relPose, solve, bundle, p3p, centre, tri2, mul, tr, app, rng, eig });
root.SfM = S; if (typeof module !== 'undefined') module.exports = S;
})(typeof self !== 'undefined' ? self : globalThis);
