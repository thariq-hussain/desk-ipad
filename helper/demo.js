// Demo mode: an invented home, invented machines and invented work. It answers every request Desk makes from memory.
// It imports nothing that can read this Mac, run a program or reach the network.
const MIN = 60_000;
const wave = (base, swing, n = 60, seed = 1) => Array.from({ length: n }, (_, i) => Math.round(base + swing * Math.sin(i / 7 + seed) + swing * 0.5 * Math.sin(i / 2.3 + seed * 3)));

export default {
  title: 'Demo',
  setup({ changed, sources }) {
    const t0 = Date.now(), at = (min) => t0 + min * MIN;
    sources.demo.ok = true; sources.demo.at = t0; sources.demo.err = null;
    const on = (s, a = {}) => ({ s, t: at(-42), a });
    const dev = (entity, name, icon, st, more = {}) => ({ entity, name, icon, st, can: true, locked: false, ...more });
    const rooms = [
      { name: 'Studio', devices: [
        dev('light.demo_ceiling', 'Ceiling', 'ceiling', on('on', { brightness: 204, color_mode: 'brightness' })), dev('light.demo_easel', 'Easel lamp', 'lamp', on('on', { brightness: 140, color_mode: 'brightness' })),
        dev('light.demo_shelf', 'Shelf glow', 'strip', on('off', { color_mode: 'brightness' })), dev('cover.demo_blind', 'Blind', 'curtain', on('open', { current_position: 60 })),
        dev('fan.demo_fan', 'Fan', 'fan', on('off')), dev('switch.demo_kiln', 'Kiln', 'spark', on('off')), dev('media_player.demo_radio', 'Radio', 'sound', on('playing', { media_title: 'Morning Tides' })), dev('fan.demo_air', 'Air filter', 'air', on('on')),
      ] },
      { name: 'Greenhouse', devices: [dev('light.demo_grow', 'Grow lights', 'leaf', on('on', { brightness: 255, color_mode: 'brightness' })), dev('switch.demo_mist', 'Mist', 'drop', on('off'))] },
      { name: 'Porch', devices: [dev('light.demo_porch', 'Porch light', 'lamp', on('off', { color_mode: 'brightness' })), dev('lock.demo_front', 'Front door', 'door', on('locked'), { can: false, locked: true })] },
    ];
    const scenes = [{ entity: 'scene.demo_bright', name: 'Bright' }, { entity: 'scene.demo_dim', name: 'Dim' }];
    const machine = (id, name, role, icon, v) => ({ id, name, role, icon, state: 'ok', action: `ssh-${id}`, upS: 86400 * v.days, cpu: v.cpu, mem: v.mem, disk: v.disk, temp: v.temp ?? null, tempHigh: 85, net: v.net || null, note: v.note || 'No sensor reported', hist: { cpu: wave(v.cpu, 9, 60, v.days), mem: wave(v.mem, 3, 60, v.days + 1), temp: v.temp ? wave(v.temp, 4, 60, 2) : [] }, facts: v.facts, warn: v.warn || null });
    const machines = [
      { ...machine('mac', 'Mac', 'Runs Desk', 'desktop', { days: 6, cpu: 18, mem: 54, disk: 61, note: 'No heat warnings', facts: [['Memory', '16 GB'], ['Cores', 8], ['Load', '1.44'], ['Free disk', '190 GB']] }), action: 'terminal' },
      machine('harbor', 'Harbor', 'Runs the containers', 'database', { days: 41, cpu: 34, mem: 63, disk: 72, temp: 58, net: [2_400_000, 610_000], facts: [['Memory', '32 GB · 12 GB free'], ['Cores', 12], ['Load', '4.08'], ['Disk', '2.9 TB of 4.0 TB']] }),
      machine('lantern', 'Lantern', 'Backups', 'server', { days: 12, cpu: 6, mem: 38, disk: 93, temp: 44, net: [88_000, 41_000], warn: 'Disk is 93% full', facts: [['Memory', '8 GB · 5 GB free'], ['Cores', 4], ['Load', '0.24'], ['Disk', '1.9 TB of 2.0 TB']] }),
      { ...machine('kite', 'Kite', 'Linux laptop', 'desktop', { days: 0, cpu: 0, mem: 0, disk: 40, facts: [] }), state: 'off', cpu: null, mem: null, upS: null, seen: at(-300), hist: {} },
    ];
    const agents = [
      { id: 'scout', name: 'Scout', role: 'Research', color: '#8fcbe8', working: true, lastAt: at(-1), runs: 9, errors: 0, cost: 0.42 }, { id: 'quill', name: 'Quill', role: 'Writing', color: '#e3b56c', working: false, lastAt: at(-24), runs: 4, errors: 0, cost: 0.31 },
      { id: 'ledger', name: 'Ledger', role: 'Bookkeeping', color: '#9ad08b', working: false, lastAt: at(-95), runs: 2, errors: 1, cost: 0.08 }, { id: 'gauge', name: 'Gauge', role: 'Monitoring', color: '#c9a3e6', working: false, lastAt: at(-6), runs: 48, errors: 0, cost: 0.12 },
    ];
    const runs = [
      { id: 'r1', agent: 'scout', title: 'Compare three glaze suppliers', running: true, at: at(-1), step: 'Reading a price list', said: null, scheduled: false }, { id: 'r2', agent: 'gauge', title: 'Check the backups', running: false, at: at(-6), said: 'Last night finished in 12 minutes.', scheduled: true },
      { id: 'r3', agent: 'quill', title: 'Draft the open studio invitation', running: false, at: at(-24), said: 'Two versions are ready to read.', scheduled: false }, { id: 'r4', agent: 'ledger', title: 'Sort the week\'s receipts', running: false, at: at(-95), said: 'One receipt has no date.', scheduled: false },
    ];
    const claude = [{ id: '00000000-0000-4000-8000-000000000001', title: 'Add a kiln timer to the studio page', folder: '~/studio-site', background: false, busy: false, waiting: true, startedAt: at(-50), since: at(-4), status: 'waiting' }, { id: '00000000-0000-4000-8000-000000000002', title: 'Tidy the photo import script', folder: '~/photo-tools', background: true, busy: true, waiting: false, startedAt: at(-18), since: at(-18), status: 'busy' }];
    const services = [['Photos', 'healthy'], ['Recipes', 'healthy'], ['Music', null], ['Bookmarks', 'healthy'], ['Status page', null], ['Weather log', 'unhealthy'], ['Old wiki', 'stopped']].map(([name, h], i) => ({ name, up: h !== 'stopped', health: h === 'stopped' ? null : h, status: h === 'stopped' ? 'Exited 3 weeks ago' : 'Up 12 days', url: `http://harbor.example:${8001 + i}` }));
    const catalog = [['browser', 'Browser'], ['notes', 'Notes'], ['calendar', 'Calendar'], ['editor', 'Editor'], ['music', 'Music'], ['photos', 'Photos'], ['mail', 'Mail'], ['sketch', 'Sketchbook']].map(([id, name]) => ({ id: `demo.${id}`, name }));
    let apps = catalog.slice(0, 6).map((a) => a.id), sound = { vol: 46, muted: false, device: 'Desk speakers' }, third = false;
    const actions = [
      { id: 'terminal', label: 'Terminal', sub: 'New window', group: 'Terminal', glyph: 'terminal' }, { id: 'ssh-harbor', label: 'Harbor', sub: 'Runs the containers', group: 'Terminal', glyph: 'terminal' }, { id: 'ssh-lantern', label: 'Lantern', sub: 'Backups', group: 'Terminal', glyph: 'terminal' },
      { id: 'vol-down', label: 'Quieter', group: 'Mac', glyph: 'vol-down' }, { id: 'vol-up', label: 'Louder', group: 'Mac', glyph: 'vol-up' }, { id: 'mute', label: 'Mute', group: 'Mac', glyph: 'mute' }, { id: 'display-sleep', label: 'Screens off', sub: 'The Mac keeps running', group: 'Mac', glyph: 'desktop' }, { id: 'mac-sleep', label: 'Sleep', sub: 'The whole Mac, asks twice', group: 'Mac', glyph: 'moon', confirm: true },
    ];
    const key = (id, label, glyph) => ({ id, label, glyph });
    const bar = { front: { name: 'Browser', bundle: 'demo.browser' }, ready: true, controls: [key('b.back', 'Back', 'back'), key('b.reload', 'Reload', 'reload'), key('b.new', 'New tab', 'plus'), key('b.prev', 'Previous tab', 'tableft'), key('b.next', 'Next tab', 'tabright'), key('b.find', 'Find', 'search')], media: { playing: true, app: 'Music', keys: [key('m.prev', 'Previous', 'prev'), key('m.play', 'Play or pause', 'playpause'), key('m.next', 'Next', 'next')] } };
    const names = { 'home-assistant': 'Home Assistant', mac: 'Mac', machines: 'Machines', services: 'Services', feed: 'Feed', 'claude-code': 'Claude Code', weather: 'Weather', calendar: 'Calendar', 'touch-bar': 'Touch bar', trackpad: 'Trackpad', 'third-screen': 'Third screen' };
    const event = (title, from, to, allDay = false) => ({ title, start: at(from), end: at(to), allDay });
    const today = [event('Glaze delivery', -600, 840, true), event('Throwing class', -20, 40), event('Call with the framer', 95, 125), event('Open studio setup', 210, 330)];
    const sun = () => { const h = (n, day = 0) => new Date().setHours(24 * day + Math.floor(n), (n % 1) * 60, 0, 0), now = Date.now(); return now < h(6.7) ? { up: false, at: h(6.7) } : now < h(18.4) ? { up: true, at: h(18.4) } : { up: false, at: h(6.7, 1) }; };
    const find = (id, list, what = 'That') => list.find((x) => x.id === id || x.name === id || x.entity === id) || (() => { throw Object.assign(new Error(`${what} is not in the demo`), { code: 404 }); })();
    setInterval(() => { for (const m of machines) if (m.cpu != null) { m.cpu = Math.max(3, Math.min(92, Math.round(m.cpu + (Math.random() - 0.5) * 6))); m.hist.cpu = [...m.hist.cpu.slice(1), m.cpu]; } changed(); }, 5000).unref();

    return {
      attention: () => [
        { id: 'claude:1', module: 'claude', severity: 'warn', title: 'Claude Code is waiting: Add a kiln timer to the studio page', detail: 'Answer it on the Mac or in the Claude app.', t: at(-4) }, { id: 'd:disk', module: 'machines', severity: 'warn', title: 'Lantern is almost out of space', detail: 'The backup disk is 93% full. At this rate it fills in about 9 days.', t: at(-70) },
        { id: 'd:bill', module: 'bills', severity: 'info', title: 'Studio rent of $640 is due on Friday', detail: 'Paid by transfer last month.', t: at(-180) },
      ],
      machines: () => machines, actions: () => actions,
      state: () => ({
        demoModules: Object.keys(names), demoSources: Object.fromEntries(Object.entries(names).map(([k, name]) => [k, { name, ok: true, at: Date.now() - 8000, err: null }])),
        mac: { name: 'Mac' }, presence: { macIdleS: 12, at: Date.now() }, home: { rooms, scenes }, agents, runs, claude, services, sound, bar, thirdScreen: { on: third },
        apps: apps.map((id) => find(id, catalog)), weather: { temp: 19, humidity: 58, text: 'Partly cloudy', icon: 'cloud', at: Date.now() - 12 * MIN }, sun: sun(),
        today: today.map((e) => ({ ...e, now: !e.allDay && e.start <= Date.now() && e.end > Date.now() })).filter((e) => e.end > Date.now()),
      }),
      routes: {
        'POST /api/home': ({ body: { entity, op, value } }) => {
          if (scenes.some((s) => s.entity === entity)) { for (const d of rooms.flatMap((r) => r.devices)) if (d.entity.startsWith('light.')) { d.st.s = 'on'; d.st.a.brightness = entity.endsWith('dim') ? 60 : 255; } return changed(); }
          const d = find(entity, rooms.flatMap((r) => r.devices)); if (!d.can) throw Object.assign(new Error('That control is not allowed here.'), { code: 403 });
          const cover = entity.startsWith('cover.'), v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
          if (op === 'set') { if (cover) { d.st.a.current_position = v; d.st.s = v ? 'open' : 'closed'; } else { d.st.a.brightness = v * 2.55; d.st.s = v ? 'on' : 'off'; } }
          else if (cover) { d.st.s = d.st.s === 'open' ? 'closed' : 'open'; d.st.a.current_position = d.st.s === 'open' ? 100 : 0; }
          else if (entity.startsWith('media_player.')) d.st.s = d.st.s === 'off' ? 'playing' : 'off';
          else { d.st.s = d.st.s === 'on' ? 'off' : 'on'; if (d.st.s === 'on' && 'color_mode' in d.st.a) d.st.a.brightness ||= 255; }
          d.st.t = Date.now(); changed();
        },
        'POST /api/mac': ({ body }) => { find(body.id, actions); if (body.id === 'mute') sound = { ...sound, muted: !sound.muted }; if (body.id === 'vol-up') sound = { ...sound, vol: Math.min(100, sound.vol + 8) }; if (body.id === 'vol-down') sound = { ...sound, vol: Math.max(0, sound.vol - 8) }; changed(); },
        'GET /api/apps': () => catalog, 'POST /api/apps': ({ body }) => { apps = (body.ids || []).filter((id) => catalog.some((a) => a.id === id)); changed(); }, 'POST /api/apps/open': ({ body }) => { find(body.id, catalog); },
        'POST /api/services/open': ({ body }) => { find(body.name, services); }, 'POST /api/bar': ({ body }) => { if (body.id === 'm.play') bar.media.playing = !bar.media.playing; changed(); },
        'POST /api/input/open': () => ({ sid: 'demo' }), 'POST /api/input/close': () => ({ ok: true }), 'POST /api/input': () => ({ ok: true }),
        'POST /api/third-screen': () => { third = true; changed(); setTimeout(() => { third = false; changed(); }, 6000).unref(); },
        'GET /api/runs/*': ({ tail }) => { const r = find(tail, runs); return { running: r.running, steps: [{ type: 'start', title: 'Started', text: r.title, at: r.at - 3 * MIN }, { type: 'tool', title: 'Searched the notes', text: '4 pages found', at: r.at - 2 * MIN, ms: 840 }, { type: 'tool', title: 'Read a price list', text: 'Cobalt, celadon, iron', at: r.at - MIN, ms: 1900 }, ...(r.running ? [] : [{ type: 'done', title: 'Finished', text: r.said, at: r.at, ms: 41_000 }])] }; },
        'GET /api/claude/*': ({ tail }) => { const c = find(tail, claude); return { messages: [{ who: 'you', at: c.startedAt, text: `${c.title}, please.` }, { who: 'claude', at: c.startedAt + 2 * MIN, text: 'I read the page and the styles. The timer fits under the **firing log**.' }, { who: 'claude', at: c.since, text: c.waiting ? 'Should it ring when the kiln reaches temperature, or when it has cooled?' : 'Working through the `import` step now.' }] }; },
      },
    };
  },
};
