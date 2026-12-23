/* What is drawn is finer than what is moved: every triangle of the moving cloth is split and the
   new points follow the curve of the surface, so folds are round instead of faceted. Also says how
   far each point is from a cut edge (for the stitched hem) and how deep it lies in a fold. */
export class Fine {
  constructor(s, room) {
    const n = this.n0 = s.pos.length / 3; let idx = s.idx, count = n; const A = [], B = [], T = idx.length / 3; this.levels = T * 16 < room ? 2 : T * 4 < room ? 1 : 0;
    for (let l = 0; l < this.levels; l++) { const mid = new Map(), out = new Uint32Array(idx.length * 4), get = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let v = mid.get(k); if (v === undefined) { v = count++; mid.set(k, v); A.push(a); B.push(b); } return v; }; for (let t = 0, o = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], x = get(a, b), y = get(b, c), z = get(c, a); out.set([a, x, z, x, b, y, z, y, c, x, y, z], o); o += 12; } idx = out; }
    this.a = Uint32Array.from(A); this.b = Uint32Array.from(B); this.idx = idx; this.n = count;
    // points that are one place in the cloth, though the picture on them may be cut there
    const at = new Map(), id = new Uint32Array(n); for (let i = 0; i < n; i++) { const k = [0, 1, 2].map(e => Math.round(s.pos[i * 3 + e] * 4000)).join(); let v = at.get(k); if (v === undefined) at.set(k, v = i); id[i] = v; } const E = new Map(); for (let t = 0; t < s.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = id[s.idx[t + e]], b = id[s.idx[t + (e + 1) % 3]], k = a < b ? a * 4194304 + b : b * 4194304 + a; E.set(k, (E.get(k) || 0) + 1); }
    const d = new Float32Array(n).fill(9), pairs = []; for (const [k, c] of E) { const a = Math.floor(k / 4194304), b = k % 4194304; if (a === b) continue; pairs.push(a, b); if (c === 1) d[a] = d[b] = 0; } this.pairs = Uint32Array.from(pairs); const L = pairs.length / 2, len = i => Math.hypot(...[0, 1, 2].map(e => s.pos[pairs[i * 2] * 3 + e] - s.pos[pairs[i * 2 + 1] * 3 + e])), W = Float32Array.from({ length: L }, (_, i) => len(i)); for (let it = 0; it < 8; it++) for (let i = 0; i < L; i++) { const a = pairs[i * 2], b = pairs[i * 2 + 1]; if (d[a] + W[i] < d[b]) d[b] = d[a] + W[i]; if (d[b] + W[i] < d[a]) d[a] = d[b] + W[i]; }
    this.id = id; this.edge = this.grow(Float32Array.from(id, v => Math.min(0.2, d[v])), 1); this.deep = new Float32Array(n * 5);
  }
  /* a value that simply runs straight between the old points */
  grow(src, k) { const o = new Float32Array(this.n * k); o.set(src); for (let i = 0; i < this.a.length; i++) { const p = (this.n0 + i) * k, a = this.a[i] * k, b = this.b[i] * k; for (let e = 0; e < k; e++) o[p + e] = (o[a + e] + o[b + e]) / 2; } return o; }
  /* P, N, F already hold the old points; F is [fold, fold, depth] */
  fill(P, N, F) {
    const { a: A, b: B, n0, pairs: E, id, deep: D } = this; D.fill(0); for (let i = 0; i < E.length; i += 2) { const a = E[i], b = E[i + 1]; let l = 0; for (let e = 0; e < 3; e++) { const d = P[b * 3 + e] - P[a * 3 + e]; D[a * 5 + e] += d; D[b * 5 + e] -= d; l += d * d; } l = Math.sqrt(l); D[a * 5 + 3] += l; D[b * 5 + 3] += l; }
    for (let i = 0; i < n0; i++) { const v = id[i]; if (D[v * 5 + 3]) F[i * 3 + 2] = Math.max(-1, Math.min(1, (D[v * 5] * N[v * 3] + D[v * 5 + 1] * N[v * 3 + 1] + D[v * 5 + 2] * N[v * 3 + 2]) / D[v * 5 + 3] * 3.2)); }
    for (let i = 0; i < A.length; i++) { const p = (n0 + i) * 3, a = A[i] * 3, b = B[i] * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = x * N[a] + y * N[a + 1] + z * N[a + 2], w = x * N[b] + y * N[b + 1] + z * N[b + 2]; let ox = (w * N[b] - u * N[a]) / 8, oy = (w * N[b + 1] - u * N[a + 1]) / 8, oz = (w * N[b + 2] - u * N[a + 2]) / 8; const l = Math.hypot(x, y, z) * 0.14, q = Math.hypot(ox, oy, oz); if (q > l) { const k = l / q; ox *= k; oy *= k; oz *= k; } P[p] = P[a] + x / 2 + ox; P[p + 1] = P[a + 1] + y / 2 + oy; P[p + 2] = P[a + 2] + z / 2 + oz; const nx = N[a] + N[b], ny = N[a + 1] + N[b + 1], nz = N[a + 2] + N[b + 2], m = Math.hypot(nx, ny, nz) || 1; N[p] = nx / m; N[p + 1] = ny / m; N[p + 2] = nz / m; F[p] = (F[a] + F[b]) / 2; F[p + 1] = (F[a + 1] + F[b + 1]) / 2; F[p + 2] = (F[a + 2] + F[b + 2]) / 2; }
  }
}
