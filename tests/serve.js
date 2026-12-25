// Static server for public/. `npm start`, then open http://localhost:8000
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'public'), T = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', svg: 'image/svg+xml' };
const serve = port => new Promise(ok => { const s = http.createServer((q, r) => {
  const f = path.normalize(path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')));
  if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); r.end(b); });
}).listen(port, () => ok(s)); });
module.exports = serve;
if (require.main === module) serve(+process.argv[2] || 8000).then(() => console.log('http://localhost:' + (process.argv[2] || 8000)));
