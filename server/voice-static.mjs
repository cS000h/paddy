import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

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

const brotliCompressAsync = promisify(brotliCompress);
const compress = {
  // 免费实例休眠后要重新压缩，默认 q11 会让首个请求等太久。
  br: body => brotliCompressAsync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: promisify(gzip),
};
const compressible = new Set(['.js', '.css', '.html']);
const compressed = new Map();

function preferredEncoding(header = '') {
  const weights = new Map();
  for (const entry of header.split(',')) {
    const [name, weight] = entry
      .trim()
      .toLowerCase()
      .split(/\s*;\s*/);
    const quality = weight === undefined ? 1 : Number(weight.match(/^q\s*=\s*(.+)$/)?.[1]);
    weights.set(name, quality >= 0 && quality <= 1 ? quality : 0);
  }
  const wildcard = weights.get('*') ?? 0;
  const br = weights.get('br') ?? wildcard;
  const gzip = weights.get('gzip') ?? wildcard;
  if (br === 0 && gzip === 0) return undefined;
  return br >= gzip ? 'br' : 'gzip';
}

function compressedBody(file, encoding, body) {
  const key = `${encoding}:${file}`;
  const cached = compressed.get(key);
  if (cached?.source.equals(body)) return cached.result;

  // 同名入口文件可能随发布更新，用内容判断压缩结果还能不能复用。
  const result = compress[encoding](body).catch(error => {
    if (compressed.get(key)?.result === result) compressed.delete(key);
    throw error;
  });
  if (cached) compressed.delete(key);
  if (compressed.size >= 32) compressed.delete(compressed.keys().next().value);
  compressed.set(key, { source: body, result });
  return result;
}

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
    const ext = path.extname(file);
    const contentType = types[ext];
    if (!contentType) return false;
    let body = await readFile(file);
    const headers = { 'Content-Type': contentType };
    if (name === '/' || name === '/index.html') {
      headers['Cache-Control'] = 'no-cache';
    } else if (name.startsWith('/assets/') && relative.startsWith('assets' + path.sep)) {
      // Vite 写入 assets 的构建产物带内容哈希，哈希长度可以变化。
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    }
    if (compressible.has(ext)) {
      headers.Vary = 'Accept-Encoding';
      const encoding = preferredEncoding(req.headers['accept-encoding']);
      if (encoding) {
        body = await compressedBody(file, encoding, body);
        headers['Content-Encoding'] = encoding;
      }
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  } catch {
    return false;
  }
}
