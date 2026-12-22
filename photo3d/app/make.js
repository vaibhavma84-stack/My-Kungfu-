/* Many photos of one person or thing, taken walking round it, into one model. */
'use strict';
class Crew {
  constructor(n) { this.n = 0; this.w = Array.from({ length: n }, () => { const w = new Worker('model-worker.js'); w.jobs = new Map(); w.onmessage = e => { const j = w.jobs.get(e.data.id); if (!j) return; if (e.data.p !== undefined) return j.tick && j.tick(e.data.p); w.jobs.delete(e.data.id); e.data.err ? j.no(new Error(e.data.err)) : j.ok(e.data.r); }; w.onerror = e => { w.jobs.forEach(j => j.no(new Error(e.message || 'ran out of memory'))); w.jobs.clear(); }; return w; }); }
  ask(w, op, a, tick) { return new Promise((ok, no) => { const id = ++this.n; w.jobs.set(id, { ok, no, tick }); w.postMessage({ id, op, a }); }); }
  one(op, a, tick) { return this.ask(this.w[0], op, a, tick); }
  each(op, a) { return Promise.all(this.w.map(w => this.ask(w, op, a))); }
  async map(op, n, arg, tick) { const out = []; let k = 0, d = 0; await Promise.all(this.w.map(async w => { while (k < n) { const i = k++; out[i] = await this.ask(w, op, await arg(i)); tick(++d / n); } })); return out; }
  stop() { this.w.forEach(w => { w.jobs.forEach(j => j.no(Object.assign(new Error('Stopped.'), { plain: true }))); w.jobs.clear(); w.terminate(); }); }
}
/* The lens, if the phone wrote it in the file: EXIF "focal length in 35 mm film", as a share of the long side. */
async function lensOf(file) {
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer()); if (v.getUint16(0) !== 0xFFD8) return 0;
    for (let p = 2; p < v.byteLength - 12;) { const m = v.getUint16(p), n = v.getUint16(p + 2); if (m === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) { const t = p + 10, le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le), find = (d, tag) => { for (let i = 0, c = u16(d); i < c; i++) if (u16(d + 2 + i * 12) === tag) return d + 2 + i * 12 + 8; return 0; }; const e = find(u32(4), 0x8769), q = e && find(u32(e), 0xA405), mm = q ? u16(q) : 0; return mm > 8 && mm < 200 ? mm * 1.2019 / 43.267 : 0; } if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break; p += 2 + n; }
  } catch (e) { /* no matter: it is worked out from the photos */ } return 0;
}
const plain = m => Object.assign(new Error(m), { plain: true });
/* blobs: photos; o: {f, wide, res, depth(pixels) -> Promise<{d}>, say(text, share)}. */
async function makeModel(blobs, o) {
  const n = blobs.length, crew = o.crew = new Crew(Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1))), stage = (t, a, b) => p => o.say(t, a + (b - a) * p);
  const pic = async (i, max) => { const im = await createImageBitmap(blobs[i]), c = fit(im, max); im.close(); return c; }, grey = c => { const d = pixels(c), g = new Uint8Array(c.width * c.height); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return g; };
  try {
    let t = stage('Finding details in each photo…', 0, 0.08); t(0); const G = [], feats = await crew.map('feat', n, async i => { const c = await pic(i, 1100); return G[i] = { g: grey(c), w: c.width, h: c.height }; }, t); await crew.each('feats', feats);
    const all = []; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) all.push({ a, b }); const lots = []; for (let i = 0; i < all.length; i += 20) lots.push(all.slice(i, i + 20));
    t = stage('Comparing photos…', 0.08, 0.35); t(0); const quick = (await crew.map('coarse', lots.length, i => lots[i], p => t(p * 0.15))).flat(), pick = SfM.choose(all, quick, n), got = await crew.map('pair', pick.length, i => pick[i], p => t(0.15 + p * 0.85)), pairs = pick.map((p, i) => ({ a: p.a, b: p.b, m: got[i] })).filter(p => p.m && p.m.length >= 50);
    const apart = 'These photos could not be fitted together into one model. They need to be of the same scene, taken within a few minutes while nothing moves, each overlapping the last. Photos from different days or places will not work, but each one can still be viewed in 3D on its own.';
    if (pairs.length < n * 0.7) throw plain(apart);
    t = stage('Working out where you stood…', 0.35, 0.45); t(0); const sol = await crew.one('solve', { feats: feats.map(f => ({ n: f.n, xy: f.xy, w: f.w, h: f.h })), pairs, f: o.f }, t), used = sol ? sol.cams.map((c, i) => c ? i : -1).filter(i => i >= 0) : [];
    if (sol) console.log('placed ' + used.length + ' of ' + n + ', lens ' + sol.f.toFixed(3) + ', fit ' + sol.rms.toFixed(2)); if (!sol || !sol.sound || used.length < 10 || used.length < n * 0.5) throw plain(apart);
    const fr = await crew.one('frame', { sol, wide: o.wide }); fr.near = used.map(i => fr.pts.filter(p => p.o.includes(i)).map(p => p.X)); fr.pts = null;
    const views = await crew.map('prep', used.length, i => ({ ...G[used[i]], cam: fr.cams[used[i]], f: sol.f, k1: sol.k1 }), () => 0); G.length = 0; await crew.each('views', { views, fr });
    t = stage('Measuring depth…', 0.45, 0.68); t(0); const maps = await crew.map('depth', views.length, i => i, t); const lone = crew.w[0]; crew.w.slice(1).forEach(w => w.terminate()); crew.w = [lone];
    t = stage('Filling in plain areas…', 0.68, 0.86); t(0); const monos = []; for (let i = 0; i < used.length; i++) { const c = await pic(used[i], 1100); try { monos.push((await o.depth(pixels(shrink(c, N, N)).slice())).d); } catch (e) { console.warn(e.message); monos.push(null); } if (o.halt) throw plain('Stopped.'); t((i + 1) / used.length); }
    t = stage('Building the model…', 0.86, 0.97); t(0); const m = await crew.one('build', { maps, monos, N, f: sol.f, k1: sol.k1, res: o.res }, t); if (!m) throw plain('Nothing solid could be made out in the middle of these photos. Try a wider area.');
    t = stage('Colouring…', 0.97, 1); t(0); const p = await Model.paint(m, used.length, i => pic(used[i], 1600)), jpeg = await new Promise(r => p.atlas.toBlob(r, 'image/jpeg', 0.9)); return { pos: p.pos, uv: p.uv, jpeg, used: used.length, total: n, gap: fr.gap, eyes: { f: sol.f, k1: sol.k1, list: used.map(i => ({ i, R: [...fr.cams[i].R], t: [...fr.cams[i].t] })) } };
  } finally { crew.stop(); }
}
