'use strict';
const APP_BUILD = 'v1';
const $ = id => document.getElementById(id), B = window.AndroidBridge;
let scan = null, viewer = null, stream = null, busy = false;

/* ---------- workers ---------- */
class Crew {
  constructor(n) { this.w = Array.from({ length: n }, () => { const w = new Worker('worker.js'); w.jobs = new Map(); w.onmessage = e => { const j = w.jobs.get(e.data.id); if (!j) return; if (e.data.p !== undefined) return j.tick && j.tick(e.data.p); w.jobs.delete(e.data.id); e.data.err ? j.no(new Error(e.data.err)) : j.ok(e.data.r); }; w.onerror = e => { for (const j of w.jobs.values()) j.no(new Error(e.message || 'The worker stopped, probably out of memory.')); w.jobs.clear(); }; return w; }); this.n = 0; }
  ask(w, op, a, tick) { return new Promise((ok, no) => { const id = ++this.n; w.jobs.set(id, { ok, no, tick }); w.postMessage({ id, op, a }); }); }
  one(op, a, tick) { return this.ask(this.w[0], op, a, tick); }
  each(op, a) { return Promise.all(this.w.map(w => this.ask(w, op, a))); }
  async map(op, n, arg, tick) { const out = []; let k = 0, d = 0; await Promise.all(this.w.map(async w => { while (k < n) { const i = k++; out[i] = await this.ask(w, op, await arg(i)); tick(++d / n); } })); return out; }
  stop() { this.w.forEach(w => { for (const j of w.jobs.values()) j.no(new Error('Stopped')); w.terminate(); }); }
}

/* ---------- storage ---------- */
const db = new Promise((ok, no) => { const r = indexedDB.open('scan3d', 1); r.onupgradeneeded = () => { r.result.createObjectStore('scans', { keyPath: 'id' }); r.result.createObjectStore('photos'); r.result.createObjectStore('models'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(store, mode, f) { const d = await db; return new Promise((ok, no) => { const t = d.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('Could not save: storage is full.')); }); }
const get = (s, k) => tx(s, 'readonly', o => o.get(k)), put = (s, v, k) => tx(s, 'readwrite', o => o.put(v, k)), drop = (s, k) => tx(s, 'readwrite', o => o.delete(k));
const save = () => put('scans', scan);

/* ---------- screens ---------- */
const screens = ['home', 'cap', 'edit', 'view'];
function show(id) { screens.forEach(s => $(s).hidden = s !== id); now = id; window.scrollTo(0, 0); }
let now = 'home';
async function home() {
  show('home'); scan = null; const all = (await tx('scans', 'readonly', o => o.getAll())).sort((a, b) => b.id - a.id), L = $('list'); L.textContent = '';
  if (all.length) { const h = document.createElement('h2'); h.textContent = 'Your scans'; L.append(h); }
  for (const s of all) {
    const b = document.createElement('button'); b.className = 'scan'; const im = document.createElement(s.thumb ? 'img' : 'i'); if (s.thumb) { im.src = s.thumb; im.alt = ''; }
    const d = document.createElement('div'), n = document.createElement('b'), t = document.createElement('span'); n.textContent = s.name; t.textContent = s.photos.length + ' photos · ' + (s.size ? 'model ready' : 'not built yet'); d.append(n, t); b.append(im, d); b.onclick = () => { scan = s; s.size ? look() : edit(); }; L.append(b);
  }
}
/* Android's back button: true if the page dealt with it. */
window.goBack = () => { if (now === 'home') return false; if (busy) return true; if (now === 'cap') endCap(); else if (now === 'view') edit(); else home(); return true; };
async function edit(msg) {
  show('edit'); $('msg').textContent = msg || ''; $('name').value = scan.name; $('see').hidden = !scan.size; const n = scan.photos.length;
  $('count').textContent = n + ' photo' + (n === 1 ? '' : 's') + (n < 12 ? '. At least 12 needed, 25 to 40 is best.' : n < 24 ? '. Enough to try; 25 to 40 is better.' : '. Good number.'); $('make').disabled = n < 12;
  const T = $('thumbs'); T.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src)); T.textContent = '';
  const me = scan; for (const [i, p] of scan.photos.entries()) { const b = await get('photos', p.k); if (scan !== me || now !== 'edit') return; if (!b) continue; const d = document.createElement('div'), im = new Image(), x = document.createElement('button'); im.src = URL.createObjectURL(b); im.alt = 'Photo ' + (i + 1); x.textContent = '✕'; x.setAttribute('aria-label', 'Remove photo ' + (i + 1)); if (p.bad) d.className = 'no'; x.onclick = async () => { if (busy) return; scan.photos = scan.photos.filter(q => q !== p); await save(); await drop('photos', p.k); edit(); }; d.append(im, x); T.append(d); }
}
$('eback').onclick = () => busy || home(); $('name').onchange = () => { scan.name = $('name').value.trim() || scan.name; save(); };
$('new').onclick = async () => { const d = new Date(); scan = { id: +d, name: 'Scan ' + d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), photos: [], marker: S3.MARK }; await save(); camera(); };
$('mat').onclick = () => give('Scan3D-mat-A4.pdf', new Blob([S3.matPDF()], { type: 'application/pdf' }));
$('del').onclick = async () => { if (busy || !confirm('Delete "' + scan.name + '" with its photos and model?')) return; for (const p of scan.photos) await drop('photos', p.k); await drop('models', scan.id); await drop('scans', scan.id); home(); };
$('more').onclick = () => busy || camera(); $('add').onclick = () => busy || $('file').click(); $('see').onclick = () => busy || look();
$('file').onchange = async e => {
  const F = [...e.target.files]; e.target.value = ''; let bad = 0;
  for (const [i, f] of F.entries()) { $('count').textContent = 'Adding ' + (i + 1) + ' of ' + F.length + '…'; try { const im = await createImageBitmap(f), c = canvasOf(im, 1600); im.close(); await keep(c, null); } catch (x) { bad++; } }
  edit(bad ? bad + ' file(s) could not be read as photos.' : '');
};
function canvasOf(im, max) { const w = im.videoWidth || im.width, h = im.videoHeight || im.height, s = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height); return c; }
function greyOf(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return g; }
async function keep(c, dir) {
  const s = scan, b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)), k = s.id + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6); await put('photos', b, k); s.photos.push({ k, dir });
  if (!s.thumb) s.thumb = canvasOf(c, 160).toDataURL('image/jpeg', 0.7); await put('scans', s);
}

/* ---------- camera ---------- */
const LOW = 18, HIGH = 12; let auto = true, liveCrew = null, last = null, still = 0, shooting = false;
const cell = d => { if (!d) return null; const a = (d.az % 360 + 360) % 360; return d.el < 18 || d.el > 80 ? null : d.el < 48 ? 'l' + Math.floor(a / 360 * LOW) : 'h' + Math.floor(a / 360 * HIGH); };
async function camera() {
  show('cap'); say('Starting camera…'); dial(); last = null; still = 0;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
  catch (e) { say(e.name === 'NotAllowedError' ? 'Camera not allowed. Turn it on for Scan3D in Android settings, or add photos from the gallery.' : 'No camera available. Add photos from the gallery instead.'); return; }
  if (now !== 'cap') return endStream(); const v = $('vid'); v.srcObject = stream; await v.play().catch(() => 0); liveCrew = new Crew(1); live(liveCrew);
}
function endStream() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('vid').srcObject = null; if (liveCrew) liveCrew.stop(); liveCrew = null; }
function endCap() { endStream(); edit(); }
$('cback').onclick = $('done').onclick = endCap; $('auto').onclick = () => { auto = !auto; $('auto').setAttribute('aria-pressed', auto); };
const say = t => { if ($('hint').textContent !== t) $('hint').textContent = t; };
async function live(crew) {
  const v = $('vid');
  while (crew === liveCrew) {
    await new Promise(r => setTimeout(r, 60)); if (!v.videoWidth || crew !== liveCrew) continue;
    const c = canvasOf(v, 800); let r; try { r = await crew.one('live', { g: greyOf(c), w: c.width, h: c.height }); } catch (e) { break; } if (crew !== liveCrew) break;
    let dir = null; if (r.c) dir = { az: Math.atan2(r.c[1], r.c[0]) * 57.29578, el: Math.atan2(r.c[2], Math.hypot(r.c[0], r.c[1])) * 57.29578 };
    let mv = 1; if (last && r.m.length) { let s = 0, n = 0; for (const m of r.m) { const o = last.find(q => q.id === m.id); if (o) { s += Math.hypot(m.c[0][0] - o.c[0][0], m.c[0][1] - o.c[0][1]); n++; } } if (n > 2) mv = s / n / c.width; }
    last = r.m; still = mv < 0.006 ? still + 1 : 0; const k = cell(dir), have = k && scan.photos.some(p => cell(p.dir) === k); marks(r.m, c); dial(dir);
    if (shooting) continue;
    if (r.m.length < 4) say(r.m.length ? 'Show more of the black markers' : 'Point at the mat'); else if (!k) say(dir && dir.el > 80 ? 'Too far overhead. Come down a little' : 'Too low. Raise the camera');
    else if (have) { const l = new Set(scan.photos.map(p => cell(p.dir))); say([...l].filter(x => x && x[0] === 'l').length === LOW ? ([...l].filter(x => x && x[0] === 'h').length === HIGH ? 'All round done. Tap Done' : 'Now go round again from higher up') : 'Got this one. Move along'); }
    else if (!auto) say('Good view. Take the photo'); else if (still < 2) say('Hold still…'); else await snap(dir);
  }
}
async function snap(dir) {
  if (shooting || !$('vid').videoWidth) return; shooting = true;
  try { const c = canvasOf($('vid'), 1920); $('flash').style.opacity = 0.7; setTimeout(() => $('flash').style.opacity = 0, 60); if (navigator.vibrate) navigator.vibrate(30); await keep(c, dir); dir && dial(dir); }
  catch (e) { say(e.message || 'Could not save the photo.'); await new Promise(r => setTimeout(r, 2500)); } shooting = false;
}
$('shut').onclick = async () => { const n = liveDir; await snap(n); }; let liveDir = null;
function marks(m, c) {
  const o = $('ov'), g = o.getContext('2d'); o.width = c.width; o.height = c.height; g.strokeStyle = '#5fd3a0'; g.lineWidth = c.width / 250; for (const q of m) { g.beginPath(); q.c.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.stroke(); }
}
function dial(dir) {
  liveDir = dir || null; const g = $('dial').getContext('2d'), have = new Set(scan.photos.map(p => cell(p.dir))); g.clearRect(0, 0, 224, 224);
  for (const [t, n, r0, r1] of [['l', LOW, 74, 104], ['h', HIGH, 38, 68]]) for (let i = 0; i < n; i++) { const a = -(i + 0.08) / n * Math.PI * 2, b = -(i + 0.92) / n * Math.PI * 2; g.beginPath(); g.arc(112, 112, r1, a, b, true); g.arc(112, 112, r0, b, a); g.closePath(); g.fillStyle = have.has(t + i) ? '#5fd3a0' : cell(dir) === t + i ? '#ffb454' : '#46525f'; g.fill(); }
  g.fillStyle = '#edf0f3'; g.font = '600 34px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(scan.photos.length, 112, 114);
}

/* ---------- building ---------- */
$('make').onclick = async () => {
  if (busy) return; busy = true; $('msg').textContent = ''; $('work').hidden = false; ['make', 'del', 'more', 'add', 'see', 'eback'].forEach(i => $(i).disabled = true); B && B.keepAwake && B.keepAwake(true);
  let crew = null, wrong = ''; try { crew = new Crew(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))); await make(crew); } catch (e) { console.error(e); wrong = e.friendly ? e.message : 'The build stopped: ' + String(e.message).split('\n')[0] + '\nTry Quick detail, or fewer photos.'; }
  crew && crew.stop(); busy = false; $('work').hidden = true; ['make', 'del', 'more', 'add', 'see', 'eback'].forEach(i => $(i).disabled = false); B && B.keepAwake && B.keepAwake(false); wrong ? edit(wrong) : look();
};
function fail(m) { const e = new Error(m); e.friendly = true; return e; }
async function make(crew) {
  const step = (t, a, b) => p => { $('stage').textContent = t; $('bar').value = a + (b - a) * p; }, P = scan.photos, photo = async i => { const b = await get('photos', P[i].k), im = await createImageBitmap(b), c = canvasOf(im, 1600); im.close(); return c; };
  const G = []; let t = step('Finding the markers…', 0, 0.12); t(0);
  const marksOf = await crew.map('detect', P.length, async i => { const c = await photo(i); return G[i] = { g: greyOf(c), w: c.width, h: c.height }; }, t);
  t = step('Working out where each photo was taken…', 0.12, 0.14); t(0);
  const sol = await crew.one('solve', G.map((g, i) => ({ w: g.w, h: g.h, marks: marksOf[i] }))), use = []; P.forEach((p, i) => { p.bad = !sol.cams[i]; if (sol.cams[i]) use.push(i); }); await save();
  if (use.length < 10) throw fail('Only ' + use.length + ' of ' + P.length + ' photos could be placed (the faded ones could not). Each photo needs at least 4 black markers in view, sharp and evenly lit.');
  t = step('Preparing photos…', 0.14, 0.2); const pr = await crew.map('prep', use.length, i => ({ ...G[use[i]], cam: sol.cams[use[i]], f: sol.f, k1: sol.k1 }), t), views = pr.map(p => p.v), masks = pr.map(p => p.m); G.length = 0;
  await crew.each('share', { views, masks });
  t = step('Measuring depth, photo by photo…', 0.2, 0.75); t(0); const maps = await crew.map('depth', views.length, i => i, t);
  const lone = crew.w[0]; crew.w.slice(1).forEach(w => w.terminate()); crew.w = [lone];
  t = step('Building the surface…', 0.75, 0.95); t(0); const m = await crew.one('build', { maps: maps.map(({ w, h, d, s }) => ({ w, h, d, s })), f: sol.f, k1: sol.k1, res: +$('res').value }, t);
  if (!m) throw fail('No object could be made out on the mat. Check that it stands in the speckled middle and that the photos go all the way round.');
  t = step('Colouring…', 0.95, 1); t(0); const o = await Model.paint(m, views.length, i => photo(use[i])), jpeg = await new Promise(r => o.atlas.toBlob(r, 'image/jpeg', 0.9));
  await put('models', { pos: o.pos, nor: o.nor, uv: o.uv, jpeg }, scan.id); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
  scan.size = hi.map((v, i) => v - lo[i]); scan.mm3 = m.mm3; scan.tris = m.best.length; scan.placed = use.length; await save();
}

/* ---------- looking ---------- */
let model = null;
async function look() {
  model = await get('models', scan.id); if (!model) return edit('The model is missing. Build it again.'); show('view'); const im = await createImageBitmap(model.jpeg);
  try { viewer = viewer || new Viewer($('gl'), $('over')); } catch (e) { return edit(e.message); } viewer.k = scan.marker / S3.MARK; viewer.set(model, im); im.close(); viewer.measuring = false; $('meas').setAttribute('aria-pressed', false); info();
}
function info() { const k = viewer.k; $('vinfo').textContent = viewer.measuring ? (viewer.pts.length === 2 ? viewer.length().toFixed(1) + ' mm. Tap to start again' : viewer.pts.length ? 'Tap the second point' : 'Tap the first point') : scan.size.map(v => (v * k).toFixed(0)).join(' × ') + ' mm · ' + (scan.mm3 * k ** 3 / 1000).toFixed(0) + ' cm³'; }
$('vback').onclick = () => edit(); $('reset').onclick = () => viewer.home(); $('clay').onclick = () => { viewer.clay = !viewer.clay; $('clay').setAttribute('aria-pressed', viewer.clay); viewer.draw(); };
$('meas').onclick = () => { viewer.measuring = !viewer.measuring; viewer.pts = []; $('meas').setAttribute('aria-pressed', viewer.measuring); viewer.onmeasure = info; viewer.draw(); info(); };
$('scale').onclick = () => { const v = prompt('Printers often shrink a page. Measure one black marker on your mat, in mm (it should be ' + S3.MARK + '):', scan.marker); if (v === null) return; const n = parseFloat(v.replace(',', '.')); if (!(n > 5 && n < 200)) return alert('Enter a size in mm, such as 26.2'); scan.marker = n; save(); viewer.k = n / S3.MARK; viewer.draw(); info(); };
const file = () => scan.name.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'scan';
$('xglb').onclick = async () => give(file() + '.glb', await Model.glb(model, viewer.k, model.jpeg)); $('xstl').onclick = () => give(file() + '.stl', Model.stl(model, viewer.k));
/* Hand a file to the phone, in pieces: one huge string would not cross the bridge. */
async function give(name, blob) {
  if (!B) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); return; }
  if (!B.fileBegin(name, blob.type)) return alert('Could not save the file.'); const S = 600000;       // a multiple of 3, so the base64 pieces join up
  for (let i = 0; i < blob.size; i += S) { const s = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob.slice(i, i + S)); }); if (!B.fileChunk(s)) return alert('Could not save the file. Is the phone full?'); }
  if (!B.fileEnd()) alert('Could not save the file.');
}
home().catch(e => { $('list').textContent = 'Could not open storage: ' + e; });
