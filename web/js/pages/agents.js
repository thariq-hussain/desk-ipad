// AGENTS: whatever your feed reports, step by step, and Claude Code sessions on the Mac.
import { $, esc, ago, when, time, secs, money, store, has, api, sheet, staleNote, openPage } from '../core.js';
import { icon, agentIcon } from '../icons.js';

const md = (t) => esc(t).replace(/^```\w*\n?/gm, '').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/^#{1,4}\s*/gm, '');
const agentOf = (id) => (store.S.agents || []).find((a) => a.id === id);
const avatar = (a, big) => `<span class="avatar${big ? ' big' : ''}${a?.working ? ' working' : ''}" style="--c:${esc(a?.color || '#8a96a0')}">${icon(a ? agentIcon(a) : 'spark')}</span>`;
function status(a) {
  if (a.working) return { cls: 'working', dot: 'ok live', text: store.S.runs.find((r) => r.agent === a.id && r.running)?.step || 'Working now' };
  if (a.errors) return { cls: 'err', dot: 'err', text: `${a.errors} error${a.errors > 1 ? 's' : ''} today` };
  return { cls: '', dot: '', text: a.lastAt ? `Last ran ${ago(a.lastAt)}` : 'No runs yet' };
}
const session = (c) => (c.waiting ? { text: 'Waiting', dot: 'warn', tone: 'amber' } : c.busy ? { text: 'Working', dot: 'ok live', tone: 'teal' } : { text: 'Idle', dot: '', tone: '' });
const runRow = (r) => { const a = agentOf(r.agent); return `<button class="item" data-run="${esc(r.id)}">${avatar(a)}<span class="main"><b class="clip">${money(r.title)}</b><span class="t-small dim clip">${esc(a?.name || r.agent || '')}${r.scheduled ? ' · Scheduled' : ''}${r.said ? ` · ${money(r.said)}` : ''}</span></span><span class="side">${r.running ? '<span class="tag teal">Running</span>' : esc(ago(r.at))}</span></button>`; };

export function render(el, S) {
  const agents = [...(S.agents || [])].sort((a, b) => b.working - a.working || (b.lastAt || 0) - (a.lastAt || 0)), runs = S.runs || [], claude = S.claude || [], busy = agents.filter((a) => a.working).length + claude.filter((c) => c.busy).length;
  el.innerHTML = `<div class="ph"><div class="ttl"><h1 class="t-title">Agents</h1><div class="sub">${busy ? `${busy} working now` : 'All quiet'}</div></div>${staleNote('feed')}${staleNote('claude-code')}</div>
    ${agents.length ? `<div class="block agents stagger">${agents.map((a) => { const s = status(a); return `<button class="tile press agent ${s.cls}" data-agent="${esc(a.id)}">${avatar(a)}<span class="nm clip">${esc(a.name)}</span><span class="rl clip">${esc(a.role || '')}</span><span class="st"><i class="dot ${s.dot}"></i><span class="clip">${esc(s.text)}</span></span></button>`; }).join('')}</div>` : ''}
    <div class="two">
      ${has('feed') ? `<section><div class="sec">Recent runs</div><div class="list">${runs.length ? runs.slice(0, 10).map(runRow).join('') : '<div class="empty">No recent runs</div>'}</div></section>` : ''}
      ${has('claude-code') ? `<section><div class="sec">Claude Code on the Mac</div><div class="list">${claude.length ? claude.map((c) => { const s = session(c); return `<button class="item" data-claude="${esc(c.id)}"><span class="mark ${s.tone}">${icon('claude')}</span><span class="main"><b class="clip">${esc(c.title)}</b><span class="t-small dim clip">${esc(c.folder)}${c.background ? ' · Background' : ''}</span></span><span class="side"><span class="state"><i class="dot ${s.dot}"></i>${s.text}</span><span class="t-small faint">${ago(c.since)}</span></span></button>`; }).join('') : '<div class="empty">No sessions are open</div>'}</div></section>` : ''}
    </div>`;
}
function openAgent(id) {
  const a = agentOf(id); if (!a) return; const s = status(a), runs = store.S.runs.filter((r) => r.agent === id);
  sheet({
    title: a.name,
    body: `<div class="hero">${avatar(a, true)}<div><div class="t-head">${esc(a.name)}</div><div class="dim">${esc(a.role || '')}</div><div class="state"><i class="dot ${s.dot}"></i>${esc(s.text)}</div></div></div>
      <div class="facts"><div><small>Runs today</small><b>${a.runs}</b></div><div><small>Errors today</small><b class="${a.errors ? 'rose' : ''}">${a.errors}</b></div>${a.cost != null ? `<div><small>Spent today</small><b>${money(`$${a.cost.toFixed(2)}`)}</b></div>` : ''}</div>
      ${runs.length ? `<div><div class="sec">Recent runs</div><div class="list">${runs.map(runRow).join('')}</div></div>` : ''}`,
    onMount: (sh) => sh.body.addEventListener('click', (e) => { const b = e.target.closest('[data-run]'); if (b) openRun(b.dataset.run); }),
  });
}
// A card that loads its content and keeps it fresh while something is running.
function live({ title, head, foot = '', load, every, onMount }) {
  let timer = null, closed = false;
  sheet({
    title, foot, body: `${head}<div class="feed" data-feed><div class="loading">Reading</div></div>`, onClose: () => { closed = true; clearTimeout(timer); },
    onMount: (s) => { onMount?.(s); (async function go() { try { const r = await load(); if (closed) return; $('[data-feed]', s.body).innerHTML = r.html; if (r.again) timer = setTimeout(go, every); if (r.end) s.body.scrollTop = s.body.scrollHeight; } catch (e) { $('[data-feed]', s.body).innerHTML = `<div class="note">${esc(e.message)}</div>`; } })(); },
  });
}
const STEP = { start: 'play', tool: 'tool', say: 'say', done: 'check', error: 'alert' };
function openRun(id) {
  const r = store.S.runs.find((x) => x.id === id); if (!r) return; const a = agentOf(r.agent);
  live({ title: r.title, head: `<div class="hero">${avatar(a)}<div><div class="t-head">${money(r.title)}</div><div class="dim t-small">${esc(a?.name || '')}</div></div></div>`, every: 4000,
    load: async () => { const f = await api(`/api/runs/${encodeURIComponent(id)}`); return { again: f.running, html: f.steps.map((x) => `<div class="step ${x.type}"><span class="rail-ic">${icon(STEP[x.type])}</span><span class="what">${x.title ? `<b>${esc(x.title)}</b>` : ''}${x.text ? `<span class="t-small dim">${money(x.text)}</span>` : ''}</span><span class="when">${x.at ? esc(time(x.at)) : ''}${x.ms ? `<br>${secs(x.ms)}` : ''}</span></div>`).join('') || '<div class="note">No steps recorded.</div>' }; } });
}
export function openClaude(id) {
  const c = (store.S.claude || []).find((x) => x.id === id); if (!c) return; const s = session(c);
  live({ title: 'Claude Code', head: `<div class="hero"><span class="mark big ${s.tone}">${icon('claude')}</span><div><div class="t-head">${esc(c.title)}</div><div class="state"><i class="dot ${s.dot}"></i>${s.text} · ${esc(c.folder)}</div>${c.startedAt ? `<div class="t-small faint">Started ${esc(when(c.startedAt))}</div>` : ''}</div></div>`, every: 6000,
    foot: `<button class="btn go wide" data-out>${icon('external', 's')} Open claude.ai/code</button>`, onMount: (sh) => sh.foot.addEventListener('click', () => openPage('https://claude.ai/code')),
    load: async () => { const d = await api(`/api/claude/${encodeURIComponent(id)}`); return { again: c.busy, end: true, html: d.messages.map((m) => `<div class="msg ${m.who}"><span class="who">${m.who === 'you' ? 'You' : 'Claude'}${m.at ? ` · ${esc(when(m.at))}` : ''}</span><div class="bubble">${md(m.text)}</div></div>`).join('') || '<div class="note">No messages yet.</div>' }; } });
}
export function bind(el) {
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-agent], [data-run], [data-claude]'); if (!b) return; if (b.dataset.agent) openAgent(b.dataset.agent); else if (b.dataset.run) openRun(b.dataset.run); else openClaude(b.dataset.claude); });
}
