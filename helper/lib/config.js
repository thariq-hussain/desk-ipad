// Where Desk finds its settings. Nothing here is required: with an empty config folder Desk opens with the clock only.
//   config/desk.json            name, time zone, port, screen timing (optional)
//   config/modules/<name>.json  one file per integration; the file being there is what switches it on
//   config/secrets.env          tokens, KEY=value, never committed
//   config/data/                what Desk writes itself: pairing, snoozes, chosen apps
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULTS = {
  name: 'Desk',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  port: 7420,
  hideAmounts: true,
  display: { dimAfterMinutes: 15, blackAfterMinutes: 5, ambientAfterMinutes: 3, night: { from: '23:30', to: '06:00' } },
};

const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`${path.relative(ROOT, file)} is not valid JSON: ${e.message}`); } };

export function loadConfig(dir = process.env.DESK_CONFIG || path.join(ROOT, 'config')) {
  const data = path.join(dir, 'data');
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  const own = json(path.join(dir, 'desk.json')) || {};
  const desk = { ...DEFAULTS, ...own, display: { ...DEFAULTS.display, ...own.display, night: own.display?.night === false ? false : { ...DEFAULTS.display.night, ...own.display?.night } } };
  try { new Intl.DateTimeFormat('en-US', { timeZone: desk.timeZone }); } catch { throw new Error(`config/desk.json: "${desk.timeZone}" is not a time zone name such as "Europe/Paris"`); }
  const modules = {};
  try { for (const f of fs.readdirSync(path.join(dir, 'modules')).sort()) if (f.endsWith('.json')) modules[f.slice(0, -5)] = json(path.join(dir, 'modules', f)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const secrets = {};
  try {
    for (const line of fs.readFileSync(path.join(dir, 'secrets.env'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/); if (m) secrets[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return { dir, data, desk, modules, secret: (k) => secrets[k] || '' };
}
