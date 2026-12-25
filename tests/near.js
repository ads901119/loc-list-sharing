// The visitor's position and the nearby page, with a simulated position in Kyoto. Run: npm test
const { chromium } = require('playwright'), assert = require('assert'), serve = require('./serve');
setTimeout(() => { console.error('timed out'); process.exit(1); }, 90000);
(async () => {
  await serve(8124); const U = 'http://localhost:8124/', KYOTO = { latitude: 35.0394, longitude: 135.7292, accuracy: 20 };
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  const open = async (o, h = '', init) => { const c = await b.newContext({ locale: 'zh-TW', viewport: { width: 1280, height: 800 }, ...o }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); if (init) await p.addInitScript(init); await p.route('https://tiles.openfreemap.org/**', r => r.abort()); await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG=null' })); await p.goto(U + h); await p.waitForSelector('.row, #nl, #browse'); await p.waitForFunction(() => MapView.map?.getSource('me')); return p; };
  const text = p => p.innerText('#panel'), nap = (p, n = 300) => p.waitForTimeout(n), on = { geolocation: KYOTO, permissions: ['geolocation'] };
  const metres = p => p.$$eval('#panel .km', a => a.map(e => { const n = parseFloat(e.textContent.replace(/[^\d.]/g, '')); return / km$/.test(e.textContent) ? n * 1000 : n; }));
  const sorted = a => a.every((x, i) => !i || x >= a[i - 1] - 1000);   // whole kilometres are rounded
  const known = p => p.waitForFunction(() => Geo.state === 'on'), centre = p => p.evaluate(() => { const c = MapView.map.getCenter(); return [c.lng, c.lat, MapView.map.getZoom()]; });
  const current = p => p.$$eval('nav [aria-current]', a => a.map(e => e.id).join());

  // nothing is asked until a button is pressed; then the nearest places come first and the map moves there
  const p = await open(on); await p.click('#nav-near'); assert.equal(new URL(p.url()).hash, '#near'); assert.equal(await current(p), 'nav-near');
  await nap(p); assert.equal(await p.evaluate(() => Geo.state), 'off'); assert(/允許使用位置後/.test(await text(p))); assert.equal((await metres(p)).length, 0); assert.equal(await p.getAttribute('.gps', 'aria-pressed'), 'false');
  await p.click('[data-act=locate]'); await known(p); await nap(p, 1200);
  let m = await metres(p); assert.equal(m.length, 100); assert(m[0] < 3000 && sorted(m), m.slice(0, 5).join());
  let c = await centre(p); assert(Math.abs(c[0] - 135.7292) < .3 && Math.abs(c[1] - 35.0394) < .3 && c[2] > 8, c.join()); assert.equal(await p.getAttribute('.gps', 'aria-pressed'), 'true');
  assert.deepEqual(await p.evaluate(() => MapView.meData().features.map(f => f.geometry.type)), ['Polygon', 'Point']);
  assert.deepEqual(await p.evaluate(() => { const i = MapView.map.getStyle().layers.map(l => l.id), n = x => i.indexOf(x); return [n('mea') < n('cl'), n('me') > n('ptn'), n('me') < n('sel')]; }), [true, true, true]);
  // only the flag is stored, never the position
  assert.equal(await p.evaluate(() => localStorage.getItem('ashiato-geo')), '1'); assert(!/35\.03|135\.72/.test(await p.evaluate(() => JSON.stringify({ ...localStorage }))));
  // the same place appears once; one list shows only its own places
  assert(await p.evaluate(() => { const k = [...document.querySelectorAll('#panel .row b')].map(e => e.textContent); return k.filter(x => x === '清水寺').length <= 1; }));
  await p.selectOption('#nl', 'hyakumeijo'); await nap(p, 800); assert(await p.$$eval('#panel [data-key]', a => a.length > 0 && a.every(e => e.dataset.key.startsWith('hyakumeijo/')))); assert(sorted(await metres(p)));
  assert(await p.evaluate(() => MapView.data.features.every(f => f.properties.key.startsWith('hyakumeijo/'))));
  // search and the visited filter
  await p.fill('#q', '姬路城'); await nap(p, 400); assert.equal((await metres(p)).length, 1); await p.click('[data-act=filter][data-id=done]'); assert(/沒有符合條件的地點/.test(await text(p))); await p.click('[data-act=filter][data-id=all]'); await p.fill('#q', ''); await nap(p, 400);
  // a place and back
  const first = await p.innerText('#panel .row b'); await p.click('#panel .row'); await p.waitForSelector('.go'); assert.equal(await current(p), 'nav-near'); await p.click('[data-act=goback]'); await nap(p); assert.equal(await p.inputValue('#nl'), 'hyakumeijo'); assert.equal(await p.innerText('#panel .row b'), first);
  // small movements are ignored, larger ones reorder the list, but not under a focused field
  const at = () => p.evaluate(() => Geo.at.lat);
  await p.context().setGeolocation({ ...KYOTO, latitude: 35.0395 }); await nap(p, 500); assert.equal(await at(), 35.0394);
  await p.focus('#nl'); await p.context().setGeolocation({ latitude: 34.6937, longitude: 135.5023, accuracy: 20 }); await p.waitForFunction(() => Geo.at.lat < 35); await nap(p); assert.equal(await p.innerText('#panel .row b'), first);
  await p.evaluate(() => document.activeElement.blur()); await nap(p); assert(/大坂城|大阪城/.test(await p.innerText('#panel .row b')));
  // from the map centre: the list follows the map, and stays as it was after looking at a place
  await p.click('[data-act=nearfrom][data-id=center]'); await p.evaluate(() => MapView.map.jumpTo({ center: [141.35, 43.06], zoom: 9 })); await nap(p); assert(/移動地圖/.test(await text(p))); const north = await p.innerText('#panel .row b'); assert.notEqual(north, first);
  await p.click('#panel .row'); await p.waitForSelector('.go'); await nap(p, 1000); await p.click('[data-act=goback]'); await nap(p); assert.equal(await p.innerText('#panel .row b'), north);
  // the locate button, also with the detailed map
  await p.click('.gps'); await nap(p, 1500); c = await centre(p); assert(Math.abs(c[0] - 135.5023) < .02 && Math.abs(c[2] - 12) < .1, c.join());
  await p.route('https://cyberjapandata.gsi.go.jp/**', r => r.abort()); await p.click('button.base'); await nap(p, 500); assert(await p.evaluate(() => !!MapView.map.getLayer('gsi') && !!MapView.map.getLayer('me') && !!MapView.map.getLayer('mea'))); await p.click('button.base'); await nap(p, 500);
  // nearest to me inside a list
  await p.click('#home'); await p.click('#browse'); await p.click('[data-act=list][data-id=hyakumeijo]'); assert.equal((await metres(p)).length, 0); await p.selectOption('#sort', 'me'); await nap(p); m = await metres(p); assert(m.length > 50 && sorted(m)); assert.equal(await current(p), 'nav-lists');
  // the choice of lists: all for someone without any, own and followed ones as soon as there are some, and a choice is kept
  const o = await open(on, '#near'); assert.equal(await o.inputValue('#nl'), ''); await o.click('#home'); await o.click('#browse'); await o.click('.fo[data-id=hyakumeijo]'); await nap(o); await o.click('#nav-near'); assert.equal(await o.inputValue('#nl'), 'mine');
  const castles = () => o.$$eval('#panel [data-key]', a => a.length > 0 && a.every(e => e.dataset.key.startsWith('hyakumeijo/')));
  await o.click('[data-act=locate]'); await known(o); await nap(o); assert(await castles()); await o.selectOption('#nl', ''); await nap(o); assert(!await castles()); await o.click('#home'); await o.click('#nav-near'); assert.equal(await o.inputValue('#nl'), '');
  // after a reload it goes on by itself, because it was used before and is still allowed
  await p.goto(U + '#near'); await p.reload(); await p.waitForSelector('#nl'); await known(p); await nap(p); assert((await metres(p)).length > 0);

  // refused, unsupported, outside the map
  const no = await open({}, '#near', () => { navigator.geolocation.watchPosition = (ok, bad) => { setTimeout(() => bad({ code: 1 })); return 1; }; });
  await no.click('[data-act=locate]'); await nap(no); assert(/沒有允許使用位置/.test(await text(no))); await no.click('.gps'); await nap(no); assert(/沒有允許/.test(await no.innerText('#toast'))); await no.click('.btns [data-act=nearfrom]'); await nap(no); assert((await metres(no)).length > 0);
  const none = await open({}, '#near', () => Object.defineProperty(Navigator.prototype, 'geolocation', { value: undefined })); await none.click('.gps'); await nap(none); assert(/不支援定位/.test(await text(none))); assert(/不支援定位/.test(await none.innerText('#toast')));
  const far = await open({ ...on, geolocation: { latitude: 48.8566, longitude: 2.3522, accuracy: 20 } }, '#near'), was = await centre(far); await far.click('.gps'); await known(far); await nap(far, 800); assert(/不在這張地圖的範圍內/.test(await far.innerText('#toast'))); assert.deepEqual(await centre(far), was); assert((await metres(far))[0] > 5e6);
  // phone, in the longest language
  const s = await open({ ...on, viewport: { width: 360, height: 740 }, locale: 'en-US' }, '#near'); assert.equal(await s.evaluate(() => document.documentElement.scrollWidth), 360);
  const top = await s.$$eval('#home, nav button', a => a.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top + r.height / 2), r.right]; })); assert(top.every(([y, r]) => Math.abs(y - top[0][0]) < 4 && r <= 360), JSON.stringify(top));
  assert.deepEqual(errs, []); console.log('near: all passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
