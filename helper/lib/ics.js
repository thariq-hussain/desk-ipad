// A small calendar file reader: single events and the common repeats (daily, weekly, monthly by date, yearly, with
// INTERVAL, COUNT, UNTIL, BYDAY for weekly, EXDATE and moved occurrences). Rarer rules show their first date only.
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const unescape = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

const fmt = new Map();
function wall(ms, tz) { // the clock on the wall in a time zone, as if it were UTC
  if (!fmt.has(tz)) fmt.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const p = Object.fromEntries(fmt.get(tz).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
export function toInstant(w, tz) { let t = w - (wall(w, tz) - w); t = w - (wall(t, tz) - t); return t; }

const valid = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return null; } };
// -> { w: wall time as UTC, tz, date: true for a whole day }
function when(value, params, home) {
  const m = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/); if (!m) return null;
  return { w: Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)), tz: m[7] ? 'UTC' : valid(params.TZID?.replace(/^"|"$/g, '')) || home, date: !m[4] };
}
const at = (d, w = d.w) => toInstant(w, d.tz);
const span = (v) => { const m = v.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/); return m ? ((+(m[1] || 0) * 7 + +(m[2] || 0)) * 86400 + +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0)) * 1000 : 0; };

export function parseIcs(text, home) {
  const out = []; let e = null, depth = 0;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const m = line.match(/^([A-Z-]+)((?:;[^:;=]+=(?:"[^"]*"|[^:;]*))*):(.*)$/i); if (!m) continue;
    const key = m[1].toUpperCase(), v = m[3], params = Object.fromEntries([...m[2].matchAll(/;([^=]+)=("[^"]*"|[^;]*)/g)].map((x) => [x[1].toUpperCase(), x[2]]));
    if (key === 'BEGIN') { if (v === 'VEVENT') { e = { ex: [] }; depth = 0; } else if (e) depth++; continue; }
    if (key === 'END') { if (v === 'VEVENT') { if (e?.start) out.push(e); e = null; } else if (e) depth--; continue; }
    if (!e || depth) continue; // an alarm inside an event has its own fields
    if (key === 'SUMMARY') e.title = unescape(v);
    else if (key === 'UID') e.uid = v;
    else if (key === 'DTSTART') e.start = when(v, params, home);
    else if (key === 'DTEND') e.end = when(v, params, home);
    else if (key === 'DURATION') e.length = span(v);
    else if (key === 'STATUS') e.gone = v === 'CANCELLED';
    else if (key === 'RRULE') e.rule = Object.fromEntries(v.split(';').map((x) => x.split('=')));
    else if (key === 'RECURRENCE-ID') e.moved = when(v, params, home);
    else if (key === 'EXDATE') e.ex.push(...v.split(',').map((x) => when(x, params, home)).filter(Boolean));
  }
  return out;
}

function* starts(e) { // wall times of each occurrence, in order
  const { w } = e.start, r = e.rule; yield w; if (!r) return;
  const step = Math.max(1, Number(r.INTERVAL) || 1), d = new Date(w); let n = 1;
  if (r.FREQ === 'WEEKLY') {
    const days = (r.BYDAY ? r.BYDAY.split(',') : [DAYS[d.getUTCDay()]]).map((x) => (DAYS.indexOf(x) + 6) % 7).sort((a, b) => a - b), monday = w - ((d.getUTCDay() + 6) % 7) * 864e5;
    for (let k = 0; k < 5000; k += step) for (const day of days) { const t = monday + (k * 7 + day) * 864e5; if (t > w) yield t; }
  } else if (r.FREQ === 'DAILY' && !r.BYDAY) for (; n < 20_000; n++) yield w + n * step * 864e5;
  else if ((r.FREQ === 'MONTHLY' && !r.BYDAY && !/,|-/.test(r.BYMONTHDAY || '')) || (r.FREQ === 'YEARLY' && !r.BYDAY)) {
    const months = r.FREQ === 'YEARLY' ? 12 * step : step;
    for (; n < 2000; n++) { const t = new Date(w); t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() + n * months); const month = t.getUTCMonth(); t.setUTCDate(d.getUTCDate()); if (t.getUTCMonth() === month) yield +t; }
  }
}
// Everything that overlaps [from, to), with repeats filled in.
export function occurrences(events, from, to) {
  const moved = new Set(events.filter((e) => e.moved).map((e) => `${e.uid}|${at(e.moved)}`)), out = [];
  for (const e of events) {
    if (e.gone) continue;
    const length = e.end ? Math.max(0, e.end.w - e.start.w + (e.end.tz === e.start.tz ? 0 : at(e.end) - at(e.start) - (e.end.w - e.start.w))) : e.length || (e.start.date ? 864e5 : 0);
    const skip = new Set(e.ex.map((x) => at(x))), until = e.rule?.UNTIL && when(e.rule.UNTIL, {}, e.start.tz), last = until ? at(until) + (until.date ? 864e5 - 1 : 0) : Infinity, max = Number(e.rule?.COUNT) || Infinity;
    let n = 0;
    for (const w of starts(e)) {
      const start = at(e.start, w); if (++n > max || start > last || start >= to) break;
      const end = e.start.date ? at(e.start, w + length) : start + length;
      if ((end > from || start >= from) && !skip.has(start) && (e.moved || !moved.has(`${e.uid}|${start}`))) out.push({ title: e.title || 'Busy', start, end, allDay: e.start.date });
    }
  }
  return out.sort((a, b) => b.allDay - a.allDay || a.start - b.start);
}
export function dayBounds(now, tz) { const w = Math.floor(wall(now, tz) / 864e5) * 864e5; return [toInstant(w, tz), toInstant(w + 864e5, tz)]; }
