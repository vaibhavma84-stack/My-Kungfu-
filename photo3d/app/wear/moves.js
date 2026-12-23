/* How the model stands and walks: designed joint by joint, not motion capture. Everything is
   said in the figure's own space (metres, y up, facing +z, her left is +x) as turns away from
   the rest pose, then written out as ordinary three.js clips. */
import * as THREE from './lib/three.module.min.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), D2R = Math.PI / 180, TAU = Math.PI * 2;
const turn = (yaw, pitch, roll) => Q().setFromEuler(new THREE.Euler(pitch * D2R, yaw * D2R, roll * D2R, 'YXZ'));   // + yaw to her left, + pitch bends forward, + roll lifts her left side
const frame = (d, p) => { const x = d.clone().normalize(), z = p.clone().addScaledVector(x, -p.dot(x)).normalize(), y = z.clone().cross(x); return new THREE.Matrix4().makeBasis(x, y, z); };
const from = (d0, p0, d1, p1) => Q().setFromRotationMatrix(frame(d1, p1).multiply(frame(d0, p0).transpose()));
const ease = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
export class Moves {
  constructor(sk, names, bindMatrix, man) {
    this.names = names; this.man = man; const inv = bindMatrix.clone().invert(); this.at = {}; this.q0 = {}; this.up = {}; this.bones = sk.bones;
    sk.bones.forEach((b, i) => { const m = inv.clone().multiply(sk.boneInverses[i].clone().invert()), p = V(), q = Q(), s = V(); m.decompose(p, q, s); this.at[names[i]] = p; this.q0[names[i]] = q; this.up[names[i]] = b.parent && names.includes(b.parent.name) ? b.parent.name : null; });
    this.clips = {}; const P = man ? { idle: this.manly } : { idle: this.stand, hip: this.hip, clasp: this.clasp, side: this.side }; for (const [k, f] of Object.entries(P)) this.clips[k] = this.write(k, 6, 60, f); this.clips.walk = this.write('walk', man ? 1.08 : 1.12, 36, this.walk);
  }
  clip(k) { return this.clips[k]; }
  dir(a, b) { return this.at[b].clone().sub(this.at[a]); }
  /* two bones from a to a wanted end, bending towards pole: directions of both */
  reach(A, end, l1, l2, pole) { const d = end.clone().sub(A), L = Math.min((l1 + l2) * 0.998, Math.max(Math.abs(l1 - l2) * 1.05, d.length())); d.normalize(); const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), s = Math.sqrt(Math.max(0, 1 - c * c)), k = d.clone().multiplyScalar(c * l1).addScaledVector(p, s * l1); return [k.clone().normalize(), d.multiplyScalar(L).sub(k).normalize()]; }
  /* the whole body for one moment. o: hips {x,y,z,yaw,pitch,roll}, chest and head {yaw,pitch,roll}, L/R foot {x,z,lift,yaw,pitch}, L/R arm */
  pose(o) {
    const D = {}, W = {}, at = this.at, h = o.hips, c = o.chest, H = turn(h.yaw || 0, h.pitch || 0, h.roll || 0), C = turn(c.yaw || 0, c.pitch || 0, c.roll || 0); D.Hips = H; D.Spine = H.clone().slerp(C, 0.3); D.Spine1 = H.clone().slerp(C, 0.65); D.Spine2 = C; const E = turn(o.head.yaw || 0, o.head.pitch || 0, o.head.roll || 0); D.Neck = C.clone().slerp(E, 0.5); D.Head = E;
    W.Hips = at.Hips.clone().add(V(h.x || 0, h.y || 0, h.z || 0)); const place = n => { if (W[n]) return W[n]; const p = this.up[n]; return W[n] = place(p).clone().add(at[n].clone().sub(at[p]).applyQuaternion(D[p] || (D[p] = this.of(D, p)))); };
    for (const [S, x] of [['Left', 1], ['Right', -1]]) {
      const f = o[S[0] + 'f'], T = S + 'UpLeg', K = S + 'Leg', A = S + 'Foot', foot = turn(f.yaw || 0, 0, 0).multiply(turn(0, f.pitch || 0, 0)), ball = V(0, -0.085, 0.085), sole = V(f.x, at[A].y + (f.lift || 0), f.z).add(ball.clone().applyQuaternion(turn(f.yaw || 0, 0, 0))), end = sole.sub(ball.applyQuaternion(foot)), knee = V(Math.sin((f.yaw || 0) * D2R) * 0.7 + (f.in || 0) * -x, 0, 1);
      const [u, v] = this.reach(place(T), end, this.dir(T, K).length(), this.dir(K, A).length(), knee); D[T] = from(this.dir(T, K), V(0, 0, 1), u, knee); D[K] = from(this.dir(K, A), V(0, 0, 1), v, knee); D[A] = foot; D[S + 'ToeBase'] = turn(f.yaw || 0, Math.min(0, f.pitch || 0), 0);
      const a = o[S[0] + 'a'], G = S + 'Shoulder', U = S + 'Arm', R = S + 'ForeArm', N = S + 'Hand', idx = this.dir(S + 'HandPinky1', S + 'HandIndex1'); D[G] = C.clone().multiply(turn(-3 * x, 0, (a.shrug || -4) * x)); let u2, v2; if (a.to) [u2, v2] = this.reach(place(U), V(a.to[0] * x, a.to[1], a.to[2]), this.dir(U, R).length(), this.dir(R, N).length(), V(a.pole[0] * x, a.pole[1], a.pole[2])); else { u2 = V(a.up[0] * x, a.up[1], a.up[2]); v2 = V(a.low[0] * x, a.low[1], a.low[2]); }
      const thumb = V((a.thumb ? a.thumb[0] : 0.12) * x * (a.thumb ? 1 : -1), a.thumb ? a.thumb[1] : 0, a.thumb ? a.thumb[2] : 1); D[U] = from(this.dir(U, R), V(0, 0, 1), u2, a.hinge ? V(a.hinge[0] * x, a.hinge[1], a.hinge[2]) : V(0, 0, 1)); const hd = a.hand ? V(a.hand[0] * x, a.hand[1], a.hand[2]) : v2.clone().add(V(-0.12 * x, 0, -0.1)); D[N] = from(this.dir(N, S + 'HandMiddle1'), idx, hd, thumb); const fl = from(this.dir(R, N), idx, v2, thumb); D[R] = fl;
      const axis = this.dir(N, S + 'HandMiddle1').normalize().cross(this.dir(N, S + 'HandMiddle1').cross(idx).normalize()).normalize().multiplyScalar(x); for (const [F, k] of [['Index', 0.7], ['Middle', 1], ['Ring', 1.2], ['Pinky', 1.35]]) { let t = 0; for (const [j, b] of [[1, 9], [2, 17], [3, 11]]) { t += b * k * (a.curl ?? 1) * D2R; D[S + 'Hand' + F + j] = D[N].clone().multiply(Q().setFromAxisAngle(axis, t)); } }
    }
    return { D, hips: W.Hips };
  }
  of(D, n) { while (n && !D[n]) n = this.up[n]; return n ? D[n] : Q(); }
  write(name, secs, n, f) {
    const T = Float32Array.from({ length: n + 1 }, (_, i) => i / n * secs), hips = [], rot = {}, use = this.names.filter(k => !/Eye|Jaw|_End|4$|Weapon/.test(k)); use.forEach(k => { rot[k] = []; }); const last = {};
    for (let i = 0; i <= n; i++) { const { D, hips: p } = this.pose(f.call(this, i / n % 1)); hips.push(p.x, p.y, p.z); for (const k of use) { const w = this.of(D, k).clone().multiply(this.q0[k]), u = this.up[k], q = u ? this.of(D, u).clone().multiply(this.q0[u]).invert().multiply(w) : w; if (last[k] && last[k].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); last[k] = q; rot[k].push(q.x, q.y, q.z, q.w); } }
    return new THREE.AnimationClip(name, secs, [new THREE.VectorKeyframeTrack('Hips.position', T, hips), ...use.map(k => new THREE.QuaternionKeyframeTrack(k + '.quaternion', T, rot[k]))]);
  }
  /* standing: weight on one leg, the other knee soft; breathing and a slow shift keep her alive */
  life(t) { return { sway: Math.sin(t * TAU), breath: Math.sin(t * TAU * 2), look: Math.sin(t * TAU + 1) }; }
  hang(k = 0) { return { up: [0.27, -1, -0.04 + k], low: [0.06, -1, 0.2 + k], curl: 1 }; }
  stand(t) { const { sway: s, breath: b, look: l } = this.life(t); return { hips: { x: -0.038 + 0.005 * s, y: -0.012, z: 0, yaw: 9, pitch: 0, roll: -5 + 0.5 * s }, chest: { yaw: -3 + 0.8 * s, pitch: -2.5 - 0.6 * b, roll: 3 }, head: { yaw: 3 + 4 * l, pitch: -1, roll: -2.5 + 0.8 * s }, Lf: { x: 0.085, z: 0.15, yaw: 20, in: 0.25 }, Rf: { x: -0.05, z: -0.02, yaw: -10 }, La: this.hang(0.03 + 0.008 * s), Ra: this.hang(-0.02 - 0.008 * s) }; }
  hip(t) { const o = this.stand(t); o.hips.x -= 0.012; o.hips.roll = -7; o.chest.roll = 4; o.head.yaw += 5; o.Ra = { to: [0.205 - o.hips.x * 0.6, 1.0 + this.at.Hips.y - 0.902, 0.035], pole: [1, -0.1, -0.55], hinge: [0.3, 0.1, 1], hand: [-0.45, -0.45, 0.8], thumb: [-0.1, 1, 0.3], curl: 1.7, shrug: -1 }; return o; }
  clasp(t) { const { sway: s, breath: b, look: l } = this.life(t), y = this.at.Hips.y - 0.902, A = k => ({ to: [0.055, 0.905 + y + k * 0.012, 0.2 + k * 0.022], pole: [0.75, -0.2, -0.6], hand: [-0.75, -0.6, 0.25], thumb: [0.05, 0.65, 0.75], curl: 1.2 }); return { hips: { x: -0.018 + 0.004 * s, y: -0.01, yaw: 5, roll: -3 }, chest: { yaw: 0, pitch: -2 - 0.6 * b, roll: 1.5 }, head: { yaw: 2 + 4 * l, pitch: 0, roll: -2 }, Lf: { x: 0.05, z: 0.09, yaw: 14, in: 0.2 }, Rf: { x: -0.05, z: -0.02, yaw: -8 }, La: A(0), Ra: A(1) }; }
  side(t) { const { sway: s, breath: b, look: l } = this.life(t); return { hips: { x: 0, y: -0.014, yaw: 42, roll: -4 + 0.4 * s }, chest: { yaw: 27 + s, pitch: -3 - 0.6 * b, roll: 2.5 }, head: { yaw: 4 + 3 * l, pitch: -1, roll: -3 }, Lf: { x: 0.12, z: 0.1, yaw: 40, in: 0.2 }, Rf: { x: -0.045, z: -0.035, yaw: 24 }, La: this.hang(0.05), Ra: this.hang(-0.05) }; }
  manly(t) { const { sway: s, breath: b, look: l } = this.life(t); return { hips: { x: -0.012 + 0.004 * s, y: -0.008, yaw: 3, roll: -1.5 }, chest: { yaw: 0, pitch: -1.5 - 0.6 * b, roll: 0.8 }, head: { yaw: 4 * l, pitch: 0, roll: 0 }, Lf: { x: 0.13, z: 0.05, yaw: 16 }, Rf: { x: -0.11, z: -0.02, yaw: -12 }, La: { up: [0.2, -1, -0.02], low: [0.04, -1, 0.2], curl: 1.4 }, Ra: { up: [0.2, -1, -0.02], low: [0.04, -1, 0.2], curl: 1.4 } }; }
  /* a runway walk: one foot nearly in front of the other, hips leading, shoulders calm, arms loose and close */
  walk(t) {
    const man = this.man, half = man ? 0.31 : 0.33, st = 0.6, foot = (p, x) => { p = ((p % 1) + 1) % 1; const X = (man ? 0.075 : 0.022) * x; if (p < st) { const k = p / st, off = Math.max(0, (k - 0.62) / 0.38), land = Math.max(0, 1 - k / 0.16); return { x: X, z: half - 2 * half * k, lift: 0, pitch: 38 * off * off - 7 * land, yaw: 5 * x }; } const k = (p - st) / (1 - st), v = -2 * half / st * (1 - st), k2 = k * k, k3 = k2 * k; return { x: X + (man ? 0.01 : 0.03) * x * Math.sin(Math.PI * k), z: (2 * k3 - 3 * k2 + 1) * -half + (k3 - 2 * k2 + k) * v + (3 * k2 - 2 * k3) * half + (k3 - k2) * v, lift: 0.05 * Math.sin(Math.PI * k) ** 1.3, pitch: k < 0.7 ? 38 * (1 - ease(k / 0.7)) : -7 * ease((k - 0.7) / 0.3), yaw: 5 * x }; };
    const L = foot(t, 1), R = foot(t + 0.5, -1), g = Math.cos(t * TAU), s = Math.sin((t - 0.05) * TAU), bob = Math.cos(t * TAU * 2 - 0.3), A = m => man ? 1 : m;   // g: her left foot in front; s: weight on her left
    const arm = k => ({ up: [man ? 0.2 : 0.24, -1, 0.02 + k * (man ? 0.36 : 0.27)], low: [0.05, -1, 0.17 + k * (man ? 0.42 : 0.3) + Math.max(0, k) * 0.12], curl: man ? 1.4 : 1 });
    return { hips: { x: 0.022 * s * A(1.35), y: -0.03 - 0.011 * bob, yaw: -(man ? 4 : 8) * g, pitch: 0, roll: (man ? 2 : 5.5) * s }, chest: { yaw: (man ? 4 : 5) * g, pitch: -2.5, roll: -(man ? 0.5 : 2) * s }, head: { yaw: 0.8 * g, pitch: -1, roll: 0 }, Lf: { ...L, in: man ? 0 : 0.08 }, Rf: { ...R, in: man ? 0 : 0.08 }, La: arm(-g), Ra: arm(g) };
  }
}
