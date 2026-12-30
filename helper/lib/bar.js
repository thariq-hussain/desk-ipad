// The pipe to Desk Keys, the small Mac app that is allowed to press keys (mac/deskkeys.swift, scripts/build-keys.sh).
// Used by the touch bar, the trackpad and the volume buttons.
import fs from 'node:fs';
import path from 'node:path';

export function keysApp(DATA) {
  const pipe = path.join(DATA, 'keys.pipe'), status = path.join(DATA, 'keys-status.json');
  return {
    // true: allowed, false: waiting for your permission, null: not running
    ready() { try { const j = JSON.parse(fs.readFileSync(status, 'utf8')); return Date.now() - j.at < 30_000 ? !!j.trusted : null; } catch { return null; } },
    write(line) {
      let fd; try { fd = fs.openSync(pipe, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK); } catch { throw new Error('Desk Keys is not running on the Mac'); }
      try { fs.writeSync(fd, line + '\n'); } finally { fs.closeSync(fd); }
    },
  };
}
