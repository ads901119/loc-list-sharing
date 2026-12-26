// Sign-in, sync, sharing and firestore.rules against the Firebase emulators. Run: npm run test:cloud
const { chromium } = require('playwright'), assert = require('assert'), fs = require('fs'), path = require('path'), serve = require('./serve');
setTimeout(() => { console.error('timed out'); process.exit(1); }, 90000);
const SDK = path.dirname(require.resolve('firebase/package.json'));
(async () => {
  await serve(8124); const b = await chromium.launch(), errs = [];
  const person = async (h = '') => { const c = await b.newContext({ locale: 'zh-TW', viewport: { width: 1280, height: 800 } }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(SDK, r.request().url().split('/').pop())) }));
    await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.FIREBASE_CONFIG={apiKey:'x',authDomain:'x',projectId:'demo-loc',appId:'x'};window.FIREBASE_READY=s=>{s.A.connectAuthEmulator(s.auth,'http://127.0.0.1:9099',{disableWarnings:true});s.F.connectFirestoreEmulator(s.db,'127.0.0.1',8088)}` }));
    await p.route('https://tiles.openfreemap.org/**', r => r.abort()); await p.goto('http://localhost:8124/' + h); await p.waitForSelector('.row, .go, .top'); await p.waitForFunction(() => Store.mode !== 'wait'); return p; };
  const signIn = async (p, n) => { await p.evaluate(n => Store.A.signInWithCredential(Store.auth, Store.A.GoogleAuthProvider.credential(JSON.stringify({ sub: n, email: n + '@example.com', name: n, email_verified: true }))), n); await p.waitForFunction(() => Store.mode === 'cloud'); };
  const nap = (p, n = 500) => p.waitForTimeout(n), text = p => p.innerText('#panel');
  const a = await person('#p-hyakumeijo--hyakumeijo-057');
  // recorded before signing in, kept after
  await a.click('.go'); await nap(a); await signIn(a, 'aki'); await nap(a, 1000); assert.equal(await a.evaluate(() => localStorage.getItem('ashiato-v1')), null);
  const a2 = await person(); await signIn(a2, 'aki'); await nap(a2); assert.equal(await a2.innerText('.big >> nth=0'), '1');
  // live between devices
  await a2.click('#browse'); await a2.click('[data-act=list][data-id=taki]'); await a2.click('.stamp'); await nap(a2, 800); assert.equal(await a.evaluate(() => Object.keys(Store.docs.get('V_taki').items).length), 1);
  // lists followed before signing in join the ones the account follows already
  await a.click('#home'); await a.click('#browse'); await a.click('.fo[data-id=hyakumeijo]'); await nap(a, 800); const d = await person('#all'); await d.waitForSelector('.fo'); await d.click('.fo[data-id=taki]'); await nap(d); await signIn(d, 'aki'); await nap(d, 1000);
  for (const p of [d, a]) assert.deepEqual(await p.evaluate(() => Store.docs.get('P').saved), ['hyakumeijo', 'taki']); assert.equal(await d.evaluate(() => localStorage.getItem('ashiato-v1')), null);
  // share under a chosen name
  await a.click('#home'); await a.click('[data-act=new]'); await a.fill('#dn', '小店'); await a.click('[data-act=eadd]'); await a.fill('#en', '店 1'); await a.fill('#ec', '35, 135'); await a.click('[data-act=eok]'); await a.check('#ds'); await a.fill('#dw', '阿秋'); await a.click('[data-act=dsave]'); await nap(a, 1000);
  const id = await a.evaluate(() => location.hash.slice(6)); assert(/停止分享/.test(await text(a)));
  // a visitor without an account opens the link
  const v = await person('#list-' + id); await v.waitForSelector('.stamp'); assert(/店 1/.test(await text(v)) && /阿秋 分享/.test(await text(v)) && !/aki/.test(await text(v)));
  await v.click('[data-act=save]'); await v.click('#home'); assert(/追蹤的清單/.test(await text(v)) && /小店/.test(await text(v))); await v.click('#browse'); await v.click('[data-act=kind][data-id=pub]'); assert.equal(await v.getAttribute(`.fo[data-id="${id}"]`, 'aria-pressed'), 'true');
  await a.click('#home'); await a.click('#browse'); await a.click('[data-act=kind][data-id=pub]'); assert(/小店/.test(await text(a))); assert.equal(await a.$('.fo'), null); await a.click(`[data-act=list][data-id="${id}"]`);
  await v.click('#account'); assert(/Google/.test(await v.innerText('#dlg'))); await v.click('[data-m=x]');
  // on a phone, signing in is in the menu
  await v.setViewportSize({ width: 360, height: 740 }); assert(!await v.isVisible('#account')); assert(await v.$eval('#menu', e => e.classList.contains('dot'))); assert(await a.$eval('#menu', e => !e.classList.contains('dot'))); await v.click('#menu'); await v.click('#account'); assert(/Google/.test(await v.innerText('#dlg'))); assert(!await v.isVisible('#account')); await v.click('[data-m=x]'); await v.setViewportSize({ width: 1280, height: 800 }); assert(await v.isVisible('#account'));
  // a spot from the map added to the shared list reaches the visitor, and so does its undo
  await a.evaluate(() => MapView.onadd({ name: '店 2', lat: 35.1, lng: 135.1 })); assert(await a.isVisible('#as')); await a.click('[data-m=y]'); await nap(a, 1000); await v.click(`[data-act=list][data-id="${id}"]`); await nap(v, 800); assert(/店 2/.test(await text(v))); await a.click('#toast button'); await nap(a, 1000); assert(/店 1/.test(await text(v)) && !/店 2/.test(await text(v)));
  // rules
  const deny = async (p, what, fn, arg) => assert.equal(await p.evaluate(`(${fn})(Store.F, Store.db, ${JSON.stringify(arg)}).then(() => 'ok', e => e.code)`), 'permission-denied', what);
  const uid = await a.evaluate(() => Store.uid), c = await person(); await signIn(c, 'ben');
  for (const p of [v, c]) {
    await deny(p, 'read others', (F, db, x) => F.getDoc(F.doc(db, 'users', x.uid, 'docs', 'V_taki')), { uid });
    await deny(p, 'write others', (F, db, x) => F.setDoc(F.doc(db, 'users', x.uid, 'docs', 'V_taki'), { items: {} }), { uid });
    await deny(p, 'take over a list', (F, db, x) => F.setDoc(F.doc(db, 'shared', x.id), { owner: Store.uid || 'x', ownerName: 'x', name: 'x', description: '', count: 0, updated: F.serverTimestamp() }), { id });
    await deny(p, 'change places', (F, db, x) => F.setDoc(F.doc(db, 'shared', x.id, 'content', 'places'), { places: [] }), { id });
    await deny(p, 'delete list', (F, db, x) => F.deleteDoc(F.doc(db, 'shared', x.id)), { id });
    await deny(p, 'delete places', (F, db, x) => F.deleteDoc(F.doc(db, 'shared', x.id, 'content', 'places')), { id });
    await deny(p, 'become admin', (F, db) => F.setDoc(F.doc(db, 'admins', Store.uid || 'x'), {}), {});
    await deny(p, 'list everything', (F, db) => F.getDocs(F.collection(db, 'shared')), {});
  }
  await deny(c, 'share as someone else', (F, db, x) => F.setDoc(F.doc(db, 'shared', 'zzz'), { owner: x.uid, ownerName: '', name: 'x', description: '', count: 0, updated: F.serverTimestamp() }), { uid });
  // an admin sees the button and can take a list down
  await fetch('http://127.0.0.1:8088/v1/projects/demo-loc/databases/(default)/documents/admins?documentId=' + await c.evaluate(() => Store.uid), { method: 'POST', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' }, body: '{"fields":{}}' });
  await c.reload(); await c.waitForFunction(() => Store.mode === 'cloud' && Store.admin); await c.click('#browse'); await c.click(`[data-act=list][data-id="${id}"]`); await c.waitForSelector('[data-act=takedown]'); await c.click('[data-act=takedown]'); await c.click('[data-m=y]'); await nap(c, 800); assert.equal(await v.evaluate(() => Store.shared.size), 0);
  // the owner can still stop sharing after that, share again, and stop again
  const flip = async n => { await a.click('[data-act=share]'); await a.click('[data-m=y]'); await nap(a, 800); assert.equal(await v.evaluate(() => Store.shared.size), n); };
  await flip(0); await flip(1); await flip(0);
  // signing out leaves nothing behind
  await a.click('#account'); await a.click('[data-m=o]'); await nap(a); assert.equal(await a.evaluate(() => Store.mode + Store.docs.size), 'local0'); await a.click('#home'); assert(!/小店/.test(await text(a))); assert.equal((await a.$$('#panel [data-act=list]')).length, 0);
  assert.deepEqual(errs, []); console.log('cloud: all passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
