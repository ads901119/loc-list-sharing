// The site without Firebase: everything in the browser. Run: npm test
const { chromium } = require('playwright'), assert = require('assert'), fs = require('fs'), serve = require('./serve');
setTimeout(() => { console.error('timed out'); process.exit(1); }, 90000);
(async () => {
  await serve(8123); const U = 'http://localhost:8123/';
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  const open = async (o, h = '') => { const c = await b.newContext({ locale: 'zh-TW', viewport: { width: 1280, height: 800 }, ...o }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG=null' })); await p.route('https://tiles.openfreemap.org/**', r => r.abort()); await p.goto(U + h); await p.waitForSelector('.row, .go, #browse'); return p; };
  const text = p => p.innerText('#panel'), nap = (p, n = 250) => p.waitForTimeout(n);
  const p = await open({}, '#p-hyakumeijo--hyakumeijo-057');
  const rec = () => p.evaluate(() => Store.docs.get('V_hyakumeijo')?.items['hyakumeijo-057']);
  // record, edit note and date, and the edits survive clicking straight on another button
  await p.click('.go'); await p.waitForSelector('#vn'); await nap(p); await p.click('#vn'); await p.keyboard.type('好'); await p.click('#vd'); await p.fill('#vd', '2024-04-01');
  await p.click('[data-act=goback]', { delay: 120 }); await nap(p); let r = await rec(); assert.equal(r.d, '2024-04-01'); assert.equal(r.n, '好');
  // the same castle in the cherry blossom list counts as visited
  await p.click('#browse'); await p.click('[data-act=list][data-id=sakura]'); await p.fill('#q', '姬路城'); await nap(p, 400); assert.equal(await p.getAttribute('.stamp', 'aria-pressed'), 'true');
  // export, wipe, import
  await p.click('#nav-log'); await p.click('[data-act=export]'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-m=csv]')]);
  const csv = fs.readFileSync(await d.path(), 'utf8'); assert(/姫路城/.test(csv) && /2024-04-01/.test(csv));
  await p.click('.stamp'); await nap(p); assert.equal(await rec(), undefined);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-act=import]')]); await fc.setFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(csv + 'x,x,,不存在,,,,,\r\n') });
  await nap(p); assert(/不存在/.test(await p.innerText('#dlg'))); await p.click('[data-m=y]'); await nap(p); assert.equal((await rec()).n, '好');
  await p.reload(); await p.waitForSelector('.row'); assert.equal((await rec()).d, '2024-04-01');
  // own list: from a Google Maps address and from the map
  await p.click('#home'); await p.click('[data-act=new]'); await p.fill('#dn', '我的京都'); await p.click('[data-act=eadd]'); await p.fill('#en', 'A <b>'); await p.fill('#ec', 'https://www.google.com/maps/place/x/@35.1,135.2,15z/data=!3d35.0116!4d135.7681'); await p.click('[data-act=eok]');
  await p.click('[data-act=eadd]'); await p.fill('#en', 'B'); await p.click('[data-act=pick]'); await nap(p, 1500); await p.mouse.click(900, 450); await nap(p); assert(/^\d+\.\d+, \d+\.\d+$/.test(await p.inputValue('#ec'))); await p.click('[data-act=eok]');
  await p.click('#home'); assert(await p.isVisible('#dlg')); await p.click('[data-m=x]'); await p.click('[data-act=dsave]'); await nap(p); assert(/A <b>/.test(await text(p))); assert(/0 \/ 2/.test(await text(p)));
  await p.click('[data-act=share]'); assert(/沒有開啟公開分享/.test(await p.innerText('#toast')));
  // languages and search
  for (const [l, w] of [['en', 'My lists'], ['ja', 'マイリスト'], ['zh-Hans', '我的清单'], ['zh-Hant', '我的清單']]) { await p.selectOption('#lang', l); await p.click('#home'); assert((await text(p)).includes(w), l); }
  await p.click('#browse'); for (const q of ['Himeji', '兵库 姫路城', 'hyogo himeji', '姬路城']) { await p.fill('#q', q); await nap(p, 350); assert(/姫路城/.test(await text(p)), q); }
  // overlapping approximate places open as a list
  await p.click('#home'); await p.click('#browse'); await p.evaluate(() => MapView.map.jumpTo({ center: [135.76811, 35.01161], zoom: 14 })); await nap(p, 2500); await p.mouse.click(850, 430); await nap(p, 600); assert(/這個位置有 \d+ 個地點/.test(await text(p)));
  // both basemaps
  await p.route('https://cyberjapandata.gsi.go.jp/**', r => r.abort()); await p.click('button.base'); await nap(p, 500); assert(await p.evaluate(() => !!MapView.map.getLayer('gsi') && !MapView.map.getLayer('r1') && !!MapView.map.getLayer('pt'))); await p.click('button.base'); await nap(p, 500); assert(await p.evaluate(() => !!MapView.map.getLayer('r1')));
  // street detail: nothing is asked for before zoom 11; without it our own map goes on at every zoom, with it our own roads and names stop at 12
  const s = await open({}), asked = []; s.on('request', r => { if (/openfreemap/.test(r.url())) asked.push(r.url()); }); await s.waitForFunction(() => MapView.map?.getLayer('r1')); const see = () => s.evaluate(() => { const m = MapView.map, z = i => m.getLayer(i)?.maxzoom ?? 24; return { osm: MapView.osm, road: z('r1'), town: z('town'), streets: m.getStyle().layers.filter(l => l.source === 'o').length }; });
  await s.evaluate(() => MapView.map.jumpTo({ center: [135.7588, 34.9858], zoom: 10.5 })); await nap(s, 500); assert.deepEqual(asked, []); await s.evaluate(() => MapView.map.jumpTo({ zoom: 16 })); await nap(s, 1500); assert(asked.length > 0); assert.deepEqual(await see(), { osm: 0, road: 24, town: 24, streets: 0 });
  assert(await s.evaluate(() => MapView.map.queryRenderedFeatures({ layers: ['r1', 'r2', 'r3', 'rail'] }).length) > 0);
  await s.route('https://tiles.openfreemap.org/**', r => r.fulfill(/planet$/.test(r.request().url()) ? { headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, attribution: 'OpenFreeMap' }) } : { headers: { 'access-control-allow-origin': '*' }, contentType: 'application/x-protobuf', body: Buffer.alloc(0) }));
  await s.evaluate(() => { MapView.retry = 0; MapView.map.jumpTo({ zoom: 15 }); }); await s.waitForFunction(() => MapView.osm === 2); const now = await see(); assert(now.streets > 20); assert.equal(now.road, 12); assert.equal(now.town, 12);
  assert(await s.evaluate(() => { const i = MapView.map.getStyle().layers.map(l => l.id); return ['o-water', 'o-build', 'o-minor', 'o-road2', 'o-stop', 'o-place1'].every(x => i.includes(x) && i.indexOf(x) < i.indexOf('cl')); }));
  // a new visitor: nothing on home or on the map, only the way to all lists; a search covers everything
  const n = await open({}), feats = () => n.evaluate(() => MapView.data.features.length), top = () => n.evaluate(() => document.querySelector('#panel').scrollTop), kind = k => n.click(`[data-act=kind][data-id=${k}]`), rows = () => n.$$eval('#panel [data-act=list]', a => a.length);
  await n.waitForFunction(() => MapView.map?.getSource('p')); assert.equal(await rows(), 0); assert.equal(await feats(), 0); await n.fill('#q', '姬路城'); await nap(n, 350); assert(/姫路城/.test(await text(n))); assert.equal(await n.$('[data-act=searchall]'), null); await n.fill('#q', ''); await nap(n, 350);
  // all lists: the switch, follow buttons, back to the same scroll position, also with the browser's own back button
  await n.click('#browse'); assert.equal(new URL(n.url()).hash, '#all'); const total = await rows(); assert(total > 40); assert(await feats() > 1000); await kind('pub'); assert.equal(await rows(), 0); assert(/還沒有人分享清單/.test(await text(n))); await kind('builtin'); assert.equal(await rows(), total);
  await n.evaluate(() => { document.querySelector('#panel').scrollTop = 1500; }); const list = await n.evaluate(() => { const r = document.querySelector('#panel').getBoundingClientRect(); return [...document.querySelectorAll('.fo')].find(e => { const b = e.getBoundingClientRect(); return b.top > r.top + 100 && b.bottom < r.bottom; }).dataset.id; }), at = await top();
  const fo = `.fo[data-id="${list}"]`; assert((await n.$eval(fo, e => e.offsetHeight)) >= 44); await n.click(fo); await nap(n); assert.equal(await n.getAttribute(fo, 'aria-pressed'), 'true'); assert.equal(await top(), at); assert.equal(new URL(n.url()).hash, '#all');
  await n.click(`[data-act=list][data-id="${list}"]`); assert(/‹ 全部清單/.test(await text(n)) && /取消追蹤/.test(await text(n))); await n.click('.back'); await nap(n); assert.equal(await top(), at); assert.equal(await n.getAttribute('[data-act=kind][data-id=builtin]', 'aria-pressed'), 'true');
  await n.click(`[data-act=list][data-id="${list}"]`); await n.goBack(); await nap(n); assert.equal(await top(), at);
  // home and the map show what is followed, also after a reload; a search there can go on to all lists
  await n.click('#home'); assert.equal(await rows(), 1); assert(/追蹤的清單/.test(await text(n))); const few = await feats(); assert(few > 0 && few < 200); await n.reload(); await n.waitForSelector('#panel [data-act=list]'); assert.equal(await rows(), 1);
  const word = [...await n.innerText('#panel [data-act=list] b')].slice(0, 2).join(''); await n.fill('#q', word); await nap(n, 350); assert.equal(await rows(), 1); await n.click('[data-act=searchall]'); assert.equal(await n.inputValue('#q'), word); assert(await rows() >= 1); await n.click('#home');
  await n.click(`[data-act=list][data-id="${list}"]`); assert(/‹ 我的清單/.test(await text(n))); await n.click('.back'); assert.equal(await rows(), 1);
  // a visit does not follow a list, and unfollowing keeps the visit
  await n.click(`[data-act=list][data-id="${list}"]`); await n.click('.stamp'); await nap(n); await n.click('[data-act=save]'); await nap(n); await n.click('#home'); assert.equal(await rows(), 0); assert.equal(await n.innerText('.big >> nth=0'), '1'); await n.click('#nav-log'); assert.equal((await n.$$('.stamp')).length, 1);
  const link = await open({}, '#list-taki'); assert(/‹ 全部清單/.test(await text(link))); await link.click('.back'); assert.equal(new URL(link.url()).hash, '#all');
  // phone
  const m = await open({ viewport: { width: 360, height: 740 }, locale: 'en-US' }); assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 360); assert(await m.$eval('#browse', e => e.getBoundingClientRect().bottom) < 660); await m.click('#browse'); assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 360); assert(await m.$$eval('.seg button', a => a.every(e => e.scrollWidth <= e.clientWidth)));
  if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await nap(p, 1500); await p.screenshot({ path: process.env.SHOTS + '/desk.png' }); await m.screenshot({ path: process.env.SHOTS + '/phone.png' }); }
  assert.deepEqual(errs, []); console.log('local: all passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
