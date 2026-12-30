// npm run enable <module>   copies config/examples/modules/<module>.json into config/modules, which switches it on.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../helper/lib/config.js';
const from = path.join(ROOT, 'config', 'examples', 'modules'), to = path.join(ROOT, 'config', 'modules');
const all = fs.readdirSync(from).map((f) => f.replace('.json', '')), name = process.argv[2];
if (!all.includes(name)) { console.log(`Usage: npm run enable <module>\n\nModules: ${all.join(', ')}`); process.exit(name ? 1 : 0); }
const file = path.join(to, `${name}.json`);
if (fs.existsSync(file)) { console.log(`config/modules/${name}.json is already there. Nothing changed.`); process.exit(0); }
fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(path.join(from, `${name}.json`), file);
const secrets = path.join(ROOT, 'config', 'secrets.env');
if (['home-assistant', 'calendar', 'feed'].includes(name) && !fs.existsSync(secrets)) { fs.copyFileSync(path.join(ROOT, 'config', 'examples', 'secrets.env'), secrets); fs.chmodSync(secrets, 0o600); console.log('Made config/secrets.env. Put the token or link there.'); }
console.log(`Made config/modules/${name}.json. Edit it, then restart the helper.`);
