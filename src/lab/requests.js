// ===================== New evaluations raise a test request at the lab =====================
// The server keeps every new evaluation with its test request memo and sends the memo until the lab confirms it with a
// request number (server/requests.mjs). This part shows the memo in the form before it goes, where it stands on every
// evaluation, and a strip on top when something needs a person. In the preview there is no server: the lab's answers are
// acted out, and nothing is sent.
const RQ = { mode: 'preview', evals: [], err: '', timer: 0, demo: 'ok' };
const RQ_LIVE = !!(window.__NME_USER__ && window.__NME_USER__.lab), RQ_LS = 'nmeTracker.evals.preview.v1';
const RQ_ST = { queued: ['wait', 'Waiting for the lab'], raised: ['done', 'Raised'], attention: ['bad', 'Needs correction'], gone: ['bad', 'Deleted at the lab'], off: ['none', 'Not raised'] };
const rqWho = () => ({ name: USER.name || 'Demo Admin', email: USER.email || '', labUser: '' });
const rqLate = (q) => q.state === 'queued' && q.firstTry && Date.now() - Date.parse(q.firstTry) > 30 * 60e3;
const rqWhen = (t) => { const d = new Date(t); return Number.isNaN(+d) ? '' : `${dIN(String(t).slice(0, 10))}, ${String(t).slice(11, 16)}`; };

// ---------- the server, or its stand-in in the preview ----------
async function rqApi(body) {
  if (!RQ_LIVE) return rqDemo(body);
  let r; try { r = await fetch(`${window.__NME_BASE__ || ''}/api/evals`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('The server did not answer. Nothing is lost: try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'Your sign-in has ended. Sign in again in another tab, then try again here.' : j.error || 'The server had a problem. Try again.'), { code: j.code, ids: j.ids });
  return j;
}
const rqStore = { all() { try { return JSON.parse(localStorage.getItem(RQ_LS) || '[]'); } catch { return RQ.evals; } }, save(l) { try { localStorage.setItem(RQ_LS, JSON.stringify(l)); } catch {} } };
async function rqDemo(b) {
  const l = rqStore.all(), at = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30', put = (d) => { const i = l.findIndex((x) => x.id === d.id); if (i < 0) l.push(d); else l[i] = d; rqStore.save(l); return { ev: d }; };
  const go = (d) => { const n = String(l.filter((x) => x.memo.number).length + 1).padStart(4, '0'), k = RQ.demo;
    d.memo = k === 'ok' ? { state: 'raised', rev: 1, attempts: 1, number: `EXAMPLE/${n}`, raisedAt: at, labStatus: 'New', key: d.id } : k === 'down' ? { state: 'queued', rev: 1, attempts: 1, firstTry: at, tried: at, next: Date.now() + 15e3, error: 'The lab server did not answer.', key: d.id } : { state: 'attention', rev: 1, attempts: 0, error: 'The lab needs: lot number.', fields: ['lot number'], key: d.id };
    d.text = nmeMemo(d.e, rqWho(), d.at, d.id).text; return put(d); };
  if (b.op === 'list') return { mode: 'preview', evals: l };
  await new Promise((r) => setTimeout(r, 700));
  if (b.op === 'add') {
    const same = l.find((x) => x.token === b.token); if (same) return { ev: same };
    const n = 1 + Math.max(0, ...l.map((x) => +x.id.slice(-3))); return go({ id: `NME-26-27-${String(n).padStart(3, '0')}`, token: b.token, at, by: rqWho().name, e: b.eval });
  }
  const d = l.find((x) => x.id === b.id); if (!d) throw new Error('This evaluation is not saved.');
  if (b.op === 'del') { if (d.memo.state === 'raised' || d.memo.state === 'queued') throw new Error(d.memo.state === 'raised' ? `The lab has test request ${d.memo.number} for this evaluation. Ask the lab to cancel it first; this evaluation can be deleted once the lab’s list no longer has it.` : 'The test request may already be with the lab. Wait for its answer, then delete.'); rqStore.save(l.filter((x) => x !== d)); return { ok: true }; }
  if (b.op === 'amend') d.e = b.eval; RQ.demo = 'ok'; return go(d);
}

// ---------- evaluations in the register ----------
function rqRec(x) {
  const e = x.e, n = (MATRIX[e.key] || { t: [] }).t.length, need = MATRIX[e.key] ? docsNeeded(e.key, e.type) : [], old = MANUAL.find((r) => r.id === x.id), keep = {};
  if (old) ['userSt', 'st', 'dec', 'res', 'files', 'd'].forEach((k) => { if (old[k] !== undefined) keep[k] = old[k]; });
  return { id: x.id, src: 'manual', saved: true, grn: '', po: '', batch: '', code: '', bom: '', sheetSt: '', key: MATRIX[e.key] ? e.key : 'unk', item: e.item, vendor: e.vendor, type: e.type, chg: e.change, cls: e.cls, rec: e.rec, qty: e.qty, st: 'new', disp: e.disp, dec: '', cost: null, own: 'R&D Materials', res: '-'.repeat(n), files: Array(n).fill(''), d: DOCS.map((_, i) => (need.includes(i) ? '' : '-')), ...keep, q: x.memo, qx: x, ...(x.memo.pp ? { pp: `PP ${x.memo.pp}` } : {}) };
}
function rqTake(l) { RQ.evals = l; MANUAL.splice(0, MANUAL.length, ...l.map(rqRec)); assembleR(); }
const rqPut = (x) => { const l = RQ.evals.filter((y) => y.id !== x.id); l.push(x); rqTake(l.sort((a, b) => a.id.localeCompare(b.id))); };
let rqSeen = '';
async function rqLoad() {
  try { const j = await rqApi({ op: 'list' }), s = JSON.stringify(j); RQ.mode = j.mode; RQ.err = ''; if (s !== rqSeen) { rqSeen = s; rqTake(j.evals); renderAll(); rqPanelPaint(); } } catch (e) { if (RQ.err !== e.message) { RQ.err = e.message; rqBar(); } }
}

// ---------- the strip on top: only when a person is needed ----------
function rqBar() {
  let el = $('#rq-bar'); const bad = RQ.evals.filter((x) => ['attention', 'gone'].includes(x.memo.state) || rqLate(x.memo) || x.memo.warn), wait = RQ.evals.filter((x) => x.memo.state === 'queued' && !rqLate(x.memo));
  if (!bad.length && !wait.length && !RQ.err) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'rq-bar'; const a = $('#lab-bar'); if (!a) return; a.after(el); }
  const links = (l) => l.slice(0, 6).map((x) => `<button type="button" class="rq-l" data-open="${esc(x.id)}">${esc(x.id)}</button>`).join(' ') + (l.length > 6 ? ` and ${l.length - 6} more` : '');
  el.className = `lab-bar${bad.length || RQ.err ? ' bad' : ''}`; el.setAttribute('role', 'status');
  el.innerHTML = `<i>📝</i><span>${RQ.err ? `<b>New evaluations could not be loaded.</b> ${esc(RQ.err)} ` : ''}${bad.length ? `<b>${bad.length} test request${bad.length === 1 ? ' needs' : 's need'} someone to look:</b> ${links(bad)}. ` : ''}${wait.length ? `${wait.length} test request${wait.length === 1 ? ' is' : 's are'} waiting for the lab and sent again automatically: ${links(wait)}.` : ''}</span>`;
}
{ const base = renderAll; renderAll = function () { base(); rqBar(); }; }

// ---------- on an evaluation ----------
function rqPanel(r) {
  const q = r.q, x = r.qx, [c, l] = RQ_ST[q.state] || RQ_ST.off, can = !document.body.classList.contains('lab-ro'), ex = !RQ_LIVE;
  const line = q.state === 'raised' ? `Test request <b>${esc(q.number)}</b> is in the lab dashboard since ${esc(rqWhen(q.raisedAt))}.${q.labStatus ? ` Its status there: <b>${esc(q.labStatus)}</b>.` : ''}`
    : q.state === 'queued' ? `${esc(q.error || 'The lab has not confirmed it yet.')} The evaluation is saved, and the request is sent again automatically until the lab confirms it.${q.attempts ? ` ${q.attempts === 1 ? 'One try' : `${q.attempts} tries`} so far, the last on ${esc(rqWhen(q.tried))}.` : ''}`
    : q.state === 'attention' ? `The lab did not take the request. <b>${esc(q.error)}</b>${can ? ' Correct the details and send it again.' : ''}`
    : q.state === 'gone' ? `Test request ${q.number ? `<b>${esc(q.number)}</b> ` : ''}is no longer in the lab dashboard. If the tests are still needed, raise it again; it gets a new number.`
    : q.checked ? (q.checked.ok ? 'Trial run: the lab would take this request. It has not been raised.' : `Trial run: the lab would not take this request. <b>${esc(q.checked.error)}</b>`) : RQ.mode === 'on' ? 'No test request has been raised for this evaluation.' : 'The evaluation is saved. Sending test requests to the lab is not switched on yet.';
  const acts = !can ? '' : q.state === 'attention' ? '<button type="button" class="btn btn-primary" data-rq="edit">Correct the details</button>' : q.state === 'gone' ? '<button type="button" class="btn btn-primary" data-rq="retry">Raise it again</button>' : q.state === 'queued' ? '<button type="button" class="btn btn-ghost" data-rq="retry">Try now</button>' : q.state === 'off' && RQ.mode === 'on' ? '<button type="button" class="btn btn-primary" data-rq="retry">Raise the test request</button>' : '';
  return `<section class="lab-p rq-p" id="rq-p" data-id="${esc(r.id)}"><h3>📝 Test request to the lab <span class="lp ${rqLate(q) ? 'bad' : c}">${l}</span></h3><p>${line}</p>${q.warn ? `<p class="rq-w">⚠️ ${esc(q.warn)}</p>` : ''}${ex ? '<p class="rq-ex">Preview: the lab’s answer is acted out and its number is an example. Nothing was sent. <button type="button" class="rq-l" data-rq="drop">Remove this example</button></p>' : ''}
    <div class="rq-a">${acts}<details class="rq-m"><summary>Read the memo</summary><pre>${esc(x.text)}</pre></details></div><div class="rq-e" id="rq-e"></div></section>`;
}
function rqPanelPaint() { const el = $('#modal-root #rq-p'); if (!el || el.contains(document.activeElement) && el.querySelector('form')) return; const r = findRec(el.dataset.id); if (!r || !r.q) return; const open = el.querySelector('details').open; el.outerHTML = rqPanel(r); $('#rq-p details').open = open; }
{ const base = openRec; openRec = function (id, ...a) { base(id, ...a); const r = findRec(id), at = $('#modal-root .pg-wrap'); if (r && r.q && at) at.insertAdjacentHTML('beforebegin', rqPanel(r)); }; }
const RQ_F = [['item', 'Item & specification', 120, 1], ['change', 'What changes vs the current BOM', 200, 1], ['vendor', 'Vendor', 80, 1], ['qty', 'Samples & lot received', 80, 1], ['rec', 'Samples received', 0, 1], ['needBy', 'Results needed by', 0, 0], ['note', 'Note to the lab', 500, 0]];
function rqEdit(r) {
  const e = r.qx.e; $('#rq-e').innerHTML = `<form class="rq-f">${RQ_F.map(([k, l, n, q]) => `<label${n > 100 ? ' class="wide"' : ''}><span>${esc(l)}${q ? '' : ' <i>optional</i>'}</span><input name="${k}" ${n ? `maxlength="${n}"` : 'type="date"'}${q ? ' required' : ''} value="${esc(e[k] || '')}"></label>`).join('')}<div class="wide rq-fa"><button class="btn btn-primary">Save and send again</button><span class="rq-er" role="alert"></span></div></form>`;
  const f = $('#rq-e form'); f.elements[0].focus();
  f.onsubmit = async (ev) => { ev.preventDefault(); const b = f.querySelector('button'); b.disabled = true; try { const j = await rqApi({ op: 'amend', id: r.id, eval: { ...e, ...Object.fromEntries(RQ_F.map(([k]) => [k, f.querySelector(`[name="${k}"]`).value.trim()])) } }); rqPut(j.ev); renderAll(); openRec(r.id); toast(rqToast(j.ev)); } catch (x) { f.querySelector('.rq-er').textContent = x.message; b.disabled = false; } };
}
const rqToast = (x) => { const q = x.memo; return q.state === 'raised' ? `${x.id} saved. Test request ${q.number} is with the lab.` : q.state === 'queued' ? `${x.id} saved. The lab hasn’t confirmed the test request yet; it is sent again automatically.` : q.state === 'attention' ? `${x.id} saved, but the lab did not take the test request: ${q.error}` : `${x.id} saved.${q.checked ? q.checked.ok ? ' Trial run: the lab would take its test request.' : ' Trial run: the lab would not take its test request.' : ''}`; };
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rq]'); if (!b) return; const r = findRec(b.closest('#rq-p').dataset.id); if (!r) return;
  if (b.dataset.rq === 'edit') return rqEdit(r);
  if (b.dataset.rq === 'drop' && !RQ_LIVE) { rqStore.save(rqStore.all().filter((x) => x.id !== r.id)); rqTake(RQ.evals.filter((x) => x.id !== r.id)); closeModal(); renderAll(); return toast(`Example ${r.id} removed.`); }
  b.disabled = true; try { const j = await rqApi({ op: 'retry', id: r.id }); rqPut(j.ev); renderAll(); rqPanelPaint(); toast(rqToast(j.ev)); } catch (x) { toast(x.message); b.disabled = false; }
});
// Deleting: only while the lab has no request for it
{ const base = delPanel; delPanel = function (r) { return !r.saved ? base(r) : `<div class="del-pane" role="alertdialog" aria-labelledby="del-t" aria-describedby="del-d"><h3 id="del-t">Delete “${esc(r.item)}”?</h3><p id="del-d">${r.q.state === 'raised' ? `The lab has test request ${esc(r.q.number)} for it. Ask the lab to cancel that first.` : `${esc(r.id)} is removed for everyone and its number is not used again.`}</p><div class="del-acts">${r.q.state === 'raised' ? '' : `<button type="button" class="btn btn-danger" data-delev="yes" data-rec="${esc(r.id)}">Delete evaluation</button>`}<button type="button" class="btn btn-ghost" data-delev="no">Keep it</button></div></div>`; }; }
{ const base = deleteEval; deleteEval = async function (r, why) { if (!r.saved) return base(r, why); try { await rqApi({ op: 'del', id: r.id }); rqTake(RQ.evals.filter((x) => x.id !== r.id)); closeModal(); renderAll(); toast(`${r.id} deleted.`); } catch (e) { toast(e.message); } }; }

// ---------- the form ----------
const rqVen = (s) => supKey(s) || String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function rqTwins(key, vendor) { const v = rqVen(vendor); return !key || v.length < 2 ? [] : R.filter((r) => r.key === key && rqVen(r.vendor) === v && ['new', 'test', 'done', 'hold'].includes(r.st)); }
{ const base = openNew; openNew = function (from) {
  base(from); const f = $('#nf'), F = (n) => f.querySelector(`[name="${n}"]`), token = crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  f.querySelector('.bt-head .sub').textContent += ' Creating it raises the lab’s test request.';
  f.querySelector('.form').insertAdjacentHTML('beforeend', `<label><span>Results needed by <i>optional</i></span><input type="date" name="nneed"></label><label><span>Note to the lab <i>optional</i></span><input name="nnote" maxlength="500" placeholder="e.g. Hail first, customer asks for it"></label>
    <div class="full" id="rq-dup" aria-live="polite"></div>
    <section class="full rq-new"><h3>📝 Test request to the lab</h3><p id="rq-say"></p><details class="rq-m"><summary>Read the memo before it goes</summary><pre id="rq-pre"></pre></details>
    ${RQ_LIVE ? '' : `<label class="rq-demo">Preview only: act out the lab’s answer<select name="ndemo"><option value="ok">The lab takes it</option><option value="down">The lab server is down</option><option value="no">The lab asks for a correction</option></select></label>`}</section>`);
  const btn = f.querySelector('.form-foot [type=submit]'), err = document.createElement('span'); err.className = 'rq-er'; err.setAttribute('role', 'alert'); f.querySelector('.form-foot').prepend(err);
  const on = RQ.mode === 'on' || !RQ_LIVE; btn.textContent = on ? 'Create and raise the test request' : 'Create evaluation';
  $('#rq-say').innerHTML = on ? `It goes to <b>Requests, Requests</b> in the lab dashboard, in the name of <b>${esc(rqWho().name)}</b>, with every test of the plan above.` : RQ.mode === 'check' ? 'Trial run: the lab checks the memo, but no request is raised yet.' : 'Sending test requests to the lab is not switched on yet. The evaluation is saved; its request can be raised later.';
  const read = () => { const k = F('nkey').value, m = MATRIX[k]; return { item: F('nitm').value.trim(), key: k, bomItem: m ? m.label : '', vendor: F('nven').value.trim(), type: f.querySelector('input[name=nlane]:checked').value, change: F('nchg').value.trim(), cls: F('ncls').value, rec: F('nrcv').value, qty: F('nqty').value.trim() || (m ? `${m.qty} (matrix)` : ''), disp: F('ndisp').value, needBy: F('nneed').value, note: F('nnote').value.trim(), plan: { doc: MX.doc, rev: MX.rev, row: m ? m.row : '', samples: m ? mxSamples(k) : 0, days: m ? m.days : 0 }, tests: m ? m.t.map((t) => ({ name: t[0], samples: t[1], days: t[2] })) : [] }; };
  let twins = '';
  const paint = () => {
    const e = read(); $('#rq-pre').textContent = e.key ? nmeMemo(e, rqWho(), today(), '').text : 'Pick the BOM item to load the tests.';
    const t = rqTwins(e.key, e.vendor), s = t.map((r) => r.id).join(); if (s === twins) return; twins = s;
    $('#rq-dup').innerHTML = t.length ? `<div class="callout rq-tw"><b>Already open for this vendor and BOM item:</b> ${t.slice(0, 4).map((r) => `${esc(r.item)} (${esc(r.id)})`).join('; ')}${t.length > 4 ? ` and ${t.length - 4} more` : ''}. A second evaluation raises a second test request.<label><input type="checkbox" name="nsep"> This is a separate evaluation</label></div>` : '';
  };
  f.addEventListener('input', () => { err.textContent = ''; paint(); }); f.addEventListener('change', paint); paint();
  let sending = false;
  f.onsubmit = async (ev) => {
    ev.preventDefault(); if (sending) return; const e = read(), no = (el, t) => { err.textContent = t; el.focus(); };
    if (!e.key) return no(F('nkey'), 'Pick the BOM item so the test plan can load.'); if (!e.disp) return no(F('ndisp'), 'Choose where the material is dispatched: SolA or SolB.');
    if (e.needBy && e.needBy < today()) return no(F('nneed'), 'The date the results are needed by is in the past.');
    const sep = f.querySelector('[name=nsep]'); if (sep && !sep.checked) return no(sep, 'Tick “This is a separate evaluation”, or cancel.');
    if (!RQ_LIVE) RQ.demo = F('ndemo').value;
    sending = true; btn.disabled = true; const was = btn.textContent; btn.textContent = 'Saving…'; err.textContent = '';
    try {
      const j = await rqApi({ op: 'add', token, eval: e, separate: !!(sep && sep.checked) }); rqPut(j.ev);
      closeModal(); resetEvFilters(); setTab('mat'); renderAll(); openRec(j.ev.id, $('#new-ev')); toast(rqToast(j.ev));
    } catch (x) { // the form stays open with everything in it; the same token goes with the next try, so nothing is created twice
      err.textContent = x.message; btn.disabled = false; btn.textContent = was;
      if (x.code === 'duplicate' && !f.querySelector('[name=nsep]')) { twins = '?'; $('#rq-dup').innerHTML = `<div class="callout rq-tw"><b>${esc(x.message)}</b><label><input type="checkbox" name="nsep"> This is a separate evaluation</label></div>`; }
    } finally { sending = false; }
  };
}; }
{ const base = labStart; labStart = function () { base(); rqLoad(); setInterval(() => { if (RQ_LIVE && !document.hidden) rqLoad(); }, 30e3); }; }
