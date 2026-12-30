// A trackpad and keyboard for the Mac, for when its own are out of reach.
// Opens from the top bar over any page; input is sent only while the panel is open, through a session the helper
// checks, and nothing typed is kept anywhere.
import { esc, macName } from './core.js';
import { icon } from './icons.js';

let sid = null, panel = null, queue = [], mods = new Set(), timer = null;
const H = { 'Content-Type': 'application/json', 'X-Desk': 'input' };
const post = (path, body) => fetch(path, { method: 'POST', headers: H, body: JSON.stringify(body) });

function send(ev) {
  // moves and scrolls are merged; everything goes out at most every 20 ms
  const last = queue[queue.length - 1];
  if (ev.m && last?.m) { last.m[0] += ev.m[0]; last.m[1] += ev.m[1]; }
  else if (ev.s && last?.s) { last.s[0] += ev.s[0]; last.s[1] += ev.s[1]; }
  else queue.push(ev);
  if (!timer) timer = setTimeout(flush, 20);
}
async function flush() {
  timer = null; if (!sid || !queue.length) return;
  const ev = queue.map((e) => (e.m ? { m: [Math.round(e.m[0]), Math.round(e.m[1])] } : e.s ? { s: [Math.round(e.s[0]), Math.round(e.s[1])] } : e)).filter((e) => !(e.m && !e.m[0] && !e.m[1]));
  queue = [];
  if (!ev.length) return;
  const r = await post('/api/input', { sid, ev }).catch(() => null);
  if (!r || !r.ok) status(r ? 'The Mac stopped listening: close and open again' : 'Not reaching the Mac', true);
}
const status = (t, bad) => { const s = panel?.querySelector('[data-st]'); if (s) { s.textContent = t; s.classList.toggle('rose', !!bad); } };
const takeMods = () => { const m = [...mods]; mods.clear(); panel?.querySelectorAll('[data-mod]').forEach((b) => b.classList.remove('lit')); return m; };

export async function openRemote() {
  if (panel) return;
  panel = document.createElement('section');
  panel.id = 'remote';
  panel.innerHTML = `<header class="rh" data-grab><span class="grip"></span><div class="rt"><b>${esc(macName().replace(/^the /, ''))}</b><span class="t-small dim" data-st>Connecting</span></div><button class="iconbtn" data-close aria-label="Close">${icon('close')}</button></header>
    <div class="rb">
      <div class="pad" data-pad><span class="hint">One finger moves. Tap to click, tap twice to double-click. Two fingers scroll, two-finger tap right-clicks. Touch and hold, then move, to drag.</span></div>
      <div class="keys">
        <div class="row">${['cmd', 'opt', 'ctrl', 'shift'].map((m) => `<button class="k mod" data-mod="${m}">${{ cmd: 'Command', opt: 'Option', ctrl: 'Control', shift: 'Shift' }[m]}</button>`).join('')}</div>
        <div class="row">${[['escape', 'Esc'], ['tab', 'Tab'], ['delete', 'Delete'], ['return', 'Return']].map(([k, l]) => `<button class="k" data-key="${k}">${l}</button>`).join('')}</div>
        <div class="arrows"><button class="k" data-key="up">${icon('up', 's')}</button><button class="k" data-key="left">${icon('tableft', 's')}</button><button class="k" data-key="down">${icon('down', 's')}</button><button class="k" data-key="right">${icon('tabright', 's')}</button></div>
        <button class="btn go wide" data-kb>${icon('keyboard', 's')} Keyboard</button>
        <input class="kbin" data-kbin autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Type on the Mac">
      </div>
    </div>`;
  document.body.append(panel);
  requestAnimationFrame(() => panel.classList.add('in'));
  bindPanel();
  try {
    const r = await post('/api/input/open', {}); const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'The Mac said no');
    sid = j.sid; status('Live: what you do here happens on the Mac');
  } catch (e) { status(e.message, true); }
}
export function closeRemote() {
  if (!panel) return;
  if (sid) post('/api/input/close', { sid }).catch(() => {}); // the Mac releases anything still held down
  sid = null; queue = []; mods.clear();
  const p = panel; panel = null; p.classList.remove('in'); setTimeout(() => p.remove(), 400);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) closeRemote(); });

function bindPanel() {
  panel.querySelector('[data-close]').addEventListener('click', closeRemote);
  // swipe the header down to close
  const grab = panel.querySelector('[data-grab]'); let g = null;
  grab.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; g = { y: e.clientY }; grab.setPointerCapture(e.pointerId); panel.classList.add('dragging'); });
  grab.addEventListener('pointermove', (e) => { if (g) panel.style.transform = `translateY(${Math.max(0, e.clientY - g.y)}px)`; });
  grab.addEventListener('pointerup', (e) => { if (!g) return; const dy = e.clientY - g.y; g = null; panel.classList.remove('dragging'); panel.style.transform = ''; if (dy > 70) closeRemote(); });

  // trackpad
  const pad = panel.querySelector('[data-pad]');
  let t = null; // gesture state
  let lastTap = 0;
  const pts = (e) => [...e.touches].map((x) => ({ x: x.clientX, y: x.clientY }));
  pad.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const p = pts(e), now = performance.now();
    if (!t) t = { n: p.length, start: now, sx: p[0].x, sy: p[0].y, moved: 0, last: p, lastT: now, drag: false, hold: null, max: p.length };
    else { t.n = p.length; t.max = Math.max(t.max, p.length); t.last = p; }
    clearTimeout(t.hold);
    if (p.length === 1 && t.max === 1) t.hold = setTimeout(() => { if (t && t.moved < 6) { t.drag = true; send({ d: 'down' }); pad.classList.add('drag'); navigator.vibrate?.(10); } }, 420);
  }, { passive: false });
  pad.addEventListener('touchmove', (e) => {
    e.preventDefault(); if (!t) return;
    const p = pts(e), now = performance.now(), dt = Math.max(1, now - t.lastT);
    const dx = p[0].x - t.last[0].x, dy = p[0].y - t.last[0].y;
    t.moved += Math.hypot(dx, dy);
    if (t.moved > 6) clearTimeout(t.hold);
    if (p.length >= 2) send({ s: [dx * 1.6, dy * 1.6] }); // natural scrolling, like the Mac's own trackpad
    else { const v = Math.hypot(dx, dy) / dt, gain = 1.4 + Math.min(3.2, v * 2.2); send({ m: [dx * gain, dy * gain] }); }
    t.last = p; t.lastT = now;
  }, { passive: false });
  const end = (e) => {
    e.preventDefault(); if (!t) return;
    if (e.touches.length) { t.n = e.touches.length; t.last = pts(e); return; }
    clearTimeout(t.hold);
    const quick = performance.now() - t.start < 250 && t.moved < 8;
    if (t.drag) { send({ d: 'up' }); pad.classList.remove('drag'); }
    else if (quick && t.max >= 2) send({ c: 'right' });
    else if (quick) { const now = performance.now(); send({ c: now - lastTap < 320 ? 'double' : 'left' }); lastTap = now; }
    t = null;
  };
  pad.addEventListener('touchend', end, { passive: false });
  pad.addEventListener('touchcancel', end, { passive: false });

  // keys
  panel.querySelector('.keys').addEventListener('click', (e) => {
    const m = e.target.closest('[data-mod]'); if (m) { const k = m.dataset.mod; mods.has(k) ? mods.delete(k) : mods.add(k); m.classList.toggle('lit', mods.has(k)); return; }
    const k = e.target.closest('[data-key]'); if (k) { send({ k: k.dataset.key, mods: takeMods() }); return; }
    if (e.target.closest('[data-kb]')) panel.querySelector('[data-kbin]').focus();
  });
  // the on-screen keyboard: letters go out as typed; with a modifier held they become a shortcut
  const kb = panel.querySelector('[data-kbin]');
  kb.addEventListener('beforeinput', (e) => {
    e.preventDefault();
    if (e.inputType === 'insertText' || e.inputType === 'insertReplacementText') {
      const text = e.data || '';
      if (mods.size && text.length === 1) send({ k: text.toLowerCase(), mods: takeMods() });
      else if (text) send({ t: text });
    } else if (e.inputType === 'deleteContentBackward') send({ k: 'delete', mods: takeMods() });
    else if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') send({ k: 'return', mods: takeMods() });
  });
}
