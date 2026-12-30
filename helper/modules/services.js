// Web pages of things you host: a list you write, containers read from Docker over SSH, or both.
// Desk shows their state and opens their page. It never starts, stops or changes one.
import { run, refuse } from '../lib/run.js';
import { sshTarget, webUrl } from '../lib/guard.js';

export function parseDocker(out, host, hide = []) {
  return out.trim().split('\n').filter(Boolean).map((l) => {
    const [name, ports = '', status = ''] = l.split('|'), port = ports.match(/(?:0\.0\.0\.0|\[::\]|\d+(?:\.\d+){3}):(\d+)->\d+\/tcp/)?.[1];
    return { name, up: /^Up/.test(status), health: /unhealthy/.test(status) ? 'unhealthy' : /healthy/.test(status) ? 'healthy' : null, status: status.replace(/\s*\(.*\)/, ''), url: port ? `http://${host}:${port}` : null };
  }).filter((c) => c.url && !hide.includes(c.name));
}

export default {
  title: 'Services',
  check: (c) => (c.docker && !sshTarget(c.docker.ssh) ? 'docker.ssh is not a valid SSH name' : (c.links || []).some((l) => !l.name || !webUrl(l.url)) ? 'Each link needs a name and an http address' : !c.docker && !c.links?.length ? 'Add links or docker to config/modules/services.json' : null),
  async setup({ config, every, source, changed, log }) {
    const links = (config.links || []).map((l) => ({ name: l.name, url: l.url, up: true, health: null, status: 'Link' }));
    let found = [];
    if (config.docker) every(180_000, async () => {
      const d = config.docker, r = await run('/usr/bin/ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', '--', d.ssh, 'docker ps -a --format "{{.Names}}|{{.Ports}}|{{.Status}}"'], { timeout: 45_000 });
      if (!r.ok) return source(false, 'Docker did not answer over SSH');
      found = parseDocker(r.out, d.address || d.ssh.split('@').pop(), d.hide).map((c) => ({ ...c, title: d.names?.[c.name], url: d.urls?.[c.name] || c.url })).sort((a, b) => b.up - a.up || a.name.localeCompare(b.name));
      source(true); changed();
    }); else source(true);
    return {
      state: () => ({ services: [...links, ...found] }),
      routes: { 'POST /api/services/open': async ({ body }) => {
        const s = [...links, ...found].find((x) => x.name === body.name); if (!s || !webUrl(s.url)) throw refuse();
        if (!(await run('/usr/bin/open', [s.url], { timeout: 15_000 })).ok) throw new Error('The Mac could not open it');
        log('opened', s.name);
      } },
    };
  },
};
