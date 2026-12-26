// Vercel build step: only the files in public/ are served as they are (the logo, icons and runtime.js).
// Everything else, including the data, goes through api/index.mjs, which asks for sign-in first.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'public');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
fs.copyFileSync(path.join(root, 'web', 'runtime.js'), path.join(out, 'runtime.js'));
for (const f of fs.readdirSync(path.join(root, 'web', 'assets'))) fs.copyFileSync(path.join(root, 'web', 'assets', f), path.join(out, 'assets', f));
console.log(`public/: runtime.js and ${fs.readdirSync(path.join(out, 'assets')).length} assets`);
