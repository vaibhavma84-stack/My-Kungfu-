// The built page with the real models, served locally, everything else blocked.
//   node tests/app-test.js [folder for screenshots]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), dist = path.join(here, '../dist'), shots = process.argv[2];

let bad = 0;
const ok = (name, pass, got = '') => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass ? '' : '  ' + got)); if (!pass) bad++; };
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm' };
const server = http.createServer((q, r) => {
  const f = path.join(dist, path.basename(q.url === '/' ? 'index.html' : q.url));
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce', acceptDownloads: true });
const outside = [], errors = [];
await ctx.route('**/*', r => r.request().url().startsWith(base) || /^(blob|data):/.test(r.request().url()) ? r.continue() : (outside.push(r.request().url()), r.abort()));
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
const pressed = id => page.getAttribute(id, 'aria-pressed');
const download = async () => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) };
};

await page.goto(base); await shot('1-start');
await page.setInputFiles('#gallery', path.join(here, 'coffee.jpg'));
await page.waitForSelector('#work:not([hidden])', { timeout: 60000 });
ok('finds the cup and starts on the object', await pressed('#asObject') === 'true'); await shot('2-object');

await page.click('#clay'); await shot('3-shape'); await page.click('#clay');
await page.click('#export'); await page.waitForTimeout(100); await shot('4-export');
const glb = await download();
const len = glb.data.readUInt32LE(12), doc = JSON.parse(glb.data.subarray(20, 20 + len));
ok('GLB carries the shape and the photo', glb.name.endsWith('.glb') && glb.data.toString('latin1', 0, 4) === 'glTF' && doc.meshes.length === 1 && doc.images[0].mimeType === 'image/jpeg', JSON.stringify(doc).slice(0, 300));
const triangles = async () => {
  await page.click('#export'); await page.click('#stl'); await page.fill('#size', '60');
  const f = await download(), n = f.data.readUInt32LE(80);
  return { n, whole: f.data.length === 84 + n * 50 };
};
const first = await triangles();
ok('STL is complete', first.whole && first.n > 10000, JSON.stringify(first));

await page.click('#fix'); await page.click('#erase'); await page.fill('#brush', '30');
const b = await page.locator('#paint').boundingBox();
await page.mouse.move(b.x + b.width * .3, b.y + b.height * .75); await page.mouse.down();
await page.mouse.move(b.x + b.width * .6, b.y + b.height * .8, { steps: 6 }); await page.mouse.up(); await shot('5-editor');
await page.click('#done');
const cut = await triangles();
ok('erasing in the editor changes the model', cut.n < first.n * 0.95, cut.n + ' of ' + first.n);
await page.click('#fix'); await page.mouse.click(b.x + 5, b.y + 5); await page.click('#undo'); await page.click('#done');
ok('undo restores the cut-out', (await triangles()).n === cut.n);

await page.click('#flat'); ok('flat back toggles', await pressed('#flat') === 'true');
await page.click('#asScene'); await shot('6-scene');
ok('object-only controls go away for a whole picture', await page.locator('#fix').isHidden());
ok('back leaves the model, then the app', await page.evaluate(() => onBack()) === true && await page.evaluate(() => onBack()) === false);

// What MainActivity sees: the same bytes, in order, in pieces.
const shell = await ctx.newPage();
await shell.addInitScript(() => { const got = window.got = { pieces: [] }; window.Photo3D = {
  begin: n => { got.name = n; return true; }, piece: p => { got.pieces.push(p); return true; }, finish: (m, s) => { got.mime = m; got.share = s; return ''; } }; });
await shell.goto(base); await shell.setInputFiles('#gallery', path.join(here, 'coffee.jpg'));
await shell.waitForSelector('#work:not([hidden])', { timeout: 60000 });
await shell.click('#export'); await shell.click('#stl'); await shell.click('#share');
await shell.waitForFunction(() => got.mime);
const got = await shell.evaluate(() => got), whole = Buffer.concat(got.pieces.map(p => Buffer.from(p, 'base64')));
ok('the Android hand-over arrives whole', got.share === true && got.pieces.length > 1 && whole.length === 84 + whole.readUInt32LE(80) * 50, whole.length);
await shell.setInputFiles('#gallery', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') });
await shell.waitForSelector('#note:not([hidden])');
ok('a broken picture is explained', /could not open/.test(await shell.textContent('#note')));

ok('nothing was asked of the network', !outside.length, outside.join());
ok('no page errors', !errors.length, errors.join(' | '));
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
