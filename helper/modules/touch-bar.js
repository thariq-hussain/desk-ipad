// Touch bar: a strip on the iPad that follows the Mac's front app. The page sends an id; Desk Keys presses the keys that
// mac/bar.json lists for it, and nothing else. It knows the front app's name, never what is on screen.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { run, refuse } from '../lib/run.js';
import { keysApp } from '../lib/bar.js';

export default {
  title: 'Touch bar',
  async setup({ config, DATA, CONFIG, ROOT, every, source, changed }) {
    const app = path.join(os.homedir(), 'Applications', 'Desk Keys.app', 'Contents', 'MacOS', 'deskkeys'), keys = keysApp(DATA);
    const own = path.join(CONFIG, 'bar.json'), bar = JSON.parse(fs.readFileSync(fs.existsSync(own) ? own : path.join(ROOT, 'mac', 'bar.json'), 'utf8'));
    let front = null, ready = null, media = { playing: false, app: null, at: 0 };
    (function watch() {
      if (!fs.existsSync(app)) return setTimeout(watch, 60_000);
      const p = spawn(app, ['watch'], { stdio: ['ignore', 'pipe', 'ignore'] }); let buf = '';
      p.stdout.on('data', (d) => { buf += d; const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) { try { const j = JSON.parse(l); front = { name: String(j.name).slice(0, 60), bundle: String(j.bundle).slice(0, 120) }; changed(); } catch {} } });
      p.on('error', () => {}); p.on('exit', () => setTimeout(watch, 3000));
    })();
    every(5000, () => { const r = keys.ready(); source(r === true, r === false ? 'Desk Keys needs your permission on the Mac' : 'Desk Keys is not running'); if (r !== ready) { ready = r; changed(); } });
    // Is something playing? macOS holds a "keep awake" note for any app that plays sound.
    if (config.media !== false) every(4000, async () => {
      const blocks = (await run('/usr/bin/pmset', ['-g', 'assertions'], { timeout: 8000 })).out.split(/\n(?=\s+pid \d+\()/).filter((b) => /coreaudiod/.test(b) && /audio-out/.test(b));
      const pid = blocks.map((b) => b.match(/Created for PID: (\d+)/)?.[1]).find(Boolean);
      const name = pid && (await run('/bin/ps', ['-o', 'comm=', '-p', pid], { timeout: 4000 })).out.match(/\/([^/]+)\.app\//)?.[1].replace(/ Helper.*$/, '');
      const was = media; media = { playing: !!blocks.length, app: name || was.app, at: blocks.length ? Date.now() : was.at };
      if (media.playing !== was.playing || media.app !== was.app) changed();
    });
    return {
      state: () => { const l = front && bar.apps?.[front.bundle]; return { bar: { front: front && { name: l?.name || front.name, bundle: front.bundle }, controls: l?.controls || [], media: media.playing || Date.now() - media.at < 60_000 ? { playing: media.playing, app: media.app, keys: bar.media || [] } : null, ready } }; },
      routes: { 'POST /api/bar': ({ body }) => { const id = String(body.id || ''); if (id !== 'ask' && !Object.hasOwn(bar.keys || {}, id) && !(bar.media || []).some((m) => m.id === id)) throw refuse(); keys.write(id); } },
    };
  },
};
