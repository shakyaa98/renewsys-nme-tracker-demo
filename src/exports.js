// ===================== Exports: the design formats in Word, tables in Excel =====================
// Word: the company's own files (data/formats/03.docx to 08.docx) are opened, filled with what is entered in the project and
// saved. When a format is reissued, replace the file there; the positions below follow the tables of Issue 01, Rev 01.
const FMT_B64 = window.__NME_FORMATS__ || null;   // the preview carries the files; on the server they are fetched
async function fmtFile(no) {
  if (FMT_B64 && FMT_B64[no]) { const b = atob(FMT_B64[no]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  const r = await fetch(`${window.__NME_BASE__ || ''}/formats/${no}.docx`, { credentials: 'same-origin' }).catch(() => null); if (!r || !r.ok) throw new Error('the format file is not on this server'); return r.arrayBuffer();
}
const FMT_NAME = { '03': 'Design_Planning', '04': 'Design_Input_Review', '05': 'Design_Review', '06': 'Design_Output', '07': 'Design_Verification', '08': 'Design_Validation' };
async function fmtFill(w, no, gi) {
  const D = await docxOpen(await fmtFile(no)), rm = npdState(w), T = D.tables(), day = (d) => (d ? dIN(d) : ''), prod = D.paras().filter((p) => wText(p).includes('Product:'));
  prod.forEach((p) => {   // the names take the room of some of the tabs between them, so both stay on one line
    const tabs = [...p.getElementsByTagNameNS(W_NS, 'tab')].filter((t) => t.parentNode.localName === 'r'), room = Math.ceil((w.t.length * 5.4) / 36) + Math.ceil(Math.max(0, rm.model.length * 5.4 - 30) / 36); wAfter(p, 'Product:', w.t); wAfter(p, 'Model No:', rm.model); tabs.slice(0, Math.max(0, Math.min(room, tabs.length - 1))).forEach((t) => t.remove());
  });
  const names = (tbl, r, eng, head) => { const cs = wKids(wKids(tbl, 'tr')[r], 'tc'); cs.forEach((c) => { wAfter(c, 'Engineer D & D:', eng); wAfter(c, 'Head D&D:', head); }); }, date = (tbl, d) => { const c = wCell(tbl, 0, 0), t = wText(c); wAfter(c, t.includes('DT.:') ? 'DT.:' : t.includes('DT:') ? 'DT:' : 'DT.', day(d)); }, col = (r) => wKids(wKids(r, 'tr')[0] || r, 'tc').length;
  const last = (tbl, r) => { const c = wKids(wKids(tbl, 'tr')[r], 'tc'); return c[c.length - 1]; };
  if (no === '03') { const t = T[T.length - 1], g = plcState(w); date(t, rm.pdate); g.gs.forEach((gd, i) => { const c = wKids(wKids(t, 'tr')[i + 2], 'tc'), n = c.length; wPut(c[n - 3], gd.resp); wPut(c[n - 2], day(gd.plan)); wPut(c[n - 1], gd.dec === 'go' ? day(gd.date) : ''); }); names(t, 7, rm.peng, rm.phead); }
  else if (no === '05') {
    [['05A', T[1]], ['05B', T[2]]].forEach(([k, t]) => { const d = recDoc(w, k, gi); date(t, d.date); d.rows.forEach((v, i) => wPut(last(t, i + 2), v)); wLine(t, 7, 'REMARKS:', d.remarks); wLine(t, 8, 'CONCLUSION:', d.concl); names(t, 9, d.eng, d.head); });
    const d = recDoc(w, '05G', gi), t = T[3]; date(t, d.date); wPut(last(t, 2), d.rows[0]); wLine(t, 3, 'REMARKS:', d.remarks); wLine(t, 4, 'CONCLUSION:', d.concl); names(t, 5, d.eng, d.head);
  } else {
    const d = recDoc(w, no, gi), t = T[0]; date(t, d.date);
    if (no === '04') { d.rows.forEach((v, i) => wPut(last(t, i + 2), v)); names(t, 8, d.eng, d.head); }
    if (no === '06') { d.rows.forEach((v, i) => wPut(last(t, 3 + i * 2), v)); names(t, 12, d.eng, d.head); }
    if (no === '07') { d.rows.forEach((v, i) => { const c = wKids(wKids(t, 'tr')[i + 2], 'tc'); wPut(c[c.length - 2], d.nos[i]); wPut(c[c.length - 1], v); }); names(t, 5, d.eng, d.head); }
    if (no === '08') { d.rows.forEach((v, i) => wPut(last(t, i + 2), v)); wLine(t, 6, 'VALIDATION RESULTS & REVIEW:', d.concl); names(t, 7, d.eng, d.head); }
  }
  return D.save();
}
// “REMARKS:” with lines below it: the entry goes on the first empty line under the label
function wLine(tbl, r, label, text) { if (!String(text || '').trim()) return; const tr = wKids(tbl, 'tr')[r], c = tr && wKids(tr, 'tc')[0]; if (!c) return; if (wKids(c, 'p').some((p) => !wText(p).trim())) wPut(c, text); else wAfter(c, label, text); }
const fmtOf = (k) => (k ? k.slice(0, 2) : '03');
async function fmtDownload(w, k, gi) { const no = fmtOf(k); await saveFile(`REN_${no}_${FMT_NAME[no]}_${fileSafe(w.t)}.docx`, await fmtFill(w, no, gi), DOCX_T); }
async function fmtAll(w) {   // the whole set of one project, for the design file
  const files = []; for (const no of Object.keys(FMT_NAME)) files.push([`REN_${no}_${FMT_NAME[no]}_${fileSafe(w.t)}.docx`, await fmtFill(w, no, PLC.gate)]); await saveFile(`Design_Records_${fileSafe(w.t)}.zip`, await zipBytes(files), 'application/zip');
}
const fmtBtn = (k, t) => `<button type="button" class="btn btn-ghost sm" data-fmt="${k}">${t}</button>`;
document.addEventListener('click', async (e) => {
  const b = e.target.closest('#plc [data-fmt]'); if (!b) return; const w = NPD_WS.find((x) => x.id === PLC.ws); if (!w) return; const was = b.textContent; b.disabled = true; b.textContent = 'Preparing…';
  try { if (b.dataset.fmt === 'all') await fmtAll(w); else await fmtDownload(w, b.dataset.fmt === '03' ? '' : b.dataset.fmt, PLC.gate); } catch (err) { toast(`Couldn’t make the Word file: ${err.message || err}`); } if (b.isConnected) { b.disabled = false; b.textContent = was; }
});

// ---------- Excel ----------
const xHead = (l) => l.map((h) => ({ v: h, s: 'h' })), xTop = (t, n) => [[{ v: t, s: 'title' }], [{ v: n, s: 'note' }], []];
async function xlEvals() {   // the evaluations as they are filtered on screen
  const l = R.filter(matches), rows = [...xTop('Material evaluations', `${l.length} of ${R.length}, as filtered on ${dIN(today())}. Tests are listed on the second sheet.`), xHead(['ID', 'BOM item', 'Item', 'Supplier', 'Plant', 'GRN / project', 'At the lab / GRN date', 'Change type', 'Status', 'Decision date', 'Reason', 'Decided by', 'Plan, days', 'Days so far', 'Tests done', 'Tests', 'Failed', 'Step']), ...l.map((r) => { const D = evDoc(r), c = tcount(r), g = progOf(r); return [r.id, MATRIX[r.key].label, { v: r.item, s: 'w' }, { v: r.vendor, s: 'w' }, plantOf(r), r.src === 'lab' ? r.pp : r.grn, r.rec, TYPES[r.type] ? TYPES[r.type].s : '', STATUS[r.st][0], r.dec, { v: (D.dec && D.dec.note) || '', s: 'w' }, (D.appr && D.appr.by) || '', plan(r) ? { v: plan(r), s: 'n' } : '', r.rec ? { v: cycle(r), s: 'n' } : '', { v: c.fin, s: 'n' }, { v: c.n, s: 'n' }, { v: c.fail, s: 'n' }, g.cur > 7 ? 'Complete' : `${g.cur} ${PSTEPS[g.cur - 1][0]}`]; })];
  const t = [...xTop('Tests of these evaluations', 'One line per test'), xHead(['ID', 'Item', 'Supplier', 'Test', 'Reference', 'Result', 'Report']), ...l.flatMap((r) => tests(r).map((x, i) => [r.id, { v: r.item, s: 'w' }, { v: r.vendor, s: 'w' }, { v: x.n, s: 'w' }, { v: x.ref || '', s: 'w' }, RES[r.res[i]][1], { v: (x.f && x.f.map((f) => f.split('/').pop()).join('; ')) || (x.file ? fname(x.file) : ''), s: 'w' }]))];
  return xlsxFile([{ name: 'Evaluations', cols: [13, 20, 38, 28, 8, 14, 14, 22, 15, 13, 30, 18, 9, 9, 9, 7, 7, 30], rows, freeze: [1, 4], filter: `A4:R${rows.length}` }, { name: 'Tests', cols: [13, 36, 28, 36, 30, 14, 44], rows: t, freeze: [1, 4], filter: `A4:G${t.length}` }]);
}
async function xlProjects() {
  const P = [...xTop('Projects', `NPD on the design stage gate process, CIP on DMAIC, ${dIN(today())}`), xHead(['Project', 'Title', 'Programme', 'Now in', 'Next gate', 'Target date', 'Lead', 'Next milestone', 'Launch / target', 'Status', 'Gates passed', 'Files']), ...NPD_WS.map((w) => { const s = npdState(w), g = plcState(w); return [w.full, { v: w.t, s: 'w' }, { v: w.prog.name, s: 'w' }, pjStage(w), g.nextG ? `${g.nextG.id}` : '', g.nextPlan, s.lead, { v: s.next, s: 'w' }, s.target ? fyQ(s.target) : '', s.status ? NPD_STATUS[s.status][0] : '', { v: g.passed, s: 'n' }, { v: g.nDocs, s: 'n' }]; })];
  const D = [...xTop('Stage documents of the NPD projects', `${DSG_DOC.no}, ${DSG_DOC.rev}`), xHead(['Project', 'Stage', 'No.', 'Document', 'Responsibility', 'Owner', 'Target date', 'Status', 'Remarks', 'Files']), ...NPD_WS.filter((w) => w.prog.kind === 'npd').flatMap((w) => { const g = plcState(w); return DSG.flatMap((S0, gi) => S0.items.map(([n, dept], i) => { const it = g.gs[gi].items[i]; return [`${w.full} ${w.t}`, `Stage ${S0.no}`, { v: i + 1, s: 'n' }, { v: n, s: 'w' }, dept, it.own, it.due, DST[it.st], { v: it.rem, s: 'w' }, { v: (g.gs[gi].docs[String(i)] || []).length, s: 'n' }]; })); })];
  return xlsxFile([{ name: 'Projects', cols: [10, 34, 24, 30, 16, 13, 18, 34, 16, 12, 10, 8], rows: P, freeze: [2, 4], filter: `A4:L${P.length}` }, { name: 'Stage documents', cols: [32, 10, 6, 48, 18, 20, 13, 14, 36, 7], rows: D, freeze: [1, 4], filter: `A4:J${D.length}` }]);
}
async function xlBins() {   // the bins, the money and the day-by-day list, as set on screen
  const { rs, act, est, fc } = bnData(), all = [...(act ? [['Recorded', act.mean, act.ctm, act.share, act.n]] : []), ...(est ? [['Estimated by the CTM engine', est.mean, est.ctm, est.share, null]] : []), ...fc.map((f) => [`${bnName(f.i)}${f.b.name ? `: ${f.b.name}` : ''}`, f.mean, f.ctm, f.share, null])], cs = []; for (let c = 540; c <= 760; c += BN_W) if (all.some((x) => x[3](c, c + BN_W) > 0.0005)) cs.push(c); const D = bnDates(rs), N = Math.round((BN.mwp * 1e6) / BN.target);
  const head = xTop(`Power bins, ${BN.pp === 'ALL' ? 'all PPs' : `PP ${BN.pp}`}`, `${D.lo ? bnSpanT(D.a, D.b) : ''}. Delta bias ${sgn(BN.delta, 1)} W, included in Recorded and in the BOMs, not in Estimated. Spread between modules ${BN.sd} W. CTM engine: ${engName()}.`), A = [...head, xHead(['', 'Average, W', 'CTM', 'Modules', ...cs.map((c) => `${c} Wp`), `${BN.target} Wp or more`]), ...all.map(([n, m, c, sh, q]) => [{ v: n, s: 'w' }, { v: +m.toFixed(2), s: 'n2' }, Number.isFinite(c) ? { v: +c.toFixed(5), s: 'p' } : '', { v: q || N, s: 'n' }, ...cs.map((x) => ({ v: +sh(x, x + BN_W).toFixed(5), s: 'p' })), { v: +sh(BN.target, 9999).toFixed(5), s: 'p' }])];
  const M = bnMoneyRows(est, fc), money = [...xTop('Which BOM earns more', `${nIN(M.N)} modules, ${BN.mwp} MWp at ${BN.target} Wp. Selling price ${BN.price || '–'} ₹/Wp, below the nameplate ${BN.low || BN.price || '–'} ₹/Wp.`), xHead(['', 'BOM cost, ₹/Wp', 'Cost per module, ₹', 'Income per module, ₹', 'Margin per module, ₹', 'Margin on the order, ₹']), ...M.rows.map((r, i) => { const n = 5 + i, ok = BN.price > 0 && r.cost; return [{ v: r.s ? `${r.l} (${r.s})` : r.l, s: 'w' }, r.cost ? { v: r.cost, s: 'in3' } : '', r.cost ? { f: `B${n}*${BN.target}`, v: r.mc, s: 'n2' } : '', BN.price ? { v: +r.income.toFixed(2), s: 'n2' } : '', ok ? { f: `D${n}-C${n}`, v: r.margin, s: 'n2' } : '', ok ? { f: `E${n}*${M.N}`, v: r.margin * M.N, s: 'n' } : '']; })];
  const inn = rs.filter((r) => r.d >= D.a && r.d <= D.b), days0 = [...xTop('Day by day', 'As recorded in the daily CTM workbook, without the delta bias; the engine’s estimate beside it'), xHead(['Date', 'Line', 'PP', 'Customer', 'Nameplate, Wp', 'Modules', 'Cell efficiency', 'Cell make', 'Average, W', 'CTM', 'Estimated, W', 'Estimated CTM']), ...inn.map((r) => { const e = est ? est.of(r) : null; return [r.d, r.l, r.pp, r.cu, { v: r.lb, s: 'n' }, { v: r.q, s: 'n' }, { v: r.ef, s: 'p' }, r.mk, { v: r.tp, s: 'n2' }, { v: 1 - r.loss, s: 'p' }, e ? { v: +e.w.toFixed(2), s: 'n2' } : '', e ? { v: +e.ctm.toFixed(5), s: 'p' } : '']; })];
  return xlsxFile([{ name: 'Bins', cols: [38, 11, 9, 10, ...cs.map(() => 9), 14], rows: A, freeze: [1, 4] }, { name: 'Money', cols: [38, 14, 18, 18, 18, 20], rows: money, freeze: [1, 4] }, { name: 'Days', cols: [13, 8, 9, 18, 11, 10, 10, 14, 11, 9, 12, 12], rows: days0, freeze: [3, 4], filter: `A4:L${days0.length}` }]);
}
const XL = { ev: ['Evaluations', xlEvals], npd: ['Projects', xlProjects], bins: ['Power_Bins', xlBins] };
document.addEventListener('click', async (e) => { const b = e.target.closest('button[data-xl]'); if (!b) return; const [n, f] = XL[b.dataset.xl], was = b.textContent; b.disabled = true; try { await saveFile(`${n}_${today()}.xlsx`, await f(), XLSX_T); } catch (err) { toast(`Couldn’t make the file: ${err.message || err}`); } b.disabled = false; b.textContent = was; });
