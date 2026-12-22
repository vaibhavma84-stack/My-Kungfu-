/* A copy of scan3d/app/engine.js, whose test measures it. Here the cameras come from
   sfm.js and not a printed mat; dense.js scales the scene to the sizes it expects. */
/* Scan3D reconstruction engine. Plain JS, no libraries: runs in a Web Worker on
   the phone and in Node for the tests.

   photos -> marker corners -> camera poses -> depth maps -> volume -> mesh

   World frame: millimetres, origin at the centre of the mat, x right and y up
   on the page, z up out of the paper. Camera frame: x right, y down, z forward,
   Xc = R X + t. */
(function (root) {
'use strict';
const S3 = {};

/* ---------- the mat ---------- */
const MARK = 27, CELL = MARK / 6;           // marker side; 4x4 bits inside a black border
const MATW = 190, MATH = 277;               // extent of the printed area on A4
const IN_W = 122, IN_H = 209, SPECK = 4;    // speckled centre where the object stands

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function rot4(c) {                          // 4x4 code turned a quarter turn
  let o = 0;
  for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++)
    if (c >> (r * 4 + q) & 1) o |= 1 << (q * 4 + (3 - r));
  return o;
}
function pop(x) { let n = 0; while (x) { x &= x - 1; n++; } return n; }
// Codes far apart from each other in every orientation, and from themselves turned.
const CODES = (() => {
  const r = rng(20240), out = [];
  while (out.length < 20) {
    const c = Math.floor(r() * 65536), k = pop(c);
    if (k < 5 || k > 11) continue;
    const c1 = rot4(c), c2 = rot4(c1), c3 = rot4(c2);
    if (pop(c ^ c1) < 4 || pop(c ^ c2) < 4) continue;
    if (out.every(o => [c, c1, c2, c3].every(v => pop(v ^ o) >= 4))) out.push(c);
  }
  return out;
})();
// Top-left corner of each marker, page-style (x right, y DOWN from mat's top-left)
const MARKERS = (() => {
  const m = [], px = (MATW - MARK) / 4, py = (MATH - MARK) / 6;
  for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++)
    if (r === 0 || r === 6 || c === 0 || c === 4) m.push({ id: m.length, x: c * px, y: r * py });
  return m;
})();
const SPECKS = (() => {
  const r = rng(777), nx = Math.floor(IN_W / SPECK), ny = Math.floor(IN_H / SPECK), a = new Uint8Array(nx * ny);
  for (let i = 0; i < a.length; i++) a[i] = r() < 0.5 ? 1 : 0;
  return { nx, ny, a, x0: (MATW - nx * SPECK) / 2, y0: (MATH - ny * SPECK) / 2 };
})();
/* Every dark rectangle on the mat: {x,y,w,h,g}, page-style mm, g = grey 0..1 */
function matRects() {
  const o = [];
  for (const m of MARKERS) {
    const code = CODES[m.id];
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
      const edge = r === 0 || r === 5 || c === 0 || c === 5;
      if (edge || !(code >> ((r - 1) * 4 + (c - 1)) & 1))
        o.push({ x: m.x + c * CELL, y: m.y + r * CELL, w: CELL, h: CELL, g: 0 });
    }
  }
  for (let r = 0; r < SPECKS.ny; r++) for (let c = 0; c < SPECKS.nx; c++)
    if (SPECKS.a[r * SPECKS.nx + c])
      o.push({ x: SPECKS.x0 + c * SPECK, y: SPECKS.y0 + r * SPECK, w: SPECK, h: SPECK, g: 0.45 });
  return o;
}
/* A one-page A4 PDF of the mat, written by hand. */
function matPDF() {
  const k = 72 / 25.4, ox = (210 - MATW) / 2, oy = (297 - MATH) / 2;
  let s = '', g = -1;
  for (const r of matRects()) {
    if (r.g !== g) { g = r.g; s += g + ' g\n'; }
    // a hair of overlap, so viewers do not draw white seams between cells
    s += ((ox + r.x) * k).toFixed(3) + ' ' + ((297 - oy - r.y - r.h) * k).toFixed(3) + ' ' +
      (r.w * k + 0.02).toFixed(3) + ' ' + (r.h * k + 0.02).toFixed(3) + ' re f\n';
  }
  s += '0.3 g BT /F1 7 Tf ' + (ox * k).toFixed(1) + ' 14 Td (Scan3D mat. Print at 100% / actual size on A4. A marker should measure ' + MARK + ' mm.) Tj ET\n';
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.276 841.89]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    '<</Length ' + s.length + '>>\nstream\n' + s + 'endstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n'; const at = [];
  obj.forEach((o, i) => { at.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length;
  out += 'xref\n0 6\n0000000000 65535 f \n' + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer<</Size 6/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
  return out;
}
const RPM = 2;                              // raster px per mm
let matImg = null;
function matRaster() {
  if (matImg) return matImg;
  const w = MATW * RPM + 1, h = MATH * RPM + 1, a = new Float32Array(w * h).fill(1);
  for (const r of matRects())
    for (let y = Math.round(r.y * RPM); y < Math.round((r.y + r.h) * RPM); y++)
      for (let x = Math.round(r.x * RPM); x < Math.round((r.x + r.w) * RPM); x++) a[y * w + x] = r.g;
  return matImg = { w, h, a: blur(a, w, h) };
}
function markerCorners(id) {                // world x,y: TL, TR, BR, BL as printed
  const m = MARKERS[id], x = m.x - MATW / 2, y = MATH / 2 - m.y;
  return [[x, y], [x + MARK, y], [x + MARK, y - MARK], [x, y - MARK]];
}

/* ---------- small maths ---------- */
function blur(a, w, h) {                    // 1-2-1 both ways
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    t[i] = (a[x ? i - 1 : i] + 2 * a[i] + a[x < w - 1 ? i + 1 : i]) / 4;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    o[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4;
  }
  return o;
}
function bil(a, w, h, x, y) {
  if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) return -1;
  const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * w + xi;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
}
function solve(A, b) {                      // Gauss with pivoting; A is an array of rows
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    if (Math.abs(A[p][i]) < 1e-14) return null;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let j = i + 1; j < n; j++) {
      const f = A[j][i] / A[i][i];
      if (f) { for (let k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; }
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k];
    b[i] /= A[i][i];
  }
  return b;
}
const zeros = (n, m) => Array.from({ length: n }, () => new Array(m).fill(0));
function mul3(A, B) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return o;
}
function expR(x, y, z) {
  const a = Math.hypot(x, y, z);
  if (a < 1e-12) return [1, -z, y, z, 1, -x, -y, x, 1];
  x /= a; y /= a; z /= a;
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s,
    z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
function homography(src, dst) {             // src (x,y) -> dst (u,v)
  const norm = p => {
    let mx = 0, my = 0, s = 0;
    for (const q of p) { mx += q[0]; my += q[1]; } mx /= p.length; my /= p.length;
    for (const q of p) s += Math.hypot(q[0] - mx, q[1] - my);
    return [p.length * Math.SQRT2 / (s || 1), mx, my];
  };
  const a = norm(src), b = norm(dst), A = zeros(8, 8), B = new Array(8).fill(0);
  for (let i = 0; i < src.length; i++) {
    const x = (src[i][0] - a[1]) * a[0], y = (src[i][1] - a[2]) * a[0];
    const u = (dst[i][0] - b[1]) * b[0], v = (dst[i][1] - b[2]) * b[0];
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]])
      for (let r = 0; r < 8; r++) { B[r] += row[r] * rhs; for (let c = 0; c < 8; c++) A[r][c] += row[r] * row[c]; }
  }
  const h = solve(A, B); if (!h) return null;
  const Hn = [...h, 1], Ti = [1 / b[0], 0, b[1], 0, 1 / b[0], b[2], 0, 0, 1], T = [a[0], 0, -a[0] * a[1], 0, a[0], -a[0] * a[2], 0, 0, 1];
  return mul3(Ti, mul3(Hn, T));
}
function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/* ---------- finding the markers ---------- */
/* g: Float32Array or Uint8 grey. Returns [{id, c:[[u,v]x4]}], corners in printed order. */
function detect(g, w, h) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  const R = Math.max(8, Math.round(Math.max(w, h) / 24)), dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      dark[y * w + x] = g[y * w + x] < m * 0.82 - 2 ? 1 : 0;
    }
  }
  const found = new Map(), st = new Int32Array(w * h), minA = Math.max(60, w * h * 1e-4);
  for (let s = 0; s < w * h; s++) {
    if (dark[s] !== 1) continue;
    let n = 0, k = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; st[n++] = s; dark[s] = 2;
    while (k < n) {
      const p = st[k++], x = p % w, y = (p / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x && dark[p - 1] === 1) { dark[p - 1] = 2; st[n++] = p - 1; }
      if (x < w - 1 && dark[p + 1] === 1) { dark[p + 1] = 2; st[n++] = p + 1; }
      if (y && dark[p - w] === 1) { dark[p - w] = 2; st[n++] = p - w; }
      if (y < h - 1 && dark[p + w] === 1) { dark[p + w] = 2; st[n++] = p + w; }
    }
    if (n < minA || x1 - x0 < 9 || y1 - y0 < 7 || x0 < 2 || y0 < 2 || x1 > w - 3 || y1 > h - 3) continue;
    if (n > (x1 - x0 + 1) * (y1 - y0 + 1) * 0.98 || x1 - x0 > w * 0.6) continue;
    const q = quadOf(st, n, w, y0, y1); if (!q) continue;
    const e = refine(g, w, h, q); if (!e) continue;
    const m = decode(g, w, h, e); if (!m) continue;
    const old = found.get(m.id);
    if (!old || m.err < old.err) found.set(m.id, m);
  }
  return [...found.values()].map(m => ({ id: m.id, c: m.c }));
}
function quadOf(st, n, w, y0, y1) {
  const H = y1 - y0 + 1, lo = new Int32Array(H).fill(1e9), hi = new Int32Array(H).fill(-1);
  for (let i = 0; i < n; i++) { const x = st[i] % w, y = ((st[i] / w) | 0) - y0; if (x < lo[y]) lo[y] = x; if (x > hi[y]) hi[y] = x; }
  const P = []; let mx = 0, my = 0;
  for (let y = 0; y < H; y++) if (hi[y] >= 0) { P.push([lo[y], y + y0], [hi[y], y + y0]); mx += lo[y] + hi[y]; my += 2 * (y + y0); }
  mx /= P.length; my /= P.length;
  const far = f => { let b = -1, p = null; for (const q of P) { const d = f(q); if (d > b) { b = d; p = q; } } return [p, b]; };
  const a = far(p => (p[0] - mx) ** 2 + (p[1] - my) ** 2)[0], c = far(p => (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2)[0];
  const cr = p => (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
  const [b, bd] = far(cr), [d, dd] = far(p => -cr(p));
  if (bd <= 0 || dd <= 0) return null;
  const area = (bd + dd) / 2; let hull = 0;
  for (let y = 0; y < H; y++) if (hi[y] >= 0) hull += hi[y] - lo[y] + 1;
  if (hull / area > 1.35 || hull / area < 0.8 || n < area * 0.4) return null;
  return [a, d, c, b];                      // clockwise on screen (y down)
}
function refine(g, w, h, q) {
  const L = [], cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  for (let s = 0; s < 4; s++) {
    const a = q[s], b = q[(s + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 7) return null;
    let nx = dy / len, ny = -dx / len;      // outward normal
    if (nx * (a[0] - cx) + ny * (a[1] - cy) < 0) { nx = -nx; ny = -ny; }
    const reach = Math.min(4, Math.max(2, len / 14)), stp = 0.5, pts = [], ns = Math.max(8, Math.min(30, len / 2 | 0));
    for (let i = 0; i < ns; i++) {
      const t = 0.12 + 0.76 * i / (ns - 1), px = a[0] + dx * t, py = a[1] + dy * t, G = []; let bi = -1, bv = 4;
      for (let k = -reach; k <= reach; k += stp) {
        const o = bil(g, w, h, px + nx * (k + 0.75), py + ny * (k + 0.75)), n = bil(g, w, h, px + nx * (k - 0.75), py + ny * (k - 0.75));
        const v = o < 0 || n < 0 ? 0 : o - n; G.push(v); if (v > bv) { bv = v; bi = G.length - 1; }
      }
      if (bi <= 0 || bi >= G.length - 1) continue;
      const l = G[bi - 1], r = G[bi + 1], den = l - 2 * bv + r, k = -reach + stp * (bi + (den ? 0.5 * (l - r) / den : 0));
      pts.push([px + nx * k, py + ny * k]);
    }
    if (pts.length < 5) return null;
    let use = pts, line;
    for (let it = 0; it < 3; it++) {
      let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
      for (const p of use) { mx += p[0]; my += p[1]; } mx /= use.length; my /= use.length;
      for (const p of use) { const u = p[0] - mx, v = p[1] - my; xx += u * u; xy += u * v; yy += v * v; }
      const th = 0.5 * Math.atan2(2 * xy, xx - yy); line = [-Math.sin(th), Math.cos(th), 0]; line[2] = -(line[0] * mx + line[1] * my);
      const r = use.map(p => Math.abs(line[0] * p[0] + line[1] * p[1] + line[2])), md = [...r].sort((x, y) => x - y)[r.length >> 1];
      const nu = use.filter((_, i) => r[i] <= Math.max(0.25, 2.5 * md)); if (nu.length < 5) break; use = nu;
    }
    L.push(line);
  }
  const c = [];
  for (let s = 0; s < 4; s++) {             // corner s = side s-1 meets side s
    const p = L[(s + 3) % 4], r = L[s], d = p[0] * r[1] - p[1] * r[0]; if (Math.abs(d) < 0.05) return null;
    const x = (p[1] * r[2] - p[2] * r[1]) / d, y = (p[2] * r[0] - p[0] * r[2]) / d;
    if (Math.hypot(x - q[s][0], y - q[s][1]) > 7) return null;
    c.push([x, y]);
  }
  return c;
}
function decode(g, w, h, c) {
  const H = homography([[0, 0], [6, 0], [6, 6], [0, 6]], c); if (!H) return null;
  const v = []; let lo = 1e9, hi = -1e9;
  for (let r = 0; r < 6; r++) for (let q = 0; q < 6; q++) {
    let s = 0;
    for (const [a, b] of [[.5, .5], [.3, .3], [.7, .3], [.3, .7], [.7, .7]]) {
      const p = applyH(H, q + a, r + b), t = bil(g, w, h, p[0], p[1]); if (t < 0) return null; s += t / 5;
    }
    v.push(s); if (s < lo) lo = s; if (s > hi) hi = s;
  }
  if (hi - lo < 20) return null;
  const th = (lo + hi) / 2; let code = 0, bad = 0;
  for (let r = 0; r < 6; r++) for (let q = 0; q < 6; q++) {
    const lit = v[r * 6 + q] > th;
    if (r === 0 || r === 5 || q === 0 || q === 5) { if (lit) bad++; } else if (lit) code |= 1 << ((r - 1) * 4 + q - 1);
  }
  if (bad > 1) return null;
  for (let k = 0; k < 4; k++) {             // k quarter turns to upright
    for (let id = 0; id < 20; id++) {
      const e = pop(code ^ CODES[id]);
      if (e + bad <= 1) return { id, err: e + bad, c: [0, 1, 2, 3].map(i => c[(i + 4 - k) % 4]) };
    }
    code = rot4(code);
  }
  return null;
}

/* ---------- camera poses ---------- */
/* views: [{w,h,marks}] -> {f,k1,cams:[{R,t,rms}|null]}; f is in units of the
   photo's longer side, so photos of any size from one camera share it. */
function poseFromH(H, f) {                  // H maps mat mm -> (u-cx, v-cy)/long side
  const a = [H[0] / f, H[3] / f, H[6]], b = [H[1] / f, H[4] / f, H[7]], t = [H[2] / f, H[5] / f, H[8]];
  let s = 2 / (Math.hypot(...a) + Math.hypot(...b)); if (t[2] < 0) s = -s;
  let r1 = a.map(v => v * s), r2 = b.map(v => v * s);
  const n1 = Math.hypot(...r1); r1 = r1.map(v => v / n1);
  const d = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2]; r2 = r2.map((v, i) => v - d * r1[i]);
  const n2 = Math.hypot(...r2); r2 = r2.map(v => v / n2);
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  return { R: [r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]], t: t.map(v => v * s) };
}
function viewH(v) {
  const L = Math.max(v.w, v.h); let src = [], dst = [], own = [];
  for (const m of v.marks) markerCorners(m.id).forEach((p, i) => {
    src.push(p); dst.push([(m.c[i][0] + 0.5 - v.w / 2) / L, (m.c[i][1] + 0.5 - v.h / 2) / L]); own.push(m.id);
  });
  for (;;) {                                // drop a marker that disagrees with the rest
    if (src.length < 12) return null;
    const H = homography(src, dst); if (!H) return null;
    const e = new Map();
    src.forEach((p, i) => { const q = applyH(H, p[0], p[1]); e.set(own[i], Math.max(e.get(own[i]) || 0, Math.hypot(q[0] - dst[i][0], q[1] - dst[i][1]))); });
    let wid = -1, wv = 0.012; e.forEach((x, id) => { if (x > wv) { wv = x; wid = id; } });
    if (wid < 0) return { H, src, dst };
    const keep = own.map(o => o !== wid); src = src.filter((_, i) => keep[i]); dst = dst.filter((_, i) => keep[i]); own = own.filter(o => o !== wid);
  }
}
function quickPose(v, f) { const h = viewH(v); return h ? poseFromH(h.H, f || 0.78) : null; }
function camCentre(c) { const R = c.R, t = c.t; return [0, 1, 2].map(i => -(R[i] * t[0] + R[3 + i] * t[1] + R[6 + i] * t[2])); }

function solveCameras(views) {
  const D = views.map(viewH); let sa = 0, sb = 0;
  for (const d of D) if (d) {
    const H = d.H, n = Math.hypot(H[0], H[3], H[1], H[4]); const g = H.map(x => x / n);
    for (const [a, b] of [[g[0] * g[1] + g[3] * g[4], g[6] * g[7]], [(g[0] ** 2 + g[3] ** 2 - g[1] ** 2 - g[4] ** 2) / 2, (g[6] ** 2 - g[7] ** 2) / 2]]) { sa += a * a; sb -= a * b; }
  }
  // h6,h7 are per mm; w = 1/f^2 falls straight out of the two orthogonality rules
  let f = 0.78; if (sa > 0 && sb > 0) { const e = Math.sqrt(sa / sb); if (e > 0.4 && e < 4) f = e; }
  let k1 = 0; const C = D.map(d => d && poseFromH(d.H, f));
  const proj = (R, t, f, k, p) => {
    const z = R[6] * p[0] + R[7] * p[1] + t[2], x = (R[0] * p[0] + R[1] * p[1] + t[0]) / z, y = (R[3] * p[0] + R[4] * p[1] + t[1]) / z, s = f * (1 + k * (x * x + y * y));
    return [x * s, y * s];
  };
  const HUB = 0.0008;
  const cost = (C, f, k) => { let s = 0; D.forEach((d, i) => { if (d) d.src.forEach((p, j) => { const q = proj(C[i].R, C[i].t, f, k, p), e = Math.hypot(q[0] - d.dst[j][0], q[1] - d.dst[j][1]); s += e < HUB ? e * e : HUB * (2 * e - HUB); }); }); return s; };
  let lam = 1e-3, cur = cost(C, f, k1);
  const step = (c, d) => ({ R: mul3(expR(d[0], d[1], d[2]), c.R), t: [c.t[0] + d[3], c.t[1] + d[4], c.t[2] + d[5]] });
  const nv = D.filter(Boolean).length;
  for (let it = 0; it < 40 && nv; it++) {
    const S = zeros(2, 2), sv = [0, 0], blocks = [];
    D.forEach((d, i) => {
      if (!d) return blocks.push(null);
      const A = zeros(6, 6), B = zeros(6, 2), a = new Array(6).fill(0), Q = zeros(2, 2), qv = [0, 0], eps = [1e-6, 1e-6, 1e-6, 1e-3, 1e-3, 1e-3];
      const alt = eps.map((e, k) => { const x = new Array(6).fill(0); x[k] = e; return step(C[i], x); });
      d.src.forEach((p, j) => {
        const q = proj(C[i].R, C[i].t, f, k1, p), r = [d.dst[j][0] - q[0], d.dst[j][1] - q[1]], e = Math.hypot(...r), w = e < HUB ? 1 : HUB / e;
        const J = alt.map((c, k) => { const u = proj(c.R, c.t, f, k1, p); return [(u[0] - q[0]) / eps[k], (u[1] - q[1]) / eps[k]]; });
        const u = proj(C[i].R, C[i].t, f + 1e-6, k1, p), v = proj(C[i].R, C[i].t, f, k1 + 1e-6, p);
        const G = [[(u[0] - q[0]) / 1e-6, (u[1] - q[1]) / 1e-6], [(v[0] - q[0]) / 1e-6, (v[1] - q[1]) / 1e-6]];
        for (let m = 0; m < 2; m++) {
          for (let x = 0; x < 6; x++) { a[x] += w * J[x][m] * r[m]; for (let y = 0; y < 6; y++) A[x][y] += w * J[x][m] * J[y][m]; for (let y = 0; y < 2; y++) B[x][y] += w * J[x][m] * G[y][m]; }
          for (let x = 0; x < 2; x++) { qv[x] += w * G[x][m] * r[m]; for (let y = 0; y < 2; y++) Q[x][y] += w * G[x][m] * G[y][m]; }
        }
      });
      for (let x = 0; x < 6; x++) A[x][x] *= 1 + lam;
      const cp = () => A.map(r => r.slice());
      const X = [0, 1].map(k => solve(cp(), B.map(r => r[k]))), y = solve(cp(), a.slice());
      if (!X[0] || !X[1] || !y) return blocks.push(null);
      for (let x = 0; x < 2; x++) { for (let z = 0; z < 2; z++) { let s = 0; for (let m = 0; m < 6; m++) s += B[m][x] * X[z][m]; S[x][z] += Q[x][z] - s; } let s = 0; for (let m = 0; m < 6; m++) s += B[m][x] * y[m]; sv[x] += qv[x] - s; }
      blocks.push({ X, y });
    });
    S[0][0] = S[0][0] * (1 + lam) + 1e-9; S[1][1] = S[1][1] * (1 + lam) + nv * 1e-6;  // k1 held weakly at rest
    sv[1] -= nv * 1e-6 * k1;
    const g = nv >= 3 ? solve(S, sv) : [0, 0]; if (!g) break;
    const NC = C.map((c, i) => c && blocks[i] ? step(c, blocks[i].y.map((v, m) => v - blocks[i].X[0][m] * g[0] - blocks[i].X[1][m] * g[1])) : c);
    const nf = f + g[0], nk = k1 + g[1], n = nf > 0.3 && nf < 6 && Math.abs(nk) < 0.6 ? cost(NC, nf, nk) : Infinity;
    if (n < cur) { const gain = cur - n; NC.forEach((c, i) => C[i] = c); f = nf; k1 = nk; cur = n; lam = Math.max(1e-9, lam / 6); if (gain < 1e-7 * cur) break; }
    else { lam *= 8; if (lam > 1e6) break; }
  }
  const cams = C.map((c, i) => {
    if (!c) return null; const d = D[i], L = Math.max(views[i].w, views[i].h); let s = 0;
    d.src.forEach((p, j) => { const q = proj(c.R, c.t, f, k1, p); s += (q[0] - d.dst[j][0]) ** 2 + (q[1] - d.dst[j][1]) ** 2; });
    const rms = Math.sqrt(s / d.src.length) * 1000;           // px in a 1000 px photo
    return rms > 4 || camCentre(c)[2] < 5 ? null : { R: c.R, t: c.t, rms, L };
  });
  return { f, k1, cams };
}

/* ---------- working images ---------- */
/* Grey photo -> small, undistorted, pinhole. view: {w,h,g,cx,cy,f,R,t} */
function workView(g, w, h, cam, f, k1, size) {
  const s = Math.min(1, size / Math.max(w, h)), W = Math.round(w * s), H = Math.round(h * s), L = Math.max(w, h), F = f * L;
  let src = g; for (let k = s; k < 0.75; k *= 1.6) src = blur(src, w, h);
  const o = new Float32Array(W * H), fw = F * s;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = (x + 0.5 - W / 2) / fw, Y = (y + 0.5 - H / 2) / fw, d = F * (1 + k1 * (X * X + Y * Y));
    const v = bil(src, w, h, X * d + w / 2 - 0.5, Y * d + h / 2 - 0.5); o[y * W + x] = v < 0 ? 0 : v;
  }
  return { w: W, h: H, g: o, cx: W / 2 - 0.5, cy: H / 2 - 0.5, f: fw, R: cam.R, t: cam.t };
}

/* 0 no idea, 1 the bare mat (so empty air in front), 2 something hiding the mat.
   One value per STEP x STEP block. */
const STEP = 2, MINVAR = 40;
function matMask(v) {
  const M = matRaster(), gw = Math.floor(v.w / STEP), gh = Math.floor(v.h / STEP), n = new Float32Array(gw * gh).fill(-2), R = v.R, C = camCentre(v);
  const pr = new Float32Array(v.w * v.h).fill(-1);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const a = (x - v.cx) / v.f, b = (y - v.cy) / v.f, dz = R[2] * a + R[5] * b + R[8]; if (dz > -0.02) continue;
    const s = -C[2] / dz, X = C[0] + s * (R[0] * a + R[3] * b + R[6]), Y = C[1] + s * (R[1] * a + R[4] * b + R[7]);
    pr[y * v.w + x] = bil(M.a, M.w, M.h, (X + MATW / 2) * RPM - 0.5, (MATH / 2 - Y) * RPM - 0.5);
  }
  for (let j = 2; j < gh - 2; j++) for (let i = 2; i < gw - 2; i++) {
    const c = j * STEP * v.w + i * STEP; let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, ok = true;
    for (let y = -4; y <= 4 && ok; y += 2) for (let x = -4; x <= 4; x += 2) {
      const p = pr[c + y * v.w + x]; if (p < 0) { ok = false; break; }
      const q = v.g[c + y * v.w + x]; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q;
    }
    if (!ok) continue;
    const va = aa - sa * sa / 25, vb = bb - sb * sb / 25; if (va < 0.15) continue;       // blank paper says nothing
    n[j * gw + i] = vb < 25 ? 0 : (ab - sa * sb / 25) / Math.sqrt(va * vb);
  }
  const o = new Uint8Array(gw * gh);
  for (let i = 0; i < n.length; i++) if (n[i] > -2 && n[i] < 0.5) o[i] = 2;
  for (let j = 2; j < gh - 2; j++) for (let i = 2; i < gw - 2; i++) if (n[j * gw + i] > 0.86)
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) o[(j + y) * gw + i + x] = 1;
  return { w: gw, h: gh, m: o };
}

/* ---------- depth maps: PatchMatch stereo ---------- */
const ROI = { x: IN_W / 2 + 12, y: IN_H / 2 + 12, z: 320 };
function neighbours(views, i, n) {
  const dir = v => { const c = camCentre(v), l = Math.hypot(c[0], c[1], c[2] - 30); return [c[0] / l, c[1] / l, (c[2] - 30) / l]; };
  const a = dir(views[i]), out = [], c = [];
  views.forEach((v, j) => { if (j === i) return; const b = dir(v), g = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 57.3; if (g > 3 && g < 50) c.push({ j, b, s: Math.abs(g - 14) + (g < 7 ? 12 : 0) }); });
  while (out.length < n && c.length) {      // near enough to match, spread around the reference
    c.sort((p, q) => p.s - q.s); const p = c.shift(); out.push(p.j);
    for (const q of c) { const d = [0, 1, 2].map(k => p.b[k] - a[k]), e = [0, 1, 2].map(k => q.b[k] - a[k]); const co = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (Math.hypot(...d) * Math.hypot(...e)); if (co > 0.7) q.s += 10; }
  }
  return out;
}
function depthMap(views, masks, ri, seed) {
  const V = views[ri], mk = masks[ri], gw = mk.w, gh = mk.h, N = gw * gh, C = camCentre(V), R = V.R, rnd = rng(seed || ri * 7919 + 17);
  const lo = new Float32Array(N), hi = new Float32Array(N), D = new Float32Array(N), Sc = new Float32Array(N).fill(-1);
  const nx = new Float32Array(N), ny = new Float32Array(N), nz = new Float32Array(N);
  const nb = neighbours(views, ri, 4).map(j => {
    const B = views[j], Rr = mul3(B.R, [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
    const t = [0, 1, 2].map(k => B.t[k] - (Rr[k * 3] * V.t[0] + Rr[k * 3 + 1] * V.t[1] + Rr[k * 3 + 2] * V.t[2]));
    return { B, Rr, t };
  });
  const out = { w: gw, h: gh, d: D, s: Sc, nx, ny, nz }; if (nb.length < 2) return out;
  const ref = new Float32Array(25), sc = new Float64Array(4); let rvar = 0, cu = 0, cv = 0;
  function load(i, j) {
    cu = i * STEP; cv = j * STEP; let s = 0, k = 0;
    for (let y = -4; y <= 4; y += 2) for (let x = -4; x <= 4; x += 2) { const q = V.g[(cv + y) * V.w + cu + x]; ref[k++] = q; s += q; }
    s /= 25; rvar = 0; for (k = 0; k < 25; k++) { ref[k] -= s; rvar += ref[k] * ref[k]; }
    return rvar > MINVAR;
  }
  function score(d, a, b, c) {
    const rx = (cu - V.cx) / V.f, ry = (cv - V.cy) / V.f, h = (a * rx + b * ry + c) * d; if (h > -1e-6) return -1;
    let cnt = 0;
    for (let q = 0; q < nb.length; q++) {
      const { B, Rr, t } = nb[q], g = B.g, W = B.w, HH = B.h, ih = 1 / h, iv = 1 / V.f;
      const m0 = Rr[0] + t[0] * a * ih, m1 = Rr[1] + t[0] * b * ih, m2 = Rr[2] + t[0] * c * ih, m3 = Rr[3] + t[1] * a * ih, m4 = Rr[4] + t[1] * b * ih, m5 = Rr[5] + t[1] * c * ih,
        m6 = Rr[6] + t[2] * a * ih, m7 = Rr[7] + t[2] * b * ih, m8 = Rr[8] + t[2] * c * ih;
      let k = 0, s = 0, ss = 0, sr = 0, ok = true;
      for (let y = -4; y <= 4 && ok; y += 2) for (let x = -4; x <= 4; x += 2) {
        const p = rx + x * iv, r = ry + y * iv, z = m6 * p + m7 * r + m8;
        const u = B.f * (m0 * p + m1 * r + m2) / z + B.cx, v = B.f * (m3 * p + m4 * r + m5) / z + B.cy;
        if (!(z > 0 && u >= 0 && v >= 0 && u < W - 1 && v < HH - 1)) { ok = false; break; }
        const ui = u | 0, vi = v | 0, fx = u - ui, fy = v - vi, i = vi * W + ui;
        const w = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + W] * (1 - fx) + g[i + W + 1] * fx) * fy;
        s += w; ss += w * w; sr += w * ref[k++];
      }
      const vv = ss - s * s / 25; sc[cnt++] = !ok ? -1 : vv < 20 ? 0 : sr / Math.sqrt(vv * rvar);
    }
    let b1 = -1, b2 = -1;                   // best two: the others may be blocked
    for (let k = 0; k < cnt; k++) if (sc[k] > b1) { b2 = b1; b1 = sc[k]; } else if (sc[k] > b2) b2 = sc[k];
    return (b1 + b2) / 2;
  }
  const live = new Uint8Array(N);
  for (let j = 2; j < gh - 2; j++) for (let i = 2; i < gw - 2; i++) {
    const p = j * gw + i; if (mk.m[p] === 1) continue;
    const a = (i * STEP - V.cx) / V.f, b = (j * STEP - V.cy) / V.f, dr = [R[0] * a + R[3] * b + R[6], R[1] * a + R[4] * b + R[7], R[2] * a + R[5] * b + R[8]];
    let l = 1, h = 1e9; const bx = [[-ROI.x, ROI.x], [-ROI.y, ROI.y], [-2, ROI.z]];
    for (let k = 0; k < 3; k++) { let u = (bx[k][0] - C[k]) / dr[k], v = (bx[k][1] - C[k]) / dr[k]; if (u > v) [u, v] = [v, u]; if (u > l) l = u; if (v < h) h = v; }
    if (!(h > l) || !load(i, j)) continue;
    lo[p] = l; hi[p] = h; live[p] = 1;
    for (let t = 0; t < 3; t++) {
      const d = 1 / (1 / h + rnd() * (1 / l - 1 / h)); let x = rnd() * 1.6 - 0.8, y = rnd() * 1.6 - 0.8; const m = 1 / Math.hypot(x, y, 1); x = (x - a) * m; y = (y - b) * m;
      const q = score(d, x, y, -m); if (q > Sc[p]) { Sc[p] = q; D[p] = d; nx[p] = x; ny[p] = y; nz[p] = -m; }
    }
  }
  for (let it = 0; it < 5; it++) {
    const fw = !(it & 1), o = fw ? -1 : 1;
    for (let jj = 2; jj < gh - 2; jj++) for (let ii = 2; ii < gw - 2; ii++) {
      const j = fw ? jj : gh - 1 - jj, i = fw ? ii : gw - 1 - ii, p = j * gw + i; if (!live[p]) continue; load(i, j);
      const rx = (cu - V.cx) / V.f, ry = (cv - V.cy) / V.f; let S = Sc[p], d = D[p], a = nx[p], b = ny[p], c = nz[p];
      const tryit = (e, x, y, z) => { if (!(e >= lo[p] && e <= hi[p])) return; const q = score(e, x, y, z); if (q > S) { S = q; d = e; a = x; b = y; c = z; } };
      for (let k = 0; k < 2; k++) {
        const ni = k ? i : i + o, nj = k ? j + o : j, q = nj * gw + ni; if (!live[q] || D[q] <= 0) continue;
        const qx = (ni * STEP - V.cx) / V.f, qy = (nj * STEP - V.cy) / V.f;
        tryit(D[q] * (nx[q] * qx + ny[q] * qy + nz[q]) / (nx[q] * rx + ny[q] * ry + nz[q]), nx[q], ny[q], nz[q]);
      }
      let dr = (hi[p] - lo[p]) * 0.12 * Math.pow(0.3, it), nr = 0.5 * Math.pow(0.6, it);
      for (let k = 0; k < 3; k++, dr *= 0.3, nr *= 0.5) {
        let x = a + (rnd() * 2 - 1) * nr, y = b + (rnd() * 2 - 1) * nr, z = c + (rnd() * 2 - 1) * nr; const m = 1 / Math.hypot(x, y, z);
        tryit(d + (rnd() * 2 - 1) * dr, x * m, y * m, z * m);
      }
      Sc[p] = S; D[p] = d; nx[p] = a; ny[p] = b; nz[p] = c;
    }
  }
  return out;
}
/* Keep a depth only where other photographs put the surface in the same place. */
function filterDepths(views, maps) {
  return maps.map((M, i) => {
    const V = views[i], o = new Float32Array(M.d.length), nb = neighbours(views, i, 8).map(j => [views[j], maps[j]]);
    const R = V.R, C = camCentre(V);
    for (let j = 0; j < M.h; j++) for (let x = 0; x < M.w; x++) {
      const p = j * M.w + x, d = M.d[p]; if (!(d > 0) || M.s[p] < 0.6) continue;
      const a = (x * STEP - V.cx) / V.f, b = (j * STEP - V.cy) / V.f;
      const X = C[0] + d * (R[0] * a + R[3] * b + R[6]), Y = C[1] + d * (R[1] * a + R[4] * b + R[7]), Z = C[2] + d * (R[2] * a + R[5] * b + R[8]);
      let n = 0, sum = d, wt = 1;
      for (const [B, m] of nb) {
        const z = B.R[6] * X + B.R[7] * Y + B.R[8] * Z + B.t[2]; if (z < 1) continue;
        const u = Math.round((B.f * (B.R[0] * X + B.R[1] * Y + B.R[2] * Z + B.t[0]) / z + B.cx) / STEP), v = Math.round((B.f * (B.R[3] * X + B.R[4] * Y + B.R[5] * Z + B.t[1]) / z + B.cy) / STEP);
        if (u < 0 || v < 0 || u >= m.w || v >= m.h) continue; const e = m.d[v * m.w + u], q = m.s[v * m.w + u];
        if (q > 0.6 && Math.abs(e - z) < 0.008 * z) { n++; sum += d + (z > 0 ? e - z : 0); wt++; }
      }
      if (n >= 2) o[p] = sum / wt;
    }
    return { w: M.w, h: M.h, d: o };
  });
}

/* ---------- volume ---------- */
function bounds(views, maps, masks) {
  const P = [[], [], []];
  maps.forEach((M, i) => {
    const V = views[i], R = V.R, C = camCentre(V);
    for (let p = 0; p < M.d.length; p += 3) if (M.d[p]) {
      const a = ((p % M.w) * STEP - V.cx) / V.f, b = (((p / M.w) | 0) * STEP - V.cy) / V.f, d = M.d[p], z = C[2] + d * (R[2] * a + R[5] * b + R[8]); if (z < 3) continue;
      P[0].push(C[0] + d * (R[0] * a + R[3] * b + R[6])); P[1].push(C[1] + d * (R[1] * a + R[4] * b + R[7])); P[2].push(z);
    }
  });
  const n = 48, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let hull = 0;
  if (P[0].length > 200) for (let k = 0; k < 3; k++) { const s = Float32Array.from(P[k]).sort(), q = Math.floor(s.length * 0.003); lo[k] = s[q]; hi[k] = s[s.length - 1 - q]; }
  const top = P[0].length > 200 ? hi[2] * 1.15 : 120;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) {
    const q = [(a / (n - 1) * 2 - 1) * ROI.x, (b / (n - 1) * 2 - 1) * ROI.y, 2 + c / (n - 1) * (top - 2)], v = votes(views, masks, q[0], q[1], q[2]);
    if (v[0] === 0 && v[1] >= Math.max(4, views.length * 0.45)) { hull++; for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; } }
  }
  if (hull < 4 && P[0].length < 200) return null;
  const pad = 4 + 0.05 * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2]);
  return { lo: [lo[0] - pad, lo[1] - pad, 0], hi: [hi[0] + pad, hi[1] + pad, hi[2] + pad] };
}
function votes(views, masks, X, Y, Z) {
  let m = 0, g = 0;
  for (let i = 0; i < views.length; i++) {
    const B = views[i], k = masks[i], z = B.R[6] * X + B.R[7] * Y + B.R[8] * Z + B.t[2]; if (z < 1) continue;
    const u = Math.round((B.f * (B.R[0] * X + B.R[1] * Y + B.R[2] * Z + B.t[0]) / z + B.cx) / STEP), v = Math.round((B.f * (B.R[3] * X + B.R[4] * Y + B.R[5] * Z + B.t[1]) / z + B.cy) / STEP);
    if (u < 0 || v < 0 || u >= k.w || v >= k.h) continue; const q = k.m[v * k.w + u]; if (q === 1) m++; else if (q === 2) g++;
  }
  return [m, g];
}
/* Field f: +1 in open air, -1 inside. Evidence where there is any, and the
   smoothest surface through the gaps where there is none. */
function volume(views, masks, maps, box, res, tick) {
  const span = [0, 1, 2].map(k => box.hi[k] - box.lo[k]), vs = Math.max(...span) / res, n = span.map(s => Math.ceil(s / vs) + 3), [nx, ny, nz] = n, N = nx * ny * nz;
  const org = [box.lo[0] - vs, box.lo[1] - vs, -vs * 0.5], F = new Float32Array(N), D = new Float32Array(N), W = new Float32Array(N), nv = views.length;
  const tr = Math.max(3 * vs, 2.4);
  for (let c = 0; c < nz; c++) {
    if (tick && !(c & 7)) tick(c / nz * 0.8);
    const Z = org[2] + c * vs;
    for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
      const i = (c * ny + b) * nx + a, X = org[0] + a * vs, Y = org[1] + b * vs;
      if (!a || !b || !c || a === nx - 1 || b === ny - 1 || c === nz - 1) { D[i] = 1; W[i] = 50; F[i] = 1; continue; }
      let st = 0, wt = 0, fr = 0, m = 0, g = 0;
      for (let q = 0; q < nv; q++) {
        const B = views[q], R = B.R, t = B.t, z = R[6] * X + R[7] * Y + R[8] * Z + t[2]; if (z < 1) continue;
        const u = Math.round((B.f * (R[0] * X + R[1] * Y + R[2] * Z + t[0]) / z + B.cx) / STEP), v = Math.round((B.f * (R[3] * X + R[4] * Y + R[5] * Z + t[1]) / z + B.cy) / STEP), M = maps[q];
        if (u < 0 || v < 0 || u >= M.w || v >= M.h) continue; const p = v * M.w + u, k = masks[q].m[p];
        if (k === 1) m++; else if (k === 2) g++;
        const d = M.d[p]; if (!d) continue; const s = d - z;
        if (s > tr) fr++; else if (s > -tr) { st += s / tr; wt++; }
      }
      let d = 0, w = 0;
      if (wt >= 2 && m < 3 + wt * 0.5) { d = (st + fr * 0.5) / (wt + fr * 0.5); w = Math.min(8, wt + fr * 0.5); }
      else if (m >= 2) { d = 1; w = 4; }
      else if (fr >= 2) { d = 1; w = Math.min(4, fr); }
      else if (!m && g >= Math.max(3, nv * 0.25)) { d = -1; w = 0.5; }
      D[i] = d; W[i] = w; F[i] = w ? d : 0;
    }
  }
  const lam = 0.35, om = 1.6;
  for (let it = 0; it < 90; it++) {
    if (tick && !(it & 7)) tick(0.8 + it / 90 * 0.2);
    for (let c = 1; c < nz - 1; c++) for (let b = 1; b < ny - 1; b++) {
      let i = (c * ny + b) * nx + 1;
      for (let a = 1; a < nx - 1; a++, i++) {
        // the paper is a mirror, not open air: the object carries on down to it
        const dn = c === 1 ? F[i] : F[i - nx * ny], s = F[i - 1] + F[i + 1] + F[i - nx] + F[i + nx] + dn + F[i + nx * ny];
        F[i] += om * ((lam * s + W[i] * D[i]) / (6 * lam + W[i]) - F[i]);
      }
    }
  }
  return { F, n, vs, org };
}
/* Surface nets on the biggest solid piece (and any other of real size). */
function mesh(vol) {
  const { F, n: [nx, ny, nz], vs, org } = vol, N = F.length, lab = new Int32Array(N), st = new Int32Array(N), size = [0], O = [1, -1, nx, -nx, nx * ny, -nx * ny];
  for (let s = 0; s < N; s++) if (F[s] < 0 && !lab[s]) {
    let k = 0, e = 0; const id = size.length; st[e++] = s; lab[s] = id;
    while (k < e) { const p = st[k++]; for (const o of O) if (F[p + o] < 0 && !lab[p + o]) { lab[p + o] = id; st[e++] = p + o; } }
    size.push(e);
  }
  const big = Math.max(...size); if (big < 30) return null;
  for (let i = 0; i < N; i++) if (lab[i] && size[lab[i]] < big * 0.1) F[i] = 0.5;
  // hollows shut inside the body, which no photo could have seen, are filled in
  { const out = new Uint8Array(N); let e = 0, k = 0; const see = p => { if (p >= 0 && p < N && !out[p] && F[p] >= 0) { out[p] = 1; st[e++] = p; } }; see(N - 1); while (k < e) { const p = st[k++], x = p % nx; if (x) see(p - 1); if (x < nx - 1) see(p + 1); const y = ((p / nx) | 0) % ny; if (y) see(p - nx); if (y < ny - 1) see(p + nx); see(p - nx * ny); see(p + nx * ny); } for (let i = 0; i < N; i++) if (F[i] >= 0 && !out[i]) F[i] = -0.5; }
  const vid = new Int32Array(N).fill(-1), V = [], T = [], cor = []; for (let k = 0; k < 8; k++) cor.push((k & 1) + (k >> 1 & 1) * nx + (k >> 2) * nx * ny);
  for (let c = 0; c < nz - 1; c++) for (let b = 0; b < ny - 1; b++) for (let a = 0; a < nx - 1; a++) {
    const i = (c * ny + b) * nx + a; let mk = 0; for (let k = 0; k < 8; k++) if (F[i + cor[k]] < 0) mk |= 1 << k; if (!mk || mk === 255) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (let k = 0; k < 8; k++) for (let e = 1; e < 8; e <<= 1) if (!(k & e) && (mk >> k & 1) !== (mk >> (k | e) & 1)) {
      const p = F[i + cor[k]], t = p / (p - F[i + cor[k | e]]); x += (k & 1) + (e === 1 ? t : 0); y += (k >> 1 & 1) + (e === 2 ? t : 0); z += (k >> 2) + (e === 4 ? t : 0); m++;
    }
    vid[i] = V.length / 3; V.push(a + x / m, b + y / m, c + z / m);
  }
  const quad = (p, q, r, s, flip) => { if (flip) T.push(p, r, q, p, s, r); else T.push(p, q, r, p, r, s); };
  // from 0, not 1: the edges rising out of the bottom layer are the object's floor
  for (let c = 0; c < nz - 1; c++) for (let b = 0; b < ny - 1; b++) for (let a = 0; a < nx - 1; a++) {
    const i = (c * ny + b) * nx + a, s = F[i] < 0, X = nx, Y = nx * ny;
    if (s !== F[i + 1] < 0) quad(vid[i - X - Y], vid[i - Y], vid[i], vid[i - X], !s);
    if (s !== F[i + X] < 0) quad(vid[i - 1 - Y], vid[i - 1], vid[i], vid[i - Y], !s);
    if (s !== F[i + Y] < 0) quad(vid[i - 1 - X], vid[i - X], vid[i], vid[i - 1], !s);
  }
  const P = Float32Array.from(V), nvx = P.length / 3, deg = new Float32Array(nvx);
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) P[i + k] = P[i + k] * vs + org[k];
  const tri = Uint32Array.from(T), acc = new Float32Array(P.length);
  for (let it = 0; it < 6; it++) {          // Taubin: smooths without shrinking
    const s = it & 1 ? -0.53 : 0.5; acc.fill(0); deg.fill(0);
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3]; deg[a]++; for (let q = 0; q < 3; q++) acc[a * 3 + q] += P[b * 3 + q]; }
    for (let i = 0; i < nvx; i++) if (deg[i]) for (let q = 0; q < 3; q++) P[i * 3 + q] += s * (acc[i * 3 + q] / deg[i] - P[i * 3 + q]);
  }
  for (let i = 2; i < P.length; i += 3) if (P[i] < vs * 0.8) P[i] = 0;    // stands flat
  return { pos: P, tri };
}
function normals(pos, tri) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/* ---------- which photograph colours which triangle ---------- */
/* Returns per triangle a view (or -1) and per corner a position in that photo, 0..1. */
function texture(views, m, f, k1) {
  const { pos, tri } = m, nt = tri.length / 3, nv = views.length, best = new Int16Array(nt).fill(-1), sc = new Float32Array(nt * nv), tone = new Float32Array(nt * nv), np = pos.length / 3, S = 2;
  const fn = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3, u = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), v = [0, 1, 2].map(k => pos[c + k] - pos[a + k]);
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], l = Math.hypot(x, y, z) || 1; fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l;
  }
  const sx = new Float32Array(np), sy = new Float32Array(np), sz = new Float32Array(np);
  views.forEach((V, q) => {
    const w = Math.ceil(V.w / S), h = Math.ceil(V.h / S), Z = new Float32Array(w * h).fill(1e9), R = V.R, C = camCentre(V);
    for (let i = 0; i < np; i++) { const X = pos[i * 3], Y = pos[i * 3 + 1], W = pos[i * 3 + 2], z = R[6] * X + R[7] * Y + R[8] * W + V.t[2]; sz[i] = z; sx[i] = (V.f * (R[0] * X + R[1] * Y + R[2] * W + V.t[0]) / z + V.cx) / S; sy[i] = (V.f * (R[3] * X + R[4] * Y + R[5] * W + V.t[1]) / z + V.cy) / S; }
    for (let t = 0; t < nt; t++) {
      const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2], x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[c]))), x1 = Math.min(w - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c]))), y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c]))), y1 = Math.min(h - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
      const den = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]); if (Math.abs(den) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((x - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (y - sy[a])) / den, v = ((sx[b] - sx[a]) * (y - sy[a]) - (x - sx[a]) * (sy[b] - sy[a])) / den;
        if (u < -0.01 || v < -0.01 || u + v > 1.01) continue; const z = sz[a] + u * (sz[b] - sz[a]) + v * (sz[c] - sz[a]); if (z < Z[y * w + x]) Z[y * w + x] = z;
      }
    }
    for (let t = 0; t < nt; t++) {
      const a = tri[t * 3], dx = C[0] - pos[a * 3], dy = C[1] - pos[a * 3 + 1], dz = C[2] - pos[a * 3 + 2], l = Math.hypot(dx, dy, dz), co = (dx * fn[t * 3] + dy * fn[t * 3 + 1] + dz * fn[t * 3 + 2]) / l; if (co < 0.12) continue;
      let ok = true;
      for (let k = 0; k < 3 && ok; k++) { const i = tri[t * 3 + k], x = Math.round(sx[i]), y = Math.round(sy[i]); if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2 || sz[i] > Z[y * w + x] + 3) ok = false; }
      if (!ok) continue; const i = tri[t * 3], j = tri[t * 3 + 1], k = tri[t * 3 + 2], x = (sx[i] + sx[j] + sx[k]) / 3, y = (sy[i] + sy[j] + sy[k]) / 3, X = Math.round(x), Y = Math.round(y), z = sz[i]; tone[t * nv + q] = V.g[Math.min(V.h - 1, Math.round(y * S)) * V.w + Math.min(V.w - 1, Math.round(x * S))];
      let rim = 1; for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) { const p = Z[Math.min(h - 1, Math.max(0, Y + b)) * w + Math.min(w - 1, Math.max(0, X + a))]; if (Math.abs(p - z) > 14) rim = 0.15; }   // near an outline the background may show
      sc[t * nv + q] = co * co * (V.f / l) / (V.f / 400) * rim;
    }
  });
  // a photo that disagrees with the rest about a spot is seeing something else there
  for (let t = 0; t < nt; t++) { const L = []; let W = 0; for (let q = 0; q < nv; q++) if (sc[t * nv + q] > 0) { L.push([tone[t * nv + q], sc[t * nv + q]]); W += sc[t * nv + q]; } if (L.length < 3) continue; L.sort((a, b) => a[0] - b[0]); let k = 0, a = 0; while (k < L.length - 1 && (a += L[k][1]) < W / 2) k++; const mid = L[k][0]; for (let q = 0; q < nv; q++) { const e = Math.abs(tone[t * nv + q] - mid); if (sc[t * nv + q] > 0 && e > 18) sc[t * nv + q] *= e > 45 ? 0.02 : 0.25; } }
  const edge = new Map(), adj = new Int32Array(nt * 3).fill(-1);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const a = tri[t * 3 + k], b = tri[t * 3 + (k + 1) % 3], key = a < b ? a * np + b : b * np + a, o = edge.get(key); if (o === undefined) edge.set(key, t * 3 + k); else { adj[t * 3 + k] = (o / 3) | 0; adj[o] = t; } }
  for (let t = 0; t < nt; t++) { let b = 0; for (let q = 0; q < nv; q++) if (sc[t * nv + q] > b) { b = sc[t * nv + q]; best[t] = q; } }
  for (let it = 0; it < 12; it++) for (let t = 0; t < nt; t++) {        // few seams beat perfect angles
    let bq = -1, bs = 0; for (let k = 0; k < 4; k++) {
      const q = k < 3 ? (adj[t * 3 + k] < 0 ? -1 : best[adj[t * 3 + k]]) : best[t]; if (q < 0 || !sc[t * nv + q]) continue;
      let s = sc[t * nv + q]; for (let e = 0; e < 3; e++) if (adj[t * 3 + e] >= 0 && best[adj[t * 3 + e]] === q) s += 0.35; if (s > bs) { bs = s; bq = q; }
    } if (bq >= 0) best[t] = bq;
  }
  const uv = new Float32Array(nt * 6);
  for (let t = 0; t < nt; t++) if (best[t] >= 0) for (let k = 0; k < 3; k++) { const p = photoUV(views[best[t]], f, k1, pos, tri[t * 3 + k]); uv[t * 6 + k * 2] = p[0]; uv[t * 6 + k * 2 + 1] = p[1]; }
  // places two photographs both see, for evening out their exposure
  const pairs = [];
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const o = adj[t * 3 + k]; if (o > t && best[t] >= 0 && best[o] >= 0 && best[o] !== best[t]) { const i = tri[t * 3 + k], a = photoUV(views[best[t]], f, k1, pos, i), b = photoUV(views[best[o]], f, k1, pos, i); pairs.push(best[t], a[0], a[1], best[o], b[0], b[1]); } }
  return { best, uv, pairs: Float32Array.from(pairs) };
}
function photoUV(V, f, k1, pos, i) {
  const X = pos[i * 3], Y = pos[i * 3 + 1], W = pos[i * 3 + 2], R = V.R, z = R[6] * X + R[7] * Y + R[8] * W + V.t[2], x = (R[0] * X + R[1] * Y + R[2] * W + V.t[0]) / z, y = (R[3] * X + R[4] * Y + R[5] * W + V.t[1]) / z, s = f * (1 + k1 * (x * x + y * y)), L = Math.max(V.w, V.h);
  return [x * s * L / V.w + 0.5, y * s * L / V.h + 0.5];
}
function volumeOf(pos, tri) {
  let v = 0;
  for (let t = 0; t < tri.length; t += 3) { const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3; v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]); }
  return v / 6;
}
/* Everything after the depth maps. */
function build(views, masks, maps, f, k1, res, tick) {
  const T = tick || (() => {}); T(0.02);
  const good = filterDepths(views, maps); T(0.12);
  const box = bounds(views, good, masks); if (!box) return null; T(0.18);
  const m = mesh(volume(views, masks, good, box, res, p => T(0.18 + p * 0.55))); if (!m || !m.tri.length) return null; T(0.78);
  return Object.assign(m, texture(views, m, f, k1), { nor: normals(m.pos, m.tri), mm3: volumeOf(m.pos, m.tri) });
}

Object.assign(S3, { ROI, MARK, MATW, MATH, STEP, rng, matRects, matPDF, matRaster, markerCorners, detect, solveCameras, quickPose, camCentre, workView, matMask, neighbours, depthMap, filterDepths, bounds, volume, mesh, normals, texture, volumeOf, build });
root.S3 = S3; if (typeof module !== 'undefined') module.exports = S3;
})(typeof self !== 'undefined' ? self : globalThis);
