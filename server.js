const fs = require('fs');
const http = require('http');
const path = require('path');

const root = __dirname;
const port = Number(process.env.PORT) || 4173;
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function serveStatic(request, response) {
  const pathname = request.url === '/' ? '/index.html' : decodeURIComponent(request.url.split('?')[0]);
  const filePath = path.resolve(root, '.' + pathname);
  if (!filePath.startsWith(root) || path.basename(filePath).startsWith('.')) return sendJson(response, 403, { error: 'Not available.' });
  fs.readFile(filePath, (error, file) => {
    if (error) return sendJson(response, error.code === 'ENOENT' ? 404 : 500, { error: 'File not found.' });
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream' });
    response.end(file);
  });
}

http.createServer(serveStatic).listen(port, '127.0.0.1', () => {
  console.log('Setlist Studio is running at http://localhost:' + port);
});