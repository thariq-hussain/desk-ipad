// Desk core: formatting, the live connection to the helper, hidden amounts, sheets, links that stay inside the app.
import { icon } from './icons.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const store = { S: null, at: 0, open: false, downSince: 0, subs: new Set() };
export const has = (...m) => m.some((x) => store.S?.modules?.includes(x));
export const macName = () => (store.S?.mac?.name && store.S.mac.name !== 'Mac' ? store.S.mac.name : 'the Mac');

/* ---------- time, in the zone set in config/desk.json ---------- */
const tz = () => store.S?.tz;
export const time = (d, o = {}) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz(), ...o }).format(new Date(d));
export const longDay = (d) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: tz() }).format(new Date(d));
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: tz() }).format(new Date(d));
export const minutes = (d = Date.now()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone: tz() }).formatToParts(new Date(d)).map((x) => [x.type, +x.value])); return p.hour * 60 + p.minute; };
export const when = (d) => { if (!d) return ''; const k = ymd(d); if (k === ymd(Date.now())) return time(d); if (k === ymd(Date.now() - 864e5)) return `Yesterday ${time(d)}`; return `${new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz() }).format(new Date(d))} ${time(d)}`; };
export const ago = (t) => { if (!t) return 'never'; const s = Math.max(0, (Date.now() - t) / 1000); return s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
export const span = (ms) => { const m = Math.round(ms / 60000); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 48 ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${Math.round(h / 24)} days`; };
export const secs = (ms) => (ms < 1000 ? `${ms} ms` : ms < 60000 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s` : span(ms));

/* ---------- amounts of money hide behind the eye ---------- */
export let hidden = true;
export const setHidden = (v, save = true) => { hidden = v; if (save) localStorage.setItem('desk_hide', v ? '1' : '0'); document.body.classList.toggle('private', v); };
export const initHidden = (def) => { const s = localStorage.getItem('desk_hide'); setHidden(s ? s === '1' : def !== false, false); };
const MONEY = /((?:USD|EUR|GBP|JPY|CHF|CAD|AUD|INR|[$€£¥₹])\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|INR|€|£|¥|₹))/g;
export const money = (s) => esc(s).replace(MONEY, (m) => `<span class="secret"><span class="real">${m}</span><span class="mask">${m.replace(/\d[\d,.]*/, '••••')}</span></span>`);

/* ---------- the helper ---------- */
export const onState = (f) => store.subs.add(f);
const tell = () => store.subs.forEach((f) => f(store.S));
const down = () => { store.open = false; store.downSince ||= Date.now(); };
let es = null, unpaired = () => {};
export function connect(onPair) {
  if (onPair) unpaired = onPair;
  es?.close(); es = new EventSource('/api/stream');
  es.addEventListener('open', () => { store.open = true; store.downSince = 0; tell(); });
  es.addEventListener('state', (e) => { store.at = Date.now(); store.S = JSON.parse(e.data); tell(); });
  es.addEventListener('error', async () => { down(); tell(); const me = await fetch('/api/me').catch(() => null); if (me?.status === 401) { es.close(); unpaired(); } });
}
// The helper says something at least every minute when a module is on, so ask again after a long silence.
setInterval(() => { if (store.S && !store.open && Date.now() - store.downSince > 15_000) { store.downSince = Date.now() - 9000; connect(); } }, 5000);
addEventListener('online', () => { if (store.S) connect(); });

export async function api(path, body, headers = {}) {
  const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => ({}));
  if (!r?.ok) throw new Error(j?.error || 'The Mac did not answer');
  return j;
}
export const sourceList = () => { const l = Object.values(store.S?.sources || {}); return l.length ? `<div class="list flush">${l.map((s) => `<div class="item plain"><i class="dot ${s.ok ? 'ok' : 'err'}"></i><span class="main"><b>${esc(s.name)}</b><span class="t-small dim">${s.ok ? 'Working' : esc(s.err)}</span></span><span class="side">${s.at ? esc(ago(s.at)) : ''}</span></div>`).join('')}</div>` : '<div class="note">No modules are on yet.</div>'; };
export const staleNote = (id) => { const s = store.S?.sources?.[id]; return s && !s.ok ? `<span class="stale">${icon('alert', 's')}${esc(s.name)}: ${esc(s.err)}</span>` : ''; };

/* ---------- the native app ---------- */
const native = window.webkit?.messageHandlers?.desk;
export const isNative = !!native;
export const tellNative = (m) => { try { native?.postMessage(m); } catch {} };

/* ---------- sheets ---------- */
const stack = []; let scrim = null, returnTo = null;
export const sheetOpen = () => stack.length > 0;
export function sheet({ title = '', body = '', foot = '', wide = false, onMount, onClose } = {}) {
  if (!scrim) { scrim = document.createElement('div'); scrim.id = 'scrim'; document.body.append(scrim); scrim.addEventListener('click', closeAll); }
  if (!stack.length) returnTo = document.activeElement;
  const el = document.createElement('section'); el.className = `sheet${wide ? ' wide' : ''}`; el.tabIndex = -1;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title);
  el.innerHTML = `<header class="sh">${stack.length ? `<button class="iconbtn back" data-back aria-label="Back">${icon('back')}</button>` : ''}<h2 class="clip">${esc(title)}</h2><button class="iconbtn" data-close aria-label="Close">${icon('close')}</button></header><div class="sb">${body}</div>${foot ? `<footer class="sf">${foot}</footer>` : ''}`;
  stack.at(-1)?.el.classList.add('under'); document.body.append(el); stack.push({ el, onClose }); scrim.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('in'); el.focus({ preventScroll: true }); }));
  $('[data-close]', el).addEventListener('click', closeAll); $('[data-back]', el)?.addEventListener('click', closeTop);
  const s = { el, body: $('.sb', el), foot: $('.sf', el), close: closeTop };
  onMount?.(s); return s;
}
export function closeTop() { const e = stack.pop(); if (!e) return; e.el.classList.remove('in'); setTimeout(() => e.el.remove(), 450); e.onClose?.(); stack.at(-1)?.el.classList.remove('under'); if (!stack.length) { scrim.classList.remove('on'); returnTo?.focus?.({ preventScroll: true }); } }
export function closeAll() { while (stack.length) closeTop(); }
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTop(); });

// Web pages open on top of Desk: a browser sheet in the app, a new tab elsewhere.
export function openPage(url) { if (isNative) tellNative({ open: url }); else window.open(url, '_blank', 'noopener'); }

// A button that does something and shows how it went, in place.
export async function runButton(b, fn, okText = '') {
  if (b.dataset.busy) return; b.dataset.busy = '1'; b.classList.remove('ok', 'bad');
  const label = $('.lb', b) || b, was = label.innerHTML;
  try { await fn(); b.classList.add('ok'); if (okText) label.textContent = okText; } catch (e) { b.classList.add('bad'); label.textContent = e.message; }
  setTimeout(() => { b.classList.remove('ok', 'bad'); label.innerHTML = was; delete b.dataset.busy; }, 2000);
}
// Two taps for anything you would not want by accident.
export function confirmed(b) {
  if (b.classList.contains('ask')) { clearTimeout(b._ask); b._undo(); return true; }
  const label = $('.lb', b) || b, was = label.innerHTML; b.classList.add('ask'); label.textContent = 'Tap again';
  b._undo = () => { b.classList.remove('ask'); label.innerHTML = was; }; b._ask = setTimeout(b._undo, 3500); return false;
}
