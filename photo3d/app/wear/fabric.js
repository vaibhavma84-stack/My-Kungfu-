/* Fabrics: how each one looks (weave, shine) and how it hangs. Nothing is downloaded:
   every weave is worked out here as a small height map. */
import * as THREE from './lib/three.module.min.js';
const S = 512, TAU = Math.PI * 2, fr = x => x - Math.floor(x), cl = x => Math.max(0, Math.min(1, x));
const hash = (x, y, s) => fr(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453), sm = t => t * t * (3 - 2 * t);
const noise = (u, v, n, s) => { const x = u * n, y = v * n, a = Math.floor(x), b = Math.floor(y), p = sm(x - a), q = sm(y - b), h = (i, j) => hash((i + n) % n, (j + n) % n, s); return (h(a, b) * (1 - p) + h(a + 1, b) * p) * (1 - q) + (h(a, b + 1) * (1 - p) + h(a + 1, b + 1) * p) * q; };
const cells = (u, v, n, s) => { let a = 9, b = 9; const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const I = (i + p + n) % n, J = (j + q + n) % n, d = Math.hypot(i + p + hash(I, J, s) - x, j + q + hash(I, J, s + 9) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; };
const bump = t => Math.sin(Math.PI * fr(t)), over = (u, v, n, k, m) => { const i = Math.floor(u * n), j = Math.floor(v * n), top = ((i + j * k) % m + m) % m < m / 2; return top ? 0.35 + 0.65 * bump(u * n) * (0.75 + 0.25 * bump(v * n)) : 0.35 * 0.5 + 0.55 * bump(v * n) * (0.75 + 0.25 * bump(u * n)); };
const WEAVE = {
  plain: (u, v) => over(u, v, 32, 1, 2) * (0.85 + 0.15 * noise(u, v, 32, 1)),
  linen: (u, v) => over(u, v, 24, 1, 2) * (0.55 + 0.25 * noise(u, v * 0.125 + 0.4, 24, 2) + 0.2 * noise(u * 0.125, v, 24, 3)),
  twill: (u, v) => bump(u * 32 + v * 32) * 0.7 + 0.3 * bump(v * 64) * noise(u, v, 64, 4),
  satin: (u, v) => 0.5 + 0.12 * noise(u, v * 0.25, 128, 5),
  knit: (u, v) => { const n = 16, x = fr(u * n) - 0.5, y = v * n * 1; const a = fr(y + Math.abs(x) * 1.1) - 0.5; return cl(1 - Math.abs(a) * 1.9) * cl(1.15 - Math.abs(Math.abs(x) - 0.25) * 3.2); },
  cable: (u, v) => { const x = fr(u * 4), y = v * 4; if (x < 0.25 || x > 0.75) return 0.25 + 0.2 * WEAVE.knit(u, v); const p = (x - 0.25) * 2, s = 0.5 + 0.34 * Math.sin(TAU * y), t = 1 - s; const A = cl(1 - Math.abs(p - s) * 4.5), B = cl(1 - Math.abs(p - t) * 4.5); return 0.2 + 0.8 * (Math.cos(TAU * y) > 0 ? Math.max(A, B * 0.7) : Math.max(A * 0.7, B)) * (0.85 + 0.15 * bump(y * 6 + p * 2)); },
  rib: (u, v) => 0.8 * bump(u * 20) ** 0.6 + 0.2 * WEAVE.knit(u, v),
  velvet: (u, v) => 0.5 + 0.25 * noise(u, v, 128, 6) + 0.2 * noise(u, v, 8, 7),
  cord: (u, v) => bump(u * 14) ** 0.7 * (0.8 + 0.2 * noise(u, v, 128, 8)),
  leather: (u, v) => cl(cells(u, v, 26, 9) * 3) * 0.7 + 0.2 * noise(u, v, 64, 10) + 0.1 * noise(u, v, 8, 1),
  tweed: (u, v) => over(u, v, 24, 1, 4) * 0.7 + 0.5 * noise(u, v, 48, 11) - 0.1,
  fleece: (u, v) => 0.6 * noise(u, v, 40, 12) + 0.4 * noise(u, v, 90, 13),
  fur: (u, v) => 0.65 * noise(u, v * 0.0625, 128, 14) + 0.35 * noise(u, v * 0.125, 64, 15),
  sequin: (u, v) => { const n = 20, j = Math.floor(v * n), x = fr(u * n + (j & 1) * 0.5) - 0.5, y = fr(v * n) - 0.5; return cl(1.1 - Math.hypot(x, y) * 1.7) > 0.25 ? 0.55 + 0.5 * (hash(Math.floor(u * n + (j & 1) * 0.5) % n, j, 16) - 0.5) * x + y * 0.5 : 0.1; },
  quilt: (u, v) => { const a = Math.abs(Math.sin(Math.PI * (u * 3 + v * 3))), b = Math.abs(Math.sin(Math.PI * (u * 3 - v * 3))); return Math.min(1, Math.sqrt(a * b) * 1.3); },
  lace: (u, v) => { const n = 5, x = fr(u * n) - 0.5, y = fr(v * n) - 0.5, r = Math.hypot(x, y), t = Math.atan2(y, x), p = 0.27 + 0.1 * Math.cos(6 * t); return Math.max(cl(1 - Math.abs(r - p) * 14), cl(1 - r * 9), 0.55 * Math.max(cl(1 - bump(u * 40) * 3), cl(1 - bump(v * 40) * 3))); },
  pleat: (u, v) => fr(u * 12) * 0.9 + 0.05 * noise(u, v, 64, 17)
};
/* w weave, r roughness, n depth of the weave, size cm across one tile, sheen, coat (gloss layer), metal;
   hang: stiff 0..1 resists folding, heavy = weight, cling = how closely it follows the body; sheer needs a lining. */
export const FABRICS = {
  cotton: { name: 'Cotton', w: 'plain', r: 0.9, n: 0.5, size: 3, sheen: 0.2, stiff: 0.35, heavy: 1, cling: 0.5 },
  jersey: { name: 'Jersey (T-shirt)', w: 'knit', r: 0.92, n: 0.35, size: 1.8, sheen: 0.25, stiff: 0.12, heavy: 1, cling: 0.6 },
  linen: { name: 'Linen', w: 'linen', r: 0.95, n: 0.8, size: 3.4, sheen: 0.1, stiff: 0.5, heavy: 0.9, cling: 0.4 },
  denim: { name: 'Denim', w: 'twill', r: 0.88, n: 0.9, size: 3.2, sheen: 0.1, stiff: 0.75, heavy: 1.4, cling: 0.6 },
  silk: { name: 'Silk', w: 'satin', r: 0.42, n: 0.16, size: 3, sheen: 0.6, stiff: 0.06, heavy: 0.8, cling: 0.35, aniso: 0.3 },
  satin: { name: 'Satin', w: 'satin', r: 0.34, n: 0.14, size: 3, sheen: 0.5, stiff: 0.15, heavy: 1, cling: 0.4, aniso: 0.35 },
  crepe: { name: 'Crêpe', w: 'fleece', r: 0.8, n: 0.3, size: 2, sheen: 0.2, stiff: 0.1, heavy: 1.1, cling: 0.4 },
  velvet: { name: 'Velvet', w: 'velvet', r: 0.75, n: 0.25, size: 5, sheen: 1, stiff: 0.3, heavy: 1.4, cling: 0.45, dark: 0.55 },
  wool: { name: 'Wool suiting', w: 'twill', r: 0.93, n: 0.45, size: 2.2, sheen: 0.3, stiff: 0.55, heavy: 1.3, cling: 0.5 },
  tweed: { name: 'Tweed', w: 'tweed', r: 0.98, n: 1, size: 4, sheen: 0.2, stiff: 0.7, heavy: 1.5, cling: 0.5, fleck: 0.5 },
  cashmere: { name: 'Cashmere', w: 'fleece', r: 1, n: 0.45, size: 3, sheen: 0.8, stiff: 0.2, heavy: 1, cling: 0.5 },
  knit: { name: 'Chunky knit', w: 'knit', r: 1, n: 1.4, size: 9, sheen: 0.4, stiff: 0.3, heavy: 1.4, cling: 0.45 },
  cable: { name: 'Cable knit', w: 'cable', r: 1, n: 1.6, size: 18, sheen: 0.4, stiff: 0.4, heavy: 1.5, cling: 0.45 },
  rib: { name: 'Ribbed knit', w: 'rib', r: 0.95, n: 1, size: 8, sheen: 0.3, stiff: 0.15, heavy: 1.1, cling: 0.7 },
  corduroy: { name: 'Corduroy', w: 'cord', r: 0.95, n: 1.2, size: 6, sheen: 0.6, stiff: 0.6, heavy: 1.4, cling: 0.5 },
  leather: { name: 'Leather', w: 'leather', r: 0.5, n: 0.7, size: 6, sheen: 0, coat: 0.35, stiff: 0.85, heavy: 1.6, cling: 0.6 },
  patent: { name: 'Patent leather', w: 'satin', r: 0.2, n: 0.05, size: 6, sheen: 0, coat: 1, stiff: 0.85, heavy: 1.6, cling: 0.6 },
  suede: { name: 'Suede', w: 'velvet', r: 1, n: 0.4, size: 4, sheen: 0.7, stiff: 0.65, heavy: 1.4, cling: 0.5 },
  fleece: { name: 'Fleece', w: 'fleece', r: 1, n: 1.2, size: 6, sheen: 0.7, stiff: 0.4, heavy: 0.9, cling: 0.4 },
  fur: { name: 'Faux fur', w: 'fur', r: 1, n: 2, size: 7, sheen: 1, stiff: 0.5, heavy: 1.3, cling: 0.4, fleck: 0.6 },
  sequin: { name: 'Sequins', w: 'sequin', r: 0.22, n: 1.8, size: 6, sheen: 0, metal: 0.85, stiff: 0.3, heavy: 1.8, cling: 0.5 },
  metallic: { name: 'Metallic lamé', w: 'satin', r: 0.3, n: 0.3, size: 2, sheen: 0, metal: 0.9, stiff: 0.25, heavy: 1.1, cling: 0.4, aniso: 0.3 },
  spandex: { name: 'Sports stretch', w: 'knit', r: 0.5, n: 0.15, size: 1.2, sheen: 0.3, stiff: 0.05, heavy: 0.9, cling: 1 },
  quilt: { name: 'Quilted', w: 'quilt', r: 0.6, n: 2.4, size: 16, sheen: 0.2, stiff: 0.8, heavy: 1, cling: 0.4 },
  pleat: { name: 'Pleated', w: 'pleat', r: 0.6, n: 1.8, size: 16, sheen: 0.4, stiff: 0.3, heavy: 0.9, cling: 0.35 },
  raincoat: { name: 'Raincoat shell', w: 'plain', r: 0.42, n: 0.15, size: 1.6, sheen: 0, coat: 0.4, stiff: 0.7, heavy: 0.7, cling: 0.35 },
  chiffon: { name: 'Chiffon', w: 'plain', r: 0.7, n: 0.2, size: 1.6, sheen: 0.4, stiff: 0.02, heavy: 0.45, cling: 0.25, sheer: 0.62 },
  organza: { name: 'Organza', w: 'plain', r: 0.35, n: 0.2, size: 1.6, sheen: 0.7, stiff: 0.6, heavy: 0.4, cling: 0.25, sheer: 0.55 },
  tulle: { name: 'Tulle', w: 'plain', r: 0.9, n: 0.3, size: 5, sheen: 0.2, stiff: 0.5, heavy: 0.3, cling: 0.2, sheer: 0.5 },
  lace: { name: 'Lace', w: 'lace', r: 0.85, n: 1.2, size: 12, sheen: 0.2, stiff: 0.25, heavy: 0.8, cling: 0.45, sheer: 0.9, holes: true }
};
const PRINT = {
  stripes: (u, v) => fr(v * 4) < 0.5 ? 1 : 0, pinstripe: u => fr(u * 8) < 0.07 ? 1 : 0,
  check: (u, v) => ((fr(u * 4) < 0.5) + (fr(v * 4) < 0.5)) / 2, tartan: (u, v) => { const t = x => { const k = fr(x * 2); return k < 0.3 ? 0.5 : k > 0.42 && k < 0.47 ? 1 : k > 0.8 && k < 0.84 ? 0.9 : 0; }; return (t(u) + t(v)) / 2; },
  dots: (u, v) => { const n = 5, j = Math.floor(v * n * 2); return Math.hypot(fr(u * n + (j & 1) * 0.5) - 0.5, (fr(v * n * 2) - 0.5) / 2) < 0.17 ? 1 : 0; },
  herringbone: (u, v) => fr(v * 16 + Math.abs(fr(u * 4) - 0.5) * 4) < 0.5 ? 0.9 : 0,
  houndstooth: (u, v) => { const x = fr(u * 6) * 4, y = fr(v * 6) * 4, a = x < 2, b = y < 2; return a && b ? 1 : !a && !b ? 0 : fr((x + y) / 2) < 0.5 ? 1 : 0; },
  floral: (u, v) => { let m = 0; for (let k = 0; k < 9; k++) { let x = u - hash(k, 1, 3), y = v - hash(k, 2, 3); x -= Math.round(x); y -= Math.round(y); const r = Math.hypot(x, y) / (0.075 + 0.05 * hash(k, 3, 3)), t = Math.atan2(y, x) + k; if (r < 0.62 + 0.36 * Math.cos(5 * t)) m = r < 0.2 ? 0.35 : 1; else if (r < 1.5 && Math.abs(Math.sin(t * 1.5 + k)) < 0.13 * (1.6 - r)) m = Math.max(m, 0.6); } return m; },
  paisley: (u, v) => { let m = 0; for (let k = 0; k < 6; k++) { let x = u - (k % 3 + (k > 2 ? 0.5 : 0)) / 3, y = v - (k > 2 ? 0.75 : 0.25); x -= Math.round(x); y -= Math.round(y); const b = x + y * y * 2.2 * (k > 2 ? -1 : 1), r = Math.hypot(b * 1.6, y) / (0.17 - y * 0.35 * (k > 2 ? -1 : 1)); if (r < 1) m = fr(r * 2.5) < 0.55 ? 1 : 0.25; } return m; },
  animal: (u, v) => { const c = cells(u, v, 9, 21), n = noise(u, v, 18, 22); return c > 0.12 + 0.2 * n && c < 0.36 + 0.2 * n ? 1 : c >= 0.36 + 0.2 * n ? 0.35 : 0; },
  marble: (u, v) => cl(0.5 + 0.9 * Math.sin(TAU * (u * 2 + noise(u, v, 4, 31) * 1.6 + 0.5 * noise(u, v, 8, 32)))), camo: (u, v) => { const n = noise(u, v, 5, 41) * 0.65 + noise(u, v, 11, 42) * 0.35; return n > 0.6 ? 1 : n > 0.48 ? 0.55 : n > 0.38 ? 0.25 : 0; }
};
export const PRINTS = { made: 'As designed', plain: 'Plain', stripes: 'Stripes', pinstripe: 'Pinstripe', check: 'Gingham check', tartan: 'Tartan', houndstooth: 'Houndstooth', herringbone: 'Herringbone', dots: 'Polka dots', floral: 'Floral', paisley: 'Paisley', animal: 'Animal print', marble: 'Marble', camo: 'Camouflage' };
const maps = new Map(), tex = (key, fn) => { if (maps.has(key)) return maps.get(key); const d = new Uint8Array(S * S * 4); for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) { d[i] = d[i + 1] = d[i + 2] = Math.round(255 * cl(fn((x + 0.5) / S, (y + 0.5) / S))); d[i + 3] = 255; } const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; maps.set(key, t); return t; };
/* o: {fabric, print, color, color2, shine -1..1, map (the garment's own picture), slit: {x,top}|null, inside} */
export function material(o) {
  const F = FABRICS[o.fabric], sh = o.shine || 0, own = (o.print === 'made' || o.lines) && o.map, col = new THREE.Color(o.color), m = new THREE.MeshPhysicalMaterial({ color: own ? (o.tint ? col : 0xffffff) : col, map: own ? o.map : null, side: THREE.DoubleSide, roughness: cl(F.r - sh * 0.45), metalness: F.metal || 0, sheen: F.sheen, sheenRoughness: 0.45, sheenColor: own ? new THREE.Color(0xffffff).multiplyScalar(0.25) : col.clone().lerp(new THREE.Color(0xffffff), 0.35), clearcoat: cl((F.coat || 0) + Math.max(0, sh) * 0.35), clearcoatRoughness: 0.18, alphaTest: own ? 0.4 : 0, anisotropy: F.aniso || 0 });
  if (F.sheer && !F.holes) { m.transparent = true; m.opacity = F.sheer; m.depthWrite = true; }
  if ((o.opacity ?? 1) < 0.995) { m.transparent = true; m.opacity *= o.opacity; m.depthWrite = true; }
  const u = { uW: { value: tex('w' + F.w, WEAVE[F.w]) }, uP: { value: PRINT[o.print] ? tex('p' + o.print, PRINT[o.print]) : null }, uC2: { value: new THREE.Color(o.color2 || '#ffffff') }, uK: { value: new THREE.Vector4(100 / F.size, F.n, 100 / 24, F.dark ?? 0.35) }, uSlit: { value: new THREE.Vector3(0, -9, 0) }, uFleck: { value: F.fleck || 0 }, uHem: { value: F.sheer || ['fur', 'sequin', 'fleece'].includes(o.fabric) ? 0 : ['knit', 'cable', 'rib'].includes(o.fabric) ? 0.03 : o.fabric === 'denim' || F.w === 'leather' ? 0.012 : 0.018 }, uCut: { value: o.cut || null }, uBand: { value: new THREE.Vector2(...(o.band || [-9, 9])) } };
  m.userData.u = u; m.defines = { ...(m.defines || {}), WEAR: 1 }; if (PRINT[o.print]) m.defines.PRINTED = 1; if (F.holes) m.defines.HOLES = 1; if (o.cut) m.defines.CUT = 1; if (o.fabric === 'sequin') m.defines.GLITTER = 1;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest;attribute vec3 restN;attribute vec3 fold;attribute float edge;varying float vEdge;varying vec3 vFold;varying vec3 vRest;varying vec3 vRestN;varying vec2 vCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=rest;vRestN=restN;vCut=uv;vFold=fold;vEdge=edge;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying float vEdge;uniform float uHem;varying vec3 vFold;varying vec3 vRest;varying vec3 vRestN;uniform sampler2D uW;uniform sampler2D uP;uniform vec3 uC2;uniform vec4 uK;uniform vec3 uSlit;uniform float uFleck;uniform vec2 uBand;uniform sampler2D uCut;varying vec2 vCut;
vec3 side3(){vec3 w=pow(abs(normalize(vRestN)),vec3(6.));w=max(w-.03,0.);return w/(w.x+w.y+w.z);}
float tri(sampler2D t,float k,vec3 w){return texture2D(t,vRest.zy*k).r*w.x+texture2D(t,vRest.xz*k).r*w.y+texture2D(t,vRest.xy*k).r*w.z;}
vec3 crease(vec3 N,vec3 P){vec2 f=vFold.xy;if(f.x+f.y<.02)return N;vec3 r=vRest;float w=sin(r.x*31.+r.y*19.)+sin(r.z*37.-r.y*23.),a=sin(r.y*235.+w*1.9+r.x*38.),b=sin((r.x+r.z)*215.+w*2.3+r.y*30.);float h=.0011*(f.x*(a+.4*sin(r.y*410.+w*3.))+f.y*(b+.4*sin((r.x-r.z)*390.+w*3.)));vec3 px=dFdx(P),py=dFdy(P),r1=cross(py,N),r2=cross(N,px);float d=dot(px,r1);if(abs(d)<1e-12)return N;vec3 q=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);float L=length(q)/abs(d);return normalize(N-q/abs(d)/(1.+.8*L));}
vec3 bumpBy(vec3 N,vec3 P,vec3 w,float k,float amt){vec2 e=vec2(1./512.,0.);vec3 dx=dFdx(vRest),dy=dFdy(vRest),px=dFdx(P),py=dFdy(P);
 vec3 g=vec3(0.);float h;
 if(w.x>0.){h=texture2D(uW,vRest.zy*k).r;g.z+=w.x*(texture2D(uW,vRest.zy*k+e.xy).r-h);g.y+=w.x*(texture2D(uW,vRest.zy*k+e.yx).r-h);}
 if(w.y>0.){h=texture2D(uW,vRest.xz*k).r;g.x+=w.y*(texture2D(uW,vRest.xz*k+e.xy).r-h);g.z+=w.y*(texture2D(uW,vRest.xz*k+e.yx).r-h);}
 if(w.z>0.){h=texture2D(uW,vRest.xy*k).r;g.x+=w.z*(texture2D(uW,vRest.xy*k+e.xy).r-h);g.y+=w.z*(texture2D(uW,vRest.xy*k+e.yx).r-h);}
 float hx=dot(g,dx),hy=dot(g,dy);vec3 r1=cross(py,N),r2=cross(N,px);float d=dot(px,r1);if(abs(d)<1e-12)return N;
 vec3 q=(hx*r1+hy*r2)*sign(d)/abs(d);float L=length(q)*amt*9.;return normalize(N-q*amt*9./(1.+.35*L));}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
if(uSlit.y>-1.&&vRest.z>0.&&vRest.y<uSlit.y&&abs(vRest.x-uSlit.x)<(uSlit.y-vRest.y)*uSlit.z)discard;
if(vRest.y<uBand.x||vRest.y>uBand.y)discard;

#ifdef CUT
if(vCut.y>1.002||texture2D(uCut,vCut).r<.5)discard;
#endif
vec3 sw=side3();float wv=tri(uW,uK.x,sw);
#ifdef PRINTED
diffuseColor.rgb=mix(diffuseColor.rgb,uC2,tri(uP,uK.z,sw));
#endif
#ifdef HOLES
if(wv<.3)discard;
#endif
#ifdef GLITTER
vec2 gq=(sw.z>.5?vRest.xy:sw.x>.5?vRest.zy:vRest.xz)*240.;gq.x+=.5*mod(floor(gq.y),2.);vec2 gi=floor(gq);float gr=fract(sin(dot(gi,vec2(12.9898,78.233)))*43758.5453);diffuseColor.rgb*=smoothstep(.55,.4,length(fract(gq)-.5))*.75+.25;
#endif
float far=smoothstep(.35,1.6,fwidth(vRest.x+vRest.y+vRest.z)*uK.x*24.);diffuseColor.rgb*=1.-uK.w*(1.-mix(wv,.62,far));diffuseColor.rgb*=1.+uFleck*(tri(uW,uK.x*.37,sw)-.5);
float cave=clamp(1.-max(0.,vFold.z)*.75-.22*max(vFold.x,vFold.y),.3,1.);diffuseColor.rgb*=cave*(1.+.06*max(0.,-vFold.z));
float st=0.;if(uHem>0.&&vEdge<.05){float px=max(fwidth(vEdge),1e-5),a=abs(vEdge-uHem);st=1.-smoothstep(.0005,.0005+px,a);float run=fract((abs(vRestN.x)>.7?vRest.z:vRest.x+vRest.y*step(.7,abs(vRestN.y)))*330.);st*=mix(step(.28,run),.7,smoothstep(.0008,.003,px));diffuseColor.rgb*=1.-.38*st;diffuseColor.rgb*=1.-.3*(1.-smoothstep(0.,.0025,vEdge));}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directSpecular*=cave;reflectedLight.indirectSpecular*=cave*cave;reflectedLight.indirectDiffuse*=cave;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=crease(normal,-vViewPosition);if(uHem>0.&&vEdge<.03){vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);float h=.0009*smoothstep(0.,.003,vEdge)*(1.-smoothstep(uHem-.0012,uHem+.0004,vEdge))-.0007*(1.-smoothstep(0.,.0018,abs(vEdge-uHem)));vec3 r1=cross(py,normal),r2=cross(normal,px);float d=dot(px,r1);if(abs(d)>1e-12){vec3 q=sign(d)*(dFdx(h)*r1+dFdy(h)*r2)/abs(d);normal=normalize(normal-q/(1.+.6*length(q)));}}normal=bumpBy(normal,-vViewPosition,sw,uK.x,uK.y*.0045);\n#ifdef GLITTER\nnormal=normalize(normal+(vec3(gr,fract(gr*17.3),fract(gr*91.7))-.5)*.75);\n#endif'); };
  m.customProgramCacheKey = () => 'wear' + (PRINT[o.print] ? 'p' : '') + (F.holes ? 'h' : '') + (o.cut ? 'c' : '') + (o.fabric === 'sequin' ? 'g' : '');
  if (o.slit) u.uSlit.value.set(o.slit.x, o.slit.top, 0.13);
  return m;
}
