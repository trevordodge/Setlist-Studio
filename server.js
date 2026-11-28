const fs = require('fs');
const http = require('http');
const path = require('path');

const root = __dirname;
const port = Number(process.env.PORT) || 4173;
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8'
};
// Only these files are served as the website. Backend code (api/, lib/) is never exposed.
const publicFiles = new Set(['/index.html', '/app.js', '/styles.css', '/account.css']);

function loadEnv(fileName) {
  const envPath = path.join(root, fileName);
  if (!fs.existsSync(envPath)) return;
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  });
}

loadEnv('.env.local');
loadEnv('.env');

const apiHandler = require('./lib/router'); // required after the env files load

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function serveStatic(pathname, response) {
  const name = pathname === '/' ? '/index.html' : pathname;
  if (!publicFiles.has(name)) return sendJson(response, 404, { error: 'File not found.' });
  fs.readFile(path.join(root, name), (error, file) => {
    if (error) return sendJson(response, 500, { error: 'Could not read the file.' });
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(name)] || 'application/octet-stream' });
    response.end(file);
  });
}

http.createServer((request, response) => {
  const pathname = request.url.split('?')[0];
  if (pathname.startsWith('/api/')) return apiHandler(request, response);
  return serveStatic(pathname, response);
}).listen(port, '127.0.0.1', () => {
  console.log('Setlist Studio is running at http://localhost:' + port);
});
