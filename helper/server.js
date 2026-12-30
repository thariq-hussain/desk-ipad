// Desk's helper: runs on your Mac, keeps every token there, and serves the app to paired devices on the home network.
// No dependencies. Integrations live in helper/modules and load only when config/modules/<name>.json exists.
//   node helper/server.js          your setup
//   node helper/server.js --demo   invented data, touches nothing on the Mac
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ROOT, loadConfig } from './lib/config.js';
import { pairing } from './lib/pairing.js';
import { isLocal } from './lib/guard.js';

const DEMO = process.argv.includes('--demo');
const DEMO_CODE = '123456';
const WEB = path.join(ROOT, 'web');
const log = (...a) => console.log(new Date().toISOString(), ...a);

let conf;
try { conf = loadConfig(DEMO ? fs.mkdtempSync(path.join(os.tmpdir(), 'desk-demo-')) : undefined); } catch (e) { console.error(e.message); process.exit(1); }
const PORT = Number(process.env.DESK_PORT || (DEMO ? 7430 : conf.desk.port));
const HOST = process.env.DESK_HOST || (DEMO ? '127.0.0.1' : '0.0.0.0'); // the demo's code is public, so it stays on this Mac unless you ask
const auth = pairing({ data: conf.data, name: `desk_${PORT}`, /* cookies are shared between ports */ fixedCode: DEMO ? DEMO_CODE : null, log });

// The iPad reloads itself when the web files change.
const WEBV = (() => { let t = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else t = Math.max(t, fs.statSync(f).mtimeMs); } }; walk(WEB); return String(Math.round(t)); })();

// ---------- modules ----------
const sources = {}, loaded = [], routes = new Map();
let version = 0, pushTimer = null;
const changed = () => { version++; pushTimer ||= setTimeout(() => { pushTimer = null; broadcast(); }, 300); };

async function load(id, file, config) {
  const mod = (await import(file)).default;
  const problem = mod.check?.(config || {}, conf.secret);
  sources[id] = { name: mod.title, ok: false, at: 0, err: problem || 'Not checked yet' };
  const ctx = {
    id, config: config || {}, desk: conf.desk, secret: conf.secret, DATA: conf.data, CONFIG: conf.dir, ROOT, changed, sources,
    log: (...a) => log(`[${id}]`, ...a),
    source(ok, err = null) { const s = sources[id], was = `${s.ok}${s.err}`; s.ok = ok; s.err = ok ? null : String(err || 'Not reached').slice(0, 140); if (ok) s.at = Date.now(); if (was !== `${s.ok}${s.err}`) changed(); },
    every(ms, fn) { const go = () => Promise.resolve().then(fn).catch((e) => { ctx.source(false, e.message); }); go(); return setInterval(go, ms); },
    find: (other) => loaded.find((m) => m.id === other)?.api,
  };
  const api = problem ? {} : await mod.setup(ctx);
  for (const [k, fn] of Object.entries(api.routes || {})) routes.set(k, fn);
  loaded.push({ id, title: mod.title, api });
  log(problem ? `module ${id}: ${problem}` : `module ${id} is on`);
}
if (DEMO) await load('demo', './demo.js', {});
else for (const [id, config] of Object.entries(conf.modules)) {
  const file = path.join(ROOT, 'helper', 'modules', `${id}.js`);
  if (!/^[a-z-]+$/.test(id) || !fs.existsSync(file)) { log(`config/modules/${id}.json has no module of that name, skipped`); continue; }
  try { await load(id, file, config); } catch (e) { sources[id] = { name: id, ok: false, at: 0, err: `Did not start: ${String(e.message).slice(0, 110)}` }; log(`module ${id} did not start: ${e.message}`); }
}

// ---------- state ----------
const SNOOZE = path.join(conf.data, 'snooze.json');
const snooze = (() => { try { return JSON.parse(fs.readFileSync(SNOOZE, 'utf8')); } catch { return {}; } })();

// A free Apple ID signs the app for 7 days. scripts/ios-install.sh leaves the time here.
function signing() {
  try {
    const at = Number(fs.readFileSync(path.join(conf.data, 'installed-at'), 'utf8')) * 1000, left = Math.ceil(7 - (Date.now() - at) / 864e5);
    if (at && left <= 2) return [{ id: 'desk:signing', module: 'desk', severity: left <= 1 ? 'err' : 'warn', title: left <= 0 ? 'The Desk app has expired' : `The Desk app expires in ${left} day${left > 1 ? 's' : ''}`, detail: 'A free Apple ID signs an app for 7 days. Run scripts/ios-install.sh on the Mac to renew it.', t: at }];
  } catch {}
  return [];
}
function publicState() {
  const now = Date.now(), parts = {}, list = { attention: signing(), machines: [], actions: [] };
  for (const [k, until] of Object.entries(snooze)) if (until < now) delete snooze[k];
  for (const { api } of loaded) {
    if (api.state) Object.assign(parts, api.state());
    for (const k of Object.keys(list)) if (api[k]) list[k].push(...api[k]());
  }
  const all = list.attention;
  return {
    v: version, webv: WEBV, now, demo: DEMO, name: conf.desk.name, tz: conf.desk.timeZone, display: conf.desk.display, hideAmounts: conf.desk.hideAmounts,
    modules: DEMO ? parts.demoModules : loaded.map((m) => m.id), sources: DEMO ? parts.demoSources : sources,
    ...parts, ...list, demoModules: undefined, demoSources: undefined,
    attention: all.filter((a) => !snooze[a.id]), snoozed: all.filter((a) => snooze[a.id]).length,
  };
}

// ---------- live push ----------
const clients = new Set();
function broadcast() { if (!clients.size) return; const msg = `event: state\ndata: ${JSON.stringify(publicState())}\n\n`; for (const res of clients) res.write(msg); }
setInterval(() => { for (const res of clients) res.write(': beat\n\n'); }, 20_000);

// ---------- core routes; modules add their own ----------
const EVENTS = { camera: ['camera sees a face', 'camera sees nobody'], 'camera-access': ['camera allowed', 'camera not allowed'], away: ['screen black', 'screen awake'], night: ['night clock on', 'night clock off'] };
const lastEvent = {};
routes.set('GET /api/state', () => publicState());
routes.set('POST /api/snooze', ({ body }) => {
  const { id, hours } = body;
  if (typeof id !== 'string' || id.length > 300) throw Object.assign(new Error('bad id'), { code: 400 });
  if (hours === 0) delete snooze[id]; else snooze[id] = Date.now() + Math.min(Math.max(Number(hours) || 2, 0.25), 72) * 3600_000;
  if (!DEMO) fsp.writeFile(SNOOZE, JSON.stringify(snooze)).catch(() => {});
  changed();
});
routes.set('POST /api/event', ({ body }) => { const e = EVENTS[body.kind]; if (e && typeof body.on === 'boolean' && lastEvent[body.kind] !== body.on) { lastEvent[body.kind] = body.on; log('presence:', e[body.on ? 0 : 1]); } });

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const SAFE = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};
const send = (res, code, body, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SAFE, ...headers }); res.end(JSON.stringify(body)); };
const readJson = (req) => new Promise((ok, bad) => {
  let n = 0; const chunks = [];
  req.on('data', (c) => { n += c.length; if (n > 16_384) { bad(Object.assign(new Error('too big'), { code: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { const j = JSON.parse(Buffer.concat(chunks).toString() || '{}'); ok(j && typeof j === 'object' ? j : {}); } catch { bad(Object.assign(new Error('bad json'), { code: 400 })); } });
});
const find = (method, p) => { const exact = routes.get(`${method} ${p}`); if (exact) return [exact, '']; const cut = p.lastIndexOf('/'); return [routes.get(`${method} ${p.slice(0, cut)}/*`), decodeURIComponent(p.slice(cut + 1))]; };

const server = http.createServer(async (req, res) => {
  const ip = req.socket.remoteAddress || '';
  if (!isLocal(ip)) return send(res, 403, { error: 'home network only' });
  try {
    const url = new URL(req.url, 'http://desk'), p = url.pathname;
    if (p.startsWith('/api/')) {
      // Changes come only from Desk's own page, never from a page on another address.
      if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Not from Desk' });
      if (p === '/api/pair' && req.method === 'POST') {
        const r = auth.pair(ip, (await readJson(req)).code, req.headers['user-agent']);
        return send(res, r.status, r.error ? { error: r.error } : { ok: true }, r.cookie ? { 'Set-Cookie': r.cookie } : {});
      }
      if (!auth.session(req)) return send(res, 401, { error: 'pair first' });
      if (p === '/api/me') return send(res, 200, { paired: true });
      if (p === '/api/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write(`retry: 3000\nevent: state\ndata: ${JSON.stringify(publicState())}\n\n`);
        clients.add(res); req.on('close', () => clients.delete(res));
        return;
      }
      const [fn, tail] = find(req.method, p);
      if (!fn) return send(res, 404, { error: 'unknown' });
      const out = await fn({ body: req.method === 'POST' ? await readJson(req) : {}, tail, query: url.searchParams, req });
      if (out?.buf) { res.writeHead(200, { 'Content-Type': out.type, 'Cache-Control': 'private, max-age=86400', ...SAFE }); return res.end(out.buf); }
      return send(res, 200, out ?? { ok: true });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'not allowed' });
    const rel = p === '/' ? 'index.html' : path.normalize(decodeURIComponent(p)).replace(/^([/\\])+/, '');
    const file = path.join(WEB, rel);
    if (!file.startsWith(WEB + path.sep) || rel.split(path.sep).some((s) => s.startsWith('.'))) return send(res, 404, { error: 'not found' });
    const body = await fsp.readFile(file).catch(() => null);
    if (!body) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SAFE });
    res.end(body);
  } catch (e) { if (!res.headersSent) send(res, Number.isInteger(e.code) ? e.code : e instanceof URIError ? 400 : 500, { error: String(e.message || e).slice(0, 160) }); }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set DESK_PORT to another one.` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => {
  if (DEMO) return console.log(`\nDesk demo: invented data, nothing on this Mac is touched.\n\n  Open   http://localhost:${PORT}\n  Code   ${DEMO_CODE}\n`);
  log(`Desk is on port ${PORT}. The pairing code is in ${path.relative(process.cwd(), auth.codeFile) || auth.codeFile}`);
  if (!loaded.length) log('No modules are on yet. Try: npm run enable mac');
});
