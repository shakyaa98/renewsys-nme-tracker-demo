// Moves what people saved in the claude.ai tracker into this server's store. Run it once, with the server stopped:
//   npm run import -- saved-items.json
// The file is { "ctm": { "<id>": {…} }, "gates": {…}, "meetings": {…}, … }. Items already here are kept unless --replace is given.
import fs from 'node:fs';
import { readJSON, writeJSON } from '../server/store.mjs';
import { STORE_COLS } from '../server/shared.mjs';
const file = process.argv.slice(2).find((a) => !a.startsWith('--')), replace = process.argv.includes('--replace');
if (!file) { console.error('Give the file to import: npm run import -- saved-items.json'); process.exit(1); }
const all = JSON.parse(fs.readFileSync(file, 'utf8')); let added = 0, kept = 0;
for (const [col, docs] of Object.entries(all)) {
  if (!STORE_COLS.includes(col)) { console.error(`Unknown collection "${col}": skipped.`); continue; }
  const cur = readJSON(`store-${col}`, {});
  for (const [id, data] of Object.entries(docs)) { if (id in cur && !replace) { kept++; continue; } cur[id] = data; added++; }
  await writeJSON(`store-${col}`, cur);
}
console.log(`${added} item${added === 1 ? '' : 's'} imported${kept ? `, ${kept} already here and left as they were` : ''}.`);
