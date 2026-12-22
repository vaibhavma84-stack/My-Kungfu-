'use strict';
const APP_BUILD = 'v1', $ = i => document.getElementById(i), N = Scene3D.N;
let list = [], cur = null, stage = null, xr = null, look = [0, 0], drag = null, turn = 0;

/* ---------- photos stay in this browser's own storage ---------- */
const db = new Promise((ok, no) => { const r = indexedDB.open('photo3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (m, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction('photos', m), r = f(t.objectStore('photos')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage is full')); }); };
const put = p => tx('readwrite', s => s.put(p));

/* ---------- depth ---------- */
let worker = null, wait = new Map(), wid = 0;
const GPU_LIMIT = 60000;                     // a stuck graphics driver never answers, so stop asking
function dropWorker(why) { if (worker) worker.terminate(); worker = null; const w = [...wait.values()]; wait.clear(); w.forEach(j => j[1](new Error(why))); }
function ask(px) {
  if (!worker) { worker = new Worker('depth-worker.js', { type: 'module' }); worker.onmessage = e => { if (e.data.cpu) return clearTimeout(gpuTimer); const j = wait.get(e.data.id); wait.delete(e.data.id); if (!j) return; e.data.err ? j[1](new Error(e.data.err)) : j[0](e.data); }; worker.onerror = e => dropWorker(e.message || 'The depth model stopped, probably out of memory.'); }
  return new Promise((ok, no) => { const id = ++wid; wait.set(id, [ok, no]); worker.postMessage({ id, px, cpu: localStorage.cpu === APP_BUILD }); });
}
let gpuTimer = 0, line = Promise.resolve();                // one photo at a time
function depthOf(px) {
  const job = line.then(async () => { if (localStorage.cpu === APP_BUILD) return ask(px); let late = false; gpuTimer = setTimeout(() => { late = true; dropWorker('The graphics chip did not answer'); }, window.gpuLimit || GPU_LIMIT); try { return await ask(px); } catch (e) { if (!late) throw e; localStorage.cpu = APP_BUILD; return ask(px); } finally { clearTimeout(gpuTimer); } });
  line = job.catch(() => 0); return job;
}
const shrink = (im, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); return c; };
const fit = (im, max) => { const s = Math.min(1, max / Math.max(im.width, im.height)); return shrink(im, Math.round(im.width * s), Math.round(im.height * s)); };
const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;

async function addFiles(files) {
  let bad = 0; navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => 0); $('add').disabled = true;
  for (const [i, f] of [...files].entries()) { $('hnote').textContent = 'Adding ' + (i + 1) + ' of ' + files.length + '…'; try { const im = await createImageBitmap(f), c = fit(im, 3072); im.close(); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.93)); await put({ id: Date.now() + i / 1000, blob, thumb: fit(c, 360).toDataURL('image/jpeg', 0.8), depth: null }); } catch (e) { console.warn(e); bad++; } }
  $('add').disabled = false; await home(); if (bad) $('hnote').textContent = bad + ' file(s) could not be added. JPEG, PNG and WebP work; iPhone HEIC photos need converting to JPEG first.';
}
$('add').onclick = () => $('file').click(); $('file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); };

async function home() {
  cur = null; $('home').hidden = false; $('one').hidden = true; list = (await tx('readonly', s => s.getAll())).sort((a, b) => b.id - a.id); const G = $('grid'); G.textContent = ''; $('hnote').textContent = list.length ? '' : 'No photos yet.';
  list.forEach((p, i) => { const b = document.createElement('button'), im = new Image(); im.src = p.thumb; im.alt = 'Photo ' + (i + 1); b.append(im); b.onclick = () => open(p); G.append(b); });
}
$('back').onclick = home;
const note = t => $('note').textContent = t;
let opening = 0;
async function open(p) {
  const me = ++opening; cur = p; $('home').hidden = true; $('one').hidden = false; $('vr').disabled = $('ar').disabled = $('sbs').disabled = true;
  try {
    makeStage(); const im = await createImageBitmap(p.blob), photo = fit(im, Math.min(3072, stage.gl.getParameter(stage.gl.MAX_TEXTURE_SIZE))), small = pixels(shrink(im, N, N)); im.close();
    if (!p.depth) { note('Working out the depth…' + (worker ? '' : ' The first photo takes longest.')); sayVR('Working out the depth…'); const t = performance.now(), r = await depthOf(small.slice()); p.depth = r.d; p.how = r.how; console.log('depth by ' + r.how + ' in ' + Math.round(performance.now() - t) + ' ms'); await put(p).catch(() => 0); }
    if (me !== opening) return; stage.set(photo, Scene3D.prepare(p.depth, small)); sayVR(''); note(navigator.xr ? 'Drag the picture to look around it.' : 'Drag the picture to look around it. For real 3D, open this page in the Quest browser.'); $('sbs').disabled = false; $('vr').disabled = !can.vr; $('ar').disabled = !can.ar; paint();
  } catch (e) { console.error(e); if (me === opening) { note('Could not make this one 3D: ' + e.message); sayVR('This photo could not be made 3D'); } }
}
function step(k) { if (!cur || !list.length) return; const i = list.indexOf(cur); open(list[(i + k + list.length) % list.length]); }
$('next').onclick = () => step(1); $('prev').onclick = () => step(-1);
$('del').onclick = async () => { if (!confirm('Remove this photo from Photo3D? The original is not touched.')) return; await tx('readwrite', s => s.delete(cur.id)); home(); };

/* ---------- preview on the page ---------- */
function makeStage() {
  if (stage) return; const c = $('stage'), gl = c.getContext('webgl2', { antialias: true, xrCompatible: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('this browser has no WebGL 2');
  stage = new Stage(gl); stage.strength = +(localStorage.strength || 1); stage.size = +(localStorage.size || 1); $('str').value = stage.strength; $('siz').value = stage.size; new ResizeObserver(() => paint()).observe(c);
  c.onpointerdown = e => { drag = [e.clientX - look[0], e.clientY - look[1]]; c.setPointerCapture(e.pointerId); }; c.onpointermove = e => { if (drag) { look = [e.clientX - drag[0], e.clientY - drag[1]]; paint(); } }; c.onpointerup = c.onpointercancel = () => { drag = null; const back = () => { if (drag) return; look = look.map(v => v * 0.86); paint(); if (Math.hypot(...look) > 0.5) requestAnimationFrame(back); }; back(); };
}
function paint() {
  if (xr || !stage || !stage.ready) return; const c = stage.gl.canvas, d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!w) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = stage.gl, lim = v => Math.max(-0.12, Math.min(0.12, v)); g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, w, h); g.clearColor(0.047, 0.035, 0.043, 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); const s = stage.size; stage.size = 1; stage.hint = false; stage.flat(lim(-look[0] / 1800), lim(look[1] / 1800), w, h); stage.size = s;
}
$('str').oninput = e => { stage.strength = localStorage.strength = +e.target.value; paint(); }; $('siz').oninput = e => { stage.size = localStorage.size = +e.target.value; };

/* Left eye on the left, right eye on the right: other 3D viewers understand this. */
function pair() {
  const g = stage.gl, a = stage.aspect, H = a > 1 ? Math.round(2048 / a) : 2048, W = Math.round(H * a), c = g.canvas, old = [c.width, c.height], out = document.createElement('canvas'), o = out.getContext('2d'); out.width = W * 2; out.height = H; c.width = W; c.height = H; stage.hint = false; const s = stage.size; stage.size = 1;
  [-0.032, 0.032].forEach((e, i) => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, W, H); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); stage.flat(e, 0, W, H); o.drawImage(c, i * W, 0); }); stage.size = s; [c.width, c.height] = old; paint(); return out;
}
$('sbs').onclick = () => pair().toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'photo3d-' + Math.round(cur.id) + '_LR_SBS.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }, 'image/jpeg', 0.93);

/* ---------- inside the headset ---------- */
const can = { vr: false, ar: false };
if (navigator.xr) for (const [k, m] of [['vr', 'immersive-vr'], ['ar', 'immersive-ar']]) navigator.xr.isSessionSupported(m).then(y => { can[k] = y; if (stage && stage.ready) $(k).disabled = !y; }).catch(() => 0);
function sayVR(t) {
  if (!stage) return; stage.hint = !!t && !!xr; if (!t) return; const c = document.createElement('canvas'); c.width = 1200; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#171316e6'; g.beginPath(); g.roundRect(20, 40, 1160, 160, 60); g.fill(); g.fillStyle = '#f6eff2'; g.font = '600 50px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 600, 122, 1100);
  const l = stage.gl; l.pixelStorei(l.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); stage.image(2, c, false); l.pixelStorei(l.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}
async function enter(mode) {
  if (xr || !stage.ready) return; let s;
  try { s = await navigator.xr.requestSession(mode, { requiredFeatures: ['local'], optionalFeatures: ['hand-tracking'] }); } catch (e) { return note('The headset would not start 3D: ' + e.message); }
  try { const g = stage.gl; await g.makeXRCompatible(); s.updateRenderState({ baseLayer: new XRWebGLLayer(s, g), depthNear: 0.05, depthFar: 60 }); const space = await s.requestReferenceSpace('local'); xr = { s, space, home: null, mode, held: {} }; }
  catch (e) { xr = null; s.end().catch(() => 0); return note('The headset would not start 3D: ' + e.message); }
  s.addEventListener('end', () => { xr = null; stage.hint = false; localStorage.size = stage.size; $('siz').value = stage.size; paint(); note('Drag the picture to look around it.'); });
  s.addEventListener('select', e => step(e.inputSource.handedness === 'left' ? -1 : 1)); space0(); sayVR('Trigger or pinch: next photo.  B or Y: leave'); const h = ++turn; setTimeout(() => { if (h === turn && stage.hint) stage.hint = false; }, 6000); s.requestAnimationFrame(frame);
}
function space0() { if (xr) xr.home = null; }
$('vr').onclick = () => enter('immersive-vr'); $('ar').onclick = () => enter('immersive-ar');
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
let lastT = 0;
function frame(t, f) {
  if (!xr) return; const { s, space } = xr; s.requestAnimationFrame(frame); const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t; pads(s, dt); if (!xr) return;
  const g = stage.gl, layer = s.renderState.baseLayer, pose = f.getViewerPose(space); g.bindFramebuffer(g.FRAMEBUFFER, layer.framebuffer); g.clearColor(0, 0, 0, xr.mode === 'immersive-ar' ? 0 : 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); if (!pose) return;
  if (!xr.home) { const m = pose.transform.matrix, yaw = Math.atan2(m[8], m[10]), c = Math.cos(yaw), n = Math.sin(yaw); xr.home = new Float32Array([c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, m[12], m[13], m[14], 1]); }   // in front of the eyes, upright
  for (const v of pose.views) { const p = layer.getViewport(v); g.viewport(p.x, p.y, p.width, p.height); stage.draw(v.projectionMatrix, mul(v.transform.inverse.matrix, xr.home)); }
}
function pads(s, dt) {
  for (const i of s.inputSources) { const p = i.gamepad; if (!p || i.hand) continue; const h = xr.held[i.handedness] = xr.held[i.handedness] || {}, x = p.axes[2] || 0, y = p.axes[3] || 0, edge = (k, on) => { const was = h[k]; h[k] = on; return on && !was; };
    if (edge('r', x > 0.7)) step(1); if (edge('l', x < -0.7)) step(-1); if (Math.abs(y) > 0.3 && Math.abs(x) < 0.5) stage.size = Math.max(0.5, Math.min(1.7, stage.size - y * dt * 0.6));
    if (edge('c', !!(p.buttons[3] && p.buttons[3].pressed))) space0(); if (edge('b', !!(p.buttons[5] && p.buttons[5].pressed))) s.end(); }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(async () => { await navigator.serviceWorker.ready; document.documentElement.dataset.offline = 'ready'; if (!list.length) $('hnote').textContent = 'No photos yet. Ready to work without internet.'; }).catch(e => console.warn('Offline copy not kept: ' + e.message));
home().catch(e => $('hnote').textContent = 'Storage is not available here (private window?): ' + e.message);
