// The solids have to be closed, or a slicer rejects them. Checked by position,
// as an STL reader would see it: every edge used exactly once each way.
import { gridSize, resample, normalise, sceneMesh, objectMesh, inflate, insideOf, toSTL } from '../src/mesh.js';

let bad = 0;
const ok = (name, pass, got = '') => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass ? '' : '  ' + got)); if (!pass) bad++; };

function check({ position: P, index: I }) {
  const ids = new Map(), id = n => { const k = P[n * 3] + ',' + P[n * 3 + 1] + ',' + P[n * 3 + 2]; if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const edges = new Map(); let vol = 0, flat = 0;
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], q = v.map(id);
    if (new Set(q).size < 3) flat++;
    for (let e = 0; e < 3; e++) { const k = q[e] + '>' + q[(e + 1) % 3]; edges.set(k, (edges.get(k) || 0) + 1); }
    const [a, b, c] = v.map(n => [P[n * 3], P[n * 3 + 1], P[n * 3 + 2]]);
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  let open = 0;
  for (const [k, n] of edges) { const [x, y] = k.split('>'); if (n !== 1 || edges.get(y + '>' + x) !== 1) open++; }
  return { open, vol, flat, finite: P.every(Number.isFinite) };
}
const solid = (name, m) => { const r = check(m); ok(name + ' is closed and faces outwards', !r.open && r.vol > 0 && !r.flat && r.finite, JSON.stringify(r)); return r; };

const w = 128, h = 96, field = f => Float32Array.from({ length: w * h }, (_, p) => f(p % w, Math.floor(p / w)));
const depth = field((i, j) => 500 + 200 * Math.sin(i / 9) * Math.cos(j / 7));
const soft = d => 1 / (1 + Math.exp(-d));
const disc = field((i, j) => soft(30 - Math.hypot(i - 64, j - 48)));
const ring = field((i, j) => soft(Math.min(35 - Math.hypot(i - 64, j - 48), Math.hypot(i - 64, j - 48) - 15)));
const o = { depth, w, h, strength: 0.5, roundness: 0.6, flatBack: false };

solid('whole picture', sceneMesh({ depth, w, h, strength: 0.5 }));
solid('whole picture, no depth', sceneMesh({ depth: depth.fill.call(depth.slice(), 3), w, h, strength: 0 }));
for (const flatBack of [false, true]) for (const [n, mask] of Object.entries({ disc, ring }))
  solid(`${n}${flatBack ? ', flat back' : ''}`, objectMesh({ ...o, mask, flatBack }));
solid('both sliders at zero', objectMesh({ ...o, mask: disc, strength: 0, roundness: 0 }));
solid('object running off the frame', objectMesh({ ...o, mask: field(i => i < 60 ? 1 : 0) }));
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
solid('ragged noise mask', objectMesh({ ...o, mask: field(() => rnd()) }));
ok('nothing selected gives no model', objectMesh({ ...o, mask: field(() => 0) }) === null);

const dome = inflate(insideOf(disc, w, h), w, h), top = Math.max(...dome) * (w - 1);
ok('a disc inflates to a hemisphere', Math.abs(top - 30) < 1, top);
const flatMesh = objectMesh({ ...o, mask: disc, flatBack: true });
ok('flat back is flat', Math.min(...flatMesh.position.filter((_, k) => k % 3 === 2)) === 0);
const speck = disc.slice(); speck[5 * w + 5] = 1;
ok('a stray speck is dropped', insideOf(speck, w, h)[5 * w + 5] === 0);
const n = normalise(depth);
ok('depth normalises to 0..1', Math.min(...n) === 0 && Math.max(...n) === 1);
ok('grid keeps the picture shape', gridSize(1.5).w === 256 && gridSize(1.5).h === 171 && gridSize(0.5).w === 128);
ok('resampling a constant keeps it', resample(new Float32Array(16).fill(3), 4, 4, 9, 5).every(x => Math.abs(x - 3) < 1e-6));

const m = objectMesh({ ...o, mask: disc }), stl = new DataView(toSTL(m, 80)), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
for (let t = 0; t < stl.getUint32(80, true); t++) for (let c = 0; c < 9; c++) {
  const v = stl.getFloat32(84 + t * 50 + 12 + c * 4, true); lo[c % 3] = Math.min(lo[c % 3], v); hi[c % 3] = Math.max(hi[c % 3], v);
}
ok('STL is the size asked for and sits on the bed', Math.abs(Math.max(...hi) - 80) < 1e-3 && lo.every(v => v === 0) && stl.byteLength === 84 + m.index.length / 3 * 50, lo + ' ' + hi);
process.exit(bad ? 1 : 0);
