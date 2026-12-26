// ===================== Lab register: live test status for NME evaluations, inside the lab server =====================
// GET <base>/api/lab returns the register lines the lab dashboard shares (see README.md). Lines are matched to
// evaluations by PP number. Where one evaluation alone carries a PP, its status follows the register; decisions, holds
// and statuses set by hand are never changed. Where several share a PP, the lines are shown and nothing is changed.
// "Tests complete" is only taken over when the register lists at least as many modules as the lab log does.
const LABF = { state: 'preview', at: '', snapshot: '', byPP: new Map(), n: 0, msg: '' };
const LAB_CODES = { TC: 'Thermal cycling', DH: 'Damp heat', HF: 'Humidity freeze', UV: 'Ultraviolet', PID: 'Potential induced degradation', HS: 'Hot spot', LID: 'Light induced degradation', LETID: 'LeTID', MLT: 'Mechanical load', HAIL: 'Hail', BDT: 'Bypass diode', WL: 'Wet leakage' };
const ppNo = (r) => (String(r.pp || '').match(/\d{5}/) || [])[0] || '';
const labSt = (s) => { const x = String(s || '').toLowerCase(); return /running|progress|on.?hold/.test(x) ? 'run' : /complete|done|pass|fail/.test(x) ? 'done' : /pending|queue|plan/.test(x) ? 'wait' : ''; };
const labLines = (r) => LABF.byPP.get(ppNo(r)) || [];
function labTake(j) {
  LABF.byPP = new Map(); LABF.n = 0;
  (Array.isArray(j.lines) ? j.lines : []).forEach((l) => { const pp = (String(l.pp || '').match(/\d{5}/) || [])[0]; if (!pp || !/nme/i.test(String(l.plan || ''))) return; (LABF.byPP.get(pp) || LABF.byPP.set(pp, []).get(pp)).push(l); LABF.n++; });
  LABF.state = 'live'; LABF.at = String(j.asOf || ''); LABF.snapshot = String(j.snapshot || '');
}
const labShort = (r) => { const have = new Set(labLines(r).map((l) => l.module)).size, need = r.src !== 'sheet' && LAB.P[r.p] ? LAB.P[r.p].mods.length : 0; return have < need ? [have, need] : null; };
function labApply() {
  if (LABF.state !== 'live') return;
  const share = {}; R.forEach((r) => { const p = ppNo(r); if (p) share[p] = (share[p] || 0) + 1; });
  R.forEach((r) => {
    const ls = labLines(r); if (!ls.length || share[ppNo(r)] !== 1 || r.userSt) return;
    const was = r.labWas || r.st; if (!['new', 'test', 'done'].includes(was)) return;
    const st = ls.map((l) => labSt(l.registerStatus)).filter(Boolean); if (!st.length) return;
    const to = st.includes('run') ? 'test' : st.every((s) => s === 'done') ? 'done' : st.includes('done') ? 'test' : 'new';
    if (to === 'done' && labShort(r)) { r.st = was; return; }
    r.labWas = was; r.st = to;
  });
}
{ const base = renderAll; renderAll = function () { labApply(); base(); labBar(); }; }
{ const base = openRec; openRec = function (id, ...a) { base(id, ...a); const r = findRec(id), at = $('#modal-root .pg-wrap'); if (r && at) at.insertAdjacentHTML('beforebegin', labPanel(r)); }; }
const labCode = (c) => { const k = String(c || '').toUpperCase().replace(/[^A-Z]/g, ''); return `<span class="lc lc-${esc(k.toLowerCase())}" title="${esc(LAB_CODES[k] || c)}">${esc(c)}</span>`; };
const labPill = (s) => { const k = labSt(s); return `<span class="lp ${k || 'none'}">${esc(s || 'not in lab file')}</span>`; };
const dayOf = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? dIN(String(d).slice(0, 10)) : '');
function labPanel(r) {
  const pp = ppNo(r); if (!pp) return '';
  const ls = labLines(r), many = R.filter((x) => ppNo(x) === pp).length;
  const head = (t) => `<section class="lab-p"><h3>🧫 Lab register <small>PP ${esc(pp)}${t}</small></h3>`;
  if (LABF.state !== 'live') return `${head('')}<p>${LABF.state === 'preview' ? 'Connects inside the lab server. The modules on test under this PP, their chambers, dates and live progress appear here.' : esc(LABF.msg)}</p></section>`;
  if (!ls.length) return `${head(` · register as of ${esc(dayOf(LABF.at) || LABF.at)}`)}<p>No NME line in the lab register carries this PP number.</p></section>`;
  const c = (k) => ls.filter((l) => labSt(l.registerStatus) === k).length;
  const rows = ls.flatMap((l) => (l.tests && l.tests.length ? l.tests : [{}]).map((t) => `<tr><td>${t.code ? labCode(t.code) : '–'} ${esc(t.name || '')}</td><td class="mono">${esc(l.module || '–')}</td><td>${esc(t.chamber || '–')}</td><td>${labPill(t.status || l.registerStatus)}</td><td>${Number.isFinite(+t.progress) && t.progress !== null && t.progress !== '' && t.progress !== undefined ? `<span class="lb-b"><i style="width:${Math.max(0, Math.min(100, +t.progress))}%"></i></span>${Math.round(+t.progress)}%` : '–'}</td><td class="nowrap">${esc(dayOf(t.end) || '–')}</td></tr>`));
  return `${head(` · ${ls.length} module line${ls.length === 1 ? '' : 's'} · register as of ${esc(dayOf(LABF.at) || LABF.at)}`)}
    <div class="lab-k"><span class="lp run">${c('run')} running</span><span class="lp wait">${c('wait')} pending</span><span class="lp done">${c('done')} completed</span></div>
    <div class="tbl-wrap"><table class="ttbl sm"><thead><tr><th>Test</th><th>Module</th><th>Chamber</th><th>Status</th><th>Progress</th><th>Planned end</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    ${labShort(r) ? `<p>The register lists ${labShort(r)[0]} of the ${labShort(r)[1]} modules in the lab log.${many === 1 && c('done') === ls.length && !r.userSt ? ' Until the rest are in, the evaluation is not marked complete.' : ''}</p>` : ''}${many > 1 ? `<p>${many} evaluations share PP ${esc(pp)}, so their statuses are left as set in the tracker.</p>` : r.labWas && r.labWas !== r.st ? `<p>Status follows the register: ${esc(STATUS[r.st][0].toLowerCase())} (the tracker had ${esc(STATUS[r.labWas][0].toLowerCase())}).</p>` : ''}</section>`;
}
function labBar() {
  let el = $('#lab-bar'); if (!el) { el = document.createElement('div'); el.id = 'lab-bar'; el.className = 'lab-bar'; const v = $('nav.views'); if (!v) return; v.before(el); }
  if (LABF.state === 'live') { const hit = R.filter((r) => labLines(r).length).length; el.className = 'lab-bar ok'; el.innerHTML = `<i>🧫</i><span><b>Lab register connected.</b> ${LABF.n} NME line${LABF.n === 1 ? '' : 's'} as of ${esc(dayOf(LABF.at) || LABF.at)}${LABF.snapshot ? `, snapshot #${esc(LABF.snapshot)}` : ''}; ${hit} evaluation${hit === 1 ? '' : 's'} matched by PP number.</span>`; }
  else el.innerHTML = `<i>🔌</i><span><b>Lab register not connected${LABF.state === 'preview' ? ' in this preview' : ''}.</b> ${LABF.state === 'preview' ? 'Inside the lab server, statuses follow the register and every evaluation shows its modules, chambers and progress.' : esc(LABF.msg)}</span>`;
}
async function labLoad() {
  const U = window.__NME_USER__; if (!U || !U.lab) return labBar();
  try { const r = await fetch(`${window.__NME_BASE__ || ''}/api/lab`, { credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The lab register did not answer.'); labTake(j); }
  catch (e) { if (LABF.state !== 'live') { LABF.state = 'err'; LABF.msg = `${e.message} Statuses are the tracker’s own.`; } }
  renderAll();
}
function labStart() { labLoad(); setInterval(labLoad, 5 * 60e3); }
// who signed in, when the section's own sign-in is used
addEventListener('nme-user', (e) => { Object.assign(USER, e.detail); $('#avatar').textContent = USER.initials; const n = $('.lx-name'); if (n) n.textContent = USER.name; paintGreet(); renderChat(); });
