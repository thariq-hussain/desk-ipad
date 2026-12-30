// Pairing: a 6-digit code read from the Mac, then a long random session cookie. Only hashes are stored.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const YEAR = 365 * 864e5;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function pairing({ data, name = 'desk', fixedCode = null, log = () => {} }) {
  const file = path.join(data, 'auth.json'), codeFile = path.join(data, 'pairing-code.txt');
  let auth = null;
  if (!fixedCode) { try { auth = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {} }
  const save = () => { if (!fixedCode) fs.writeFileSync(file, JSON.stringify(auth), { mode: 0o600 }); };
  if (!auth) {
    const code = fixedCode || String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const salt = crypto.randomBytes(16).toString('hex');
    auth = { salt, codeHash: sha(salt + code), sessions: {} };
    if (!fixedCode) fs.writeFileSync(codeFile, code + '\n', { mode: 0o600 });
    save();
  }
  const tries = new Map(); let wrong = []; // 5 tries a minute from one address, 20 wrong codes an hour from everywhere
  const cookie = (req) => (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
  return {
    codeFile,
    session(req) {
      const c = cookie(req); if (!c) return null;
      const s = auth.sessions[sha(c)];
      return s && Date.now() - s.created < YEAR ? s : null;
    },
    pair(ip, code, agent) {
      const now = Date.now(), mine = (tries.get(ip) || []).filter((t) => now - t < 60_000);
      wrong = wrong.filter((t) => now - t < 3_600_000);
      if (wrong.length >= 20) return { status: 429, error: 'Too many wrong codes. Wait an hour, or restart the helper.' };
      if (mine.length >= 5) return { status: 429, error: 'Too many tries. Wait a minute.' };
      tries.set(ip, [...mine, now]);
      if (!same(sha(auth.salt + String(code || '')), auth.codeHash)) { wrong.push(now); return { status: 401, error: 'That code did not match.' }; }
      const token = crypto.randomBytes(32).toString('base64url');
      for (const [k, s] of Object.entries(auth.sessions)) if (now - s.created > YEAR) delete auth.sessions[k];
      auth.sessions[sha(token)] = { created: now, agent: String(agent || '').slice(0, 120) };
      save(); log('paired a device');
      return { status: 200, cookie: `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000` };
    },
  };
}
