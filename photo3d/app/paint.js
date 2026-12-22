/* Turning an engine mesh plus photographs into something to look at and export. */
'use strict';
const Model = {
  /* photos: async i => canvas. Gives {pos,nor,uv (one per corner), atlas: canvas} */
  async paint(m, n, photo) {
    const nt = m.best.length, box = Array.from({ length: n }, () => [1, 1, 0, 0]);
    for (let t = 0; t < nt; t++) if (m.best[t] >= 0) { const b = box[m.best[t]]; for (let k = 0; k < 3; k++) { const u = m.uv[t * 6 + k * 2], v = m.uv[t * 6 + k * 2 + 1]; b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); } }
    // even out exposure: sample both photos along every seam, solve for one gain each
    const eq = Array.from({ length: n }, () => []), P = m.pairs;
    for (let i = 0; i < P.length; i += 6) { eq[P[i]].push([i, 1]); eq[P[i + 3]].push([i + 3, 0]); }
    const col = new Float32Array(P.length), crops = [];
    for (let q = 0; q < n; q++) {
      const b = box[q]; if (b[2] <= b[0]) continue;
      const c = await photo(q), x = Math.max(0, Math.floor(b[0] * c.width) - 3), y = Math.max(0, Math.floor(b[1] * c.height) - 3), w = Math.min(c.width, Math.ceil(b[2] * c.width) + 3) - x, h = Math.min(c.height, Math.ceil(b[3] * c.height) + 3) - y;
      const d = c.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h);
      for (const [i] of eq[q]) { const px = Math.min(w - 1, Math.max(0, Math.round(P[i + 1] * c.width - x))), py = Math.min(h - 1, Math.max(0, Math.round(P[i + 2] * c.height - y))); for (let k = 0; k < 3; k++) col[i + k] = Math.log(d.data[(py * w + px) * 4 + k] + 8); }
      crops.push({ q, x, y, w, h, d, W: c.width, H: c.height });
    }
    const gain = Array.from({ length: n }, () => [0, 0, 0]);
    for (let it = 0; it < 60; it++) for (const c of crops) for (let k = 0; k < 3; k++) {
      let s = 0, w = 6; for (const [i, first] of eq[c.q]) { const j = first ? i + 3 : i - 3; s += col[j + k] + gain[P[j]][k] - col[i + k]; w++; } gain[c.q][k] = Math.max(-0.5, Math.min(0.5, s / w));
    }
    // shelves, tallest first, shrunk together until they fit
    crops.sort((a, b) => b.h - a.h); let s = 1, side = 4096;
    for (;; s *= 0.93) { let x = 12, y = 0, row = 0, ok = true; for (const c of crops) { const w = Math.ceil(c.w * s), h = Math.ceil(c.h * s); if (x + w > side) { x = 0; y += row; row = 0; } if (w > side || y + h > side) { ok = false; break; } c.ax = x; c.ay = y; c.aw = w; c.ah = h; x += w; row = Math.max(row, h, 12); } if (ok) break; }
    const bottom = Math.max(12, ...crops.map(c => c.ay + c.ah)); const A = document.createElement('canvas'); A.width = side; A.height = bottom <= 1024 ? 1024 : bottom <= 2048 ? 2048 : 4096;
    const g = A.getContext('2d'), T = document.createElement('canvas'), mean = [0, 0, 0]; let mn = 0;
    for (const c of crops) {
      const d = c.d.data, G = gain[c.q].map(Math.exp); for (let i = 0; i < d.length; i += 4) { d[i] *= G[0]; d[i + 1] *= G[1]; d[i + 2] *= G[2]; }
      T.width = c.w; T.height = c.h; T.getContext('2d').putImageData(c.d, 0, 0); g.drawImage(T, c.ax, c.ay, c.aw, c.ah); c.d = null;
    }
    const at = []; crops.forEach(c => at[c.q] = c);
    const pos = new Float32Array(nt * 9), nor = new Float32Array(nt * 9), uv = new Float32Array(nt * 6);
    for (let t = 0; t < nt; t++) {
      const c = at[m.best[t]];
      for (let k = 0; k < 3; k++) {
        const i = m.tri[t * 3 + k] * 3, o = (t * 3 + k) * 3; for (let e = 0; e < 3; e++) { pos[o + e] = m.pos[i + e]; nor[o + e] = m.nor[i + e]; }
        let u = 5, v = 5; if (c) { u = c.ax + (m.uv[t * 6 + k * 2] * c.W - c.x) * c.aw / c.w; v = c.ay + (m.uv[t * 6 + k * 2 + 1] * c.H - c.y) * c.ah / c.h; }
        uv[t * 6 + k * 2] = u / A.width; uv[t * 6 + k * 2 + 1] = v / A.height;
      }
    }
    // a patch of the average colour, for parts no photograph saw
    const ctx1 = document.createElement('canvas'); ctx1.width = ctx1.height = 1; const g1 = ctx1.getContext('2d'); 
    for (let t = 0; t < nt; t += Math.max(1, nt / 300 | 0)) if (at[m.best[t]]) { g1.drawImage(A, uv[t * 6] * A.width, uv[t * 6 + 1] * A.height, 1, 1, 0, 0, 1, 1); const p = g1.getImageData(0, 0, 1, 1).data; for (let k = 0; k < 3; k++) mean[k] += p[k]; mn++; }
    g.fillStyle = 'rgb(' + mean.map(v => Math.round(v / (mn || 1))) + ')'; g.fillRect(0, 0, 11, 11);
    return { pos, nor, uv, atlas: A };
  },
  stl(o, k) {                               // millimetres, z up
    const n = o.pos.length / 9, b = new ArrayBuffer(84 + n * 50), d = new DataView(b), p = o.pos; d.setUint32(80, n, true);
    for (let t = 0, q = 84; t < n; t++, q += 50) {
      const i = t * 9, u = [0, 1, 2].map(e => p[i + 3 + e] - p[i + e]), v = [0, 1, 2].map(e => p[i + 6 + e] - p[i + e]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N) || 1;
      N.forEach((x, e) => d.setFloat32(q + e * 4, x / l, true)); for (let e = 0; e < 9; e++) d.setFloat32(q + 12 + e * 4, p[i + e] * k, true);
    }
    return new Blob([b], { type: 'model/stl' });
  },
  async glb(o, k, jpeg) {                   // metres, y up
    const n = o.pos.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], s = k / 1000;
    for (let i = 0; i < n * 3; i += 3) { P[i] = o.pos[i] * s; P[i + 1] = o.pos[i + 2] * s; P[i + 2] = -o.pos[i + 1] * s; N[i] = o.nor[i]; N[i + 1] = o.nor[i + 2]; N[i + 2] = -o.nor[i + 1]; for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], P[i + e]); hi[e] = Math.max(hi[e], P[i + e]); } }
    const img = new Uint8Array(await jpeg.arrayBuffer()), parts = [P, N, o.uv, img], views = []; let off = 0;
    for (const x of parts) { views.push({ buffer: 0, byteOffset: off, byteLength: x.byteLength }); off += x.byteLength + 3 & ~3; }
    const J = { asset: { version: '2.0', generator: 'Scan3D' }, extensionsUsed: ['KHR_materials_unlit'], scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.9 }, extensions: { KHR_materials_unlit: {} } }], textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], images: [{ bufferView: 3, mimeType: 'image/jpeg' }],
      accessors: [{ bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' }], bufferViews: views, buffers: [{ byteLength: off }] };
    let js = JSON.stringify(J); while (js.length & 3) js += ' ';
    const B = new Uint8Array(28 + js.length + off), d = new DataView(B.buffer); [0x46546C67, 2, B.length, js.length, 0x4E4F534A].forEach((v, i) => d.setUint32(i * 4, v, true));
    for (let i = 0; i < js.length; i++) B[20 + i] = js.charCodeAt(i); d.setUint32(20 + js.length, off, true); d.setUint32(24 + js.length, 0x004E4942, true);
    parts.forEach((x, i) => B.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), 28 + js.length + views[i].byteOffset));
    return new Blob([B], { type: 'model/gltf-binary' });
  }
};

