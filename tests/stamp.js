// The deployed page, whose files all carry one version (tools/stamp.py). Run: npm test
const { chromium } = require('playwright'), { spawnSync } = require('child_process'), assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), serve = require('./serve');
setTimeout(() => { console.error('timed out'); process.exit(1); }, 60000);
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stamp-')), page = path.join(dir, 'index.html'), src = path.join(__dirname, '..', 'public', 'index.html'), V = 'abc123def456';
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const run = v => spawnSync('python3', [path.join(__dirname, '..', 'tools', 'stamp.py'), dir, v], { encoding: 'utf8' }), put = t => fs.writeFileSync(page, t), plain = fs.readFileSync(src, 'utf8');
  // refused, leaving the page alone: an odd version, and a page without its script, its style or a root element
  assert(!/data-v|\?v=/.test(plain)); for (const [t, v] of [[plain, 'a"b'], [plain, ''], [plain.replace('"app.js"', '"x.js"'), V], [plain.replace('"app.css"', '"x.css"'), V], [plain.replace('<html', '<htm'), V]]) { put(t); assert.notEqual(run(v).status, 0); assert.equal(fs.readFileSync(page, 'utf8'), t); }
  put(plain); const r = run(V); assert.equal(r.status, 0, r.stderr); const html = fs.readFileSync(page, 'utf8'), n = html.split('?v=' + V).length - 1; assert(n >= 11 && r.stdout.startsWith(n + ' ')); assert(!/https?:[^"]*[?&]v=/.test(html));
  assert.notEqual(run(V).status, 0); assert.notEqual(run('other').status, 0); assert.equal(fs.readFileSync(page, 'utf8'), html);
  // every script, style and data file is asked for with the version, the map tiles without
  await serve(8125); const U = 'http://localhost:8125/', b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ locale: 'zh-TW', viewport: { width: 1280, height: 800 } }), errs = [], got = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('request', q => { if (q.url().startsWith(U)) got.push([q.url().slice(U.length), q.resourceType()]); });
  await p.route('https://tiles.openfreemap.org/**', q => q.abort()); await p.route(U, q => q.fulfill({ contentType: 'text/html', body: html })); await p.route('**/config.js?*', q => q.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG=null' }));
  await p.goto(U); await p.waitForSelector('#browse'); await p.waitForFunction(() => MapView.map?.loaded() && MapView.towns.length); await p.click('#browse'); assert(await p.$$eval('#panel [data-act=list]', a => a.length) > 40); await p.waitForFunction(() => !performance.getEntriesByType('resource').every(e => !/text-/.test(e.name)));
  const code = got.filter(([, t]) => t === 'script' || t === 'stylesheet').map(x => x[0]), data = got.map(x => x[0]).filter(u => /\.json/.test(u)), tiles = got.map(x => x[0]).filter(u => /^map\/[vh].*\.(bin|webp)/.test(u));
  assert.equal(code.length, 10); assert(code.every(u => u.endsWith('?v=' + V)), code.join()); assert.deepEqual(data.sort(), ['lists/all.json', 'lists/text-zh-Hant.json', 'map/index.json', 'map/places.json'].map(u => u + '?v=' + V)); assert(tiles.length > 0 && tiles.every(u => !u.includes('?')), tiles.join());
  assert.deepEqual(errs, []); console.log('stamp: all passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
