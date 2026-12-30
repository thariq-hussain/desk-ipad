// The safety rules, as plain functions so they can be tested on their own.
// Desk shows locks, doors, gates and alarms. It never operates one, whatever the page sends.

const NEVER = /(^|[._])(lock|locks|unlock|door|doors|alarm|gate)([._]|$)/i;
const OPENINGS = new Set(['door', 'garage', 'gate']);
// Things that run other things can hide an unlock inside them.
const INDIRECT = /^(script|automation|button|input_button|group|shell_command|lock|alarm_control_panel)\./;

export const statusOnly = (entity, attributes = {}) => {
  const id = String(entity || '');
  return NEVER.test(id) || /^(lock|alarm_control_panel)\./.test(id) || /^cover\..*garage/.test(id) || OPENINGS.has(attributes?.device_class);
};
// A scene is allowed only when Home Assistant lists what is in it and none of it is off limits.
export const sceneAllowed = (attributes) => {
  const inside = attributes?.entity_id;
  return Array.isArray(inside) && inside.length > 0 && !inside.some((e) => statusOnly(e) || INDIRECT.test(e));
};
const DOMAINS = new Set(['light', 'switch', 'fan', 'cover', 'media_player', 'input_boolean', 'scene']);
export function mayControl(entity, attributes) {
  const id = String(entity || '');
  if (!/^[a-z_]+\.[a-z0-9_]+$/.test(id) || !DOMAINS.has(id.split('.')[0]) || statusOnly(id, attributes)) return false;
  return id.startsWith('scene.') ? sceneAllowed(attributes) : true;
}

// An SSH target from the config: a name or user@host, never something ssh would read as an option.
export const sshTarget = (t) => typeof t === 'string' && /^[A-Za-z0-9_][A-Za-z0-9._@-]{0,120}$/.test(t);
export const webUrl = (u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };

// Home network, link-local (a USB cable) and private VPN ranges only.
export const isLocal = (ip) => /^(127\.|169\.254\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(String(ip || '').replace(/^::ffff:/i, ''));
