// The touch bar: a strip at the bottom that follows the Mac's front app. Each key sends only an id.
import { $, esc, api, sheet, has } from './core.js';
import { icon } from './icons.js';
const bar = $('#bar'), handle = $('#barhandle');
let lastApp = null, lastSig = '';
const setAway = (v) => { localStorage.setItem('desk_bar_hidden', v ? '1' : '0'); document.body.classList.toggle('bar-hidden', v); };
document.body.classList.toggle('bar-hidden', localStorage.getItem('desk_bar_hidden') === '1');
const keys = (l) => l.map((c) => `<button class="key" data-k="${esc(c.id)}" aria-label="${esc(c.label)}">${icon(c.glyph, 's')}<span>${esc(c.label)}</span></button>`).join('');
export const appImg = (id, name) => `<span class="logo" data-mono="${esc((name || id).slice(0, 2))}"><img src="/api/appicon/${encodeURIComponent(id)}" alt=""></span>`;
// An app without a picture gets its first two letters.
document.addEventListener('error', (e) => { const l = e.target.closest?.('.logo[data-mono]'); if (l) l.innerHTML = `<span class="mono-mark">${esc(l.dataset.mono)}</span>`; }, true);

export function paintBar(S) {
  const b = S?.bar, app = b?.controls.length ? b.front : null, on = !!(app || b?.media);
  document.body.classList.toggle('has-bar', on); bar.hidden = !on; if (!on) { lastSig = ''; return; }
  const snd = has('mac') ? S.sound : null, sig = JSON.stringify([app, b.media?.playing, b.media?.app, b.ready, snd]); if (sig === lastSig) return; lastSig = sig;
  const swap = app?.bundle !== lastApp ? 'swap' : ''; lastApp = app?.bundle;
  const mac = (id, label) => `<button class="key" data-mac="${id}" aria-label="${label}">${icon(id, 's')}</button>`;
  bar.innerHTML = `${app ? `<div class="who">${appImg(app.bundle, app.name)}<span class="clip">${esc(app.name)}</span></div>` : ''}
    <div class="keys ${swap}">${!app ? '' : b.ready ? keys(b.controls) : `<button class="key ask" data-setup>${icon('lock', 's')}<span>${b.ready === false ? 'Needs your OK on the Mac' : 'Desk Keys is not running'}</span></button>`}</div>
    ${b.media ? `<div class="media"><span class="np">${icon(b.media.playing ? 'sound' : 'playpause', 's')}<span class="clip">${esc(b.media.app || 'Sound')}${b.media.playing ? '' : ' · paused'}</span></span>${b.ready ? keys(b.media.keys) : ''}${snd?.vol != null ? `${mac('vol-down', 'Quieter')}<span class="lvl"><i style="width:${snd.muted ? 0 : snd.vol}%"></i></span>${mac('vol-up', 'Louder')}` : ''}</div>` : ''}`;
}
function setup() {
  sheet({
    title: 'Set up the touch bar',
    body: `<div class="hero"><span class="mark big teal">${icon('keyboard')}</span><div><div class="t-head">One switch on the Mac</div><div class="dim">macOS asks before any app presses keys for you. This one is called <b>Desk Keys</b>.</div></div></div>
      <div class="list flush"><div class="item plain"><span class="mark">1</span><span class="main"><b>Build it</b><span class="t-small dim">On the Mac, in the Desk folder: <span class="mono">scripts/build-keys.sh</span></span></span></div>
      <div class="item plain"><span class="mark">2</span><span class="main"><b>Allow it</b><span class="t-small dim">System Settings > Privacy & Security > Accessibility. Newer versions of macOS may use another name for this pane.</span></span></div></div>
      <div class="note">It presses only the keys listed in <span class="mono">mac/bar.json</span>. Swipe the bar down to hide it, and up from the bottom edge to bring it back.</div>`,
    foot: '<button class="btn go wide" data-ask>Show the question on the Mac</button>',
    onMount: (s) => $('[data-ask]', s.el).addEventListener('click', async (e) => { const b = e.target; b.disabled = true; try { await api('/api/bar', { id: 'ask' }); b.textContent = 'Now look at the Mac'; } catch (err) { b.textContent = err.message; b.disabled = false; } }),
  });
}
export function bindBar() {
  let d = null, swallow = false;
  bar.addEventListener('pointerdown', (e) => { d = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; });
  bar.addEventListener('pointermove', (e) => {
    if (d?.id !== e.pointerId) return; const dy = e.clientY - d.y;
    if (!d.moved && dy > 10 && dy > Math.abs(e.clientX - d.x)) { d.moved = true; bar.classList.add('dragging'); bar.setPointerCapture(e.pointerId); }
    if (d.moved) bar.style.transform = `translateY(${Math.max(0, dy)}px)`;
  });
  const end = (e) => { if (d?.id !== e.pointerId) return; if (d.moved) { swallow = true; setTimeout(() => { swallow = false; }, 50); if (e.clientY - d.y > 36) setAway(true); } d = null; bar.classList.remove('dragging'); bar.style.transform = ''; };
  bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
  let up = null; handle.addEventListener('pointerdown', (e) => { up = e.clientY; handle.setPointerCapture(e.pointerId); }); handle.addEventListener('pointerup', (e) => { if (up != null && up - e.clientY > -8) setAway(false); up = null; }); handle.addEventListener('click', () => setAway(false));
  bar.addEventListener('click', async (e) => {
    if (swallow) return; if (e.target.closest('[data-setup]')) return setup();
    const k = e.target.closest('[data-k], [data-mac]'); if (!k) return;
    try { await (k.dataset.k ? api('/api/bar', { id: k.dataset.k }) : api('/api/mac', { id: k.dataset.mac })); k.classList.add('ok'); } catch { k.classList.add('bad'); }
    setTimeout(() => k.classList.remove('ok', 'bad'), 600);
  });
}
