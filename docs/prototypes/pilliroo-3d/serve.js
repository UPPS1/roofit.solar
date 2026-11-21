// Väike staatiline server: node serve.js  →  http://localhost:5173
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript' };
http
  .createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/pilliroo11-3d.html';
    const f = path.join(__dirname, path.normalize(p));
    if (!f.startsWith(__dirname)) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(f, (err, data) => {
      if (err) {
        res.writeHead(404);
        return res.end('not found');
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
      res.end(data);
    });
  })
  .listen(5173, () => console.log('http://localhost:5173'));
