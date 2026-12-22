/* Photographs of a known shape in, mesh out, and how far apart are they? */
const S3 = require('../app/engine.js'), { sdf, walk } = require('./scene.js'), pool = require('./pool.js'), fs = require('fs');
let bad = 0; const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) bad++; };
async function run(name, o, lim) {
  console.log(name); const T = Date.now(), f = 0.81, k1 = -0.05;
  const shots = await pool.map('shoot', walk(...(o.walk || [])).map((v, i) => ({ ...v, w: 1280, h: 960, f, k1, tex: o.tex, seed: i + 1 })));
  const t0 = Date.now(), s = S3.solveCameras(shots), n = s.cams.filter(Boolean).length;
  const ce = Math.max(...s.cams.map((c, i) => c ? Math.hypot(...S3.camCentre(c).map((v, k) => v - shots[i].C[k])) : 0));
  ok(n === shots.length, `${n}/${shots.length} photos placed, fewest markers ${Math.min(...shots.map(s => s.marks.length))}`);
  ok(Math.abs(s.f - f) < 0.01, `focal ${s.f.toFixed(4)} (true ${f}), k1 ${s.k1.toFixed(3)} (true ${k1})`);
  ok(ce < 3, `worst camera position error ${ce.toFixed(2)} mm`);
  const views = shots.map((p, i) => S3.workView(p.g, p.w, p.h, s.cams[i], s.f, s.k1, 800)), masks = views.map(S3.matMask), t1 = Date.now();
  const maps = await pool.map('depth', views.map((_, i) => i), { views, masks }), t2 = Date.now(), m = S3.build(views, masks, maps, s.f, s.k1, 140), t3 = Date.now();
  if (!m) return ok(false, 'a mesh came out');
  const P = m.pos, e = []; for (let i = 0; i < P.length; i += 3) if (P[i + 2] > 0.5) e.push(sdf(P[i], P[i + 1], P[i + 2]));
  const ab = e.map(Math.abs).sort((a, b) => a - b), mean = ab.reduce((a, b) => a + b) / ab.length, p95 = ab[ab.length * 0.95 | 0];
  ok(mean < lim[0] && p95 < lim[1], `surface error mean ${mean.toFixed(2)} mm, 95% within ${p95.toFixed(2)} mm, bias ${(e.reduce((a, b) => a + b) / e.length).toFixed(2)}`);
  let v = 0; for (let x = -60; x < 60; x++) for (let y = -40; y < 40; y++) for (let z = 0.5; z < 100; z++) if (sdf(x + .5, y + .5, z) < 0) v++;
  ok(Math.abs(m.mm3 / v - 1) < lim[2], `volume ${(m.mm3 / 1000).toFixed(1)} cm3 (true ${(v / 1000).toFixed(1)})`);
  const E = new Map(); for (let t = 0; t < m.tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.tri[t + k], b = m.tri[t + (k + 1) % 3], q = a < b ? a + '_' + b : b + '_' + a; E.set(q, (E.get(q) || 0) + 1); }
  ok([...E.values()].every(c => c % 2 === 0), 'mesh is closed, so it can be 3D printed');
  if (lim[3]) { const chi = P.length / 3 - E.size + m.tri.length / 3; ok(chi === 0, 'the hole through the handle is there (Euler ' + chi + ')'); }
  const seen = m.best.reduce((a, b) => a + (b >= 0), 0) / m.best.length; ok(seen > 0.6, `${(seen * 100).toFixed(0)}% of ${m.best.length} triangles coloured from a photo`);
  console.log(`  time: render ${t0 - T} pose+prep ${t1 - t0} depth ${t2 - t1} build ${t3 - t2} ms`);
  if (process.env.OUT) fs.writeFileSync(process.env.OUT + '/' + name.replace(/\W+/g, '_') + '.obj', Array.from({ length: P.length / 3 }, (_, i) => `v ${P[i * 3]} ${P[i * 3 + 1]} ${P[i * 3 + 2]}`).join('\n') + '\n' + Array.from({ length: m.tri.length / 3 }, (_, i) => `f ${m.tri[i * 3] + 1} ${m.tri[i * 3 + 1] + 1} ${m.tri[i * 3 + 2] + 1}`).join('\n'));
}
(async () => {
  await run('patterned object', { tex: 1 }, [0.6, 1.6, 0.06, true]);
  await run('plain object, no surface detail', { tex: 0 }, [2.5, 7, 0.25, false]);
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
