import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { depthOf, maskOf, DEPTH, MASK } from './models.js';
import { gridSize, resample, sceneMesh, objectMesh, toSTL } from './mesh.js';

export const APP_BUILD = 'v1';
const $ = id => document.getElementById(id);
const native = window.Photo3D;            // set by MainActivity; absent in a browser
const press = (el, on) => el.setAttribute('aria-pressed', on);

let photo = null;       // canvas, at most 2048 px on its long side
let depth = null, mask = null;
let mode = 'object', flat = false, format = 'glb', mesh = null;

// ---------------------------------------------------------------- messages
let noteTimer;
function note(text) {
  $('note').textContent = text; $('note').hidden = false;
  clearTimeout(noteTimer); noteTimer = setTimeout(() => $('note').hidden = true, 6000);
}
async function busy(text, work) {
  $('busyText').textContent = text; $('busy').hidden = false;
  // Two frames, so the message is on screen before the thread is taken.
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  try { return await work(); } finally { $('busy').hidden = true; }
}
const show = id => { for (const s of ['start', 'work', 'editor']) $(s).hidden = s !== id; if (id === 'work') draw(); };

// ---------------------------------------------------------------- viewer
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 20);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false; controls.minDistance = 0.6; controls.maxDistance = 6;
scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa7ab, 2.2));
const lamp = new THREE.DirectionalLight(0xffffff, 1.6);
lamp.position.set(-1.2, 1.5, 1.6); scene.add(lamp);
const skin = new THREE.MeshStandardMaterial({ roughness: 0.9 });
const clay = new THREE.MeshStandardMaterial({ roughness: 0.8, color: 0xb9b4aa });
const model = new THREE.Mesh(new THREE.BufferGeometry(), skin);
scene.add(model);

const draw = () => {
  const { clientWidth: w, clientHeight: h } = $('stage');
  if (!w || !h) return;
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== w || size.y !== h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  renderer.render(scene, camera);
};
controls.addEventListener('change', draw);
new ResizeObserver(draw).observe($('stage'));

// A slow sway on arrival, since a still picture of a 3D model looks flat.
let swaying = 0, reach = 0.6;          // reach: the model's radius
function sway() {
  cancelAnimationFrame(swaying);
  const portrait = $('stage').clientWidth / $('stage').clientHeight, dist = 3.3 * reach / Math.min(1, portrait);
  const look = a => { camera.position.set(Math.sin(a) * dist, dist * 0.12, Math.cos(a) * dist); controls.update(); draw(); };
  controls.target.set(0, 0, 0);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return look(0.45);
  const t0 = performance.now();
  const step = t => { look(Math.sin((t - t0) / 1100) * 0.6); swaying = requestAnimationFrame(step); };
  swaying = requestAnimationFrame(step);
}
controls.addEventListener('start', () => cancelAnimationFrame(swaying));

function rebuild() {
  const { w, h } = gridSize(photo.width / photo.height);
  const d = resample(depth, DEPTH, DEPTH, w, h), strength = $('depth').value / 100;
  mesh = mode === 'scene'
    ? sceneMesh({ depth: d, w, h, strength })
    : objectMesh({ depth: d, mask: resample(mask, MASK, MASK, w, h), w, h, strength, roundness: $('round').value / 100, flatBack: flat });
  model.visible = !!mesh; $('empty').hidden = !!mesh; $('export').disabled = !mesh;
  model.geometry.dispose();
  const g = new THREE.BufferGeometry();
  if (mesh) {
    g.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(mesh.uv, 2));
    g.setIndex(new THREE.BufferAttribute(mesh.index, 1));
    g.computeVertexNormals();
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    model.position.copy(c).negate();
    reach = g.boundingBox.getSize(c).length() / 2;
  }
  model.geometry = g;
  draw();
}
let queued = 0;
const rebuildSoon = () => { queued ||= requestAnimationFrame(() => { queued = 0; rebuild(); }); };

function setMode(m) {
  mode = m; press($('asObject'), m === 'object'); press($('asScene'), m === 'scene');
  document.querySelectorAll('.objectOnly').forEach(e => e.hidden = m !== 'object');
}

// ---------------------------------------------------------------- picture in
async function open(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { return note('This phone could not open that picture. Try a JPEG or PNG.'); }
    await busy('Working out the shape…', async () => {
      const k = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // transparent PNGs
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = await depthOf(c), m = await maskOf(c);
      photo = c; depth = d; mask = m;
      skin.map?.dispose();
      skin.map = new THREE.CanvasTexture(c);
      skin.map.colorSpace = THREE.SRGBColorSpace;
      skin.map.anisotropy = 4;
      skin.map.userData.mimeType = 'image/jpeg';
      skin.needsUpdate = true;
      // Start on the object if one was found; a landscape has none.
      const share = m.reduce((n, v) => n + (v > 0.5), 0) / m.length;
      setMode(share > 0.02 && share < 0.9 ? 'object' : 'scene');
      show('work'); rebuild(); sway();
    });
  } catch (e) {
    console.error(e);
    note('Could not convert that picture: ' + (e?.message || e));
  } finally { URL.revokeObjectURL(url); }
}
for (const [button, input] of [['take', 'camera'], ['choose', 'gallery']]) {
  $(button).onclick = () => $(input).click();
  $(input).onchange = () => { const f = $(input).files[0]; $(input).value = ''; if (f) open(f); };
}

// ---------------------------------------------------------------- controls
$('new').onclick = () => { cancelAnimationFrame(swaying); show('start'); };
$('asObject').onclick = () => { setMode('object'); rebuild(); };
$('asScene').onclick = () => { setMode('scene'); rebuild(); };
$('depth').oninput = $('round').oninput = rebuildSoon;
$('flat').onclick = () => { flat = !flat; press($('flat'), flat); rebuild(); };
$('clay').onclick = () => { const on = model.material === skin; model.material = on ? clay : skin; press($('clay'), on); draw(); };

// ---------------------------------------------------------------- cut-out editor
let work = null, undo = [], adding = true, last = null;
const paint = $('paint'), pen = paint.getContext('2d');
const shade = document.createElement('canvas'); shade.width = shade.height = MASK;

function drawEditor() {
  const g = shade.getContext('2d'), px = g.createImageData(MASK, MASK);
  for (let i = 0; i < work.length; i++) { px.data[i * 4 + 1] = 40; px.data[i * 4 + 2] = 60; px.data[i * 4 + 3] = 205 * (1 - work[i]); }
  g.putImageData(px, 0, 0);
  pen.drawImage(photo, 0, 0, paint.width, paint.height);
  pen.drawImage(shade, 0, 0, paint.width, paint.height);
}
function sizeEditor() {
  if ($('editor').hidden) return;
  const { clientWidth: w, clientHeight: h } = $('paintArea'), k = Math.min(w / photo.width, h / photo.height);
  const cw = Math.floor(photo.width * k), ch = Math.floor(photo.height * k), r = Math.min(devicePixelRatio, 2);
  paint.style.width = cw + 'px'; paint.style.height = ch + 'px';
  paint.width = cw * r; paint.height = ch * r;
  drawEditor();
}
new ResizeObserver(sizeEditor).observe($('paintArea'));
$('fix').onclick = () => { cancelAnimationFrame(swaying); work = mask.slice(); undo = []; $('undo').disabled = true; show('editor'); sizeEditor(); };

function dab(x, y) {
  // The mask is square whatever the picture is, so the brush is an ellipse in it.
  const long = Math.max(photo.width, photo.height), r = $('brush').value / 100 / 2 * long * MASK;
  const rx = r / photo.width, ry = r / photo.height, cx = x * MASK - 0.5, cy = y * MASK - 0.5;
  for (let j = Math.max(0, Math.ceil(cy - ry)); j <= Math.min(MASK - 1, cy + ry); j++)
    for (let i = Math.max(0, Math.ceil(cx - rx)); i <= Math.min(MASK - 1, cx + rx); i++)
      if (((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 <= 1) work[j * MASK + i] = adding ? 1 : 0;
}
const where = e => { const b = paint.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
paint.onpointerdown = e => {
  if (last) return;
  paint.setPointerCapture(e.pointerId);
  undo.push(work.slice()); if (undo.length > 20) undo.shift();
  $('undo').disabled = false;
  last = where(e); dab(...last); drawEditor();
};
paint.onpointermove = e => {
  if (!last || !e.isPrimary) return;
  const [x, y] = where(e), n = Math.ceil(Math.hypot(x - last[0], y - last[1]) * 100) || 1;
  for (let i = 1; i <= n; i++) dab(last[0] + (x - last[0]) * i / n, last[1] + (y - last[1]) * i / n);
  last = [x, y]; drawEditor();
};
paint.onpointerup = paint.onpointercancel = e => { if (e.isPrimary) last = null; };
$('keep').onclick = () => { adding = true; press($('keep'), true); press($('erase'), false); };
$('erase').onclick = () => { adding = false; press($('keep'), false); press($('erase'), true); };
$('undo').onclick = () => { work = undo.pop() ?? work; $('undo').disabled = !undo.length; drawEditor(); };
$('cancel').onclick = () => show('work');
$('done').onclick = () => { mask = work; show('work'); rebuild(); };

// ---------------------------------------------------------------- files out
function setFormat(f) {
  format = f; press($('glb'), f === 'glb'); press($('stl'), f === 'stl');
  $('sizeRow').hidden = f !== 'stl';
  $('formatNote').textContent = f === 'glb'
    ? 'A GLB file with the photo on it. Opens in 3D viewers, Blender and most 3D apps.'
    : 'An STL file, shape only, ready for a slicer. Turn on Flat back for the easiest print.';
}
$('glb').onclick = () => setFormat('glb');
$('stl').onclick = () => setFormat('stl');
$('export').onclick = () => { setFormat(format); $('share').hidden = !native && !navigator.canShare; $('exportBox').showModal(); };
$('closeExport').onclick = () => $('exportBox').close();

async function makeFile() {
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  if (format === 'stl') {
    const mm = Math.min(500, Math.max(10, Number($('size').value) || 100));
    $('size').value = mm;
    return new File([toSTL(mesh, mm)], `model-${stamp}.stl`, { type: 'model/stl' });
  }
  const out = new THREE.Mesh(model.geometry, skin);
  const glb = await new GLTFExporter().parseAsync(out, { binary: true, maxTextureSize: 2048 });
  return new File([glb], `model-${stamp}.glb`, { type: 'model/gltf-binary' });
}

const base64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
// In pieces: one string of a whole model is tens of megabytes across the bridge.
async function handOver(file, share) {
  const PIECE = 3 * 256 * 1024;         // a multiple of 3, so no padding mid-file
  if (!native.begin(file.name)) throw new Error('no room to write the file');
  for (let o = 0; o < file.size; o += PIECE)
    if (!native.piece(await base64(file.slice(o, o + PIECE)))) throw new Error('the file could not be written');
  const problem = native.finish(file.type, share);
  if (problem) throw new Error(problem);
}
async function deliver(share) {
  $('exportBox').close();
  try {
    const file = await busy('Making the file…', async () => {
      const f = await makeFile();
      if (native) await handOver(f, share);
      return f;
    });
    if (!native) {
      if (share) await navigator.share({ files: [file] });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    }
    if (!share) note(`Saved ${file.name} to Downloads.`);
  } catch (e) {
    if (e?.name === 'AbortError') return;
    console.error(e);
    note('Could not make the file: ' + (e?.message || e));
  }
}
$('save').onclick = () => deliver(false);
$('share').onclick = () => deliver(true);

// Android's back button. True means it was used up here.
window.onBack = () => {
  if (!$('busy').hidden) return true;
  if ($('exportBox').open) { $('exportBox').close(); return true; }
  if (!$('editor').hidden) { show('work'); return true; }
  if (!$('work').hidden) { $('new').click(); return true; }
  return false;
};
