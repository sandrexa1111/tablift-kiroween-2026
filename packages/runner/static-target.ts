import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const contentTypes: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const browserPolicy = [
  "default-src 'none'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
  "font-src 'self'", "img-src 'self' data:", "manifest-src 'self'",
  "connect-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');

export async function serveStaticTarget(root: string) {
  const directory = await realpath(root);
  if (!(await stat(directory)).isDirectory()) throw new Error('The static target must be a directory.');
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const path = decodeURIComponent(url.pathname);
      if (!['GET', 'HEAD'].includes(request.method ?? '') || url.search
        || !/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(path)
        || path.split('/').some(part => part.startsWith('.'))) {
        response.writeHead(404).end();
        return;
      }
      const filename = resolve(directory, '.' + (path.endsWith('/') ? path + 'index.html' : path));
      const mime = contentTypes[extname(filename)];
      if (!mime || !filename.startsWith(directory + sep) || await realpath(filename) !== filename) {
        response.writeHead(404).end();
        return;
      }
      const file = await stat(filename);
      if (!file.isFile() || file.size > 4 * 1024 * 1024) {
        response.writeHead(404).end();
        return;
      }
      const body = request.method === 'HEAD' ? undefined : await readFile(filename);
      response.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': file.size,
        'Content-Security-Policy': browserPolicy,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      ready();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('The loopback server failed to bind.');
  return {
    origin: 'http://127.0.0.1:' + address.port,
    close: () => new Promise<void>((done, reject) => {
      server.close(error => error ? reject(error) : done());
      server.closeAllConnections();
    }),
  };
}
