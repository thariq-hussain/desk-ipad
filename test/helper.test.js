// The real helper, started the way you start it: once with no modules, once in demo mode.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from '../helper/lib/config.js';

const running = []; after(() => running.forEach((p) => p.kill()));
async function start(port, args = [], env = {}) {
  const p = spawn(process.execPath, [path.join(ROOT, 'helper/server.js'), ...args], { env: { ...process.env, DESK_PORT: port, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); running.push(p);
  await new Promise((ok, bad) => { p.stdout.on('data', (d) => /on port|Desk demo/.test(d) && ok()); p.once('exit', (c) => bad(new Error(`exit ${c}`))); });
  const base = `http://127.0.0.1:${port}`; let cookie = '';
  const call = async (method, url, body, headers = {}) => { const r = await fetch(base + url, { method, headers: { cookie, 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) }; };
  return { call, pair: async (code) => { const r = await call('POST', '/api/pair', { code }); cookie = r.headers.get('set-cookie')?.split(';')[0] || ''; return r.status; } };
}

test('no modules: it starts, pairs and has an empty, valid state', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-test-')), d = await start(7441, [], { DESK_CONFIG: dir, DESK_HOST: '127.0.0.1' });
  assert.equal((await d.call('GET', '/api/state')).status, 401);
  assert.equal(await d.pair(fs.readFileSync(path.join(dir, 'data/pairing-code.txt'), 'utf8').trim()), 200);
  const { body: s } = await d.call('GET', '/api/state'); assert.deepEqual([s.modules, s.attention, s.machines, s.actions, s.demo], [[], [], [], [], false]);
  assert.equal((await d.call('POST', '/api/mac', { id: 'mac-sleep' })).status, 404);
  assert.equal((await d.call('POST', '/api/home', { entity: 'light.a', op: 'on' })).status, 404);
});
test('demo: everything answers, nothing real is reached', async () => {
  const d = await start(7442, ['--demo']); assert.equal(await d.pair('123456'), 200);
  const { body: s } = await d.call('GET', '/api/state'); assert.equal(s.demo, true); assert.equal(s.modules.length, fs.readdirSync(path.join(ROOT, 'helper/modules')).length);
  assert.equal((await d.call('POST', '/api/home', { entity: 'light.demo_shelf', op: 'toggle' })).status, 200);
  assert.equal((await d.call('POST', '/api/home', { entity: 'lock.demo_front', op: 'toggle' })).status, 403);
  assert.equal((await d.call('GET', '/api/runs/r1')).body.running, true); assert.equal((await d.call('GET', '/api/runs/none')).status, 404);
  assert.equal((await d.call('POST', '/api/snooze', { id: 'd:disk', hours: 2 })).status, 200); assert.ok(!(await d.call('GET', '/api/state')).body.attention.some((a) => a.id === 'd:disk'));
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'helper/demo.js'), 'utf8'), /\bimport\b.*from|require\(|fetch\(/);
});
test('requests from other pages, and files outside web, are refused', async () => {
  const d = await start(7443, ['--demo']); await d.pair('123456');
  assert.equal((await d.call('POST', '/api/mac', { id: 'mute' }, { origin: 'http://elsewhere.example' })).status, 403);
  // Sent by hand, because fetch tidies the path before it leaves.
  const raw = (p) => new Promise((ok) => http.get({ host: '127.0.0.1', port: 7443, path: p }, (r) => { r.resume(); ok(r.statusCode); }));
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/config/README.md', '/.hidden', '/js/../../helper/server.js']) assert.notEqual(await raw(p), 200, p);
  assert.equal(await raw('/'), 200); assert.equal(await raw('/%zz'), 400);
});
