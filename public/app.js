'use strict';
{
const SITE = location.origin + location.pathname;
const Lists = new Map();            // id -> {id,name,description,places,kind:'builtin'|'mine'|'pub',owner,count,loaded}
let Gaz = [], groups = new Map(), byKey = new Map(), visited = new Map(), booted = false;
const S = { view: 'home', list: null, place: null, q: '', all: false, filter: 'all', pref: '', sort: 'order', n: 100, back: null, base: { view: 'home' }, near: { list: null, from: 'me', at: null }, kind: 'all', group: '', from: null, keys: [], draft: null, edit: null };
const panel = $('#panel');
const keyOf = (l, p) => l + '/' + p;

// ---------- data ----------
const LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja'];
const words = o => { const r = {}; for (const k of LANGS) { const x = o?.[k]; if (x && typeof x === 'object') { const e = {}; for (const f of ['name', 'description']) if (typeof x[f] === 'string' && x[f]) e[f] = x[f]; if (e.name || e.description) r[k] = e; } } return Object.keys(r).length ? r : undefined; };
function clean(raw, id) {
  const seen = new Set();
  const places = (Array.isArray(raw?.places) ? raw.places : []).filter(p => p && p.name).map(p => {
    let pid = String(p.id || rid()); if (seen.has(pid)) pid = rid(); seen.add(pid);
    const s = v => typeof v === 'string' ? v : '';
    const o = { id: pid, name: String(p.name), prefecture: s(p.prefecture), address: s(p.address), lat: coord(p.lat, 90), lng: coord(p.lng, 180), description: s(p.description), source_url: httpUrl(s(p.source_url)), coord_precision: p.coord_precision === 'approximate' ? 'approximate' : p.coord_precision === 'exact' ? 'exact' : null, coord_level: ['site', 'district', 'municipality', 'segment'].includes(p.coord_level) ? p.coord_level : null, i18n: words(p.i18n) };
    if (o.lat == null || o.lng == null) o.lat = o.lng = null;
    return o; });
  return { id, name: String(raw?.name || T('未命名清單')), description: String(raw?.description || ''), source_urls: (raw?.source_urls || []).map(httpUrl).filter(Boolean), places, i18n: words(raw?.i18n) };
}
function bind(l) { for (const p of l.places) { p.list = l.id; p.key = keyOf(l.id, p.id); p.s = norm([p.name, prefs(p.prefecture, 1), p.address, ...LANGS.map(k => p.i18n?.[k]?.name || '')].join(' ')); p.sn = norm(p.name); } l.count = l.places.length; l.loaded = true; return l; }

// Only the town, the district or a stretch of railway is known: drawn as a hollow circle.
const vague = p => ['municipality', 'district', 'segment'].includes(p.coord_level);
// The same place can be in several lists (富士山 is in three mountain lists). Same name within 3 km counts as one place,
// or within 15 km in the same prefecture when one of them is only known to the town.
const near = (a, b) => { const d = km(a, b); return d < 3 || (d < 15 && (vague(a) || vague(b)) && prefsOf(a).some(x => prefsOf(b).includes(x))); };
const same = (o, p) => has(o) && has(p) ? near(o, p) : !!p.prefecture && o.prefecture === p.prefecture;
function index() {
  byKey = new Map(); groups = new Map(); visited = new Map(); const buckets = new Map();
  const add = p => { byKey.set(p.key, p); const b = buckets.get(p.sn) || []; if (!b.length) buckets.set(p.sn, b);
    const g = b.find(g => g.some(o => same(o, p)));
    if (g) { g.push(p); groups.set(p.key, g); } else { const n = [p]; b.push(n); groups.set(p.key, n); } };
  for (const l of Lists.values()) if (l.loaded) l.places.forEach(add);
  for (const [id, d] of Store.docs) if (id.startsWith('V_')) for (const [pid, r] of Object.entries(d.items || {})) {
    const k = keyOf(id.slice(2), pid);
    if (!byKey.has(k)) add({ id: pid, list: id.slice(2), key: k, gone: true, name: r.name || pid, prefecture: r.prefecture || '', address: '', description: '', lat: coord(r.lat, 90), lng: coord(r.lng, 180), sn: norm(r.name), s: norm(r.name + ' ' + (r.prefecture || '')) });
    const g = groups.get(k), old = visited.get(g); if (!old || (r.d || '') > (old.d || '')) visited.set(g, r);
  }
}
const rec = p => visited.get(groups.get(p.key));
const done = l => l.places.reduce((n, p) => n + (rec(p) ? 1 : 0), 0);

function syncLists() {
  for (const [id, l] of Lists) if (l.kind === 'mine' && !Store.docs.has('L_' + id)) Lists.delete(id);
  for (const [id, d] of Store.docs) if (id.startsWith('L_')) { const lid = id.slice(2); Lists.set(lid, Object.assign(bind(clean(d, lid)), { kind: 'mine', shared: !!d.shared })); }
  const live = new Set();
  for (const [lid, m] of Store.shared) {
    const cur = Lists.get(lid); if (m.owner === Store.uid || cur && cur.kind !== 'pub') continue; live.add(lid);
    if (!cur || cur.updated !== m.updated) Lists.set(lid, { id: lid, name: String(m.name || ''), description: String(m.description || ''), count: +m.count || 0, updated: m.updated, places: cur?.places || [], source_urls: [], loaded: !!cur?.loaded, stale: true, kind: 'pub', owner: m.owner, ownerName: String(m.ownerName || '') });
  }
  for (const [id, l] of Lists) if (l.kind === 'pub' && !live.has(id)) Lists.delete(id);
  for (const id of [...saved(), S.list].filter(Boolean)) Lists.has(id) ? want(id) : seek(id);
}
const saved = () => { const s = Store.docs.get('P')?.saved; return Array.isArray(s) ? s : []; };
// A list that is not among the newest shared ones is looked up once by its id.
const sought = new Set();
function seek(id) { if (!booted || !Store.ready() || sought.has(id)) return; sought.add(id); Store.lookUp(id).then(ok => { if (!ok && S.list === id) render(); }); }
async function want(id) {
  const l = Lists.get(id); if (!l || l.kind !== 'pub' || !l.stale || l.busy) return; l.busy = true;
  try { const d = await Store.fetchShared(id); if (Lists.get(id) !== l) return;
    if (d) { l.places = clean({ places: d }, id).places; bind(l); } l.stale = false; refresh(); if (S.view === 'list' && S.list === id) MapView.fit(l.places);
  } catch { l.err = true; if (S.list === id) render(); } finally { l.busy = false; }
}
async function loadBuiltin() {
  for (const l of await (await getFile('lists/all.json')).json()) Lists.set(l.id, Object.assign(bind(clean(l, l.id)), { kind: 'builtin', group: l.group, sample: l.sample }));
}
// The introductions of the built-in places are most of the data, so they come after the lists: only the language in use, or every language before a place is copied or exported.
const texts = {}, lost = new Set(), wordless = p => Lists.get(p.list)?.kind === 'builtin' && !texts[LANG]?.done && !lost.has(LANG);
const text = (k = LANG) => texts[k] ||= (lost.delete(k), getFile(`lists/text-${k}.json`)).then(r => r.json()).then(d => {
  for (const l of Lists.values()) if (l.kind === 'builtin') for (const p of l.places) { const t = d[l.id]?.[p.id]; if (typeof t !== 'string') continue; ((p.i18n ||= {})[k] ||= {}).description = t; if (k === 'zh-Hant') p.description = t; }
  texts[k].done = true; if (S.view === 'place') redraw(); }).catch(e => { delete texts[k]; lost.add(k); if (S.view === 'place') redraw(); throw e; });
async function whole(then) {
  if (LANGS.every(k => texts[k]?.done)) return then();
  const at = () => [S.view, S.list, S.place].join(), was = at(); toast(T('正在載入介紹…'));
  try { await Promise.all(LANGS.map(k => text(k))); } catch { return toast(T('介紹沒有載入，請檢查網路後再試一次。')); }
  if (at() === was) { $('#toast').hidden = true; then(); }
}

// ---------- records ----------
async function mark(p, r) {
  const items = { ...(Store.docs.get('V_' + p.list)?.items || {}) };
  items[p.id] = { d: r.d ?? today(), n: r.n ?? '', t: new Date().toISOString(), name: p.name, prefecture: p.prefecture, lat: p.lat, lng: p.lng };
  const j = Store.write('V_' + p.list, { items }); refresh(); return j;
}
async function unmark(p) {
  const undo = [], g = groups.get(p.key) || [p], old = rec(p);
  for (const m of g) { const id = 'V_' + m.list, d = Store.docs.get(id); if (d?.items?.[m.id]) { undo.push([id, m.id, d.items[m.id]]); const items = { ...d.items }; delete items[m.id]; Store.write(id, Object.keys(items).length ? { items } : null); } }
  refresh();
  toast(T('已取消「{0}」的紀錄', pn(p)), old && (() => { for (const [id, pid, r] of undo) Store.write(id, { items: { ...(Store.docs.get(id)?.items || {}), [pid]: r } }); refresh(); }));
}
async function toggle(p) {
  if (!Store.ready()) return toast(T('還在讀取你的紀錄，請稍候再試。'));
  if (rec(p)) return unmark(p);
  if (await mark(p, {}) === true) toast(T('已記錄去過「{0}」', pn(p)), () => unmarkQuiet(p));
}
const unmarkQuiet = p => { unmark(p); $('#toast').hidden = true; };

// ---------- filtering ----------
function hits(ps) {
  const q = norm(S.q), t = S.q.trim().split(/\s+/).map(norm).filter(Boolean);
  let r = ps.filter(p => (!t.length || t.every(x => p.s.includes(x))) && (S.filter === 'all' || !!rec(p) === (S.filter === 'done')) && (!S.pref || prefsOf(p).includes(S.pref)));
  if (S.sort === 'pref') { const o = p => { const i = PREFS.indexOf(prefsOf(p)[0]); return i < 0 ? 99 : i; }; r = [...r].sort((a, b) => o(a) - o(b)); }
  if (S.sort === 'near' && MapView.map) { const c = MapView.map.getCenter(); r = [...r].sort((a, b) => (has(a) ? km(a, c) : 1e9) - (has(b) ? km(b, c) : 1e9)); }
  if (S.sort === 'me' && Geo.at) r = byDist(r, Geo.at);
  if (q && S.sort === 'order') r = [...r].sort((a, b) => (b.sn.startsWith(q) - a.sn.startsWith(q)));
  return r;
}
const uniq = ps => { const s = new Set(); return ps.filter(p => { const g = groups.get(p.key); return s.has(g) ? false : s.add(g); }); };
// Home shows the lists a person made and the ones they follow (built-in or shared); the page of all lists shows the rest.
const own = () => [...Lists.values()].filter(l => l.kind === 'mine');
const followed = () => saved().map(id => Lists.get(id)).filter(l => l && l.kind !== 'mine');
const isMine = l => !!l && (l.kind === 'mine' || saved().includes(l.id));
const myLists = () => [...own(), ...followed()].filter(l => l.loaded);
const starter = () => !own().length && !followed().length;   // nothing made or followed yet
const openLists = () => [...Lists.values()].filter(l => l.loaded && (l.kind !== 'pub' || saved().includes(l.id)));
// The headings of the built-in lists (data/groups.json).
const groupNames = () => ({ mountain: T('山岳'), onsen: T('溫泉、住宿'), water: T('水、海岸'), plant: T('花木、森林'), nature: T('自然、里山'), view: T('風景、觀光'), history: T('歷史、文化'), town: T('建築、公園、道路'), food: T('美食、購物、參觀') });
const grouped = ls => Object.entries(groupNames()).map(([k, t]) => [k, t, ls.filter(l => l.group === k)]).filter(x => x[2].length);
const groupPick = () => S.kind === 'pub' ? '' : S.group;
const allPlaces = () => openLists().flatMap(l => l.places), myPlaces = () => myLists().flatMap(l => l.places);
const byDist = (ps, c) => ps.map(p => [has(p) ? km(p, c) : 1e9, p]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
// The nearby page: one list, the person's own and followed ones ('mine') or all of them (''), measured from the visitor or from the map centre. The centre is kept while a place
// is open, because opening a place moves the map. Of the same place in several lists, one with an exact position goes first.
const nearPick = () => { const c = S.near.list, my = myLists().length; return c === '' || c === 'mine' && my || c && openLists().some(l => l.id === c) ? c : my ? 'mine' : ''; };
const nearList = () => { const c = nearPick(); return openLists().find(l => l.id === c); };
const nearPlaces = () => { const l = nearList(), ps = hits(l ? l.places : nearPick() ? myPlaces() : allPlaces()).filter(has); return l ? ps : uniq([...ps.filter(p => !vague(p)), ...ps.filter(vague)]); };
const nearAt = () => S.near.from === 'me' ? Geo.at : S.near.at ||= MapView.map?.getCenter() || null;
function fitNear() { const at = Geo.at; if (S.view === 'near' && S.near.from === 'me' && MapView.covers(at)) MapView.fit([at, ...byDist(nearPlaces(), at).slice(0, 8)]); }
const cur = () => Lists.get(S.list);
function scope() {
  if (S.view === 'edit') return [];
  if (S.base.view === 'list') return hits(cur()?.places || []);
  if (S.base.view === 'log') return [...visited.keys()].map(g => g[0]);
  if (S.base.view === 'near') return nearPlaces();
  if (S.base.view === 'all' && groupPick() && !S.q.trim()) return uniq(hits(openLists().filter(l => l.group === groupPick()).flatMap(l => l.places)));
  return uniq(hits(S.base.view === 'all' || S.q.trim() && starter() ? allPlaces() : myPlaces()));
}
let lastFeat = '';
function drawMap() {
  let ps = scope(); if (S.view === 'edit' && S.draft) ps = S.draft.places.map(p => ({ ...p, key: 'draft/' + p.id }));
  const f = ps.filter(has).map(p => ({ type: 'Feature', properties: { key: p.key, n: pn(p), v: groups.has(p.key) && !!rec(p), a: vague(p) }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }));
  const sig = f.map(x => x.properties.key + x.properties.v + x.properties.n + x.geometry.coordinates).join(); if (sig === lastFeat) return; lastFeat = sig; MapView.show(f);
}

// ---------- views ----------
const pct = (a, b) => b ? a / b * 100 : 0;
const author = l => l.ownerName || T('其他使用者');
function listRow(l, follow) {
  const n = l.loaded ? done(l) : 0, on = isMine(l);
  const row = `<button class="row" data-act="list" data-id="${esc(l.id)}"><span class="t"><b lang="${la(l)}">${esc(pn(l))}</b>${l.kind === 'pub' ? `<small>${esc(T('{0} 分享', author(l)))}</small>` : l.shared ? `<small>${T('已公開分享')}</small>` : ''}<span class="bar"><i style="width:${pct(n, l.count)}%"></i></span></span><span class="num">${l.loaded ? `<i>${n}</i> / ` : ''}${l.count ?? ''}</span></button>`;
  return follow === true && l.kind !== 'mine' ? `<div class="pl fl">${row}<button class="b fo" data-act="save" data-id="${esc(l.id)}" aria-pressed="${on}" aria-label="${esc(T('追蹤「{0}」', pn(l)))}">${on ? T('追蹤中') : T('追蹤')}</button></div>` : row;
}
function far(p, at) {
  const d = km(p, at), m = Math.round(d * 100) * 10; if (vague(p)) return T('約 {0}', Math.max(1, Math.round(d)) + ' km');
  return m < 1000 ? m + ' m' : (d < 9.95 ? d.toFixed(1) : Math.round(d)) + ' km';
}
const geoText = () => ({ off: T('允許使用位置後，會依照離你的距離排序。位置只在這個頁面使用，不會儲存或上傳。'), wait: T('正在取得目前位置…'), denied: T('瀏覽器沒有允許使用位置。請在瀏覽器的網站設定裡允許，或改用地圖中心。'), fail: T('現在取不到位置，請再試一次，或改用地圖中心。'), none: T('這個瀏覽器不支援定位，請改用地圖中心。') }[Geo.state] || '');
function placeRow(p, showList, at) {
  const r = rec(p), g = groups.get(p.key) || [p], names = [...new Set(g.map(x => Lists.get(x.list)).filter(Boolean).map(pn))];
  const sub = [prefs(p.prefecture), showList ? names.join(sepr()) : '', r?.d ? r.d.replaceAll('-', '/') : '', has(p) ? '' : T('沒有座標')].filter(Boolean).join('　');
  return `<div class="pl"><button class="stamp" data-act="toggle" data-key="${esc(p.key)}" aria-pressed="${!!r}" aria-label="${r ? T('取消去過') : T('標記去過')}：${esc(pn(p))}"><i>済</i></button><button class="row" data-act="place" data-key="${esc(p.key)}"><span class="t"><b lang="${la(p)}">${esc(pn(p))}</b><small>${esc(sub)}</small></span>${at && has(p) ? `<span class="km">${esc(far(p, at))}</span>` : ''}</button></div>`;
}
const more = n => n > S.n ? `<p class="pad"><button class="b" data-act="more">${T('再顯示 {0} 個（還有 {1} 個）', Math.min(200, n - S.n), n - S.n)}</button></p>` : '';
const section = (t, ls, extra = '', follow = false) => ls.length || extra ? `<div class="sec"><h2>${t}</h2>${extra}</div>${ls.map(l => listRow(l, follow)).join('')}` : '';
const status = () => Store.mode === 'local' && booted ? `<p class="note">${Store.cloud ? T('紀錄目前只存在這個瀏覽器。登入後可以跨裝置同步，也可以公開分享清單。') : T('紀錄和清單只存在這個瀏覽器，換裝置看不到。請記得匯出備份。')}</p>` : '';
const seg = () => `<div class="seg" role="group" aria-label="${T('篩選')}">${[['all', T('全部')], ['todo', T('還沒去')], ['done', T('去過')]].map(([k, t]) => `<button data-act="filter" data-id="${k}" aria-pressed="${S.filter === k}">${t}</button>`).join('')}</div>`;

const credits = () => `<p class="pad small mute">${T('內建清單的資料來源：')}<a href="https://ja.wikipedia.org/" target="_blank" rel="noopener">Wikipedia</a>（<a href="https://creativecommons.org/licenses/by-sa/4.0/deed" target="_blank" rel="noopener">CC BY-SA 4.0</a>）、<a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a>（CC0）、© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors（ODbL）、<a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noopener">Overture Maps Foundation</a>、<span lang="ja">「大字・町丁目位置参照情報 国土交通省」、「国土数値情報（国有林野データ）国土交通省」（CC BY 4.0）、国土地理院</span>、<a href="https://j100s.com/" target="_blank" rel="noopener">j100s.com</a></p>`;

const V = {
  home() {
    if (S.q.trim()) return V.search();
    const mine = own(), fav = followed(), none = starter(), wait = none && !(booted && Store.ready()), browse = `<button class="b p" data-act="all" id="browse">${T('瀏覽全部清單')}</button>`;
    return status() + `<div class="top"><div class="stats"><div><span class="big">${visited.size}</span><span>${T('去過的地點')}</span></div><div><span class="big" style="color:var(--ink)">${uniq(myPlaces()).length}</span><span>${T('清單裡的地點')}</span></div></div>
      ${wait ? `<p class="mute">${T('正在載入清單…')}</p>` : none ? `<p>${T('首頁只會顯示你建立和追蹤的清單。先瀏覽全部清單，追蹤有興趣的，或建立自己的清單。')}</p>` : ''}<div class="btns">${browse}${none && !wait ? `<button class="b" data-act="new">${T('建立清單')}</button>` : ''}</div></div>`
      + (none ? '' : section(T('我的清單'), mine, `<button class="b" data-act="new">${T('建立清單')}</button>`) + (mine.length ? '' : `<p class="pad mute small" style="padding-top:0">${T('把想去的地方做成自己的清單，也可以從任何地點頁面加入。')}</p>`) + section(T('追蹤的清單'), fav))
      + (fav.some(l => l.kind === 'builtin') ? credits() : '');
  },
  all() {
    if (S.q.trim()) return V.search();
    const L = [...Lists.values()], k = S.kind, G = grouped(L.filter(l => l.kind === 'builtin')), g = groupPick(), pub = [...own().filter(l => l.shared), ...L.filter(l => l.kind === 'pub')];
    return `<div class="top"><h1>${T('全部清單')}</h1><div class="seg" role="group" aria-label="${T('篩選')}">${[['all', T('全部')], ['builtin', T('內建')], ['pub', T('使用者分享')]].map(([x, t]) => `<button data-act="kind" data-id="${x}" aria-pressed="${k === x}">${t}</button>`).join('')}</div>${k === 'pub' || !G.length ? '' : `<select id="grp" aria-label="${T('類別')}"><option value="">${T('全部類別')}</option>${G.map(([x, t, a]) => `<option value="${x}" ${x === g ? 'selected' : ''}>${t} (${a.length})</option>`).join('')}</select>`}${L.some(l => l.sample) ? `<p class="small mute">${T('內建清單目前只放了少數範例地點，完整資料整理中。')}</p>` : ''}</div>`
      + (k === 'pub' ? '' : G.filter(([x]) => !g || x === g).map(([, t, a]) => section(t, a, '', true)).join(''))
      + (k === 'builtin' || g ? '' : `<div class="sec"><h2>${T('使用者分享')}</h2></div>` + (pub.map(l => listRow(l, true)).join('') || `<p class="pad mute">${T('還沒有人分享清單。')}</p>`)) + credits();
  },
  // On the page of all lists, or for someone without any list yet, the search covers everything; on home only their own and followed lists.
  search() {
    const page = S.view === 'all', all = page || starter(), pool = all ? [...Lists.values()].filter(l => l.kind !== 'mine' || l.shared) : [...own(), ...followed()];
    const q = norm(S.q), ls = pool.filter(l => [l.name, ...LANGS.map(k => l.i18n?.[k]?.name || '')].some(n => norm(n).includes(q))), ps = uniq(hits(all ? allPlaces() : myPlaces())), gz = q ? Gaz.filter(g => g[8].includes(q)).slice(0, 4) : [];
    return `<div class="top">${page ? `<h1>${T('全部清單')}</h1>` : ''}${seg()}<p class="mute small">${ls.length ? T('找到 {0} 個地點、{1} 份清單', ps.length, ls.length) : T('找到 {0} 個地點', ps.length)}</p></div>` + ls.map(l => listRow(l, all)).join('')
      + gz.map(g => `<button class="row" data-act="town" data-lat="${g[2]}" data-lng="${g[3]}"><span class="t"><b>${esc(townName(g))}</b><small>${T('在地圖上前往')}</small></span></button>`).join('')
      + ps.slice(0, S.n).map(p => placeRow(p, true)).join('') + more(ps.length)
      + (ps.length || ls.length || gz.length ? '' : `<p class="pad">${T('沒有符合的地點。可以試試較短的關鍵字，或用縣名搜尋，例如「長野」。')}</p>`)
      + (all ? '' : `<p class="pad"><button class="b" data-act="searchall">${T('搜尋所有清單')}</button></p>`);
  },
  list() {
    const l = cur(), up = `<button class="back" data-act="up">${above().view === 'all' ? T('‹ 全部清單') : T('‹ 我的清單')}</button>`; if (!l) return `<div class="top">${up}<p>${booted && Store.ready() ? T('找不到這份清單，可能已被刪除或停止分享。') : T('正在載入清單…')}</p></div>`;
    const head = `${up}<h1 lang="${la(l)}">${esc(pn(l))}</h1>`;
    if (!l.loaded) return `<div class="top">${head}<p>${l.err ? T('清單沒有載入，請回上一頁再試一次。') : T('正在載入清單…')}</p></div>`;
    const n = done(l), ps = hits(l.places), pf = [...new Set(l.places.flatMap(prefsOf))].sort((a, b) => (PREFS.indexOf(a) + 100) % 100 - (PREFS.indexOf(b) + 100) % 100), sv = saved().includes(l.id);
    const B = [l.kind !== 'mine' ? `<button class="b${sv ? '' : ' p'}" data-act="save" data-id="${esc(l.id)}">${sv ? T('取消追蹤') : T('追蹤')}</button>` : '', l.kind !== 'mine' || l.shared ? `<button class="b" data-act="link">${T('複製連結')}</button>` : '', l.kind === 'mine' ? `<button class="b" data-act="share">${l.shared ? T('停止分享') : T('公開分享')}</button><button class="b" data-act="edit">${T('編輯')}</button>` : `<button class="b" data-act="copy">${T('複製成我的清單')}</button>`, `<button class="b" data-act="explist">${T('匯出清單')}</button>`, l.kind === 'pub' && Store.admin ? `<button class="b d" data-act="takedown">${T('移除這份分享')}</button>` : ''].join('');
    return `<div class="top">${head}${l.kind === 'pub' ? `<p class="mute small">${esc(T('{0} 分享', author(l)))}</p>` : ''}${l.description ? `<p class="desc small" lang="${la(l, 1)}">${esc(pd(l))}</p>` : ''}
      <div><span class="num" style="font-size:16px">${T('{0} / {1} 去過', `<i>${n}</i>`, +l.count)}</span><span class="bar"><i style="width:${pct(n, l.count)}%"></i></span></div><div class="btns">${B}</div>${seg()}
      <div class="two"><select id="pref" aria-label="${T('都道府縣')}"><option value="">${T('全部都道府縣')}</option>${pf.map(p => `<option value="${esc(p)}" ${p === S.pref ? 'selected' : ''}>${esc(prefs(p))}</option>`).join('')}</select><select id="sort" aria-label="${T('排序')}">${[['order', T('清單順序')], ['pref', T('由北到南')], ['near', T('離地圖中心近')], ['me', T('離目前位置近')]].map(([k, t]) => `<option value="${k}" ${k === S.sort ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>`
      + (S.q.trim() ? `<p class="pad small mute">${T('在這份清單找到 {0} 個。', ps.length)} <button data-act="searchall" style="text-decoration:underline">${T('搜尋所有清單')}</button></p>` : '')
      + (S.sort === 'me' && !Geo.at ? `<p class="pad small mute">${geoText()}</p>` : '')
      + ps.slice(0, S.n).map(p => placeRow(p, false, S.sort === 'me' ? Geo.at : null)).join('') + more(ps.length) + (ps.length ? '' : `<p class="pad">${l.count ? T('沒有符合條件的地點。') : T('這份清單還沒有地點。')}</p>`)
      + (l.source_urls.length ? `<p class="pad small">${T('資料來源：')}${l.source_urls.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 50))}</a>`).join('、')}</p>` : '');
  },
  place() {
    const p = byKey.get(S.place); if (!p) return `<div class="top"><button class="back" data-act="goback">${T('‹ 返回')}</button><p>${booted ? T('找不到這個地點。') : T('正在載入…')}</p></div>`;
    const r = rec(p), g = groups.get(p.key), full = g.find(x => x.i18n?.[LANG]?.description) || g.find(x => x.description) || p, nm = g.find(x => x.i18n?.[LANG]?.name) || p, ls = [...new Set(g.map(x => x.list))].map(i => Lists.get(i)).filter(Boolean), at = (has(p) && !vague(p) ? p : g.find(x => has(x) && !vague(x))) || g.find(has) || p;
    const src = [...new Set(g.map(x => x.source_url).filter(Boolean))], addr = p.address || g.find(x => x.address)?.address || prefs(p.prefecture);
    return `<div class="top"><button class="back" data-act="goback">${T('‹ 返回')}</button><h1 lang="${la(nm)}">${esc(pn(nm))}</h1>${pn(nm) !== p.name ? `<p class="mute" lang="ja">${esc(p.name)}</p>` : ''}${addr ? `<p lang="ja">${esc(addr)}</p>` : ''}
      <button class="go" data-act="toggle" data-key="${esc(p.key)}" aria-pressed="${!!r}">${r ? T('已去過（再按一次取消）') : T('標記為去過')}</button>
      ${r ? `<div class="box"><label class="f"><span>${T('去過的日期（不記得可以清空）')}</span><input type="date" id="vd" max="${today()}" value="${esc(okDate(r.d))}"></label><label class="f"><span>${T('筆記')}</span><textarea id="vn" rows="3" maxlength="2000" placeholder="${T('和誰去、看到什麼')}">${esc(r.n)}</textarea></label></div>` : ''}
      ${full.description ? `<p class="desc" lang="${la(full, 1)}">${esc(pd(full))}</p>` : g.some(wordless) ? `<p class="mute">${T('正在載入介紹…')}</p>` : ''}
      <div class="chips">${ls.map(l => `<button data-act="list" data-id="${esc(l.id)}" lang="${la(l)}">${esc(pn(l))}</button>`).join('')}</div>
      <p class="small mute">${has(at) ? `${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}${at.coord_precision === 'approximate' && !vague(at) ? T('（概略位置）') : ''}${vague(at) ? '<br>' + T({ municipality: '概略位置：只知道所在的市町村，地圖上標的是市町村的位置。', district: '概略位置：地圖上標的是所在地區。', segment: '概略位置：地圖上標的是這段路線的中點。' }[at.coord_level]) : ''}` : T('這個地點沒有座標，不會顯示在地圖上。')}</p>
      <div class="btns"><a class="b" style="display:inline-flex;align-items:center;min-height:44px;border-radius:8px;text-decoration:none" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(has(at) && at.coord_precision !== 'approximate' ? at.lat + ',' + at.lng : p.name + ' ' + (p.address || p.prefecture))}">${T('在 Google 地圖開啟')}</a><button class="b" data-act="addto">${T('加入我的清單')}</button>${p.gone ? '' : `<button class="b" data-act="plink">${T('複製連結')}</button>`}</div>
      ${src.length ? `<p class="small">${T('資料來源：')}${src.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a>`).join('、')}</p>` : ''}</div>`;
  },
  spot() { const ps = S.keys.map(k => byKey.get(k)).filter(Boolean); return `<div class="top"><button class="back" data-act="goback">${T('‹ 返回')}</button><h2>${T('這個位置有 {0} 個地點', ps.length)}</h2>${ps.some(vague) ? `<p class="small mute">${T('空心圓是概略位置：目前只知道所在的市町村、地區或路段，所以會疊在一起。')}</p>` : ''}</div>` + ps.map(p => placeRow(p, true)).join(''); },
  near() {
    const me = S.near.from === 'me', at = nearAt(), l = nearList(), c = nearPick(), my = myLists(), ps = at ? byDist(nearPlaces(), at) : [];
    const note = me ? (at ? '' : geoText()) : at ? T('移動地圖，列表會跟著更新。') : $('#mapmsg').hidden ? T('正在載入…') : $('#mapmsg').textContent;
    return `<div class="top"><h1>${T('附近的地點')}</h1><div class="seg" role="group" aria-label="${T('從哪裡算距離')}">${[['me', T('目前位置')], ['center', T('地圖中心')]].map(([k, t]) => `<button data-act="nearfrom" data-id="${k}" aria-pressed="${S.near.from === k}">${t}</button>`).join('')}</div>
      <select id="nl" aria-label="${T('要看的清單')}"><option value="mine" ${c === 'mine' ? 'selected' : my.length ? '' : 'disabled'}>${T('我的和追蹤的清單')}</option><option value="" ${c ? '' : 'selected'}>${T('全部清單')}</option>${[[T('我的和追蹤的清單'), my], ...grouped(openLists().filter(x => !isMine(x))).map(([, t, a]) => [t, a])].map(([t, a]) => a.length ? `<optgroup label="${t}">${a.map(x => `<option value="${esc(x.id)}" ${x === l ? 'selected' : ''}>${esc(pn(x))}</option>`).join('')}</optgroup>` : '').join('')}</select>${seg()}${note ? `<p class="small mute" role="status">${esc(note)}</p>` : ''}
      ${me && !at ? `<div class="btns">${['wait', 'none'].includes(Geo.state) ? '' : `<button class="b p" data-act="locate">${T('使用目前位置')}</button>`}<button class="b" data-act="nearfrom" data-id="center">${T('改用地圖中心')}</button></div>` : ''}</div>`
      + ps.slice(0, S.n).map(p => placeRow(p, !l, at)).join('') + more(ps.length) + (at && !ps.length ? `<p class="pad">${T('沒有符合條件的地點。')}</p>` : '');
  },
  log() {
    const v = [...visited].map(([g, r]) => ({ p: g.find(x => !x.gone) || g[0], r })).sort((a, b) => (b.r.d || '').localeCompare(a.r.d || '') || (b.r.t || '').localeCompare(a.r.t || ''));
    const pc = new Map(); for (const { p } of v) for (const x of prefsOf(p)) if (PREFS.includes(x)) pc.set(x, (pc.get(x) || 0) + 1);
    const top = [...pc].sort((a, b) => b[1] - a[1]), mx = top[0]?.[1] || 1, f = v.filter(({ p }) => !S.q.trim() || S.q.trim().split(/\s+/).every(t => p.s.includes(norm(t))));
    let y = null;
    return status() + `<div class="top"><h1>${T('我的紀錄')}</h1><div class="stats"><div><span class="big">${v.length}</span><span>${T('去過的地點')}</span></div><div><span class="big">${pc.size}</span><span>${T('47 都道府縣中去過')}</span></div></div>
      <div class="btns"><button class="b p" data-act="export">${T('匯出紀錄')}</button><button class="b" data-act="import">${T('匯入紀錄')}</button></div></div>`
      + (top.length ? `<details class="pad" style="border-bottom:1px solid var(--line)"><summary style="min-height:32px;cursor:pointer;font-weight:700">${T('各都道府縣去過的地點數')}</summary>${top.map(([n, c]) => `<div style="display:grid;grid-template-columns:6.5em 1fr 2em;gap:10px;align-items:center"><span>${esc(prefs(n))}</span><span class="bar" style="margin:0;height:10px"><i style="width:${c / mx * 100}%"></i></span><span class="num">${c}</span></div>`).join('')}</details>` : '')
      + f.slice(0, S.n).map(({ p, r }) => { const k = r.d ? T('{0} 年', r.d.slice(0, 4)) : T('日期未記錄'), h = k !== y ? `<div class="sec"><h2>${k}</h2></div>` : ''; y = k; return h + placeRow(p, true); }).join('') + more(f.length)
      + (v.length ? '' : `<p class="pad">${T('還沒有紀錄。在清單裡按地點左邊的圓圈，就會蓋上「済」章並記下日期。')}</p>`);
  },
  edit() {
    const d = S.draft, e = S.edit;
    return `<div class="top"><h1>${d.isNew ? T('建立清單') : T('編輯清單')}</h1><label class="f"><span>${T('清單名稱')}</span><input id="dn" maxlength="80" value="${esc(d.name)}"></label><label class="f"><span>${T('說明')}</span><textarea id="dd" rows="2" maxlength="2000">${esc(d.description)}</textarea></label>
      ${Store.canShare() ? `<label class="ck"><input type="checkbox" id="ds" ${d.shared ? 'checked' : ''}><span>${T('公開分享')}<br><span class="small mute">${T('任何人都能看到這份清單和下面的顯示名稱，也能複製使用。你的去過紀錄和筆記不會公開。')}</span></span></label><label class="f"><span>${T('公開分享時的顯示名稱')}</span><input id="dw" maxlength="40" value="${esc(d.nick ?? Store.nick())}"></label>` : ''}
      <div class="btns"><button class="b p" data-act="dsave">${T('儲存清單')}</button><button class="b" data-act="dcancel">${T('取消')}</button>${d.isNew ? '' : `<button class="b d" data-act="ddelete">${T('刪除清單')}</button>`}</div></div>
      <div class="sec"><h2>${T('地點（{0}）', d.places.length)}</h2></div><div class="pad" style="padding-top:4px">${e ? `<div class="box"><label class="f"><span>${T('地點名稱')}</span><input id="en" maxlength="120" value="${esc(e.name)}"></label>
        <label class="f"><span>${T('座標，或貼上含座標的 Google 地圖網址')}</span><input id="ec" value="${esc(e.coords)}" placeholder="35.3606, 138.7274"></label><button class="b" data-act="pick">${T('在地圖上選位置')}</button>
        <label class="f"><span>${T('都道府縣或地區')}</span><input id="ep" maxlength="60" value="${esc(e.prefecture)}" list="pfs"></label><datalist id="pfs">${PREFS.map(x => `<option>${x}`).join('')}</datalist><label class="f"><span>${T('地址')}</span><input id="ea" maxlength="200" value="${esc(e.address)}"></label><label class="f"><span>${T('介紹')}</span><textarea id="ed" rows="3" maxlength="2000">${esc(e.description)}</textarea></label>
        <div class="btns"><button class="b p" data-act="eok">${e.id ? T('更新地點') : T('加入地點')}</button><button class="b" data-act="ecancel">${T('取消')}</button></div></div>`
        : `<div class="btns"><button class="b" data-act="eadd">${T('新增地點')}</button><button class="b" data-act="efind">${T('從現有地點加入')}</button><button class="b" data-act="efile">${T('從檔案匯入')}</button></div>`}</div>`
      + d.places.map((p, i) => `<div class="pl"><button class="row" style="padding-left:18px" data-act="eedit" data-i="${i}"><span class="t"><b lang="ja">${esc(p.name)}</b><small lang="ja">${esc([prefs(p.prefecture), has(p) ? '' : T('沒有座標')].filter(Boolean).join('　'))}</small></span></button><button data-act="eup" data-i="${i}" aria-label="${esc(T('上移 {0}', p.name))}" ${i ? '' : 'disabled style="opacity:.3"'}>↑</button><button data-act="edel" data-i="${i}" aria-label="${esc(T('移除 {0}', p.name))}" style="white-space:nowrap;flex:none">${T('移除')}</button></div>`).join('');
  },
};
let lastRoute = '';
function render() {
  const r = S.view + S.list + S.place, same = r === lastRoute, keep = same ? panel.scrollTop : 0; lastRoute = r;
  const open = panel.querySelector('details')?.open, f = same && panel.contains(document.activeElement) && document.activeElement.dataset;
  panel.innerHTML = V[S.view](); panel.scrollTop = keep; if (open && panel.querySelector('details')) panel.querySelector('details').open = true;
  // The pressed button is a new element now; keyboard users stay on it.
  if (f?.act) [...panel.querySelectorAll('button[data-act]')].find(b => ['act', 'id', 'key', 'i'].every(k => b.dataset[k] === f[k]))?.focus({ preventScroll: true });
  const bv = S.base.view; $('#nav-lists').toggleAttribute('aria-current', ['home', 'all', 'list'].includes(bv)); $('#nav-near').toggleAttribute('aria-current', bv === 'near'); $('#nav-log').toggleAttribute('aria-current', bv === 'log');
  document.body.classList.toggle('detail', S.view === 'place' || S.view === 'spot');
  drawMap(); MapView.select(S.view === 'place' ? byKey.get(S.place) : null);
}
// Data changed underneath: rebuild, but never redraw a field that is being typed in.
let owed = false, held = false;
const typing = () => panel.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
function refresh() {
  syncLists(); index();
  if (S.view === 'edit') return drawMap();
  redraw();
}
function redraw() { if (typing() || held) { owed = true; return drawMap(); } owed = false; render(); }
const settle = () => setTimeout(() => { if (owed && !held && !typing() && S.view !== 'edit') { owed = false; render(); } });
panel.addEventListener('focusout', settle);
// A redraw between press and release would swallow the click, so it waits for the release.
addEventListener('pointerdown', () => { held = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { setTimeout(() => { held = false; settle(); }); }, true);

// ---------- navigation ----------
function hash() { return S.view === 'list' ? 'list-' + S.list : S.view === 'place' ? 'p-' + S.place.replace('/', '--') : ['all', 'log', 'near'].includes(S.view) ? S.view : ''; }
const safeHash = h => /^[\w-]*$/.test(h) ? h : '';
// Where a list was opened from, so that its back button returns there: home or the page of all lists, as it was left.
const origin = () => { const v = S.base.view; return v === 'list' ? S.from : v !== 'home' && v !== 'all' ? null : { view: v, top: S.view === v ? panel.scrollTop : S.back?.view === v ? S.back.top : 0, q: S.q, n: S.n, filter: S.filter }; };
const above = () => S.from || { view: isMine(cur()) ? 'home' : 'all' };
function up(push = true) { const f = above(); S.q = $('#q').value = f.q || ''; go({ view: f.view }, push); S.n = f.n || 100; S.filter = f.filter || 'all'; render(); panel.scrollTop = f.top || 0; }
function go(o, push = true) {
  if (S.view === 'edit' && o.view !== 'edit' && S.draft?.dirty && !o.force) return ask(T('放棄還沒儲存的修改？'), T('放棄修改'), () => go({ ...o, force: true }, push));
  MapView.closeSpot(); if (o.view !== 'edit') { S.draft = S.edit = null; pick(false); }
  if (o.view === 'place') { if (S.view !== 'place') S.back = { view: S.view === 'edit' ? 'home' : S.view, list: S.list, top: panel.scrollTop }; }
  else if (o.view === 'spot') { S.back = null; if (o.keys) S.keys = o.keys; }
  else { S.n = 100; if (o.list !== S.list || o.view !== 'list') { S.pref = ''; S.sort = 'order'; S.filter = 'all'; } S.back = null; }
  if ('from' in o) S.from = o.from;
  if (['home', 'all', 'near', 'log', 'list'].includes(o.view)) { S.base = { view: o.view, list: o.list }; if (o.view !== 'near') S.near.at = null; }
  if (!fromField) findBar();
  S.view = o.view; if (o.draft) { S.draft = o.draft; S.edit = null; } if (o.view === 'list') S.list = o.list; if (o.place) S.place = o.place; if (['home', 'all', 'near', 'log'].includes(o.view)) S.list = null;
  if (o.view === 'list') { want(S.list); }
  if (o.view === 'place' && booted) text().catch(() => {});
  render();
  if (push) { const h = safeHash(hash()); if (location.hash.slice(1) !== h) location.hash = h; }
}
// On a phone the search field takes the place of the header row while it has words or has just been opened.
let fromField = false;
const phone = () => innerWidth <= 760, findBar = (on = !!$('#q').value) => $('header').classList.toggle('find', on);
let routed = false;
function route() {
  const h = location.hash.slice(1); let m; if (routed && h === safeHash(hash())) return; const from = routed ? origin() : null; routed = true;
  if (m = h.match(/^list-(.+)$/)) go({ view: 'list', list: m[1], from }, false), cur()?.loaded && MapView.fit(cur().places);
  else if (m = h.match(/^p-(.+?)--(.+)$/)) { const k = m[1] + '/' + m[2]; if (Lists.get(m[1])?.kind === 'pub') want(m[1]); go({ view: 'place', place: k }, false); const p = byKey.get(k); if (p) MapView.fly(p); }
  else if (S.view === 'list' && S.from?.view === (h || 'home')) up(false); else if (['all', 'log', 'near'].includes(h)) go({ view: h }, false); else go({ view: 'home' }, false);
}
addEventListener('popstate', route); addEventListener('hashchange', route);
function openPlace(k) { if (S.view === 'edit') return; const p = byKey.get(k); if (!p) return; go({ view: 'place', place: k }); MapView.fly(p); }

// ---------- dialogs ----------
const dlg = $('#dlg'); let tt;
function toast(t, undo) { const e = $('#toast'); e.textContent = ''; const s = document.createElement('span'); s.textContent = t; e.append(s); if (undo) { const b = document.createElement('button'); b.textContent = T('復原'); b.onclick = () => { e.hidden = true; undo(); }; e.append(b); } e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, undo ? 7000 : 4500); }
function modal(html, on = {}) { dlg.innerHTML = `<div>${html}</div>`; dlg.onclick = e => { const b = e.target.closest('[data-m]'); if (b) { if (b.dataset.m === 'x') { dlg.close(); MapView.closeSpot(); } else on[b.dataset.m]?.(b); } }; if (!dlg.open) dlg.showModal(); }
const ask = (t, yes, fn) => modal(`<h2>${esc(t)}</h2><div class="btns"><button class="b p" data-m="y">${esc(yes)}</button><button class="b" data-m="x">${T('取消')}</button></div>`, { y() { dlg.close(); fn(); } });
const signIn = why => modal(`<h2>${T('登入')}</h2>${why ? `<p>${esc(why)}</p>` : ''}<p class="small">${T('登入後，紀錄和清單會跟著你的帳號，這個瀏覽器裡現有的紀錄也會一起帶過去。')}</p><div class="btns"><button class="b p" data-m="g">${T('用 Google 帳號登入')}</button><button class="b" data-m="x">${T('取消')}</button></div>`, { async g() { if (await Store.signIn()) dlg.close(); } });
async function copyText(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); } catch { modal(`<h2>${T('複製這段文字')}</h2><textarea rows="4" readonly>${esc(t)}</textarea><button class="b" data-m="x">${T('關閉')}</button>`); dlg.querySelector('textarea').select(); } }
function saveFile(name, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/json' })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(T('已匯出 {0}', name));
}

// ---------- export / import ----------
function records() { const o = []; for (const [id, d] of Store.docs) if (id.startsWith('V_')) for (const [pid, r] of Object.entries(d.items || {})) o.push({ list_id: id.slice(2), list_name: Lists.get(id.slice(2))?.name || '', place_id: pid, name: r.name || '', prefecture: r.prefecture || '', lat: r.lat ?? null, lng: r.lng ?? null, visited_date: r.d || '', note: r.n || '' }); return o; }
function exportLog() {
  const R = records(); if (!R.length) return toast(T('還沒有去過的紀錄可以匯出。')); const cols = Object.keys(R[0]);
  modal(`<h2>${T('匯出 {0} 筆紀錄', R.length)}</h2><p class="small">${T('兩種格式都能再匯入。CSV 可以用 Excel 或 Google 試算表打開。')}</p><div class="btns"><button class="b p" data-m="csv">CSV</button><button class="b" data-m="json">JSON</button><button class="b" data-m="x">${T('取消')}</button></div>`, {
    csv() { dlg.close(); saveFile(`visited-${today()}.csv`, toCSV(cols, R.map(r => cols.map(c => r[c])))); }, json() { dlg.close(); saveFile(`visited-${today()}.json`, JSON.stringify({ type: 'visited', version: 1, exported: today(), visited: R }, null, 1)); } });
}
let fileFor = null;
function pickFile(fn) { fileFor = fn; const f = $('#file'); f.value = ''; f.click(); }
$('#file').addEventListener('change', async e => { const f = e.target.files[0]; if (!f || !fileFor) return; const t = await f.text(); let o;
  try { o = /^\s*[[{]/.test(t) ? JSON.parse(t) : csvObjects(t); } catch { return toast(T('這個檔案讀不出來，請確認是 CSV 或 JSON。')); } fileFor(o, f.name); });
function importLog(o) {
  if (!Store.ready()) return toast(T('還在讀取你的紀錄，請稍候再試。'));
  const R = (Array.isArray(o) ? o : o?.visited || []).filter(r => r && (r.name || r.place_id)); if (!R.length) return toast(T('檔案裡沒有去過的紀錄。需要 name 或 place_id 欄位。'));
  const byName = new Map(); for (const p of byKey.values()) { const a = byName.get(p.sn); a ? a.push(p) : byName.set(p.sn, [p]); }
  const hit = [], miss = []; let same = 0;
  for (const r of R) {
    const at = { lat: coord(r.lat, 90), lng: coord(r.lng, 180) }; let p = byKey.get(keyOf(r.list_id, r.place_id));
    if (!p) { let c = byName.get(norm(r.name)) || []; if (has(at)) c = c.filter(x => has(x) && km(x, at) < 5); else if (r.prefecture) c = c.filter(x => prefsOf(x).some(y => prefsOf(r).includes(y))); if (new Set(c.map(x => groups.get(x.key))).size === 1) p = c[0]; }
    if (!p && r.list_id && r.place_id && r.name && /^[\w.~:@+-]+$/.test(r.list_id)) p = { id: String(r.place_id), list: String(r.list_id), name: String(r.name), prefecture: String(r.prefecture || ''), ...at, key: '' };
    if (!p) miss.push(r); else if (p.key && rec(p)) same++; else hit.push([p, r]);
  }
  modal(`<h2>${T('匯入去過的紀錄')}</h2><p>${T('會新增 {0} 筆。', `<b>${hit.length}</b>`)}${same ? ' ' + T('另外 {0} 筆已經有紀錄，會保留原本的內容。', same) : ''}</p>${miss.length ? `<p>${T('有 {0} 筆找不到對應的地點，不會匯入：', miss.length)}</p><p class="small" lang="ja" style="max-height:120px;overflow:auto">${miss.slice(0, 200).map(r => esc(r.name)).join('、')}</p>` : ''}<div class="btns">${hit.length ? `<button class="b p" data-m="y">${T('匯入')}</button>` : ''}<button class="b" data-m="x">${hit.length ? T('取消') : T('關閉')}</button></div>`, { async y() {
    dlg.close(); const by = new Map();
    for (const [p, r] of hit) { const id = 'V_' + p.list; if (!by.has(id)) by.set(id, { ...(Store.docs.get(id)?.items || {}) }); by.get(id)[p.id] = { d: okDate(String(r.visited_date || '').replaceAll('/', '-').replace(/-(\d)(?=-|$)/g, '-0$1')), n: String(r.note || '').slice(0, 2000), t: new Date().toISOString(), name: p.name, prefecture: p.prefecture, lat: p.lat, lng: p.lng }; }
    const ok = await Promise.all([...by].map(([id, items]) => Store.write(id, { items }))); refresh(); if (ok.every(Boolean)) toast(T('已匯入 {0} 筆紀錄', hit.length));
  } });
}
const plain = p => ({ id: p.id, name: p.name, prefecture: p.prefecture, address: p.address, lat: p.lat, lng: p.lng, description: p.description, source_url: p.source_url, coord_precision: p.coord_precision ?? null, ...(p.coord_level ? { coord_level: p.coord_level } : {}), ...(p.i18n ? { i18n: p.i18n } : {}) });
const listJSON = l => JSON.stringify({ id: l.id, name: l.name, description: l.description, source_urls: l.source_urls || [], places: l.places.map(plain) }, null, 1);

// ---------- lists ----------
async function saveList(l, shared, nick) {
  const d = { id: l.id, name: (l.name.trim() || T('未命名清單')).slice(0, 80), description: l.description || '', places: l.places.map(plain), shared: !!shared, t: new Date().toISOString() };
  const was = Store.docs.get('L_' + l.id)?.shared;
  if (shared && nick != null && nick.trim() !== Store.nick()) await Store.write('P', { ...(Store.docs.get('P') || {}), nick: nick.trim().slice(0, 40) });
  if (!await Store.write('L_' + l.id, d)) return false;
  try { if (shared) await Store.publish(d); else if (was) await Store.unpublish(l.id); }
  catch { toast(shared ? T('清單已儲存，但沒有分享成功，請再按一次公開分享。') : T('清單已儲存，但沒有停止分享，請再試一次。')); await Store.write('L_' + l.id, { ...d, shared: !!was }); refresh(); return false; }
  refresh(); return true;
}
function newDraft(o = {}) { if (!Store.ready()) return toast(T('還在讀取你的資料，請稍候再試。')); go({ view: 'edit', draft: { id: rid(), name: '', description: '', places: [], shared: false, isNew: true, ...o } }); }
function addTo(p) {
  if (!Store.ready()) return toast(T('還在讀取你的資料，請稍候再試。'));
  const mine = [...Lists.values()].filter(l => l.kind === 'mine'), c = () => ({ ...plain(p), id: rid() });
  modal(`<h2 lang="ja">${esc(T('把「{0}」加入', pn(p)))}</h2>${mine.map(l => `<button class="b" data-m="l" data-id="${esc(l.id)}">${esc(l.name)}</button>`).join('')}<div class="btns"><button class="b p" data-m="n">${T('建立新清單')}</button><button class="b" data-m="x">${T('取消')}</button></div>`, {
    async l(b) { dlg.close(); const l = Lists.get(b.dataset.id); if (!l) return; if (l.places.some(x => groups.get(x.key) === groups.get(p.key))) return toast(T('「{0}」裡已經有這個地點。', l.name)); if (await saveList({ ...l, places: [...l.places, c()] }, l.shared)) toast(T('已加入「{0}」', l.name)); },
    n() { dlg.close(); newDraft({ places: [c()], dirty: true }); } });
}
// A spot clicked on the map goes into one of the person's lists or a new one. The list used last is remembered in this browser only.
const lastList = id => { try { return id ? localStorage.setItem('ashiato-addto', id) : localStorage.getItem('ashiato-addto'); } catch { return null; } };
// No boundaries are at hand, so the prefecture is filled in only where the five nearest places with an exact position agree on it.
function prefAt(c) { const s = new Set(byDist([...byKey.values()].filter(p => has(p) && !vague(p) && !p.gone && p.prefecture && km(p, c) < 60), c).slice(0, 5).map(p => p.prefecture)); return s.size === 1 ? [...s][0] : ''; }
function addSpot(c) {
  if (!Store.ready()) return toast(T('還在讀取你的資料，請稍候再試。'));
  const L = own(), sel = [S.base.view === 'list' && S.base.list, lastList()].find(id => L.some(l => l.id === id)) || L[0]?.id || '', pf = prefAt(c), err = (t, f) => { $('#ae').textContent = t; if (f) $(f).focus(); };
  modal(`<h2>${T('加入我的清單')}</h2><label class="f"><span>${T('地點名稱')}</span><input id="an" maxlength="120" value="${esc(c.name)}" ${c.name ? '' : 'autofocus'}></label>
    ${L.length ? `<label class="f"><span>${T('加入哪份清單')}</span><select id="al">${L.map(l => `<option value="${esc(l.id)}" ${l.id === sel ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}<option value="">${T('建立新清單')}</option></select></label>` : ''}
    <label class="f" id="aw"><span>${T('新清單的名稱')}</span><input id="ax" maxlength="80"></label><label class="f"><span>${T('說明（可不填）')}</span><textarea id="ad" rows="2" maxlength="2000"></textarea></label>
    <p class="small mute">${esc([prefs(pf), `${c.lat}, ${c.lng}`].filter(Boolean).join('　'))}</p><p class="small" id="as">${T('這份清單已公開分享，加入的地點也會公開。')}</p><p class="small err" id="ae" role="alert"></p>
    <div class="btns"><button class="b p" data-m="y" ${c.name ? 'autofocus' : ''}>${T('加入')}</button><button class="b" data-m="x">${T('取消')}</button></div>`, { async y() {
      const name = $('#an').value.trim(), id = $('#al')?.value || '', title = $('#ax').value.trim(), l = id ? Lists.get(id) : { id: rid(), name: title, description: '', places: [], shared: false };
      if (!name) return err(T('請輸入地點名稱。'), '#an'); if (!l) return err(T('找不到這份清單，可能已被刪除或停止分享。')); if (!id && !title) return err(T('請先輸入清單名稱。'), '#ax');
      const p = { id: rid(), name, prefecture: pf, address: '', lat: c.lat, lng: c.lng, description: $('#ad').value.trim(), source_url: '', coord_precision: 'exact' };
      if (l.places.some(x => x.sn === norm(name) && same(x, p))) return err(T('「{0}」裡已經有這個地點。', l.name));
      dlg.close(); MapView.closeSpot(); if (!await saveList({ ...l, places: [...l.places, p] }, l.shared)) return; lastList(l.id);
      toast(T('已加入「{0}」', l.name), () => { const n = Lists.get(l.id); if (n?.kind === 'mine') saveList({ ...n, places: n.places.filter(x => x.id !== p.id) }, n.shared); });
    } });
  const show = () => { const id = $('#al')?.value || ''; $('#aw').hidden = !!id; $('#as').hidden = !Lists.get(id)?.shared; $('#ae').textContent = ''; }; show(); $('#al')?.addEventListener('change', show);
  for (const f of ['#an', '#ax']) $(f).onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) dlg.querySelector('[data-m=y]').click(); };
}
dlg.addEventListener('close', () => MapView.closeSpot());
function finder() {
  modal(`<h2>${T('從現有地點加入')}</h2><input id="fq" class="b" style="width:100%" placeholder="${T('輸入地點名稱')}" aria-label="${T('輸入地點名稱')}"><div id="fr"></div><button class="b" data-m="x">${T('完成')}</button>`, { a(b) { const p = byKey.get(b.dataset.key); if (p && S.draft) { S.draft.places.push({ ...plain(p), id: rid() }); S.draft.dirty = true; b.disabled = true; b.textContent = T('已加入'); render(); } } });
  $('#fq').oninput = e => { const q = norm(e.target.value); $('#fr').innerHTML = q ? uniq([...byKey.values()].filter(p => !p.gone && p.s.includes(q))).slice(0, 30).map(p => `<div class="pl" style="align-items:center"><span style="flex:1"><b lang="${la(p)}">${esc(pn(p))}</b> <span class="small mute">${esc(prefs(p.prefecture))}</span></span><button data-m="a" data-key="${esc(p.key)}" style="color:var(--blue);font-weight:700">${T('加入')}</button></div>`).join('') || `<p class="mute">${T('沒有符合的地點')}</p>` : ''; };
  $('#fq').focus();
}
const copyList = l => newDraft({ name: pn(l) + T('（我的版本）'), description: pd(l), places: l.places.map(plain), dirty: true });
function exportList(l) { const c = ['name', 'prefecture', 'address', 'lat', 'lng', 'description', 'source_url']; modal(`<h2>${T('匯出清單')}</h2><div class="btns"><button class="b p" data-m="csv">CSV</button><button class="b" data-m="json">JSON</button><button class="b" data-m="x">${T('取消')}</button></div>`, { csv() { dlg.close(); saveFile(`list-${l.id}.csv`, toCSV(c, l.places.map(p => c.map(k => p[k])))); }, json() { dlg.close(); saveFile(`list-${l.id}.json`, listJSON(l)); } }); }
function pick(on) { MapView.closeSpot(); MapView.picking = on; $('#pickbar').hidden = !on; if (on) document.body.classList.add('showmap'); swi(); }
const swi = () => { const m = document.body.classList.contains('showmap'); $('#sw-map').setAttribute('aria-pressed', m); $('#sw-list').setAttribute('aria-pressed', !m); };

// ---------- actions ----------
const A = {
  findon() { findBar(true); $('#q').focus(); },
  findoff() { clearTimeout(qt); const had = S.q; S.q = $('#q').value = ''; findBar(); $('#qo').focus(); if (had && S.view !== 'edit') { S.n = 100; render(); } },
  home() { S.q = $('#q').value = ''; go({ view: 'home' }); }, log() { S.q = $('#q').value = ''; go({ view: 'log' }); },
  all() { S.q = $('#q').value = ''; go({ view: 'all' }); }, kind(d) { S.kind = d.id; render(); }, up() { up(); },
  list(d) { const from = origin(); S.q = $('#q').value = ''; go({ view: 'list', list: d.id, from }); if (cur()?.loaded) MapView.fit(cur().places); },
  near() { S.q = $('#q').value = ''; S.near.at = null; go({ view: 'near' }); fitNear(); },
  nearfrom(d) { S.near.from = d.id; S.near.at = null; S.n = 100; if (d.id === 'me') Geo.start(); render(); fitNear(); }, locate() { A.nearfrom({ id: 'me' }); },
  place(d) { openPlace(d.key); }, toggle(d) { const p = byKey.get(d.key); if (p) toggle(p); },
  goback() { const b = S.back || S.base; const k = { f: S.filter, p: S.pref, s: S.sort, n: S.n }; go(b); Object.assign(S, { filter: k.f, pref: k.p, sort: k.s, n: k.n }); render(); panel.scrollTop = b.top || 0; },
  more() { S.n += 200; render(); }, filter(d) { S.filter = d.id; S.n = 100; render(); }, searchall() { go({ view: 'all' }); },
  town(d) { document.body.classList.add('showmap'); swi(); MapView.map?.easeTo({ center: [+d.lng, +d.lat], zoom: 11 }); },
  showlist() { MapView.closeSpot(); document.body.classList.remove('showmap'); if (S.view === 'place' || S.view === 'spot') go(S.base); swi(); }, showmap() { document.body.classList.add('showmap'); swi(); },
  link() { copyText(SITE + '#list-' + S.list, T('已複製清單連結')); }, plink() { copyText(SITE + '#p-' + S.place.replace('/', '--'), T('已複製地點連結')); },
  export: exportLog, import() { pickFile(importLog); },
  new() { newDraft(); }, addto() { const p = byKey.get(S.place), go = () => addTo(p); if (p) Lists.get(p.list)?.kind === 'builtin' ? whole(go) : go(); },
  edit() { const l = cur(); go({ view: 'edit', draft: { id: l.id, name: l.name, description: l.description, places: l.places.map(plain), shared: l.shared } }); },
  copy() { const l = cur(); if (l.kind === 'builtin') whole(() => copyList(l)); else copyList(l); },
  explist() { const l = cur(); if (l.kind === 'builtin') whole(() => exportList(l)); else exportList(l); },
  efind() { whole(finder); },
  async save(d) { const s = saved(), id = d.id || S.list, on = s.includes(id), w = Store.write('P', { ...(Store.docs.get('P') || {}), saved: on ? s.filter(x => x !== id) : [...s, id] }); refresh(); if (await w) toast(on ? T('已取消追蹤') : T('已追蹤，會出現在首頁')); },
  share() { const l = cur(); if (!Store.canShare()) return Store.cloud ? signIn(T('公開分享清單需要先登入。')) : toast(T('這個網站沒有開啟公開分享。可以改用「匯出清單」把檔案傳給別人。'));
    if (l.shared) return ask(T('停止分享這份清單？別人會看不到它，已複製的版本不受影響。'), T('停止分享'), async () => { if (await saveList(l, false)) toast(T('已停止分享')); });
    modal(`<h2>${T('公開分享這份清單？')}</h2><p class="small">${T('任何人都能看到清單內容和下面的顯示名稱。去過紀錄不會公開。')}</p><label class="f"><span>${T('公開分享時的顯示名稱')}</span><input id="sn" maxlength="40" value="${esc(Store.nick())}"></label><div class="btns"><button class="b p" data-m="y">${T('公開分享')}</button><button class="b" data-m="x">${T('取消')}</button></div>`, { async y() { const n = $('#sn').value; dlg.close(); if (await saveList(l, true, n)) toast(T('已公開分享，可以複製連結給別人')); } }); },
  account() { if (!Store.user) return signIn(); modal(`<h2>${esc(Store.user.displayName || '')}</h2><p class="small">${esc(Store.user.email || '')}</p><p class="small">${T('你的紀錄和清單會存在這個帳號，換裝置登入也看得到。')}</p><div class="btns"><button class="b" data-m="o">${T('登出')}</button><button class="b" data-m="x">${T('關閉')}</button></div>`, { o() { dlg.close(); Store.signOut(); go({ view: 'home', force: true }); } }); },
  takedown() { const l = cur(); ask(T('移除這份分享？其他人將看不到它，作者自己的清單仍會保留。'), T('移除'), async () => { try { await Store.unpublish(l.id); go({ view: 'home' }); refresh(); toast(T('已移除分享')); } catch { toast(T('沒有移除成功，請再試一次。')); } }); },
  async dsave(_, b) { const d = S.draft; if (S.edit) { if (S.edit.name.trim() || S.edit.coords.trim()) return toast(T('還有一個地點沒加入，請先按「加入地點」或「取消」。')); S.edit = null; }
    if (!d.name.trim()) { $('#dn').focus(); return toast(T('請先輸入清單名稱。')); } b.disabled = true; const ok = await saveList(d, d.shared, d.nick); if (b.isConnected) b.disabled = false; if (S.draft !== d) return;
    if (ok || Store.docs.has('L_' + d.id) && !d.dirty) { d.dirty = false; go({ view: 'list', list: d.id, ...(d.isNew ? { from: null } : {}) }); MapView.fit(d.places); if (ok) toast(T('已儲存清單')); } },
  dcancel() { const d = S.draft; go(d.isNew ? { view: 'home' } : { view: 'list', list: d.id }); },
  ddelete() { const d = S.draft; ask(T('刪除「{0}」？清單刪除後無法復原，去過紀錄會保留。', d.name), T('刪除清單'), async () => { try { if (Store.docs.get('L_' + d.id)?.shared) await Store.unpublish(d.id); } catch { return toast(T('沒有停止分享成功，所以還沒刪除，請再試一次。')); } if (await Store.write('L_' + d.id, null)) { go({ view: 'home', force: true }); refresh(); toast(T('已刪除清單')); } }); },
  eadd() { S.edit = { name: '', coords: '', prefecture: '', address: '', description: '' }; render(); $('#en').focus(); },
  efile() { pickFile(o => { const c = clean({ places: Array.isArray(o) ? o : o?.places }, 'x'); if (!c.places.length || !S.draft) return toast(T('檔案裡沒有地點。CSV 需要 name 欄位，另可有 lat、lng、prefecture、address、description。')); const d = S.draft; d.places.push(...c.places.map(p => ({ ...p, id: d.places.some(x => x.id === p.id) ? rid() : p.id }))); if (!d.name && o.name) d.name = String(o.name); if (!d.description && o.description) d.description = String(o.description); d.dirty = true; render(); MapView.fit(d.places); toast(T('已加入 {0} 個地點，記得儲存清單', c.places.length)); }); },
  eedit(d) { const p = S.draft.places[d.i]; S.edit = { ...p, coords: has(p) ? `${p.lat}, ${p.lng}` : '' }; render(); panel.querySelector('.box').scrollIntoView({ block: 'center' }); MapView.fly(p); },
  eup(d) { const a = S.draft.places, i = +d.i; [a[i - 1], a[i]] = [a[i], a[i - 1]]; S.draft.dirty = true; render(); },
  edel(d) { const a = S.draft.places, i = +d.i, [p] = a.splice(i, 1), dr = S.draft; dr.dirty = true; render(); toast(T('已移除「{0}」', p.name), () => { if (S.draft === dr) { a.splice(i, 0, p); render(); } }); },
  ecancel() { S.edit = null; pick(false); render(); }, pick() { pick(true); }, pickcancel() { pick(false); document.body.classList.remove('showmap'); swi(); },
  eok() { const e = S.edit, c = parseCoords(e.coords); if (!e.name.trim()) { $('#en').focus(); return toast(T('請輸入地點名稱。')); } if (e.coords.trim() && !c) { $('#ec').focus(); return toast(T('讀不出座標。請輸入「緯度, 經度」，短網址要先打開再複製完整網址。')); }
    const p = { id: e.id || rid(), name: e.name.trim(), prefecture: e.prefecture.trim(), address: e.address.trim(), lat: c?.lat ?? null, lng: c?.lng ?? null, description: e.description.trim(), source_url: e.source_url || '', coord_precision: c ? 'exact' : null, i18n: e.i18n };
    const old = S.draft.places.find(x => x.id === p.id); if (old && (old.name !== p.name || old.description !== p.description)) delete p.i18n;
    const a = S.draft.places, i = a.findIndex(x => x.id === p.id); i < 0 ? a.push(p) : a[i] = { ...p, coord_precision: a[i].lat === p.lat && a[i].lng === p.lng ? a[i].coord_precision : p.coord_precision, coord_level: a[i].lat === p.lat && a[i].lng === p.lng ? a[i].coord_level : null }; S.edit = null; S.draft.dirty = true; render(); MapView.fly(p); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) A[b.dataset.act]?.(b.dataset, b); });
let qt; $('#find').addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing && phone()) { e.preventDefault(); e.stopPropagation(); A.findoff(); } });
$('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value; S.n = 100; if (S.view === 'edit') return; if (S.view === 'place' || S.view === 'spot') { fromField = true; go(S.base); fromField = false; } if (phone()) { document.body.classList.remove('showmap'); swi(); } render(); }, 160); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { const f = scope().filter(has); if (f.length && f.length < 500) MapView.fit(f); } });
panel.addEventListener('change', e => {
  const t = e.target, p = byKey.get(S.place);
  if (t.id === 'pref') { S.pref = t.value; S.n = 100; render(); MapView.fit(scope()); } else if (t.id === 'sort') { S.sort = t.value; if (S.sort === 'me') Geo.start(); render(); }
  else if (t.id === 'grp') { S.group = t.value; render(); MapView.fit(scope()); }
  else if (t.id === 'nl') { S.near.list = t.value; S.n = 100; render(); fitNear(); }
  else if (t.id === 'ds' && S.draft) { S.draft.shared = t.checked; S.draft.dirty = true; }
  else if ((t.id === 'vd' || t.id === 'vn') && p) { const r = rec(p); if (!r) return; const on = groups.get(p.key).find(x => Store.docs.get('V_' + x.list)?.items?.[x.id] === r) || p; if (t.id === 'vd' && t.value > today()) return toast(T('日期不能晚於今天。')); const v = { d: $('#vd').value, n: $('#vn').value }; setTimeout(() => mark(on, v).then(ok => ok === true && toast(T('已儲存')))); }
});
panel.addEventListener('input', e => { const t = e.target, D = { dn: 'name', dd: 'description' }, E = { en: 'name', ec: 'coords', ep: 'prefecture', ea: 'address', ed: 'description' };
  if (D[t.id] && S.draft) { S.draft[D[t.id]] = t.value; S.draft.dirty = true; } else if (t.id === 'dw' && S.draft) { S.draft.nick = t.value; S.draft.dirty = true; } else if (E[t.id] && S.edit) { S.edit[E[t.id]] = t.value; S.draft.dirty = true; } });
MapView.onplace = openPlace; MapView.onadd = addSpot; MapView.canadd = () => S.view !== 'edit';
MapView.onspot = keys => { if (S.view !== 'edit') go({ view: 'spot', keys }); };
MapView.onpick = c => { if (!S.edit) return; S.edit.coords = `${c.lat}, ${c.lng}`; S.draft.dirty = true; pick(false); document.body.classList.remove('showmap'); swi(); render(); toast(T('已設定位置')); };

// ---------- position ----------
let locating = false;
const flyMe = () => MapView.covers(Geo.at) ? MapView.toMe() : toast(T('你目前的位置不在這張地圖的範圍內。'));
MapView.onlocate = () => { if (Geo.at) return flyMe(); locating = true; Geo.start(); };
MapView.onmoved = () => { if (S.view === 'near' && S.near.from === 'center') { S.near.at = null; redraw(); } };
Geo.onchange = first => {
  MapView.setMe(); const asked = locating && Geo.state !== 'wait'; if (asked) locating = false;
  if (S.view === 'near' && S.near.from === 'me' || S.view === 'list' && S.sort === 'me') redraw();
  if (asked) Geo.at ? flyMe() : toast({ denied: T('瀏覽器沒有允許使用位置，請在瀏覽器的網站設定裡允許。'), fail: T('現在取不到位置，請再試一次。'), none: T('這個瀏覽器不支援定位。') }[Geo.state]);
  else if (first) fitNear();
};

// ---------- language ----------
function statics() {
  document.documentElement.lang = LANG; document.querySelectorAll('[data-t]').forEach(e => { e.textContent = T(e.dataset.t); });
  document.querySelectorAll('[data-ta]').forEach(e => { e.setAttribute('aria-label', T(e.dataset.ta)); if (e.placeholder) e.placeholder = T(e.dataset.ta); }); $('#lang').value = LANG;
}
$('#lang').addEventListener('change', e => { setLang(e.target.value); if (booted) text().catch(() => {}); MapView.closeSpot(); statics(); lastFeat = ''; MapView.label(); render(); MapView.restyle(); });
statics();

// ---------- start ----------
Store.onchange = () => { const b = $('#account'); b.hidden = !Store.cloud; b.dataset.t = Store.user ? '帳號' : '登入'; b.textContent = T(b.dataset.t); $('#menu').classList.toggle('dot', Store.cloud && !Store.user); sought.clear(); refresh(); };
addEventListener('beforeunload', e => { if (S.view === 'edit' && S.draft?.dirty) e.preventDefault(); });
Store.ontrouble = k => toast({ slow: T('你的紀錄還沒讀取到，網路可能較慢。讀取完成前不能新增紀錄。'), lost: T('和資料庫的連線中斷了，請重新整理頁面。'), wait: T('還在讀取你的紀錄，請稍候再試。'), big: T('這份資料太大，沒有儲存。請把清單拆成幾份，或縮短介紹和筆記。'), full: T('這個網站的用量已滿，這次沒有儲存。請稍後再試。'), save: T('沒有儲存成功，請再試一次。'), offline: T('目前連不上網路，恢復連線後會自動儲存，請先不要關閉頁面。'), cloud: T('雲端功能無法使用，紀錄先存在這個瀏覽器。'), popup: T('瀏覽器擋住了登入視窗，請允許彈出式視窗後再試一次。'), signin: T('沒有登入成功，請再試一次。'), localfull: T('這個瀏覽器無法儲存資料，請匯出備份。') }[k]);
const boot = async () => {
  MapView.start().then(() => { lastFeat = ''; drawMap(); if (S.view === 'near') redraw(); MapView.map.once('load', () => { fitNear(); if (S.view === 'list' && cur()) MapView.fit(cur().places); if (S.view === 'place') MapView.fly(byKey.get(S.place) || {}); }); }).catch(() => { const m = $('#mapmsg'); m.hidden = false; m.textContent = T('這個瀏覽器無法顯示地圖，列表仍可使用。'); });
  const st = Store.start();
  getFile('map/places.json').then(r => r.json()).then(g => { Gaz = g.map(x => [...x, norm([x[0], x[5], x[6], x[7]].join(' '))]); MapView.setTowns(g); }).catch(() => {});
  try { await loadBuiltin(); } catch { toast(T('內建清單沒有載入，請重新整理頁面。')); }
  booted = true; text().catch(() => {}); refresh();
  route(); Geo.resume();
  await st;
};
boot();
}
