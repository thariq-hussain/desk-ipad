// Weather as measured at an airport near you, from aviationweather.gov (free, no key). Only the airport code is sent.
export const humidity = (t, d) => Math.round(100 * Math.exp((17.625 * d) / (243.04 + d)) / Math.exp((17.625 * t) / (243.04 + t)));
export function sky(m) {
  const w = m.wxString || '', c = (m.clouds || []).map((x) => x.cover).concat(m.cover || []);
  const table = [[/TS/, 'Storms', 'rain'], [/SN|PL|GR/, 'Snow', 'cloud'], [/RA|DZ|SH/, 'Rain', 'rain'], [/DU|SA|SS|DS/, 'Dust', 'cloud'], [/FG/, 'Fog', 'cloud'], [/BR|HZ|FU/, 'Hazy', 'cloud']];
  const hit = table.find(([r]) => r.test(w)); if (hit) return hit.slice(1);
  return c.some((x) => /OVC|BKN/.test(x)) ? ['Cloudy', 'cloud'] : c.includes('SCT') ? ['Partly cloudy', 'cloud'] : c.includes('FEW') ? ['Mostly clear', 'sun'] : ['Clear', 'sun'];
}
// The next sunrise or sunset at a place (the standard sunrise equation, good to a couple of minutes).
export function nextSun(lat, lon, now = Date.now()) {
  const rad = Math.PI / 180, day0 = Math.floor(now / 864e5 + 2440587.5 - 2451545 + 0.0008 + lon / 360);
  for (let n = day0 - 1; n < day0 + 3; n++) {
    const noon = n - lon / 360, M = (357.5291 + 0.98560028 * noon) % 360, C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
    const L = (M + C + 282.9372) % 360, mid = 2451545 + noon + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
    const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad)), cos = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
    if (Math.abs(cos) > 1) continue; // polar day or night
    const h = Math.acos(cos) / rad / 360, at = (j) => (j - 2440587.5) * 864e5;
    if (at(mid - h) > now) return { up: false, at: Math.round(at(mid - h)) };
    if (at(mid + h) > now) return { up: true, at: Math.round(at(mid + h)) };
  }
  return null;
}

export default {
  title: 'Weather',
  check: (c) => (/^[A-Z]{4}$/.test(c.airport || '') ? null : 'Set "airport" to a 4-letter code, such as KSFO'),
  async setup({ config, every, source, changed }) {
    let wx = null, place = null;
    every(15 * 60_000, async () => {
      const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${config.airport}&format=json`, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'desk-helper' } });
      const m = r.ok && (await r.json())[0]; if (!m || m.temp == null) return source(false, 'No report from that airport');
      const [text, icon] = sky(m), f = config.units === 'F';
      if (Number.isFinite(m.lat)) place = [m.lat, m.lon];
      wx = { temp: Math.round(f ? m.temp * 1.8 + 32 : m.temp), humidity: m.dewp != null ? humidity(m.temp, m.dewp) : null, text, icon, at: Date.parse(m.reportTime) || Date.now() };
      source(true); changed();
    });
    return { state: () => ({ weather: wx, sun: place && nextSun(...place) }) };
  },
};
