// ===================== The BOM each production order (PP) was really built with =====================
// ppbom/<PP number>: makes, types and sizes of every part, from Line PPC's record (Excel) or typed here. The CTM engine's
// estimate uses it wherever a size or value is known; a PP that hasn't started can be entered with a plan.
const PB = [
  ['cell', 'Solar cell', [['eta', 'Efficiency', '%', { pct: 1, min: 20, max: 28 }]]],
  ['bus', 'Bus ribbon', [['we', 'Edge width', 'mm', { min: 2, max: 12 }], ['wc', 'Centre width', 'mm', { min: 2, max: 12 }], ['t', 'Thickness', 'mm', { min: 0.1, max: 0.6 }]]],
  ['ic', 'Cell interconnect (INTC)', [['n', 'Wires per cell', 'no.', { min: 5, max: 30 }], ['d', 'Diameter', 'mm', { min: 0.15, max: 0.5 }]]],
  ['fg', 'Front glass', [['ty', 'Type', '', { list: ['HTAR', 'AR'] }], ['tau', 'Transmittance', '%', { pct: 1, min: 88, max: 97 }]]],
  ['ef', 'Front encapsulant', [['ty', 'Type', '', { list: ['EPE', 'POE', 'EVA'] }], ['uv', 'UV cut-off', 'nm', { min: 280, max: 420 }]]],
  ['er', 'Rear encapsulant', [['ty', 'Type', '', { list: ['EPE', 'POE', 'EVA'] }]]],
  ['bg', 'Back glass', [['ty', 'Type', '', { list: ['Grid', 'Non-grid'] }]]],
  ['jb', 'Junction box', [['lc', 'Cable length', 'm', { min: 0.1, max: 3 }]]],
  ['fr', 'Frame', []], ['fx', 'Flux', []], ['rt', 'RTV sealant', []], ['po', 'Potting sealant', []],
];
const PB_P = Object.fromEntries(PB.map(([k, l, f]) => [k, { l, f }]));
const pbNum = (v, o) => { const n = +String(v ?? '').replace(',', '.'); if (String(v ?? '').trim() === '' || !Number.isFinite(n)) return null; const x = o.pct ? (n > 1.5 ? n / 100 : n) : n, lo = o.pct ? o.min / 100 : o.min, hi = o.pct ? o.max / 100 : o.max; return x >= lo - 1e-9 && x <= hi + 1e-9 ? +x.toFixed(6) : null; };
function bomOf(pp) {
  const d = pp && STORE.get('ppbom', pp); if (!d) return null; const o = { pp, plan: null, chg: String(d.chg || '').slice(0, 300), rem: String(d.rem || '').slice(0, 300), file: String(d.file || ''), at: d.at || '', by: d.by || '' };
  for (const [k, , fs] of PB) { const s = d[k] && typeof d[k] === 'object' ? d[k] : {}; o[k] = { mk: String(s.mk || '').slice(0, 60) }; fs.forEach(([f, , , c]) => { o[k][f] = c.list ? String(s[f] || '').slice(0, 30) : pbNum(s[f], c); }); }
  const p = d.plan; if (p && typeof p === 'object') o.plan = { l: PC_LINES.includes(p.l) ? p.l : '', ff: [132, 144, 156].includes(+p.ff) ? +p.ff : 132, lb: +p.lb >= 250 && +p.lb <= 900 ? bnCls(+p.lb) : null, qty: +p.qty > 0 ? Math.round(+p.qty) : null, start: isDay(p.start), cu: String(p.cu || '').slice(0, 60) }; return o;
}
const pbAny = (b) => !!b && PB.some(([k]) => Object.values(b[k]).some((v) => v !== '' && v !== null));
const pbCount = (b) => (b ? PB.filter(([k]) => k !== 'cell' && Object.values(b[k]).some((v) => v !== '' && v !== null)).length : 0);
// What the engine can use: sizes and values. A type or a make alone says nothing about watts, so those stay at the defaults.
const pbEngine = (b) => (b ? [b.bus.we, b.bus.wc, b.bus.t, b.ic.n, b.ic.d, b.fg.tau, b.ef.uv, b.jb.lc, b.bg.ty].filter((x) => x !== null && x !== '').length : 0);
const PB_RUN = new Map();
function bomRun(b, fmt, eta, lc) {
  const F = BN_FMT[fmt] || BN_FMT['G12R-132'], D = CTM.DEFAULTS, rear = bnRear(/non/i.test(b.bg.ty) ? 'plain' : 'grid'), p = { ...D, ...F.p, ...rear, eta: eta || b.cell.eta || D.eta, bin: 'Pre-cut', Lc: b.jb.lc || lc || D.Lc };
  if (b.fg.tau) p.Tcoa = b.fg.tau; if (b.ef.uv) p.uv = b.ef.uv; if (b.bus.we) p.bwe = b.bus.we; if (b.bus.wc) p.bwc = b.bus.wc; if (b.bus.t) p.bt = b.bus.t; if (b.ic.n) p.Nw = b.ic.n; if (b.ic.d) p.dw = b.ic.d;
  const key = JSON.stringify([fmt, p.eta, p.Lc, rear.Rg, p.Tcoa, p.uv, p.bwe, p.bwc, p.bt, p.Nw, p.dw]); if (!PB_RUN.has(key)) PB_RUN.set(key, CTM.run(p)); return PB_RUN.get(key);
}
const pbLow = (l) => (/^(JB|INTC)/.test(l) ? l : l.toLowerCase());
// The BOM of a PP as rows for reading: part, value, make, and whether the engine had to use its default
function pbRows(pp, ff, eta, mk, lc) {
  const b = bomOf(pp), P = { ...CTM.DEFAULTS, ...(Object.values(BN_FMT).find((f) => f.ff === ff) || { p: {} }).p }, m = (k) => (b && b[k].mk) || '', S0 = (v, dflt, known) => ({ v: known ? v : dflt, dflt: !known });
  const bus = b && b.bus.we && b.bus.t, ic = b && b.ic.n && b.ic.d, cab = (b && b.jb.lc) || lc;
  return [
    ['Solar cell', { v: eta ? pctS(eta) : b && b.cell.eta ? pctS(b.cell.eta) : '', dflt: false }, (b && b.cell.mk) || mk || ''],
    ['Bus ribbon', S0(bus ? `${b.bus.we}–${b.bus.wc || b.bus.we}–${b.bus.we} × ${b.bus.t} mm` : '', `${P.bwe}–${P.bwc}–${P.bwe} × ${P.bt} mm`, bus), m('bus')],
    ['INTC wire', S0(ic ? `${b.ic.n} × Ø${b.ic.d} mm` : '', `${P.Nw} × Ø${P.dw} mm`, ic), m('ic')],
    ['Front glass', S0(b ? [b.fg.ty, b.fg.tau ? pctS(b.fg.tau) : ''].filter(Boolean).join(', ') : '', pctS(P.Tcoa), b && b.fg.tau), m('fg')],
    ['Front encapsulant', S0(b ? [b.ef.ty, b.ef.uv ? `${b.ef.uv} nm` : ''].filter(Boolean).join(', ') : '', `${bnUvt(P.uv)}, ${P.uv} nm`, b && b.ef.uv), m('ef')],
    ['Rear encapsulant', { v: b ? b.er.ty : '', dflt: false }, m('er')],
    ['Back glass', S0(b ? b.bg.ty : '', 'Grid', b && b.bg.ty), m('bg')],
    ['JB cable', S0(cab ? `${cab} m` : '', `${P.Lc} m`, cab), m('jb')],
  ].map(([l, v, k]) => { const ty = b && ((l === 'Front glass' && b.fg.ty && !b.fg.tau && b.fg.ty) || (l === 'Front encapsulant' && b.ef.ty && !b.ef.uv && b.ef.ty)); return { l, v: ty ? `${ty}, ${v.v}` : v.v, dflt: v.dflt, mk: k }; });
}

// ---------- Excel: Line PPC's record in, the same record out ----------
const PB_SUB = [[/efficien/, 'eta'], [/edge/, 'we'], [/cent(re|er)/, 'wc'], [/thickness/, 't'], [/wires|number|\bno\.? of/, 'n'], [/diameter|dia\b|ø/, 'd'], [/transmitt/, 'tau'], [/uv/, 'uv'], [/cable|length/, 'lc'], [/type/, 'ty'], [/make|supplier|vendor/, 'mk']];
const pbPart = (g, s) => { const t = `${g} ${s}`.toLowerCase(); return /encapsul/.test(t) ? (/rear|back/.test(t) ? 'er' : 'ef') : /glass/.test(t) ? (/back|rear/.test(t) ? 'bg' : 'fg') : /interconnect|intc/.test(t) ? 'ic' : /bus/.test(t) ? 'bus' : /junction|\bjb\b/.test(t) ? 'jb' : /frame/.test(t) ? 'fr' : /flux/.test(t) ? 'fx' : /potting/.test(t) ? 'po' : /rtv|sealant/.test(t) ? 'rt' : /cell/.test(t) && !/cells ?\/|module/.test(t) ? 'cell' : ''; };
function pbParse(sheets) {
  for (const S0 of sheets) {
    const g = S0.grid || [], h = g.findIndex((r) => (r || []).filter((c) => /^pp\s*(no\.?|number|#)?$/i.test(String(c ?? '').trim())).length === 1 && (r || []).some((c) => /make|type|efficien/i.test(String(c ?? '')))); if (h < 0) continue;
    const head = g[h].map((c) => String(c ?? '').trim()), grp = []; let cur = ''; for (let i = 0; i < head.length; i++) { const x = String((g[h - 1] || [])[i] ?? '').trim(); if (x) cur = x; grp[i] = cur; }
    const ip = head.findIndex((c) => /^pp\s*(no\.?|number|#)?$/i.test(c)), map = []; head.forEach((s, i) => { if (i === ip || !s) return; if (/what changed/i.test(s)) return map.push([i, 'chg']); if (/^remarks?$/i.test(s)) return map.push([i, 'rem']); if (/production run|sign-off|changed during/i.test(grp[i])) return; const sub = PB_SUB.find(([re]) => re.test(s.toLowerCase())), k = pbPart(/^(efficiency|make|type)/i.test(s) ? grp[i] : `${grp[i]} ${s}`, ''); if (k && sub && (sub[1] === 'mk' || PB_P[k].f.some((f) => f[0] === sub[1]))) map.push([i, k, sub[1]]); });
    if (!map.some((m) => m[2])) continue; const out = new Map(), bad = [];
    g.slice(h + 1).forEach((r, n) => { const pp = (/^\s*(\d{5})\s*$/.exec(String((r || [])[ip] ?? '')) || [])[1]; if (!pp) return; const d = {}; map.forEach(([i, k, f]) => { const v = String(r[i] ?? '').trim(); if (!v || /^(-|–|na|n\/a|nil)$/i.test(v)) return; if (!f) { d[k] = v.slice(0, 300); return; } const c = f === 'mk' ? null : PB_P[k].f.find((x) => x[0] === f)[3], x = f === 'mk' ? v.slice(0, 60) : c.list ? (c.list.find((o) => o.toLowerCase() === v.toLowerCase()) || v.slice(0, 30)) : pbNum(v, c); if (x === null) { if (k === 'cell') return; bad.push(`PP ${pp}: ${PB_P[k].l}, “${v}”`); return; } (d[k] ||= {})[f] = x; }); out.set(pp, { ...(out.get(pp) || {}), ...d }); });
    if (out.size) return { rows: out, bad, sheet: S0.name || '', fields: new Set(map.filter((m) => m[2]).map((m) => `${m[1]}.${m[2]}`)).size };
  }
  throw new Error('No sheet with a “PP number” column and makes or types beside it was found.');
}
const pbHas = (d) => Object.entries(d).some(([k, v]) => k !== 'cell' && (typeof v === 'object' ? Object.keys(v).length : v));
async function pbImport(file) {
  const P = pbParse(await readXlsxBrowser(await file.arrayBuffer())), known = new Set(ppNos().map((p) => p.pp)), l = [...P.rows].filter(([, d]) => pbHas(d));
  return { ...P, name: file.name, list: l, empty: P.rows.size - l.length, unknown: l.filter(([pp]) => !known.has(pp)).map(([pp]) => pp), over: l.filter(([pp]) => pbAny(bomOf(pp))).length };
}
async function pbSave(imp) {
  let n = 0; for (const [pp, d] of imp.list) { if (await STORE.merge('ppbom', pp, { ...d, file: imp.name.slice(0, 120), at: new Date().toISOString(), by: whoAmI() }) === 'fail') { toast(storeErr()); return n; } n++; } return n;
}
async function pbExport() {
  const cols = PB.flatMap(([k, l, f]) => [[k, 'mk', l, 'Make'], ...f.map(([x, n, u, c]) => [k, x, l, `${n}${u && u !== 'no.' ? ` (${u})` : ''}`, c])]), ps = ppNos().sort((a, b) => a.a.localeCompare(b.a)), planned = STORE.all('ppbom').filter((d) => d.plan && !ps.some((p) => p.pp === d._id));
  const pre = ['PP number', 'Line', 'First run', 'Last run', 'Customer', 'Cells / module', 'Nameplate (Wp)', 'Modules tested', 'CTM recorded'], N = pre.length, val = (b, [k, f, , , c]) => { const v = b ? b[k][f] : ''; return v === '' || v === null || v === undefined ? { v: '', s: c && c.pct ? 'inp' : c && !c.list ? 'in3' : 'in' } : { v, s: c && c.pct ? 'inp' : c && !c.list ? 'in3' : 'in' }; };
  const rows = [[{ v: 'BOM of each production order (PP), SolA lines LN-4, LN-5, LN-6', s: 'title' }], [{ v: 'Yellow columns: fill in, one row per PP. Then import this file in the dashboard under Line-wise CTM data, “Import BOM record”. Other columns come from the daily CTM workbook.', s: 'note' }], [], [{ v: 'From the daily CTM workbook', s: 'g' }, ...Array(N - 1).fill({ v: '', s: 'g' }), ...cols.map((c, i) => ({ v: i && cols[i - 1][0] === c[0] ? '' : c[2], s: 'g' })), { v: 'If it changed during the run', s: 'g' }, { v: '', s: 'g' }], [...pre.map((h) => ({ v: h, s: 'h' })), ...cols.map((c) => ({ v: c[3], s: 'h' })), { v: 'What changed, from which date', s: 'h' }, { v: 'Remarks', s: 'h' }]]; rows[4].h = 32;
  ps.forEach((p) => { const st = ppStat(p.pp), b = bomOf(p.pp) || { ...bomBlank() }; if (!b.cell.mk) b.cell.mk = st.mk; if (!b.cell.eta) b.cell.eta = +((st.eta[0] + st.eta[1]) / 2).toFixed(4); rows.push([p.pp, st.lines.join(', '), st.a, st.b, st.cu, { v: st.ff, s: 'n' }, st.lb.join('/'), { v: st.n, s: 'n' }, { v: +st.ctm.toFixed(5), s: 'p' }, ...cols.map((c) => val(b, c)), { v: b.chg, s: 'in' }, { v: b.rem, s: 'in' }]); });
  planned.forEach((d) => { const b = bomOf(d._id); rows.push([d._id, b.plan.l, b.plan.start || '', '', b.plan.cu, { v: b.plan.ff, s: 'n' }, String(b.plan.lb || ''), b.plan.qty ? { v: b.plan.qty, s: 'n' } : '', '', ...cols.map((c) => val(b, c)), { v: b.chg, s: 'in' }, { v: b.rem, s: 'in' }]); });
  const merge = [`A4:${xlCol(N - 1)}4`]; let i = 0; while (i < cols.length) { let j = i; while (j + 1 < cols.length && cols[j + 1][0] === cols[i][0]) j++; if (j > i) merge.push(`${xlCol(N + i)}4:${xlCol(N + j)}4`); i = j + 1; } merge.push(`${xlCol(N + cols.length)}4:${xlCol(N + cols.length + 1)}4`);
  const last = rows.length + 60, lists = cols.map((c, n) => (c[4] && c[4].list ? [`${xlCol(N + n)}6:${xlCol(N + n)}${last}`, c[4].list.join(',')] : null)).filter(Boolean);
  return xlsxFile([{ name: 'PP BOM record', cols: [10, 12, 12, 12, 18, 9, 11, 10, 10, ...cols.map((c) => (c[1] === 'mk' ? 20 : 12)), 34, 28], rows, freeze: [1, 5], filter: `A5:${xlCol(N + cols.length + 1)}${rows.length}`, merge, lists }]);
}
const bomBlank = () => Object.fromEntries([['chg', ''], ['rem', ''], ...PB.map(([k, , f]) => [k, { mk: '', ...Object.fromEntries(f.map((x) => [x[0], x[3].list ? '' : null])) }])]);
