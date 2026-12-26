// ===================== Design stage gate process (NPD projects) =====================
// The stages, documents and review points are general examples. A company puts its own process here.
// Saved as gates/<project>_S1…S5 (items, decision, files) and design/<project>_<record>.
const DSG_DOC = { no: 'DOC-01', rev: 'example' };
const DSG = [
  { no: "I", t: "Idea check", d: "Is the idea worth a study: market, technology, cost.", rec: [], items: [["Technical check", "R&D"], ["Manufacturing check", "Manufacturing"], ["Business check", "Sales"], ["Plan for the next stage", "R&D"]] },
  { no: "II", t: "Concept and design", d: "Requirements, concept, first experiments, risks and the bill of materials.", rec: ["04", "05A", "05B", "06"], items: [["Requirements list", "R&D"], ["Concept drawings", "R&D"], ["Experiment plan", "R&D"], ["Material request", "Purchase"], ["Risk analysis (FMEA)", "R&D"], ["Component specifications", "R&D"], ["Draft BOM", "R&D"], ["Plan for the next stage", "R&D"]] },
  { no: "III", t: "Prototype", d: "Prototype modules, in-house tests and process trials.", rec: ["07"], items: [["Prototype report", "R&D"], ["In-house test report", "R&D"], ["Process trial report", "Manufacturing"], ["First customer opinion", "Sales"], ["Plan for the next stage", "R&D"]] },
  { no: "IV", t: "Qualification", d: "Reliability tests, outdoor data and launch preparation.", rec: ["08"], items: [["Reliability test plan", "R&D"], ["Reliability test report", "R&D"], ["Outdoor data", "R&D"], ["Launch plan", "Sales"], ["Plan for the next stage", "R&D"]] },
  { no: "V", t: "Launch", d: "Volume production and follow-up.", rec: [], items: [["Launch review", "Sales"], ["Production handover", "Manufacturing"], ["Follow-up plan", "R&D"]] },
];
// rows: [review point, optional?, hint]. two: the format has a test record number beside the result.
const DREC = {
  "04": { n: "Design input review", no: "DOC-04", col: ["Review point", "Result"], rows: [["Are the requirements complete and clear"], ["Can an earlier product be used as a starting point"], ["Are new equipment or people needed"], ["Which standards and regulations apply"], ["Other points", 1]] },
  "05A": { n: "Design review 1", no: "DOC-05", col: ["Review point", "Result"], remarks: 1, concl: "Conclusion", rows: [["Are the components rated for the duty"], ["Do the dimensions and clearances fit"], ["Are drawings and BOM complete"], ["Other points", 1]] },
  "05B": { n: "Design review 2", no: "DOC-05", col: ["Review point", "Result"], sub: "after changes", remarks: 1, concl: "Conclusion", rows: [["Are BOM and drawings accepted"], ["Feedback from purchasing"], ["Are all requirements met"], ["Other points", 1]] },
  "06": { n: "Design output", no: "DOC-06", col: ["Output", "Details"], rows: [["Calculations"], ["BOM"], ["Drawings"], ["Inspection and test plan"], ["Other points", 1]] },
  "07": { n: "Design verification", no: "DOC-07", col: ["Input", "Test results"], two: "Test record no.", rows: [["Visual and dimensions"], ["Electrical performance"], ["Other results", 1]] },
  "08": { n: "Design validation", no: "DOC-08", col: ["Input", "Remarks"], concl: "Validation results", rows: [["Does the product work as required"], ["Are the safety requirements met"], ["External test results or customer feedback"], ["In-house validation tests"]] },
  "05G": { n: "Design review, general", no: "DOC-05", col: ["", "Result"], opt: 1, remarks: 1, concl: "Conclusion", rows: [["Result"]] },
};
const DREC_REV = 'example';
const DST = { '': 'Not started', wip: 'In progress', prep: 'Prepared', rev: 'Reviewed', na: 'Not applicable' };
const DSG_METH = {
  name: 'the design stage gate process', long: `Design stage gate process`, dec: { go: 'Approved', hold: 'Hold', recycle: 'Rework', kill: 'Stop' },
  stages: DSG.map((s) => ({ n: s.t, no: s.no, d: s.d })),
  gates: DSG.map((s, i) => ({ id: `Stage Gate ${s.no}`, no: s.no, key: `S${i + 1}`, n: DSG[i + 1] ? `Approval for Stage ${DSG[i + 1].no}` : 'Approval for volume production', crit: [], docs: s.items.map((x) => x[0]), items: s.items, rec: s.rec })),
};
const isDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '');
const dsgItem = (x) => ({ own: String((x && x.own) || '').slice(0, 60), due: isDay(x && x.due), st: x && DST[x.st] ? x.st : '', rem: String((x && x.rem) || '').slice(0, 300) });
const dsgItems = (d, g) => (g.items || []).map((_, i) => dsgItem(d.items && typeof d.items === 'object' ? d.items[i] : null));
const dsgOk = (it) => it.st === 'rev' || it.st === 'na';
const dsgReady = (gd) => gd.items.filter(dsgOk).length;
const recKey = (k, gi) => (k === '05G' ? `05G_S${gi + 1}` : k);
function recDoc(w, k, gi) {
  const d = STORE.get('design', `${w.id}_${recKey(k, gi)}`) || {}, F = DREC[k], arr = (a, n) => F.rows.map((_, i) => String((Array.isArray(a) && a[i]) || '').slice(0, n));
  return { date: isDay(d.date), rows: arr(d.rows, 1500), nos: arr(d.nos, 80), remarks: String(d.remarks || '').slice(0, 1500), concl: String(d.concl || '').slice(0, 1500), eng: String(d.eng || '').slice(0, 60), head: String(d.head || '').slice(0, 60), at: isDay(d.at), by: String(d.by || '').slice(0, 60) };
}
// How far a record is: the points its format asks for, its date, its conclusion and the two names under it.
function recState(w, k, gi) {
  const F = DREC[k], d = recDoc(w, k, gi), parts = [...F.rows.map((r, i) => (r[1] ? null : !!d.rows[i].trim() && (!F.two || !!d.nos[i].trim()))).filter((x) => x !== null), ...(F.concl ? [!!d.concl.trim()] : []), !!d.date, !!d.eng.trim(), !!d.head.trim()];
  const n = parts.filter(Boolean).length, any = n > 0 || d.rows.some(Boolean) || d.nos.some(Boolean) || !!d.remarks;
  return { n, of: parts.length, done: n === parts.length, any, d };
}
const recChip = (s, opt) => `<span class="drc-st ${s.done ? 'ok' : s.any ? 'wip' : ''}">${s.done ? `Complete · ${esc(dIN(s.d.date))}` : s.any ? `${s.n} of ${s.of} filled` : opt ? 'Optional' : 'Not started'}</span>`;
const dsgRecs = (w) => DSG.flatMap((s, gi) => s.rec.map((k) => recState(w, k, gi)));
const dsgPlanned = (gd) => gd.items.filter((x) => x.own && x.due).length;

// ---------- the panel of one NPD project ----------
function dsgStats(w, s) {
  const i = s.stage, gd = s.gs[i], S0 = DSG[i], rs = dsgRecs(w);
  return `<div><span>Now</span><b>${s.done ? 'Volume production' : `Stage ${S0.no}`}</b><small>${s.done ? esc(s.life || 'All five stage gates approved') : `${esc(S0.t)}${s.flag === 'hold' ? ' · on hold' : s.flag === 'recycle' ? ' · rework' : s.flag === 'kill' ? ' · stopped' : ''}`}</small></div>
    <div><span>Next stage gate</span><b>${s.nextG ? esc(s.nextG.id) : '–'}</b>${s.nextG ? `<small>${esc(s.nextG.n)}${s.nextPlan ? `, target ${esc(dIN(s.nextPlan))}` : ''}</small>` : ''}</div>
    <div><span>Stage ${S0.no} documents</span><b>${dsgReady(gd)} of ${gd.items.length}</b><small>reviewed · ${s.nDocs} file${s.nDocs === 1 ? '' : 's'} on file</small></div>
    <div><span>Design records</span><b>${rs.filter((r) => r.done).length} of ${rs.length}</b><small>complete</small></div>`;
}
function dsgPlanning(w, s, rm) {
  return `<section class="dsp" aria-labelledby="dsp-t"><div class="dsp-h"><h3 id="dsp-t">Design planning</h3><span>DOC-03</span><span class="sp"></span>${fmtBtn('03', 'Word (03)')}${fmtBtn('all', 'All formats, 03 to 08')}</div>
    <form id="dsp-f"><table class="dsp-t"><thead><tr><th>Design stage</th><th>Responsibility</th><th>Target date</th><th>Completion date</th></tr></thead><tbody>
      ${DSG.map((x, i) => `<tr><td><button type="button" data-gate="${i}" aria-label="Open Stage ${x.no}, ${esc(x.t)}">Stage Gate ${x.no}</button></td><td><input data-pl="${i}|resp" maxlength="60" value="${esc(s.gs[i].resp)}" placeholder="Name or department" aria-label="Stage Gate ${x.no} responsibility"></td><td><input type="date" data-pl="${i}|plan" value="${esc(s.gs[i].plan)}" aria-label="Stage Gate ${x.no} target date"></td><td id="dsp-d${i}">${dsgDoneCell(s, i)}</td></tr>`).join('')}</tbody></table>
      <div class="dsp-s"><label>Planning date<input type="date" data-pr="pdate" value="${esc(rm.pdate)}"></label><label>Engineer D&amp;D<input data-pr="peng" maxlength="60" value="${esc(rm.peng)}"></label><label>Head D&amp;D<input data-pr="phead" maxlength="60" value="${esc(rm.phead)}"></label></div></form></section>`;
}
const dsgDoneCell = (s, i) => (s.gs[i].dec === 'go' ? `<b class="ok">${esc(dIN(s.gs[i].date))}</b>` : s.gs[i].dec ? esc(DSG_METH.dec[s.gs[i].dec]) : '<span class="na">Set on approval</span>');
function dsgRow(w, s, gi, i) {
  const [name, dept] = DSG[gi].items[i], it = s.gs[gi].items[i], files = s.gs[gi].docs[String(i)] || [], open = PLC.files.has(`${gi}|${i}`), ap = i === DSG[gi].items.length - 1 && gi < 4;
  return `<li class="dsi${dsgOk(it) ? ' ok' : ''}" id="dsi-${i}"><span class="dsi-n">${i + 1}</span><span class="dsi-t"><b>${esc(name)}</b>${ap ? `<button type="button" class="dsi-ap" data-gate="${gi + 1}">${dsgPlanned(s.gs[gi + 1])} of ${DSG[gi + 1].items.length} planned: open Stage ${DSG[gi + 1].no}</button>` : ''}</span><span class="dsi-r">${esc(dept)}</span>
    <label class="f-o"><em>Owner</em><input data-it="${i}|own" maxlength="60" value="${esc(it.own)}" placeholder="Owner" aria-label="Owner of ${esc(name)}"></label>
    <label class="f-d"><em>Target date</em><input type="date" data-it="${i}|due" value="${esc(it.due)}" aria-label="Target date of ${esc(name)}"></label>
    <label class="f-s"><em>Status</em><select data-it="${i}|st" aria-label="Status of ${esc(name)}">${Object.entries(DST).map(([k, l]) => `<option value="${k}"${it.st === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f-m"><em>Remarks</em><input data-it="${i}|rem" maxlength="300" value="${esc(it.rem)}" placeholder="Remarks" aria-label="Remarks on ${esc(name)}"></label>
    <button type="button" class="dsi-f" data-files="${gi}|${i}" aria-expanded="${open}" aria-controls="dsf-${i}" aria-label="Files for ${esc(name)}: ${files.length}">Files ${files.length}</button>
    <div class="dsi-x" id="dsf-${i}"${open ? '' : ' hidden'}>${docSlot(gi, String(i), files)}</div></li>`;
}
const dsgCount = (s, gi) => `${dsgReady(s.gs[gi])} of ${DSG[gi].items.length} reviewed · ${dsgPlanned(s.gs[gi])} with an owner and date`;
function dsgCards(w, gi) {
  return [...DSG[gi].rec, '05G'].map((k) => { const F = DREC[k], r = recState(w, k, gi); return `<li><button type="button" class="drc" data-rec="${k}"><span><b>${esc(F.n)}</b><small>${esc(F.no)}${F.sub ? ` · ${esc(F.sub)}` : ''}</small></span>${recChip(r, F.opt)}</button></li>`; }).join('');
}
function dsgOpenPts(w, s, gi) { const d = DSG[gi].items.length - dsgReady(s.gs[gi]), r = DSG[gi].rec.filter((k) => !recState(w, k, gi).done).length; return { d, r, t: [d ? `${d} document${d === 1 ? '' : 's'} not reviewed` : '', r ? `${r} design record${r === 1 ? '' : 's'} not complete` : ''].filter(Boolean).join(' and ') }; }
function dsgNote(w, s, gi) {
  const o = dsgOpenPts(w, s, gi), gd = s.gs[gi];
  return `${o.t ? `Still open: ${o.t}.` : `The documents have been prepared and reviewed by the respective departments. Stage ${DSG[gi].no} is complete.`}${gd.at ? ` Last saved ${esc(dIN(gd.at))}${gd.by ? ` by ${esc(gd.by)}` : ''}.` : ''}`;
}
function dsgStage(w, s) {
  const gi = PLC.gate, S0 = DSG[gi], g = s.m.gates[gi], gd = s.gs[gi];
  return `<section class="gd dsg-s" aria-labelledby="gd-t">
    <div class="gd-h"><h3 id="gd-t">Stage ${S0.no} · ${esc(S0.t)}</h3><span>${esc(S0.d)}</span></div>
    <div class="dsi-w"><h4>Action plan and documents <small id="dsg-cnt">${dsgCount(s, gi)}</small></h4>
      <form id="dsi-f"><div class="dsi-hd" aria-hidden="true"><span></span><span>Document</span><span>Responsibility</span><span>Owner</span><span>Target date</span><span>Status</span><span>Remarks</span><span></span></div>
      <ol class="dsi-l">${S0.items.map((_, i) => dsgRow(w, s, gi, i)).join('')}</ol></form>
      <div class="dsi-o"><b>Other documents</b><small>optional</small>${docSlot(gi, 'other', gd.docs.other || [])}</div></div>
    <div class="gd-b"><div class="gd-l"><h4>Design records${S0.rec.length ? ' for this stage' : ''}</h4>${S0.rec.length ? '' : '<p class="ctm-note">No design record belongs to this stage. Use the general review for anything you want minuted.</p>'}<ul class="drcs" id="dsg-recs">${dsgCards(w, gi)}</ul></div>
      <div class="gd-r"><h4>Stage Gate ${S0.no} exit <small>${esc(g.n)}</small></h4>${deciderNote('npd', gd)}
        <form class="gdf" id="gdf"><div class="gdd">${Object.entries(s.m.dec).map(([k, l]) => `<label class="dd ${k}"><input type="radio" name="dec" value="${k}"${gd.dec === k ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}<label class="dd none"><input type="radio" name="dec" value=""${!gd.dec ? ' checked' : ''}><span>Not decided</span></label></div>
          <div class="gdg"><label>Completion date<input type="date" name="date" value="${esc(gd.date)}"></label><label>Approved together with<input name="keepers" maxlength="160" value="${esc(gd.keepers)}" placeholder="e.g. Head of R&D"></label>
            ${gi === 4 ? `<label class="wide">Life-cycle stage<select name="life"><option value="">Not set</option>${LIFE.map((l) => `<option${gd.life === l ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
            <label class="wide">Remarks<textarea name="note" rows="3" maxlength="800" placeholder="Conditions of the approval, or reasons for Hold, Rework or Stop">${esc(gd.note)}</textarea></label></div>
          <div class="gdx"><button type="submit" class="btn btn-primary">Save the decision</button><span class="ctm-note" id="dsg-open">${dsgNote(w, s, gi)}</span></div></form>${gateAsk('npd', gd)}</div></div>${histBox([['gates', gateKey(w, g)], ['roadmap', w.id]])}</section>`;
}
function dsgForm(w, s, rm) {
  const gi = PLC.gate, k = PLC.rec, F = DREC[k], st = recState(w, k, gi), d = st.d, S0 = DSG[gi], nx = S0.rec[S0.rec.indexOf(k) + 1], fk = `r${recKey(k, gi)}`;
  const ta = (f, v, lab, ph) => `<textarea data-rc="${f}" rows="2" maxlength="1500" aria-label="${esc(lab)}" placeholder="${esc(ph || '')}">${esc(v)}</textarea>`;
  return `<section class="gd dsg-r" aria-labelledby="gd-t"><div class="gd-h drc-h"><button type="button" class="rowbtn" data-recback>‹ Stage ${S0.no}</button><div><h3 id="gd-t">${esc(F.n)}</h3><span>${esc(F.no)} · ${DREC_REV}${F.sub ? ` · ${esc(F.sub)}` : ''}</span></div><span class="sp"></span><span id="drc-chip">${recChip(st, F.opt)}</span>${fmtBtn(k, `Word (${F.no.slice(-2)})`)}</div>
    <form id="rcf" class="drcf"><div class="drc-m"><div><span>Product</span><b>${esc(w.t)}</b></div><label>Model No.<input data-pr="model" maxlength="60" value="${esc(rm.model)}"></label><label>Date<input type="date" data-rc="date" value="${esc(d.date)}"></label></div>
      ${k === '05G' ? `<label class="drc-one">Results of review${ta('rows|0', d.rows[0], 'Results of review')}</label>` : `<table class="drc-t${F.two ? ' two' : ''}"><thead><tr><th>S. No.</th><th>${esc(F.col[0])}</th>${F.two ? `<th>${esc(F.two)}</th>` : ''}<th>${esc(F.col[1])}</th></tr></thead><tbody>${F.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r[0])}</td>${F.two ? `<td><input data-rc="nos|${i}" maxlength="80" value="${esc(d.nos[i])}" aria-label="${esc(`${F.two} ${r[0]}`)}"></td>` : ''}<td>${ta(`rows|${i}`, d.rows[i], `${F.col[1]}: ${r[0]}`, r[2])}</td></tr>`).join('')}</tbody></table>`}
      ${F.remarks ? `<label class="drc-one">Remarks${ta('remarks', d.remarks, 'Remarks')}</label>` : ''}${F.concl ? `<label class="drc-one">${esc(F.concl)}${ta('concl', d.concl, F.concl)}</label>` : ''}
      <div class="drc-m two"><label>Engineer D&amp;D<input data-rc="eng" maxlength="60" value="${esc(d.eng)}" placeholder="Name"></label><label>Head D&amp;D<input data-rc="head" maxlength="60" value="${esc(d.head)}" placeholder="Name"></label></div></form>
    <div class="dsi-o"><b>Signed copy and attachments</b><small>optional</small>${docSlot(gi, fk, s.gs[gi].docs[fk] || [])}</div>
    <div class="drc-e"><span class="ctm-note">Each field is saved when you leave it. ${esc(STORE.where())}.</span>${nx ? `<button type="button" class="btn btn-ghost" data-rec="${nx}">Next: ${esc(DREC[nx].n)}</button>` : ''}</div>${histBox([['design', `${w.id}_${recKey(k, gi)}`]])}</section>`;
}
function dsgPanel(w) {
  const s = plcState(w), rm = npdState(w);
  return `<div class="plc-sum dsg-sum"><div class="dsg-left"><div class="dsg-stats" id="dsg-stats">${dsgStats(w, s)}</div>${dsgPlanning(w, s, rm)}</div>${plcPlanForm(w, rm)}</div>
    ${gateFlow(w, s)}${PLC.rec ? dsgForm(w, s, rm) : dsgStage(w, s)}
    <p class="ctm-note">Stages, documents and responsibilities: Design Stage Gate Process, ${DSG_DOC.no}, ${DSG_DOC.rev}.</p>`;
}
// After a field saves itself, only the figures around it are redrawn, so nobody's typing or place in the page is lost.
function dsgPaint(w) {
  if (!$('#plc')) return; const A = document.activeElement, back = A && A.closest('#plc .gf') ? `#plc .gf [data-gate="${A.dataset.gate}"]` : A && A.closest('#dsg-recs') ? `#dsg-recs [data-rec="${A.dataset.rec}"]` : '';
  const s = plcState(w), gi = PLC.gate, set = (q, h) => { const e = $(q); if (e && e.innerHTML !== h) e.innerHTML = h; };
  set('#dsg-stats', dsgStats(w, s)); const gf = $('#plc .gf'); if (gf) { const x = gf.scrollLeft; gf.outerHTML = gateFlow(w, s); $('#plc .gf').scrollLeft = x; }
  DSG.forEach((_, i) => set(`#dsp-d${i}`, dsgDoneCell(s, i))); set('#dsg-cnt', dsgCount(s, gi)); set('#dsg-recs', dsgCards(w, gi)); set('#dsg-open', dsgNote(w, s, gi));
  if (PLC.rec) set('#drc-chip', recChip(recState(w, PLC.rec, gi), DREC[PLC.rec].opt)); else s.gs[gi].items.forEach((it, i) => { const e = $(`#dsi-${i}`); if (e) e.classList.toggle('ok', dsgOk(it)); });
  if (back && !A.isConnected) { const e = $(back); if (e) e.focus({ preventScroll: true }); }
}
async function dsgChange(w, t) {
  const D = t.dataset, v = String(t.value || '').trim();
  if (D.it) { const [i, f] = D.it.split('|'), ok = await gateSave(w, PLC.gate, { items: { [i]: { [f]: v } } }); if (ok === 'fail') return true; }
  else if (D.pl) { const [i, f] = D.pl.split('|'); await gateSave(w, +i, { [f]: v }); }
  else if (D.pr) { if (await STORE.merge('roadmap', w.id, { [D.pr]: v, at: today(), by: whoAmI() }) === 'fail') toast(storeErr()); }
  else if (D.rc) { const [f, i] = D.rc.split('|'), k = PLC.rec, d = recDoc(w, k, PLC.gate); if (i != null) d[f][+i] = v; if (await STORE.merge('design', `${w.id}_${recKey(k, PLC.gate)}`, { [f]: i != null ? d[f] : v, at: today(), by: whoAmI() }) === 'fail') toast(storeErr()); }
  else return false;
  plcSoon(() => dsgPaint(w)); return true;
}
function dsgClick(w, e) {
  const b = e.target.closest('button[data-files],button[data-rec],button[data-recback]'); if (!b) return false;
  if (b.dataset.files) { const x = $(`#${b.getAttribute('aria-controls')}`), on = x.hidden; x.hidden = !on; b.setAttribute('aria-expanded', String(on)); PLC.files[on ? 'add' : 'delete'](b.dataset.files); return true; }
  PLC.rec = b.dataset.rec || null; renderPlc(); const h = $('#gd-t'); if (h) { h.closest('.gd').scrollIntoView({ block: 'start' }); h.tabIndex = -1; h.focus({ preventScroll: true }); } return true;
}
async function dsgDecide(w, ch, f) {
  const gi = PLC.gate, dec = f.elements.dec.value || '', o = dsgOpenPts(w, plcState(w), gi), S0 = DSG[gi], patch = {};
  if ('dec' in ch) patch.dec = ch.dec; if ('date' in ch) patch.date = ch.date; else if (dec === 'go' && !f.elements.date.value) patch.date = today();
  if ('keepers' in ch) patch.keepers = ch.keepers.trim().slice(0, 160); if ('note' in ch) patch.note = ch.note.trim().slice(0, 800); if ('life' in ch) patch.life = ch.life;
  if (!Object.keys(patch).length) return toast('Nothing has changed.');
  if ('dec' in ch) Object.assign(patch, apprNow(!!ch.dec));
  const ok = await gateSave(w, gi, patch, ch.dec === 'go' ? `Stage Gate ${S0.no} approved. ${w.t} ${DSG[gi + 1] ? `moves to Stage ${DSG[gi + 1].no}` : 'can go to volume production'}.${o.t ? ` Still open: ${o.t}.` : ''}` : ch.dec ? `Stage Gate ${S0.no}: ${DSG_METH.dec[ch.dec]}.` : `Stage Gate ${S0.no} saved.`);
  if (ok !== 'fail' && ch.dec === 'go' && DSG[gi + 1]) PLC.gate++;
  renderPlc();
}
