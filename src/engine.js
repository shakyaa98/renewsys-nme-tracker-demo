// ===================== Which CTM engine is in use =====================
// The built-in engine is CTM_Fundamentals_Model.xlsx and never leaves the page. Someone with the right can put a revised
// workbook in its place: engine/<version> holds what was read from the file (src/ctm-book.js), engine/use names the one in
// use. A saved workbook that is missing or no longer gives its own result is not used: the built-in one is, and the page says so.
const ENG = { id: '', eng: null, err: '', sig: null, ready: false, mine: '', own: 'G12R-132', files: new Map(), t: null };
const ENG_FILE = 'CTM_Fundamentals_Model.xlsx', ENG_KEEP = 10, ENG_LAY = ['W', 'L', 'cuts', 'cols', 'rows', 'par', 'ML', 'MW', 'Nw'], ENG_FMT0 = Object.fromEntries(Object.entries(BN_FMT).map(([k, f]) => [k, { ...f.p }]));
const engVers = () => STORE.all('engine').filter((d) => d._id !== 'use' && d.file).sort((a, b) => String(b.at).localeCompare(String(a.at)));
const engNow = () => (ENG.id ? STORE.get('engine', ENG.id) || null : null), engDay = (iso) => atT(iso).split(',')[0];
const engFile = () => (engNow() || { file: ENG_FILE }).file, engName = () => { const v = engNow(); return v ? `${v.file} (uploaded ${engDay(v.at)})` : ENG_FILE.replace('.xlsx', ''); };
const engLabel = (id) => { const v = id && id !== 'builtin' ? STORE.get('engine', id) : null; return v ? `${v.file}, uploaded ${engDay(v.at)}` : id && id !== 'builtin' ? 'an earlier upload' : 'the built-in workbook'; };
const engMod = (D) => `${Math.abs(D.L - 210) < 3 ? 'G12R' : Math.abs(D.L - 183.75) < 3 ? 'M10R' : `${D.W} × ${D.L} mm`} ${D.cols * D.rows} ${D.cuts === 2 ? 'half-cell' : `cells, 1/${D.cuts} cut`}`, engBase = () => { const D = CTM.DEFAULTS; return `Workbook values (${engMod(D)}, ${D.ML} × ${D.MW} mm)`; };

// ---------- putting an engine in place ----------
// The Inputs sheet describes one module. Its sizes serve that module; the other two on the lines keep the sizes they had.
function engLayout() {
  const D = CTM.DEFAULTS, L0 = { 'G12R-132': 210, 'M10R-144': 183.75, 'M10R-156': 183.75 }; ENG.own = Object.keys(BN_FMT).find((k) => D.cuts === 2 && BN_FMT[k].ff === D.cols * D.rows && Math.abs(D.L - L0[k]) < 3) || '';
  for (const k of Object.keys(BN_FMT)) BN_FMT[k].p = k === ENG.own ? {} : k === 'G12R-132' ? Object.fromEntries(ENG_LAY.map((x) => [x, CTM.BUILT[x]])) : { ...(ENG.own === 'G12R-132' ? {} : Object.fromEntries(ENG_LAY.map((x) => [x, CTM.BUILT[x]]))), ...ENG_FMT0[k] };
}
function engSet(eng) { ENG.eng = eng; CTM.use(eng); engLayout(); BN_RUNS.clear(); PB_RUN.clear(); PD.key = ''; BN.boms.forEach(bnFollow); }
function engWith(eng, fn) { const was = ENG.eng; engSet(eng); try { return fn(); } finally { engSet(was); } }   // a look at another engine; the one in use comes back
function engTake() {
  const u = STORE.get('engine', 'use') || {}, id = u.id && u.id !== 'builtin' ? u.id : '', d = id ? STORE.get('engine', id) : null, sig = `${id}|${d ? `${d.at}|${(d.book || '').length}` : ''}`; if (sig === ENG.sig) return false;
  ENG.sig = sig; ENG.err = ''; let eng = null;
  if (id) { try { if (!d || !d.book) throw new Error('its saved copy is missing'); eng = BOOK.make(JSON.parse(d.book)); const r = eng.run(); if (Math.abs(r.ctm - d.ctm) > 1e-9 || Math.abs(r.pmod - d.w) > 1e-6) throw new Error('it no longer gives the result it was saved with'); } catch (e) { eng = null; ENG.err = `“${(d && d.file) || 'The uploaded workbook'}” can’t be used: ${e.message}. The built-in engine is in use instead.`; } }
  ENG.id = eng ? id : ''; engSet(eng); return true;
}
function engPaint() {
  const A = document.activeElement, typing = A && A.closest && A.closest('#bn-root') && /INPUT|TEXTAREA|SELECT/.test(A.tagName), line = $('#eng-line');
  if ($('#bn-root')) { if (typing || BN.step >= 0) { if (line) line.innerHTML = engLine(); bnPaint(); pdPaint(); } else renderPc(); }
  if (S.view === 'ev' && typeof renderEv === 'function') renderEv(); if (S.view === 'npd' && typeof renderNpd === 'function' && !$('#bn-root')) renderNpd();
  const sec = $('#modal-root .ctm-sec'); if (sec && !CS) { const r = findRec(sec.dataset.rec); if (r && CTM_KEYS[r.key]) sec.outerHTML = ctmSection(r); } if (CS && $('#ctm-res')) $('#ctm-res').innerHTML = ctmResults(CS.doc);
}
STORE.watch('engine', () => {
  if (['loading', 'slow'].includes(STORE.state('engine')) && STORE.mode !== 'local') return; const first = !ENG.ready; ENG.ready = true;
  if (!engTake()) { const l = $('#eng-line'); if (l) l.innerHTML = engLine(); return; }
  engPaint(); const u = STORE.get('engine', 'use') || {}; if (!first && ENG.mine !== ENG.sig && !ENG.err) toast(`${u.by || 'A colleague'} changed the CTM engine to ${engLabel(u.id)}. The estimates here follow it.`, 9000); ENG.mine = '';
});

// ---------- the line in the forecast card, and the answer for Ask Agent ----------
function engLine() {
  const v = engNow(), may = canDecide('ctm'); return `<span class="eng-t"><b>CTM engine</b> ${esc(engFile())} <small>${v ? `uploaded${v.by ? ` by ${esc(v.by)}` : ''}, ${esc(engDay(v.at))}` : 'built in'}</small></span><button type="button" class="linkbtn" data-eng>${may ? (v ? 'Update or go back' : 'Update from Excel') : 'Show details'}</button>${ENG.err ? `<span class="eng-e" role="alert">${esc(ENG.err)}</span>` : ''}`;
}
function engAnswer() {
  const v = engNow(), r = CTM.run({}), n = engVers().length;
  return `The CTM engine in use is **${engFile()}**, ${v ? `uploaded${v.by ? ` by ${v.by}` : ''} on ${engDay(v.at)}${v.note ? ` (“${v.note}”)` : ''}` : 'the workbook built into this dashboard'}. For the module on its Inputs sheet (${engMod(CTM.DEFAULTS)}) it gives ${r.pmod.toFixed(1)} W from ${r.cellSum.toFixed(1)} W of cells, CTM ${pctS(r.ctm)}.\n\n${n ? `${n} workbook${n === 1 ? ' has' : 's have'} been uploaded so far; the built-in one is always there to go back to.` : 'No other workbook has been uploaded.'} It can be updated under Line-wise CTM data, “Update from Excel”, by: ${decidersOf('ctm').join(', ') || 'the admins'}.`;
}

// ---------- files ----------
async function engFile0() {
  const b64 = window.__NME_CTM_FILE__; if (b64) { const b = atob(b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  const r = await fetch(`${window.__NME_BASE__ || ''}/ctm/${ENG_FILE}`, { credentials: 'same-origin' }).catch(() => null); if (!r || !r.ok) throw new Error('the workbook is not on this server'); return new Uint8Array(await r.arrayBuffer());
}
const engHas = (id) => id === 'builtin' || ENG.files.has(id) || !!((STORE.get('engine', id) || {}).src || {}).url;
async function engDownload(id) {
  if (id === 'builtin') return saveFile(ENG_FILE, await engFile0(), XLSX_T); const d = STORE.get('engine', id); if (ENG.files.has(id)) return saveFile(d.file, ENG.files.get(id), XLSX_T);
  const u = String(d.src.url), r = /^\/[\w./-]*files\/[\w-]+$/.test(u) ? await fetch(u, { credentials: 'same-origin' }).catch(() => null) : null; if (!r || !r.ok) throw new Error('the file is not on this server any more'); return saveFile(d.file, new Uint8Array(await r.arrayBuffer()), XLSX_T);
}

// ---------- reading an upload: what it is, what it changes, what that does to the estimates ----------
const engBook = () => (ENG.eng ? ENG.eng.book : CTM_BOOK0);
function engFigures() {   // the module of the Inputs sheet, and the latest production orders
  const r = CTM.run({}), ps = ppNos().sort((a, b) => b.b.localeCompare(a.b) || b.q - a.q), ids = [...ps.slice(0, 6), ...[132, 144, 156].map((ff) => ps.find((p) => p.ff === ff)).filter(Boolean)].filter((p, i, l) => l.indexOf(p) === i).slice(0, 8);
  return { own: { w: r.pmod, ctm: r.ctm, cs: r.cellSum, mod: engMod(CTM.DEFAULTS), err: r.error }, sd: CTM.sd, pps: ids.map((p) => { const s = ppStat(p.pp); return { pp: p.pp, cu: s.cu, lb: s.lb.join('/'), w: s.ew, ctm: s.ectm }; }), fmts: Object.keys(BN_FMT).map((k) => [k, CTM.run({ ...CTM.DEFAULTS, ...BN_FMT[k].p, ...bnRear('grid') })]) };
}
async function engRead(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an .xlsx file. If yours is another type, save it as “Excel Workbook (.xlsx)” first.'); if (file.size > 30 * 1048576) throw new Error('The file is larger than 30 MB.');
  const buf = await file.arrayBuffer(); let z; try { z = await unzipBrowser(buf); } catch { throw new Error('The file can’t be opened as an Excel workbook. If it has a password, remove it first.'); }
  const x = await BOOK.extract(z, file.name), eng = BOOK.make(x.book), n = BOOK.check(eng, x.seen), r = eng.run();
  if (!(r.ctm > 0.5 && r.ctm < 1.3)) throw new Error(`The CTM of this workbook is ${pctS(r.ctm)}. Values from 50 to 130 % can be used.`); if (!(r.pmod > 50 && r.pmod < 2000)) throw new Error(`The module power of this workbook is ${r.pmod.toFixed(1)} W, which can’t be right for a module.`); if (!(x.book.inputs.find((i) => i[0] === 'eta')[1] < 0.5)) throw new Error('The cell efficiency (eta) has to be a fraction, for example 0.255.');
  const now = engFigures(), next = engWith(eng, () => ({ ...engFigures(), own_: ENG.own, rg: CTM.DEFAULTS.Rg })), bad = next.fmts.find(([, q]) => q.error || !(q.ctm > 0.5 && q.ctm < 1.3)); if (bad) throw new Error(`For the ${BN_FMT[bad[0]].l} this workbook gives no usable CTM${bad[1].error ? `: ${bad[1].error}` : ` (${pctS(bad[1].ctm)})`}.`);
  const d = BOOK.diff(engBook(), x.book), d0 = ENG.id ? BOOK.diff(CTM_BOOK0, x.book) : d, w = [], idle = x.note.idle.filter((s) => BOOK.NEED.includes(s) || !(engBook().inputs.find((i) => i[0] === s))), prod = Object.values(r.k).reduce((a, b) => a * b, 1), sy = (l) => l.map((s) => `${(x.book.inputs.find((i) => i[0] === s) || [])[2] || s} (${s})`).join(', ');
  if (idle.length) w.push(`No formula in this file uses ${sy(idle)}. Changing ${idle.length === 1 ? 'it' : 'them'} in a BOM will not change the estimate.`);
  if (Math.abs(prod - r.ctm) > 1e-9) w.push(`The factors listed on the Summary sheet multiply to ${pctS(prod)}, but its CTM is ${pctS(r.ctm)}. Check that the CTM formula covers every factor row. The dashboard uses the CTM as the file has it.`);
  if (d.plus.length) w.push(`New on the Inputs sheet: ${d.plus.map((i) => `${i.l || i.s} (${i.s})`).join(', ')}. The dashboard uses ${d.plus.length === 1 ? 'its value' : 'their values'} from the file for every BOM, because no BOM record has ${d.plus.length === 1 ? 'it' : 'them'}.`);
  if (d.minus.length) w.push(`No longer on the Inputs sheet: ${d.minus.map((i) => `${i.l || i.s} (${i.s})`).join(', ')}. CTM studies that set ${d.minus.length === 1 ? 'it' : 'them'} will not see a difference.`);
  if (x.note.fixedF.length) w.push(`${sy(x.note.fixedF)} ${x.note.fixedF.length === 1 ? 'is a formula' : 'are formulas'} on the Inputs sheet. The value Excel saved is used as the default.`);
  if (!next.own_) w.push(`The module on the Inputs sheet (${next.own.mod}) is none of the three on the lines. Its sizes are used in CTM studies; the estimates keep the known module sizes.`); else if (next.own_ !== ENG.own) w.push(`The Inputs sheet describes the ${BN_FMT[next.own_].l}. Its sizes and number of wires are used for that module; the other two keep theirs. All other values count for every module.`);
  if (next.rg < 0.3) w.push(`The gaps reflect ${next.rg} on the Inputs sheet, which is plain glass. For grid glass the dashboard keeps ${BN_REAR.grid[1]}.`); if (!x.book.sd) w.push(`The Summary sheet shows no standard deviation, so the uncertainty stays at ±${(CTM.sd * 100).toFixed(2)} points.`); if (!('k11' in r.k)) w.push('There is no factor k11, so CTM studies can’t add the light reflected by bus ribbons.');
  return { file: file.name, buf: new Uint8Array(buf), book: x.book, eng, n, r, d, d0, now, next, w };
}

// ---------- the dialog ----------
const engV = (v) => (v === null || v === undefined || v === '' ? 'blank' : typeof v === 'number' ? String(+v.toPrecision(7)) : String(v)), engU = (u) => (!u || /^(-|–|fraction|list)$/i.test(u) ? '' : ` ${u}`);
function engDiff(t) {
  const d = t.d; if (!d.count) return `<p>Inputs, spectral table and formulas are the same as in the engine in use. There is nothing to update.</p>`; const cut = (s, n = 160) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const inp = d.inputs.length ? `<div class="tbl-wrap"><table class="ttbl eg-t"><thead><tr><th>Input</th><th>Symbol</th><th class="num">In use</th><th class="num">New</th></tr></thead><tbody>${d.inputs.map((i) => `<tr><td>${esc(i.l || i.s)}</td><td>${esc(i.s)}</td><td class="num">${esc(engV(i.a) + engU(i.u))}</td><td class="num"><b>${esc(engV(i.b) + engU(i.u))}</b></td></tr>`).join('')}</tbody></table></div>` : '';
  const cells = d.cells.length ? `<ul class="eg-c">${d.cells.slice(0, 40).map((g) => { const x = g.l[0], more = g.l.length - 1; if (g.row) return `<li><b>${esc(g.sh)}: ${g.x ? 'row taken out' : 'new row'}, ${esc(g.row)}</b><span>${esc(g.l.map((c) => [c.head, g.x ? c.a : c.b]).filter(([, v]) => v && v[0] !== '=' && v !== 'empty').map(([h, v]) => `${h} ${v}`).join(', '))}</span></li>`; const name = g.l.length > 1 || (g.head && !/^(value|multiplier|power|change)/i.test(g.head)) ? `${g.head || `column ${g.col}`}${more ? `, ${g.l.length} rows` : `, ${x.label}`}` : `${x.label || x.k.slice(x.k.lastIndexOf('!') + 1)}${(t.book.out.k.find((q) => q[2] === x.k && q[1] !== x.label) || ['', ''])[1].replace(/^./, (c) => ` ${c}`)}`; return `<li><b>${esc(g.sh)}: ${esc(name)}</b> <small>${esc(x.k.slice(x.k.lastIndexOf('!') + 1))}${more ? ` to ${esc(g.l[g.l.length - 1].k.slice(x.k.lastIndexOf('!') + 1))}` : ''}</small>${g.x ? `<span>no longer used: <code>${esc(cut(x.a))}</code></span>` : g.n ? `<span>new: <code>${esc(cut(x.b))}</code></span>` : `<span><s>${esc(cut(x.a))}</s><br><code>${esc(cut(x.b))}</code>${more ? ` <small>in the first of these rows (${esc(x.label)})</small>` : ''}</span>`}</li>`; }).join('')}${d.cells.length > 40 ? `<li>…and ${d.cells.length - 40} more.</li>` : ''}</ul>` : '';
  return `${inp}${d.cells.length ? `<h4>${d.inputs.length ? 'Tables and formulas' : 'Changed in tables and formulas'}</h4>${cells}` : ''}`;
}
function engTry(t) {
  const may = canDecide('ctm'), dw = (a, b) => (Math.abs(b.w - a.w) < 0.05 && Math.abs(b.ctm - a.ctm) < 5e-5 ? 'no change' : `${sgn(b.w - a.w, 1)} W, ${sgn((b.ctm - a.ctm) * 100, 2)} points`), row = (l, a, b, s = '') => `<tr><th scope="row">${l}${s ? `<small>${esc(s)}</small>` : ''}</th><td class="num">${a.w.toFixed(1)} W<small>${pctS(a.ctm)}</small></td><td class="num"><b>${b.w.toFixed(1)} W</b><small>${pctS(b.ctm)}</small></td><td class="num">${dw(a, b)}</td></tr>`, back = ENG.id && !t.d0.count;
  return `<p class="eg-ok"><b>${esc(t.file)}</b> was read: ${t.n} formulas, and each gives the result Excel saved.</p>
    <section class="po-s"><h3>What it changes</h3>${engDiff(t)}</section>
    ${t.d.count ? `<section class="po-s"><h3>What that does to the estimated CTM</h3><div class="tbl-wrap"><table class="bn-t eg-e"><thead><tr><th></th><th class="num">In use</th><th class="num">New</th><th class="num">Difference</th></tr></thead><tbody>${row('Module on the Inputs sheet', t.now.own, t.next.own, t.now.own.mod === t.next.own.mod ? t.next.own.mod : `${t.now.own.mod}, then ${t.next.own.mod}`)}${t.next.pps.map((p, i) => row(`PP ${esc(p.pp)}`, t.now.pps[i], p, `${p.cu}, ${p.lb} Wp`)).join('')}</tbody></table></div><p class="ctm-note">Recorded CTM and “About to get” don’t use the engine and stay as they are.</p></section>` : ''}
    ${t.w.length ? `<section class="po-s"><h3>Please note</h3><ul class="pi-l">${t.w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
    ${!t.d.count ? '' : back ? `<p>This is the workbook already built into the dashboard.</p>${may ? '<button type="button" class="btn btn-primary" data-enguse="builtin">Use the built-in workbook</button>' : ''}` : may ? `<label class="drc-one eg-n">What was revised (optional)<input type="text" id="eg-note" maxlength="160" placeholder="e.g. Wire calibration from the September coupons"></label><div class="eg-a"><button type="button" class="btn btn-primary" data-engsave>Use this workbook</button><button type="button" class="btn btn-ghost" data-engdrop>Discard</button></div>` : '<p class="ctm-note">You can check a workbook here. To put it in use, ask one of the people named above.</p>'}`;
}
function engDialog(from) {
  opener = from || opener; ENG.t = null; const v = engNow(), r = CTM.run({}), l = engVers(), may = canDecide('ctm'), rows = [...l.map((d) => [d._id, d.file, `${d.by ? `${d.by}, ` : ''}${atT(d.at)}`, d.note || '', d.ctm, d.w, !!d.book]), ['builtin', ENG_FILE, 'Built in, always here', '', 0, 0, true]], b0 = l.length ? CTM.builtin({}) : null;
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal md" role="dialog" aria-modal="true" aria-labelledby="eg-h"><div class="bt-head"><div class="bt-ttl"><h2 id="eg-h">CTM engine</h2><div class="sub">The workbook whose formulas give the estimated CTM.</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll"><div class="po-w eg">
      ${ENG.err ? `<p class="bn-err" role="alert">${esc(ENG.err)}</p>` : ''}
      <section class="po-s"><h3>In use</h3><div class="po-k"><div class="g"><span>${esc(engFile())}</span><b>${pctS(r.ctm)}</b><small>${r.cellSum.toFixed(1)} W of cells, ${r.pmod.toFixed(1)} W module: ${esc(engMod(CTM.DEFAULTS))}</small></div></div>
        <p>${v ? `Uploaded${v.by ? ` by ${esc(v.by)}` : ''}, ${esc(atT(v.at))}.${v.note ? ` “${esc(v.note)}”` : ''}` : 'Built into the dashboard. It stays in use until someone uploads another workbook.'} ${engHas(ENG.id || 'builtin') ? `<button type="button" class="linkbtn" data-engdl="${ENG.id || 'builtin'}">Download it</button>` : ''}</p>
        <div class="aprs"><span class="apr">${may ? 'You can change the engine.' : `Changed by ${esc(decidersOf('ctm').join(', ') || 'the admins')}.`}${RIGHTS.admin ? ' <button type="button" class="linkbtn" data-approvers>Change who can</button>' : ''}</span></div></section>
      <section class="po-s"><h3>${may ? 'Update from Excel' : 'Check a workbook'}</h3><p>Download the workbook in use, change its inputs, spectral table or formulas in Excel, save it, and choose it here. You see what it changes before it takes effect.</p>
        <label class="slot">${ICON_UP}Choose the Excel file<input type="file" id="eg-f" accept=".xlsx" hidden></label>
        <details class="eg-k"><summary>What has to stay the same in the file</summary><ul class="pi-l"><li>The sheet names Inputs and Summary, and the symbols in the Symbol column of Inputs. Rows and sheets may move.</li><li>On Summary: the factor numbers (k3, k4 …) in column A, and the rows Cell, CTM POWER RATIO and Module power at STC.</li><li>New factors and new inputs are fine. A new factor needs its own k number and a place in the CTM formula.</li></ul></details>
        <div id="eg-r" class="eg-r" aria-live="polite"></div></section>
      ${l.length ? `<section class="po-s"><h3>All workbooks</h3><div class="tbl-wrap"><table class="ttbl eg-l"><thead><tr><th>Workbook</th><th>Uploaded</th><th class="num">Its own module</th><th></th></tr></thead><tbody>${rows.map(([id, f, w, note, c, p, ok]) => `<tr><td><b>${esc(f)}</b>${note ? `<small>${esc(note)}</small>` : ''}</td><td>${esc(w)}</td><td class="num">${pctS(id === 'builtin' ? b0.ctm : c)}<small>${(id === 'builtin' ? b0.pmod : p).toFixed(1)} W</small></td><td class="eg-b">${id === (ENG.id || 'builtin') ? '<span class="eg-on">In use</span>' : may && ok ? `<button type="button" class="btn btn-ghost sm" data-enguse="${esc(id)}">Use this one</button>` : ''}${engHas(id) ? `<button type="button" class="linkbtn" data-engdl="${esc(id)}">Download</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      ${histBox([['engine', 'use']], 'Changes of the engine')}</div></div></div></div>`;
  document.body.classList.add('md-open'); $('#modal-root [data-close].rowbtn').focus(); const root = $('#modal-root');
  root.onclick = async (e) => {
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) { ENG.t = null; return closeModal(); }
    const dl = e.target.closest('[data-engdl]'), use = e.target.closest('[data-enguse]'), sv = e.target.closest('[data-engsave]');
    if (dl) { dl.disabled = true; try { await engDownload(dl.dataset.engdl); } catch (err) { toast(`Couldn’t make the file: ${err.message || err}`); } dl.disabled = false; return; }
    if (e.target.closest('[data-engdrop]')) { ENG.t = null; $('#eg-r').innerHTML = ''; return; }
    if (use) { use.disabled = true; return engUse(use.dataset.enguse); }
    if (sv && ENG.t) { sv.disabled = true; sv.textContent = 'Saving…'; if (!(await engSave(ENG.t, ($('#eg-note') || {}).value || '')) && $('#eg-r') && ENG.t) { sv.disabled = false; sv.textContent = 'Use this workbook'; } }
  };
  root.onchange = async (e) => {
    const f = e.target.id === 'eg-f' && e.target.files[0]; if (!f) return; e.target.value = ''; const box = $('#eg-r'); ENG.t = null; box.innerHTML = '<p>Reading the workbook and calculating its formulas…</p>'; await new Promise((r2) => setTimeout(r2, 30));
    try { const t = await engRead(f); if (!$('#eg-r')) return; ENG.t = t; $('#eg-r').innerHTML = engTry(t); } catch (err) { if ($('#eg-r')) $('#eg-r').innerHTML = `<p class="bn-err" role="alert"><b>${esc(f.name)}</b> can’t be used. ${esc(err.message || err)}</p><p class="ctm-note">Nothing was changed; ${esc(engFile())} stays in use.</p>`; }
  };
}
async function engUse(id, quiet) {
  const d = id === 'builtin' ? null : STORE.get('engine', id); ENG.mine = `${d ? id : ''}|${d ? `${d.at}|${(d.book || '').length}` : ''}`;
  if (await STORE.put('engine', 'use', { id, at: new Date().toISOString(), by: whoAmI() }) === 'fail') { ENG.mine = ''; toast(storeErr()); if ($('#eg-h')) engDialog(); return false; }
  closeModal(); if (!quiet || !ENG.err) toast(ENG.err || `The estimated CTM now comes from ${engLabel(id)}.`, 7000); return true;
}
async function engSave(t, note) {
  const id = `v${Date.now().toString(36)}`; let src = null;
  if (STORE.mode === 'db') { const as = await assetsReady; if (as) { try { const f = await as.upload(new File([t.buf], t.file, { type: XLSX_T })); src = { id: f.id, url: f.url }; } catch { src = null; } } }   // the file itself, so colleagues can download it
  ENG.files.set(id, t.buf); const doc = { file: t.file.slice(0, 120), size: t.buf.length, note: note.trim().slice(0, 160), n: t.n, ctm: t.r.ctm, w: t.r.pmod, cell: t.r.cell, book: JSON.stringify(t.book), ...(src ? { src } : {}), at: new Date().toISOString(), by: whoAmI() };
  if (await STORE.put('engine', id, doc) === 'fail') { ENG.files.delete(id); toast(storeErr()); return false; }
  const old = engVers().filter((d) => d.book && d._id !== id && d._id !== ENG.id).slice(ENG_KEEP - 1); for (const d of old) await STORE.merge('engine', d._id, { book: '' });   // the last ten stay ready to use, older ones as files
  return engUse(id);
}
document.addEventListener('click', (e) => { const b = e.target.closest('button[data-eng]'); if (b) engDialog(b); });
