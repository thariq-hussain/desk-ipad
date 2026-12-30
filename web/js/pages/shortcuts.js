// SHORTCUTS: a terminal, an app, a Mac control, or a page of something you host. Mac actions come only from the fixed
// list on the Mac. Services open and show status; nothing here starts, stops or changes one.
import { $, esc, store, has, api, sheet, openPage, runButton, confirmed, macName } from '../core.js';
import { icon } from '../icons.js';
import { appImg } from '../bar.js';

const nice = (s) => s.title || s.name.replace(/[-_]+/g, ' ').replace(/\b\w/, (c) => c.toUpperCase());
const health = (s) => (!s.up ? ['', 'Stopped'] : s.health === 'unhealthy' ? ['err', 'Unhealthy'] : s.status === 'Link' ? ['', 'Link'] : ['ok', s.health === 'healthy' ? 'Healthy' : 'Running']);
const soundLine = (s) => (!s ? '' : s.vol == null ? `${esc(s.device || 'This output')} has no volume control` : `${icon(s.muted ? 'mute' : 'sound', 's')} ${s.muted ? 'Muted' : `${s.vol}%`}${s.device ? ` · ${esc(s.device)}` : ''}`);
const control = (a) => `<button class="tile press ctrl" data-a="${esc(a.id)}"><span class="mark ${a.confirm ? 'amber' : 'teal'}">${icon(a.glyph || 'bolt')}</span><span class="tx"><b class="lb">${esc(a.label)}</b>${a.sub ? `<span class="t-small dim">${esc(a.sub)}</span>` : ''}</span></button>`;

export function render(el, S) {
  const groups = [...new Set(S.actions.map((a) => a.group || 'Mac'))], sv = S.services || [];
  el.innerHTML = `<div class="ph"><div class="ttl"><h1 class="t-title">Shortcuts</h1><div class="sub">Everything here happens on ${esc(macName())}</div></div></div>
    ${has('mac') ? `<section class="block"><div class="sec">Apps <span class="end"><button class="btn quiet sm" data-edit>Edit</button></span></div>${S.apps?.length ? `<div class="apps stagger">${S.apps.map((a) => `<button class="tile press app" data-app="${esc(a.id)}">${appImg(a.id, a.name)}<span class="lb clip">${esc(a.name)}</span></button>`).join('')}</div>` : '<div class="list"><div class="empty">No apps chosen yet</div></div>'}</section>` : ''}
    ${groups.map((g) => `<section class="block"><div class="sec">${esc(g)}${g === 'Mac' ? `<span class="end">${soundLine(S.sound)}</span>` : ''}</div><div class="ctrls stagger">${S.actions.filter((a) => (a.group || 'Mac') === g).map(control).join('')}</div></section>`).join('')}
    ${has('third-screen') ? `<section class="block"><div class="tile third"><span class="mark big ${S.thirdScreen?.on ? 'teal' : ''}">${icon('screens')}</span><div><div class="t-head">${S.thirdScreen?.on ? 'This iPad is the third screen now' : 'Use this iPad as a third screen'}</div><p class="dim t-small">An extra display for the Mac, with Apple's Sidecar. iPad only, on the same Apple ID as the Mac.</p></div><button class="btn go" data-third ${S.thirdScreen?.on ? 'disabled' : ''}><span class="lb">${S.thirdScreen?.on ? 'On now' : 'Start'}</span></button></div></section>` : ''}
    ${has('services') ? `<section><div class="sec">Services <span class="end">${sv.filter((s) => s.up).length} running</span></div><div class="svcs stagger">${sv.map((s) => { const [d, t] = health(s); return `<button class="tile press svc ${s.up ? '' : 'stopped'}" data-s="${esc(s.name)}"><span class="logo sm"><span class="mono-mark">${esc(nice(s).slice(0, 2))}</span></span><span class="tx"><b class="clip">${esc(nice(s))}</b><span class="state t-small"><i class="dot ${d}"></i>${t}</span></span></button>`; }).join('') || '<div class="empty">Nothing found yet</div>'}</div></section>` : ''}`;
}
function openService(name) {
  const s = store.S.services.find((x) => x.name === name); if (!s) return; const [d, t] = health(s);
  sheet({
    title: nice(s), body: `<div class="hero"><span class="logo"><span class="mono-mark">${esc(nice(s).slice(0, 2))}</span></span><div><div class="t-head">${esc(nice(s))}</div><div class="state"><i class="dot ${d}"></i>${t}</div></div></div><div class="facts"><div><small>Status</small><b>${esc(s.status)}</b></div><div><small>Address</small><b class="addr">${esc(s.url)}</b></div></div>`,
    foot: s.up ? '<button class="btn line" data-here>Open here</button><button class="btn go" data-mac><span class="lb">Open on the Mac</span></button>' : '',
    onMount: (sh) => sh.foot?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.here !== undefined) openPage(s.url); else runButton(b, () => api('/api/services/open', { name }), 'Opened'); }),
  });
}
function editApps() {
  let all = [], mine = (store.S.apps || []).map((a) => a.id), q = '';
  sheet({
    title: 'Apps', body: '<div data-mine></div><input class="find" placeholder="Find an app" aria-label="Find an app" autocomplete="off" autocorrect="off" spellcheck="false"><div class="apps pick" data-rest><div class="loading">Reading</div></div>',
    onMount: async (s) => {
      const name = (id) => all.find((a) => a.id === id)?.name || id;
      const draw = () => {
        $('[data-mine]', s.body).innerHTML = mine.length ? `<div class="list flush">${mine.map((id, i) => `<div class="item plain">${appImg(id, name(id))}<span class="main"><b class="clip">${esc(name(id))}</b></span><span class="side row"><button class="iconbtn" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>${icon('up', 's')}</button><button class="iconbtn" data-rm="${i}" aria-label="Remove">${icon('close', 's')}</button></span></div>`).join('')}</div>` : '<div class="note">Tap an app below to add it.</div>';
        $('[data-rest]', s.body).innerHTML = all.filter((a) => !mine.includes(a.id) && a.name.toLowerCase().includes(q)).map((a) => `<button class="tile press app" data-add="${esc(a.id)}">${appImg(a.id, a.name)}<span class="lb clip">${esc(a.name)}</span></button>`).join('') || '<div class="note">Nothing else found.</div>';
      };
      $('.find', s.body).addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
      s.body.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return; const { add, rm, up } = b.dataset;
        if (add) mine.push(add); else if (rm) mine.splice(+rm, 1); else if (up) mine.splice(+up - 1, 0, ...mine.splice(+up, 1)); else return;
        draw(); api('/api/apps', { ids: mine }).catch(() => {});
      });
      all = await api('/api/apps').catch(() => []); draw();
    },
  });
}
export function bind(el) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const { a, app, s } = b.dataset;
    if (b.dataset.edit !== undefined) return editApps(); if (s) return openService(s); if (app) return runButton(b, () => api('/api/apps/open', { id: app }));
    if (b.dataset.third !== undefined) return runButton(b, () => api('/api/third-screen', {}), 'Starting');
    if (a) { const act = store.S.actions.find((x) => x.id === a); if (act && (!act.confirm || confirmed(b))) runButton(b, () => api('/api/mac', { id: a })); }
  });
}
