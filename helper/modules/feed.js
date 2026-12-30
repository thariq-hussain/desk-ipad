// Your own data: any address that answers with JSON can fill "Needs you" and the Agents page. The shape is in docs/MODULES.md.
import { webUrl } from '../lib/guard.js';
const s = (v, n) => (v == null ? null : String(v).slice(0, n)), num = (v) => (Number.isFinite(Number(v)) && v != null ? Number(v) : null);
const when = (v) => (typeof v === 'number' ? v : Date.parse(v) || null), list = (v) => (Array.isArray(v) ? v : []);
const color = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);

export function clean(j) {
  return {
    attention: list(j.attention).slice(0, 50).filter((a) => a?.id && a?.title).map((a) => ({ id: `feed:${s(a.id, 200)}`, module: s(a.module, 30) || 'feed', severity: ['info', 'warn', 'err'].includes(a.severity) ? a.severity : 'info', title: s(a.title, 200), detail: s(a.detail, 1000), t: when(a.at) })),
    agents: list(j.agents).slice(0, 40).filter((a) => a?.id).map((a) => ({ id: s(a.id, 80), name: s(a.name || a.id, 60), role: s(a.role, 80), color: color(a.color), working: !!a.working, lastAt: when(a.lastAt), runs: num(a.runs) || 0, errors: num(a.errors) || 0, cost: num(a.cost) })),
    runs: list(j.runs).slice(0, 40).filter((r) => r?.id).map((r) => ({ id: s(r.id, 120), agent: s(r.agent, 80), title: s(r.title, 160) || 'Run', running: !!r.running, at: when(r.at), step: s(r.step, 160), said: s(r.said, 240), scheduled: !!r.scheduled })),
  };
}
export const cleanSteps = (j) => ({ running: !!j.running, steps: list(j.steps).slice(-40).map((x) => ({ type: ['start', 'tool', 'say', 'done', 'error'].includes(x.type) ? x.type : 'say', title: s(x.title, 160), text: s(x.text, 900), at: when(x.at), ms: num(x.ms) })) });

export default {
  title: 'Feed',
  check: (c) => (webUrl(c.url) ? null : 'Set "url" in config/modules/feed.json'),
  async setup({ config, secret, every, source, changed }) {
    let data = clean({});
    const get = async (url) => { const t = secret('FEED_TOKEN'), r = await fetch(url, { headers: t ? { Authorization: `Bearer ${t}` } : {}, signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error(`The feed answered ${r.status}`); return r.json(); };
    every(Math.max(5, Number(config.refreshSeconds) || 20) * 1000, async () => { data = clean(await get(config.url)); source(true); changed(); });
    return {
      attention: () => data.attention,
      state: () => ({ agents: data.agents, runs: data.runs }),
      routes: { 'GET /api/runs/*': async ({ tail }) => {
        if (!config.runUrl || !data.runs.some((r) => r.id === tail)) throw Object.assign(new Error('No steps for this run'), { code: 404 });
        return cleanSteps(await get(config.runUrl.replace('{id}', encodeURIComponent(tail))));
      } },
    };
  },
};
