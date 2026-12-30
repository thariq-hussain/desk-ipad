// Draws the app icon, a small control panel: a dial, a fader and a switch on one square grid. Plain PNGs, no
// dependencies, no metadata, no transparency (iOS rounds the corners itself).
//   node scripts/make-icons.js            writes every size the app uses
//   node scripts/make-icons.js <dir> 58   writes one size somewhere else, to look at
import zlib from 'node:zlib';
import fs from 'node:fs';
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };

const TEAL = [60, 199, 179], WHITE = [237, 241, 243], TRACK = [52, 65, 73], INK = [12, 18, 21];
// distance to a line with round ends (a circle when both ends are the same point), negative inside
const pill = (x0, y0, x1, y1, r) => (x, y) => { const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l)) : 0; return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) - r; };
// On a 1024 grid the panel is a 648 square: a 428 dial, 52 of air, 168 wide tracks.
const SHAPES = [
  [pill(402, 402, 402, 402, 214), TEAL],      // the dial
  [pill(436, 368, 502, 302, 34), INK],        // its pointer
  [pill(752, 272, 752, 532, 84), TRACK],      // the fader
  [pill(752, 420, 752, 532, 84), WHITE],
  [pill(272, 752, 752, 752, 84), TRACK],      // the switch, on
  [pill(752, 752, 752, 752, 84), TEAL],
];
function png(n) {
  const k = 1024 / n, raw = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x + .5) * k, py = (y + .5) * k, g = py / 1024;
    let c = [26 - 16 * g, 34 - 20 * g, 40 - 23 * g];
    for (const [d, col] of SHAPES) { const a = Math.max(0, Math.min(1, .5 - d(px, py) / k)); if (a) c = c.map((v, i) => v * (1 - a) + col[i] * a); }
    const o = y * (n * 3 + 1) + 1 + x * 3; c.forEach((v, i) => { raw[o + i] = Math.round(v); });
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const [dir, one] = process.argv.slice(2);
if (dir) fs.writeFileSync(`${dir}/icon-${one || 1024}.png`, png(Number(one) || 1024));
else for (const [n, f] of [[180, 'web/icon-180.png'], [512, 'web/icon-512.png'], [1024, 'ios/Desk/Assets.xcassets/AppIcon.appiconset/icon-1024.png']]) fs.writeFileSync(new URL(`../${f}`, import.meta.url), png(n));
console.log('icons written');
