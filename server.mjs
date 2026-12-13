import { createServer as createHttpServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));

const CONTENT_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
]);

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "manifest-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export function securityHeaders() {
  return {
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}

function sendText(res, status, text, options = {}) {
  const body = Buffer.from(text, 'utf8');
  const headers = {
    ...securityHeaders(),
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.byteLength),
    'Cache-Control': 'no-store',
    ...(options.headers || {}),
  };
  if (options.allow) headers.Allow = options.allow;
  res.writeHead(status, headers);
  if (options.head) {
    res.end();
  } else {
    res.end(body);
  }
}

/**
 * A read-only static server. It writes nothing, so it can run from the
 * read-only project tree. There is deliberately no server-side plan store.
 */
export function createServer({ root = ROOT } = {}) {
  const absoluteRoot = resolve(root);

  return createHttpServer(async (req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed\n', {
        allow: 'GET, HEAD',
        head: method === 'HEAD',
      });
      return;
    }

    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      sendText(res, 400, 'Bad Request\n', { head: method === 'HEAD' });
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      sendText(res, 400, 'Bad Request\n', { head: method === 'HEAD' });
      return;
    }

    if (pathname === '/healthz') {
      const body = JSON.stringify(
        {
          status: 'ok',
          service: 'testable',
          network: 'disabled',
          serverState: 'none',
          adapters: [],
        },
        null,
        2,
      );
      const buffer = Buffer.from(body, 'utf8');
      res.writeHead(200, {
        ...securityHeaders(),
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': String(buffer.byteLength),
        'Cache-Control': 'no-store',
      });
      res.end(method === 'HEAD' ? undefined : buffer);
      return;
    }

    if (pathname === '/') pathname = '/index.html';

    const relative = pathname.replace(/^\/+/, '');
    const segments = relative.split('/').filter(Boolean);
    if (
      relative === '' ||
      relative.includes('\0') ||
      segments.length === 0 ||
      segments.some((segment) => segment.startsWith('.') || segment === 'node_modules')
    ) {
      sendText(res, 404, 'Not found. Try / or /healthz.\n', { head: method === 'HEAD' });
      return;
    }

    const filePath = resolve(absoluteRoot, relative);
    if (filePath !== absoluteRoot && !filePath.startsWith(absoluteRoot + sep)) {
      sendText(res, 403, 'Forbidden\n', { head: method === 'HEAD' });
      return;
    }

    let info;
    try {
      info = await stat(filePath);
    } catch (error) {
      if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
        sendText(res, 404, 'Not found. Try / or /healthz.\n', { head: method === 'HEAD' });
      } else {
        sendText(res, 500, 'Server error\n', { head: method === 'HEAD' });
      }
      return;
    }

    if (!info.isFile()) {
      sendText(res, 404, 'Not found. Try / or /healthz.\n', { head: method === 'HEAD' });
      return;
    }

    let body;
    try {
      body = await readFile(filePath);
    } catch {
      sendText(res, 500, 'Server error\n', { head: method === 'HEAD' });
      return;
    }

    const type =
      CONTENT_TYPES.get(extname(filePath).toLowerCase()) ||
      (filePath.endsWith(`${sep}LICENSE`) ? 'text/plain; charset=utf-8' : 'application/octet-stream');
    res.writeHead(200, {
      ...securityHeaders(),
      'Content-Type': type,
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'no-store',
    });
    res.end(method === 'HEAD' ? undefined : body);
  });
}

export function parsePort(value, fallback = 4173) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 65535 ? number : fallback;
}

export function startServer({ port = parsePort(process.env.PORT), host = process.env.HOST || '0.0.0.0', root = ROOT } = {}) {
  const server = createServer({ root });
  server.on('error', (error) => {
    console.error(`Testable server error: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    const address = server.address();
    const actualPort = address && typeof address === 'object' ? address.port : port;
    console.log(`Testable listening on http://${host}:${actualPort} (no outbound network, no server-side state)`);
  });
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const server = startServer();
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => process.exit(0));
    const timer = setTimeout(() => process.exit(1), 5000);
    timer.unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
