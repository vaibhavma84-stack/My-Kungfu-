/* Keeps the whole app, depth model included, on the headset. Bump V with APP_BUILD. */
const V = 'photo3d-v1', F = ['./', 'index.html', 'app.js', 'scene.js', 'depth-worker.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'model/depth.onnx', 'vendor/ort.webgpu.min.mjs', 'vendor/ort-wasm-simd-threaded.asyncify.mjs', 'vendor/ort-wasm-simd-threaded.asyncify.wasm'];
oninstall = e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting()));
onactivate = e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('photo3d-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim()));
// These two headers let the CPU fallback use several cores; GitHub Pages cannot send them itself.
const iso = r => { const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
onfetch = e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return; e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)).then(iso)); };
