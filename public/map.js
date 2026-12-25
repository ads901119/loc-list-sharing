// Japan basemap served with the site: map/v*.bin are gzip bundles of vector tiles (length, JSON index, tiles),
// map/h*.webp is hillshade, map/index.json lists them. The detailed map is GSI's tile service.
const MapView = {
  map: null, data: { type: 'FeatureCollection', features: [] }, onpick() {}, onplace() {}, onspot() {}, onlocate() {}, onmoved() {}, sel: null,
  dark() { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; },
  async tiles() {
    const idx = await (await fetch('map/index.json')).json(), V = new Set(idx.v), O = new Set(idx.o), H = new Set(idx.h), cache = new Map();
    const piece = async f => { const r = await fetch('map/' + f); if (!r.ok) throw Error('map ' + r.status); return r.arrayBuffer(); };
    const load = n => { if (!cache.has(n)) { const p = (async () => {
        let b = new Uint8Array(await piece(`v${n}.bin`));
        if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        const h = new DataView(b.buffer).getUint32(0, true);
        return { i: JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + h))), b: b.subarray(4 + h) };
      })(); p.catch(() => cache.delete(n)); cache.set(n, p); if (cache.size > 40) cache.delete(cache.keys().next().value); }
      return cache.get(n); };
    // A tile that is only sea: one polygon covering everything, layer "water", k=ocean.
    const vi = n => { const o = []; do { o.push(n > 127 ? n & 127 | 128 : n); n >>>= 7; } while (n); return o; }, by = (f, a) => [f << 3 | 2, ...vi(a.length), ...a], st = s => [...new TextEncoder().encode(s)], z = n => n << 1 ^ n >> 31;
    const geom = [9, ...vi(z(-64)), ...vi(z(-64)), 26, ...vi(z(4224)), 0, 0, ...vi(z(4224)), ...vi(z(-4224)), 0, 15];
    const sea = new Uint8Array(by(3, [0x78, 2, ...by(1, st('water')), ...by(2, [...by(2, [0, 0]), 0x18, 3, ...by(4, geom)]), ...by(3, st('k')), ...by(4, by(1, st('ocean'))), 0x28, ...vi(4096)]));
    const empty = new Uint8Array(0);
    maplibregl.addProtocol('jpv', async ({ url }) => {
      const [z, x, y] = url.slice(6).split('/').map(Number);
      const n = z < 8 ? 'base' : z < 11 ? `${x >> z - 8}-${y >> z - 8}` : `w${x >> z - 9}-${y >> z - 9}`;
      if (n !== 'base' && !V.has(n)) return { data: (O.has(n) ? sea : empty).slice().buffer };
      const g = await load(n), e = g.i[`${z}/${x}/${y}`];
      return { data: (e === 0 ? sea.slice() : e ? g.b.slice(e[0], e[0] + e[1]) : empty.slice()).buffer };
    });
    const blank = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return new Promise(r => c.toBlob(b => b.arrayBuffer().then(r))); })();
    maplibregl.addProtocol('jph', async ({ url }) => {
      const n = url.slice(6).replaceAll('/', '-'); if (!H.has(n)) return { data: (await blank).slice(0) };
      return { data: await piece(`h${n}.webp`) };
    });
  },
  detail: (() => { try { return localStorage.getItem('ashiato-base') === 'gsi'; } catch { return false; } })(),
  setDetail(on) { this.detail = on; try { localStorage.setItem('ashiato-base', on ? 'gsi' : 'own'); } catch {} this.map.setMaxZoom(on ? 18 : 15); this.map.setStyle(this.style(), { diff: false }); this.label(); },
  label() { if (this.btn) this.btn.textContent = this.detail ? T('簡潔地圖') : T('詳細地圖'); if (this.gps) { this.gps.title = T('目前位置'); this.gps.setAttribute('aria-label', T('目前位置')); } },
  style() {
    const s = this.fullStyle(); if (!this.detail) return s;
    s.sources = { p: s.sources.p, s: s.sources.s, me: s.sources.me, g: { type: 'raster', tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'], tileSize: 256, minzoom: 5, maxzoom: 18, attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a>' } };
    s.layers = [s.layers[0], { id: 'gsi', type: 'raster', source: 'g' }, ...s.layers.filter(l => ['p', 's', 'me'].includes(l.source))]; return s;
  },
  fullStyle() {
    const d = !this.detail && this.dark(), c = d
      ? { land: '#222b33', sea: '#101a26', river: '#22405c', mw: '#8f7a4e', mj: '#57626d', mn: '#38434d', rail: '#6c7886', bnd: '#67717d', t: '#c9d2dc', h: '#141a20', un: '#86aef5', vi: '#ff7a62', on: '#0f1a2c', hill: .55 }
      : { land: '#f4f2ec', sea: '#aecfe2', river: '#8fbbd4', mw: '#e8ab57', mj: '#d9cfbd', mn: '#e3dccf', rail: '#8b93a0', bnd: '#9a93a6', t: '#39424e', h: '#ffffff', un: '#1c3f7c', vi: '#cf3a24', on: '#ffffff', hill: .8 };
    const F = [{ 'zh-Hant': 'Noto Sans TC', 'zh-Hans': 'Noto Sans SC' }[LANG] || 'Noto Sans JP', 'sans-serif'], w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s], k = v => ['==', ['get', 'k'], v];
    const lab = (id, f, min, max, size, col) => ({ id, type: 'symbol', source: 't', minzoom: min, maxzoom: max, filter: f, layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': size, 'symbol-sort-key': ['-', 0, ['get', 'p']], 'text-padding': 6 }, paint: { 'text-color': col || c.t, 'text-halo-color': c.h, 'text-halo-width': 1.4 } });
    const un = ['!', ['has', 'point_count']], col = ['case', ['get', 'v'], c.vi, c.un];
    return { version: 8, sources: {
      v: { type: 'vector', tiles: ['jpv://{z}/{x}/{y}'], minzoom: 4, maxzoom: 12, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, Overture Maps · Terrain: Mapzen, AWS' },
      h: { type: 'raster', tiles: ['jph://{z}/{x}/{y}'], tileSize: 512, minzoom: 5, maxzoom: 9 },
      t: { type: 'geojson', data: this.townData() },
      p: { type: 'geojson', data: this.data, cluster: true, clusterRadius: 34, clusterMaxZoom: 18, maxzoom: 20, clusterProperties: { nv: ['+', ['case', ['get', 'v'], 1, 0]] } },
      s: { type: 'geojson', data: this.selData() },
      me: { type: 'geojson', data: this.meData() } },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
        { id: 'hill', type: 'raster', source: 'h', paint: { 'raster-opacity': c.hill, 'raster-fade-duration': 0 } },
        { id: 'bnd', type: 'line', source: 'v', 'source-layer': 'bnd', paint: { 'line-color': c.bnd, 'line-width': w(5, .6, 12, 1.6), 'line-dasharray': [3, 2] } },
        { id: 'water', type: 'fill', source: 'v', 'source-layer': 'water', filter: ['!=', ['get', 'k'], 'line'], paint: { 'fill-color': c.sea, 'fill-antialias': false } },
        { id: 'seam', type: 'line', source: 'v', 'source-layer': 'water', filter: k('ocean'), paint: { 'line-color': c.sea, 'line-width': 1.6 } },
        { id: 'stream', type: 'line', source: 'v', 'source-layer': 'water', filter: k('line'), minzoom: 9, paint: { 'line-color': c.river, 'line-width': w(9, .4, 14, 2) } },
        { id: 'r3', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 10, filter: ['in', ['get', 'k'], ['literal', ['secondary', 'tertiary']]], paint: { 'line-color': c.mn, 'line-width': w(10, .5, 14, 4) } },
        { id: 'r2', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 7, filter: ['in', ['get', 'k'], ['literal', ['trunk', 'primary']]], paint: { 'line-color': c.mj, 'line-width': w(7, .5, 14, 6) } },
        { id: 'rail', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 7, filter: k('rail'), paint: { 'line-color': c.rail, 'line-width': w(7, .5, 14, 2) } },
        { id: 'r1', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 5, filter: k('motorway'), paint: { 'line-color': c.mw, 'line-width': w(5, .5, 14, 6) } },
        { id: 'wname', type: 'symbol', source: 'v', 'source-layer': 'water', minzoom: 9, filter: ['all', ['has', 'n'], ['step', ['zoom'], k('lake'), 13, ['in', ['get', 'k'], ['literal', ['lake', 'reservoir']]]]], layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 13 }, paint: { 'text-color': c.un, 'text-halo-color': c.h, 'text-halo-width': 1 } },
        lab('town', k('town'), 9, 15, 13), lab('city', ['all', k('city'), ['>=', ['zoom'], ['get', 'z']]], 6, 15, w(6, 12, 11, 17)), lab('pref', k('pref'), 5.2, 7.5, 13, d ? '#a9a3b8' : '#6b6480'),
        { id: 'mea', type: 'fill', source: 'me', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#1a8cff', 'fill-opacity': .15 } },
        { id: 'cl', type: 'circle', source: 'p', filter: ['has', 'point_count'], paint: { 'circle-color': ['case', ['==', ['get', 'nv'], ['get', 'point_count']], c.vi, c.un], 'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 50, 20, 200, 25], 'circle-stroke-width': 2, 'circle-stroke-color': c.h } },
        { id: 'cln', type: 'symbol', source: 'p', filter: ['has', 'point_count'], layout: { 'text-field': ['to-string', ['get', 'point_count']], 'text-font': F, 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': c.on } },
        { id: 'pt', type: 'circle', source: 'p', filter: un, paint: { 'circle-color': ['case', ['get', 'a'], c.h, col], 'circle-radius': w(5, 5, 12, 9), 'circle-stroke-width': 2, 'circle-stroke-color': ['case', ['get', 'a'], col, c.h] } },
        { id: 'ptv', type: 'symbol', source: 'p', filter: ['all', un, ['get', 'v']], minzoom: 7, layout: { 'text-field': '済', 'text-font': F, 'text-size': 10, 'text-allow-overlap': true }, paint: { 'text-color': ['case', ['get', 'a'], c.vi, c.on] } },
        { id: 'ptn', type: 'symbol', source: 'p', filter: un, minzoom: 7, layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, .8], 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-color': col, 'text-halo-color': c.h, 'text-halo-width': 1.8 } },
        { id: 'me', type: 'circle', source: 'me', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#1a8cff', 'circle-radius': 8, 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } },
        { id: 'sel', type: 'circle', source: 's', paint: { 'circle-radius': 17, 'circle-color': 'transparent', 'circle-stroke-width': 4, 'circle-stroke-color': '#f0a03c' } },
      ] };
  },
  towns: [],
  setTowns(g) { if (g) this.towns = g; this.map?.getSource('t')?.setData(this.townData()); },
  townData() { return { type: 'FeatureCollection', features: this.towns.map(g => ({ type: 'Feature', properties: { k: g[1], n: townName(g), p: g[4], z: g[1] === 'city' ? (g[4] > 4e5 ? 5 : g[4] > 15e4 ? 6 : 7) : 0 }, geometry: { type: 'Point', coordinates: [g[3], g[2]] } })) }; },
  selData() { return { type: 'FeatureCollection', features: this.sel ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [this.sel.lng, this.sel.lat] } }] : [] }; },
  // The visitor: a dot, and a circle as wide as the position is uncertain.
  meData() {
    const p = Geo.at, f = (type, coordinates) => ({ type: 'Feature', properties: {}, geometry: { type, coordinates } }); if (!p) return { type: 'FeatureCollection', features: [] };
    const r = p.acc / 6371000 * 180 / Math.PI, ring = Array.from({ length: 65 }, (_, i) => { const a = (i % 64) * Math.PI / 32; return [p.lng + r * Math.cos(a) / Math.cos(p.lat * Math.PI / 180), p.lat + r * Math.sin(a)]; });
    return { type: 'FeatureCollection', features: [...(p.acc > 0 ? [f('Polygon', [ring])] : []), f('Point', [p.lng, p.lat])] };
  },
  setMe() { this.map?.getSource('me')?.setData(this.meData()); this.gps?.setAttribute('aria-pressed', !!Geo.at); },
  covers(p) { return !!p && p.lng >= 118 && p.lng <= 158 && p.lat >= 18 && p.lat <= 49; },
  async start() {
    await this.tiles();
    const m = this.map = new maplibregl.Map({ container: 'map', style: this.style(), bounds: [[128.6, 30.6], [146, 45.7]], fitBoundsOptions: { padding: 10 }, minZoom: 4, maxZoom: this.detail ? 18 : 15, canvasContextAttributes: { antialias: true }, maxBounds: [[118, 18], [158, 49]], dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
    m.touchZoomRotate.disableRotation(); m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl({ onAdd: () => { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group'; const b = this.gps = document.createElement('button'); b.className = 'gps'; b.type = 'button'; b.onclick = () => this.onlocate();
      b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22"/></svg>'; d.append(b); this.label(); return d; }, onRemove() {} }, 'top-right');
    m.on('style.load', () => this.setMe()); m.on('moveend', () => this.onmoved()); this.setMe();
    m.addControl({ onAdd: () => { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group'; const b = this.btn = document.createElement('button'); b.className = 'base'; b.type = 'button'; b.onclick = () => this.setDetail(!this.detail); d.append(b); this.label(); return d; }, onRemove() {} }, 'top-left');
    if (innerWidth <= 760) m.once('load', () => $('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
    m.on('click', async e => {
      if (this.picking) return this.onpick({ lat: +e.lngLat.lat.toFixed(6), lng: +e.lngLat.lng.toFixed(6) });
      const b = 6, f = m.queryRenderedFeatures([[e.point.x - b, e.point.y - b], [e.point.x + b, e.point.y + b]], { layers: ['pt', 'ptn', 'cl'] })[0]; if (!f) return;
      if (f.properties.cluster) { const src = m.getSource('p'), z = await src.getClusterExpansionZoom(f.properties.cluster_id);
        if (z > m.getMaxZoom()) { pop.remove(); return this.onspot((await src.getClusterLeaves(f.properties.cluster_id, 500, 0)).map(x => x.properties.key)); }
        m.easeTo({ center: f.geometry.coordinates, zoom: Math.max(z, m.getZoom() + 1) }); }
      else { pop.remove(); this.onplace(f.properties.key); }
    });
    m.on('mousemove', e => { if (this.picking) { m.getCanvas().style.cursor = 'crosshair'; return; } const f = m.getLayer('pt') && m.queryRenderedFeatures(e.point, { layers: ['pt', 'cl'] })[0]; m.getCanvas().style.cursor = f ? 'pointer' : '';
      if (f && !f.properties.cluster) pop.setLngLat(f.geometry.coordinates).setText(f.properties.n).addTo(m); else pop.remove(); });
    const re = () => m.setStyle(this.style(), { diff: false });
    new MutationObserver(re).observe(document.documentElement, { attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', re);
    new ResizeObserver(() => m.resize()).observe($('#map'));
  },
  show(features) { this.data = { type: 'FeatureCollection', features }; this.map?.getSource('p')?.setData(this.data); },
  select(p) { this.sel = p && has(p) ? { lat: p.lat, lng: p.lng } : null; this.map?.getSource('s')?.setData(this.selData()); },
  fly(p, z) { const m = this.map; if (m && has(p)) m.easeTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), z || 10), padding: { bottom: innerWidth <= 760 ? m.getContainer().clientHeight * .5 : 0 } }); },
  toMe() { const m = this.map; if (m) m.easeTo({ center: [Geo.at.lng, Geo.at.lat], zoom: Math.max(m.getZoom(), 12), padding: { bottom: innerWidth <= 760 && document.body.classList.contains('detail') ? m.getContainer().clientHeight * .5 : 0 } }); },
  fit(ps) { const m = this.map; ps = ps.filter(has); if (!m || !ps.length) return; const b = new maplibregl.LngLatBounds(); ps.forEach(p => b.extend([p.lng, p.lat])); m.fitBounds(b, { padding: { top: 50, left: 50, right: 50, bottom: 50 }, maxZoom: 11, duration: 500 }); },
};
