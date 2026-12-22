/* The cloth sums, away from the drawing, so the headset picture never waits for them. */
import { Cloth, Body } from './cloth.js';
let c = null, its = 5, ms = 0, gen = 0;
onmessage = ({ data: d }) => {
  if (d.op === 'new') { c = Object.assign(Object.create(Cloth.prototype), d.cloth); c.body = Object.assign(Object.create(Body.prototype), d.body); gen = d.gen; return; }
  if (!c || d.gen !== gen) return;
  if (d.op === 'grab') c.grab(...d.a); else if (d.op === 'pull') c.pull(...d.a); else if (d.op === 'drop') c.drop(...d.a); else if (d.op === 'step') { const t = performance.now(); c.step(d.B, d.dt, its); c.normals(); c.creases(); const sq = c.sq.slice(), p = c.p.slice(), nor = c.nor.slice(); ms = ms * 0.9 + (performance.now() - t) * 0.1; if (ms > 22 && its > 2) { its--; ms = 14; } else if (ms < 8 && its < 8) { its++; ms = 12; } postMessage({ gen, p, nor, sq }, [p.buffer, nor.buffer, sq.buffer]); }
};
