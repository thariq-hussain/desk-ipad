// A trackpad and keyboard for the Mac, for when its own are out of reach. Off unless you add the module.
// It works only while its panel is open. Nothing typed is logged or stored. Anyone holding a paired device can use it,
// and the link is not encrypted, so do not type passwords through it.
import crypto from 'node:crypto';
import { refuse } from '../lib/run.js';
import { keysApp } from '../lib/bar.js';

const NAMED = new Set(['return', 'delete', 'escape', 'tab', 'space', 'left', 'right', 'up', 'down', 'home', 'end', 'pageup', 'pagedown']), MODS = new Set(['cmd', 'shift', 'opt', 'ctrl']);
const n = (v, lim) => Math.max(-lim, Math.min(lim, Math.round(Number(v) || 0)));
export function lineFor(e) {
  if (Array.isArray(e?.m)) return `in m ${n(e.m[0], 2000)} ${n(e.m[1], 2000)}`;
  if (Array.isArray(e?.s)) return `in s ${n(e.s[0], 800)} ${n(e.s[1], 800)}`;
  if (['left', 'right', 'double'].includes(e?.c)) return `in c ${e.c}`;
  if (['down', 'up'].includes(e?.d)) return `in d ${e.d}`;
  if (e?.k && (NAMED.has(e.k) || /^[a-z0-9`\-=[\]\\;',./]$/.test(e.k))) { const mods = (Array.isArray(e.mods) ? e.mods : []).filter((m) => MODS.has(m)); return `in k ${e.k}${mods.length ? ` ${mods.join(',')}` : ''}`; }
  if (e?.t) { const t = String(e.t).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '').slice(0, 200); return t ? `in t ${t}` : null; }
  return null;
}
export default {
  title: 'Trackpad',
  async setup({ DATA, every, source, log }) {
    const keys = keysApp(DATA); let open = null;
    const end = () => { if (open) { try { keys.write('in r'); } catch {} open = null; } };
    setInterval(() => { if (open && Date.now() - open.at > (open.drag ? 5000 : 20_000)) end(); }, 1000);
    every(5000, () => { const r = keys.ready(); source(r === true, r === false ? 'Desk Keys needs your permission on the Mac' : 'Desk Keys is not running'); });
    const page = (req) => { if (req.headers['x-desk'] !== 'input') throw refuse(); };
    return { routes: {
      'POST /api/input/open': ({ req }) => { page(req); if (keys.ready() !== true) throw new Error('Desk Keys needs its permission on the Mac first'); end(); open = { sid: crypto.randomUUID(), at: Date.now(), drag: false }; log('opened'); return { sid: open.sid }; },
      'POST /api/input/close': ({ req, body }) => { page(req); if (open?.sid === body.sid) { end(); log('closed'); } },
      'POST /api/input': ({ req, body }) => {
        page(req); if (!open || open.sid !== body.sid) throw refuse('The trackpad panel is closed'); if (!Array.isArray(body.ev) || body.ev.length > 64) throw refuse();
        open.at = Date.now(); for (const e of body.ev) if (e?.d) open.drag = e.d === 'down';
        const lines = body.ev.map(lineFor).filter(Boolean); if (lines.length) keys.write(lines.join('\n'));
      },
    } };
  },
};
