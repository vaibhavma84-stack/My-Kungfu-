/* One photograph in, one 518 x 518 map of nearness out. Runs on the headset's GPU,
   or its CPU if the GPU will not take it. Nothing here touches the network beyond
   this app's own files. */
import * as ort from './vendor/ort.webgpu.min.mjs';
const N = 518; let session = null, how = '';
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.logLevel = 'error';
async function open(kind) {
  const r = await fetch('model/depth.onnx'); if (!r.ok) throw new Error('The depth model could not be loaded. Open the app once while online.');
  session = await ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: [kind] }); how = kind;
}
async function run(px) {
  const x = new Float32Array(3 * N * N); for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) x[c * N * N + i] = px[i * 4 + c] / 255;
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), d = new Float32Array(await out[session.outputNames[0]].getData());
  let lo = Infinity, hi = -Infinity; for (const v of d) { if (!(v > -1e9 && v < 1e9)) throw new Error('bad depth'); if (v < lo) lo = v; if (v > hi) hi = v; }
  if (hi - lo < 1e-4) throw new Error('flat depth'); return d;
}
onmessage = async e => {
  const { id, px, cpu } = e.data; if (cpu && !session) how = 'wasm';
  try {
    let d;
    if (how !== 'wasm') try { if (!session) { if (!navigator.gpu || !await navigator.gpu.requestAdapter()) throw new Error('no gpu'); await open('webgpu'); } d = await run(px); } catch (err) { console.warn('GPU not used: ' + err.message); session = null; how = 'wasm'; postMessage({ cpu: true }); }
    if (!d) { if (!session) await open('wasm'); d = await run(px); }
    postMessage({ id, d, how }, [d.buffer]);
  } catch (err) { postMessage({ id, err: err.message || String(err) }); }
};
