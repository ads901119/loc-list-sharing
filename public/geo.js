// The visitor's position. It stays in this page: only the fact that it was allowed once is remembered, never the position.
const Geo = {
  at: null, state: 'off', watch: null, onchange() {},   // at: {lat, lng, acc in metres}; state: off, wait, on, denied, fail, none
  set(state, at = null) { const first = state !== this.state; this.state = state; this.at = at; this.onchange(first); },
  start() {
    if (this.watch !== null) return;
    if (!navigator.geolocation) return this.set('none');
    this.set('wait');
    this.watch = navigator.geolocation.watchPosition(({ coords: c }) => {
      const p = { lat: c.latitude, lng: c.longitude, acc: c.accuracy }, o = this.at;
      if (o && km(o, p) * 1000 < 30 && Math.abs(o.acc - p.acc) < 30) return;
      if (!o) try { localStorage.setItem('ashiato-geo', '1'); } catch {}
      this.set('on', p);
    }, e => {
      if (this.at && e.code !== 1) return;   // a tunnel or a slow fix: keep the last position and go on watching
      navigator.geolocation.clearWatch(this.watch); this.watch = null; this.set(e.code === 1 ? 'denied' : 'fail');
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
  },
  // Only for someone who used it before and whose browser still allows it, so no question appears by itself.
  async resume() { try { if (localStorage.getItem('ashiato-geo') && (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') this.start(); } catch {} },
};
