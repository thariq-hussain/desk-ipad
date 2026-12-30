// npm run check   looks for things that should not be shared: your own settings, tokens, addresses, long dashes.
// Your words to look for go one per line in config/private-words.txt, which git ignores. Finds are shown by file and
// line, never by value.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../helper/lib/config.js';
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', maxBuffer: 1e8 });
const files = git('ls-files', '-co', '--exclude-standard').split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
const words = (() => { try { return fs.readFileSync(process.env.DESK_PRIVATE_WORDS || path.join(ROOT, 'config', 'private-words.txt'), 'utf8').split('\n').map((w) => w.trim()).filter((w) => w.length > 2); } catch { return []; } })();
const RULES = [
  ['a private address', /\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/],
  ['an email address', /[\w.+-]+@(?!example\.|workbench\.local)[\w-]+\.[a-z]{2,}\b/i],
  ['a token', /\b(?:gh[pousr]_\w{20,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}|AKIA[0-9A-Z]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['a home folder', /\/Users\/(?!you\b)[\w.-]+/],
  ['a signing team', /DEVELOPMENT_TEAM\s*=\s*"?[0-9A-Z]{10}/],
  ['a long dash', /[\u2013\u2014]/],
  ...words.map((w) => ['one of your private words', new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')]),
];
let bad = 0; const say = (f, n, what) => { bad++; console.log(`${f}${n ? `:${n}` : ''}  ${what}`); };
for (const f of files) {
  if (/^config\/(?!examples\/|README\.md$)/.test(f)) say(f, 0, 'your own settings, about to be shared');
  const buf = fs.readFileSync(path.join(ROOT, f));
  if (buf.includes(0)) { const t = buf.toString('latin1').toLowerCase(); for (const w of words) if (t.includes(w.toLowerCase())) say(f, 0, 'one of your private words, inside a binary'); if (f.endsWith('.png') && /tEXt|iTXt|eXIf|zTXt/.test(buf.toString('latin1'))) say(f, 0, 'picture metadata'); continue; }
  buf.toString('utf8').split('\n').forEach((l, i) => { for (const [what, r] of RULES) if (r.test(l)) say(f, i + 1, what); });
}
console.log(bad ? `\n${bad} to look at.` : `Clean: ${files.length} files, ${words.length} private words.`);
process.exit(bad ? 1 : 0);
