// The two networks. Everything is read from the app itself; nothing is sent.
import * as ort from 'onnxruntime-web/wasm';

const bytes = async name => {
  const r = await fetch(name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
};

let runtime;
const ready = () => runtime ??= (async () => {
  ort.env.wasm.numThreads = 1;      // threads need headers a WebView cannot send
  ort.env.wasm.wasmBinary = await bytes('ort.wasm');
})();

const sessions = {};
const session = name => sessions[name] ??= (async () => {
  await ready();
  return ort.InferenceSession.create(new Uint8Array(await bytes(name)), { executionProviders: ['wasm'] });
})().catch(e => { delete sessions[name]; throw e; });

function tensor(image, size, mean, std) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, size, size);
  const px = g.getImageData(0, 0, size, size).data, n = size * size, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[k * n + i] = (px[i * 4 + k] / 255 - mean[k]) / std[k];
  return new ort.Tensor('float32', out, [1, 3, size, size]);
}

async function run(name, input) {
  const s = await session(name);
  const out = await s.run({ [s.inputNames[0]]: input }, [s.outputNames[0]]);
  return Float32Array.from(out[s.outputNames[0]].data);
}

export const DEPTH = 256, MASK = 320;

// Higher is nearer. MiDaS normalises inside its own graph.
export const depthOf = image => run('midas.onnx', tensor(image, DEPTH, [0, 0, 0], [1, 1, 1]));

// 0..1, 1 is the subject.
export const maskOf = image => run('u2netp.onnx', tensor(image, MASK, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]));
