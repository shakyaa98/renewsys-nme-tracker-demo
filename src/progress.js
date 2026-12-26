// ===================== Live progress: the seven steps of a new material evaluation =====================
// Each step is marked from evidence in the data (PO and GRN in the sheet, IQC reports, visual images, the lab log,
// test reports, a recorded decision). Where the evidence is not in the files, anyone can mark the next step done in the
// evaluation card; marks are shared (progress/<record>) and show up live for everyone. Test reports on file complete
// steps 1–6, as asked.
// [step, who, short name, what an evaluation waiting at this step is waiting for]
const PSTEPS = [
  ['PR raised', 'SolA R&D', 'PR', 'PR to raise'],
  ['Material received', 'RM Store', 'Receipt', 'awaiting receipt'],
  ['IQC releases material for trial', 'IQC', 'IQC release', 'awaiting IQC release'],
  ['Visual inspection tests', 'R&D', 'Visual', 'visual inspection'],
  ['Reliability tests commenced', 'R&D', 'Reliability', 'reliability tests'],
  ['Test report generation', 'R&D', 'Reports', 'report generation'],
  ['Test reports shared to stakeholders', 'R&D', 'Sharing', 'reports to share'],
];
const progMan = (r) => { const d = STORE.get('progress', ctmId(r.id)); const up = d && Number.isInteger(+d.upTo) ? Math.max(0, Math.min(7, +d.upTo)) : 0; return { upTo: up, at: d ? String(d.at || '').slice(0, 10) : '', by: d ? String(d.by || '').slice(0, 60) : '', log: d && Array.isArray(d.log) ? d.log.slice(-20) : [] }; };
function progOf(r) {
  const ev = Array(8).fill(''), how = Array(8).fill(''), ts = tests(r), c = tcount(r);
  const p = r.src === 'lab' ? LAB.P[r.p] : null, rx = [...(r.rx || []), ...(r.grnRx || [])].filter((x) => x && (x.grn || x.date));
  let up = 0; const at = (k, text, kind = 'file') => { if (k > up) up = k; if (!ev[k]) { ev[k] = text; how[k] = kind; } };
  const po = r.po || (rx.find((x) => x.po) || {}).po, firstRx = rx.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))[0];
  // 1 and 2: a material in the tracker was ordered; a GRN, or samples at the lab, show it arrived
  at(1, po ? `PO ${po}` : r.src === 'lab' ? `NME project ${p.pp}` : r.src === 'manual' ? 'Raised in this tracker' : 'In the GRN tracker', po ? 'file' : 'implied');
  if (firstRx) at(2, `GRN ${firstRx.grn || ''}${firstRx.date ? ` on ${dIN(firstRx.date)}` : ''}`.trim());
  else if (p) at(2, `Samples at the lab from ${dIN(p.rec)}`);
  else if (r.src === 'sheet' && r.rec) at(2, `GRN ${r.grn || ''} on ${dIN(r.rec)}`);
  else if (r.src === 'manual' && r.rec && r.rec <= today()) at(2, `Expected by ${dIN(r.rec)}`, 'implied');
  // 3: IQC release
  if (p && p.iqc.length) at(3, `IQC report ${p.iqc[0]}${p.iqc.length > 1 ? ` +${p.iqc.length - 1}` : ''}`);
  // 4: visual inspection
  const vis = ts.filter((t) => /^visual|^dimensional/i.test(t.n)), rel = ts.filter((t) => !/^visual|^dimensional/i.test(t.n));
  if (vis.some((t) => ['pass', 'fail', 'done', 'word'].includes(t.res))) at(4, `${vis[0].n} done`);
  else if (p && p.vis) at(4, 'Visual images on file');
  // 5: reliability tests commenced; finished once every test is done
  const nRep = p ? p.tr.length : c.rep;
  const started = rel.some((t) => t.res !== 'plan') || (p && p.mods.length > 0) || nRep > 0;
  const allDone = c.n > 0 && c.fin === c.n;
  if (started) at(4, vis.length ? `${vis[0].n}: ${(SEG_RES[vis[0].res] || SEG_RES.plan)[0].toLowerCase()}` : 'Done before the reliability tests', 'implied');
  if (allDone) at(5, `All ${c.n} test${c.n === 1 ? '' : 's'} done`);
  // 6: test reports on file complete steps 1–6, once the testing is over (an evaluation still in test with tests
  // running or planned has only some of its reports; it stays at step 5)
  const open = ts.filter((t) => t.res === 'run' || t.res === 'plan').length, partial = r.st === 'test' && open > 0;
  if (nRep && !partial) at(6, `${nRep} test report${nRep === 1 ? '' : 's'} on file`);
  // 7: a recorded decision means the reports went to the stakeholders
  if (CLOSED.has(r.st)) at(7, `Decision recorded: ${STATUS[r.st][0]}`);
  // the sheet's NME status and statuses set in the tracker count too
  if (r.st === 'test') at(started ? 4 : 3, 'Status: in test', 'implied');
  if (r.st === 'done') at(5, 'Status: tests complete', 'implied');
  const man = progMan(r);
  if (man.upTo > up) { for (let k = up + 1; k <= man.upTo; k++) if (!ev[k]) { ev[k] = `Marked done${man.at ? ` on ${dIN(man.at)}` : ''}${man.by ? ` by ${man.by}` : ''}`; how[k] = 'manual'; } up = man.upTo; }
  // anything before the last step reached is done as well
  for (let k = 1; k < up; k++) if (!ev[k]) { ev[k] = 'Done (a later step is done)'; how[k] = 'implied'; }
  const cur = up + 1, running = cur === 5 && started;
  if (cur === 5 && started) ev[5] = `Commenced · ${c.fin} of ${c.n} tests done${c.run ? ` · ${c.run} running` : ''}${nRep ? ` · ${nRep} report${nRep === 1 ? '' : 's'} so far` : ''}`;
  if (cur === 6) ev[6] = allDone ? 'Tests done; no report on file yet' : 'No report on file yet';
  return { up, cur, ev, how, running, hold: r.st === 'hold', man };
}
const progLabel = (g) => (g.cur > 7 ? 'All 7 steps done' : `Step ${g.cur} of 7 · ${PSTEPS[g.cur - 1][3]}${g.running ? ', running' : ''}${g.hold ? ' · on hold' : ''}`);
const progTip = (g) => PSTEPS.map(([l], i) => `${i + 1 <= g.up ? '✓' : i + 1 === g.cur ? '►' : '○'} ${l}${g.ev[i + 1] ? `: ${g.ev[i + 1]}` : ''}`).join('\n');
// Compact tracker for mind-map leaves and segment rows: seven dots on a line.
function progMini(r) {
  const g = progOf(r);
  return `<div class="pg-mini${g.cur > 7 ? ' all' : ''}${g.hold ? ' hold' : ''}" role="img" aria-label="${esc(`${progLabel(g)}. ${PSTEPS.map(([l], i) => `${l}: ${i + 1 <= g.up ? 'done' : i + 1 === g.cur ? 'current' : 'to do'}`).join('; ')}`)}" data-tip="${esc(progTip(g))}">
    <span class="pg-dots">${PSTEPS.map((_, i) => `<i class="${i + 1 <= g.up ? 'd' : i + 1 === g.cur ? 'c' : ''}"></i>`).join('')}</span><span class="pg-lab">${esc(progLabel(g))}</span></div>`;
}
// Full tracker for the evaluation card, with the step evidence and the mark buttons.
function progFull(r) {
  const g = progOf(r), canMark = g.cur <= 7, undo = g.man.upTo > 0 && g.man.upTo >= g.up && g.man.log.length;
  return `<section class="pg-full ctm-viz" data-rec="${esc(r.id)}" aria-label="Progress"><div class="pg-h"><h3>Progress <small>${esc(progLabel(g))}</small></h3><span class="pg-live"><i></i>${STORE.mode === 'db' ? 'Live for everyone' : STORE.mode === 'local' ? 'Marks kept in this browser' : 'Connecting…'}</span></div>
    <ol class="pg-steps">${PSTEPS.map(([l, who], i) => { const k = i + 1, st = k <= g.up ? 'd' : k === g.cur ? 'c' : ''; return `<li class="${st}${g.how[k] === 'manual' ? ' man' : ''}"><span class="pg-n">${k <= g.up ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : k}</span><b>${esc(l)}</b><small>${esc(who)}</small><em>${esc(g.ev[k] || (k === g.cur ? 'Next' : ''))}</em></li>`; }).join('')}</ol>
    <div class="pg-acts">${canMark ? `<button type="button" class="btn btn-ghost sm" data-prog="mark" data-rec="${esc(r.id)}">Mark “${esc(PSTEPS[g.cur - 1][0])}” done</button>` : ''}${undo ? `<button type="button" class="linkbtn" data-prog="undo" data-rec="${esc(r.id)}">Undo the last mark</button>` : ''}<span class="pg-note">Steps are marked from the GRN sheet, the lab folder and the test reports; mark a step here when its proof is outside them.</span></div></section>`;
}
async function progSet(r, upTo, note) {
  const id = ctmId(r.id), cur = progMan(r), log = [...cur.log, { upTo, at: today(), by: whoAmI() }].slice(-20);
  const res = await STORE.put('progress', id, upTo > 0 ? { upTo, at: today(), by: whoAmI(), log } : { upTo: 0, at: today(), by: whoAmI(), log });
  toast(res === 'fail' ? storeErr() : note);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#modal-root button[data-prog]'); if (!b) return;
  const r = findRec(b.dataset.rec); if (!r) return;
  const g = progOf(r);
  if (b.dataset.prog === 'mark' && g.cur <= 7) progSet(r, g.cur, `Marked “${PSTEPS[g.cur - 1][0]}” done for ${r.item}.`);
  if (b.dataset.prog === 'undo') { const log = g.man.log; const prev = log.length > 1 ? +log[log.length - 2].upTo || 0 : 0; progSet(r, prev, 'Last mark undone.'); }
});
// Pipeline strip above the evaluations: how many sit at each step. A click keeps only that step.
S.pstep = null;
function renderPipe() {
  const el = $('#ev-pipe'); if (!el) return;
  const sv = S.pstep; S.pstep = null; const base = R.filter(matches); S.pstep = sv;
  const at = Array(9).fill(0); base.forEach((r) => { at[Math.min(8, progOf(r).cur)]++; });
  const max = Math.max(1, ...at.slice(1));
  const col = (k, mark, name, tip) => `<button type="button" class="pp-s${k === 8 ? ' all' : ''}${at[k] ? '' : ' zero'}${S.pstep === k ? ' on' : ''}" data-pstep="${k}" aria-pressed="${S.pstep === k}" title="${esc(tip)}"><span class="pp-c"><b>${at[k]}</b><i style="height:${((at[k] / max) * 72).toFixed(1)}px"></i></span><span class="pp-f"><span class="pp-k">${mark}</span><span class="pp-l">${esc(name)}</span></span></button>`;
  el.innerHTML = `${PSTEPS.map(([l, who, s], i) => col(i + 1, i + 1, s, `${l} (${who}): ${at[i + 1]} evaluation${at[i + 1] === 1 ? '' : 's'} at this step`)).join('')}${col(8, '✓', 'Complete', 'All seven steps done')}`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#ev-pipe button[data-pstep]'); if (!b) return;
  const k = +b.dataset.pstep; S.pstep = S.pstep === k ? null : k; renderAll();
});
STORE.watch('progress', () => {
  if (S.view === 'ev') renderEv();
  const sec = $('#modal-root .pg-full'); if (sec) { const r = findRec(sec.dataset.rec); if (r) sec.outerHTML = progFull(r); }
});
