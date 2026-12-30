// Use the iPad as an extra display (Apple's Sidecar), and bring Desk back to the front when it ends.
// Sidecar has no public interface, so mac/sidecar.swift uses a private macOS framework that can change without notice.
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../lib/run.js';

export default {
  title: 'Third screen',
  async setup({ config, DATA, ROOT, every, source, changed, log }) {
    const bin = path.join(DATA, 'sidecar'); let on = null;
    if (!fs.existsSync(bin)) await run('/usr/bin/swiftc', ['-O', path.join(ROOT, 'mac', 'sidecar.swift'), '-o', bin], { timeout: 180_000 });
    every(5000, async () => {
      const r = await run(bin, ['connected'], { timeout: 15_000 }); if (!r.ok) return source(false, 'Sidecar is not available on this Mac');
      const now = !['', '[]'].includes(r.out.trim()); source(true);
      if (on && !now && config.deviceId && config.bundleId) { const x = await run('/usr/bin/xcrun', ['devicectl', 'device', 'process', 'launch', '--device', String(config.deviceId), String(config.bundleId)], { timeout: 60_000 }); log(x.ok ? 'Desk is back in front' : 'could not reopen Desk'); }
      if (now !== on) { on = now; changed(); }
    });
    return { state: () => ({ thirdScreen: { on: !!on } }), routes: { 'POST /api/third-screen': async () => { const r = await run(bin, ['connect', ...(config.deviceName ? [String(config.deviceName)] : [])], { timeout: 45_000 }); if (!r.ok) throw new Error(r.err.trim().slice(0, 140) || 'It did not start'); } } };
  },
};
