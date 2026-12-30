// The real helper against a stand-in Home Assistant, calendar and feed on this Mac.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from '../helper/lib/config.js';

const calls = []; let connections = 0;
const entity = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes, last_changed: new Date().toISOString() });
const HOUSE = [entity('light.lamp', 'off', { brightness: 0 }), entity('lock.front', 'locked'), entity('cover.garage', 'closed', { device_class: 'garage' }), entity('light.not_listed', 'on')];
const pad = (n) => String(n).padStart(2, '0'), day = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const server = http.createServer((req, res) => {
  if (req.url === '/cal.ics') return res.end(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Kiln day\r\nDTSTART;VALUE=DATE:${day(new Date())}\r\nDTEND;VALUE=DATE:${day(new Date(Date.now() + 864e5))}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`);
  if (req.url === '/feed.json') { calls.push(`feed ${req.headers.authorization}`); return res.end(JSON.stringify({ agents: [{ id: 'a', name: 'Scout', private: 'never shown' }] })); }
  let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => { calls.push(`${req.url} ${body}`); res.end('[]'); });
});
// Just enough of a websocket for short messages.
server.on('upgrade', (req, socket) => {
  connections++; socket.on('error', () => {});
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
  const say = (m) => { const b = Buffer.from(JSON.stringify(m)); socket.write(Buffer.concat([b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]), b])); };
  let buf = Buffer.alloc(0);
  socket.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 6) {
      let n = buf[1] & 127, at = 2; if (n === 126) { if (buf.length < 8) return; n = buf.readUInt16BE(2); at = 4; } if (buf.length < at + 4 + n) return;
      const op = buf[0] & 15, mask = buf.subarray(at, at + 4), text = Buffer.from(buf.subarray(at + 4, at + 4 + n).map((b, i) => b ^ mask[i % 4])).toString(); buf = buf.subarray(at + 4 + n);
      if (op !== 1) { if (op === 8) socket.end(); continue; }
      const m = JSON.parse(text);
      if (m.type === 'auth') { if (m.access_token === 'good') say({ type: 'auth_ok' }); else { say({ type: 'auth_invalid' }); socket.end(Buffer.from([0x88, 0])); } }
      if (m.type === 'get_states') say({ id: m.id, type: 'result', success: true, result: HOUSE });
    }
  });
  say({ type: 'auth_required' });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}`;
const running = []; after(() => { running.forEach((p) => p.kill()); server.closeAllConnections(); server.close(); });

async function desk(port, token) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-test-')); fs.mkdirSync(path.join(dir, 'modules'));
  const put = (f, v) => fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v), { mode: 0o600 });
  put('desk.json', { timeZone: 'UTC' }); put('secrets.env', `HA_TOKEN=${token}\nCALENDAR_ICS_URLS=${base}/cal.ics\nFEED_TOKEN=feed-test\n`);
  put('modules/home-assistant.json', { url: base, rooms: [{ name: 'Studio', devices: HOUSE.slice(0, 3).map((e) => ({ entity: e.entity_id, name: e.entity_id })) }] });
  put('modules/calendar.json', {}); put('modules/feed.json', { url: `${base}/feed.json` });
  const p = spawn(process.execPath, [path.join(ROOT, 'helper/server.js')], { env: { ...process.env, DESK_PORT: port, DESK_CONFIG: dir, DESK_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] }); running.push(p);
  await new Promise((ok, bad) => { p.stdout.on('data', (d) => /on port/.test(d) && ok()); p.once('exit', (c) => bad(new Error(`exit ${c}`))); });
  const call = (method, url, body, cookie = '') => fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const paired = await call('POST', '/api/pair', { code: fs.readFileSync(path.join(dir, 'data/pairing-code.txt'), 'utf8').trim() }), cookie = paired.headers.get('set-cookie').split(';')[0];
  const state = async () => (await call('GET', '/api/state', null, cookie)).json();
  const until = async (good) => { for (let i = 0; i < 60; i++) { const s = await state(); if (good(s)) return s; await new Promise((r) => setTimeout(r, 50)); } assert.fail(`never got there: ${JSON.stringify((await state()).sources)}`); };
  return { until, state, tap: async (entity, op) => (await call('POST', '/api/home', { entity, op }, cookie)).status };
}

test('home, calendar and feed work; locks and garages never do', async () => {
  const d = await desk(7444, 'good'), s = await d.until((x) => ['home-assistant', 'calendar', 'feed'].every((m) => x.sources[m]?.ok));
  assert.deepEqual(s.home.rooms[0].devices.map((x) => [x.entity, x.can, x.st?.s]), [['light.lamp', true, 'off'], ['lock.front', false, 'locked'], ['cover.garage', false, 'closed']]);
  assert.equal(s.today[0].title, 'Kiln day'); assert.equal(s.agents[0].name, 'Scout'); assert.ok(calls.includes('feed Bearer feed-test'));
  const text = JSON.stringify(s); for (const hidden of ['feed-test', 'cal.ics', 'never shown', 'not_listed']) assert.ok(!text.includes(hidden), hidden);
  assert.equal(await d.tap('light.lamp', 'on'), 200); assert.ok(calls.includes('/api/services/light/turn_on {"entity_id":"light.lamp"}'));
  const before = calls.length; for (const e of ['lock.front', 'cover.garage', 'light.not_listed']) assert.equal(await d.tap(e, 'toggle'), 403, e); assert.equal(calls.length, before);
});
test('a refused Home Assistant token is said plainly, and not tried again', async () => {
  const before = connections, d = await desk(7445, 'bad'); await d.until((x) => /refused the token/.test(x.sources['home-assistant'].err));
  await new Promise((r) => setTimeout(r, 2600)); assert.match((await d.state()).sources['home-assistant'].err, /refused the token/); assert.equal(connections, before + 1);
});
