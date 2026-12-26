// Prepares the files for a Vercel upload in .vercel-upload/: only what the site needs, with big text files split
// into parts of at most 45 KB (name.part01, name.part02, …), which server/pages.mjs joins again.
// Writes .vercel-upload/manifest.json: [{ file, sha, size }] for Vercel's create-deployment call.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, '.vercel-upload');
const LIMIT = 45000;
const files = ['package.json', 'vercel.json', 'api/index.mjs', 'scripts/vercel-public.mjs', 'web/runtime.js',
  ...fs.readdirSync(path.join(root, 'server')).map((f) => `server/${f}`),
  ...fs.readdirSync(path.join(root, 'src')).map((f) => `src/${f}`),
  'data/lab_page.json', 'data/grn_snapshot.json', 'data/ctm/CTM_Fundamentals_Model.xlsx',
  ...fs.readdirSync(path.join(root, 'web', 'assets')).map((f) => `web/assets/${f}`)];
fs.rmSync(out, { recursive: true, force: true });
const manifest = [];
const put = (rel, buf) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); manifest.push({ file: rel, sha: crypto.createHash('sha1').update(buf).digest('hex'), size: buf.length }); };
for (const rel of files) {
  let buf = fs.readFileSync(path.join(root, rel));
  if (rel === 'data/lab_page.json') buf = Buffer.from(JSON.stringify(JSON.parse(buf.toString('utf8')))); // same data, no indentation
  if (buf.length <= LIMIT || !/\.(html|json|svg|mjs|js)$/.test(rel)) { put(rel, buf); continue; }
  // split on character boundaries so each part is valid UTF-8
  const text = buf.toString('utf8'); let part = '', n = 0;
  for (const ch of text) { if (Buffer.byteLength(part) + Buffer.byteLength(ch) > LIMIT) { put(`${rel}.part${String(++n).padStart(2, '0')}`, Buffer.from(part)); part = ''; } part += ch; }
  if (part) put(`${rel}.part${String(++n).padStart(2, '0')}`, Buffer.from(part));
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`${manifest.length} files, ${(manifest.reduce((a, m) => a + m.size, 0) / 1024).toFixed(0)} KB, largest ${(Math.max(...manifest.map((m) => m.size)) / 1024).toFixed(1)} KB`);
