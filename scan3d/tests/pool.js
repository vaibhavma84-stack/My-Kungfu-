/* Runs a list of jobs over worker threads, like the app's pool of Web Workers. */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), os = require('os');
const S3 = require('../app/engine.js'), scene = require('./scene.js');
const JOBS = {
  shoot: (_, a) => { const p = scene.shoot(a); return { w: p.w, h: p.h, g: p.g, rgb: p.rgb, C: p.C, marks: S3.detect(p.g, p.w, p.h) }; },
  depth: (s, i) => S3.depthMap(s.views, s.masks, i)
};
if (!isMainThread && workerData && workerData.pool) parentPort.on('message', m => parentPort.postMessage({ i: m.i, r: JOBS[workerData.job](workerData.shared, m.a) }));
exports.map = (job, args, shared) => new Promise((ok, no) => {
  const out = [], n = Math.min(args.length, os.cpus().length); let next = 0, done = 0;
  for (let k = 0; k < n; k++) {
    const w = new Worker(__filename, { workerData: { pool: 1, job, shared } }), go = () => next < args.length ? w.postMessage({ i: next, a: args[next++] }) : w.terminate();
    w.on('message', m => { out[m.i] = m.r; if (++done === args.length) ok(out); go(); }); w.on('error', no); go();
  }
});
