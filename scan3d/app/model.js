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
      const d = c.getContext('2d').getImageData(x, y, w, h);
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

/* Drag to turn, pinch or wheel to zoom, two fingers to move, tap to measure. */
class Viewer {
  constructor(cv, over) {
    this.cv = cv; this.over = over; this.pts = []; this.clay = false; this.measuring = false; this.k = 1;
    const g = this.g = cv.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }); if (!g) throw new Error('This phone cannot show 3D (no WebGL).');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const p = this.p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec3 a,n;attribute vec2 t;uniform mat4 M;uniform mat3 N;varying vec3 vn;varying vec2 vt;void main(){vn=N*n;vt=t;gl_Position=M*vec4(a,1.);}'));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, 'precision mediump float;varying vec3 vn;varying vec2 vt;uniform sampler2D s;uniform float clay;void main(){vec3 n=normalize(vn);float l=.32+.55*max(0.,dot(n,normalize(vec3(-.4,.7,.7))))+.18*max(0.,dot(n,vec3(.8,-.2,.5)));gl_FragColor=vec4(mix(texture2D(s,vt).rgb,vec3(.86,.83,.78)*l,clay),1.);}'));
    ['a', 'n', 't'].forEach((n, i) => g.bindAttribLocation(p, i, n)); g.linkProgram(p); g.useProgram(p); g.enable(g.DEPTH_TEST);
    this.u = n => g.getUniformLocation(p, n); this.buf = [0, 1, 2].map(() => g.createBuffer()); this.tex = g.createTexture(); this.touch();
    new ResizeObserver(() => this.draw()).observe(cv);
  }
  set(o, img) {
    const g = this.g; this.o = o; this.pts = []; [[o.pos, 3], [o.nor, 3], [o.uv, 2]].forEach(([d, n], i) => { g.bindBuffer(g.ARRAY_BUFFER, this.buf[i]); g.bufferData(g.ARRAY_BUFFER, d, g.STATIC_DRAW); g.enableVertexAttribArray(i); g.vertexAttribPointer(i, n, g.FLOAT, false, 0, 0); });
    g.bindTexture(g.TEXTURE_2D, this.tex); const max = g.getParameter(g.MAX_TEXTURE_SIZE); if (Math.max(img.width, img.height) > max) { const c = document.createElement('canvas'), s = max / Math.max(img.width, img.height); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img = c; }
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, img); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < o.pos.length; i++) { const e = i % 3; if (o.pos[i] < lo[e]) lo[e] = o.pos[i]; if (o.pos[i] > hi[e]) hi[e] = o.pos[i]; }
    this.size = hi.map((v, i) => v - lo[i]); this.mid = hi.map((v, i) => (v + lo[i]) / 2); this.r = Math.hypot(...this.size) / 2; this.home();
  }
  home() { this.yaw = -0.6; this.pitch = 0.4; this.dist = this.r * 3.1; this.pan = [0, 0]; this.draw(); }
  cam() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const x = [cy, sy, 0], b = [sy * cp, -cy * cp, sp], y = [-sy * sp, cy * sp, cp]; return { x, y, b };      // right, up, towards the eye
  }
  draw() {
    if (!this.o) return; const g = this.g, c = this.cv, dp = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dp), h = Math.round(c.clientHeight * dp); if (!w || !h) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const { x, y, b } = this.cam(), m = this.mid, F = this.F = Math.min(1, w / h) * 2.4, near = Math.max(this.r * 0.02, this.dist - this.r * 2.2), far = this.dist + this.r * 2.5, d = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const e = [this.pan[0] - d(x, m), this.pan[1] - d(y, m), -this.dist - d(b, m)], A = F * h / w, z1 = (far + near) / (near - far), z2 = 2 * far * near / (near - far);
    g.viewport(0, 0, w, h); g.clearColor(0.075, 0.09, 0.11, 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniformMatrix4fv(this.u('M'), false, [A * x[0], F * y[0], z1 * b[0], -b[0], A * x[1], F * y[1], z1 * b[1], -b[1], A * x[2], F * y[2], z1 * b[2], -b[2], A * e[0], F * e[1], z1 * e[2] + z2, -e[2]]);
    g.uniformMatrix3fv(this.u('N'), false, [x[0], y[0], b[0], x[1], y[1], b[1], x[2], y[2], b[2]]); g.uniform1f(this.u('clay'), this.clay ? 1 : 0); g.drawArrays(g.TRIANGLES, 0, this.o.pos.length / 3); this.overlay();
  }
  project(p) { const { x, y, b } = this.cam(), q = p.map((v, i) => v - this.mid[i]), d = v => v[0] * q[0] + v[1] * q[1] + v[2] * q[2], z = this.dist - d(b), H = this.cv.clientHeight, s = this.F * H / 2 / z; return [this.cv.clientWidth / 2 + (d(x) + this.pan[0]) * s, H / 2 - (d(y) + this.pan[1]) * s]; }
  overlay() {
    const c = this.over, g = c.getContext('2d'), dp = Math.min(2, devicePixelRatio || 1); c.width = c.clientWidth * dp; c.height = c.clientHeight * dp; g.scale(dp, dp); const P = this.pts.map(p => this.project(p)); g.strokeStyle = g.fillStyle = '#ffb454'; g.lineWidth = 2;
    if (P.length === 2) { g.beginPath(); g.moveTo(...P[0]); g.lineTo(...P[1]); g.stroke(); }
    for (const p of P) { g.beginPath(); g.arc(p[0], p[1], 5, 0, 7); g.fill(); }
    if (P.length === 2) { const t = this.length().toFixed(1) + ' mm', x = (P[0][0] + P[1][0]) / 2, y = (P[0][1] + P[1][1]) / 2 - 16; g.font = '600 15px system-ui'; const w = g.measureText(t).width + 16; g.fillStyle = '#13171ce6'; g.fillRect(x - w / 2, y - 13, w, 26); g.fillStyle = '#ffb454'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); }
  }
  length() { const [a, b] = this.pts; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.k; }
  pick(px, py) {
    const { x, y, b } = this.cam(), H = this.cv.clientHeight, s = 2 / (this.F * H), u = (px - this.cv.clientWidth / 2) * s, v = (H / 2 - py) * s, O = [0, 1, 2].map(i => this.mid[i] + b[i] * this.dist - x[i] * this.pan[0] - y[i] * this.pan[1]), D = [0, 1, 2].map(i => x[i] * u + y[i] * v - b[i]), p = this.o.pos; let best = 1e9;
    for (let i = 0; i < p.length; i += 9) {
      const e = p[i + 3] - p[i], f = p[i + 4] - p[i + 1], g = p[i + 5] - p[i + 2], h = p[i + 6] - p[i], j = p[i + 7] - p[i + 1], k = p[i + 8] - p[i + 2], a = D[1] * k - D[2] * j, c = D[2] * h - D[0] * k, d = D[0] * j - D[1] * h, det = e * a + f * c + g * d; if (Math.abs(det) < 1e-12) continue;
      const tx = O[0] - p[i], ty = O[1] - p[i + 1], tz = O[2] - p[i + 2], U = (tx * a + ty * c + tz * d) / det; if (U < 0 || U > 1) continue; const qx = ty * g - tz * f, qy = tz * e - tx * g, qz = tx * f - ty * e, W = (D[0] * qx + D[1] * qy + D[2] * qz) / det; if (W < 0 || U + W > 1) continue; const t = (h * qx + j * qy + k * qz) / det; if (t > 0 && t < best) best = t;
    }
    return best < 1e9 ? O.map((o, i) => o + D[i] * best) : null;
  }
  touch() {
    const c = this.cv, P = new Map(); let moved = 0, last = null;
    const two = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) moved = 0; if (P.size === 2) { last = two(); moved = 99; } });
    c.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o || !this.o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]);
      if (P.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved < 6) return; this.yaw -= dx * 0.008; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch + dy * 0.008)); }
      else if (P.size === 2) { const n = two(), s = 2 * this.dist / (this.F * c.clientHeight); this.zoom(last.d / n.d); this.pan[0] += (n.x - last.x) * s; this.pan[1] -= (n.y - last.y) * s; last = n; } this.draw();
    });
    const up = e => { if (!P.delete(e.pointerId)) return; if (e.type === 'pointerup' && moved < 6 && this.measuring && this.o) { const r = c.getBoundingClientRect(), p = this.pick(e.clientX - r.left, e.clientY - r.top); if (p) { if (this.pts.length > 1) this.pts = []; this.pts.push(p); this.draw(); this.onmeasure && this.onmeasure(); } } };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.001)); this.draw(); }, { passive: false });
  }
  zoom(k) { this.dist = Math.max(this.r * 0.7, Math.min(this.r * 12, this.dist * k)); }
}
