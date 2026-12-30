// This Mac: how busy it is, whether someone is using it, a fixed list of actions, and the apps you choose to show.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { run, refuse } from '../lib/run.js';
import { keysApp } from '../lib/bar.js';

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/, BUNDLE = /^[A-Za-z0-9][A-Za-z0-9.-]{2,120}$/;
export const readActions = (file) => {
  const list = JSON.parse(fs.readFileSync(file, 'utf8')).actions || [];
  for (const a of list) if (!ID.test(a.id || '') || !a.label || !Array.isArray(a.run) || !a.run.length || a.run.some((x) => typeof x !== 'string')) throw new Error(`${path.basename(file)}: action "${a.id || '?'}" needs an id, a label and a run list`);
  return list;
};

export default {
  title: 'Mac',
  async setup({ config, DATA, CONFIG, ROOT, changed, source, every, log, find }) {
    const name = config.name || 'Mac', keys = keysApp(DATA);
    let mac = null, presence = null, sound = null, wasPresent = null, device = null, deviceAt = 0;
    const hist = { cpu: [], mem: [] }; const push = (k, v) => { hist[k].push(v); if (hist[k].length > 60) hist[k].shift(); };

    every(60_000, async () => {
      const st = await fsp.statfs('/System/Volumes/Data').catch(() => fsp.statfs('/')), total = os.totalmem();
      const vm = (await run('/usr/bin/vm_stat', [])).out, page = Number(vm.match(/page size of (\d+)/)?.[1] || 16384);
      const n = (k) => Number(vm.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] || 0) * page;
      const free = vm ? n('Pages free') + n('Pages inactive') + n('Pages speculative') + n('Pages purgeable') : os.freemem();
      const therm = (await run('/usr/bin/pmset', ['-g', 'therm'], { timeout: 5000 })).out;
      const cpus = os.cpus().length, load = os.loadavg()[0];
      mac = { cpu: Math.round(Math.min(100, (load / cpus) * 100)), mem: Math.round((1 - free / total) * 100), cpus, load, memGb: Math.round(total / 2 ** 30), freeGb: Math.round((st.bavail * st.bsize) / 1e9), disk: Math.round((1 - st.bavail / st.blocks) * 100), up: os.uptime(), hot: /thermal warning level[^\n]*\d/i.test(therm) && !/No thermal warning/i.test(therm) };
      push('cpu', mac.cpu); push('mem', mac.mem); source(true); changed();
    });

    if (config.presence !== false) every(5000, async () => { // seconds since the last key or mouse movement; never which key
      const ns = Number((await run('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4'], { timeout: 5000 })).out.match(/"HIDIdleTime" = (\d+)/)?.[1]);
      if (!Number.isFinite(ns)) return;
      const idle = Math.round(ns / 1e9), here = idle < 120;
      presence = { macIdleS: idle, at: Date.now() };
      if (here !== wasPresent || here) { if (here !== wasPresent) changed(); wasPresent = here; }
    });

    async function readSound() {
      const out = (await run('/usr/bin/osascript', ['-e', 'get volume settings'], { timeout: 8000 })).out;
      const vol = Number(out.match(/output volume:(\d+)/)?.[1]);
      if (Date.now() - deviceAt > 60_000) {
        deviceAt = Date.now();
        try { const items = JSON.parse((await run('/usr/sbin/system_profiler', ['SPAudioDataType', '-json'], { timeout: 20_000 })).out).SPAudioDataType[0]._items; device = items.find((x) => x.coreaudio_default_audio_output_device === 'spaudio_yes')?._name || null; } catch {}
      }
      const next = { vol: Number.isFinite(vol) ? vol : null, muted: /output muted:true/.test(out), device };
      if (JSON.stringify(next) !== JSON.stringify(sound)) { sound = next; changed(); }
    }
    every(15_000, readSound);

    // The fixed list. The page sends only an id; your own list in config/actions.json replaces the one in mac/actions.json.
    const own = path.join(CONFIG, 'actions.json');
    const ACTIONS = readActions(fs.existsSync(own) ? own : path.join(ROOT, 'mac', 'actions.json'));
    const extra = () => find('machines')?.sshActions || [];
    const VOLUME = { 'vol-up': 'sound.up', 'vol-down': 'sound.down', mute: 'sound.mute' };
    async function act({ body }) {
      const a = [...ACTIONS, ...extra()].find((x) => x.id === body.id); if (!a) throw refuse();
      log('action', a.id);
      if (VOLUME[a.id] && keys.ready() === true) { keys.write(VOLUME[a.id]); setTimeout(readSound, 400); return; }
      const [cmd, ...args] = a.run.map((x) => x.replace(/^~(?=\/|$)/, os.homedir()));
      const r = await run(cmd, args, { timeout: 40_000, env: { ...process.env, PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin' } });
      if (!r.ok) throw new Error(r.err.trim().split('\n').pop().slice(0, 140) || 'It did not work');
      if (VOLUME[a.id]) await readSound();
    }

    // Apps: the page sends a bundle id, and it opens only if that app is installed here.
    const APPS = path.join(DATA, 'apps.json'), ICONS = path.join(DATA, 'icons'), DRAW = path.join(DATA, 'appicon'); fs.mkdirSync(ICONS, { recursive: true });
    let catalog = new Map();
    const chosen = () => { try { return JSON.parse(fs.readFileSync(APPS, 'utf8')).apps; } catch { return config.apps || []; } };
    every(6 * 3600_000, async () => {
      const found = new Map([['com.apple.finder', { id: 'com.apple.finder', name: 'Finder', path: '/System/Library/CoreServices/Finder.app' }]]);
      for (const d of ['/Applications', '/Applications/Utilities', path.join(os.homedir(), 'Applications'), '/System/Applications', '/System/Applications/Utilities']) {
        let names = []; try { names = fs.readdirSync(d).filter((x) => x.endsWith('.app')); } catch { continue; }
        for (const f of names) {
          const id = (await run('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', path.join(d, f, 'Contents', 'Info.plist')], { timeout: 5000 })).out.trim();
          if (BUNDLE.test(id) && !found.has(id)) found.set(id, { id, name: f.slice(0, -4), path: path.join(d, f) });
        }
      }
      catalog = found; changed();
      if (!fs.existsSync(DRAW)) await run('/usr/bin/swiftc', ['-O', path.join(ROOT, 'mac', 'appicon.swift'), '-o', DRAW], { timeout: 180_000 });
    });
    const app = (id) => { const a = catalog.get(String(id || '')); if (!a) throw refuse('That app is not installed here.'); return a; };

    return {
      presence: () => presence,
      state: () => ({ mac: mac && { name }, presence, sound, apps: chosen().filter((id) => catalog.has(id)).map((id) => ({ id, name: catalog.get(id).name })) }),
      actions: () => [...ACTIONS, ...extra()].map(({ id, label, sub, group, glyph, confirm }) => ({ id, label, sub, group, glyph, confirm: !!confirm })),
      machines: () => (mac ? [{
        id: 'mac', name, role: config.role || 'Runs Desk', icon: 'desktop', state: 'ok', upS: mac.up, cpu: mac.cpu, mem: mac.mem, disk: mac.disk, hist, note: mac.hot ? 'macOS reports a heat warning' : 'No heat warnings',
        facts: [['Memory', `${mac.memGb} GB`], ['Cores', mac.cpus], ['Load', mac.load.toFixed(2)], ['Free disk', `${mac.freeGb} GB`]],
        warn: mac.freeGb < 15 ? `Only ${mac.freeGb} GB free on this disk` : null,
      }] : []),
      routes: {
        'POST /api/mac': act,
        'GET /api/apps': () => [...catalog.values()].map(({ id, name: n }) => ({ id, name: n })).sort((a, b) => a.name.localeCompare(b.name)),
        'POST /api/apps': ({ body }) => { if (!Array.isArray(body.ids) || body.ids.length > 24) throw refuse(); fs.writeFileSync(APPS, JSON.stringify({ apps: [...new Set(body.ids.map(String))].filter((id) => catalog.has(id)) })); changed(); },
        'POST /api/apps/open': async ({ body }) => { const a = app(body.id); if (!(await run('/usr/bin/open', ['-b', a.id], { timeout: 15_000 })).ok) throw new Error(`${a.name} did not open`); },
        'GET /api/appicon/*': async ({ tail }) => {
          const a = app(tail), file = path.join(ICONS, `${a.id}.png`);
          if (!fs.existsSync(file)) await run(DRAW, [a.path, file, '128'], { timeout: 15_000 });
          return { type: 'image/png', buf: await fsp.readFile(file).catch(() => { throw Object.assign(new Error('no icon'), { code: 404 }); }) };
        },
      },
    };
  },
};
