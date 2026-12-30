// HOME: every room as tiles. Locks, doors, gates and alarms are status only.
import { $, esc, ago, when, store, api, sheet, staleNote } from '../core.js';
import { icon } from '../icons.js';

const pending = new Map(); // entity -> { on, value, at }
const kind = (d) => d.entity.split('.')[0], GONE = new Set(['unavailable', 'unknown', undefined]);
const isLock = (d) => kind(d) === 'lock';
export const isOn = (d) => { const s = d.st?.s; return kind(d) === 'cover' ? s === 'open' || s === 'opening' : kind(d) === 'media_player' ? !GONE.has(s) && !['off', 'standby'].includes(s) : s === 'on'; };
const isOut = (d) => GONE.has(d.st?.s) && kind(d) !== 'media_player';
const level = (d) => (kind(d) === 'cover' ? d.st?.a.current_position ?? (isOn(d) ? 100 : 0) : isOn(d) ? Math.round((d.st.a.brightness ?? 255) / 2.55) : 0);
const slides = (d) => d.can && !isOut(d) && (kind(d) === 'cover' ? d.st.a.current_position != null : kind(d) === 'light' && d.st.a.color_mode && d.st.a.color_mode !== 'onoff');
function text(d) {
  if (isOut(d) || !d.st) return 'Not answering';
  const s = d.st.s, a = d.st.a, name = s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ');
  if (kind(d) === 'cover') return s.endsWith('ing') || a.current_position == null ? name : a.current_position >= 98 ? 'Open' : a.current_position <= 2 ? 'Closed' : `${a.current_position}% open`;
  if (kind(d) === 'media_player') return s === 'playing' ? a.media_title || a.app_name || 'Playing' : GONE.has(s) || s === 'standby' ? 'Off' : name;
  if (kind(d) === 'light' && s === 'on' && a.brightness != null) return `On · ${level(d)}%`;
  return name;
}
const devices = () => store.S.home.rooms.flatMap((r) => r.devices), find = (e) => devices().find((d) => d.entity === e);

function tile(d) {
  const on = !d.locked && isOn(d), cls = ['tile', 'press', 'dev', on && 'on', isOut(d) && 'out', pending.has(d.entity) && 'pending', d.locked && 'shut', isLock(d) && d.st?.s].filter(Boolean).join(' ');
  return `<button class="${cls}" data-e="${esc(d.entity)}"><span class="top"><span class="mark">${icon(isLock(d) ? (d.st?.s === 'unlocked' ? 'unlock' : 'lock') : d.icon || 'spark')}</span>${slides(d) ? `<span class="more" data-more>${icon('more', 's')}</span>` : ''}</span><span><span class="nm clip">${esc(d.name)}</span><span class="st clip">${esc(text(d))}${d.locked ? ' · view only' : ''}</span></span></button>`;
}
export function render(el, S) {
  const h = S.home; if (!h) { el.innerHTML = `<div class="empty">${staleNote('home-assistant')}</div>`; return; }
  const on = devices().filter((d) => !d.locked && isOn(d)).length, rooms = [...h.rooms].sort((a, b) => b.devices.length - a.devices.length), [big, ...rest] = rooms;
  const room = (r) => { const n = r.devices.filter((d) => !d.locked && isOn(d)).length; return `<section class="room"><div class="rh"><b>${esc(r.name)}</b><span class="t-small dim">${n ? `${n} on` : 'All off'}</span></div><div class="devs">${r.devices.map(tile).join('')}</div></section>`; };
  el.innerHTML = `<div class="ph"><div class="ttl"><h1 class="t-title">Home</h1><div class="sub">${on ? `${on} thing${on > 1 ? 's' : ''} on` : 'Everything is off'}</div></div>${staleNote('home-assistant')}<div class="scenes">${h.scenes.map((s) => `<button class="chip" data-scene="${esc(s.entity)}">${icon(/bright|day/i.test(s.name) ? 'sun' : 'moon', 's')}${esc(s.name)}</button>`).join('')}</div></div>
    ${big ? `<div class="rooms stagger">${room(big)}${rest.length ? `<div class="more-rooms">${rest.map(room).join('')}</div>` : ''}</div>` : '<div class="empty">Add rooms in config/modules/home-assistant.json</div>'}`;
}
export function settle(S) { // a tile stops waiting once the home reports the change, or after 30 seconds
  if (!S.home) return;
  for (const [e, p] of pending) { const d = find(e); if (!d || (p.on != null && isOn(d) === p.on) || (p.value != null && Math.abs(level(d) - p.value) < 6) || Date.now() - p.at > 30_000) pending.delete(e); }
}
const act = (entity, op, value) => api('/api/home', { entity, op, value });
const nope = (b) => { b.classList.add('nope'); setTimeout(() => b.classList.remove('nope'), 450); };

function openShut(d) {
  const s = d.st?.s;
  sheet({ title: d.name, body: `<div class="hero"><span class="mark big ${s === 'locked' || s === 'closed' ? 'teal' : 'amber'}">${icon(isLock(d) ? (s === 'unlocked' ? 'unlock' : 'lock') : d.icon || 'door')}</span><div><div class="t-title">${esc(text(d))}</div>${d.st ? `<div class="dim t-small">Since ${esc(when(d.st.t))} · ${ago(d.st.t)}</div>` : ''}</div></div><p class="note">Desk shows this and never operates it. Use the door itself or its own app.</p>` });
}
function openSlider(d) {
  const cover = kind(d) === 'cover'; let v = level(d);
  sheet({
    title: d.name,
    body: `<div class="t-title center" data-v></div><div class="slider" data-sl role="slider" tabindex="0" aria-label="${esc(d.name)}" aria-valuemin="0" aria-valuemax="100"><div class="fill"></div></div><div class="scenes center">${(cover ? [[0, 'Close'], [50, 'Half'], [100, 'Open']] : [[0, 'Off'], [25, '25%'], [60, '60%'], [100, '100%']]).map(([n, l]) => `<button class="chip" data-set="${n}">${l}</button>`).join('')}</div>`,
    onMount: (s) => {
      const sl = $('[data-sl]', s.body), val = $('[data-v]', s.body), paint = () => { $('.fill', sl).style.height = `${v}%`; sl.setAttribute('aria-valuenow', v); val.textContent = cover ? (v >= 98 ? 'Open' : v <= 2 ? 'Closed' : `${v}% open`) : v ? `${v}%` : 'Off'; };
      const send = () => { paint(); pending.set(d.entity, { value: v, at: Date.now() }); act(d.entity, 'set', v).catch((e) => { pending.delete(d.entity); val.textContent = e.message; }); };
      const from = (e) => { const r = sl.getBoundingClientRect(); v = Math.round(Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height)) * 100); paint(); };
      let drag = false; paint();
      sl.addEventListener('pointerdown', (e) => { drag = true; sl.setPointerCapture(e.pointerId); from(e); }); sl.addEventListener('pointermove', (e) => drag && from(e)); sl.addEventListener('pointerup', () => { drag = false; send(); });
      sl.addEventListener('keydown', (e) => { const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key]; if (step) { e.preventDefault(); v = Math.max(0, Math.min(100, v + step)); send(); } });
      s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-set]'); if (b) { v = +b.dataset.set; send(); } });
    },
  });
}
export function bind(el) {
  let long = null, fired = false;
  el.addEventListener('pointerdown', (e) => { const b = e.target.closest('.dev'); if (!b) return; fired = false; const d = find(b.dataset.e), at = [e.clientX, e.clientY]; clearTimeout(long); long = setTimeout(() => { if (d && slides(d)) { fired = true; openSlider(d); } }, 450); el._at = at; });
  el.addEventListener('pointermove', (e) => { if (el._at && Math.hypot(e.clientX - el._at[0], e.clientY - el._at[1]) > 10) clearTimeout(long); });
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => clearTimeout(long));
  el.addEventListener('contextmenu', (e) => { if (e.target.closest('.dev')) e.preventDefault(); });
  el.addEventListener('click', async (e) => {
    const sc = e.target.closest('[data-scene]'); if (sc) { sc.classList.add('lit'); setTimeout(() => sc.classList.remove('lit'), 1400); return act(sc.dataset.scene, 'on').catch(() => nope(sc)); }
    const b = e.target.closest('.dev'); if (!b) return; if (fired) { fired = false; return; }
    const d = find(b.dataset.e); if (!d) return; if (d.locked) return openShut(d); if (!d.can || isOut(d)) return nope(b); if (e.target.closest('[data-more]')) return openSlider(d);
    pending.set(d.entity, { on: !isOn(d), at: Date.now() }); b.classList.add('pending');
    try { await act(d.entity, 'toggle'); } catch { pending.delete(d.entity); b.classList.remove('pending'); nope(b); }
  });
}
