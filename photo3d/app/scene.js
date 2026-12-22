/* A flat photograph and its depth, made into something with two sides to it.
   Front layer: the photo, bent to its depth and cut at every outline.
   Back layer: what is behind each outline, filled in from the background, so the
   second eye sees a wall there and not a smear or a hole. */
'use strict';
const Scene3D = (() => {
  const N = 518;
  /* raw nearness -> 0 (far) .. 1 (near), outlines made crisp */
  function tidy(raw) {
    const s = Float32Array.from(raw).sort(), lo = s[s.length * 0.01 | 0], hi = s[s.length * 0.995 | 0], k = 1 / Math.max(1e-6, hi - lo);
    let d = Float32Array.from(raw, v => Math.min(1, Math.max(0, (v - lo) * k)));
    for (let it = 0; it < 2; it++) {         // half-way values on an outline join whichever side is closer
      const o = d.slice(); for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const i = y * N + x; let a = 2, b = -1; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const q = d[i + v * N + u]; if (q < a) a = q; if (q > b) b = q; } if (b - a > 0.07) o[i] = d[i] - a < b - d[i] ? a : b; } d = o;
    }
    return d;
  }
  const CUT = 0.045;
  /* Background colour and depth under a band just inside every near edge. */
  function behind(d, rgb) {
    const R = 34, n = N * N, near = new Int16Array(n).fill(-1), ref = new Float32Array(n); let q = [];
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; for (const j of [i - 1, i + 1, i - N, i + N]) if (d[i] - d[j] > CUT) { if (near[i] < 0) { near[i] = 0; ref[i] = d[j]; q.push(i); } else ref[i] = Math.min(ref[i], d[j]); } }
    for (let r = 1; r <= R; r++) { const nx = []; for (const i of q) { const x = i % N; for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < n && near[j] < 0 && d[j] - ref[i] > CUT) { near[j] = r; ref[j] = ref[i]; nx.push(j); } } q = nx; }
    // the far side right next to an edge carries a fringe of the subject's colour: do not spread that
    const hole = new Uint8Array(n); for (let i = 0; i < n; i++) if (near[i] >= 0) hole[i] = 1;
    const wide = hole.slice(); for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const i = y * N + x; if (near[i] === 0) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) wide[i + v * N + u] = 1; }
    // pull-push: average the known down a pyramid, then fill the unknown back up
    const L = [{ w: N, a: new Float32Array(n * 4), k: new Float32Array(n) }];
    for (let i = 0; i < n; i++) if (!wide[i]) { L[0].k[i] = 1; for (let c = 0; c < 3; c++) L[0].a[i * 4 + c] = rgb[i * 4 + c]; L[0].a[i * 4 + 3] = d[i]; }
    // the fill must be as deep as the lower side of the edge, so near-side pixels past the band do not count
    for (let i = 0; i < n; i++) if (L[0].k[i]) { const x = i % N, y = i / N | 0; let far = false; for (const [u, v] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const j = Y * N + X; if (hole[j] && near[j] > R - 4 && d[i] - ref[j] > CUT) far = true; } if (far) L[0].k[i] = 0; }
    while (L[L.length - 1].w > 2) { const p = L[L.length - 1], w = Math.ceil(p.w / 2), a = new Float32Array(w * w * 4), k = new Float32Array(w * w); for (let y = 0; y < p.w; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x, j = (y >> 1) * w + (x >> 1), t = p.k[i]; if (t) { const f = t * (1.02 - p.a[i * 4 + 3]) ** 4; k[j] += f; for (let c = 0; c < 4; c++) a[j * 4 + c] += f * p.a[i * 4 + c]; } } for (let j = 0; j < w * w; j++) if (k[j]) { for (let c = 0; c < 4; c++) a[j * 4 + c] /= k[j]; k[j] = 1; } L.push({ w, a, k }); }
    for (let l = L.length - 2; l >= 0; l--) { const p = L[l], u = L[l + 1]; for (let y = 0; y < p.w; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x; if (p.k[i]) continue; const fx = Math.max(0, Math.min(u.w - 1, (x - 0.5) / 2)), fy = Math.max(0, Math.min(u.w - 1, (y - 0.5) / 2)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(u.w - 1, x0 + 1), y1 = Math.min(u.w - 1, y0 + 1), a = fx - x0, b = fy - y0; for (let c = 0; c < 4; c++) p.a[i * 4 + c] = (u.a[(y0 * u.w + x0) * 4 + c] * (1 - a) + u.a[(y0 * u.w + x1) * 4 + c] * a) * (1 - b) + (u.a[(y1 * u.w + x0) * 4 + c] * (1 - a) + u.a[(y1 * u.w + x1) * 4 + c] * a) * b; } }
    for (let it = 0; it < 24; it++) { const a = L[0].a, o = a.slice(); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; if (wide[i]) for (let c = 0; c < 4; c++) o[i * 4 + c] = (a[(i - 1) * 4 + c] + a[(i + 1) * 4 + c] + a[(i - N) * 4 + c] + a[(i + N) * 4 + c]) / 4; } L[0].a = o; }
    const depth = new Float32Array(n), col = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { depth[i] = wide[i] ? Math.min(L[0].a[i * 4 + 3], hole[i] ? ref[i] : d[i]) : d[i]; for (let c = 0; c < 3; c++) col[i * 4 + c] = L[0].a[i * 4 + c]; col[i * 4 + 3] = 255; }
    // background pixels tinted by the subject's edge: the front layer leaves these out
    const rim = new Uint8Array(n); for (let i = 0; i < n; i++) rim[i] = wide[i] && !hole[i] ? 1 : 0;
    return { depth, col, wide, rim };
  }
  function meshes(d, b) {
    const n = N * N, R = b.rim, V = new Float32Array(n * 2 * 3), I = [], J = []; for (let i = 0; i < n; i++) { const x = (i % N + 0.5) / N, y = ((i / N | 0) + 0.5) / N; V[i * 3] = V[(n + i) * 3] = x; V[i * 3 + 1] = V[(n + i) * 3 + 1] = y; V[i * 3 + 2] = d[i]; V[(n + i) * 3 + 2] = b.depth[i]; }
    // stretch the outermost ring to the picture's very edge
    for (let k = 0; k < N; k++) for (const o of [0, n]) { V[(o + k * N) * 3] = 0; V[(o + k * N + N - 1) * 3] = 1; V[(o + k) * 3 + 1] = 0; V[(o + (N - 1) * N + k) * 3 + 1] = 1; }
    const flat = (z, a, b, c) => !(R[a] || R[b] || R[c]) && Math.max(z[a], z[b], z[c]) - Math.min(z[a], z[b], z[c]) < CUT;
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const p = y * N + x, q = p + 1, r = p + N, s = r + 1; if (flat(d, p, r, q)) I.push(p, r, q); if (flat(d, q, r, s)) I.push(q, r, s); if (b.wide[p] || b.wide[q] || b.wide[r] || b.wide[s]) J.push(n + p, n + r, n + q, n + q, n + r, n + s); }
    return { V, I: Uint32Array.from(I), J: Uint32Array.from(J) };
  }
  function prepare(raw, rgb) { const d = tidy(raw), b = behind(d, rgb), m = meshes(d, b); return { ...m, col: b.col }; }
  return { N, prepare, tidy };
})();

/* Draws a prepared photograph from any eye position. World: metres, viewer at the
   origin looking down -z. From exactly there it looks like the photo itself. */
class Stage {
  constructor(gl) {
    this.gl = gl; const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\n' + v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\n' + f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
    this.p = prog('layout(location=0) in vec3 a;uniform mat4 P,M;uniform vec2 half_;uniform vec2 zr;out vec2 t;void main(){t=a.xy;float z=1./mix(1./zr.y,1./zr.x,a.z);gl_Position=P*M*vec4((a.x*2.-1.)*half_.x*z,(1.-a.y*2.)*half_.y*z,-z,1.);}',
      'in vec2 t;uniform sampler2D s;uniform float fade;out vec4 o;void main(){o=vec4(texture(s,t).rgb*fade,1.);}');
    this.q = prog('layout(location=0) in vec3 a;uniform mat4 P,M;out vec2 t;void main(){t=a.xy;gl_Position=P*M*vec4((a.x-.5)*1.2,-.95-(a.y-.5)*.24,-1.9,1.);}', 'in vec2 t;uniform sampler2D s;out vec4 o;void main(){o=texture(s,t);if(o.a<.02)discard;}');
    this.u = (p, n) => gl.getUniformLocation(p, n); this.tex = [0, 1, 2].map(() => gl.createTexture()); this.vb = gl.createBuffer(); this.ib = gl.createBuffer(); this.ready = false; this.strength = 1; this.size = 1; this.hint = false;
    this.hb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.hb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0]), gl.STATIC_DRAW);
  }
  image(k, src, mip) {
    const g = this.gl; g.bindTexture(g.TEXTURE_2D, this.tex[k]); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src); if (mip) g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, mip ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    const e = g.getExtension('EXT_texture_filter_anisotropic'); if (e && mip) g.texParameterf(g.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  set(photo, s) {
    const g = this.gl; this.aspect = photo.width / photo.height; this.image(0, photo, true); this.image(1, new ImageData(s.col, Scene3D.N, Scene3D.N), false);
    g.bindBuffer(g.ARRAY_BUFFER, this.vb); g.bufferData(g.ARRAY_BUFFER, s.V, g.STATIC_DRAW); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, (s.I.length + s.J.length) * 4, g.STATIC_DRAW); g.bufferSubData(g.ELEMENT_ARRAY_BUFFER, 0, s.I); g.bufferSubData(g.ELEMENT_ARRAY_BUFFER, s.I.length * 4, s.J); this.nI = s.I.length; this.nJ = s.J.length; this.ready = true;
  }
  half() { const t = 0.52 * this.size, a = this.aspect; return a > 1 ? [t, t / a] : [t * a, t]; }     // tangent of half the view
  range() { const near = 1.3; return [near, near * (1 + 2.2 * this.strength)]; }
  draw(P, M) {
    const g = this.gl; if (!this.ready) return; g.enable(g.DEPTH_TEST); g.disable(g.BLEND); g.useProgram(this.p); g.uniformMatrix4fv(this.u(this.p, 'P'), false, P); g.uniformMatrix4fv(this.u(this.p, 'M'), false, M); g.uniform2fv(this.u(this.p, 'half_'), this.half()); g.uniform2fv(this.u(this.p, 'zr'), this.range()); g.uniform1i(this.u(this.p, 's'), 0); g.uniform1f(this.u(this.p, 'fade'), 1);
    g.activeTexture(g.TEXTURE0); g.bindBuffer(g.ARRAY_BUFFER, this.vb); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.FLOAT, false, 0, 0); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ib);
    g.bindTexture(g.TEXTURE_2D, this.tex[0]); g.drawElements(g.TRIANGLES, this.nI, g.UNSIGNED_INT, 0); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(2, 4); g.bindTexture(g.TEXTURE_2D, this.tex[1]); g.drawElements(g.TRIANGLES, this.nJ, g.UNSIGNED_INT, this.nI * 4); g.disable(g.POLYGON_OFFSET_FILL);
    if (this.hint) { g.disable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.useProgram(this.q); g.uniformMatrix4fv(this.u(this.q, 'P'), false, P); g.uniformMatrix4fv(this.u(this.q, 'M'), false, M); g.bindTexture(g.TEXTURE_2D, this.tex[2]); g.bindBuffer(g.ARRAY_BUFFER, this.hb); g.vertexAttribPointer(0, 3, g.FLOAT, false, 0, 0); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
  }
  /* Ordinary view from an eye shifted ex,ey metres, framed so the photo fills w x h. */
  flat(ex, ey, w, h) {
    const [a, b] = this.half(), c = w / h, A = Math.max(b, a / c), x = 1 / (A * c), y = 1 / A, n = 0.05, f = 60, m = 1 / ((this.range()[0] + this.range()[1]) / 2);
    // shear so the middle depth stays put: this is how a stereo pair is framed
    this.draw([x, 0, 0, 0, 0, y, 0, 0, -ex * m * x, -ey * m * y, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -ex, -ey, 0, 1]);
  }
}
