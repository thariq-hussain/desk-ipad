// Today's calendar from private calendar links (.ics), read only. The links are secrets, so they live in config/secrets.env.
import { parseIcs, occurrences, dayBounds } from '../lib/ics.js';
import { webUrl } from '../lib/guard.js';

export default {
  title: 'Calendar',
  check: (c, secret) => (secret('CALENDAR_ICS_URLS') ? null : 'CALENDAR_ICS_URLS is missing from config/secrets.env'),
  async setup({ config, secret, desk, every, source, changed }) {
    const urls = secret('CALENDAR_ICS_URLS').split(/[\s,]+/).filter(Boolean).map((u) => u.replace(/^webcal:/, 'https:')).filter(webUrl);
    const files = new Map();
    every(Math.max(5, Number(config.refreshMinutes) || 10) * 60_000, async () => {
      let failed = 0;
      await Promise.all(urls.map(async (u) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(); files.set(u, parseIcs(await r.text(), desk.timeZone)); } catch { failed++; } }));
      source(!failed && !!urls.length, urls.length ? `${failed} of ${urls.length} calendars did not answer` : 'No usable calendar links'); changed();
    });
    let cache = { at: 0, today: null };
    const today = () => {
      const now = Date.now(); if (!files.size) return null;
      if (now - cache.at > 20_000) {
        const [from, to] = dayBounds(now, desk.timeZone), seen = new Set();
        cache = { at: now, today: occurrences([...files.values()].flat(), from, to).filter((e) => e.allDay || e.end > now).filter((e) => { const k = `${e.title}|${e.start}`; return !seen.has(k) && seen.add(k); }).map((e) => ({ ...e, title: e.title.slice(0, 120), now: !e.allDay && e.start <= now })) };
      }
      return cache.today;
    };
    return { state: () => ({ today: today() }) };
  },
};
