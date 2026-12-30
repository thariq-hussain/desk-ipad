// Runs one program with a list of arguments. There is no shell anywhere in Desk, so nothing can be injected into one.
import { execFile } from 'node:child_process';
export const run = (cmd, args, opts = {}) => new Promise((done) => execFile(cmd, args, { timeout: 30_000, maxBuffer: 4_000_000, ...opts }, (e, out, err) => done({ ok: !e, out: String(out || ''), err: String(err || e?.message || '') })));
export const refuse = (message = 'That control is not allowed here.') => Object.assign(new Error(message), { code: 403 });
