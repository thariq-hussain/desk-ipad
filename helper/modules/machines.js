// Linux machines over SSH, read only: load, memory, disk, temperature and network, once a minute.
// Uses the keys and names already in your ~/.ssh; Desk stores none. The command below is the only thing it runs.
import { run } from '../lib/run.js';
import { sshTarget } from '../lib/guard.js';

const READ = `cat /proc/loadavg; nproc; awk '/^MemTotal|^MemAvailable/{print $2}' /proc/meminfo; cat /proc/uptime; df -B1 -P / | tail -1; cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | sort -n | tail -1; echo; awk 'NR>2 && $1 !~ /^(lo|veth|docker|br-|virbr|tun|tap)/ {sub(/.*:/, ""); r+=$1; t+=$9} END {print r+0, t+0}' /proc/net/dev`;
const gb = (b) => (b >= 1e12 ? `${(b / 1e12).toFixed(1)} TB` : `${Math.round(b / 1e9)} GB`);

export function parse(out) {
  const L = out.split('\n').map((l) => l.trim()); if (L.length < 7) return null;
  const load = Number(L[0].split(' ')[0]), cpus = Number(L[1]), total = Number(L[2]) * 1024, avail = Number(L[3]) * 1024, df = L[5].split(/\s+/);
  const temp = Number(L[6]) || 0, net = L.slice(6).filter((l) => /^\d+ \d+$/.test(l)).pop()?.split(' ').map(Number) || null;
  if (![load, cpus, total, avail].every(Number.isFinite) || !cpus || !total) return null;
  return { load, cpus, total, avail, cpu: Math.round(Math.min(100, (load / cpus) * 100)), mem: Math.round((1 - avail / total) * 100), up: Number(L[4].split(' ')[0]), diskSize: Number(df[1]), diskUsed: Number(df[2]), disk: Math.round((Number(df[2]) / Number(df[1])) * 100), temp: temp > 1000 ? Math.round(temp / 1000) : null, net };
}

export default {
  title: 'Machines',
  check: (c) => (!Array.isArray(c.hosts) || !c.hosts.length ? 'List your machines in config/modules/machines.json' : c.hosts.some((h) => !/^[a-z0-9-]+$/.test(h.id || '') || !sshTarget(h.ssh)) ? 'Each host needs an id (a-z, 0-9, -) and an ssh name' : null),
  async setup({ config, every, source, changed }) {
    const seen = Object.fromEntries(config.hosts.map((h) => [h.id, { hist: { cpu: [], mem: [], temp: [] } }]));
    const push = (l, v) => { if (v == null) return; l.push(v); if (l.length > 60) l.shift(); };
    every(60_000, async () => {
      await Promise.all(config.hosts.map(async (h) => {
        const r = await run('/usr/bin/ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', '--', h.ssh, READ], { timeout: 25_000 }), s = seen[h.id], v = r.ok ? parse(r.out) : null, now = Date.now();
        s.checked = true; s.up = !!v; if (!v) return;
        if (s.v?.net && v.net) { const dt = (now - s.at) / 1000; s.rate = v.net.map((n, i) => Math.max(0, (n - s.v.net[i]) / dt)); }
        s.v = v; s.at = now; push(s.hist.cpu, v.cpu); push(s.hist.mem, v.mem); push(s.hist.temp, v.temp);
      }));
      const down = config.hosts.filter((h) => !seen[h.id].up && !h.sometimesOff);
      source(!down.length, down.length ? `${down.map((h) => h.name || h.id).join(', ')} did not answer over SSH` : null); changed();
    });
    return {
      sshActions: config.hosts.filter((h) => h.terminal !== false).map((h) => ({ id: `ssh-${h.id}`, label: h.name || h.id, sub: h.role || 'SSH', group: 'Terminal', glyph: 'terminal', run: ['open', `ssh://${h.ssh}`] })),
      machines: () => config.hosts.map((h) => {
        const s = seen[h.id], v = s.v || {}, high = h.hotAt || 85, up = s.up || !s.checked;
        return { id: h.id, name: h.name || h.id, role: h.role || '', icon: h.icon || 'server', state: up ? 'ok' : h.sometimesOff ? 'off' : 'down', action: h.terminal === false ? null : `ssh-${h.id}`, upS: s.up ? v.up : null, seen: s.at || null,
          cpu: s.up ? v.cpu : null, mem: s.up ? v.mem : null, disk: v.disk, temp: s.up ? v.temp : null, tempHigh: high, hist: s.hist, net: s.rate || null, note: 'No sensor reported',
          facts: v.total ? [['Memory', `${gb(v.total)} · ${gb(v.avail)} free`], ['Cores', v.cpus], ['Load', v.load.toFixed(2)], ['Disk', `${gb(v.diskUsed)} of ${gb(v.diskSize)}`]] : [],
          warn: s.up && v.temp >= high ? `${v.temp} °C, above its ${high} °C mark` : s.up && v.disk >= 92 ? `Disk is ${v.disk}% full` : null };
      }),
    };
  },
};
