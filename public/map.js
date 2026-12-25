// Street detail when zooming in. Any OpenMapTiles-compatible TileJSON works here; OpenFreeMap is free, without a key and without guarantees.
const STREETS = 'https://tiles.openfreemap.org/planet';
const OWN = new Set(['bnd', 'water', 'seam', 'stream', 'r3', 'r2', 'rail', 'r1', 'wname', 'town', 'city']);
// Japan basemap served with the site: map/v*.bin are gzip bundles of vector tiles (length, JSON index, tiles),
// map/h*.webp is hillshade, map/index.json lists them. The other map is GSI's tile service.
const MapView = {
  map: null, data: { type: 'FeatureCollection', features: [] }, onpick() {}, onplace() {}, onspot() {}, onlocate() {}, onmoved() {}, onadd() {}, canadd() { return true; }, sel: null, spot: null,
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
  setDetail(on) { this.detail = on; try { localStorage.setItem('ashiato-base', on ? 'gsi' : 'own'); } catch {} this.map.setMaxZoom(on ? 18 : 19); this.map.setStyle(this.style(), { diff: false }); this.label(); },
  label() { if (this.btn) this.btn.textContent = this.detail ? T('一般地圖') : T('地理院地圖'); if (this.gps) { this.gps.title = T('目前位置'); this.gps.setAttribute('aria-label', T('目前位置')); } },
  style() {
    const s = this.fullStyle(); if (!this.detail) return s;
    s.sources = { p: s.sources.p, s: s.sources.s, me: s.sources.me, g: { type: 'raster', tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'], tileSize: 256, minzoom: 5, maxzoom: 18, attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a>' } };
    s.layers = [s.layers[0], { id: 'gsi', type: 'raster', source: 'g' }, ...s.layers.filter(l => ['p', 's', 'me'].includes(l.source))]; return s;
  },
  fullStyle() {
    const d = !this.detail && this.dark(), c = d
      ? { land: '#222b33', sea: '#101a26', river: '#22405c', mw: '#8f7a4e', mj: '#57626d', mn: '#38434d', rail: '#6c7886', bnd: '#67717d', t: '#c9d2dc', h: '#141a20', un: '#86aef5', vi: '#ff7a62', on: '#0f1a2c', hill: .55, st: '#424e59', ma: '#5d6974', case: '#182027', path: '#5a6672', wood: '#1f3a30', grass: '#26402f', sand: '#3b3a2e', use: '#28323b', build: '#2d3740', edge: '#3a4651', quiet: '#9aa6b2', poi: '#a9b89a', stop: '#d7b98a' }
      : { land: '#f4f2ec', sea: '#aecfe2', river: '#8fbbd4', mw: '#e8ab57', mj: '#d9cfbd', mn: '#e3dccf', rail: '#8b93a0', bnd: '#9a93a6', t: '#39424e', h: '#ffffff', un: '#1c3f7c', vi: '#cf3a24', on: '#ffffff', hill: .8, st: '#ffffff', ma: '#fbe9bf', case: '#d6cdbd', path: '#c3b7a2', wood: '#bcd8aa', grass: '#cfe5b9', sand: '#efe3bd', use: '#ebe5da', build: '#e4ddd0', edge: '#d2c8b7', quiet: '#6d7580', poi: '#5d7048', stop: '#7a4b12' };
    const F = [{ 'zh-Hant': 'Noto Sans TC', 'zh-Hans': 'Noto Sans SC' }[LANG] || 'Noto Sans JP', 'sans-serif'], w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s], k = v => ['==', ['get', 'k'], v];
    const lab = (id, f, min, max, size, col) => ({ id, type: 'symbol', source: 't', minzoom: min, maxzoom: max, filter: f, layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': size, 'symbol-sort-key': ['-', 0, ['get', 'p']], 'text-padding': 6 }, paint: { 'text-color': col || c.t, 'text-halo-color': c.h, 'text-halo-width': 1.4 } });
    const o = this.osm && !this.detail ? this.streetLayers(c, F, d) : { land: [], water: [], roads: [], names: [] };
    const un = ['!', ['has', 'point_count']], col = ['case', ['get', 'v'], c.vi, c.un];
    const s = { version: 8, sources: {
      ...(o.land.length ? { o: { type: 'vector', url: STREETS } } : {}),
      v: { type: 'vector', tiles: ['jpv://{z}/{x}/{y}'], minzoom: 4, maxzoom: 12, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, Overture Maps · Terrain: Mapzen, AWS' },
      h: { type: 'raster', tiles: ['jph://{z}/{x}/{y}'], tileSize: 512, minzoom: 5, maxzoom: 9 },
      t: { type: 'geojson', data: this.townData() },
      p: { type: 'geojson', data: this.data, cluster: true, clusterRadius: 34, clusterMaxZoom: 19, maxzoom: 20, clusterProperties: { nv: ['+', ['case', ['get', 'v'], 1, 0]] } },
      s: { type: 'geojson', data: this.selData() },
      me: { type: 'geojson', data: this.meData() } },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
        { id: 'hill', type: 'raster', source: 'h', paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, c.hill, 14.5, 0], 'raster-fade-duration': 0 } },
        ...o.land,
        { id: 'bnd', type: 'line', source: 'v', 'source-layer': 'bnd', paint: { 'line-color': c.bnd, 'line-width': w(5, .6, 12, 1.6), 'line-dasharray': [3, 2] } },
        { id: 'water', type: 'fill', source: 'v', 'source-layer': 'water', filter: ['!=', ['get', 'k'], 'line'], paint: { 'fill-color': c.sea, 'fill-antialias': false } },
        { id: 'seam', type: 'line', source: 'v', 'source-layer': 'water', filter: k('ocean'), paint: { 'line-color': c.sea, 'line-width': 1.6 } },
        { id: 'stream', type: 'line', source: 'v', 'source-layer': 'water', filter: k('line'), minzoom: 9, paint: { 'line-color': c.river, 'line-width': w(9, .4, 14, 2) } },
        ...o.water,
        { id: 'r3', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 10, filter: ['in', ['get', 'k'], ['literal', ['secondary', 'tertiary']]], paint: { 'line-color': c.mn, 'line-width': w(10, .5, 14, 4) } },
        { id: 'r2', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 7, filter: ['in', ['get', 'k'], ['literal', ['trunk', 'primary']]], paint: { 'line-color': c.mj, 'line-width': w(7, .5, 14, 6) } },
        { id: 'rail', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 7, filter: k('rail'), paint: { 'line-color': c.rail, 'line-width': w(7, .5, 14, 2) } },
        { id: 'r1', type: 'line', source: 'v', 'source-layer': 'road', minzoom: 5, filter: k('motorway'), paint: { 'line-color': c.mw, 'line-width': w(5, .5, 14, 6) } },
        ...o.roads,
        { id: 'wname', type: 'symbol', source: 'v', 'source-layer': 'water', minzoom: 9, filter: ['all', ['has', 'n'], ['step', ['zoom'], k('lake'), 13, ['in', ['get', 'k'], ['literal', ['lake', 'reservoir']]]]], layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 13 }, paint: { 'text-color': c.un, 'text-halo-color': c.h, 'text-halo-width': 1 } },
        lab('town', k('town'), 9, 24, 13), lab('city', ['all', k('city'), ['>=', ['zoom'], ['get', 'z']]], 6, 24, w(6, 12, 11, 17)), lab('pref', k('pref'), 5.2, 7.5, 13, d ? '#a9a3b8' : '#6b6480'),
        ...o.names,
        { id: 'mea', type: 'fill', source: 'me', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#1a8cff', 'fill-opacity': .15 } },
        { id: 'cl', type: 'circle', source: 'p', filter: ['has', 'point_count'], paint: { 'circle-color': ['case', ['==', ['get', 'nv'], ['get', 'point_count']], c.vi, c.un], 'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 50, 20, 200, 25], 'circle-stroke-width': 2, 'circle-stroke-color': c.h } },
        { id: 'cln', type: 'symbol', source: 'p', filter: ['has', 'point_count'], layout: { 'text-field': ['to-string', ['get', 'point_count']], 'text-font': F, 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': c.on } },
        { id: 'pt', type: 'circle', source: 'p', filter: un, paint: { 'circle-color': ['case', ['get', 'a'], c.h, col], 'circle-radius': w(5, 5, 12, 9), 'circle-stroke-width': 2, 'circle-stroke-color': ['case', ['get', 'a'], col, c.h] } },
        { id: 'ptv', type: 'symbol', source: 'p', filter: ['all', un, ['get', 'v']], minzoom: 7, layout: { 'text-field': '済', 'text-font': F, 'text-size': 10, 'text-allow-overlap': true }, paint: { 'text-color': ['case', ['get', 'a'], c.vi, c.on] } },
        { id: 'ptn', type: 'symbol', source: 'p', filter: un, minzoom: 7, layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, .8], 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-color': col, 'text-halo-color': c.h, 'text-halo-width': 1.8 } },
        { id: 'me', type: 'circle', source: 'me', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#1a8cff', 'circle-radius': 8, 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } },
        { id: 'sel', type: 'circle', source: 's', paint: { 'circle-radius': 17, 'circle-color': 'transparent', 'circle-stroke-width': 4, 'circle-stroke-color': '#f0a03c' } },
      ] };
    if (this.osm === 2 && !this.detail) for (const l of s.layers) if (OWN.has(l.id)) l.maxzoom = 12;
    return s;
  },
  // ---------- street detail ----------
  // From zoom 12 up the map is drawn from OpenStreetMap data in OpenMapTiles form. Nothing is requested before zoom 11.
  // osm: 0 not asked yet, 1 asked, our own layers still show, 2 there, our own roads, water and names stop at zoom 12.
  osm: 0, good: 0, retry: 0,
  streetLayers(c, F, d) {
    const get = k => ['get', k], is = (...v) => ['in', get('class'), ['literal', v]], lin = (...s) => ['interpolate', ['linear'], ['zoom'], ...s], ex = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s];
    const tunnel = ['==', get('brunnel'), 'tunnel'], open = ['!=', get('brunnel'), 'tunnel'], line = ['==', ['geometry-type'], 'LineString'], area = ['==', ['geometry-type'], 'Polygon'], and = (...f) => ['all', ...f];
    const o = (id, type, src, min, filter, paint, layout) => ({ id: 'o-' + id, type, source: 'o', 'source-layer': src, minzoom: min, filter, paint, ...(layout ? { layout } : {}) });
    const fill = (id, src, min, f, col, a = 1) => o(id, 'fill', src, min, f, { 'fill-color': col, 'fill-opacity': lin(min, 0, min + 1, a), 'fill-antialias': false });
    // [id, classes, first zoom, widths, colour at zoom 12, colour in the street]; the widths start as those of our own roads.
    const roads = [['path', ['path', 'pedestrian'], 14, [14, .7, 19, 4], c.path, c.path], ['service', ['service', 'track'], 13.5, [13.5, .4, 16, 2.5, 19, 9], c.mn, c.st], ['minor', ['minor', 'busway', 'raceway'], 12, [12, .3, 14, 2.4, 19, 20], c.mn, c.st],
      ['mid', ['secondary', 'tertiary'], 11, [10, .5, 14, 4, 19, 26], c.mn, c.st], ['main', ['trunk', 'primary'], 11, [7, .5, 14, 6, 19, 32], c.mj, c.ma], ['fast', ['motorway'], 11, [5, .5, 14, 6, 19, 32], c.mw, c.mw]];
    const ramp = n => ['*', ['case', ['==', get('ramp'), 1], .55, 1], n], wide = (s, add) => ex(...s.map((x, i) => i % 2 ? (add ? ['+', ramp(x), add] : ramp(x)) : x)), into = (min, a = 1) => lin(...(min < 12 ? [11.7, 0, 12] : [min, 0, min + .5]), ['case', tunnel, a * .35, a]);
    const round = { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['coalesce', get('layer'), 0] };
    const name = LANG === 'en' ? ['coalesce', get('name:en'), get('name_en'), get('name:latin'), get('name')] : ['coalesce', get('name:ja'), get('name')];
    // Names wait until the data is there, so that no town is labelled twice.
    const text = (id, src, min, f, size, col, layout) => o(id, 'symbol', src, this.osm === 2 ? min : 24, and(['has', 'name'], f), { 'text-color': col, 'text-halo-color': c.h, 'text-halo-width': 1.4 }, { 'text-field': name, 'text-font': F, 'text-size': size, 'text-padding': 4, 'text-max-width': 8, ...layout });
    const along = { 'symbol-placement': 'line', 'text-max-angle': 35, 'symbol-spacing': 350 }, dot = { 'text-field': ['concat', '•\n', name], 'text-line-height': 1.05, 'text-padding': 8, 'symbol-sort-key': get('rank') };
    const station = and(['==', get('class'), 'railway'], ['in', get('subclass'), ['literal', ['station', 'halt']]]), sights = ['museum', 'castle', 'park', 'attraction', 'zoo', 'aquarium', 'garden', 'monument'];
    return {
      land: [fill('wood', 'landcover', 11.5, is('wood'), c.wood, .55), fill('grass', 'landcover', 11.5, is('grass', 'wetland'), c.grass, .5), fill('farm', 'landcover', 12, is('farmland'), c.grass, .2), fill('sand', 'landcover', 11.5, is('sand', 'rock'), c.sand, .6), fill('use', 'landuse', 12, is('school', 'university', 'college', 'hospital', 'cemetery', 'stadium', 'pitch', 'playground', 'zoo'), c.use, .7), fill('park', 'park', 12, area, c.grass, .3)],
      water: [o('water', 'fill', 'water', 11, open, { 'fill-color': c.sea, 'fill-opacity': lin(11.7, 0, 12, 1) }), o('stream', 'line', 'waterway', 11, open, { 'line-color': c.river, 'line-width': ex(9, .4, 14, 2, 19, 8), 'line-opacity': lin(11.7, 0, 12, 1) }),
        fill('apron', 'aeroway', 12, area, c.use, 1), o('runway', 'line', 'aeroway', 12, line, { 'line-color': c.mj, 'line-width': ex(12, 1.5, 14, 8, 19, 60) }), o('pier', 'fill', 'transportation', 13, area, { 'fill-color': c.land }),
        o('build', 'fill', 'building', 13.5, ['!=', get('hide_3d'), 'x'], { 'fill-color': c.build, 'fill-outline-color': c.edge, 'fill-opacity': lin(13.5, 0, 14.5, 1) })],
      roads: [...roads.filter(r => r[0] !== 'path').map(([id, k, min, s]) => o(id + '-c', 'line', 'transportation', 13, and(line, is(...k)), { 'line-color': c.case, 'line-width': wide(s, 1.6), 'line-opacity': lin(13, 0, 14.5, ['case', tunnel, .2, 1]) }, round)),
        ...roads.map(([id, k, min, s, a, b]) => o(id, 'line', 'transportation', min, and(line, is(...k)), { 'line-color': lin(12.5, a, 14.5, b), 'line-width': wide(s), 'line-opacity': into(min), ...(id === 'path' ? { 'line-dasharray': [2, 1.2] } : {}) }, id === 'path' ? undefined : round)),
        o('rail', 'line', 'transportation', 11, is('rail', 'transit'), { 'line-color': c.rail, 'line-width': ex(7, .5, 14, 2, 19, 4), 'line-opacity': into(11) }),
        o('ties', 'line', 'transportation', 14.5, and(is('rail', 'transit'), open), { 'line-color': c.rail, 'line-width': ex(14.5, 5, 19, 11), 'line-dasharray': [.2, 2.5], 'line-opacity': lin(14.5, 0, 15.5, .8) }),
        o('bnd', 'line', 'boundary', 12, and(['<=', get('admin_level'), 4], ['!=', get('maritime'), 1]), { 'line-color': c.bnd, 'line-width': 1.6, 'line-dasharray': [3, 2] })],
      names: [text('road2', 'transportation_name', 15, and(line, is('minor', 'service', 'pedestrian', 'path')), 12, c.t, along), text('road1', 'transportation_name', 13, and(line, is('motorway', 'trunk', 'primary', 'secondary', 'tertiary')), 12, c.t, along),
        text('river', 'waterway', 13, line, 12, c.un, along), text('lake', 'water_name', 12, ['!', is('ocean', 'sea')], 13, c.un, { 'symbol-placement': 'point' }),
        text('poi2', 'poi', 16, is('school', 'college', 'university', 'hospital', 'town_hall', 'post', 'library', 'theatre', 'stadium', 'harbor', 'ferry_terminal'), 12, c.poi, dot), text('poi1', 'poi', 15, ['any', is('place_of_worship', ...sights)], 12, c.poi, dot),
        text('peak', 'mountain_peak', 12, true, 12, c.poi, { 'text-field': ['concat', '▲\n', name, ['case', ['has', 'ele'], ['concat', '\n', ['to-string', get('ele')], ' m'], '']], 'symbol-sort-key': get('rank') }),
        text('place2', 'place', 13, ['step', ['zoom'], is('suburb', 'quarter', 'village'), 14, is('suburb', 'quarter', 'village', 'hamlet', 'neighbourhood', 'isolated_dwelling')], ex(13, 12, 17, 15), c.quiet, { 'symbol-sort-key': get('rank') }),
        text('stop', 'poi', 13, station, ex(13, 12, 17, 15), c.stop, { ...dot, 'text-field': LANG === 'en' ? ['concat', '■\n', name] : ['concat', '■\n', name, ['case', ['==', ['slice', name, -1], '駅'], '', '駅']] }),
        text('place1', 'place', 12, is('city', 'town', 'island'), ['match', get('class'), 'city', 17, 13], c.t, { 'symbol-sort-key': get('rank') })],
    };
  },
  // Called as the map zooms: asks for the street data the first time it is needed, and again some time after a failure.
  needStreets() {
    const m = this.map; if (this.osm || this.detail || m.getZoom() < 11 || Date.now() < this.retry || !m.getSource('p')) return;
    this.osm = 1; this.good = 0; const s = this.style(); m.addSource('o', s.sources.o);
    s.layers.forEach((l, i) => { if (l.source === 'o') m.addLayer(l, s.layers.slice(i).find(x => x.source !== 'o').id); });
  },
  // Our own layers hand over to the street data, or come back when it fails.
  setStreets(n) {
    if (this.osm === n || !this.osm) return; this.osm = n; const m = this.map;
    for (const l of this.style().layers) if (m.getLayer(l.id) && (OWN.has(l.id) || l.source === 'o' && l.type === 'symbol')) m.setLayerZoomRange(l.id, l.minzoom ?? 0, l.maxzoom ?? 24);
  },
  watchStreets() {
    const m = this.map; m.on('zoom', () => this.needStreets()); m.on('style.load', () => this.needStreets());
    m.on('sourcedata', e => { if (e.sourceId !== 'o' || e.tile?.state !== 'loaded') return; this.good = Date.now(); if (m.isSourceLoaded('o')) this.setStreets(2); });
    m.on('idle', () => { if (this.osm === 1 && this.good && m.getSource('o') && m.isSourceLoaded('o')) this.setStreets(2); });
    m.on('error', e => { if (e.sourceId !== 'o') return console.error(e.error);
      if (e.tile) { if (Date.now() - this.good > 5000) this.setStreets(1); return; }
      this.setStreets(1); this.retry = Date.now() + 30000; for (const l of m.getStyle().layers) if (l.source === 'o') m.removeLayer(l.id); if (m.getSource('o')) m.removeSource('o'); this.osm = 0; });
  },
  restyle() { this.map?.setStyle(this.style(), { diff: false }); },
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
    const m = this.map = new maplibregl.Map({ container: 'map', style: this.style(), bounds: [[128.6, 30.6], [146, 45.7]], fitBoundsOptions: { padding: 10 }, minZoom: 4, maxZoom: this.detail ? 18 : 19, canvasContextAttributes: { antialias: true }, maxBounds: [[118, 18], [158, 49]], dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
    m.touchZoomRotate.disableRotation(); m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl({ onAdd: () => { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group'; const b = this.gps = document.createElement('button'); b.className = 'gps'; b.type = 'button'; b.onclick = () => this.onlocate();
      b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22"/></svg>'; d.append(b); this.label(); return d; }, onRemove() {} }, 'top-right');
    this.watchStreets(); m.on('style.load', () => this.setMe()); m.on('moveend', () => this.onmoved()); this.setMe();
    m.addControl({ onAdd: () => { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group'; const b = this.btn = document.createElement('button'); b.className = 'base'; b.type = 'button'; b.onclick = () => this.setDetail(!this.detail); d.append(b); this.label(); return d; }, onRemove() {} }, 'top-left');
    if (innerWidth <= 760) m.once('load', () => $('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
    let down = 0; m.getCanvasContainer().addEventListener('pointerdown', e => { down = e.timeStamp; }, true);
    // A double tap zooms; the window its first tap opened goes away again.
    m.on('zoomstart', () => { if (this.spot && Date.now() - this.spot.t < 500) this.closeSpot(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !$('dialog[open]')) this.closeSpot(); });
    m.on('click', async e => {
      if (this.picking) return this.onpick({ lat: +e.lngLat.lat.toFixed(6), lng: +e.lngLat.lng.toFixed(6) });
      if (!m.getLayer('pt')) return; // the style is being rebuilt
      const open = this.closeSpot(), o = e.originalEvent, b = 6, f = m.queryRenderedFeatures([[e.point.x - b, e.point.y - b], [e.point.x + b, e.point.y + b]], { layers: ['pt', 'ptn', 'cl'] })[0];
      if (!f) { if (!open && this.canadd() && o.detail < 2 && o.timeStamp - down < 600) this.openSpot(e); return; }
      if (f.properties.cluster) { const src = m.getSource('p'), z = await src.getClusterExpansionZoom(f.properties.cluster_id);
        if (z > m.getMaxZoom()) { pop.remove(); return this.onspot((await src.getClusterLeaves(f.properties.cluster_id, 500, 0)).map(x => x.properties.key)); }
        m.easeTo({ center: f.geometry.coordinates, zoom: Math.max(z, m.getZoom() + 1) }); }
      else { pop.remove(); this.onplace(f.properties.key); }
    });
    m.on('mousemove', e => { if (this.picking) { m.getCanvas().style.cursor = 'crosshair'; return; } const f = m.getLayer('pt') && m.queryRenderedFeatures(e.point, { layers: ['pt', 'cl'] })[0]; m.getCanvas().style.cursor = f ? 'pointer' : '';
      if (f && !f.properties.cluster) pop.setLngLat(f.geometry.coordinates).setText(f.properties.n).addTo(m); else pop.remove(); });
    const re = () => this.restyle();
    new MutationObserver(re).observe(document.documentElement, { attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', re);
    new ResizeObserver(() => m.resize()).observe($('#map'));
  },
  // ---------- a spot without a marker ----------
  // The landmark whose name is under the pointer, with its own position.
  landmark({ x, y }) {
    const m = this.map, b = 8, ids = ['o-stop', 'o-poi1', 'o-poi2', 'o-peak', 'o-lake', 'o-place1'].filter(i => m.getLayer(i)); if (!ids.length) return null;
    const away = f => { if (f.geometry.type !== 'Point') return 99; const q = m.project(f.geometry.coordinates); return Math.hypot(q.x - x, q.y - y); };
    const f = m.queryRenderedFeatures([[x - b, y - b], [x + b, y + b]], { layers: ids }).filter(f => f.layer.id !== 'o-place1' || f.properties.class === 'island').sort((a, b) => away(a) - away(b))[0]; if (!f) return null;
    const p = f.properties; let name = String((LANG === 'en' ? p['name:en'] || p.name_en || p['name:latin'] : p['name:ja']) || p.name || '').trim().slice(0, 120); if (!name) return null;
    if (f.layer.id === 'o-stop' && LANG !== 'en' && !name.endsWith('駅')) name += '駅';
    const [lng, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : []; return { name, lat, lng };
  },
  townAt(p) { let r = null, d = 40; for (const g of this.towns) if (g[1] !== 'pref') { const k = km(p, { lat: g[2], lng: g[3] }); if (k < d) { d = k; r = g; } } return r; },
  openSpot(e) {
    const l = this.landmark(e.point), s = { name: l?.name || '', lat: +(l?.lat ?? e.lngLat.lat).toFixed(6), lng: +(l?.lng ?? e.lngLat.lng).toFixed(6) }, g = !l && this.townAt(s);
    const d = document.createElement('div'), t = document.createElement('b'), b = document.createElement('button'); t.textContent = s.name || (g ? T('{0} 附近', townName(g)) : `${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}`);
    b.className = 'b p'; b.type = 'button'; b.textContent = T('加入我的清單'); b.onclick = () => this.onadd(s); d.append(t, b);
    const pin = new maplibregl.Marker({ color: '#f0a03c' }).setLngLat([s.lng, s.lat]).addTo(this.map); pin.getElement().style.pointerEvents = 'none';
    const pop = new maplibregl.Popup({ className: 'spot', closeButton: false, closeOnClick: false, maxWidth: '260px', offset: { top: [0, 8], 'top-left': [0, 8], 'top-right': [0, 8], bottom: [0, -42], 'bottom-left': [0, -42], 'bottom-right': [0, -42], left: [18, -20], right: [-18, -20] } }).setLngLat([s.lng, s.lat]).setDOMContent(d).addTo(this.map);
    this.spot = { pin, pop, t: Date.now() };
  },
  closeSpot() {
    const s = this.spot; if (!s) return false; this.spot = null; const f = s.pop.getElement()?.contains(document.activeElement);
    s.pop.remove(); s.pin.remove(); if (f) this.map.getCanvas().focus({ preventScroll: true }); return true;
  },
  show(features) { this.data = { type: 'FeatureCollection', features }; this.map?.getSource('p')?.setData(this.data); },
  select(p) { this.sel = p && has(p) ? { lat: p.lat, lng: p.lng } : null; this.map?.getSource('s')?.setData(this.selData()); },
  fly(p, z) { const m = this.map; if (m && has(p)) m.easeTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), z || (p.coord_level && p.coord_level !== 'site' ? 11 : 12)), padding: { bottom: innerWidth <= 760 ? m.getContainer().clientHeight * .5 : 0 } }); },
  toMe() { const m = this.map; if (m) m.easeTo({ center: [Geo.at.lng, Geo.at.lat], zoom: Math.max(m.getZoom(), 12), padding: { bottom: innerWidth <= 760 && document.body.classList.contains('detail') ? m.getContainer().clientHeight * .5 : 0 } }); },
  fit(ps) { const m = this.map; ps = ps.filter(has); if (!m || !ps.length) return; const b = new maplibregl.LngLatBounds(); ps.forEach(p => b.extend([p.lng, p.lat])); m.fitBounds(b, { padding: { top: 50, left: 50, right: 50, bottom: 50 }, maxZoom: 12, duration: 500 }); },
};
