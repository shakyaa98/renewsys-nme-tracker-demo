// ===================== Power bins and BOM forecast (Line-wise CTM data) =====================
// Recorded: modules by 4.99 Wp class, from (a) the daily CTM workbook, which holds one average per PP per day, so the
// spread inside a day is an input; (b) a module list with one power per module; (c) the MES, once its connector exists.
// Estimated: CTM_Fundamentals_Model (src/ctm-model.js) run for the same PP-days, each with its own cell efficiency, so it can be
// set against what was recorded. It is always there. BOMs A to F are cases on top of it: the same model, one BOM each.
// The line's delta bias is a calibration of the line: it moves the recorded power (bnOn) and every BOM case (bnRun). The estimate
// follows the product's BOM only, so nothing in bnEstimate may read BN.delta.
const BN_W = 5;                         // 620 means 620.00 to 624.99 Wp
const BN_EXAMPLE = false;               // the preview build turns this on: three example BOMs instead of an empty start
const BN_COL = ['a', 'b', 'c', 'd', 'e', 'f'];   // up to six BOMs
const BN_FMT = {
  'G12R-132': { l: 'G12R, 132 half cells', ff: 132, p: {}, from: 'CTM_Fundamentals default' },
  'M10R-144': { l: 'M10R, 144 half cells', ff: 144, p: { W: 182.2, L: 183.75, rows: 24, ML: 2277, MW: 1133, Nw: 16 }, from: 'M10R datasheet' },
  'M10R-156': { l: 'M10R, 156 half cells', ff: 156, p: { W: 182.2, L: 183.75, rows: 26, ML: 2465, MW: 1133, Nw: 16 }, from: 'Assumed size, please check' },
};
const BN_ENC = { uvt: ['UVT (lets UV through)', 300, 0.002], non: ['Non-UVT (UV-cut)', 370, 0.002], other: ['Other, specify', 300, 0.002] };
const BN_REAR = { grid: ['Grid glass (white grid)', 0.8], plain: ['Plain glass', 0.05], other: ['Other, specify', 0.8] };
// Reflectance of the gaps and the border. Grid glass is what the engine's workbook has on its Inputs sheet, as long as that is a white grid.
const bnRear = (k, own) => { const D = CTM.DEFAULTS, g = D.Rg >= 0.3 ? [D.Rg, D.Rb] : [BN_REAR.grid[1], BN_REAR.grid[1]], [Rg, Rb] = k === 'grid' ? g : k === 'plain' ? [BN_REAR.plain[1], BN_REAR.plain[1]] : [own, own]; return { Rg, Rb }; };
const BN_DFLT = 'CTM_Fundamentals default', bnUvt = (uv) => (uv < 345 ? 'UVT' : 'Non-UVT'), bnNwGuess = (fmt) => fmt !== 'G12R-132' && BN_FMT[fmt].p.Nw !== undefined;
// The questions, asked one at a time. Field: [key, label, unit, { pct, min, max, step, sel, text, when }]
const BN_Q = [
  { t: 'Which module is it?', s: 'Module', h: 'Sets the cell size, the number of cells and the module size.', f: [['fmt', 'Module', '', { sel: Object.entries(BN_FMT).map(([k, v]) => [k, v.l]) }]] },
  { t: 'What is the cell efficiency?', s: 'Cell efficiency', h: 'The efficiency the cells were binned at.', f: [['eta', 'Cell efficiency', '%', { pct: 1, min: 20, max: 28, step: 0.01 }], ['bin', 'Measured on', '', { sel: [['Pre-cut', 'Full cell, before cutting'], ['Post-cut', 'Half cell, after cutting']] }]] },
  { t: 'Which interconnect wire (INTC)?', s: 'INTC wire', h: 'Round copper wire, diameter with its coating.', f: [['Nw', 'Wires per cell', 'no.', { min: 5, max: 30, step: 1 }], ['dw', 'Diameter', 'mm', { min: 0.15, max: 0.5, step: 0.01 }]] },
  { t: 'What are the bus ribbon sizes?', s: 'Bus ribbon', h: 'Edge ribbons run along the top and bottom, centre ribbons lead to the junction box.', f: [['bwe', 'Edge width', 'mm', { min: 2, max: 12, step: 0.1 }], ['bwc', 'Centre width', 'mm', { min: 2, max: 12, step: 0.1 }], ['bt', 'Thickness', 'mm', { min: 0.1, max: 0.6, step: 0.01 }]] },
  { t: 'What is the cover glass transmittance?', s: 'Cover glass', h: 'Solar-weighted value from the supplier’s COA, measured in air.', f: [['Tcoa', 'Transmittance', '%', { pct: 1, min: 88, max: 97, step: 0.05 }], ['tg', 'Thickness', 'mm', { min: 1.6, max: 4, step: 0.1 }]] },
  { t: 'Which front encapsulant?', s: 'Front encapsulant', h: 'The UV cut-off is where transmittance reaches 50 %. Picking a type fills in a typical value.', f: [['enc', 'Type', '', { sel: Object.entries(BN_ENC).map(([k, v]) => [k, v[0]]) }], ['encName', 'Name', '', { text: 1, when: (v) => v.enc === 'other' }], ['uv', 'UV cut-off', 'nm', { min: 280, max: 420, step: 5 }], ['eb', 'Absorption above it', '%', { pct: 1, min: 0, max: 5, step: 0.05 }]] },
  { t: 'Is the rear glass grid or plain?', s: 'Rear glass', h: 'A white grid sends light from the cell gaps back to the cells.', f: [['rear', 'Rear glass', '', { sel: Object.entries(BN_REAR).map(([k, v]) => [k, v[0]]) }], ['Rg', 'Reflectance in the gaps', '0–1', { min: 0, max: 1, step: 0.01, when: (v) => v.rear === 'other' }]] },
  { t: 'How long is the junction box cable?', s: 'JB cable', h: 'Length of each of the two cables, and the copper cross-section.', f: [['Lc', 'Length of each cable', 'm', { min: 0.1, max: 3, step: 0.05 }], ['Ac', 'Cross-section', 'mm²', { min: 2, max: 10, step: 0.5 }]] },
  { t: 'Does any other loss differ?', s: 'Other losses', h: 'Keep these if you have no measured value.', f: [['mm', 'Cell-to-cell mismatch', '%', { pct: 1, min: 0, max: 3, step: 0.01 }], ['cutloss', 'Cell cutting loss', '%', { pct: 1, min: 0, max: 3, step: 0.05 }]] },
];
const BN_F = Object.fromEntries(BN_Q.flatMap((q, i) => q.f.map((f) => [f[0], { k: f[0], l: f[1], u: f[2], q: i, ...f[3] }])));
const BN = { src: 'book', ff: 132, pp: '', from: '', to: '', boms: [], cur: 0, step: -1, err: '', delta: 0, sd: 1, target: 0, mwp: 50, price: 0, low: 0, above: 'own', cost: {}, hide: new Set(), more: false, list: null, listErr: '', raf: 0 };

// ---------- statistics ----------
function bnPhi(z) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804 * Math.exp(-z * z / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
const bnIn = (mu, sd, a, b) => bnPhi((b - mu) / sd) - bnPhi((a - mu) / sd);
const bnCls = (w) => Math.floor(w / BN_W + 1e-9) * BN_W;
const bnP = (x) => (x >= 0.9995 ? '100 %' : x > 0 && x < 0.001 ? '<0.1 %' : `${(x * 100).toFixed(1)} %`);

// ---------- what was recorded ----------
// The cases and the settings of the forecast are shared: forecast/boms { cases: [{ id, name, v, src }] } and forecast/settings.
// What a person looks at (PP, dates, what is hidden) stays theirs. Examples are not saved until someone changes them.
const bnCanSave = () => !document.body.classList.contains('lab-ro');
const bnClean = (b) => ({ id: b.id, name: b.name || '', v: { ...b.v }, src: { ...b.src }, ...(b.cost ? { cost: { ...b.cost } } : {}) });
async function bnKeep(b) {   // one BOM saved; the others are left as colleagues have them
  if (!b || b.ex || !bnCanSave()) return; if (!b.id) b.id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`; b.fresh = 0;
  const l = ((STORE.get('forecast', 'boms') || {}).cases || []).filter((x) => x && x.id), i = l.findIndex((x) => x.id === b.id), next = l.slice(); if (i >= 0) next[i] = bnClean(b); else next.push(bnClean(b));
  if (await STORE.put('forecast', 'boms', { cases: next, at: new Date().toISOString(), by: whoAmI() }) === 'fail') toast(storeErr());
}
async function bnDrop(b) { if (!b || !b.id || !bnCanSave()) return; const l = ((STORE.get('forecast', 'boms') || {}).cases || []).filter((x) => x && x.id !== b.id); if (await STORE.put('forecast', 'boms', { cases: l, at: new Date().toISOString(), by: whoAmI() }) === 'fail') toast(storeErr()); }
async function bnSet(part) { if (!bnCanSave()) return; if (await STORE.merge('forecast', 'settings', { ...part, at: new Date().toISOString(), by: whoAmI() }) === 'fail') toast(storeErr()); }
const bnNumOk = { delta: (n) => Math.abs(n) <= 60, sd: (n) => n >= 0.1 && n <= 20, mwp: (n) => n > 0 && n <= 1e5, price: (n) => n >= 0 && n <= 200, low: (n) => n >= 0 && n <= 200 };
function bnSync() {   // what colleagues saved, without touching the BOM someone is in the middle of
  const d = STORE.get('forecast', 'settings') || {}, A = document.activeElement; let ch = false;
  for (const k of Object.keys(bnNumOk)) { const n = +d[k]; if (d[k] !== undefined && Number.isFinite(n) && bnNumOk[k](n) && BN[k] !== n && !(A && A.id === `bn-${k}`)) { BN[k] = n; ch = true; } }
  if (['own', 'plate'].includes(d.above) && BN.above !== d.above) { BN.above = d.above; ch = true; } if (d.cost && JSON.stringify(d.cost) !== JSON.stringify(BN.cost) && !(A && A.dataset && A.dataset.cost)) { BN.cost = { ...d.cost }; ch = true; }
  const l = ((STORE.get('forecast', 'boms') || {}).cases || []).filter((x) => x && x.id && x.v && BN_FMT[x.v.fmt]).slice(0, BN_COL.length), sig = JSON.stringify(l); if (sig === BN.sig || (!l.length && !BN.sig)) return ch; BN.sig = sig;
  const cur = BN.boms[BN.cur], busy = cur && (BN.step >= 0 || BN.nameT) ? cur : null, D = CTM.DEFAULTS, keep = new Map(BN.boms.map((b) => [b.id, b]));
  const next = l.map((x) => (busy && busy.id === x.id ? busy : { ...bnClean({ ...x, v: { ...Object.fromEntries(['Nw', 'dw', 'bwe', 'bwc', 'bt', 'Tcoa', 'tg', 'uv', 'eb', 'Rg', 'Lc', 'Ac', 'mm', 'cutloss', 'eta'].map((k) => [k, D[k]])), bin: 'Pre-cut', enc: 'uvt', encName: '', rear: 'grid', ...x.v }, src: x.src || {} }), hide: (keep.get(x.id) || {}).hide })); if (busy && !next.includes(busy)) next.push(busy);
  if (BN.boms.some((b) => b.ex)) { const by = new Map(next.map((b) => [b.id, b])), kept = BN.boms.map((b) => (b.ex ? b : by.get(b.id) || (b === busy ? b : null))).filter(Boolean); next.forEach((b) => { if (!kept.includes(b)) kept.push(b); }); next.splice(0, next.length, ...kept); }   // the preview's examples keep their places
  next.forEach(bnFollow); BN.boms = next.slice(0, BN_COL.length); BN.cur = Math.max(0, cur ? BN.boms.findIndex((b) => b === cur || (b.id && b.id === cur.id)) : 0); if (!BN.boms[BN.cur]) { BN.cur = 0; BN.step = -1; } return true;
}
const FC_LABEL = (id, p) => { if (id === 'settings') return { delta: 'Delta bias', sd: 'Spread between modules (σ)', mwp: 'Order size', price: 'Selling price', low: 'Price below the nameplate', above: 'Modules above the nameplate', cost: 'BOM cost of the product as built' }[p[0]] || p[0]; if (p[0] !== 'cases') return 'BOM forecast'; const c = ((STORE.get('forecast', 'boms') || {}).cases || []).find((x) => `#${x.id}` === p[1]), i = ((STORE.get('forecast', 'boms') || {}).cases || []).indexOf(c), n = c ? `BOM ${'ABCDEF'[i] || ''}${c.name ? ` (${c.name})` : ''}` : 'BOM'; return p[2] === 'v' ? `${n}: ${(BN_F[p[3]] || { l: p[3] }).l}` : p[2] === 'name' ? `${n}: name` : n; };
const bnRows = () => dcRows().filter((r) => r.lb && r.ff);
const bnPps = (rows) => { const m = new Map(); rows.filter((r) => r.ff === BN.ff).forEach((r) => { const x = m.get(r.pp) || m.set(r.pp, { pp: r.pp, l: new Set(), cu: r.cu, q: 0, a: r.d, b: r.d, lb: new Set() }).get(r.pp); x.q += r.q; x.l.add(r.l); x.lb.add(r.lb); if (r.d < x.a) x.a = r.d; if (r.d > x.b) x.b = r.d; }); return [...m.values()].sort((a, b) => b.b.localeCompare(a.b) || b.q - a.q); };
// The dates on show: start and end, both included; the same date twice is one day. Empty: everything there is.
function bnDates(rs) {
  const ds = [...new Set(BN.src === 'list' ? (BN.list ? BN.list.v.map((x) => x.d).filter(Boolean) : []) : rs.map((r) => r.d))].sort(), lo = ds[0] || '', hi = ds[ds.length - 1] || '', a = BN.from || lo, b = BN.to || hi;
  return { ds, lo, hi, a, b, full: a === lo && b === hi, inn: ds.filter((d) => d >= a && d <= b) };
}
const bnSpanT = (a, b) => (!a ? '' : a === b ? dcDY(a) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)} to ${dcDY(b)}` : a.slice(0, 4) === b.slice(0, 4) ? `${dcD(a)} to ${dcDY(b)}` : `${dcDY(a)} to ${dcDY(b)}`);
function bnInit(rows) {
  const ps = bnPps(rows);
  if (!BN.pp || (BN.pp !== 'ALL' && !ps.some((p) => p.pp === BN.pp))) { BN.pp = (ps.filter((p) => p.q > 5000)[0] || ps[0] || { pp: 'ALL' }).pp; BN.from = BN.to = ''; BN.target = 0; }
  const rs = rows.filter((r) => r.ff === BN.ff && (BN.pp === 'ALL' || r.pp === BN.pp));
  const D = bnDates(rs); if (BN.from && (BN.from < D.lo || BN.to > D.hi || !D.lo)) BN.from = BN.to = '';
  if (!BN.target) { const q = {}; rs.forEach((r) => { q[r.lb] = (q[r.lb] || 0) + r.q; }); BN.target = +(Object.entries(q).sort((a, b) => b[1] - a[1])[0] || [620])[0]; }
  bnSync(); if (BN_EXAMPLE && !BN.boms.length && !BN.sig) bnExample();
  return { ps, rs };
}
// A PP-day with the delta bias on it: watts and CTM move together, over the same cell sum. raw: the average as the workbook has it.
const bnOn = (r) => (BN.delta ? { ...r, raw: r.tp, tp: r.tp + BN.delta, loss: 1 - ((1 - r.loss) * (r.tp + BN.delta)) / r.tp } : { ...r, raw: r.tp });
// The recorded side as { n, mean, sd, share(a, b), dots, kind }, delta bias included
function bnActual(rs) {
  if (BN.src === 'mes' || (BN.src === 'list' && !BN.list)) return null;
  if (BN.src === 'list') {
    const v = BN.list.v.filter((x) => !BN.from || !x.d || (x.d >= BN.from && x.d <= BN.to)).map((x) => x.p + BN.delta); if (!v.length) return null;
    const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1)) || 0.01;
    return { kind: BN.list.fake ? 'fake' : 'list', n, mean, sd, share: (a, b) => v.reduce((c, x) => c + (x >= a && x < b), 0) / n, dots: [], pps: [...new Set(BN.list.v.map((x) => x.pp).filter(Boolean))] };
  }
  const rr = rs.filter((r) => !BN.from || (r.d >= BN.from && r.d <= BN.to)).map(bnOn); if (!rr.length) return null;
  const n = rr.reduce((a, r) => a + r.q, 0), mean = rr.reduce((a, r) => a + r.q * r.tp, 0) / n, sb = Math.sqrt(rr.reduce((a, r) => a + r.q * (r.tp - mean) ** 2, 0) / n);
  return { kind: 'book', ctm: 1 - dcAgg(rr).loss, cp: rr.map((r) => [r.q / n, 1 - r.loss, (BN.sd * (1 - r.loss)) / r.tp]), n, mean, sd: Math.hypot(sb, BN.sd), sb, share: (a, b) => rr.reduce((c, r) => c + r.q * bnIn(r.tp, BN.sd, a, b), 0) / n, dots: rr, pps: [...new Set(rr.map((r) => r.pp))] };
}

// ---------- what the engine estimates for the same production ----------
const BN_RUNS = new Map();   // one run per module, cell efficiency and cable length
function bnEngine(fmt, eta, Lc) {
  const key = `${fmt}|${eta}|${Lc}`; if (!BN_RUNS.has(key)) { BN_RUNS.set(key, CTM.run({ ...CTM.DEFAULTS, ...BN_FMT[fmt].p, ...bnRear('grid'), eta, bin: 'Pre-cut', Lc })); } return BN_RUNS.get(key);
}
// From the BOM alone, never with the delta bias. Every PP-day with its own cell efficiency and its PP's cable length; what the workbook doesn't hold stays at the model's defaults.
// Returns { n, mean, sd, ctm, share(a, b), dens(x), cp, of(row), ... }: a mixture, because the cell efficiency changes between days.
function bnEstimate(rs) {
  const inn = rs.filter((r) => BN.src !== 'book' || !BN.from || (r.d >= BN.from && r.d <= BN.to)), use = inn.length ? inn : rs; if (!use.length) return null;
  const base = bnPrefill().v, sd = Math.max(0.05, BN.sd), cab = {}; rs.forEach((r) => { if (r.lc) cab[r.pp] = r.lc; });
  const recs = new Map(use.map((r) => [r.pp, bomOf(r.pp)]));
  const of = (r) => { const b = recs.has(r.pp) ? recs.get(r.pp) : bomOf(r.pp), m = pbEngine(b) ? bomRun(b, base.fmt, r.ef || base.eta, cab[r.pp]) : bnEngine(base.fmt, r.ef || base.eta, cab[r.pp] || CTM.DEFAULTS.Lc), w = m.pmod; return { w, ctm: w / m.cellSum, cs: m.cellSum }; };
  const by = new Map(); let n = 0; use.forEach((r) => { const e = of(r), x = by.get(e.w) || by.set(e.w, { ...e, q: 0 }).get(e.w); x.q += r.q; n += r.q; });
  const ps = [...by.values()], sum = (f) => ps.reduce((a, x) => a + x.q * f(x), 0) / n, mean = sum((x) => x.w), sb = Math.sqrt(sum((x) => (x.w - mean) ** 2)), et = use.map((r) => r.ef || base.eta), cb = [...new Set(use.map((r) => cab[r.pp] || 0))].sort();
  return { n, mean, sb, sd: Math.hypot(sb, sd), ctm: sum((x) => x.ctm), of, share: (a, b) => sum((x) => bnIn(x.w, sd, a, b)), dens: (v) => sum((x) => Math.exp(-0.5 * ((v - x.w) / sd) ** 2) / (sd * 2.506628)), lo: Math.min(...ps.map((x) => x.w)), hi: Math.max(...ps.map((x) => x.w)),
    cp: ps.map((x) => [x.q / n, x.ctm, sd / x.cs]), gap: use.reduce((a, r) => a + r.q * (1 - r.loss - r.tp / (of(r).cs)), 0) / n, eta: [Math.min(...et), Math.max(...et)], cab: cb, base, recs: [...recs].filter(([, b]) => pbAny(b)), pps: [...new Set(use.map((r) => r.pp))] };
}
const bnFrom = (e) => {   // what went into the estimate, in one line
  const P = { ...CTM.DEFAULTS, ...BN_FMT[e.base.fmt].p }, known = e.cab.filter(Boolean), cable = !known.length ? `cable ${P.Lc} m (no remark in the workbook)` : e.cab.length === 1 ? `cable ${known[0]} m` : `cable ${known.join(' or ')} m${e.cab.includes(0) ? ` (${P.Lc} m where there is no remark)` : ''}`;
  if (e.recs.length && e.pps.length === 1) { const p = e.pps[0], r = pbRows(p, e.base.fmt && BN_FMT[e.base.fmt].ff, e.eta[0], '', known[0] || 0); return `BOM of PP ${p}, from the PP BOM record: ${r.filter((x) => x.v && !x.dflt).map((x) => `${pbLow(x.l)} ${x.v}${x.mk ? ` (${x.mk})` : ''}`).join(', ')}. ${r.some((x) => x.dflt) ? `At the engine’s defaults, because no value is recorded: ${r.filter((x) => x.dflt).map((x) => `${pbLow(x.l)} ${x.v}`).join(', ')}.` : 'Every size is recorded.'}`; }
  if (e.recs.length) return `${e.recs.length} of the ${e.pps.length} PPs have a BOM record, and the engine uses the sizes in it. The others run with cell efficiency and cable from the daily workbook and the engine’s defaults for the rest.`;
  return `Cell efficiency ${pctS(e.eta[0])}${e.eta[1] > e.eta[0] ? ` to ${pctS(e.eta[1])}` : ''} and ${cable} come from the daily workbook. Everything else is at the engine’s defaults: ${P.Nw} wires × ${P.dw} mm${bnNwGuess(e.base.fmt) ? ' (assumed)' : ''}, cover glass ${pctS(P.Tcoa)}, ${bnUvt(P.uv)} front encapsulant, grid rear glass. Enter or import this PP’s BOM below to replace them.`;
};

// ---------- BOMs ----------
function bnPrefill() {   // what the workbook already knows about the chosen PP, then the model's defaults
  const D = CTM.DEFAULTS, rs = bnRows().filter((r) => r.ff === BN.ff && (BN.pp === 'ALL' || r.pp === BN.pp)), fmt = Object.keys(BN_FMT).find((k) => BN_FMT[k].ff === BN.ff) || 'G12R-132', P = { ...D, ...BN_FMT[fmt].p };
  const we = rs.filter((r) => r.ef), q = we.reduce((a, r) => a + r.q, 0), lc = rs.filter((r) => r.lc).pop(), v = { fmt, eta: q ? +(we.reduce((a, r) => a + r.q * r.ef, 0) / q).toFixed(4) : D.eta, bin: 'Pre-cut', enc: P.uv < 345 ? 'uvt' : 'non', encName: '', rear: 'grid', Lc: lc ? lc.lc : D.Lc };
  ['Nw', 'dw', 'bwe', 'bwc', 'bt', 'Tcoa', 'tg', 'uv', 'eb', 'Rg', 'Ac', 'mm', 'cutloss'].forEach((k) => { v[k] = P[k]; });
  const src = Object.fromEntries(Object.keys(v).map((k) => [k, BN_DFLT])); src.fmt = 'Daily workbook'; if (q) src.eta = `Daily workbook, ${BN.pp === 'ALL' ? 'average' : `PP ${BN.pp}`}`; if (lc) src.Lc = `Daily workbook, PP ${lc.pp} remark`; if (bnNwGuess(fmt)) src.Nw = 'Assumed, please check';
  const b = BN.pp !== 'ALL' ? bomOf(BN.pp) : null, put = (k, x) => { if (x !== null && x !== undefined && x !== '') { v[k] = x; src[k] = `PP BOM record, PP ${BN.pp}`; } }; if (b) { [['bwe', b.bus.we], ['bwc', b.bus.wc], ['bt', b.bus.t], ['Nw', b.ic.n], ['dw', b.ic.d], ['Tcoa', b.fg.tau], ['Lc', b.jb.lc]].forEach(([k, x]) => put(k, x)); if (b.ef.uv) { put('uv', b.ef.uv); put('enc', b.ef.uv < 345 ? 'uvt' : 'non'); } if (b.bg.ty) put('rear', /non/i.test(b.bg.ty) ? 'plain' : 'grid'); }
  return { name: '', v, src };
}
// A value a BOM took from the engine's workbook follows that workbook when another one takes its place; what someone entered stays.
function bnFollow(b) {
  const f = BN_FMT[b.v.fmt]; if (!f) return b; const P = { ...CTM.DEFAULTS, ...f.p }; ['Nw', 'dw', 'bwe', 'bwc', 'bt', 'Tcoa', 'tg', 'uv', 'eb', 'Rg', 'Ac', 'Lc', 'mm', 'cutloss', 'eta'].forEach((k) => { if ((b.src || {})[k] === BN_DFLT) b.v[k] = P[k]; });
  if ((b.src || {}).enc === BN_DFLT && b.src.uv === BN_DFLT) b.v.enc = P.uv < 345 ? 'uvt' : 'non'; return b;
}
function bnExample() {
  const a = bnPrefill(), copy = (name, ch) => ({ name, ex: 1, v: { ...a.v, ...ch }, src: { ...a.src, ...Object.fromEntries(Object.keys(ch).map((k) => [k, 'Example'])) } });
  BN.boms = [copy('Cable cut to 0.3 m', { Lc: 0.3 }), copy('Non-UVT front encapsulant', { enc: 'non', uv: 370 }), copy('Cover glass 94.5 %', { Tcoa: 0.945 })]; BN.cur = 0; BN.step = -1;
}
function bnRun(b) {
  const v = b.v, F = BN_FMT[v.fmt] || BN_FMT['G12R-132'];
  const p = { ...CTM.DEFAULTS, ...F.p, ...bnRear(v.rear, v.Rg) }; ['eta', 'bin', 'Nw', 'dw', 'bwe', 'bwc', 'bt', 'Tcoa', 'tg', 'uv', 'eb', 'Lc', 'Ac', 'mm', 'cutloss'].forEach((k) => { p[k] = v[k]; });
  const r = CTM.run(p); return { r, ctm: (r.pmod + BN.delta) / r.cellSum, mean: r.pmod + BN.delta, sd: Math.max(0.05, BN.sd), share: (a, z) => bnIn(r.pmod + BN.delta, Math.max(0.05, BN.sd), a, z) };
}
const bnName = (i) => `BOM ${'ABCDEF'[i]}`;
const bnShow = (k, v) => { const f = BN_F[k]; if (f.sel) return (f.sel.find((o) => o[0] === v[k]) || ['', ''])[1]; if (f.text) return v[k]; return `${+(f.pct ? v[k] * 100 : v[k]).toFixed(3)}${f.u && !/no\.|0–1/.test(f.u) ? ` ${f.u}` : ''}`; };
function bnAnswer(i, v) {
  return [v.fmt.replace('-', ', ') + ' cells', `${bnShow('eta', v)}${v.bin === 'Post-cut' ? ', half cell' : ''}`, `${v.Nw} × Ø${v.dw} mm`, `${v.bwe}–${v.bwc}–${v.bwe} × ${v.bt} mm`, `${bnShow('Tcoa', v)}, ${v.tg} mm`, v.enc === 'other' ? `${v.encName || 'Other'}, ${v.uv} nm` : `${v.enc === 'uvt' ? 'UVT' : 'Non-UVT'}, ${v.uv} nm`, v.rear === 'other' ? `Other, ${v.Rg}` : BN_REAR[v.rear][0].split(' (')[0], `${v.Lc} m × ${v.Ac} mm²`, `Mismatch ${bnShow('mm', v)}, cutting ${bnShow('cutloss', v)}`][i];
}

const bnNear = (D) => { const b = D.ds.filter((d) => d < D.a).pop(), n = D.ds.find((d) => d > D.b); return `Nearest production: ${[b, n].filter(Boolean).map(dcDY).join(' and ')}.`; };
// ---------- the card ----------
function bnPanel() {
  const rows = bnRows(); if (!rows.length) return '';
  const { ps, rs } = bnInit(rows), D = bnDates(rs);
  const ffs = Object.values(BN_FMT).filter((f) => rows.some((r) => r.ff === f.ff)), off = rows.filter((r) => { const x = r.tp - r.lb; return x >= 2 && x < 3; }).length / rows.length;
  setTimeout(bnPaint, 0);
  return `<div class="chart-card dc-card bn" id="bn-root">
    <div class="dc-head"><div><h3 class="dc-h3">Power bins and BOM forecast</h3><span class="sub">What the line recorded, what the CTM engine estimates for the same production, and each BOM as a case of its own. One bin is ${BN_W - 0.01} Wp wide: 620 means 620.00 to 624.99 Wp.</span></div><span class="sp"></span>
      <div class="seg" role="group" aria-label="Where the recorded power comes from">${[['book', 'Daily workbook'], ['list', 'Module list'], ['mes', 'MES']].map(([k, l]) => `<button type="button" data-bnsrc="${k}" aria-pressed="${BN.src === k}">${k === 'mes' ? '<i class="bn-off"></i>' : ''}${l}</button>`).join('')}</div></div>
    <div class="eng" id="eng-line">${engLine()}</div>
    <div class="dc-ctl"><label class="dc-f">Module<select id="bn-ff">${ffs.map((f) => `<option value="${f.ff}"${BN.ff === f.ff ? ' selected' : ''}>${f.l}</option>`).join('')}</select></label>
      <label class="dc-f bn-ppf">Production order (PP)<select id="bn-pp"><option value="ALL"${BN.pp === 'ALL' ? ' selected' : ''}>All ${ps.length} PPs</option>${ps.map((p) => `<option value="${esc(p.pp)}"${BN.pp === p.pp ? ' selected' : ''}>${esc(p.pp)} · ${[...p.l].join(', ')} · ${esc(p.cu)} · ${[...p.lb].sort().join('/')} Wp · ${nIN(p.q)} modules</option>`).join('')}</select></label>
      <div class="bn-dates"><label class="dc-f">Start date<input type="date" id="bn-from" value="${D.a}" min="${D.lo}" max="${D.hi}"${D.lo ? '' : ' disabled'}></label>
      <label class="dc-f">End date<input type="date" id="bn-to" value="${D.b}" min="${D.lo}" max="${D.hi}"${D.lo ? '' : ' disabled'}></label>
      <div class="bn-when"><span>${!D.lo ? (BN.src === 'list' && BN.list ? 'This list has no dates' : '') : D.a === D.b ? 'One day' : `${plural(D.inn.length, 'production day')}`}</span>${D.full ? '' : '<button type="button" class="linkbtn" data-bnfull>Show all dates</button>'}</div></div></div>
    ${BN.src === 'mes' ? bnMes() : BN.src === 'list' ? bnList() : `<div class="bn-note"><b>Daily averages.</b> They hide the spread between modules. A module list, or the MES once it is connected, gives the power of every module.</div>`}
    <div class="bn-main"><div class="bn-left"><div id="bn-leg"></div><div id="bn-chart"></div>
      <div class="bn-set"><label class="dc-f">Delta bias on the line<span class="bn-u"><input id="bn-delta" inputmode="decimal" value="${BN.delta}"><i>W</i></span></label><button type="button" class="btn btn-ghost sm" id="bn-fit">Match the record to the estimate</button>
        <label class="dc-f">Spread between modules (σ)<span class="bn-u"><input id="bn-sd" inputmode="decimal" value="${BN.sd}"><i>W</i></span></label>
        <label class="dc-f">Nameplate wanted<span class="bn-u"><input id="bn-target" inputmode="numeric" value="${BN.target}"><i>Wp</i></span></label>
        <label class="dc-f">Order size<span class="bn-u"><input id="bn-mwp" inputmode="decimal" value="${BN.mwp}"><i>MWp</i></span></label>
        <p class="bn-hint"><span id="bn-by"></span>The delta bias moves the recorded power and every BOM. The estimate stays where the product’s BOM puts it.</p></div>
      <div class="bn-ctmw"><h4>CTM distribution, recorded and estimated <small>height: share of modules per 0.1 point of CTM</small></h4><p class="bn-gap" id="bn-gap"></p><div id="bn-ctmd"></div><p class="ctm-note" id="bn-inp"></p></div></div>
      <aside class="bn-side" id="bn-side">${bnSide()}</aside></div>
    <div class="dc-chart"><h4>Share of modules in each bin <small id="bn-tabs"></small><button type="button" class="linkbtn bn-xl" data-xl="bins">Bins, money and days in Excel</button></h4><div id="bn-tab"></div></div>
    <div class="dc-chart" id="bn-money"></div>
    <div class="dc-chart"><h4>Day by day, with PP numbers <small>bars: recorded, delta bias included, spread around the day’s average with the σ set above · line: the engine’s estimate for that day</small></h4><div id="bn-days"></div></div>
    ${histBox([['forecast', 'settings'], ['forecast', 'boms']], 'Changes to the bias, the settings and the BOMs')}
    <details class="dc-tbl"><summary>How this is worked out</summary><ul class="bn-how">
      <li>Estimated: the engine runs once for every PP-day on show, with that day’s cell efficiency and the PP’s cable length, weighted by the modules made. It is the same engine and the same defaults as for a BOM.</li>
      <li>Module power comes from ${esc(engName())}: cell sum × ${CTM.FACTORS[0][0]} to ${CTM.FACTORS[CTM.FACTORS.length - 1][0]}, with nothing added. That is the estimate: it follows the product’s BOM, never the calibration of the line.</li>
      <li>The delta bias is added to the recorded power (every daily average, or every module of a list) and to every BOM case. The workbook’s averages are taken as they stand. If they already hold the line’s bias, enter only the change you want to see.</li>
      <li>CTM is module power over the sum of the cells. The delta bias counts in the recorded CTM and in the BOMs’, not in the estimated one. The recorded CTM is the daily workbook’s: its cell sum is 1.0 W (G12R) to 1.6 W (M10R) per module lower than the model’s, so it reads 0.14 to 0.23 points higher for the same watts.</li>
      <li>The estimate, or one BOM’s forecast on its own, is uncertain by about ±${Math.round(CTM.sd * 640)} W, one standard deviation of the workbook’s own Monte Carlo, which is more than one bin. The difference between two BOMs is firmer.</li>
      <li>“Match the record to the estimate” finds the bias that takes the recorded average there. It holds the model’s error and any difference between the real BOM and the engine’s defaults too, so it isn’t the line’s nominal bias.</li>
      <li>The spread starts at 1 W. The only module-wise count in the workbook (hidden sheet, PP 8303, 1,805 modules, 99 % in one bin) fits about 1 W, but that count may be after reflashing, so the raw spread can be wider.</li></ul></details>
  </div>`;
}
function bnMes() {
  return `<div class="bn-mes"><div><b><i class="bn-off"></i>MES connector: not connected yet</b><p>Reserved for the connector the lab dashboard team will build. Once it is in, module power, PP numbers and BOM specs arrive here by themselves, and you can still overwrite any value.</p>
      <button type="button" class="btn btn-ghost sm" data-bnfake>See it with made-up data</button></div>
    <dl><dt>For each module</dt><dd>Serial number, PP number, line, test date and time, raw Pmax, Pmax after the delta bias, first flash or reflash, bin given</dd><dt>For each PP</dt><dd>Nameplate, cell efficiency, INTC and bus ribbon sizes, encapsulant type, cover glass transmittance, rear glass type, junction box cable length</dd><dt>For each line and day</dt><dd>Delta bias in use, flasher number</dd></dl></div>`;
}
function bnList() {
  if (BN.list) return `<div class="bn-note ok"><b>${BN.list.fake ? 'Made-up data.' : 'Module list loaded.'}</b> ${nIN(BN.list.v.length)} modules${BN.list.fake ? ', drawn at random to show how MES data will look. Not production.' : ` from ${esc(BN.list.name)}. Kept in this tab only.`} <button type="button" class="linkbtn" data-bnclear>Remove</button></div>`;
  return `<div class="bn-list"><div><b>Add the power of each module</b><p>Paste a column of Pmax values, or choose a CSV or Excel export with a Pmax column. PP number and date columns are used if present.</p>${BN.listErr ? `<p class="bn-err" role="alert">${esc(BN.listErr)}</p>` : ''}</div>
    <textarea id="bn-paste" rows="3" placeholder="622.4&#10;621.9&#10;623.1" aria-label="Pmax values"></textarea><div class="bn-lb"><button type="button" class="btn btn-primary sm" data-bnuse>Use these values</button><button type="button" class="btn btn-ghost sm" data-bnpick>Choose a file</button><input type="file" id="bn-file" accept=".csv,.txt,.xlsx" hidden></div></div>`;
}
function bnSide() {
  if (!BN.boms.length) return `<h4>Study a BOM</h4><p>The engine’s estimate for this production is already in the charts. To see what another BOM would do, answer ${BN_Q.length} short questions, one at a time. What the workbook already knows is filled in. You can compare up to six BOMs.</p><button type="button" class="btn btn-primary" data-bnadd>Start the questions</button>`;
  const b = BN.boms[BN.cur], tabs = `<div class="bn-tabs" role="group" aria-label="BOMs">${BN.boms.map((x, i) => `<button type="button" data-bnbom="${i}" aria-pressed="${BN.cur === i}"><i class="bk-${BN_COL[i]}"></i>${bnName(i)}</button>`).join('')}${BN.boms.length < BN_COL.length ? '<button type="button" data-bnadd aria-label="Add a BOM">+ Add</button>' : ''}</div>`;
  if (BN.step >= 0) {
    const q = BN_Q[BN.step], v = b.v, from = [...new Set(q.f.filter((f) => !(f[3].when && !f[3].when(v))).map((f) => b.src[f[0]]))];
    return `${tabs}<form class="bn-q" novalidate><div class="bn-pr"><span>Question ${BN.step + 1} of ${BN_Q.length}</span><i><b style="width:${((BN.step + 1) / BN_Q.length) * 100}%"></b></i></div>
      <h4>${esc(q.t)}</h4><p>${esc(q.h)}</p>
      ${q.f.map(([k, l, u, o]) => (o.when && !o.when(v) ? '' : `<label class="bn-fl">${esc(l)}${o.sel ? `<select data-bnf="${k}">${o.sel.map(([x, t]) => `<option value="${x}"${v[k] === x ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : `<span class="bn-u"><input data-bnf="${k}" ${o.text ? 'maxlength="40"' : 'inputmode="decimal"'} value="${esc(o.text ? v[k] : +(o.pct ? v[k] * 100 : v[k]).toFixed(4))}"><i>${o.text ? '' : esc(u)}</i></span>`}</label>`)).join('')}
      <div class="bn-from">${from.map((s) => `<span>${esc(s)}</span>`).join('')}<span class="off">MES: not connected</span></div>
      ${BN.err ? `<p class="bn-err" role="alert">${esc(BN.err)}</p>` : ''}
      <div class="bn-nav"><button type="button" class="btn btn-ghost" data-bnback>${BN.step ? 'Back' : 'Cancel'}</button><button type="submit" class="btn btn-primary">${BN.step === BN_Q.length - 1 ? 'Finish' : 'Next'}</button></div></form>`;
  }
  const f = bnRun(b);
  return `${tabs}<div class="bn-sum"><label class="bn-nm"><span class="sr">Name of ${bnName(BN.cur)}</span><input id="bn-name" maxlength="40" value="${esc(b.name)}" placeholder="Name this BOM"></label>
      <div class="bn-big"><b id="bn-big">${f.mean.toFixed(1)} W</b><span id="bn-ctm">${bnCtm(f, b)}</span></div>
      <ol>${BN_Q.map((q, i) => { const ch = BN.cur > 0 && bnAnswer(i, b.v) !== bnAnswer(i, BN.boms[0].v); return `<li><button type="button" data-bnstep="${i}"${ch ? ' class="ch"' : ''} title="${esc(b.src[q.f[0][0]])}. Click to change."><span>${esc(q.s)}</span><b>${esc(bnAnswer(i, b.v))}</b></button></li>`; }).join('')}</ol>
      <div class="bn-nav"><button type="button" class="btn btn-ghost sm" data-bnstep="0">Go through the questions</button><button type="button" class="btn btn-ghost sm" data-bndel>Remove</button></div></div>`;
}

// ---------- drawing ----------
function bnData() { const rs = bnRows().filter((r) => r.ff === BN.ff && (BN.pp === 'ALL' || r.pp === BN.pp)); return { rs, act: bnActual(rs), est: bnEstimate(rs), fc: BN.boms.map((b, i) => ({ i, b, ...bnRun(b) })) }; }
function bnSpan(act, est, fc) {
  const m = [...(est ? [[est.lo, BN.sd], [est.hi, BN.sd]] : []), ...(act ? [[act.mean, act.sd], ...act.dots.map((r) => [r.tp, BN.sd])] : []), ...fc.map((f) => [f.mean, f.sd])]; if (!m.length) return [BN.target - BN_W, BN.target + 2 * BN_W];
  let lo = bnCls(Math.min(...m.map(([u, s]) => u - 3.2 * s))), hi = bnCls(Math.max(...m.map(([u, s]) => u + 3.2 * s))) + BN_W;
  while (hi - lo < 3 * BN_W) { lo -= BN_W; if (hi - lo < 3 * BN_W) hi += BN_W; } return [lo, hi];
}
function bnPaint() {
  const box = $('#bn-chart'); if (!box) return;
  if (!box.dataset.ro) { box.dataset.ro = 1; let w0 = box.clientWidth; new ResizeObserver(() => { const w = box.clientWidth; if (w && Math.abs(w - w0) > 2) { w0 = w; cancelAnimationFrame(BN.raf); BN.raf = requestAnimationFrame(bnPaint); } }).observe(box); }
  const { rs, act: act0, est: est0, fc: fc0 } = bnData(), act = BN.hide.has('rec') ? null : act0, est = BN.hide.has('est') ? null : est0, fc = fc0.filter((f) => !f.b.hide), [lo, hi] = bnSpan(act, est, fc), W = Math.max(300, box.clientWidth || 760), sm = W < 520;
  const ml = 44, mr = 10, pw = W - ml - mr, X = (w) => ml + ((w - lo) / (hi - lo)) * pw, dens = (mu, sd, x) => Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * 2.506628);
  const labs = [...(act ? [{ x: act.mean, t: `${act.kind === 'fake' ? 'Made-up' : 'Recorded'} ${act.mean.toFixed(1)} W`, c: act.ctm, k: 'rec', y: dens(act.mean, act.sd, act.mean) }] : []), ...(est ? [{ x: est.mean, t: `Estimated ${est.mean.toFixed(1)} W`, c: est.ctm, k: 'est', y: est.dens(est.mean) }] : []), ...fc.map((f) => ({ x: f.mean, t: `${bnName(f.i)} ${f.mean.toFixed(1)} W`, c: f.ctm, k: `k-${BN_COL[f.i]}`, y: dens(f.mean, f.sd, f.mean) }))].map((l) => ({ ...l, s: Number.isFinite(l.c) ? `CTM ${pctS(l.c)}` : '' })), LB = bnLabs(labs, X, W, mr);
  const top = LB.top, ph = sm ? 200 : 250, dotH = act && act.dots.length ? 30 : 0, mb = 40 + dotH, H = top + ph + mb;
  const step = 1, cls = []; for (let c = lo; c < hi; c += BN_W) cls.push(c);
  const bars = act ? Array.from({ length: Math.round((hi - lo) / step) }, (_, i) => [lo + i * step, act.share(lo + i * step, lo + (i + 1) * step)]) : [];
  const line = (a, b, f, n) => (b <= a ? '' : Array.from({ length: n + 1 }, (_, i) => { const x = a + ((b - a) * i) / n; return `${i ? 'L' : 'M'}${X(x).toFixed(1)},${Y(f(x)).toFixed(1)}`; }).join('')), ea = est ? Math.max(lo, est.lo - 4 * BN.sd) : 0, eb = est ? Math.min(hi, est.hi + 4 * BN.sd) : 0, epk = est ? Math.max(...Array.from({ length: 121 }, (_, i) => est.dens(ea + ((eb - ea) * i) / 120))) : 0;
  const ymax = Math.max(0.05, ...bars.map((b) => b[1]), ...fc.map((f) => dens(f.mean, f.sd, f.mean)), act ? dens(act.mean, act.sd, act.mean) : 0, epk) * 1.04, tk = ticksOf(0, ymax, 4), Y = (v) => top + ph - (v / ymax) * ph, base = top + ph;
  const curve = (mu, sd) => line(Math.max(lo, mu - 4 * sd), Math.min(hi, mu + 4 * sd), (x) => dens(mu, sd, x), 70);
  let g = `<defs><pattern id="bn-hat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="bn-hb"/><path d="M0 0V6" class="bn-hl"/></pattern></defs>`;
  cls.forEach((c) => { g += `<rect x="${X(c).toFixed(1)}" y="${top}" width="${(X(c + BN_W) - X(c)).toFixed(1)}" height="${ph}" class="bn-band${c === BN.target ? ' on' : ''}"/>`; });
  g += tk.out.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="bn-g"/><text x="${ml - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="bn-ax">${Math.round(v * 100)}%</text>`).join('');
  cls.concat(hi).forEach((c) => { g += `<line x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${top}" y2="${base + 5}" class="bn-cl"/>`; });
  const bw = pw / (hi - lo) - 2;
  bars.forEach(([w, s]) => { if (s < 0.0005) return; g += `<path d="M${(X(w) + 1).toFixed(1)},${base}V${(Y(s) + 3).toFixed(1)}q0,-3 3,-3h${Math.max(0, bw - 6).toFixed(1)}q3,0 3,3V${base}z" class="bn-bar ${act.kind}"/>`; });
  if (act) g += `<path d="${curve(act.mean, act.sd)}" class="bn-fit"/>`;
  fc.forEach((f) => { const d = curve(f.mean, f.sd); if (!d) return; const a = Math.max(lo, f.mean - 4 * f.sd), b = Math.min(hi, f.mean + 4 * f.sd); g += `<path d="${d}L${X(b).toFixed(1)},${base}L${X(a).toFixed(1)},${base}z" class="bn-fa k-${BN_COL[f.i]}"/><path d="${d}" class="bn-fc k-${BN_COL[f.i]}"/>`; });
  if (est) g += `<path d="${line(ea, eb, est.dens, 160)}" class="bn-es"/>`;
  g += LB.draw(Y);
  cls.forEach((c) => { g += `<text x="${((X(c) + X(c + BN_W)) / 2).toFixed(1)}" y="${base + 18}" text-anchor="middle" class="bn-cn${c === BN.target ? ' on' : ''}">${c}</text>`; if (!sm && cls.length <= 7) g += `<text x="${((X(c) + X(c + BN_W)) / 2).toFixed(1)}" y="${base + 32}" text-anchor="middle" class="bn-ax">${c}–${(c + BN_W - 0.01).toFixed(2)} Wp</text>`; });
  if (dotH) { const qm = Math.max(...act.dots.map((r) => r.q)), y = base + 52; g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" class="bn-g"/>`; act.dots.forEach((r) => { g += `<circle cx="${X(r.tp).toFixed(1)}" cy="${y}" r="${(3 + 5 * Math.sqrt(r.q / qm)).toFixed(1)}" fill="${PC_COL[r.l]}" class="bn-pt" ${tipAttr([`${dcDY(r.d)}, ${r.l}`, `PP ${r.pp}, ${r.cu}`, `${nIN(r.q)} modules, average ${r.tp.toFixed(1)} W${BN.delta ? `, ${r.raw.toFixed(1)} W without the bias` : ''}`, `Cell ${pctS(r.ef)}, nameplate ${r.lb} Wp`])}/>`; }); }
  cls.forEach((c) => { const a = act ? act.share(c, c + BN_W) : null, pp = act && act.dots.length ? [...new Set(act.dots.filter((r) => bnIn(r.tp, BN.sd, c, c + BN_W) > 0.02).map((r) => r.pp))] : []; g += `<rect x="${X(c).toFixed(1)}" y="${top}" width="${(X(c + BN_W) - X(c)).toFixed(1)}" height="${ph + 34}" class="hit" tabindex="0" ${tipAttr([`${c} bin: ${c}.00 to ${(c + BN_W - 0.01).toFixed(2)} Wp`, a != null ? `Recorded: ${bnP(a)}, ${nIN(Math.round(a * act.n))} modules` : '', est ? `Estimated: ${bnP(est.share(c, c + BN_W))}` : '', ...fc.map((f) => `${bnName(f.i)}: ${bnP(f.share(c, c + BN_W))}`), pp.length ? `PP ${pp.slice(0, 8).join(', ')}${pp.length > 8 ? ` +${pp.length - 8}` : ''}` : ''])}/>`; });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`Module power by ${BN_W} Wp bin: ${labs.map((l) => (l.s ? `${l.t}, ${l.s}` : l.t)).join('; ')}`)}">${g}</svg>`;
  const D = bnDates(rs), bi = BN.delta ? `, delta bias ${sgn(BN.delta, 1)} W` : '', kind = act0 ? { book: `Recorded ${bnSpanT(D.a, D.b)} (daily averages, σ ${BN.sd} W${bi})`, list: `Recorded, module by module${bi}`, fake: `MADE-UP modules, not production${bi}` }[act0.kind] : BN.src === 'book' && D.lo ? `No production${BN.pp === 'ALL' ? '' : ` of PP ${BN.pp}`} ${D.a === D.b ? 'on' : 'from'} ${bnSpanT(D.a, D.b)}. ${bnNear(D)}` : 'No recorded data in this view';
  const odd = fc0.filter((f) => BN_FMT[f.b.v.fmt].ff !== BN.ff).map((f) => bnName(f.i));
  const tg = (k, on, ic, t) => `<button type="button" class="bn-tg" data-bnhide="${k}" aria-pressed="${on}" title="${on ? 'Hide in the charts' : 'Show in the charts'}"><i class="${ic}"></i><span>${t}</span></button>`;
  $('#bn-leg').innerHTML = `<div class="bn-leg" role="group" aria-label="Shown in the charts">${act0 ? tg('rec', !!act, `lb ${act0.kind}`, esc(kind)) : `<span>${esc(kind)}</span>`}${est0 ? tg('est', !!est, 'lc est', 'Estimated from the BOM by the CTM engine') : ''}${fc0.map((f) => tg(f.i, !f.b.hide, `lc k-${BN_COL[f.i]}`, `${bnName(f.i)}${f.b.name ? `: ${esc(f.b.name)}` : ''}`)).join('')}</div><div class="bn-leg k">${act ? '<span><i class="lf"></i>Normal fit of the recorded power</span>' : ''}${dotH ? '<span>● Each PP-day’s recorded average</span>' : ''}<span class="u">Height: share of modules per 1 W</span></div>${odd.length ? `<div class="bn-note">${odd.length > 1 ? `${odd.slice(0, -1).join(', ')} and ${odd[odd.length - 1]} are` : `${odd[0]} is`} for a different module than the one shown, so don’t compare ${odd.length > 1 ? 'them' : 'it'} with the recorded power.</div>` : ''}`;
  bnTable(act0, est0, fc0, cls); bnMoney(est0, fc0); bnCtmD(act, est, fc, act0, est0); bnDays(rs, lo, hi, est0);
  const byE = $('#bn-by'), sv = STORE.get('forecast', 'settings'); if (byE) byE.textContent = BN.delta && sv && +sv.delta === BN.delta && sv.by ? `Bias saved by ${sv.by}, ${atT(sv.at)}. ` : '';
  const big = $('#bn-big'); if (big && fc0[BN.cur]) { big.textContent = `${fc0[BN.cur].mean.toFixed(1)} W`; $('#bn-ctm').textContent = bnCtm(fc0[BN.cur], fc0[BN.cur].b); }
  const fit = $('#bn-fit'), by = est0; if (fit) { fit.disabled = !act0 || !by; fit.title = act0 && by ? `Recorded ${(act0.mean - BN.delta).toFixed(1)} W without the bias, estimated ${by.mean.toFixed(1)} W` : 'Needs recorded data'; }
}
// Labels over a plot, each with a line to its peak: side by side where they fit, else one under the other.
function bnLabs(labs, X, W, mr, ch = 6.7) {
  labs.sort((a, b) => a.x - b.x).forEach((l) => { l.w = Math.max(l.t.length * ch, l.s ? l.s.length * 6.3 : 0) + 29; l.p = Math.min(W - mr - l.w / 2, Math.max(l.w / 2, X(l.x))); });
  const stack = labs.reduce((a, l) => a + l.w, 0) > W - mr, two = labs.some((l) => l.s);
  if (!stack) for (let n = 0; n < 80; n++) for (let q = 1; q < labs.length; q++) { const a = labs[q - 1], b = labs[q], o = (a.w + b.w) / 2 - (b.p - a.p); if (o > 0.5) { a.p = Math.max(a.w / 2, a.p - o / 2); b.p = Math.min(W - mr - b.w / 2, b.p + o / 2); } }
  return { top: stack ? Math.max(60, labs.length * 18 + 22) : two ? 78 : 54, draw: (Y) => { const lead = [], text = labs.map((l, n) => {
    const y = stack ? 12 + n * 18 : 18, w = stack ? l.w + (l.s ? l.s.length * 6.4 + 8 : 0) : l.w, p = stack ? Math.min(W - mr - w / 2, Math.max(w / 2, l.p)) : l.p, x0 = p - w / 2 + 6, y1 = stack || !l.s ? y + 6 : y + 23;
    lead.push(`<path d="M${(stack ? X(l.x) : p).toFixed(1)},${y1}L${X(l.x).toFixed(1)},${(Y(l.y) - 2).toFixed(1)}" class="bn-ld ${l.k}"/>`);
    return `<circle cx="${x0.toFixed(1)}" cy="${y - 4}" r="4" class="bn-dot ${l.k}"/><text x="${(x0 + 9).toFixed(1)}" y="${y}" class="bn-lb-t">${esc(l.t)}${l.s ? (stack ? `<tspan dx="7" class="bn-ct">${l.s}</tspan>` : `<tspan x="${(x0 + 9).toFixed(1)}" dy="16" class="bn-ct">${l.s}</tspan>`) : ''}</text>`;
  }).join(''); return lead.join('') + text; } };
}
// ---------- the CTM distribution: the same modules and the same engine runs, over the power of their cells ----------
const bnCdf = (cp, a, b) => cp.reduce((t, [q, c, s]) => t + q * bnIn(c, s, a, b), 0);
function bnGap(act, est) {
  const U = CTM.sd * 100, pt = (x) => `${Math.abs(x * 100).toFixed(2)} points`; if (!est) return '';
  const E = `the engine estimates <b>${pctS(est.ctm)}</b> from the BOM`;
  if (!act || !act.cp) return `For this production ${E}. ${act ? 'A module list holds power only, so it has no recorded CTM.' : BN.src === 'mes' ? 'The recorded CTM follows once the MES is connected.' : 'There is no recorded CTM in these dates.'}`;
  const d = +act.ctm.toFixed(4) - +est.ctm.toFixed(4), w = +act.mean.toFixed(1) - +est.mean.toFixed(1);   // as they are shown
  return `The line recorded <b>${pctS(act.ctm)}</b>${BN.delta ? `, the delta bias of ${sgn(BN.delta, 1)} W included` : ''}; for the same days, modules and cell efficiencies ${E}. The record is <b>${pt(d)}</b> ${d >= 0 ? 'higher' : 'lower'}${Math.abs(w) < 0.05 ? '' : w * d >= 0 ? `, or ${Math.abs(w).toFixed(1)} W per module` : `, while its power is ${Math.abs(w).toFixed(1)} W ${w > 0 ? 'higher' : 'lower'}`}. ${Math.abs(est.gap) >= 0.0002 ? `The workbook’s ${est.gap > 0 ? 'smaller' : 'larger'} cell sum alone ${est.gap > 0 ? 'adds' : 'takes'} about ${pt(est.gap)} ${est.gap > 0 ? 'to' : 'off'} the recorded figure. ` : ''}The engine itself is uncertain by about ±${U.toFixed(1)} points, so ${Math.abs(d) * 100 <= U ? 'a gap of this size says nothing about the BOM yet.' : 'this gap is more than the engine’s own uncertainty: check the BOM against the defaults below.'}`;
}
function bnCtmD(act, est, fc, act0, est0) {
  const box = $('#bn-ctmd'); if (!box) return; $('#bn-gap').innerHTML = bnGap(act0, est0); $('#bn-inp').textContent = est0 ? `What the estimate uses. ${bnFrom(est0)}` : '';
  const S = [...(act && act.cp ? [{ k: 'rec', l: act.kind === 'fake' ? 'Made-up' : 'Recorded', c: act.ctm, cp: act.cp }] : []), ...fc.map((f) => ({ k: `k-${BN_COL[f.i]}`, l: bnName(f.i), c: f.ctm, cp: [[1, f.ctm, f.sd / f.r.cellSum]] })), ...(est ? [{ k: 'est', l: 'Estimated', c: est.ctm, cp: est.cp }] : [])];
  if (!S.length) { box.innerHTML = '<p class="ctm-note">Everything is hidden. Switch a series on above the power chart.</p>'; return; }
  const B = 0.001, all = S.flatMap((x) => x.cp), G = 0.005; let lo = Math.floor(Math.min(...all.map(([, c, z]) => c - 3.2 * z)) / G) * G, hi = Math.ceil(Math.max(...all.map(([, c, z]) => c + 3.2 * z)) / G) * G; if (hi - lo < 3 * G) { lo -= G; hi += G; }
  const W = Math.max(300, box.clientWidth || 760), ml = 44, mr = 10, pw = W - ml - mr, X = (c) => ml + ((c - lo) / (hi - lo)) * pw, D = (cp, x) => B * cp.reduce((t, [q, c, z]) => t + (q * Math.exp(-0.5 * ((x - c) / z) ** 2)) / (z * 2.506628), 0);
  S.forEach((x) => { x.a = Math.max(lo, Math.min(...x.cp.map(([, c, z]) => c - 4 * z))); x.b = Math.min(hi, Math.max(...x.cp.map(([, c, z]) => c + 4 * z))); x.pts = Array.from({ length: 201 }, (_, i) => { const v = x.a + ((x.b - x.a) * i) / 200; return [v, D(x.cp, v)]; }); });
  const R0 = S.find((x) => x.k === 'rec'), bars = R0 ? Array.from({ length: Math.round((hi - lo) / B) }, (_, i) => [lo + i * B, bnCdf(R0.cp, lo + i * B, lo + (i + 1) * B)]) : [], ymax = Math.max(0.02, ...S.flatMap((x) => x.pts.map((q) => q[1])), ...bars.map((q) => q[1])) * 1.04, tk = ticksOf(0, ymax, 3);
  const LB = bnLabs(S.map((x) => ({ x: x.c, t: `${x.l} ${pctS(x.c)}`, s: '', k: x.k, y: D(x.cp, x.c) })), X, W, mr), top = LB.top, ph = 170, base = top + ph, H = base + 26, Y = (v) => base - (v / ymax) * ph, n = Math.round((hi - lo) / G), every = pw / n < 30 ? 3 : pw / n < 56 ? 2 : 1;
  let g = `<rect x="${ml}" y="${top}" width="${pw}" height="${ph}" class="bn-band"/>` + tk.out.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="bn-g"/><text x="${ml - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="bn-ax">${Math.round(v * 100)}%</text>`).join('');
  for (let i = 0; i <= n; i++) { const c = lo + i * G; g += `<line x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${top}" y2="${base + 5}" class="bn-cl"/>${i % every ? '' : `<text x="${X(c).toFixed(1)}" y="${base + 19}" text-anchor="${i === n ? 'end' : 'middle'}" class="bn-ax">${(c * 100).toFixed(1)} %</text>`}`; }
  const bw = pw * (B / (hi - lo)); bars.forEach(([c, v]) => { if (v > 0.0005) g += `<rect x="${(X(c) + 0.75).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${Math.max(0.5, bw - 1.5).toFixed(1)}" height="${(base - Y(v)).toFixed(1)}" rx="1.5" class="bn-bar ${act.kind}"/>`; });
  S.forEach((x) => { const d = x.pts.map(([v, y], i) => `${i ? 'L' : 'M'}${X(v).toFixed(1)},${Y(y).toFixed(1)}`).join(''); g += x.k === 'rec' ? '' : x.k === 'est' ? `<path d="${d}" class="bn-es"/>` : `<path d="${d}L${X(x.b).toFixed(1)},${base}L${X(x.a).toFixed(1)},${base}z" class="bn-fa ${x.k}"/><path d="${d}" class="bn-fc ${x.k}"/>`; });
  g += LB.draw(Y);
  for (let i = 0; i < n; i++) { const a = lo + i * G; g += `<rect x="${X(a).toFixed(1)}" y="${top}" width="${(X(a + G) - X(a)).toFixed(1)}" height="${ph + 22}" class="hit" tabindex="0" ${tipAttr([`CTM ${(a * 100).toFixed(1)} to ${((a + G) * 100).toFixed(1)} %`, ...S.map((x) => `${x.l}: ${bnP(bnCdf(x.cp, a, a + G))} of modules`)])}/>`; }
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`CTM distribution: ${S.map((x) => `${x.l} ${pctS(x.c)}`).join('; ')}`)}">${g}</svg>`;
}
function bnTable(act, est, fc, cls) {
  const N = BN.target > 0 && BN.mwp > 0 ? Math.round((BN.mwp * 1e6) / BN.target) : 0, T = BN.target;
  const rows = [...(act ? [{ k: 'rec', l: act.kind === 'fake' ? 'Made-up modules' : 'Recorded', s: `${nIN(act.n)} modules${act.pps.length ? `, PP ${act.pps.slice(0, 3).join(', ')}${act.pps.length > 3 ? ` +${act.pps.length - 3}` : ''}` : ''}`, m: act.mean, d: 1, c: act.ctm, sh: act.share, n: act.n }] : []), ...(est ? [{ k: 'est', l: 'Estimated', s: `CTM engine${est.pps.length === 1 ? `, PP ${est.pps[0]}` : `, ${est.pps.length} PPs`}`, m: est.mean, c: est.ctm, sh: est.share, n: N }] : []), ...fc.map((f) => ({ k: `k-${BN_COL[f.i]}`, l: bnName(f.i), s: f.b.name, m: f.mean, d: 1, c: f.ctm, sh: f.share, n: N }))];
  const cs = cls.filter((c) => rows.some((r) => r.sh(c, c + BN_W) > 0.0005));
  $('#bn-tabs').textContent = N ? `counts for the estimate and the BOMs are for ${nIN(BN.mwp, BN.mwp % 1 ? 1 : 0)} MWp at ${T} Wp, ${nIN(N)} modules` : '';
  $('#bn-tab').innerHTML = rows.length ? `<div class="tbl-wrap"><table class="bn-t"><thead><tr><th></th><th class="num">Average</th><th class="num">CTM</th>${cs.map((c) => `<th class="num${c === T ? ' on' : ''}">${c} Wp</th>`).join('')}<th class="num">${T} Wp or more</th></tr></thead><tbody>${rows.map((r) => { const up = r.sh(T, 9999); return `<tr><th scope="row"><i class="bn-dt ${r.k}"></i>${esc(r.l)}<small>${esc(r.s)}</small></th><td class="num">${r.m.toFixed(1)} W${BN.delta ? `<small class="bn-wo">${r.d ? `${(r.m - BN.delta).toFixed(1)} without bias` : 'no bias'}</small>` : ''}</td><td class="num">${Number.isFinite(r.c) ? pctS(r.c) : '–'}</td>${cs.map((c) => { const s = r.sh(c, c + BN_W); return `<td class="num hc" style="--s:${Math.round(Math.min(1, s) * 62)}%">${s > 0.0005 ? `<b>${bnP(s)}</b><small>${nIN(Math.round(s * r.n))}</small>` : '<span class="na">–</span>'}</td>`; }).join('')}<td class="num tot"><b>${bnP(up)}</b><small>${up < 0.9995 ? `${nIN(Math.round((1 - up) * r.n))} below` : 'none below'}</small></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="ctm-note">Add a BOM to see its share of modules in each bin.</p>';
}
// ---------- money beside the bins: what a BOM costs, and what its modules bring in ----------
// Cost and price in ₹/Wp. Cost counts on the nameplate wanted; a module is sold at the class of its bin (or, above the
// nameplate, as the nameplate if the order says so). Everything is per order of the size set above.
const inr = (x) => { const a = Math.abs(x), s = x < 0 ? '−' : ''; return a >= 1e7 ? `${s}₹${(a / 1e7).toFixed(2)} crore` : a >= 1e5 ? `${s}₹${(a / 1e5).toFixed(2)} lakh` : `${s}₹${nIN(Math.round(a))}`; };
function bnValue(share, cost) {   // of one module: { income, cost, margin, sold: average Wp sold, below }
  const T = BN.target, P = BN.price, L = BN.low || P; let inc = 0, sold = 0, below = 0; for (let c = T - 60; c <= T + 60; c += BN_W) { const s = share(c, c + BN_W); if (s < 1e-6) continue; const wp = c > T && BN.above === 'plate' ? T : c; inc += s * wp * (c < T ? L : P); sold += s * wp; if (c < T) below += s; }
  const k = Number.isFinite(cost) && cost > 0 ? cost * T : null; return { income: inc, mc: k, margin: k === null ? null : inc - k, sold, below };
}
function bnMoneyRows(est, fc) {
  const c0 = +((BN.cost || {})[BN.pp] || 0) || 0, rows = [...(est ? [{ k: 'est', l: 'Product as built', s: `estimate${BN.pp === 'ALL' ? '' : `, PP ${BN.pp}`}, no bias`, cost: c0, sh: est.share, id: 'est' }] : []), ...fc.map((f) => ({ k: `k-${BN_COL[f.i]}`, l: bnName(f.i), s: f.b.name || '', cost: +((f.b.cost || {}).c || 0) || 0, sh: f.share, id: String(f.i) }))].map((r) => ({ ...r, ...bnValue(r.sh, r.cost) }));
  const N = BN.target > 0 && BN.mwp > 0 ? Math.round((BN.mwp * 1e6) / BN.target) : 0, can = rows.filter((r) => r.margin !== null && !(BN.delta && r.id === 'est')), best = can.slice().sort((a, b) => b.margin - a.margin)[0]; return { rows, N, best, can, ref: can[0] };   // with a bias set, the BOMs carry it and the product as built doesn't: only like is set against like
}
function bnMoney(est, fc) {
  const box = $('#bn-money'); if (!box) return; const { rows, N, best, can, ref } = bnMoneyRows(est, fc), A = document.activeElement, on = A && box.contains(A) ? (A.dataset.cost ? `[data-cost="${A.dataset.cost}"]` : A.id ? `#${A.id}` : '') : '', two = can.length > 1, ro = bnCanSave() ? '' : ' disabled', any = BN.price > 0;
  const fld = (id, l, v, u, hint = '') => `<label class="dc-f">${l}<span class="bn-u"><input id="bn-${id}" data-money="${id}" inputmode="decimal" value="${v || ''}" placeholder="${hint}"${ro}><i>${u}</i></span></label>`;
  box.innerHTML = `<h4>Which BOM earns more <small>${N ? `${nIN(N)} modules, ${nIN(BN.mwp, BN.mwp % 1 ? 1 : 0)} MWp at ${BN.target} Wp` : 'set a nameplate and an order size above'}</small></h4>
    <div class="bn-set">${fld('price', 'Selling price', BN.price, '₹/Wp')}${fld('low', `Price below ${BN.target} Wp`, BN.low, '₹/Wp', BN.price ? String(BN.price) : 'same')}<label class="dc-f">Modules above ${BN.target} Wp are sold<select id="bn-above" data-money="above"${ro}><option value="own"${BN.above === 'own' ? ' selected' : ''}>at their own bin</option><option value="plate"${BN.above === 'plate' ? ' selected' : ''}>as ${BN.target} Wp</option></select></label></div>
    <div class="tbl-wrap"><table class="bn-t bn-m"><thead><tr><th></th><th>BOM cost, ₹/Wp</th><th class="num">Cost per module</th><th class="num">Sold per module</th><th class="num">Margin per module</th><th class="num">On the order</th><th class="num">${ref && two ? `Against ${esc(ref.l === 'Product as built' ? 'as built' : ref.l)}` : 'Difference'}</th></tr></thead><tbody>${rows.map((r) => `<tr${best && two && r === best && any ? ' class="best"' : ''}><th scope="row"><i class="bn-dt ${r.k}"></i>${esc(r.l)}<small>${esc(r.s)}</small></th><td><input class="bn-c" data-cost="${r.id}" inputmode="decimal" value="${r.cost || ''}" placeholder="enter" aria-label="BOM cost of ${esc(r.l)} in ₹/Wp"${ro}${r.id === 'est' && BN.pp === 'ALL' ? ' disabled title="Pick one PP to enter its cost"' : ''}></td><td class="num">${r.mc !== null ? `₹${nIN(Math.round(r.mc))}` : '–'}</td><td class="num">${any ? `₹${nIN(Math.round(r.income))}<small>${r.sold.toFixed(1)} Wp${r.below > 0.0005 ? `, ${bnP(r.below)} below ${BN.target}` : ''}</small>` : '–'}</td><td class="num">${any && r.margin !== null ? `<b>${inr(r.margin)}</b><small>${r.margin < 0 ? '−' : ''}${Math.abs(r.margin / r.sold).toFixed(2)} ₹/Wp</small>` : '–'}</td><td class="num">${any && r.margin !== null && N ? `<b>${inr(r.margin * N)}</b>` : '–'}</td><td class="num">${any && can.includes(r) && ref && r !== ref && N ? `${r.margin >= ref.margin ? '+' : ''}${inr((r.margin - ref.margin) * N)}` : '–'}</td></tr>`).join('')}</tbody></table></div>
    <p class="ctm-note">${!any ? 'Enter the selling price and the BOM cost of each case, both in ₹/Wp.' : !best ? 'Enter the BOM cost of each case in ₹/Wp.' : two ? `${esc(best.l)}${best.s && best.id !== 'est' ? ` (${esc(best.s)})` : ''} earns the most here. ` : ''}Cost counts on the ${BN.target} Wp wanted, income on the bin each module lands in${BN.delta ? '. The BOMs carry the delta bias and the product as built doesn’t, so the BOMs are compared with each other only' : ''}. A difference between two BOMs is firmer than one figure alone, which moves with the engine’s ±${Math.round(CTM.sd * 640)} W. Everyone with access sees these figures.</p>`;
  if (on) { const e = $(`#bn-money ${on}`); if (e) e.focus({ preventScroll: true }); }
}
function bnMoneySet(t) {
  if (t.dataset.money === 'above') { BN.above = t.value === 'plate' ? 'plate' : 'own'; bnSet({ above: BN.above }); return bnPaint(); }
  const v = String(t.value).trim().replace(',', '.'), n = v === '' ? 0 : +v, ok = Number.isFinite(n) && n >= 0 && n <= 200;
  if (!ok) { toast('Enter an amount in ₹/Wp, for example 14.5.'); return bnPaint(); }
  if (t.dataset.money) { BN[t.dataset.money] = n; bnSet({ [t.dataset.money]: n }); return bnPaint(); }
  if (t.dataset.cost === 'est') { BN.cost = { ...BN.cost, [BN.pp]: n }; bnSet({ cost: { [BN.pp]: n } }); } else { const b = BN.boms[+t.dataset.cost]; if (b) { b.cost = { c: n }; if (b.ex) b.ex = 0; bnKeep(b); } }
  bnPaint();
}
function bnDays(rs, lo, hi, est) {
  const D = bnDates(BN.src === 'list' ? [] : rs), all = rs.filter((r) => BN.src !== 'book' || (r.d >= D.a && r.d <= D.b)).sort((a, b) => b.d.localeCompare(a.d) || a.l.localeCompare(b.l)).map(bnOn), show = BN.more ? all.slice(0, 120) : all.slice(0, 7), W = 420, h = 38, sd = BN.sd, es = BN.hide.has('est') ? null : est;
  const X = (w) => ((w - lo) / (hi - lo)) * W, cls = []; for (let c = lo; c <= hi; c += BN_W) cls.push(c);
  const mini = (r) => { const n = 40, a = Math.max(lo, r.tp - 4 * sd), b = Math.min(hi, r.tp + 4 * sd); if (b <= a) return ''; const p = Array.from({ length: n + 1 }, (_, i) => { const x = a + ((b - a) * i) / n; return `${X(x).toFixed(1)},${(h - 2 - (h - 7) * Math.exp(-0.5 * ((x - r.tp) / sd) ** 2)).toFixed(1)}`; }).join(' '), top = 0.3989 / sd; let bars = ''; for (let w = Math.floor(a); w < b; w++) { const v = bnIn(r.tp, sd, w, w + 1); if (v > 0.002) { const y = (h - 7) * Math.min(1, v / top); bars += `<rect x="${(X(w) + 0.7).toFixed(1)}" y="${(h - 2 - y).toFixed(1)}" width="${(X(w + 1) - X(w) - 1.4).toFixed(1)}" height="${y.toFixed(1)}"/>`; } } return `<g fill="${PC_COL[r.l]}" fill-opacity=".38">${bars}</g><polyline points="${p}" fill="none" stroke="${PC_COL[r.l]}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`; };
  const eline = (r) => { if (!es) return ''; const w = es.of(r).w, a = Math.max(lo, w - 4 * sd), b = Math.min(hi, w + 4 * sd); return b <= a ? '' : `<polyline points="${Array.from({ length: 41 }, (_, i) => { const x = a + ((b - a) * i) / 40; return `${X(x).toFixed(1)},${(h - 2 - (h - 7) * Math.exp(-0.5 * ((x - w) / sd) ** 2)).toFixed(1)}`; }).join(' ')}" class="bn-es" vector-effect="non-scaling-stroke"/>`; };
  if (!all.length) { $('#bn-days').innerHTML = '<p class="ctm-note">No production in these dates.</p>'; return; }
  $('#bn-days').innerHTML = `<div class="tbl-wrap"><table class="bn-d"><thead><tr><th>Date</th><th>Line</th><th>PP no.</th><th class="num">Modules</th><th class="num">Cell eff.</th><th class="num">Average</th><th class="num">CTM</th><th class="bn-mx"><div>${cls.slice(0, -1).map((c) => `<span>${c}</span>`).join('')}</div></th><th class="num">In its own bin</th></tr></thead><tbody>${show.map((r) => { const lr = labProjOf(r.pp); return `<tr><td><button type="button" class="linkbtn" data-bnd="${r.d}" title="${BN.from === r.d && BN.to === r.d ? 'Show all dates again' : 'Show this day only'}">${dcD(r.d)}</button></td><td><i class="bn-ln" style="background:${PC_COL[r.l]}"></i>${r.l}</td><td>${lr ? `<button type="button" class="linkbtn" data-open="${esc(lr.id)}">${esc(r.pp)}</button>` : esc(r.pp)}</td><td class="num">${nIN(r.q)}</td><td class="num">${pctS(r.ef)}</td><td class="num"${BN.delta ? ` title="${r.raw.toFixed(1)} W without the delta bias"` : ''}><b>${r.tp.toFixed(1)} W</b>${es ? `<small class="bn-e">est. ${es.of(r).w.toFixed(1)} W</small>` : ''}</td><td class="num">${pctS(1 - r.loss)}${es ? `<small class="bn-e">est. ${pctS(es.of(r).ctm)}</small>` : ''}</td><td class="bn-mx"><svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" aria-hidden="true">${cls.map((c) => `<line x1="${X(c)}" x2="${X(c)}" y1="0" y2="${h}" class="bn-cl" vector-effect="non-scaling-stroke"/>`).join('')}<line x1="0" x2="${W}" y1="${h - 2}" y2="${h - 2}" class="bn-g" vector-effect="non-scaling-stroke"/>${mini(r)}${eline(r)}</svg></td><td class="num">${bnP(bnIn(r.tp, sd, r.lb, r.lb + BN_W))}<small> of ${r.lb}</small></td></tr>`; }).join('')}</tbody></table></div>${all.length > 7 ? `<button type="button" class="btn btn-ghost sm" data-bnmore>${BN.more ? 'Show fewer' : `Show all ${nIN(all.length)} PP-days`}</button>` : ''}`;
}

// ---------- module list ----------
function bnParse(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''))).filter((l) => l.some(Boolean)); if (!lines.length) return [];
  const hd = lines[0].map((c) => c.toLowerCase().replace(/[^a-z]/g, '')), ip = hd.findIndex((c) => /^(pmax|pmpp|pmp|power|pm|testedpower|wattage)/.test(c)), head = ip >= 0, col = head ? ip : -1, ipp = hd.findIndex((c) => /^pp/.test(c) && !/pmpp/.test(c)), id = hd.findIndex((c) => /date|time/.test(c));
  const out = [], iso = (s) => { let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[0]; m = /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  lines.slice(head ? 1 : 0).forEach((l) => (head ? [l[col]] : l).forEach((c) => { const p = parseFloat(c); if (p >= 250 && p <= 900) out.push({ p, pp: head && ipp >= 0 ? String(l[ipp] || '') : '', d: head && id >= 0 ? iso(l[id] || '') : '' }); }));
  return out.slice(0, 60000);
}
function bnUse(v, name, fake) { if (v.length < 10) { BN.listErr = 'No Pmax column with at least 10 values between 250 and 900 W was found.'; return renderPc(); } BN.listErr = ''; BN.list = { v, name, fake }; BN.src = 'list'; BN.from = BN.to = ''; renderPc(); }
function bnFake() { let s = 7; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, c = BN.target + 2.3; bnUse(Array.from({ length: 2000 }, () => ({ p: +(c + 1.9 * Math.sqrt(-2 * Math.log(u())) * Math.cos(6.2831853 * u())).toFixed(2), pp: '', d: '' })), 'made-up', true); }

// ---------- actions ----------
const bnCtm = (f, b) => `CTM ${pctS(f.ctm)}${BN.delta ? `, ${pctS(f.r.ctm)} without the bias` : ''}${b.ex ? ' · example' : ''}`;
const bnSideNow = () => { const s = $('#bn-side'); if (s) s.innerHTML = bnSide(); };
function bnTake(form) {   // reads the open question; returns an error text, or '' when every value is fine
  const b = BN.boms[BN.cur];
  for (const el of form.querySelectorAll('[data-bnf]')) {
    const k = el.dataset.bnf, f = BN_F[k]; let v = el.value.trim();
    if (!f.sel && !f.text) { const n = +v.replace(',', '.'); if (v === '' || !Number.isFinite(n) || n < f.min || n > f.max) return `${f.l}: enter a number from ${f.min} to ${f.max}${f.u && f.u !== 'no.' && f.u !== '0–1' ? ` ${f.u}` : ''}.`; v = f.pct ? +(n / 100).toFixed(6) : n; }
    if (b.v[k] !== v) { b.v[k] = v; b.src[k] = 'You entered'; if (b.ex) { b.ex = 0; b.name = ''; } if (k === 'fmt') Object.entries(BN_FMT[v].p).forEach(([x, y]) => { if (x === 'Nw' && b.src.Nw !== 'You entered') { b.v.Nw = y; b.src.Nw = 'Assumed, please check'; } }); }
  }
  return '';
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#bn-root button'); if (!b) return; const d = b.dataset;
  if (d.bnsrc) { BN.src = d.bnsrc; BN.from = BN.to = ''; BN.listErr = ''; return renderPc(); }
  if (d.bnd) { const one = BN.from === d.bnd && BN.to === d.bnd; BN.from = BN.to = one ? '' : d.bnd; return renderPc(); }
  if ('bnfull' in d) { BN.from = BN.to = ''; renderPc(); $('#bn-from').focus({ preventScroll: true }); return; }
  if ('bnmore' in d) { BN.more = !BN.more; return bnPaint(); }
  if ('bnfake' in d) return bnFake();
  if ('bnclear' in d) { BN.list = null; return renderPc(); }
  if ('bnpick' in d) return $('#bn-file').click();
  if ('bnuse' in d) return bnUse(bnParse($('#bn-paste').value), 'pasted values', false);
  if (b.id === 'bn-fit') { const { act, est } = bnData(); if (act && est) { BN.delta = +(est.mean - act.mean + BN.delta).toFixed(1); $('#bn-delta').value = BN.delta; bnSet({ delta: BN.delta }); bnPaint(); toast(`Delta bias set to ${sgn(BN.delta, 1)} W, so the recorded average meets the estimate. The BOMs moved with it.`); } return; }
  if (d.bnhide) { const k = d.bnhide; if (/^\d$/.test(k)) BN.boms[+k].hide = !BN.boms[+k].hide; else BN.hide[BN.hide.has(k) ? 'delete' : 'add'](k); bnPaint(); const n = $(`#bn-leg [data-bnhide="${k}"]`); if (n) n.focus({ preventScroll: true }); return; }
  if ('bnadd' in d) { const a = BN.boms[0]; BN.boms.push(a && !a.ex ? { name: '', v: { ...a.v }, src: { ...a.src } } : bnPrefill()); BN.boms[BN.boms.length - 1].fresh = 1; BN.cur = BN.boms.length - 1; BN.step = 0; }
  else if (d.bnbom) { BN.cur = +d.bnbom; BN.step = -1; }
  else if (d.bnstep) BN.step = +d.bnstep;
  else if ('bnback' in d) { BN.step -= 1; if (BN.step < 0 && BN.boms[BN.cur] && BN.boms[BN.cur].fresh) { BN.boms.splice(BN.cur, 1); BN.cur = Math.max(0, BN.cur - 1); } }   // Cancel on a new BOM takes it away again
  else if ('bndel' in d) { bnDrop(BN.boms[BN.cur]); BN.boms.splice(BN.cur, 1); BN.cur = Math.max(0, BN.cur - 1); BN.step = -1; }
  else return;
  BN.err = ''; bnSideNow(); bnPaint(); const f = $('#bn-side .bn-q input, #bn-side .bn-q select'); if (f) f.focus({ preventScroll: true });
});
// A date outside the PP's runs is left alone while it is being typed, and brought back inside when the field is left.
function bnSetDate(t, left) {
  const lo = t.min, hi = t.max, from = t.id === 'bn-from', D = bnDates(bnRows().filter((r) => r.ff === BN.ff && (BN.pp === 'ALL' || r.pp === BN.pp))); let v = t.value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { if (left) t.value = from ? D.a : D.b; return; }
  if (v < lo || v > hi) { if (!left) return; v = v < lo ? lo : hi; toast(`${BN.src === 'list' ? 'The list' : BN.pp === 'ALL' ? 'Production' : `PP ${BN.pp}`} runs from ${bnSpanT(lo, hi)}, so the ${from ? 'start' : 'end'} date is set to ${dcDY(v)}.`); }
  if (v === (from ? D.a : D.b)) { t.value = v; return; }
  BN.from = from ? v : D.a; BN.to = from ? D.b : v;
  if (BN.from > BN.to) { if (from) BN.to = v; else BN.from = v; }   // the other date moves along, so the range is that one day
  renderPc(); if (!left) { const n = $(`#${t.id}`); if (n) n.focus({ preventScroll: true }); }
}
document.addEventListener('focusout', (e) => { if (e.target.id === 'bn-from' || e.target.id === 'bn-to') { const t = e.target; if (t.isConnected) bnSetDate(t, true); } });
document.addEventListener('submit', (e) => { const f = e.target.closest('.bn-q'); if (!f) return; e.preventDefault(); BN.err = bnTake(f); if (!BN.err) bnKeep(BN.boms[BN.cur]); if (!BN.err) BN.step = BN.step >= BN_Q.length - 1 ? -1 : BN.step + 1; bnSideNow(); bnPaint(); const n = $('#bn-side .bn-q input, #bn-side .bn-q select'); if (n) n.focus({ preventScroll: true }); });
document.addEventListener('change', (e) => {
  const t = e.target; if (!t.closest || !t.closest('#bn-root')) return;
  if (t.id === 'bn-ff') { BN.ff = +t.value; BN.pp = ''; BN.from = BN.to = ''; BN.target = 0; if (BN.boms.every((b) => b.ex)) BN.boms = []; return renderPc(); }
  if (t.id === 'bn-pp') { BN.pp = t.value; BN.from = BN.to = ''; BN.target = 0; if (BN.boms.length && BN.boms.every((b) => b.ex)) BN.boms = []; return renderPc(); }
  if (t.id === 'bn-from' || t.id === 'bn-to') return bnSetDate(t, false);
  if (t.id === 'bn-sd' || t.id === 'bn-mwp') { const k = t.id.slice(3); t.value = BN[k]; bnSet({ [k]: BN[k] }); return; }
  if (t.id === 'bn-delta') { t.value = BN.delta; bnSet({ delta: BN.delta }); return; }   // an entry that can’t be used goes back to the bias in force
  if (t.dataset.cost || t.dataset.money) return bnMoneySet(t);
  if (t.id === 'bn-file') { const f = t.files && t.files[0]; t.value = ''; if (!f) return; (async () => { try { if (/\.xlsx$/i.test(f.name)) { const sh = await readXlsxBrowser(await f.arrayBuffer()); let best = []; sh.forEach((s) => { const v = bnParse(s.grid.map((r) => (r || []).join('\t')).join('\n')); if (v.length > best.length) best = v; }); bnUse(best, f.name, false); } else bnUse(bnParse(await f.text()), f.name, false); } catch (err) { BN.listErr = `That file couldn’t be read: ${err && err.message ? err.message : err}`; renderPc(); } })(); return; }
  const k = t.dataset.bnf;
  if (k === 'enc' || k === 'rear') { const b = BN.boms[BN.cur]; b.v[k] = t.value; b.src[k] = 'You entered'; if (b.ex) { b.ex = 0; b.name = ''; } if (k === 'enc' && BN_ENC[t.value]) { b.v.uv = BN_ENC[t.value][1]; b.src.uv = 'Typical for this type'; } if (!b.fresh) bnKeep(b); bnSideNow(); bnPaint(); }
});
document.addEventListener('input', (e) => {
  const t = e.target; if (!t.closest || !t.closest('#bn-root')) return;
  const n = +String(t.value).replace(',', '.').replace('−', '-'), ok = t.value.trim() !== '' && Number.isFinite(n);
  if (t.id === 'bn-name') { BN.boms[BN.cur].name = t.value.slice(0, 40); BN.boms[BN.cur].ex = 0; const b = BN.boms[BN.cur]; clearTimeout(BN.nameT); BN.nameT = setTimeout(() => { BN.nameT = 0; bnKeep(b); }, 700); return bnPaint(); }
  if (t.id === 'bn-delta' && (t.value.trim() === '' || (ok && Math.abs(n) <= 60))) BN.delta = t.value.trim() === '' ? 0 : n; else if (t.id === 'bn-sd' && ok && n >= 0.1 && n <= 20) BN.sd = n; else if (t.id === 'bn-target' && ok && n >= 250 && n <= 900) BN.target = bnCls(n); else if (t.id === 'bn-mwp' && ok && n > 0) BN.mwp = n; else return;
  bnPaint();
});
STORE.watch('forecast', () => { if (!$('#bn-root')) return; if (bnSync()) { ['delta', 'sd', 'mwp', 'price', 'low'].forEach((k) => { const e = $(`#bn-${k}`); if (e && e !== document.activeElement) e.value = BN[k]; }); if (BN.step < 0 && !BN.nameT) bnSideNow(); } bnPaint(); });
