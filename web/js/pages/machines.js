// MACHINES: each computer at a glance, then a card with live numbers and the last hour.
import { $, esc, ago, span, store, api, sheet, sourceList, runButton } from '../core.js';
import { icon } from '../icons.js';
import { cameraText } from '../ambient.js';

const rate = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : `${Math.round(b / 1e3)} KB/s`), tone = (v, warn, err) => (v == null ? '' : v >= err ? 'err' : v >= warn ? 'warn' : '');
const dot = (m) => (m.state === 'down' ? 'err' : m.state === 'off' ? '' : m.warn ? 'warn' : 'ok'), mark = (m) => (m.state === 'down' ? 'rose' : m.state === 'off' ? '' : m.warn ? 'amber' : 'teal');
const line = (m) => (m.state === 'down' ? 'Not answering' : m.state === 'off' ? 'Off' : m.upS != null ? `Up ${span(m.upS * 1000)}` : 'Reading');
function spark(vals, max = 100) {
  if (!vals || vals.length < 2) return '<span class="spark"></span>';
  return `<svg class="spark" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${vals.map((v, i) => `${((i / (vals.length - 1)) * 120).toFixed(1)},${(26 - (Math.min(v, max) / max) * 24).toFixed(1)}`).join(' ')}"/></svg>`;
}
const metric = (label, v, unit, t, hist, max) => `<div class="metric ${t}"><span class="ml">${label}</span><span class="mv">${v == null ? '<span class="nr">No reading</span>' : `${v}<small>${unit}</small>`}</span>${hist ? spark(hist, max) : ''}</div>`;
const metrics = (m) => `<div class="metrics">${metric('CPU', m.cpu, '%', tone(m.cpu, 75, 90), m.hist.cpu)}${metric('Memory', m.mem, '%', tone(m.mem, 80, 92), m.hist.mem)}${m.temp != null ? metric('Temperature', m.temp, '°C', tone(m.temp, m.tempHigh - 6, m.tempHigh), m.hist.temp, 105) : `<div class="metric"><span class="ml">Temperature</span><span class="mv note">${esc(m.note || 'No sensor')}</span></div>`}${metric('Disk', m.disk, '%', tone(m.disk, 80, 90))}</div>`;

export function render(el, S) {
  const l = S.machines, down = l.filter((m) => m.state === 'down').length, warn = l.filter((m) => m.warn).length;
  el.innerHTML = `<div class="ph"><div class="ttl"><h1 class="t-title">Machines</h1><div class="sub">${down ? `${down} not answering` : 'Everything is answering'}${warn ? ` · ${warn} need${warn > 1 ? '' : 's'} a look` : ''}</div></div></div>
    <div class="block machines stagger">${l.map((m) => `<article class="tile press machine" data-m="${esc(m.id)}" role="button" tabindex="0"><div class="head"><span class="mark ${mark(m)}">${icon(m.icon)}</span><span class="ttl"><b class="clip">${esc(m.name)}</b><span class="t-small dim clip">${esc(m.role)}</span></span><span class="state"><i class="dot ${dot(m)}"></i>${esc(line(m))}</span></div>
      ${m.state === 'off' ? `<p class="t-small dim">${m.seen ? `Seen ${ago(m.seen)}` : 'Not seen yet'}</p>` : metrics(m)}${m.warn ? `<div class="t-small amber warnline">${icon('alert', 's')} ${esc(m.warn)}</div>` : ''}</article>`).join('') || '<div class="empty">Waiting for the first reading</div>'}</div>
    <section><div class="sec">Where Desk gets its data</div>${sourceList()}</section>`;
}
function open(id) {
  const m = store.S.machines.find((x) => x.id === id); if (!m) return; const p = store.S.presence;
  const awake = (ic, name, text) => `<div class="item plain"><span class="mark">${icon(ic, 's')}</span><span class="main"><b>${name}</b><span class="t-small dim">${esc(text)}</span></span></div>`;
  sheet({
    title: m.name,
    body: `<div class="hero"><span class="mark big ${mark(m)}">${icon(m.icon)}</span><div><div class="t-head">${esc(m.name)}</div><div class="dim">${esc(m.role)}</div><div class="state"><i class="dot ${dot(m)}"></i>${esc(line(m))}</div></div></div>${m.warn ? `<div class="tile warn amber">${esc(m.warn)}</div>` : ''}
      ${m.state === 'off' ? '' : `${metrics(m)}<div class="t-small faint">Lines show the last hour, one reading a minute.</div>`}
      <div class="facts">${m.net ? `<div><small>Network in</small><b>${rate(m.net[0])}</b></div><div><small>Network out</small><b>${rate(m.net[1])}</b></div>` : ''}${m.facts.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>
      ${id === 'mac' ? `<div><div class="sec">What keeps this screen on</div><div class="list flush">${awake('keyboard', 'The Mac', p ? (p.macIdleS < 120 ? 'In use now' : `Untouched for ${span(p.macIdleS * 1000)}`) : 'Not read')}${awake('camera', 'Front camera', cameraText())}${awake('hand', 'Touch', `Any touch, for ${store.S.display.blackAfterMinutes} minutes`)}</div></div>` : ''}`,
    foot: m.action && store.S.actions.some((a) => a.id === m.action) ? `<button class="btn go wide" data-go>${icon('terminal', 's')}<span class="lb">Open a terminal on the Mac</span></button>` : '',
    onMount: (s) => $('[data-go]', s.el)?.addEventListener('click', (e) => runButton(e.currentTarget, () => api('/api/mac', { id: m.action }), 'Opened')),
  });
}
export function bind(el) { const go = (e) => { const m = e.target.closest('[data-m]'); if (m) open(m.dataset.m); }; el.addEventListener('click', go); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(e); }); }
