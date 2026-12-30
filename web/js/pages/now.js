// NOW: the time, the day, what needs you, and what is going on around you.
import { $, esc, time, longDay, ago, when, money, has, store, api, sheet, closeTop, minutes } from '../core.js';
import { icon, moduleIcon } from '../icons.js';
import { go } from '../nav.js';
import { openClaude } from './agents.js';
import { isOn } from './home.js';

const NAME = { claude: 'Claude Code', home: 'Home', machines: 'Machines', feed: 'Feed', desk: 'Desk' }, PAGE = { claude: 'agents', home: 'home', machines: 'machines', agents: 'agents' };
const nameOf = (m) => NAME[m] || m.charAt(0).toUpperCase() + m.slice(1);
const clock = () => { const [t, ap = ''] = time(Date.now()).split(/\s/); return `${t}<span class="ap">${ap}</span>`; };

// The weather as measured; left out when older than 90 minutes rather than shown wrong.
function weather(S) {
  const w = S.weather, sun = S.sun, out = [];
  if (w && Date.now() - w.at < 90 * 60_000) { out.push(`${icon(w.icon === 'sun' && sun && !sun.up ? 'moon' : w.icon, 's')}${w.temp}° ${esc(w.text)}`); if (w.humidity != null) out.push(`${w.humidity}% humidity`); }
  if (sun) out.push(`${sun.up ? 'Sunset' : 'Sunrise'} ${esc(time(sun.at))}`);
  return out.length ? `<div class="wxline">${out.map((x) => `<span>${x}</span>`).join('<i class="sep"></i>')}</div>` : '';
}
const phase = (S) => (S.sun ? (!S.sun.up ? 'night' : S.sun.at - Date.now() < 90 * 60_000 ? 'evening' : 'day') : minutes() < 7 * 60 || minutes() > 20 * 60 ? 'night' : 'day');
function today(S) {
  if (!has('calendar')) return '';
  const ev = S.today;
  return `<div class="todayblock"><div class="label">Today</div>${!ev ? '<div class="quiet">Reading your calendar</div>' : !ev.length ? '<div class="quiet">Nothing else on today.</div>' : `<ol class="agenda">${ev.slice(0, 6).map((e) => `<li class="${e.now ? 'cur' : ''}"><span class="when">${e.allDay ? 'All day' : e.now ? `Until ${esc(time(e.end))}` : esc(time(e.start))}</span><span class="what">${money(e.title)}</span></li>`).join('')}</ol>`}</div>`;
}
// A few plain sentences, only when there is something to say.
function around(S) {
  const out = [], add = (to, ic, tone, text) => out.push({ to, ic, tone, text }), join = (l) => (l.length > 2 ? `${l.slice(0, 2).join(', ')} and ${l.length - 2} more` : l.join(' and ')), be = (l) => (l.length > 1 ? 'are' : 'is');
  for (const c of (S.claude || []).filter((x) => x.busy).slice(0, 2)) add(`claude:${c.id}`, 'claude', 'teal', `Claude Code is working on ${c.title}`);
  const busy = (S.agents || []).filter((a) => a.working).map((a) => a.name); if (busy.length) add('agents', 'agents', 'teal', `${join(busy)} ${be(busy)} at work`);
  const devs = (S.home?.rooms || []).flatMap((r) => r.devices), on = devs.filter((d) => !d.locked && isOn(d)).map((d) => d.name); if (on.length) add('home', 'lamp', '', `${join(on)} ${be(on)} on`);
  for (const d of devs.filter((x) => x.entity.startsWith('lock.') && x.st && x.st.s !== 'locked')) add('home', 'unlock', 'amber', `${d.name} ${d.st.s === 'unlocked' ? 'is unlocked' : "isn't answering"}`);
  for (const m of S.machines.filter((x) => x.state === 'down')) add('machines', 'server', 'rose', `${m.name} isn't answering`);
  const sick = (S.services || []).filter((s) => s.health === 'unhealthy').map((s) => s.title || s.name); if (sick.length) add('shortcuts', 'database', 'amber', `${join(sick)} ${be(sick)} unhealthy`);
  return out.slice(0, 4);
}
// With nothing switched on yet, Now says how to begin instead of looking broken.
const STARTERS = [['mac', 'desktop', 'This Mac', 'Volume, apps, sleep and how busy it is'], ['weather', 'sun', 'Weather', 'Measured at an airport near you'], ['calendar', 'calendar', 'Calendar', 'What is left of today'], ['home-assistant', 'home', 'Home Assistant', 'Lights, blinds, scenes'], ['machines', 'server', 'Machines', 'Linux machines over SSH']];
const starter = () => `<div class="label">Make it yours</div><p class="quiet">Desk is running. Switch on what you want, on the Mac:</p>
  <ul class="starters">${STARTERS.map(([id, ic, name, what]) => `<li><span class="mark">${icon(ic)}</span><span class="tx"><b>${name}</b><span class="t-small dim">${what}</span></span><code>npm run enable ${id}</code></li>`).join('')}</ul>`;

export function render(el, S) {
  const att = S.attention, ar = around(S);
  el.dataset.phase = phase(S);
  el.innerHTML = `<div class="now">
    <section class="focus"><div class="t-display" data-clock>${clock()}</div><div class="dateline">${esc(longDay(Date.now()))}</div>${weather(S)}${today(S)}</section>
    <aside class="flow">${!S.modules.length ? starter() : `
      <div class="label">Needs you${att.length ? ` <span class="count">${att.length}</span>` : ''}</div>
      ${att.length ? `<ul class="needs">${att.slice(0, 5).map((a) => `<li class="att" data-id="${esc(a.id)}" role="button" tabindex="0"><i class="dot ${a.severity}"></i><span class="tx"><b>${money(a.title)}</b><span class="meta">${esc(nameOf(a.module))}${a.t ? ` · ${ago(a.t)}` : ''}</span></span><span class="hint"></span></li>`).join('')}</ul>${att.length > 5 ? `<div class="meta">${att.length - 5} more</div>` : ''}` : '<div class="quiet clear">Nothing needs you.</div>'}
      ${ar.length ? `<div class="label">Around you</div><ul class="around">${ar.map((x) => `<li role="button" tabindex="0" data-to="${esc(x.to)}"><span class="ic ${x.tone}">${icon(x.ic, 's')}</span><span>${money(x.text)}</span></li>`).join('')}</ul>` : ''}`}
    </aside></div>`;
}
export const tick = (el) => { const c = $('[data-clock]', el); if (c) c.innerHTML = clock(); };

const restOfDay = () => Math.max(1, (24 * 60 - minutes()) / 60), snooze = (id, hours) => api('/api/snooze', { id, hours });
function openAttention(a) {
  const page = PAGE[a.module], open = page && (page !== 'home' || has('home-assistant')) && page;
  sheet({
    title: nameOf(a.module),
    body: `<div class="hero"><span class="mark big ${a.severity === 'warn' ? 'amber' : a.severity === 'err' ? 'rose' : 'teal'}">${icon(moduleIcon(a.module))}</span><div><div class="t-head">${money(a.title)}</div>${a.t ? `<div class="dim t-small">${esc(when(a.t))} · ${ago(a.t)}</div>` : ''}</div></div>${a.detail ? `<p class="lede">${money(a.detail)}</p>` : ''}`,
    foot: `<button class="btn" data-h="2">${icon('snooze', 's')} 2 hours</button><button class="btn" data-h="day">Rest of today</button>${open ? `<button class="btn go" data-open>Open ${nameOf(open)}</button>` : ''}`,
    onMount: (s) => s.foot.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.open !== undefined) return go(open); try { await snooze(a.id, b.dataset.h === 'day' ? restOfDay() : 2); closeTop(); } catch (err) { b.textContent = err.message; } }),
  });
}
// Tap for the card. Swipe left to snooze for 2 hours, right for the rest of the day.
export function bind(el, { hold }) {
  let sw = null;
  const open = (t) => { const c = t.closest('.att'); if (c) { const a = store.S.attention.find((x) => x.id === c.dataset.id); if (a) openAttention(a); return; } const to = t.closest('[data-to]')?.dataset.to; if (to) { if (to.startsWith('claude:')) openClaude(to.slice(7)); else go(to); } };
  el.addEventListener('click', (e) => { if (!e.target.closest('.att')) open(e.target); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e.target); });
  el.addEventListener('pointerdown', (e) => { const card = e.target.closest('.att'); if (card) sw = { card, x: e.clientX, y: e.clientY, dx: 0, dir: null, id: e.pointerId }; });
  addEventListener('pointermove', (e) => {
    if (sw?.id !== e.pointerId) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.dir && Math.hypot(dx, dy) > 8) sw.dir = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; if (sw.dir !== 'x') return;
    hold(true); sw.dx = dx; sw.card.style.transition = 'none'; sw.card.style.transform = `translateX(${dx}px)`;
    const h = $('.hint', sw.card); h.textContent = dx < 0 ? '2 hours' : 'Rest of today'; h.style.opacity = Math.min(1, Math.abs(dx) / 100); h.className = `hint ${dx < 0 ? 'right' : 'left'}`;
  });
  addEventListener('pointerup', async (e) => {
    if (sw?.id !== e.pointerId) return; const { card, dx, dir } = sw; sw = null;
    if (!dir) return open(card); if (dir !== 'x') return; card.style.transition = '';
    if (Math.abs(dx) > 100) { card.style.transform = `translateX(${dx < 0 ? -110 : 110}%)`; card.classList.add('gone'); await snooze(card.dataset.id, dx < 0 ? 2 : restOfDay()).catch(() => {}); } else card.style.transform = '';
    setTimeout(() => hold(false), 450);
  });
  addEventListener('pointercancel', () => { if (sw) { sw.card.style.transition = sw.card.style.transform = ''; sw = null; hold(false); } });
}
