// A very small web framework on Node's built-in http module, so the API has no third-party dependencies.
// It supports only what this API uses: use(), get/post/patch/delete with ":params", JSON bodies,
// and error handlers (functions with four arguments).

import http from 'node:http';

function compile(path) {
  const keys = [];
  const src = path.replace(/\/:([A-Za-z0-9_]+)/g, (_m, k) => { keys.push(k); return '/([^/]+)'; });
  return { re: new RegExp('^' + src + '/?$'), keys };
}

export default function mini() {
  const stack = [];
  const app = {
    disable() {},
    use(a, b) { stack.push(typeof a === 'function' ? { kind: 'use', fn: a } : { kind: 'use', prefix: a, fn: b }); },
    listen(...args) { return http.createServer((req, res) => app.handle(req, res)).listen(...args); },
    handle(req, res) {
      const url = new URL(req.url, 'http://localhost');
      req.path = url.pathname;
      req.query = Object.fromEntries(url.searchParams);
      req.params = {};
      req.get = (name) => req.headers[name.toLowerCase()];
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (body) => {
        const data = JSON.stringify(body);
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.setHeader('content-length', Buffer.byteLength(data));
        res.end(data);
        return res;
      };
      let i = 0;
      const next = (err) => {
        while (i < stack.length) {
          const layer = stack[i++];
          const isErrorHandler = layer.fn.length === 4;
          if (err ? !isErrorHandler : isErrorHandler) continue;
          if (layer.kind === 'use') {
            if (layer.prefix && !(req.path === layer.prefix || req.path.startsWith(layer.prefix + '/'))) continue;
          } else {
            if (layer.method !== req.method) continue;
            const m = layer.re.exec(req.path);
            if (!m) continue;
            req.params = Object.fromEntries(layer.keys.map((k, n) => [k, decodeURIComponent(m[n + 1])]));
          }
          try {
            const r = err ? layer.fn(err, req, res, next) : layer.fn(req, res, next);
            if (r && typeof r.catch === 'function') r.catch(next);
          } catch (e) { next(e); }
          return;
        }
        if (err) { res.statusCode = 500; return res.end(); }
        res.status(404).json({ error: 'Not found.' });
      };
      next();
    }
  };
  for (const method of ['get', 'post', 'patch', 'delete']) {
    app[method] = (path, ...fns) => {
      const { re, keys } = compile(path);
      for (const fn of fns) stack.push({ kind: 'route', method: method.toUpperCase(), re, keys, fn });
    };
  }
  return app;
}

// JSON body reader. A bad body becomes an error with type "entity.parse.failed" or "entity.too.large".
mini.json = ({ limit = 20000 } = {}) => (req, _res, next) => {
  if (!['POST', 'PATCH', 'PUT'].includes(req.method)) { req.body = undefined; return next(); }
  const chunks = [];
  let size = 0, tooLarge = false;
  req.on('data', (c) => {
    size += c.length;
    if (size > limit) tooLarge = true; else chunks.push(c);
  });
  req.on('end', () => {
    if (tooLarge) return next(Object.assign(new Error('Body too large'), { type: 'entity.too.large' }));
    if (!size) { req.body = {}; return next(); }
    try { req.body = JSON.parse(Buffer.concat(chunks).toString('utf8')); next(); }
    catch { next(Object.assign(new Error('Invalid JSON'), { type: 'entity.parse.failed' })); }
  });
  req.on('error', next);
};
