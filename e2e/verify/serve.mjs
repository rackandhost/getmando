// Stands in for nginx.conf: static build with SPA fallback, the config file from this run's
// directory, and /api/ proxied to the sidecar. Started by verify-mando.sh.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const [root, port, apiPort, configPath, marker] = process.argv.slice(2);
const runId = marker.split('=')[1];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const isFile = (file) =>
  stat(file).then(
    (stats) => stats.isFile(),
    () => false,
  );

function send(response, status, type, body) {
  response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  response.end(body);
}

http
  .createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');

    if (pathname === '/__verify') return send(response, 200, 'text/plain', runId);
    if (pathname === '/health') return send(response, 200, 'text/plain', 'healthy\n');

    if (pathname.startsWith('/api/')) {
      const upstream = http.request(
        {
          host: '127.0.0.1',
          port: apiPort,
          path: request.url,
          method: request.method,
          headers: request.headers,
        },
        (answer) => {
          response.writeHead(answer.statusCode, answer.headers);
          answer.pipe(response);
        },
      );
      upstream.on('error', () => send(response, 502, 'text/plain', 'sidecar unreachable'));
      return request.pipe(upstream);
    }

    if (pathname.startsWith('/config/')) {
      if (pathname !== '/config/dashboard.yaml' || !(await isFile(configPath))) {
        return send(response, 404, 'text/plain', 'not found');
      }
      response.writeHead(200, {
        'content-type': 'text/yaml; charset=utf-8',
        'cache-control': 'no-store',
      });
      return createReadStream(configPath).pipe(response);
    }

    const requested = path.join(root, decodeURIComponent(pathname));
    const file =
      requested.startsWith(root) && (await isFile(requested))
        ? requested
        : path.join(root, 'index.html');
    response.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    });
    createReadStream(file).pipe(response);
  })
  .listen(Number(port), '127.0.0.1');
