// Where a person's data lives.
//   Signed out, or no Firebase set up: this browser's localStorage.
//   Signed in: Firestore
//     users/{uid}/docs/V_{list}  visited places of one list {items:{placeId:{d,n,t,name,lat,lng,prefecture}}}
//     users/{uid}/docs/L_{list}  a list this person made
//     users/{uid}/docs/P         preferences {saved:[listId], nick}
//     shared/{list}              a publicly shared list, without its places
//     shared/{list}/content/places  {places:[...]}
const FIREBASE_VERSION = '13.4.0';
const Store = {
  mode: 'wait', cloud: !!window.FIREBASE_CONFIG, user: null, uid: null, admin: false,
  docs: new Map(), shared: new Map(), pending: new Map(), chains: {}, off: [], onchange() {}, ontrouble() {},
  KEY: 'ashiato-v1',

  readLocal() { try { return new Map(Object.entries(JSON.parse(localStorage.getItem(this.KEY) || '{}'))); } catch { return new Map(); } },
  saveLocal() { try { localStorage.setItem(this.KEY, JSON.stringify(Object.fromEntries(this.docs))); return true; } catch { this.ontrouble('localfull'); return false; } },
  goLocal() { this.mode = 'local'; this.docs = this.readLocal(); this.onchange(); },
  ready() { return this.mode !== 'wait'; },
  canShare() { return this.mode === 'cloud'; },

  async start() {
    if (!this.cloud) return this.goLocal();
    try {
      const at = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-`;
      const [app, auth, fs] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(`${at}${n}.js`)));
      this.A = auth; this.F = fs; const a = app.initializeApp(window.FIREBASE_CONFIG); this.auth = auth.getAuth(a); this.db = fs.getFirestore(a);
      window.FIREBASE_READY?.(this); // tests connect the emulators here
    } catch (e) { console.error(e); this.cloud = false; this.goLocal(); return this.ontrouble('cloud'); }
    const { query, collection, orderBy, limit, onSnapshot } = this.F;
    onSnapshot(query(collection(this.db, 'shared'), orderBy('updated', 'desc'), limit(200)), s => {
      const extra = [...this.shared].filter(([, m]) => m.extra);
      this.shared = new Map([...extra, ...s.docs.map(d => [d.id, this.meta(d)])]); this.onchange();
    }, e => console.warn(e));
    this.A.onAuthStateChanged(this.auth, u => this.signedIn(u));
  },
  meta(d, extra) { const m = d.data(); return { ...m, updated: m.updated?.toMillis?.() || 0, extra }; },

  signedIn(u) {
    this.off.forEach(f => f()); this.off = []; this.pending.clear(); this.chains = {}; this.admin = false; this.user = u; this.uid = u?.uid || null;
    if (!u) return this.goLocal();
    this.mode = 'wait'; this.docs = new Map(); this.onchange();
    const { doc, getDoc, collection, onSnapshot } = this.F, me = u.uid;
    getDoc(doc(this.db, 'admins', me)).then(d => { if (this.uid === me && d.exists()) { this.admin = true; this.onchange(); } }).catch(() => {});
    const slow = setTimeout(() => { if (this.mode === 'wait') this.ontrouble('slow'); }, 10000);
    this.off.push(() => clearTimeout(slow), onSnapshot(collection(this.db, 'users', me, 'docs'), { includeMetadataChanges: true }, s => {
      const m = new Map(s.docs.map(d => [d.id, d.data()]));
      for (const [k, v] of this.pending) v === null ? m.delete(k) : m.set(k, v);
      this.docs = m;
      if (!s.metadata.fromCache && this.mode === 'wait') { clearTimeout(slow); this.mode = 'cloud'; this.adoptLocal(); }
      this.onchange();
    }, e => { console.error(e); clearTimeout(slow); if (this.mode === 'wait') { this.goLocal(); this.ontrouble('cloud'); } else this.ontrouble('lost'); }));
  },
  async signIn() { try { await this.A.signInWithPopup(this.auth, new this.A.GoogleAuthProvider()); return true; } catch (e) { if (!/popup-closed|cancelled-popup/.test(e?.code || '')) { console.error(e); this.ontrouble(/popup-blocked/.test(e?.code || '') ? 'popup' : 'signin'); } return false; } },
  signOut() { return this.A.signOut(this.auth); },

  // What was recorded in this browser before signing in joins the account. Cloud records win; followed lists are put together.
  async adoptLocal() {
    const l = this.readLocal(); if (!l.size) return; const all = [], me = this.uid;
    for (const [k, v] of l) { const cur = this.docs.get(k);
      if (k.startsWith('V_')) all.push(this.write(k, { items: { ...v.items, ...(cur?.items || {}) } }));
      else if (k === 'P' && cur) { const a = x => Array.isArray(x?.saved) ? x.saved : []; all.push(this.write(k, { ...v, ...cur, saved: [...new Set([...a(cur), ...a(v)])] })); }
      else if (!cur) all.push(this.write(k, v)); }
    if ((await Promise.all(all)).every(Boolean) && this.uid === me) try { localStorage.removeItem(this.KEY); } catch {}
  },

  // Resolves true once saved. Writes to one document go out one at a time.
  write(id, data) {
    if (!this.ready()) { this.ontrouble('wait'); return Promise.resolve(false); }
    data = data && JSON.parse(JSON.stringify(data)); // Firestore refuses undefined
    if (data && new Blob([JSON.stringify(data)]).size > 900000) { this.ontrouble('big'); return Promise.resolve(false); }
    const before = this.docs.get(id), me = this.uid;
    data ? this.docs.set(id, data) : this.docs.delete(id);
    if (this.mode === 'local') { const ok = this.saveLocal(); if (!ok) before ? this.docs.set(id, before) : this.docs.delete(id); return Promise.resolve(ok); }
    this.pending.set(id, data);
    const { doc, setDoc, deleteDoc } = this.F, ref = doc(this.db, 'users', me, 'docs', id);
    const run = async () => {
      const late = setTimeout(() => this.ontrouble('offline'), 8000);
      try { await (data ? setDoc(ref, data) : deleteDoc(ref)); return true; }
      catch (e) {
        console.error(e); if (this.uid !== me) return false;
        if (this.pending.get(id) === data) before ? this.docs.set(id, before) : this.docs.delete(id);
        this.ontrouble(e?.code === 'resource-exhausted' ? 'full' : 'save'); this.onchange(); return false;
      } finally { clearTimeout(late); if (this.uid === me && this.pending.get(id) === data) this.pending.delete(id); }
    };
    return this.chains[id] = (this.chains[id] || Promise.resolve()).then(run);
  },

  nick() { return (this.docs.get('P')?.nick || this.user?.displayName || '').slice(0, 40); },
  async publish(list) {
    const { doc, writeBatch, serverTimestamp } = this.F, b = writeBatch(this.db), ref = doc(this.db, 'shared', list.id);
    b.set(ref, { owner: this.uid, ownerName: this.nick(), name: list.name, description: (list.description || '').slice(0, 2000), count: list.places.length, updated: serverTimestamp() });
    b.set(doc(ref, 'content', 'places'), JSON.parse(JSON.stringify({ places: list.places })));
    await b.commit();
  },
  async unpublish(id) {
    const { doc, getDoc, writeBatch } = this.F, b = writeBatch(this.db), ref = doc(this.db, 'shared', id);
    if (!(await getDoc(ref)).exists()) return void this.shared.delete(id); // an admin already took it down
    b.delete(doc(ref, 'content', 'places')); b.delete(ref); await b.commit(); this.shared.delete(id);
  },
  async fetchShared(id) { const s = await this.F.getDoc(this.F.doc(this.db, 'shared', id, 'content', 'places')); return s.exists() ? s.data().places : null; },
  // A shared list beyond the 200 newest, reached by link or saved earlier.
  async lookUp(id) {
    if (!this.db || this.shared.has(id) || !/^[\w-]{1,80}$/.test(id)) return false;
    const s = await this.F.getDoc(this.F.doc(this.db, 'shared', id)).catch(() => null); if (!s?.exists()) return false;
    this.shared.set(id, this.meta(s, true)); this.onchange(); return true;
  },
};
