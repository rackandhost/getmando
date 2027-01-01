// Static server for the production build with the SPA fallback the app needs (`/configure`, deep
// links). It serves nothing under /api: the sidecar is out of scope and the tests stub what they use.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/getmando/browser');
const PORT = Number(process.argv[2] ?? 4300);
// Lighthouse has no way to stub requests, so `--stub-api` answers what the page fetches at startup
// like the e2e fixtures do: the two /api calls, and the dashboard config from the committed example
// (a real /config/dashboard.yaml is mounted in production and is gitignored, so it differs between
// machines). Without the flag, /api/* is a 404 and the config falls back to whatever dist holds.
const STUB_API = process.argv.includes('--stub-api');
const EXAMPLE_CONFIG = path.resolve(ROOT, '../../../config/dashboard.example.yaml');
const STUBS = {
  '/api/capabilities': { write: true },
  '/api/status': { intervalMs: 60_000, apps: {} },
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.yaml': 'text/yaml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

async function isFile(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  if (STUB_API && pathname === '/config/dashboard.yaml') {
    response.writeHead(200, { 'content-type': TYPES['.yaml'] });
    createReadStream(EXAMPLE_CONFIG).pipe(response);
    return;
  }
  if (pathname.startsWith('/api/')) {
    if (STUB_API && pathname in STUBS) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(STUBS[pathname]));
      return;
    }
    response.writeHead(404).end();
    return;
  }

  const requested = path.join(ROOT, decodeURIComponent(pathname));
  const insideRoot = requested.startsWith(ROOT);
  const filePath =
    insideRoot && (await isFile(requested)) ? requested : path.join(ROOT, 'index.html');
  if (!(await isFile(filePath))) {
    response.writeHead(500).end('dist/getmando/browser is missing: run `npm run build` first');
    return;
  }

  response.writeHead(200, {
    'content-type': TYPES[path.extname(filePath)] ?? 'application/octet-stream',
  });
  createReadStream(filePath).pipe(response);
}).listen(PORT, () => console.log(`serving ${ROOT} on http://localhost:${PORT}`));
