importScripts('engine.js', 'sfm.js', 'dense.js');
let F = null, V = null;                      // photos' details, then the placed views: handed over once each
onmessage = e => {
  const { id, op, a } = e.data, say = r => postMessage({ id, r }), tick = p => postMessage({ id, p });
  try {
    if (op === 'feat') { const r = SfM.features(Float32Array.from(a.g), a.w, a.h, 2200); r.w = a.w; r.h = a.h; return say(r); }
    if (op === 'feats') { F = a; return say(1); }
    if (op === 'coarse') return say(a.map(p => SfM.match(F[p.a], F[p.b], 500, 500, 0.85).length / 2));
    if (op === 'pair') { const A = F[a.a], B = F[a.b]; return say(SfM.verify(SfM.rays(A, A.w, A.h, 1), SfM.rays(B, B.w, B.h, 1), SfM.match(A, B, 1e9, 1e9, 0.8), 0.002, a.a * 100 + a.b + 1)); }
    if (op === 'solve') return say(SfM.solveAny(a.feats, a.pairs, a.f, tick));
    if (op === 'frame') return say(Dense.frame(a.sol, a.wide));
    if (op === 'prep') return say(S3.workView(Float32Array.from(a.g), a.w, a.h, a.cam, a.f, a.k1, 800));
    if (op === 'views') { F = null; Dense.area(a.fr); V = { views: a.views, masks: a.views.map(Dense.noMask), fr: a.fr }; return say(1); }
    if (op === 'depth') { const d = S3.depthMap(V.views, V.masks, a); return say({ w: d.w, h: d.h, d: d.d, s: d.s }); }
    if (op === 'build') return say(Dense.build(V.views, a.maps, a.monos, a.N, V.fr, a.f, a.k1, a.res, tick));
  } catch (err) { postMessage({ id, err: String(err && err.message || err) }); }
};
