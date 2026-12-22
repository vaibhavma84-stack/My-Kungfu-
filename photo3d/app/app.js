'use strict';
const APP_BUILD = 'v4', $ = i => document.getElementById(i), N = Scene3D.N;
const canvas = $('stage'); let model = null, solid = null; const page = id => ['home', 'one', 'set', 'solid'].forEach(i => $(i).hidden = i !== id);
let list = [], cur = null, stage = null, xr = null, look = [0, 0], drag = null, turn = 0;

/* ---------- photos stay in this browser's own storage ---------- */
const db = new Promise((ok, no) => { const r = indexedDB.open('photo3d', 2); r.onupgradeneeded = e => { if (e.oldVersion < 1) r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('models', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (m, f, w = 'photos') => { const d = await db; return new Promise((ok, no) => { const t = d.transaction(w, m), r = f(t.objectStore(w)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage is full')); }); };
/* the locker and the backup are shared with the wardrobe */
const shared = Promise.all([import('./wear/store.js'), import('./wear/ui.js')]), putIn = async (w, r) => (await shared)[0].put(w, r), put = p => putIn('photos', p);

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
  cur = null; model = null; page('home'); const [ST] = await shared, M = await ST.all('models'), P = await ST.all('photos'), hid = M.hidden + P.hidden; list = P.sort((a, b) => b.id - a.id); $('lock').textContent = ST.locker.open ? 'Locker: open' : 'Locker'; const G = $('grid'); G.textContent = ''; for (const m of M.sort((a, b) => b.id - a.id)) { const b = document.createElement('button'), im = new Image(), t = document.createElement('span'); im.src = m.thumb; im.alt = '3D model of ' + m.total + ' photos'; t.className = 'tag'; t.textContent = (m.locked ? '🔒 ' : '') + (m.pos ? '3D model' : 'Not built'); b.append(im, t); b.onclick = () => m.pos ? openModel(m) : setUp(m); G.append(b); } $('hnote').textContent = [list.length || M.length || hid ? '' : 'No photos yet.', hid && hid + (hid === 1 ? ' thing is' : ' things are') + ' in the locker.'].filter(Boolean).join(' ');
  list.forEach((p, i) => { const b = document.createElement('button'), im = new Image(); im.src = p.thumb; im.alt = 'Photo ' + (i + 1); b.append(im); if (p.locked) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = '🔒'; b.append(t); } b.onclick = () => open(p); G.append(b); });
}
$('back').onclick = home;
$('lock').onclick = async () => { await (await shared)[1].lockerMenu(); home(); }; addEventListener('locker', () => { if (!$('home').hidden || (cur && cur.locked) || (model && model.locked)) { if (xr) xr.s.end(); home(); } });
const lockIt = async (w, r, b) => { const [ST, UI] = await shared; if (!r.locked && !await UI.openLocker()) return; await ST.setLocked(w, r, !r.locked); b.textContent = r.locked ? 'Unlock' : 'Lock'; }; $('plock').onclick = () => cur && lockIt('photos', cur, $('plock')); $('mlock').onclick = () => model && lockIt('models', model, $('mlock'));
$('more').onclick = () => { const s = $('safe'); s.hidden = !s.hidden; $('more').ariaExpanded = String(!s.hidden); };
$('bsave').onclick = async () => { $('bsave').disabled = true; try { const [ST] = await shared, { file, n } = await ST.backup(i => { $('hnote').textContent = 'Packing ' + i + '…'; }), d = new Date(), z = v => String(v).padStart(2, '0'); ST.give(file, `Photo3D-backup-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.p3d`); $('hnote').textContent = `Backup of ${n} things (${Math.max(1, Math.round(file.size / 1e6))} MB) saved to Downloads. Copy it off the headset to be safe. Anything not locked can be seen by whoever has the file.`; } catch (e) { $('hnote').textContent = 'Could not make the backup: ' + e.message; } $('bsave').disabled = false; };
$('bload').onclick = () => $('bfile').click(); $('bfile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('bload').disabled = true; let t; try { const n = await (await shared)[0].restore(f, i => { $('hnote').textContent = 'Bringing back ' + i + '…'; }); t = n + (n === 1 ? ' thing is' : ' things are') + ' back. Nothing already here was removed.'; } catch (x) { t = 'Could not use that file: ' + x.message; } $('bload').disabled = false; await home(); $('hnote').textContent = t; };
const note = t => $('note').textContent = t;
let opening = 0;
async function open(p) {
  const me = ++opening; cur = p; $('plock').textContent = p.locked ? 'Unlock' : 'Lock'; page('one'); $('one').insertBefore($('stage'), $('note')); $('vr').disabled = $('ar').disabled = $('sbs').disabled = true;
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
  if (stage) return; const c = canvas, gl = c.getContext('webgl2', { antialias: true, xrCompatible: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('this browser has no WebGL 2');
  stage = new Stage(gl); stage.strength = +(localStorage.strength || 1); stage.size = +(localStorage.size || 1); $('str').value = stage.strength; $('siz').value = stage.size; new ResizeObserver(() => paint()).observe(c);
  c.onpointerdown = e => { drag = [e.clientX - look[0], e.clientY - look[1]]; c.setPointerCapture(e.pointerId); }; c.onpointermove = e => { if (drag && model) { solid.yaw += (e.movementX || 0) * 0.008; solid.pitch = Math.max(-0.3, Math.min(1.5, solid.pitch + (e.movementY || 0) * 0.006)); return paint(); } if (drag) { look = [e.clientX - drag[0], e.clientY - drag[1]]; paint(); } }; c.onwheel = e => { if (model) { e.preventDefault(); solid.zoom = Math.max(0.5, Math.min(5, solid.zoom * Math.exp(-e.deltaY * 0.001))); paint(); } }; c.onpointerup = c.onpointercancel = () => { drag = null; if (model) return; const back = () => { if (drag) return; look = look.map(v => v * 0.86); paint(); if (Math.hypot(...look) > 0.5) requestAnimationFrame(back); }; back(); };
}
function paint() {
  if (xr || !stage || !(model || stage.ready)) return; const c = stage.gl.canvas, d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!w) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = stage.gl, lim = v => Math.max(-0.12, Math.min(0.12, v)); g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, w, h); g.clearColor(0.047, 0.035, 0.043, 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); if (model) return solid.flat(w, h); const s = stage.size; stage.size = 1; stage.hint = false; stage.flat(lim(-look[0] / 1800), lim(look[1] / 1800), w, h); stage.size = s;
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
if (navigator.xr) for (const [k, m] of [['vr', 'immersive-vr'], ['ar', 'immersive-ar']]) navigator.xr.isSessionSupported(m).then(y => { can[k] = y; if (stage && stage.ready) $(k).disabled = !y; $('m' + k).disabled = !y; }).catch(() => 0);
function sayVR(t) {
  if (!stage) return; stage.hint = !!t && !!xr; if (!t) return; const c = document.createElement('canvas'); c.width = 1200; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#171316e6'; g.beginPath(); g.roundRect(20, 40, 1160, 160, 60); g.fill(); g.fillStyle = '#f6eff2'; g.font = '600 50px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 600, 122, 1100);
  const l = stage.gl; l.pixelStorei(l.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); stage.image(2, c, false); l.pixelStorei(l.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}
async function enter(mode) {
  if (xr || !(model || stage.ready)) return; const say = model ? t => $('mnote').textContent = t : note; let s;
  try { s = await navigator.xr.requestSession(mode, { requiredFeatures: ['local'], optionalFeatures: ['hand-tracking', 'local-floor'] }); } catch (e) { return say('The headset would not start 3D: ' + e.message); }
  try { const g = stage.gl; await g.makeXRCompatible(); s.updateRenderState({ baseLayer: new XRWebGLLayer(s, g), depthNear: 0.05, depthFar: 60 }); const space = await s.requestReferenceSpace('local'); const floor = model ? await s.requestReferenceSpace('local-floor').catch(() => null) : null; xr = { s, space: floor || space, floor: !!floor, home: null, mode, held: {} }; }
  catch (e) { xr = null; s.end().catch(() => 0); return say('The headset would not start 3D: ' + e.message); }
  s.addEventListener('end', () => { xr = null; stage.hint = false; localStorage.size = stage.size; $('siz').value = stage.size; if (model) keepLook(); else note('Drag the picture to look around it.'); paint(); });
  s.addEventListener('select', e => model || step(e.inputSource.handedness === 'left' ? -1 : 1)); space0(); sayVR(model ? 'Walk around, or turn it with the stick.  B or Y: leave' : 'Trigger or pinch: next photo.  B or Y: leave'); const h = ++turn; setTimeout(() => { if (h === turn && stage.hint) stage.hint = false; }, 6000); s.requestAnimationFrame(frame);
}
function space0() { if (xr) xr.home = null; }
$('vr').onclick = () => enter('immersive-vr'); $('ar').onclick = () => enter('immersive-ar');
let lastT = 0;
function frame(t, f) {
  if (!xr) return; const { s, space } = xr; s.requestAnimationFrame(frame); const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t; pads(s, dt); if (!xr) return;
  const g = stage.gl, layer = s.renderState.baseLayer, pose = f.getViewerPose(space); g.bindFramebuffer(g.FRAMEBUFFER, layer.framebuffer); g.clearColor(0, 0, 0, xr.mode === 'immersive-ar' ? 0 : 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); if (!pose) return;
  if (!xr.home) { const m = pose.transform.matrix, yaw = Math.atan2(m[8], m[10]), c = Math.cos(yaw), n = Math.sin(yaw); xr.home = new Float32Array([c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, m[12], m[13], m[14], 1]); if (model) xr.at = new Float32Array(xr.home), xr.at[13] = xr.floor ? 0 : m[13] - 1.6; }   // in front of the eyes, upright
  for (const v of pose.views) { const p = layer.getViewport(v); g.viewport(p.x, p.y, p.width, p.height); const V = v.transform.inverse.matrix; if (model) { solid.draw(mul(v.projectionMatrix, mul(V, mul(xr.at, solid.stand(0, Math.max(0, 0.9 - solid.tall / 2), -Math.max(1.1, 0.5 + solid.tall * 0.7)))))); stage.words(v.projectionMatrix, mul(V, xr.home)); } else stage.draw(v.projectionMatrix, mul(V, xr.home)); }
}
function pads(s, dt) {
  for (const i of s.inputSources) { const p = i.gamepad; if (!p || i.hand) continue; const h = xr.held[i.handedness] = xr.held[i.handedness] || {}, x = p.axes[2] || 0, y = p.axes[3] || 0, edge = (k, on) => { const was = h[k]; h[k] = on; return on && !was; };
    if (model) { if (Math.abs(x) > 0.2 && Math.abs(y) < 0.6) solid.yaw += x * dt * 1.6; else if (Math.abs(y) > 0.3) solid.tall = Math.max(0.1, Math.min(3, solid.tall * Math.exp(-y * dt * 0.8))); }
    else if (edge('r', x > 0.7)) step(1); if (!model && edge('l', x < -0.7)) step(-1); if (!model && Math.abs(y) > 0.3 && Math.abs(x) < 0.5) stage.size = Math.max(0.5, Math.min(1.7, stage.size - y * dt * 0.6));
    if (edge('c', !!(p.buttons[3] && p.buttons[3].pressed))) space0(); if (edge('b', !!(p.buttons[5] && p.buttons[5].pressed))) s.end(); }
}

/* ---------- one model from many photos ---------- */
let draft = null, job = null; const putM = m => putIn('models', m);
/* how sharp a photo is, measured the same way whatever its size: the middle of the picture, by the strength of its finest edges */
function sharpness(c) { const s = c.width > 960 ? 960 / c.width : 1, k = shrink(c, Math.round(c.width * s), Math.round(c.height * s)), d = pixels(k), W = k.width, H = k.height, L = []; let sum = 0, q = 0; const g = (x, y) => { const i = (y * W + x) * 4; return d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; }; for (let y = H * 0.1 | 0; y < H * 0.9; y += 2) for (let x = Math.max(1, W * 0.25 | 0); x < W * 0.75; x += 2) { L.push(Math.abs(4 * g(x, y) - g(x - 1, y) - g(x + 1, y) - g(x, y - 1) - g(x, y + 1))); sum += g(x, y); q++; } L.sort((a, b) => b - a); return { edge: L[L.length * 0.02 | 0], light: sum / q }; }
function advise(d) { const S = d.sharp || [], med = S.map(s => s.edge).sort((a, b) => a - b)[S.length >> 1] || 0, bad = []; S.forEach((s, i) => { if (s.edge < Math.max(6, med * 0.5)) bad.push([i, 'Blurry']); else if (s.light < 32) bad.push([i, 'Too dark']); }); const T = []; if (d.total < 25) T.push('More photos would help: take a small step, one photo, all the way round.'); if (bad.length) T.push(bad.length + (bad.length === 1 ? ' photo looks' : ' photos look') + ' blurry or too dark. Take ' + (bad.length === 1 ? 'it' : 'them') + ' again if you can, standing still for each one; the app will lean on the others.'); if (!T.length) T.push('These photos look good: sharp and bright enough.'); $('sguide').textContent = T.join(' '); $('sbad').replaceChildren(...bad.slice(0, 8).map(([i, w]) => { const f = document.createElement('figure'), im = new Image(), c = document.createElement('figcaption'), u = URL.createObjectURL(d.blobs[i]); im.src = u; im.alt = ''; im.onload = () => URL.revokeObjectURL(u); c.textContent = w + ', photo ' + (i + 1); f.append(im, c); return f; })); }
$('many').onclick = () => $('files').click();
$('files').onchange = async e => {
  const F = [...e.target.files]; e.target.value = ''; if (!F.length) return; if (F.length < 12) return $('hnote').textContent = 'Choose at least 12 photos taken walking round the person; 30 to 50 is best. You chose ' + F.length + '.';
  navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => 0); const d = { id: Date.now(), blobs: [], total: 0, f: 0, sharp: [] }, lens = [], use = F.length > 60 ? Array.from({ length: 60 }, (_, i) => F[Math.floor(i * F.length / 60)]) : F; $('many').disabled = true;
  try { for (const [i, f] of use.entries()) { $('hnote').textContent = 'Reading ' + (i + 1) + ' of ' + use.length + '…'; try { lens.push(await lensOf(f)); const im = await createImageBitmap(f), c = fit(im, 1600); im.close(); d.blobs.push(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92))); d.sharp.push(sharpness(c)); if (!d.thumb) d.thumb = fit(c, 360).toDataURL('image/jpeg', 0.8); } catch (x) { console.warn(x); } } lens.sort((a, b) => a - b); d.f = lens[lens.length >> 1] || 0; d.total = d.blobs.length; if (d.total < 12) throw new Error('only ' + d.total + ' of these files could be read as photos. iPhone HEIC photos need converting to JPEG first'); await putM(d); setUp(d); } catch (x) { $('hnote').textContent = 'Could not use these: ' + x.message; } $('many').disabled = false;
};
function setUp(m) { draft = m; model = null; page('set'); $('scount').textContent = m.total + ' photos' + (m.total < 25 ? '. 30 to 50 would give a better model.' : '.'); $('snote').textContent = ''; advise(m); }
$('sback').onclick = () => job || home();
$('build').onclick = async () => {
  if (job) return; const o = job = { f: draft.f, wide: +$('wide').value, res: +$('res').value, depth: depthOf, say: (t, p) => { $('snote').textContent = t; $('bar').value = p; } }; $('build').disabled = $('sback').disabled = true; $('work').hidden = $('halt').hidden = false; let lock = null, r = null, bad = ''; try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not offered here */ }
  const t = performance.now(); try { r = await makeModel(draft.blobs, o); console.log('model in ' + Math.round((performance.now() - t) / 1000) + ' s'); Object.assign(draft, r, { found: null,  low: 0, round: 1, tall: draft.tall || 1.6 }); await putM(draft); } catch (e) { console.warn(e.message); r = null; bad = e.plain ? e.message : 'It stopped: ' + e.message + '. Try Quick detail, or fewer photos.'; }
  lock && lock.release().catch(() => 0); job = null; $('build').disabled = $('sback').disabled = false; $('work').hidden = $('halt').hidden = true; if (r) openModel(draft); else $('snote').textContent = bad;
};
$('halt').onclick = () => { if (job) { job.halt = true; job.crew && job.crew.stop(); } };
async function openModel(m) {
  page('solid'); $('mslot').append(canvas); cur = null; try { makeStage(); solid = solid || new Solid(stage.gl); const im = await createImageBitmap(m.jpeg); solid.low = m.low; solid.round = m.round; solid.tall = m.tall; solid.zoom = 1; solid.set(m, im); im.close(); model = m; $('mlock').textContent = m.locked ? 'Unlock' : 'Lock'; $('low').value = m.low; $('rnd').value = m.round; $('tall').value = m.tall; $('hv').textContent = m.tall.toFixed(2) + ' m'; $('mvr').disabled = !can.vr; $('mar').disabled = !can.ar;
    $('mnote').textContent = 'Drag to turn. Made from ' + m.used + ' of ' + m.total + ' photos.' + (m.gap > 75 ? ' One side was not photographed (a gap of ' + Math.round(m.gap) + '° in the walk round), so expect it to be rough. Take more photos from there next time.' : m.gap > 40 ? ' There is a gap of ' + Math.round(m.gap) + '° in the walk round; a few more photos there would help.' : ''); paint(); } catch (e) { console.error(e); $('mnote').textContent = 'Could not show it: ' + e.message; }
}
function keepLook() { if (!model) return; Object.assign(model, { low: solid.low, round: solid.round, tall: solid.tall }); $('tall').value = solid.tall; $('hv').textContent = solid.tall.toFixed(2) + ' m'; putM(model).catch(() => 0); }
for (const [i, k] of [['low', 'low'], ['rnd', 'round'], ['tall', 'tall']]) { $(i).oninput = e => { solid[k] = +e.target.value; solid.box(); $('hv').textContent = solid.tall.toFixed(2) + ' m'; paint(); }; $(i).onchange = keepLook; }
$('mback').onclick = home; $('ward').onclick = () => { location.href = 'wear.html'; }; $('mwear').onclick = () => { location.href = 'wear.html?model=' + model.id; }; $('again').onclick = () => setUp(model); $('mvr').onclick = () => enter('immersive-vr'); $('mar').onclick = () => enter('immersive-ar');
$('mdel').onclick = async () => { if (!confirm('Remove this model and its copies of the photos from Photo3D? The originals are not touched.')) return; await tx('readwrite', s => s.delete(model.id), 'models'); home(); };
$('mglb').onclick = async () => { const keep = [], u = [], p = model.pos; for (let i = 0; i < p.length; i += 9) if ([0, 3, 6].every(k => p[i + k + 2] >= solid.low * solid.H && Math.hypot(p[i + k], p[i + k + 1]) <= solid.round * solid.R + 0.01)) { for (let k = 0; k < 9; k++) keep.push(p[i + k]); for (let k = 0; k < 6; k++) u.push(model.uv[i / 9 * 6 + k]); } const pos = Float32Array.from(keep), n = new Float32Array(pos.length); n.set(S3.normals(pos, Uint32Array.from({ length: pos.length / 3 }, (_, i) => i))); const b = await Model.glb({ pos, nor: n, uv: Float32Array.from(u) }, solid.tall * 1000 / (solid.head - solid.foot), model.jpeg), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'photo3d-model.glb'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(async () => { await navigator.serviceWorker.ready; document.documentElement.dataset.offline = 'ready'; if (!list.length) $('hnote').textContent = 'No photos yet. Ready to work without internet.'; }).catch(e => console.warn('Offline copy not kept: ' + e.message));
home().catch(e => $('hnote').textContent = 'Storage is not available here (private window?): ' + e.message);
