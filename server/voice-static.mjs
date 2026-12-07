import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
};

export async function serveStatic(req, res, folder, pathname) {
  if (!folder || !['GET', 'HEAD'].includes(req.method)) return false;
  try {
    const name = decodeURIComponent(pathname);
    if (name.split('/').some(part => part.startsWith('.')) || name.includes('\\')) return false;
    const root = await realpath(folder);
    const file = await realpath(path.join(root, name === '/' ? 'index.html' : name));
    const relative = path.relative(root, file);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      return false;
    }
    const contentType = types[path.extname(file)];
    if (!contentType) return false;
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  } catch {
    return false;
  }
}
