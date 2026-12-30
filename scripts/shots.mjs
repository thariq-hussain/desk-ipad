// Opens demo mode in WebKit, the engine behind Safari, at iPad and iPhone sizes, checks each page for things that fall
// off the screen or are too small to tap, and saves a picture of each to shots/. Needs Playwright, which Desk itself does not:
//   npm install --no-save playwright && npx playwright install webkit
//   node scripts/shots.mjs            every size
//   node scripts/shots.mjs readme     only the pictures in docs/images
// PW_DIR can point at a folder that already has Playwright in its node_modules.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../helper/lib/config.js';

const { webkit } = createRequire(path.join(process.env.PW_DIR || ROOT, 'x.js'))('playwright');
const PORT = 7431, readme = process.argv[2] === 'readme', OUT = path.join(ROOT, readme ? 'docs/images' : 'shots');
const IPADS = { 'ipad-pro-10.5': [834, 1112], 'ipad-mini': [744, 1133], 'ipad-9.7': [768, 1024], 'ipad-11': [834, 1194], 'ipad-13': [1024, 1366] };
const PHONES = { 'iphone-se': [375, 667], 'iphone-15': [393, 852], 'iphone-pro-max': [440, 956] };
const PAGES = ['now', 'home', 'agents', 'machines', 'shortcuts'];
fs.mkdirSync(OUT, { recursive: true });

const helper = spawn(process.execPath, [path.join(ROOT, 'helper/server.js'), '--demo'], { env: { ...process.env, DESK_PORT: PORT, TZ: 'UTC' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, bad) => { helper.stdout.once('data', ok); helper.once('exit', () => bad(new Error('The demo did not start'))); });
// A PNG with only what draws the picture. The browser adds a metadata block, and shared pictures should have none.
const bare = (b) => { const keep = [b.subarray(0, 8)]; for (let i = 8; i < b.length;) { const n = 12 + b.readUInt32BE(i); if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(b.toString('latin1', i + 4, i + 8))) keep.push(b.subarray(i, i + n)); i += n; } return Buffer.concat(keep); };
const browser = await webkit.launch(), problems = [];

async function open(w, h, scale = 1, storageState) {
  const ctx = await browser.newContext({ storageState, viewport: { width: w, height: h }, deviceScaleFactor: scale, hasTouch: true, timezoneId: 'UTC' }), page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${w}x${h}: ${e.message}`));
  await page.goto(`http://localhost:${PORT}/`);
  return page;
}
const pair = async (page) => { await page.waitForSelector('#pair button'); for (const n of '123456') await page.click(`#pair [data-k="${n}"]`); await page.waitForSelector('#p-now .now'); };
const visit = async (page, id) => { await page.click(`#top [data-p="${id}"]`); await page.waitForTimeout(900); };
const inspect = (page) => page.evaluate(() => {
  const out = [], shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width && r.height && s.visibility !== 'hidden' && +s.opacity > 0; };
  const name = (e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} "${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 28)}"`;
  const roots = [document.querySelector('.sheet.in:not(.under)') || document.querySelector('.page.shown'), document.querySelector('#top'), document.querySelector('#remote')].filter(Boolean);
  for (const root of roots) for (const e of root.querySelectorAll('*')) {
    if (!shown(e) || e.closest('svg') !== null && e.tagName !== 'svg') continue; const r = e.getBoundingClientRect();
    if (r.right > innerWidth + 1 || r.left < -1) out.push(`off the side: ${name(e)}`);
    if (e.tagName === 'BUTTON' && (r.height < 40 || r.width < 40)) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`);
  }
  const p = document.querySelector('.page.shown'); if (p.scrollWidth > p.clientWidth + 1) out.push('scrolls sideways');
  const [n, t] = [document.querySelector('#top .nav'), document.querySelector('#top .tools')].map((e) => e.getBoundingClientRect()); if (n.right > t.left + 1 && n.bottom > t.top + 1 && t.bottom > n.top + 1) out.push('tabs and tools overlap');
  return [...new Set(out)];
});

try {
  if (readme) {
    const pad = await open(1112, 834, 2); await pair(pad); await pad.waitForTimeout(900);
    for (const id of PAGES) { if (id !== 'now') await visit(pad, id); await pad.screenshot({ path: path.join(OUT, `${id}.png`) }); }
    const phone = await open(393, 852, 2); await pair(phone); await phone.waitForTimeout(900); await phone.screenshot({ path: path.join(OUT, 'phone-now.png') });
    await visit(phone, 'home'); await phone.screenshot({ path: path.join(OUT, 'phone-home.png') });
    // The picture at the top of the README: the two together.
    const src = (f) => `data:image/png;base64,${fs.readFileSync(path.join(OUT, f)).toString('base64')}`, both = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
    await both.setContent(`<style>body{margin:0;height:800px;background:radial-gradient(900px 600px at 25% 10%,#16393a,transparent 70%),#0b0e11;position:relative;overflow:hidden}img{position:absolute;display:block;box-shadow:0 0 0 1px #333c44,0 40px 80px -20px #000}.a{left:70px;top:70px;width:960px;border:14px solid #050708;border-radius:34px}.b{right:70px;top:190px;width:244px;border:9px solid #050708;border-radius:44px}</style><img class="a" src="${src('now.png')}"><img class="b" src="${src('phone-home.png')}">`);
    await both.waitForTimeout(400); await both.screenshot({ path: path.join(OUT, 'hero.png') });
  } else {
    const sizes = Object.entries({ ...IPADS, ...PHONES }).flatMap(([n, [w, h]]) => [[`${n}-portrait`, w, h], [`${n}-landscape`, h, w]]);
    sizes.push(['split-view', 507, 1112]);
    // Pair once: the helper allows only a few tries a minute.
    const first = await open(800, 600); await pair(first); const paired = await first.context().storageState();
    const check = async ([name, w, h]) => {
      const locked = await open(w, h); await locked.waitForSelector('#pair button'); await locked.waitForTimeout(300);
      if (await locked.evaluate(() => [...document.querySelectorAll('#pair button, #pair .t-title')].some((e) => { const r = e.getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth; }))) problems.push(`${name} pair: cut off`);
      await locked.screenshot({ path: path.join(OUT, `${name}-pair.png`) }); await locked.context().close();
      const page = await open(w, h, 1, paired), look = async (what) => { for (const p of await inspect(page)) problems.push(`${name} ${what}: ${p}`); await page.screenshot({ path: path.join(OUT, `${name}-${what}.png`) }); };
      await page.waitForSelector('#p-now .now'); await page.waitForTimeout(900); await look('now');
      for (const id of PAGES.slice(1)) { await visit(page, id); await look(id); }
      await visit(page, 'machines'); await page.click('[data-m="harbor"]'); await page.waitForTimeout(700); await look('sheet'); await page.click('.sheet [data-close]'); await page.waitForTimeout(600);
      await page.click('#trackpad'); await page.waitForTimeout(700); await look('trackpad');
      await page.context().close();
    };
    const queue = [...sizes]; await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) await check(queue.shift()); }));
  }
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) { const file = path.join(OUT, f); fs.writeFileSync(file, bare(fs.readFileSync(file))); }
} finally { await browser.close(); helper.kill(); }
console.log(problems.length ? problems.join('\n') : `No problems found. Pictures are in ${path.relative(process.cwd(), OUT)}/`);
process.exitCode = problems.length ? 1 : 0;
