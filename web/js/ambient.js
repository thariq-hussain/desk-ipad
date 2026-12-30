// Being on all day: slow motes behind everything, black when nobody is there, a night clock, and a little drift
// against burn-in. The timings come from config/desk.json.
import { $, time, minutes, store, api, tellNative } from './core.js';
const tellHelper = (kind, on) => api('/api/event', { kind, on }).catch(() => {});
const display = () => store.S?.display || { blackAfterMinutes: 5, dimAfterMinutes: 15, night: false };

export const field = (() => {
  const c = $('#field'), x = c.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 1.5), f = { paused: matchMedia('(prefers-reduced-motion: reduce)').matches, push(v) { wind += Math.max(-4, Math.min(4, v)) * 0.6; } };
  let W = 0, H = 0, wind = 0, last = 0; const still = f.paused;
  const size = () => { W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0); }; size(); addEventListener('resize', size);
  const motes = Array.from({ length: 30 }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.06, vy: -Math.random() * 0.05 - 0.01, r: Math.random() * 1.3 + 0.4, a: Math.random() * 0.22 + 0.05, ph: Math.random() * 6.28 }));
  const tick = (t) => {
    requestAnimationFrame(tick); if (f.paused || still || document.hidden || document.body.classList.contains('saving') || t - last < 40) return; // about 25 a second keeps the device cool
    last = t; wind *= 0.95; x.clearRect(0, 0, W, H);
    for (const p of motes) {
      p.x += p.vx + wind * (0.3 + p.r * 0.3); p.y += p.vy; if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10;
      x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.284); x.fillStyle = `rgba(60,199,179,${(p.a * (0.75 + 0.25 * Math.sin(t / 1800 + p.ph))).toFixed(3)})`; x.fill();
    }
  };
  requestAnimationFrame(tick); return f;
})();

let lastTouch = Date.now(), nightWoke = 0, cam = { here: null, at: 0, status: null }, wasAway = null, wasNight = null;
// Called by the native app.
window.deskPresence = (v) => { cam = { ...cam, here: !!v, at: Date.now() }; tellHelper('camera', !!v); if (v) lastTouch = Math.max(lastTouch, Date.now() - 1000); paint(); };
window.deskCamera = (status) => { cam.status = status; if (status === 'granted' || status === 'denied') tellHelper('camera-access', status === 'granted'); };
window.deskPower = (saving) => document.body.classList.toggle('saving', !!saving);
export const cameraText = () => (!window.webkit?.messageHandlers?.desk ? 'Only in the native app' : cam.status === 'off' ? 'Off. Switch it on under Connection' : cam.status === 'denied' ? 'Not allowed: Settings > Desk > Camera' : cam.here == null ? 'On, nobody seen yet' : cam.here ? 'Sees someone' : `Nobody since ${time(cam.at)}`);

export const wakeUp = () => { lastTouch = nightWoke = Date.now(); $('#app').classList.remove('dimmed'); paint(); };
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, wakeUp, { passive: true, capture: true });
function someone() {
  if (!store.S || Date.now() - lastTouch < display().blackAfterMinutes * 60_000) return true;
  if (cam.here && Date.now() - cam.at < 120_000) return true;
  const p = store.S.presence; return !!p && Date.now() - p.at < 60_000 && p.macIdleS < 120;
}
const mins = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
function isNight() { const n = display().night; if (!n) return false; const t = minutes(), a = mins(n.from), b = mins(n.to); return a > b ? t >= a || t < b : t >= a && t < b; }
export function paint() {
  const away = !someone(), night = isNight() && Date.now() - lastTouch > 120_000 && Date.now() - nightWoke > 120_000, n = $('#night');
  $('#away').hidden = !away;
  if (away !== wasAway) { if (wasAway !== null) tellHelper('away', away); wasAway = away; tellNative({ away }); if (!away) $('#app').classList.remove('dimmed'); }
  n.hidden = !night;
  if (night) { $('.n-clock', n).textContent = time(Date.now()); const c = store.S?.attention?.length || 0; $('.n-sub', n).textContent = c ? `${c} thing${c > 1 ? 's' : ''} need${c > 1 ? '' : 's'} you` : ''; }
  if (night !== wasNight) { if (wasNight !== null) tellHelper('night', night); wasNight = night; }
  field.paused = away || night;
}
setInterval(paint, 5000);
setInterval(() => { $('#app').style.translate = `${(Math.random() * 6 - 3).toFixed(1)}px ${(Math.random() * 4 - 2).toFixed(1)}px`; $('#night').style.translate = `${Math.round(Math.random() * 40 - 20)}px ${Math.round(Math.random() * 30 - 15)}px`; if (Date.now() - lastTouch > display().dimAfterMinutes * 60_000) $('#app').classList.add('dimmed'); }, 60_000);
let lock = null;
export async function keepAwake() { try { if (!lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch {} } // https and localhost only
