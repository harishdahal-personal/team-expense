// Serves the web app's files (the "web" folder) with security headers.
// Unknown paths without a file extension return index.html so the single-page app can handle them.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

export function securityHeaders(authority = '') {
  let idp = '';
  try { if (authority) idp = ' ' + new URL(authority).origin; } catch { /* ignore a bad authority; sign-in simply will not be allowed */ }
  return {
    'content-security-policy': `default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; ` +
      `img-src 'self' data:; connect-src 'self'${idp}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY'
  };
}

export function serveStatic(dir, extraHeaders = {}) {
  const root = path.resolve(dir);
  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let rel;
    try { rel = decodeURIComponent(req.path); } catch { return next(); }
    if (rel.endsWith('/')) rel += 'index.html';
    let file = path.resolve(root, '.' + rel);
    if (file !== root && !file.startsWith(root + path.sep)) return next();
    let data;
    try { data = await readFile(file); }
    catch {
      if (path.extname(rel)) return next();
      file = path.join(root, 'index.html');
      try { data = await readFile(file); } catch { return next(); }
    }
    const ext = path.extname(file);
    res.statusCode = 200;
    res.setHeader('content-type', TYPES[ext] || 'application/octet-stream');
    res.setHeader('cache-control', ext === '.html' ? 'no-cache' : 'public, max-age=300');
    for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
    res.setHeader('content-length', data.length);
    res.end(req.method === 'HEAD' ? undefined : data);
  };
}
