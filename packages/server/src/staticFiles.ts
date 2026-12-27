import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8'
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.wasm', '.ttf', '.map']);
const MIN_COMPRESS_BYTES = 1024;
type Encoding = 'br' | 'gzip';

const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

/** Runs on the zlib thread pool, once per file and encoding, so the game loop never waits for it. */
async function compress(filePath: string, encoding: Encoding): Promise<Buffer> {
  const raw = await readFile(filePath);
  if (encoding === 'gzip') return gzipAsync(raw, { level: 9 });
  return brotli(raw, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 10, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length }
  });
}

function pickEncoding(accept: string | string[] | undefined): Encoding | null {
  const offered = String(accept ?? '').split(',').map((part) => part.trim().split(';'))
    .filter(([, q]) => !/^\s*q=0(\.0*)?$/.test(q ?? '')).map(([name]) => name);
  return offered.includes('br') ? 'br' : offered.includes('gzip') ? 'gzip' : null;
}

export type StaticFileHandler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

/**
 * Serves the built client bundle from `rootDir`. Returns a handler that
 * resolves to `true` when it produced a response, `false` when the request
 * should fall through to other handlers (non-GET/HEAD or unknown path).
 */
export function createStaticFileHandler(rootDir: string): StaticFileHandler {
  const root = path.resolve(rootDir);
  const compressed = new Map<string, Promise<Buffer>>();

  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return false;
    }

    const requestPath = decodeRequestPath(req.url ?? '/');
    if (requestPath === null) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return true;
    }

    const relativePath = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
    const filePath = path.resolve(root, relativePath);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return true;
    }

    const fileStat = await stat(filePath).catch(() => null);
    if (!fileStat || !fileStat.isFile()) {
      return false;
    }

    const extension = path.extname(filePath).toLowerCase();
    const version = `${fileStat.size.toString(36)}-${Math.floor(fileStat.mtimeMs).toString(36)}`;
    const etag = `W/"${version}"`;
    const headers: Record<string, string | number> = {
      'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
      ETag: etag,
      // Vite emits content-hashed filenames under assets/; everything else
      // (index.html, manifest JSON) must revalidate so new deploys show up.
      'Cache-Control': relativePath.startsWith('assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache'
    };
    const canCompress = COMPRESSIBLE.has(extension) && fileStat.size >= MIN_COMPRESS_BYTES;
    if (canCompress) headers.Vary = 'Accept-Encoding';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    const encoding = canCompress ? pickEncoding(req.headers['accept-encoding']) : null;
    if (encoding) {
      const key = `${encoding}:${version}:${filePath}`;
      let body = compressed.get(key);
      if (!body) {
        body = compress(filePath, encoding);
        compressed.set(key, body);
        body.catch(() => compressed.delete(key));
      }
      const bytes = await body;
      res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': bytes.length });
      res.end(req.method === 'HEAD' ? undefined : bytes);
      return true;
    }

    res.writeHead(200, { ...headers, 'Content-Length': fileStat.size });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }

    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500);
      }
      res.end();
    });
    stream.pipe(res);
    return true;
  };
}

function decodeRequestPath(url: string): string | null {
  const queryIndex = url.indexOf('?');
  const rawPath = queryIndex === -1 ? url : url.slice(0, queryIndex);
  try {
    const decoded = decodeURIComponent(rawPath);
    if (decoded.includes('\0')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
