// Writes src/ctm-default.json: the inputs, the spectral table and the formulas of the built-in workbook
// (data/ctm/CTM_Fundamentals_Model.xlsx), so the page can show what an uploaded one changes. Run it only when that file is
// replaced; the built-in engine (src/ctm-model.js) then has to be brought to the same formulas, and `npm run test:engine` checks it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = path.join(ROOT, 'src');
export const FILE = path.join(ROOT, 'data', 'ctm', 'CTM_Fundamentals_Model.xlsx');
const src = (n) => fs.readFileSync(path.join(SRC, n), 'utf8'), ctm = src('ctm.js');
export const lib = new Function(`${ctm.slice(ctm.indexOf('async function inflateRaw'), ctm.indexOf('const serialToIso'))}${src('ctm-book.js')};return { BOOK, unzipBrowser }`)();
export async function readBook(f) { const u = fs.readFileSync(f), z = await lib.unzipBrowser(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)), x = await lib.BOOK.extract(z, path.basename(f)), eng = lib.BOOK.make(x.book); return { ...x, eng, n: lib.BOOK.check(eng, x.seen) }; }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const x = await readBook(FILE); fs.writeFileSync(path.join(SRC, 'ctm-default.json'), `${JSON.stringify(x.book).replace(/</g, '\\u003c')}\n`); console.log(`src/ctm-default.json written: ${x.n} formulas, each equal to Excel's saved result`);
}
