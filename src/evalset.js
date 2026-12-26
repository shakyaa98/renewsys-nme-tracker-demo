// ===================== What people set on an evaluation, kept for everyone =====================
// evalset/<evaluation>: status, BOM item, change type, dispatch, test results, reports, supplier documents and the decision
// (date, remark, who took it). It lies over what the GRN sheet, the lab log and the lab register say; those are not changed.
const evId = (r) => ctmId(r.id);
const evDoc = (r) => STORE.get('evalset', evId(r)) || {};
const evTests = (r) => { const seen = {}; return MATRIX[r.key].t.map((t) => { seen[t[0]] = (seen[t[0]] || 0) + 1; return seen[t[0]] > 1 ? `${t[0]} (${seen[t[0]]})` : t[0]; }); };
const evFile = (f) => (f && typeof f === 'object' && (f.url || f.id) ? { n: String(f.n || 'Document').slice(0, 160), s: +f.s || 0, url: String(f.url || ''), id: String(f.id || ''), at: f.at || '', by: f.by || '' } : '');
function evOne(r) {
  const d = STORE.get('evalset', evId(r)); if (!d && !r.evOn) return;
  const D = d || {};
  if (r.src !== 'lab') {
    if (D.key && MATRIX[D.key] && r.key !== D.key) setRecKey(r, D.key);
    if (D.key) r.userKey = true;
    if (D.type !== undefined && (r.type || '') !== D.type) { setRecType(r, D.type); } if (D.type !== undefined) r.userType = true;
    r.disp = D.disp || (r.src === 'manual' ? r.disp : '');
  }
  if (!r.lt) { const T = evTests(r); r.res = T.map((n) => { const c = (D.res || {})[n]; return c && RES[c] ? c : '-'; }).join(''); r.files = T.map((n, i) => evFile((D.files || {})[`t:${n}`]) || (r.files[i] && r.files[i].tmp ? r.files[i] : '')); }
  if (r.src !== 'lab') r.d = r.d.map((x, i) => evFile((D.files || {})[`d:${i}`]) || (x === '-' ? '-' : x && x.tmp ? x : ''));
  if (STATUS[D.st]) { if (!r.userSt) r.st0 = r.st; r.st = D.st; r.userSt = true; r.dec = CLOSED.has(D.st) ? String((D.dec || {}).date || '').slice(0, 10) : ''; }
  else if (r.userSt && r.st0) { r.st = r.st0; r.userSt = false; r.dec = ''; }
  r.evOn = !!d;
}
const evApply = () => R.forEach(evOne);
{ const base = renderAll; renderAll = function () { evApply(); base(); }; }
async function evSave(r, part, note) {
  if (part.st === undefined && part.res && r.st === 'new' && Object.values(part.res).some((c) => c && c !== '-')) part.st = 'test';
  const res = await STORE.merge('evalset', evId(r), { rec: r.id, ...part, at: new Date().toISOString(), by: whoAmI() });
  if (res === 'fail') toast(storeErr()); else if (note) toast(note); return res;
}
const evAgain = (r, sel) => { evApply(); const x = findRec(r.id); if (x && $('#modal-root .bt-modal')) rerender(x, sel); else renderAll(); };
async function evStatus(r, st) {
  const D = evDoc(r), closed = CLOSED.has(st);
  const res = await evSave(r, { st, dec: closed ? { date: (D.dec && D.dec.date) || today() } : { date: '', note: '' }, ...(closed || CLOSED.has(D.st) ? apprNow(closed) : {}) }, st ? `${r.id}: ${STATUS[st][0]}.${closed ? ' Add the reason below.' : ''}` : `${r.id} follows ${r.src === 'lab' ? 'the lab again' : r.src === 'sheet' ? 'the GRN sheet again' : 'its tests again'}.`);
  evAgain(r, closed && res !== 'fail' ? '#ev-dn' : '#set-st');
}
// The status box of an evaluation, the same for every kind of evaluation
function evStatusBox(r, more = '') {
  const D = evDoc(r), may = canDecide('eval'), own = !!D.st, closed = CLOSED.has(r.st), base = own ? (r.st0 && STATUS[r.st0] ? STATUS[r.st0][0] : 'Not started') : '';
  const opt = (k) => { const c = CLOSED.has(k), off = (c || closed) && !may && r.st !== k; return `<option value="${k}"${r.st === k ? ' selected' : ''}${off ? ' disabled' : ''}>${STATUS[k][0]}${c && !may ? ' (approvers)' : ''}</option>`; };
  return `<section><h3>Set in tracker <small>${STORE.mode === 'local' ? 'saved in this browser' : 'saved for everyone'}</small></h3>
    <div class="setgrid">${more}<label>Status<select id="set-st">${own ? `<option value="">${r.src === 'lab' ? 'As the lab has it' : r.src === 'sheet' ? 'As in the GRN sheet' : 'Not set'}: ${esc(base)}</option>` : ''}${Object.keys(STATUS).map(opt).join('')}</select></label></div>
    ${closed ? `<div class="setgrid ev-dec"><label>Decision date<input type="date" id="ev-dd" value="${esc(r.dec)}" max="${today()}"${may ? '' : ' disabled'}></label><label class="ev-dnl">Reason or conditions<input id="ev-dn" maxlength="300" value="${esc((D.dec && D.dec.note) || '')}" placeholder="e.g. All tests passed, COA in order"${may ? '' : ' disabled'}></label></div>` : ''}
    ${deciderNote('eval', D)}
    ${!closed && !may && !document.body.classList.contains('lab-ro') ? `<button type="button" class="btn btn-ghost sm" data-evask>${D.ask && D.ask.by ? 'Ask again for the decision' : 'Ask for the decision'}</button>` : ''}
    ${r.src === 'sheet' ? `<p class="na">${r.sheetVend ? `Vendor status in the sheet: <b>${esc(r.sheetVend)}</b>. ` : ''}The GRN sheet itself is not changed. Dispatch to tells Purchase which plant gets the material.</p>` : ''}
    ${histBox([['evalset', evId(r)]])}</section>`;
}
async function evAttach(r, key, file) {
  const [k, i] = key.split(':'), id = k === 't' ? `t:${evTests(r)[+i]}` : `d:${i}`;
  if (!ASSETS) { const f = { n: file.name, s: file.size, tmp: 1 }; if (k === 't') r.files[+i] = f; else r.d[+i] = f; rerender(r); return toast(`${file.name} is shown until you reload. Inside the lab dashboard it is saved on the server.`); }
  if (!window.__NME_LOCAL__ && OFFICE_RE.test(file.name)) return toast(`${file.name}: Word, Excel, PowerPoint and archive files can’t be stored here. Save it as PDF and upload that.`);
  toast(`Uploading ${file.name}…`);
  try { const a = await ASSETS.upload(file); await evSave(r, { files: { [id]: { id: String(a.id), url: String(a.url || ''), n: file.name.slice(0, 160), s: a.sizeBytes || file.size, at: today(), by: whoAmI() } } }, `${file.name} saved with ${r.id}.`); evAgain(r); }
  catch (e) { toast(e && e.message ? String(e.message) : 'The upload failed.'); }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('#modal-root button[data-evask],#modal-root button[data-evrm]'); if (!b) return; const s = $('#modal-root [data-rec]'), r = s && findRec(s.dataset.rec); if (!r) return;
  if ('evask' in b.dataset) { b.disabled = true; await evSave(r, { ask: { by: whoAmI(), at: new Date().toISOString() } }, `${decidersOf('eval').slice(0, 3).join(', ')} now see${decidersOf('eval').length === 1 ? 's' : ''} ${r.id} under “My actions”.`); return evAgain(r); }
  const k = b.dataset.evrm, [t, i] = k.split(':'), id = t === 't' ? `t:${evTests(r)[+i]}` : `d:${i}`; await evSave(r, { files: { [id]: '' } }, 'File removed. It can be put back from the change history.'); evAgain(r);
});
let EV_T = 0;
STORE.watch('evalset', () => { clearTimeout(EV_T); EV_T = setTimeout(() => { renderAll(); const s = $('#modal-root .del-slot[data-rec]'), A = document.activeElement; if (s && !(A && A.closest('#modal-root') && A.matches('input,select,textarea'))) { const r = findRec(s.dataset.rec); if (r) { const hx = $('#modal-root details.hx[open]'); if (!hx) rerender(r); } } }, 40); });
// Licensed copies of the standards, kept the same way (evalset/standards)
function kbFile(i) { let d = null; try { d = STORE.get('evalset', 'standards'); } catch {} const f = d && d.files && evFile(d.files[stdKey(KB[i].c)]); return f || S.kfiles[i]; }
async function kbAttach(i, file) {
  if (!ASSETS) { S.kfiles[i] = { n: file.name, s: file.size, tmp: 1 }; renderKb(); return toast(`${file.name} is shown until you reload. Inside the lab dashboard it is saved on the server.`); }
  toast(`Uploading ${file.name}…`);
  try { const a = await ASSETS.upload(file), res = await STORE.merge('evalset', 'standards', { files: { [stdKey(KB[i].c)]: { id: String(a.id), url: String(a.url || ''), n: file.name.slice(0, 160), s: a.sizeBytes || file.size, at: today(), by: whoAmI() } }, at: new Date().toISOString(), by: whoAmI() }); toast(res === 'fail' ? storeErr() : `${file.name} saved with ${KB[i].c}.`); renderKb(); } catch (e) { toast(e && e.message ? String(e.message) : 'The upload failed.'); }
}
