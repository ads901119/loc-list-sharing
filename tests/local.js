// The site without Firebase: everything in the browser. Run: npm test
const { chromium } = require('playwright'), assert = require('assert'), fs = require('fs'), serve = require('./serve');
setTimeout(() => { console.error('timed out'); process.exit(1); }, 90000);
(async () => {
  await serve(8123); const U = 'http://localhost:8123/';
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errs = [];
  const open = async (o, h = '') => { const c = await b.newContext({ locale: 'zh-TW', viewport: { width: 1280, height: 800 }, ...o }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG=null' })); await p.goto(U + h); await p.waitForSelector('.row, .go'); return p; };
  const text = p => p.innerText('#panel'), nap = (p, n = 250) => p.waitForTimeout(n);
  const p = await open({}, '#p-hyakumeijo--hyakumeijo-057');
  const rec = () => p.evaluate(() => Store.docs.get('V_hyakumeijo')?.items['hyakumeijo-057']);
  // record, edit note and date, and the edits survive clicking straight on another button
  await p.click('.go'); await p.waitForSelector('#vn'); await nap(p); await p.click('#vn'); await p.keyboard.type('好'); await p.click('#vd'); await p.fill('#vd', '2024-04-01');
  await p.click('[data-act=goback]', { delay: 120 }); await nap(p); let r = await rec(); assert.equal(r.d, '2024-04-01'); assert.equal(r.n, '好');
  // the same castle in the cherry blossom list counts as visited
  await p.click('[data-act=list][data-id=sakura]'); await p.fill('#q', '姬路城'); await nap(p, 400); assert.equal(await p.getAttribute('.stamp', 'aria-pressed'), 'true');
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
  for (const q of ['Himeji', '兵库 姫路城', 'hyogo himeji', '姬路城']) { await p.fill('#q', q); await nap(p, 350); assert(/姫路城/.test(await text(p)), q); }
  // overlapping approximate places open as a list
  await p.click('#home'); await p.evaluate(() => MapView.map.jumpTo({ center: [135.76811, 35.01161], zoom: 14 })); await nap(p, 2500); await p.mouse.click(850, 430); await nap(p, 600); assert(/這個位置有 \d+ 個地點/.test(await text(p)));
  // both basemaps
  await p.route('https://cyberjapandata.gsi.go.jp/**', r => r.abort()); await p.click('button.base'); await nap(p, 500); assert(await p.evaluate(() => !!MapView.map.getLayer('gsi') && !MapView.map.getLayer('r1') && !!MapView.map.getLayer('pt'))); await p.click('button.base'); await nap(p, 500); assert(await p.evaluate(() => !!MapView.map.getLayer('r1')));
  // phone
  const m = await open({ viewport: { width: 360, height: 740 }, locale: 'en-US' }); assert.equal(await m.evaluate(() => document.documentElement.scrollWidth), 360);
  if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await nap(p, 1500); await p.screenshot({ path: process.env.SHOTS + '/desk.png' }); await m.screenshot({ path: process.env.SHOTS + '/phone.png' }); }
  assert.deepEqual(errs, []); console.log('local: all passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
