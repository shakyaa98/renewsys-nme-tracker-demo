// ===================== Deleting an evaluation card =====================
// GRN rows and lab projects come from files the tracker only reads, so deleting one hides it from the tracker for
// everyone (deleted/<key>, shared like the CTM studies) and leaves the GRN sheet and the lab folder as they are.
// Deleted evaluations can be restored. An evaluation added in this view (NEW-…) is simply removed.
const delKey = (r) => ctmId(r.src === 'sheet' ? `g_${r.rk || r.id}` : r.id);
const isDeleted = (r) => r.src !== 'manual' && !!STORE.get('deleted', delKey(r));
function dropDeleted() { const keep = R.filter((r) => !isDeleted(r)); if (keep.length !== R.length) { R.length = 0; R.push(...keep); } }
function delPanel(r) {
  const n = r.src === 'sheet' ? (r.rx || []).length || 1 : 0, lab = r.src === 'lab';
  return `<div class="del-pane" role="alertdialog" aria-labelledby="del-t" aria-describedby="del-d">
    <h3 id="del-t">Delete “${esc(r.item)}”?</h3>
    <p id="del-d">${r.src === 'manual' ? 'It was added in this view only, so it is removed for good.' : `It disappears from the tracker for everyone: the mind map, the segments, the overview, the monthly summaries and Ask Agent. ${lab ? `The lab folder of ${esc(LAB.P[r.p].pp)}` : `The GRN sheet${n > 1 ? ` (${n} receipts)` : ''}`} is not changed, and anyone can restore it from <b>Deleted evaluations</b>.`}</p>
    ${r.src === 'manual' ? '' : '<label class="del-why">Reason (optional)<input type="text" id="del-why" maxlength="120" placeholder="e.g. duplicate entry, sample not for NME"></label>'}
    <div class="del-acts"><button type="button" class="btn btn-danger" data-delev="yes" data-rec="${esc(r.id)}">Delete evaluation</button><button type="button" class="btn btn-ghost" data-delev="no">Keep it</button></div></div>`;
}
async function deleteEval(r, reason) {
  if (r.src === 'manual') {
    const i = MANUAL.indexOf(r); if (i >= 0) MANUAL.splice(i, 1);
    assembleR(); closeModal(); renderAll(); toast(`${r.id} deleted.`); return;
  }
  const doc = { key: delKey(r), id: r.id, item: String(r.item || '').slice(0, 160), vendor: String(r.vendor || '').slice(0, 120), src: r.src, mat: MATRIX[r.key] ? MATRIX[r.key].label : '', at: new Date().toISOString(), by: whoAmI(), reason: String(reason || '').slice(0, 120) };
  closeModal();
  const res = await STORE.put('deleted', doc.key, doc);
  if (res === 'fail') { toast(storeErr()); STORE.del('deleted', doc.key); return; }
  toast(`Deleted “${doc.item}”. Restore it from Deleted evaluations, under the filters.`);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#modal-root [data-delev]'); if (!b) return;
  const pane = $('#modal-root .del-slot');
  if (b.dataset.delev === 'ask') { const r = findRec(b.dataset.rec); if (!r || !pane) return; pane.innerHTML = delPanel(r); pane.hidden = false; $('#modal-root .md-scroll').scrollTop = 0; ($('#del-why') || $('#modal-root [data-delev="no"]')).focus(); return; }
  if (b.dataset.delev === 'no') { if (pane) { pane.hidden = true; pane.innerHTML = ''; } const a = $('#modal-root [data-delev="ask"]'); if (a) a.focus(); return; }
  if (b.dataset.delev === 'yes') { const r = findRec(b.dataset.rec); if (r) deleteEval(r, ($('#del-why') || {}).value || ''); }
});
const delBtn = (r) => `<button type="button" class="rowbtn danger" data-delev="ask" data-rec="${esc(r.id)}">Delete</button>`;
// the bin: every deleted evaluation, with Restore
function openDeleted(from) {
  opener = from || opener;
  const ds = STORE.all('deleted').sort((a, b) => String(b.at).localeCompare(String(a.at)));
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal" role="dialog" aria-modal="true" aria-labelledby="md-t" style="width:min(860px,100%)">
    <div class="bt-head"><div class="bt-ttl"><h2 id="md-t">Deleted evaluations</h2><div class="sub">${ds.length} hidden from the tracker · the GRN sheet and lab folders still hold them</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll"><div class="del-list">${ds.length ? ds.map((d) => `<div class="del-row"><div><b>${esc(d.item || d.id)}</b><span>${esc([d.mat, d.vendor, d.id, d.src === 'lab' ? 'Reliability Lab' : 'GRN tracker'].filter(Boolean).join(' · '))}</span><span>Deleted ${esc(dIN(String(d.at || '').slice(0, 10)))}${d.by ? ` by ${esc(d.by)}` : ''}${d.reason ? ` · “${esc(d.reason)}”` : ''}</span></div><button type="button" class="btn btn-ghost sm" data-restore="${esc(d._id)}">Restore</button></div>`).join('') : '<p class="na">Nothing is deleted.</p>'}</div></div></div></div>`;
  document.body.classList.add('md-open');
  const root = $('#modal-root');
  root.onclick = async (e) => {
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) return closeModal();
    const b = e.target.closest('button[data-restore]'); if (!b) return;
    const d = STORE.get('deleted', b.dataset.restore); b.disabled = true;
    const res = await STORE.del('deleted', b.dataset.restore);
    toast(res === 'fail' ? storeErr() : `Restored “${d ? d.item : 'evaluation'}”.`);
    if (STORE.all('deleted').length) openDeleted(); else closeModal();
  };
  root.onchange = null;
  ($('#modal-root [data-restore]') || $('#modal-root [data-close].rowbtn')).focus();
}
document.addEventListener('click', (e) => { const b = e.target.closest('#ev-sum button[data-bin]'); if (b) openDeleted(b); });
STORE.watch('deleted', () => {
  assembleR(); renderAll();
  // a card open on someone's screen for an evaluation just deleted
  const t = $('#modal-root .del-slot'); if (t && t.dataset.rec) { const r = findRec(t.dataset.rec); if (r && isDeleted(r)) { closeModal(); toast(`“${r.item}” was deleted.`); } }
});
