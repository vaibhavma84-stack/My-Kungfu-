// Geometry only: no DOM and no three.js, so tests/mesh-test.js runs it in node.
// Units: the picture's long side is 1. x right, y up, z towards the viewer.

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function gridSize(aspect, long = 256) {
  return aspect >= 1
    ? { w: long, h: Math.max(8, Math.round(long / aspect)) }
    : { w: Math.max(8, Math.round(long * aspect)), h: long };
}

export function resample(src, sw, sh, w, h) {
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const fy = clamp((j + 0.5) * sh / h - 0.5, 0, sh - 1), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let i = 0; i < w; i++) {
      const fx = clamp((i + 0.5) * sw / w - 0.5, 0, sw - 1), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      out[j * w + i] =
        (src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx) * (1 - ty) +
        (src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx) * ty;
    }
  }
  return out;
}

// Stretch to 0..1 between the 2nd and 98th percentile, over `inside` if given,
// so one odd pixel cannot flatten everything else.
export function normalise(d, inside) {
  const v = Float32Array.from(inside ? d.filter((_, i) => inside[i]) : d).sort();
  if (!v.length) return new Float32Array(d.length);
  const lo = v[Math.floor(v.length * 0.02)], hi = v[Math.floor((v.length - 1) * 0.98)];
  const range = hi - lo;
  if (!(range > 1e-6)) return new Float32Array(d.length);
  return d.map(x => clamp((x - lo) / range, 0, 1));
}

// Which grid points belong to the object. Specks much smaller than the main
// piece go, and so does the outermost ring, so the solid can always close.
export function insideOf(mask, w, h) {
  const inside = new Uint8Array(w * h), label = new Int32Array(w * h), sizes = [0], stack = [];
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) inside[j * w + i] = mask[j * w + i] > 0.5 ? 1 : 0;
  for (let s = 0; s < w * h; s++) {
    if (!inside[s] || label[s]) continue;
    const id = sizes.length;
    let n = 0;
    label[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop(); n++;
      for (const q of [p - 1, p + 1, p - w, p + w]) if (inside[q] && !label[q]) { label[q] = id; stack.push(q); }
    }
    sizes.push(n);
  }
  const biggest = Math.max(...sizes);
  for (let p = 0; p < w * h; p++) if (inside[p] && sizes[label[p]] < biggest * 0.05) inside[p] = 0;
  return inside;
}

// Puff the outline up like a balloon: solve laplacian(u) = -4 with u = 0 outside
// and take the root. A disc comes out as an exact hemisphere, and there is no
// ridge down the middle as there is with a distance transform.
export function inflate(inside, w, h) {
  const u = new Float32Array(w * h), step = 1 / (Math.max(w, h) - 1), f = 4 * step * step;
  const omega = 2 / (1 + Math.sin(Math.PI / Math.max(w, h)));
  for (let it = 0; it < 500; it++) {
    let worst = 0;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const p = j * w + i;
      if (!inside[p]) continue;
      const d = omega * ((u[p - 1] + u[p + 1] + u[p - w] + u[p + w] + f) / 4 - u[p]);
      u[p] += d;
      if (d > worst) worst = d; else if (-d > worst) worst = -d;
    }
    if (worst < 1e-6) break;
  }
  return u.map(x => Math.sqrt(Math.max(0, x)));
}

const place = (w, h) => {
  const k = 1 / (Math.max(w, h) - 1);
  return (i, j) => [(i - (w - 1) / 2) * k, ((h - 1) / 2 - j) * k];
};

// The whole picture as a raised slab: surface, four walls and a flat back.
export function sceneMesh({ depth, w, h, strength }) {
  const d = normalise(depth), xy = place(w, h), base = 0.03;
  const pos = [], uv = [], idx = [];
  const vert = (i, j, z) => { pos.push(...xy(i, j), z); uv.push(i / (w - 1), 1 - j / (h - 1)); return pos.length / 3 - 1; };
  const top = (i, j) => base + d[j * w + i] * strength * 0.5;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) vert(i, j, top(i, j));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) vert(i, j, 0);
  const n = w * h;
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, b = a + 1, c = a + w, e = c + 1;
    idx.push(a, c, b, b, c, e, n + a, n + b, n + c, n + b, n + e, n + c);
  }
  // Walls get their own vertices so the corners stay sharp when lit.
  const rim = [];
  for (let j = 0; j < h - 1; j++) rim.push([0, j]);
  for (let i = 0; i < w - 1; i++) rim.push([i, h - 1]);
  for (let j = h - 1; j > 0; j--) rim.push([w - 1, j]);
  for (let i = w - 1; i > 0; i--) rim.push([i, 0]);
  rim.forEach(([i, j], k) => {
    const [i2, j2] = rim[(k + 1) % rim.length];
    const a = vert(i, j, top(i, j)), b = vert(i2, j2, top(i2, j2)), c = vert(i, j, 0), e = vert(i2, j2, 0);
    idx.push(a, c, b, b, c, e);
  });
  return finish(pos, uv, idx);
}

// The cut-out as a closed solid. Front and back share the outline, so there is
// never a gap for a slicer to trip on. Returns null when nothing is selected.
export function objectMesh({ depth, mask, w, h, strength, roundness, flatBack }) {
  const inside = insideOf(mask, w, h);
  if (!inside.includes(1)) return null;
  const d = normalise(depth, inside), puff = inflate(inside, w, h), xy = place(w, h);
  const pos = [], uv = [], idx = [];
  const vert = (x, y, z) => {
    const [px, py] = xy(x, y);
    pos.push(px, py, z); uv.push(x / (w - 1), 1 - y / (h - 1));
    return pos.length / 3 - 1;
  };
  const front = new Int32Array(w * h), back = new Int32Array(w * h), rim = new Map();
  for (let p = 0; p < w * h; p++) if (inside[p]) {
    const i = p % w, j = (p - i) / w, r = puff[p], fade = 1 - Math.exp(-r / 0.04);
    const round = r * roundness + 0.01 * fade;   // never quite zero thickness
    front[p] = vert(i, j, round + d[p] * strength * 0.5 * fade);
    back[p] = vert(i, j, flatBack ? 0 : -round);
  }
  // Where the outline crosses a grid edge.
  const cross = (p, q) => {
    if (p > q) [p, q] = [q, p];
    const key = p * w * h + q;
    if (!rim.has(key)) {
      const a = mask[p], b = mask[q], pi = p % w, qi = q % w, pj = (p - pi) / w, qj = (q - qi) / w;
      let t = (0.5 - a) / (b - a);
      t = Number.isFinite(t) && (a > 0.5) !== (b > 0.5) ? clamp(t, 0.05, 0.95) : 0.5;
      rim.set(key, vert(pi + (qi - pi) * t, pj + (qj - pj) * t, 0));
    }
    return rim.get(key);
  };
  const both = (a, b, c) => {   // each is a grid point, or a rim vertex as ~v
    const f = v => v < 0 ? ~v : front[v], k = v => v < 0 ? ~v : back[v];
    idx.push(f(a), f(b), f(c), k(a), k(c), k(b));
  };
  const tri = (a, b, c) => {
    const n = inside[a] + inside[b] + inside[c];
    if (n === 3) return both(a, b, c);
    if (n === 0) return;
    if (n === 1) {
      while (!inside[a]) [a, b, c] = [b, c, a];
      return both(a, ~cross(a, b), ~cross(a, c));
    }
    while (inside[c]) [a, b, c] = [b, c, a];
    const bc = ~cross(b, c), ac = ~cross(a, c);
    both(a, b, bc); both(a, bc, ac);
  };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, b = a + 1, c = a + w, e = c + 1;
    tri(a, c, b); tri(b, c, e);
  }
  return finish(pos, uv, idx);
}

function finish(pos, uv, idx) {
  return { position: new Float32Array(pos), uv: new Float32Array(uv), index: new Uint32Array(idx) };
}

// Binary STL in millimetres, longest side = sizeMm, resting on z = 0.
export function toSTL({ position: P, index: I }, sizeMm) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < P.length; k++) { lo[k % 3] = Math.min(lo[k % 3], P[k]); hi[k % 3] = Math.max(hi[k % 3], P[k]); }
  const s = sizeMm / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const buf = new ArrayBuffer(84 + I.length / 3 * 50), v = new DataView(buf);
  v.setUint32(80, I.length / 3, true);
  let o = 84;
  const at = (n, k) => (P[n * 3 + k] - lo[k]) * s;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(q => [0, 1, 2].map(k => at(I[t + q], k)));
    const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1;
    for (const x of [...n.map(x => x / len), ...a, ...b, ...c]) { v.setFloat32(o, x, true); o += 4; }
    o += 2;
  }
  return buf;
}
