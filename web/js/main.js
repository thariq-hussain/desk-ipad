// Desk: pages, badges, pairing, and the things that happen on their own. Plain ES modules, no build step.
import { $, $$, esc, store, has, onState, connect, setHidden, initHidden, hidden, sheetOpen, closeAll, sheet, sourceList, ago, time, minutes, isNative, tellNative } from './core.js';
import { icon } from './icons.js';
import { setNav } from './nav.js';
import { field, paint, wakeUp, keepAwake } from './ambient.js';
import { paintBar, bindBar } from './bar.js';
import { openRemote, closeRemote } from './remote.js';
import * as now from './pages/now.js';
import * as home from './pages/home.js';
import * as agents from './pages/agents.js';
import * as machines from './pages/machines.js';
import * as shortcuts from './pages/shortcuts.js';

// A page shows up when one of its modules is on. To add a page: write it, import it, add a line.
const PAGES = [
  { id: 'now', title: 'Now', mod: now },
  { id: 'home', title: 'Home', mod: home, needs: ['home-assistant'] },
  { id: 'agents', title: 'Agents', mod: agents, needs: ['feed', 'claude-code'] },
  { id: 'machines', title: 'Machines', mod: machines, needs: ['mac', 'machines'] },
  { id: 'shortcuts', title: 'Shortcuts', mod: shortcuts, needs: ['mac', 'services', 'third-screen'] },
];
let cur = localStorage.getItem('desk_page') || 'now', shown = '';
let holding = false, queued = false;
const hold = (v) => { holding = v; if (!v && queued) { queued = false; renderAll(); } };
const pages = () => PAGES.filter((p) => !p.needs || has(...p.needs));
const pageEl = (id) => $(`#p-${id}`);

$('#pages').innerHTML = PAGES.map((p) => `<section class="page" id="p-${p.id}" aria-label="${p.title}"></section>`).join('');
for (const p of PAGES) p.mod.bind?.(pageEl(p.id), { hold });
bindBar();

function buildNav() {
  const list = pages(), sig = list.map((p) => p.id).join(); if (sig === shown) return; shown = sig;
  if (!list.some((p) => p.id === cur)) cur = 'now';
  $('#top .nav').innerHTML = `<span class="glide" aria-hidden="true"></span>${list.map((p) => `<button data-p="${p.id}" aria-label="${p.title}">${icon(p.id)}<span class="lbl">${p.title}</span><span class="badge"></span></button>`).join('')}`;
  document.body.classList.toggle('one-page', list.length < 2);
  mark();
}
function mark() {
  $$('#top .nav button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.p === cur)));
  $$('.page').forEach((p) => p.classList.toggle('shown', p.id === `p-${cur}`));
  glide();
}
function glide() { const b = $(`#top [data-p="${cur}"]`), g = $('#top .glide'); if (b && g) { g.style.width = `${b.offsetWidth}px`; g.style.transform = `translateX(${b.offsetLeft}px)`; } }
function show(id) {
  if (!pages().some((p) => p.id === id)) return;
  if (id !== cur) { field.push(PAGES.findIndex((p) => p.id === cur) - PAGES.findIndex((p) => p.id === id)); cur = id; localStorage.setItem('desk_page', id); mark(); document.body.classList.toggle('scrolled', pageEl(id).scrollTop > 24); }
  renderPage();
}
setNav((id) => { closeAll(); show(id); });
$('#top .nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { closeAll(); show(b.dataset.p); } });
document.addEventListener('scroll', (e) => { if (e.target.classList?.contains('page')) document.body.classList.toggle('scrolled', e.target.scrollTop > 24); }, { capture: true, passive: true });
new ResizeObserver(glide).observe($('#top')); addEventListener('transitionend', (e) => { if (e.target.closest?.('#top')) glide(); });

function renderPage() {
  const p = PAGES.find((x) => x.id === cur), el = pageEl(cur); if (!store.S) return;
  const y = el.scrollTop; p.mod.render(el, store.S); if (el._seen) el.classList.add('calm'); el._seen = true; el.scrollTop = y;
}
function renderAll() { if (!store.S) return; if (holding) { queued = true; return; } home.settle(store.S); renderPage(); paintTop(); }

/* ---------- the top bar ---------- */
function paintTop() {
  const S = store.S, badge = (id, n) => { const b = $(`#top [data-p="${id}"] .badge`); if (b) b.textContent = n || ''; };
  badge('now', S.attention.filter((a) => a.severity !== 'info').length); badge('agents', (S.claude || []).filter((c) => c.waiting).length); badge('machines', S.machines.filter((m) => m.state === 'down').length);
  $('#trackpad').hidden = !has('trackpad');
}
function paintConn() {
  const S = store.S, late = !store.open && store.downSince && Date.now() - store.downSince > 8000, o = $('#offline'), c = $('#conn');
  o.hidden = !late; if (late) { o.innerHTML = `<i class="dot warn"></i><span>Can't reach the Mac${store.at ? `. Last seen ${esc(time(store.at))}` : ''}. Trying again.</span>`; closeRemote(); }
  document.body.classList.toggle('offline', !!late);
  const [cls, text] = late ? ['err', 'Offline, retrying'] : !S ? ['', 'Connecting'] : Object.values(S.sources).some((s) => !s.ok) ? ['warn', 'Something needs a look'] : ['ok live', S.demo ? 'Demo mode' : 'Live'];
  c.innerHTML = `<i class="dot ${cls}"></i>`; c.setAttribute('aria-label', text);
}
$('#conn').addEventListener('click', () => sheet({
  title: 'Connection',
  body: `<div class="hero"><span class="mark big ${store.open ? 'teal' : 'rose'}">${icon('pulse')}</span><div><div class="t-head">${esc($('#conn').getAttribute('aria-label'))}</div><div class="dim t-small">Last update ${esc(ago(store.at))}</div></div></div>${store.S?.demo ? '<div class="note">Everything here is invented. No button reaches a real device.</div>' : ''}${sourceList()}`,
  foot: isNative ? '<button class="btn line wide" data-setup>Change the Mac or camera settings</button>' : '',
  onMount: (s) => $('[data-setup]', s.el)?.addEventListener('click', () => tellNative({ setup: true })),
}));
const paintEye = () => { const b = $('#eye'); b.innerHTML = icon(hidden ? 'eyeoff' : 'eye'); b.classList.toggle('on', !hidden); b.setAttribute('aria-label', hidden ? 'Show amounts' : 'Hide amounts'); };
$('#eye').addEventListener('click', () => { setHidden(!hidden); paintEye(); });
let sound = localStorage.getItem('desk_sound') !== 'off';
const paintSound = () => { const b = $('#snd'); b.innerHTML = icon(sound ? 'sound' : 'soundoff'); b.classList.toggle('on', sound); b.setAttribute('aria-label', sound ? 'Chime on' : 'Chime off'); };
$('#snd').addEventListener('click', () => { sound = !sound; localStorage.setItem('desk_sound', sound ? 'on' : 'off'); paintSound(); chime(); });
$('#trackpad').innerHTML = icon('trackpad'); $('#trackpad').addEventListener('click', openRemote);
initHidden(true); paintEye(); paintSound();

/* ---------- something new needs you: the screen wakes, the edge glows, a chime. No pop-ups. ---------- */
let known = null, audio = null, lastTouch = Date.now();
function chime() {
  if (!sound) return;
  try {
    audio ||= new AudioContext(); const t = audio.currentTime;
    for (const [f, d] of [[659.25, 0], [880, 0.16]]) { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.1, t + d + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.9); o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + 1); }
  } catch {}
}
function notice(S) {
  const fresh = known && S.attention.filter((a) => !known.has(a.id) && a.severity !== 'info'); known = new Set(S.attention.map((a) => a.id));
  if (!fresh?.length) return;
  wakeUp(); document.body.classList.remove('glow'); void document.body.offsetWidth; document.body.classList.add('glow');
  if (Date.now() - lastTouch > 60_000 && !sheetOpen()) show('now');
  chime();
}
// After a few quiet minutes Desk settles on Now: a bigger clock, fewer words, dimmer late in the evening.
addEventListener('pointerdown', () => { lastTouch = Date.now(); document.body.classList.remove('ambient', 'late'); }, { capture: true, passive: true });
setInterval(() => {
  if (!store.S || sheetOpen() || Date.now() - lastTouch < store.S.display.ambientAfterMinutes * 60_000) return;
  if (cur !== 'now') show('now');
  const m = minutes(); document.body.classList.add('ambient'); document.body.classList.toggle('late', m >= 22 * 60 || m < 7 * 60);
}, 15_000);

let web = null, first = true;
onState((S) => {
  if (S) {
    web ??= S.webv; if (S.webv !== web && !sheetOpen() && !holding) return location.reload(); // a new version on the Mac
    if (first) { first = false; initHidden(S.hideAmounts); paintEye(); }
    buildNav(); notice(S);
  }
  renderAll(); paintConn(); paint(); paintBar(S);
});
setInterval(() => { if (cur === 'now') now.tick(pageEl('now')); paintConn(); }, 5000);
setInterval(() => { if (!holding && !sheetOpen()) renderAll(); }, 60_000);

/* ---------- pairing ---------- */
function showPair() {
  const el = $('#pair'); let code = ''; el.hidden = false;
  el.innerHTML = `<img class="pair-icon" src="/icon-180.png" alt=""><div class="t-title">Pair this device</div><div class="dim">Enter the 6-digit code from your Mac.</div><div class="pins" aria-hidden="true">${'<i></i>'.repeat(6)}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'del'].map((k) => (k === '' ? '<span></span>' : `<button data-k="${k}" aria-label="${k === 'del' ? 'Delete' : k}">${k === 'del' ? icon('back') : k}</button>`)).join('')}</div><div class="err" role="alert"></div>`;
  const dots = $$('.pins i', el), err = $('.err', el), draw = () => dots.forEach((d, i) => d.classList.toggle('f', i < code.length));
  const press = async (k) => {
    if (k === 'del') code = code.slice(0, -1); else if (code.length < 6) code += k; draw(); err.textContent = '';
    if (code.length < 6 || k === 'del') return;
    const r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => null);
    if (r?.ok) { el.hidden = true; removeEventListener('keydown', typed); start(); return; }
    err.textContent = (await r?.json().catch(() => null))?.error || 'Could not reach the Mac.'; code = ''; draw();
    $('.pins', el).classList.add('bad'); setTimeout(() => $('.pins', el)?.classList.remove('bad'), 450);
  };
  const typed = (e) => { if (el.hidden) return; if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') press('del'); };
  el.onclick = (e) => { const k = e.target.closest('button')?.dataset.k; if (k) press(k); }; addEventListener('keydown', typed);
}
function start() { connect(showPair); tellNative({ ready: true }); }
(async () => {
  keepAwake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) { keepAwake(); if (store.S && !store.open) connect(); } });
  const me = await fetch('/api/me').catch(() => null);
  if (me?.status === 401) showPair(); else start();
})();
