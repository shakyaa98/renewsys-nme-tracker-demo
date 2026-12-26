// The CTM engine against CTM_Fundamentals_Model.xlsx, and an uploaded workbook in its place: `npm run test:engine`.
// fixtures/ctm-workbook.json holds what the workbook itself calculates. If the workbook changes, make that file anew from it; never adjust it to the engine.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { lib, readBook, FILE } from '../scripts/ctm-default.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = path.join(HERE, '..', 'src'), read = (n) => fs.readFileSync(path.join(SRC, n), 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); c ? pass++ : fail++; };
const G = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'ctm-workbook.json'), 'utf8')), code = read('ctm-model.js'), CTM = new Function(`${code};return CTM`)();
const K = ['k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10', 'k11', 'k12', 'k13', 'k14', 'k15'], same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

console.log('CTM engine against CTM_Fundamentals_Model.xlsx');
const off = Object.keys(G.inputs).filter((k) => CTM.DEFAULTS[k] !== G.inputs[k]); ok(!off.length, `all ${Object.keys(G.inputs).length} inputs start at the workbook's values${off.length ? `: ${off}` : ''}`);
const spec = new Function(`return ${/const SPEC = (\[[\s\S]*?\]);\n/.exec(code)[1]}`)(); ok(JSON.stringify(spec) === JSON.stringify(G.spectral), 'the spectral table is the workbook’s, row by row');
const bad = { k: new Set(), t: 0 }; for (const c of G.cases) { const r = CTM.run({ ...CTM.DEFAULTS, ...c.in }); K.forEach((k, i) => { if (!same(r.k[k], c.k[i])) bad.k.add(k); }); if (!same(r.cellSum, c.cell) || !same(r.ctm, c.ctm) || !same(r.pmod, c.w)) bad.t++; }
ok(!bad.k.size, `every factor k3 to k15 equals the workbook in ${G.cases.length} cases${bad.k.size ? `: ${[...bad.k]}` : ''}`); ok(!bad.t, 'so do cell sum, CTM and module power');

console.log('The estimate uses nothing else');
const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.js')), runs = files.flatMap((f) => (read(f).match(/CTM\.run\(/g) || []).map(() => f)).filter((f) => f !== 'ctm-model.js' && f !== 'engine.js').sort();   // engine.js shows an engine's own figures, not an estimate
ok(files.filter((f) => /const CTM = /.test(read(f))).join() === 'ctm-model.js', 'there is one engine in the source');
ok(runs.join() === 'bins.js,bins.js,ctm.js,ctm.js,ppbom.js', `it is run from the known places only (${runs.join(', ')})`);
ok(CTM.DEFAULTS.busOpt === 0 && !files.filter((f) => !['ctm-model.js', 'ctm.js'].includes(f)).some((f) => /busOpt|busSurf/.test(read(f))), 'the bus ribbon surface term, which the workbook doesn’t have, is out of reach of the estimate');
const est = read('bins.js').slice(read('bins.js').indexOf('function bnEngine'), read('bins.js').indexOf('const bnFrom')); ok(est.length > 500 && !/BN\.delta|pdList|learn/i.test(est.replace(/\/\/.*$/gm, '')), 'no delta bias and no learned value goes into it');

console.log('The workbook in the dashboard, and an uploaded one');
const W = await readBook(FILE), B = lib.BOOK, near = (r, c) => same(r.cellSum, c.cell) && same(r.ctm, c.ctm) && same(r.pmod, c.w) && K.every((k, i) => same(r.k[k], c.k[i]));
ok(crypto.createHash('sha256').update(fs.readFileSync(FILE)).digest('hex') === G.workbook, 'the workbook kept in the dashboard is the original, byte for byte');
ok(W.n > 300 && JSON.stringify(W.book) === JSON.stringify(JSON.parse(read('ctm-default.json'))), `its ${W.n} formulas give what Excel saved, and src/ctm-default.json is up to date`);
CTM.use(W.eng); ok(G.cases.every((c) => near(CTM.run({ ...CTM.DEFAULTS, ...c.in }), c)), `calculated from the file’s own formulas, all ${G.cases.length} cases equal the workbook too`);
const bus = { busOpt: 1, busSurf: 'refl' }, q = CTM.run(bus), q0 = CTM.builtin(bus); ok(same(q.k.k11, q0.k.k11) && same(q.pmod, q0.pmod), 'CTM studies on bus ribbons keep their addition with an uploaded workbook');
const X = JSON.parse(JSON.stringify(W.book)); X.inputs.find((i) => i[0] === 'dw')[1] = 0.3; X.f['Optical!B20'] = '0.9*(1-SIN(RADIANS(Optical!$B$19/2)))'; X.f['Summary!C21'] = 'PRODUCT(C5:C17)*(1-lid)'; X.inputs.push(['lid', 0.01, 'New loss', '']); X.at.lid = 'Inputs!C70'; X.f['Summary!C21'] = 'PRODUCT(C5:C17)*(1-Inputs!$C$70)';
const eX = B.make(X); CTM.use(eX); const r1 = CTM.run({}), r0 = CTM.builtin({ dw: 0.3 }), fe = 0.9 * (1 - Math.sin(Math.asin(1 / 1.49) / 2)), g = (k, was) => 1 + (r0.k[k] - 1) * (fe / was);
ok(CTM.DEFAULTS.dw === 0.3 && CTM.DEFAULTS.lid === 0.01 && same(r1.pmod, r0.pmod * (g('k9', fe / 0.9) / r0.k.k9) * (g('k10', fe / 0.9) / r0.k.k10) * 0.99), 'a changed input, a changed formula and a new input all count');
const d = B.diff(W.book, X); ok(d.inputs.length === 1 && d.plus.length === 1 && d.cells.length === 2, 'the comparison names exactly those changes');
CTM.use(null); ok(same(CTM.run({}).pmod, G.cases.find((c) => !Object.keys(c.in).length)?.w ?? 622.1477647813604) && CTM.DEFAULTS.dw === 0.24 && !('lid' in CTM.DEFAULTS), 'going back leaves the built-in engine as it was');
const no = (f, re) => { const y = JSON.parse(JSON.stringify(W.book)); y.f['Optical!B28'] = f; try { B.check(B.make(y), W.seen); return false; } catch (e) { return re.test(e.message); } };
ok(no('B28+1', /depends on itself/) && no('1+*2', /Optical!B28/) && no('Optical!B26*2', /Excel saved/), 'a loop, a broken formula and a result unlike Excel’s are refused, with the cell’s name');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
