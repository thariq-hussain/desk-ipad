// The safety rules and the parsers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../helper/lib/config.js';
import { mayControl, statusOnly, sceneAllowed, sshTarget, isLocal, webUrl } from '../helper/lib/guard.js';
import { pairing } from '../helper/lib/pairing.js';
import { parseIcs, occurrences, dayBounds } from '../helper/lib/ics.js';
import { parse } from '../helper/modules/machines.js';
import { clean, cleanSteps } from '../helper/modules/feed.js';
import { lineFor } from '../helper/modules/trackpad.js';
import { readActions } from '../helper/modules/mac.js';
import { serviceFor } from '../helper/modules/home-assistant.js';

test('locks, doors, gates and alarms are never operated', () => {
  for (const id of ['lock.front', 'switch.door_strike', 'switch.front_lock', 'switch.gate', 'alarm_control_panel.home', 'cover.garage', 'button.unlock_front', 'script.anything', 'input_boolean.unlock']) assert.equal(mayControl(id, {}), false, id);
  assert.equal(mayControl('cover.big_one', { device_class: 'garage' }), false);
  assert.equal(statusOnly('cover.side', { device_class: 'door' }), true);
  for (const id of ['light.desk', 'light.garage', 'fan.studio', 'cover.blind', 'switch.kiln']) assert.equal(mayControl(id, {}), true, id);
  assert.equal(mayControl('light.a/../lock', {}), false);
});
test('a scene needs a known, harmless list', () => {
  assert.equal(sceneAllowed({ entity_id: ['light.a', 'cover.b'] }), true);
  for (const a of [undefined, {}, { entity_id: [] }, { entity_id: ['light.a', 'lock.front'] }, { entity_id: ['script.x'] }, { entity_id: ['cover.garage_main'] }]) assert.equal(sceneAllowed(a), false);
  assert.equal(mayControl('scene.night', { entity_id: ['lock.front'] }), false);
});
test('home controls send only known services', () => {
  assert.throws(() => serviceFor('light.a', 'on', 'delete')); assert.throws(() => serviceFor('light.a', 'on'));
  assert.deepEqual(serviceFor('light.a', 'on', 'toggle'), ['light', 'turn_off', { entity_id: 'light.a' }]);
  assert.deepEqual(serviceFor('light.a', 'off', 'set', 250), ['light', 'turn_on', { entity_id: 'light.a', brightness_pct: 100 }]);
  assert.deepEqual(serviceFor('cover.b', 'open', 'toggle'), ['cover', 'close_cover', { entity_id: 'cover.b' }]);
});
test('ssh targets cannot be options', () => { for (const t of ['-oProxyCommand=x', '', 'a b', 'a;b', null]) assert.equal(sshTarget(t), false); assert.equal(sshTarget('user@workbench.local'), true); });
test('only web addresses open', () => { assert.equal(webUrl('file:///etc/hosts'), false); assert.equal(webUrl('javascript:alert(1)'), false); assert.equal(webUrl('http://router.local'), true); });
test('only home network addresses are served', () => {
  const v4 = (...n) => n.join('.');
  for (const ip of ['127.0.0.1', '::1', v4(192, 168, 0, 9), v4(10, 0, 0, 9), v4(172, 16, 0, 9), v4(100, 64, 0, 9), `::ffff:${v4(192, 168, 0, 9)}`, 'fe80::1']) assert.equal(isLocal(ip), true, ip);
  for (const ip of ['8.8.8.8', v4(172, 32, 0, 1), v4(100, 128, 0, 1), '2001:db8::1', '', undefined]) assert.equal(isLocal(ip), false, String(ip));
});

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'desk-test-'));
test('pairing: right code, session survives a restart, only hashes on disk', () => {
  const data = temp(), a = pairing({ data }), code = fs.readFileSync(a.codeFile, 'utf8').trim();
  assert.match(code, /^\d{6}$/);
  assert.equal(a.pair('h', code === '000000' ? '000001' : '000000').status, 401);
  const r = a.pair('h', code); assert.equal(r.status, 200); assert.match(r.cookie, /HttpOnly; SameSite=Strict/);
  const cookie = r.cookie.split(';')[0]; assert.ok(pairing({ data }).session({ headers: { cookie } }));
  assert.equal(a.session({ headers: { cookie: 'desk=nope' } }), null);
  const disk = fs.readFileSync(path.join(data, 'auth.json'), 'utf8'); assert.ok(!disk.includes(cookie.slice(5)) && !disk.includes(`"${code}"`));
  assert.equal(fs.statSync(path.join(data, 'auth.json')).mode & 0o77, 0);
});
test('pairing: twenty wrong codes in all, then even the right one waits', () => {
  const a = pairing({ data: temp(), fixedCode: '123456' });
  for (let i = 0; i < 20; i++) assert.equal(a.pair(`w${i}`, '000000').status, 401);
  assert.equal(a.pair('new', '123456').status, 429);
  const b = pairing({ data: temp(), fixedCode: '123456' });
  for (let i = 0; i < 25; i++) assert.equal(b.pair(`r${i}`, '123456').status, 200); // right codes do not count
});

test('pairing: five tries a minute, then wait', () => {
  const a = pairing({ data: temp(), fixedCode: '123456' });
  for (let i = 0; i < 5; i++) assert.equal(a.pair('x', '999999').status, 401);
  assert.equal(a.pair('x', '123456').status, 429); assert.equal(a.pair('y', '123456').status, 200);
});

const cal = (body) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\n${body}\r\nEND:VEVENT\r\nEND:VCALENDAR`;
const on = (ics, iso, tz = 'Europe/Paris') => occurrences(parseIcs(ics, tz), ...dayBounds(Date.parse(iso), tz));
test('calendar: weekly repeats keep their wall time over a clock change', () => {
  const ics = cal('SUMMARY:Class\r\nDTSTART;TZID=Europe/Paris:20260302T090000\r\nDTEND;TZID=Europe/Paris:20260302T100000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE');
  assert.equal(new Date(on(ics, '2026-03-04T12:00Z')[0].start).toISOString(), '2026-03-04T08:00:00.000Z');
  assert.equal(new Date(on(ics, '2026-03-30T12:00Z')[0].start).toISOString(), '2026-03-30T07:00:00.000Z');
  assert.equal(on(ics, '2026-03-05T12:00Z').length, 0);
});
test('calendar: COUNT, EXDATE, cancelled and all day', () => {
  assert.equal(on(cal('DTSTART:20260601T100000Z\r\nDURATION:PT1H\r\nRRULE:FREQ=DAILY;COUNT=2'), '2026-06-03T12:00Z').length, 0);
  assert.equal(on(cal('DTSTART:20260601T100000Z\r\nDURATION:PT1H\r\nRRULE:FREQ=DAILY\r\nEXDATE:20260602T100000Z'), '2026-06-02T12:00Z').length, 0);
  assert.equal(on(cal('DTSTART:20260601T100000Z\r\nSTATUS:CANCELLED'), '2026-06-01T12:00Z').length, 0);
  const d = on(cal('SUMMARY:Fair\\, day one\r\nDTSTART;VALUE=DATE:20260601\r\nDTEND;VALUE=DATE:20260602'), '2026-06-01T12:00Z'); assert.equal(d.length, 1); assert.equal(d[0].allDay, true); assert.equal(d[0].title, 'Fair, day one');
});

test('a machine reading', () => {
  const v = parse('1.00 0.5 0.2 1/200 99\n4\n8000000\n6000000\n86400.5 1000\n/dev/sda1 1000 500 500 50% /\n51000\n\n1000 2000\n');
  assert.deepEqual([v.cpu, v.mem, v.disk, v.temp, v.net], [25, 25, 50, 51, [1000, 2000]]); assert.equal(parse('ssh: could not resolve'), null);
});
test('a feed is trimmed to known fields', () => {
  const c = clean({ attention: [{ id: 1, title: 'x'.repeat(999), severity: 'boom', extra: 1 }, { title: 'no id' }], agents: 'nope' });
  assert.equal(c.attention.length, 1); assert.equal(c.attention[0].title.length, 200); assert.equal(c.attention[0].severity, 'info'); assert.ok(!('extra' in c.attention[0])); assert.deepEqual(c.agents, []);
  assert.equal(cleanSteps({ steps: [{ type: 'error' }, { type: '" onx="' }] }).steps[1].type, 'say');
});
test('trackpad input cannot smuggle a second line', () => {
  assert.equal(lineFor({ t: 'hi\nin k q cmd' }), 'in t hiin k q cmd'); assert.equal(lineFor({ k: 'q\n', mods: ['cmd'] }), null); assert.equal(lineFor({ m: ['9e9', 'x'] }), 'in m 2000 0'); assert.equal(lineFor({ k: 'c', mods: ['cmd', 'evil'] }), 'in k c cmd'); assert.equal(lineFor(null), null);
});
test('the Mac action list is fixed and well formed', () => {
  const l = readActions(path.join(ROOT, 'mac', 'actions.json')); assert.ok(l.length); assert.equal(new Set(l.map((a) => a.id)).size, l.length); assert.equal(l.find((a) => a.id === 'mac-sleep').confirm, true);
});
test('every module has an example, and every example a module', () => {
  const names = (d, x) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(x)).map((f) => f.slice(0, -x.length)).sort();
  assert.deepEqual(names('config/examples/modules', '.json'), names('helper/modules', '.js'));
  for (const n of names('config/examples/modules', '.json')) JSON.parse(fs.readFileSync(path.join(ROOT, 'config/examples/modules', `${n}.json`), 'utf8'));
});
