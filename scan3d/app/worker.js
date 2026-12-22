importScripts('engine.js');
let S = null;                               // views and masks, handed over once
onmessage = e => {
  const { id, op, a } = e.data, say = (r, t) => postMessage({ id, r }, t || []);
  try {
    if (op === 'live') { const m = S3.detect(a.g, a.w, a.h); const p = m.length > 2 ? S3.quickPose({ w: a.w, h: a.h, marks: m }) : null; return say({ m, c: p && S3.camCentre(p) }); }
    if (op === 'detect') return say(S3.detect(a.g, a.w, a.h));
    if (op === 'solve') return say(S3.solveCameras(a));
    if (op === 'prep') { const v = S3.workView(Float32Array.from(a.g), a.w, a.h, a.cam, a.f, a.k1, 800); return say({ v, m: S3.matMask(v) }); }
    if (op === 'share') { S = a; return say(1); }
    if (op === 'depth') { const d = S3.depthMap(S.views, S.masks, a); return say(d, [d.d.buffer, d.s.buffer]); }
    if (op === 'build') return say(S3.build(S.views, S.masks, a.maps, a.f, a.k1, a.res, p => postMessage({ id, p })));
  } catch (err) { postMessage({ id, err: String(err && err.stack || err) }); }
};
