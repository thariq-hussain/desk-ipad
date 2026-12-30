// Claude Code sessions running on this Mac, read only: `claude agents --json`, and the last messages of one you tap.
// This shows parts of your conversations on every paired device. Leave the module off if you do not want that.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { run, refuse } from '../lib/run.js';

const HOME = os.homedir(), SID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const BUSY = new Set(['busy', 'running', 'working']), IDLE = new Set(['idle', 'done', 'completed', 'stopped']);
const NOISE = /^(caveat|\[request|\[system|<|this session is being continued|continue from where|continue\.?$)/i;
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x.type === 'text').map((x) => x.text).join('\n') : '');
const clean = (t) => t.replace(/<([a-z-]{1,40})[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const asked = (d) => { if (d.type !== 'user' || d.isMeta || d.isCompactSummary) return null; const t = clean(textOf(d.message?.content)); return t && !NOISE.test(t) ? t : null; };
export const headline = (t) => { let h = t.replace(/^(please|can you|could you|hey|ok|okay)[,\s]+/i, '').split(/(?<=[.!?])\s|\n/)[0].replace(/[.:!]+$/, '').trim(); h = h.charAt(0).toUpperCase() + h.slice(1); return h.length > 60 ? `${h.slice(0, 58).replace(/\s+\S*$/, '')}...` : h; };

async function tail(file, bytes) {
  const h = await fsp.open(file, 'r').catch(() => null); if (!h) return [];
  try { const { size } = await h.stat(), len = Math.min(size, bytes), buf = Buffer.alloc(len); await h.read(buf, 0, len, size - len); return buf.toString('utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } finally { await h.close(); }
}

export default {
  title: 'Claude Code',
  async setup({ config, every, source, changed }) {
    const bin = (config.command || path.join(HOME, '.local', 'bin', 'claude')).replace(/^~(?=\/)/, HOME);
    let list = []; const cwd = new Map(), titles = new Map();
    const file = (id) => path.join(HOME, '.claude', 'projects', (cwd.get(id) || HOME).replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);
    async function title(id) {
      const size = fs.statSync(file(id), { throwIfNoEntry: false })?.size, was = titles.get(id); if (!size || was?.size === size) return was?.text;
      const text = (await tail(file(id), 1_500_000)).reverse().map(asked).find(Boolean) || was?.text; titles.set(id, { size, text }); return text;
    }
    every(20_000, async () => {
      const r = await run(bin, ['agents', '--json'], { timeout: 20_000, cwd: HOME }); if (!r.ok) return source(false, '`claude agents` did not answer');
      const old = new Map(list.map((c) => [c.id, c]));
      list = await Promise.all(JSON.parse(r.out).filter((c) => SID.test(c.sessionId)).map(async (c) => {
        cwd.set(c.sessionId, c.cwd); const status = String(c.status || '').toLowerCase(), t = await title(c.sessionId), folder = (c.cwd || '').replace(HOME, '~');
        return { id: c.sessionId, title: t ? headline(t) : folder === '~' ? 'Session in the home folder' : `Session in ${path.basename(folder)}`, folder, background: c.kind === 'background', busy: BUSY.has(status), waiting: !BUSY.has(status) && !IDLE.has(status), startedAt: Date.parse(c.startedAt) || Number(c.startedAt) || null, since: old.get(c.sessionId)?.status === status ? old.get(c.sessionId).since : Date.now(), status };
      }));
      source(true); changed();
    });
    return {
      state: () => ({ claude: list }),
      attention: () => list.filter((c) => c.waiting).map((c) => ({ id: `claude:${c.id}`, module: 'claude', severity: 'warn', title: `Claude Code is waiting: ${c.title}`, detail: 'Answer it on the Mac or in the Claude app.', t: c.since })),
      routes: { 'GET /api/claude/*': async ({ tail: id }) => {
        if (!SID.test(id) || !list.some((c) => c.id === id)) throw refuse();
        const messages = [];
        for (const d of await tail(file(id), 400_000)) { const text = d.type === 'assistant' ? clean(textOf(d.message?.content)) : asked(d); if (text) messages.push({ who: d.type === 'user' ? 'you' : 'claude', at: Date.parse(d.timestamp) || null, text: text.slice(0, 1200) }); }
        return { messages: messages.slice(-12) };
      } },
    };
  },
};
