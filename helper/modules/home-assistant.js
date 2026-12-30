// Home Assistant: live states over its websocket, and a short list of things you may switch.
// Only entities named in config/modules/home-assistant.json are read or controlled. Locks, doors, gates and alarms are status only.
import { refuse } from '../lib/run.js';
import { mayControl, statusOnly, webUrl } from '../lib/guard.js';

const KEEP = ['brightness', 'current_position', 'media_title', 'app_name', 'color_mode', 'device_class'];
const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v))));

// What to call for a tap. Returns [domain, service, data]; there is no lock service in here at all.
export function serviceFor(entity, state, op, value) {
  if (!['on', 'off', 'toggle', 'set'].includes(op)) throw refuse();
  const domain = entity.split('.')[0], id = { entity_id: entity }, v = clamp(value);
  if (domain === 'scene') return ['scene', 'turn_on', id];
  if (domain === 'cover') {
    if (op === 'set' && Number.isFinite(v)) return ['cover', 'set_cover_position', { ...id, position: v }];
    return ['cover', ['open', 'opening'].includes(state) ? 'close_cover' : 'open_cover', id];
  }
  if (domain === 'light' && op === 'set' && Number.isFinite(v)) return v ? ['light', 'turn_on', { ...id, brightness_pct: v }] : ['light', 'turn_off', id];
  const off = domain === 'media_player' ? ['off', 'standby', 'unknown'].includes(state) : state !== 'on';
  return [domain, op === 'on' || (op !== 'off' && off) ? 'turn_on' : 'turn_off', id];
}

export default {
  title: 'Home Assistant',
  check: (c, secret) => (!webUrl(c.url) ? 'Set "url" in config/modules/home-assistant.json' : !secret('HA_TOKEN') ? 'HA_TOKEN is missing from config/secrets.env' : null),
  async setup({ config, secret, source, changed, log }) {
    const url = config.url.replace(/\/+$/, ''), token = secret('HA_TOKEN');
    const rooms = config.rooms || [], scenes = config.scenes || [];
    const want = new Set([...rooms.flatMap((r) => r.devices || []), ...scenes].map((d) => d.entity));
    const states = {}; let ws = null, next = 1, wait = 2000, statesId = 0, refused = false;
    const slim = (s) => ({ s: s.state, t: Date.parse(s.last_changed) || Date.now(), a: Object.fromEntries(KEEP.filter((k) => s.attributes?.[k] !== undefined).map((k) => [k, s.attributes[k]])), scene: s.entity_id.startsWith('scene.') ? { entity_id: s.attributes?.entity_id } : undefined });
    const take = (s) => { if (want.has(s?.entity_id)) states[s.entity_id] = slim(s); };
    const can = (e) => want.has(e) && !!states[e] && mayControl(e, { ...states[e].a, ...states[e].scene });

    function connect() {
      ws = new WebSocket(`${url.replace(/^http/, 'ws')}/api/websocket`);
      let ping = null; const say = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.type === 'auth_required') say({ type: 'auth', access_token: token });
        else if (m.type === 'auth_invalid') { refused = true; source(false, 'Home Assistant refused the token. Fix it in config/secrets.env, then restart the helper'); }
        else if (m.type === 'auth_ok') { next = 1; wait = 2000; statesId = next++; say({ id: statesId, type: 'get_states' }); say({ id: next++, type: 'subscribe_events', event_type: 'state_changed' }); ping = setInterval(() => say({ id: next++, type: 'ping' }), 30_000); }
        else if (m.type === 'result' && m.id === statesId && m.success) { m.result.forEach(take); source(true); changed(); }
        else if (m.type === 'event') { const s = m.event?.data?.new_state; if (want.has(s?.entity_id)) { take(s); source(true); changed(); } }
        else if (m.type === 'pong') source(true);
      };
      ws.onclose = () => { clearInterval(ping); if (refused) return; source(false, 'Reconnecting'); setTimeout(connect, wait); wait = Math.min(wait * 2, 60_000); };
      ws.onerror = () => {};
    }
    connect();

    return {
      state: () => ({ home: {
        rooms: rooms.map((r) => ({ name: r.name, devices: (r.devices || []).map((d) => ({ ...d, locked: statusOnly(d.entity, states[d.entity]?.a), can: can(d.entity) && !d.viewOnly, st: states[d.entity] || null })) })),
        scenes: scenes.filter((s) => can(s.entity)).map(({ entity, name }) => ({ entity, name })),
      } }),
      attention: () => rooms.flatMap((r) => r.devices || []).filter((d) => d.entity.startsWith('lock.') && states[d.entity]?.s === 'unlocked' && Date.now() - states[d.entity].t > (config.unlockedReminderMinutes ?? 5) * 60_000)
        .map((d) => ({ id: `home:${d.entity}`, module: 'home', severity: 'warn', title: `${d.name} is unlocked`, detail: 'Desk shows locks and never operates them. Lock it at the door or in its own app.', t: states[d.entity].t })),
      routes: {
        'POST /api/home': async ({ body }) => {
          const { entity, op, value } = body, d = rooms.flatMap((r) => r.devices || []).find((x) => x.entity === entity);
          if (typeof entity !== 'string' || !can(entity) || d?.viewOnly) throw refuse();
          const [domain, service, data] = serviceFor(entity, states[entity].s, op, value);
          const r = await fetch(`${url}/api/services/${domain}/${service}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(15_000) });
          if (!r.ok) throw new Error(`Home Assistant answered ${r.status}`);
          log(`${domain}.${service}`);
        },
      },
    };
  },
};
