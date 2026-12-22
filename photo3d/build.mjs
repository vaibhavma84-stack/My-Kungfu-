// Bundles the page into dist/, which is exactly what goes in the APK's assets.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(here, ...p);
const dist = at('dist');

for (const m of ['midas.onnx', 'u2netp.onnx'])
  if (!fs.existsSync(at('models', m))) throw new Error(`models/${m} is missing: run python3 models.py`);

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist);
await build({
  entryPoints: [at('src/main.js')], outfile: at('dist/main.js'),
  bundle: true, minify: true, format: 'esm', target: 'chrome100',
  // the unused threaded path in onnxruntime mentions node modules
  external: ['node:*', 'module', 'worker_threads'], logLevel: 'warning',
});
for (const f of ['index.html', 'style.css']) fs.copyFileSync(at('src', f), at('dist', f));
for (const f of fs.readdirSync(at('models'))) fs.copyFileSync(at('models', f), at('dist', f));
fs.copyFileSync(at('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'), at('dist/ort.wasm'));
console.log(fs.readdirSync(dist).map(f => `${f} ${Math.round(fs.statSync(at('dist', f)).size / 1024)} KB`).join('\n'));
