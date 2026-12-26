// ===================== Project plans: stages, gates and their documents =====================
// NPD projects follow the design stage gate process (src/dsg.js): five stages, each closed by a stage gate exit.
// CIP projects follow DMAIC (Six Sigma), each phase closed by a tollgate review.
// One shared document per gate: gates/<project>_<gate>.
const METH = {
  npd: DSG_METH,   // src/dsg.js
  ci: {
    name: 'DMAIC', long: 'DMAIC with tollgate reviews', dec: { go: 'Pass', hold: 'Hold', recycle: 'Redo', kill: 'Stop' },
    stages: [
      { n: 'Define', d: 'Problem, goal, scope, team and the customer’s critical-to-quality needs.' },
      { n: 'Measure', d: 'Data collection, measurement system check and the baseline.' },
      { n: 'Analyze', d: 'Root causes found and proven with data.' },
      { n: 'Improve', d: 'Solutions chosen on cost–benefit, piloted and confirmed against the baseline.' },
      { n: 'Control', d: 'Control plan, updated SOPs and monitoring so the gain holds; handover.' },
    ],
    gates: [
      { id: 'TD', n: 'Define tollgate', crit: ['Problem and goal stated in numbers', 'Scope and team agreed', 'Sponsor has signed off'], docs: ['Project charter', 'SIPOC', 'Voice of customer and CTQ tree'] },
      { id: 'TM', n: 'Measure tollgate', crit: ['Measurement system adequate', 'Baseline established', 'Data covers the full scope'], docs: ['Data collection plan', 'MSA / gauge R&R', 'Baseline performance and capability'] },
      { id: 'TA', n: 'Analyze tollgate', crit: ['Root causes verified with data', 'Effect of each cause quantified'], docs: ['Root-cause analysis (fishbone, 5-why)', 'Statistical analysis and Pareto', 'Verified root-cause summary'] },
      { id: 'TI', n: 'Improve tollgate', crit: ['Solution piloted', 'Benefit confirmed against the baseline', 'Cost–benefit approved (₹/Wp)'], docs: ['Solution selection and CBA (₹/Wp)', 'Pilot or DOE results', 'Implementation plan'] },
      { id: 'TC', n: 'Control tollgate (close-out)', crit: ['Gain sustained over the agreed period', 'Process owner has accepted the process', 'Savings validated'], docs: ['Control plan', 'Updated SOPs and work instructions', 'SPC charts and monitoring', 'Closure and handover report'] },
    ],
  },
};
const LIFE = ['Introduction', 'Growth', 'Maturity', 'Decline', 'End of life'];
const gateKey = (w, g) => `${w.id}_${g.key || g.id}`;   // key: a gate renamed after decisions were saved keeps its old storage key
function gateDoc(w, g) {
  const d = STORE.get('gates', gateKey(w, g)) || {}, m = METH[w.prog.kind];
  const docs = {}; const src = d.docs && typeof d.docs === 'object' ? d.docs : {};
  for (const k of Object.keys(src)) if (Array.isArray(src[k])) docs[k] = src[k].filter((x) => x && typeof x === 'object').slice(0, 40).map((x) => ({ kind: x.kind === 'link' ? 'link' : 'asset', id: String(x.id || '').slice(0, 120), url: String(x.url || '').slice(0, 600), name: String(x.name || 'Document').slice(0, 160), size: +x.size || 0, at: String(x.at || '').slice(0, 10), by: String(x.by || '').slice(0, 60) }));
  return { dec: m.dec[d.dec] ? d.dec : '', date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '', plan: /^\d{4}-\d{2}-\d{2}$/.test(d.plan || '') ? d.plan : '', keepers: String(d.keepers || '').slice(0, 160), note: String(d.note || '').slice(0, 800), checks: Array.isArray(d.checks) ? d.checks.map(Boolean) : [], items: dsgItems(d, g), appr: d.appr && d.appr.by ? { by: String(d.appr.by).slice(0, 60), at: String(d.appr.at || '') } : null, ask: d.ask && d.ask.by ? { by: String(d.ask.by).slice(0, 60), at: String(d.ask.at || '') } : null, resp: String(d.resp || '').slice(0, 60), life: LIFE.includes(d.life) ? d.life : '', docs, at: String(d.at || '').slice(0, 10), by: String(d.by || '').slice(0, 60) };
}
// Where a workstream stands: the stage after its last passed gate, and whether it is on hold, recycled or stopped.
function plcState(w) {
  const m = METH[w.prog.kind], gs = m.gates.map((g) => gateDoc(w, g));
  let stage = 0, flag = '';
  for (let i = 0; i < gs.length; i++) { const d = gs[i].dec; if (d === 'go') { stage = i + 1; continue; } if (d === 'kill') flag = 'kill'; else if (d === 'hold') flag = 'hold'; else if (d === 'recycle') flag = 'recycle'; break; }
  const done = stage >= gs.length, nextG = done ? null : m.gates[stage];
  const nDocs = gs.reduce((a, g) => a + Object.values(g.docs).reduce((b, l) => b + l.length, 0), 0);
  const need = m.gates.slice(0, Math.min(stage + 1, m.gates.length)).reduce((a, g) => a + g.docs.length, 0);
  const have = m.gates.slice(0, Math.min(stage + 1, m.gates.length)).reduce((a, g, i) => a + g.docs.filter((_, j) => (gs[i].docs[j] || []).length).length, 0);
  return { m, gs, stage: Math.min(stage, m.stages.length - 1), passed: stage, done, flag, nextG, nextPlan: nextG ? gs[stage].plan : '', nDocs, need, have, life: gs[gs.length - 1].life };
}
const plcShare = (w) => { const s = plcState(w); return s.passed / s.m.gates.length; };

// ---------- the life-cycle panel of one workstream ----------
const PLC = { ws: null, gate: 0, rec: null, files: new Set() };
// Redraw when nobody is in the middle of a click, or of typing in the panel.
let PTR = false; addEventListener('pointerdown', () => { PTR = true; }, true); addEventListener('pointerup', () => { PTR = false; }, true); addEventListener('pointercancel', () => { PTR = false; }, true);
function plcSoon(fn) { if (!PTR) return fn(); const go = () => setTimeout(fn, 30); addEventListener('pointerup', go, { once: true, capture: true }); }
let PLC_T = 0;   // waits a tick: while a field is being left, the page doesn't yet know which one comes next
function plcRefresh() {
  if (!PLC.ws || !$('#plc')) return; clearTimeout(PLC_T);
  PLC_T = setTimeout(() => plcSoon(() => { const w = NPD_WS.find((x) => x.id === PLC.ws); if (!w || !$('#plc')) return; if (document.activeElement?.closest?.('#plc form, .dl-x')) { if (w.prog.kind === 'npd') dsgPaint(w); plcSync(w); } else renderPlc(); }), 0);
}
// While someone is in one field, the others still show what colleagues enter. The decision form is left as it is.
function plcSync(w) {
  const t = document.createElement('template'); t.innerHTML = w.prog.kind === 'npd' ? dsgPanel(w) : plcPlanForm(w, npdState(w));
  t.content.querySelectorAll('[data-it],[data-pl],[data-pr],[data-rc],#plc-plan [name]').forEach((f) => { const a = ['data-it', 'data-pl', 'data-pr', 'data-rc', 'name'].find((x) => f.hasAttribute(x)), e = $(`#plc ${a === 'name' ? '#plc-plan ' : ''}[${a}="${CSS.escape(f.getAttribute(a))}"]`); if (e && e !== document.activeElement && e.value !== f.value) e.value = f.value; });
}
const assetsReady = (async () => { try { return window.claude && window.claude.use ? await window.claude.use('assets') : null; } catch { return null; } })();
let ASSETS = null; assetsReady.then((a) => { ASSETS = a; if (PLC.ws && $('#plc')) renderPlc(); });
const OFFICE_RE = /\.(docx?|xlsx?|xlsm|pptx?|zip|rar|7z|msg)$/i;
function openPlc(id, from, gate) {
  const w = NPD_WS.find((x) => x.id === id); if (!w) return;
  opener = from || opener; PLC.ws = w.id; PLC.rec = null; PLC.files.clear(); const s = plcState(w);
  PLC.gate = gate != null ? gate : Math.min(s.passed, s.m.gates.length - 1);
  renderPlc(); document.body.classList.add('md-open');
}
function gateFlow(w, s) {
  const m = s.m, cells = [];
  m.stages.forEach((st, i) => {
    const g = m.gates[i], gd = s.gs[i], stCls = i < s.passed ? 'done' : i === s.passed && !s.done ? 'now' : '';
    cells.push(`<div class="gf-st ${stCls}"><span class="gf-sn">${st.no || i + 1}</span><b>${esc(st.n)}</b><small title="${esc(st.d)}">${esc(st.d)}</small></div>`);
    if (g) { const dc = gd.dec || (i === s.passed && !s.done ? 'due' : ''); cells.push(`<button type="button" class="gf-g ${dc}${PLC.gate === i ? ' sel' : ''}" data-gate="${i}" aria-pressed="${PLC.gate === i}" title="${esc(`${g.id} · ${g.n}${gd.dec ? `: ${m.dec[gd.dec]}` : ''}`)}"><span class="gf-d"><i>${esc(g.no || g.id)}</i></span><span class="gf-l">${esc(g.n)}</span><span class="gf-t">${gd.dec ? `${esc(m.dec[gd.dec])}${gd.date ? ` · ${esc(dIN(gd.date))}` : ''}` : gd.plan ? `plan ${esc(dIN(gd.plan))}` : 'no date'}</span></button>`); }
  });
  return `<div class="gf" role="group" aria-label="${esc(m.long)}">${cells.join('')}</div>`;
}
function docChip(d, gi, k, j) {
  const href = d.kind === 'link' ? (/^https:\/\//i.test(d.url) ? d.url : '') : d.url && /^(\/_blob\/|\/files\/|https:\/\/)/.test(d.url) ? d.url : d.id ? `/_blob/${encodeURIComponent(d.id)}` : '';
  return `<span class="dc">${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(`${d.name}${d.at ? ` · added ${dIN(d.at)}` : ''}${d.by ? ` by ${d.by}` : ''}`)}">${d.kind === 'link' ? '<svg class="lk" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1 1M14 10a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1-1" stroke-linecap="round"/></svg>' : ''}${esc(d.name)}</a>` : esc(d.name)}${d.size ? `<small>${d.size > 1048576 ? `${(d.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(d.size / 1024))} KB`}</small>` : ''}<button type="button" class="dc-x" data-docrm="${gi}|${esc(k)}|${j}" aria-label="Remove ${esc(d.name)}">×</button></span>`;
}
// The files kept against one document of a gate, and the ways to add one.
function docSlot(gi, k, list) {
  return `<div class="dl-docs">${list.map((d, j) => docChip(d, gi, k, j)).join('')}</div>
    <div class="dl-a"><label class="dl-up${ASSETS ? '' : ' off'}"><input type="file" data-up="${gi}|${k}" ${ASSETS ? '' : 'disabled'} accept=".pdf,image/*,.csv,.txt,.md,.json,.mp4,.webm${window.__NME_LOCAL__ ? ',.docx,.doc,.xlsx,.xls,.pptx,.ppt,.dwg,.dxf,.step,.stp,.msg,.eml,.zip' : ''}"><span>Upload</span></label><button type="button" data-link="${gi}|${k}">Add link</button>${mcpAvailable() ? `<button type="button" data-od="${gi}|${k}">From OneDrive</button>` : ''}</div>
    <div class="dl-x" id="dlx-${gi}-${k}" hidden></div>`;
}
const plcPlanForm = (w, rm) => `<form class="plc-plan" id="plc-plan"><label>${w.prog.kind === 'npd' ? 'Market launch' : 'Target'}<select name="target"><option value="">No target</option>${quarterOpts().map((q) => `<option value="${q}"${rm.target === q ? ' selected' : ''}>${fyQ(q)}</option>`).join('')}</select></label>
          <label>Status<select name="status"><option value="">Not set</option>${Object.entries(NPD_STATUS).map(([k, [l]]) => `<option value="${k}"${rm.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Lead<input name="lead" maxlength="60" value="${esc(rm.lead)}" placeholder="Who drives it"></label>
          ${w.prog.kind === 'npd' ? `<label>Model No.<input name="model" maxlength="60" value="${esc(rm.model)}"></label>` : ''}<label class="${w.prog.kind === 'npd' ? 'span2' : 'wide'}">Next milestone<input name="next" maxlength="140" value="${esc(rm.next)}" placeholder="e.g. Prototype build on the line"></label>
          ${w.prog.kind === 'npd' ? `<span class="plc-gtm-h wide">GTM strategy</span>
          <label>Target segment<input name="seg" maxlength="80" value="${esc(rm.seg)}" placeholder="e.g. C&amp;I rooftops"></label>
          <label>Key customers / channel<input name="chan" maxlength="100" value="${esc(rm.chan)}" placeholder="e.g. EPCs, distributors"></label>
          <label>Target price (₹/Wp)<input name="price" type="number" min="0" step="0.01" inputmode="decimal" value="${rm.price != null ? rm.price : ''}" placeholder="e.g. 14.50"></label>
          <label class="wide">Positioning<input name="pos" maxlength="140" value="${esc(rm.pos)}" placeholder="e.g. Lightest G12R for roofs with low load limits"></label>` : ''}</form>`;
// The panel opens once and is then redrawn in place, at the same scroll position.
function plcShow(w, html) {
  const el = $('#plc'), body = `<div class="bt-head"><div class="bt-ttl"><h2 id="md-t">${esc(w.full || w.id)} · ${esc(w.t)}</h2><div class="sub">${esc(w.prog.name)} · ${esc(METH[w.prog.kind].long)} · ${esc(w.d)}</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll"><div class="plc-w">${html}</div></div>`;
  if (el && el.dataset.ws === w.id) { const y = $('#plc .md-scroll').scrollTop; el.innerHTML = body; $('#plc .md-scroll').scrollTop = y; }
  else $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal plc-m" role="dialog" aria-modal="true" aria-labelledby="md-t" id="plc" data-ws="${w.id}">${body}</div></div>`;
  bindPlc(w);
  const kd = w.prog.kind === 'npd' ? 'npd' : 'cip'; if (!canDecide(kd)) document.querySelectorAll('#gdf :is(input,select,textarea),#gdf button[type=submit]').forEach((x) => { x.disabled = true; });
  if (document.body.classList.contains('lab-ro')) document.querySelectorAll('#plc :is(input,select,textarea,button)').forEach((x) => { if (!x.matches('[data-close],[data-gate],[data-rec],[data-recback],[data-files],[data-hxback],[data-fmt]')) x.disabled = true; });
}
function renderPlc() {
  const w = NPD_WS.find((x) => x.id === PLC.ws); if (!w) return;
  if (w.prog.kind === 'npd') return plcShow(w, dsgPanel(w));
  const s = plcState(w), m = s.m, gi = PLC.gate, g = m.gates[gi], gd = s.gs[gi], rm = npdState(w);
  const stIdx = Math.min(gi, m.stages.length - 1), stage = m.stages[stIdx];
  const slot = (k, label, req) => { const list = gd.docs[k] || []; return `<li class="dl${list.length ? ' ok' : ''}"><div class="dl-h"><span class="dl-c" aria-hidden="true">${list.length ? '✓' : ''}</span><b>${esc(label)}</b>${req ? '' : '<small>optional</small>'}</div>
    ${docSlot(gi, k, list)}</li>`; };
  const nReq = g.docs.length, nHave = g.docs.filter((_, j) => (gd.docs[j] || []).length).length, nChk = g.crit.filter((_, j) => gd.checks[j]).length;
  plcShow(w, `
      <div class="plc-sum">
        <div><span>Now</span><b>${s.done ? (w.prog.kind === 'npd' ? `In the market${s.life ? ` · ${esc(s.life)}` : ''}` : 'Closed out') : `${esc(m.stages[s.stage].n)}${s.flag === 'hold' ? ' · on hold' : s.flag === 'recycle' ? ' · recycled' : s.flag === 'kill' ? ` · ${esc(m.dec.kill.toLowerCase())}ped` : ''}`}</b></div>
        <div><span>Next ${m.name === 'DMAIC' ? 'tollgate' : 'gate'}</span><b>${s.nextG ? `${esc(s.nextG.id)} · ${esc(s.nextG.n)}` : '–'}</b>${s.nextPlan ? `<small>planned ${esc(dIN(s.nextPlan))}</small>` : ''}</div>
        <div><span>Gate documents so far</span><b>${s.have} of ${s.need}</b><small>${s.nDocs} file${s.nDocs === 1 ? '' : 's'} and links on file</small></div>
        ${plcPlanForm(w, rm)}
      </div>
      ${gateFlow(w, s)}
      <section class="gd" aria-labelledby="gd-t">
        <div class="gd-h"><h3 id="gd-t">${esc(g.id)} · ${esc(g.n)}</h3><span>${gi < m.stages.length ? `closes stage ${gi + 1}, ${esc(stage.n)}: ${esc(stage.d)}` : 'after production certification and ramp-up: is the product doing what the business case promised, and where is it in its life cycle?'}</span></div>
        <div class="gd-b">
          <div class="gd-l">
            <h4>Must-meet criteria <small>${nChk} of ${g.crit.length} met</small></h4>
            <ul class="gc">${g.crit.map((c, j) => `<li><label><input type="checkbox" data-chk="${j}"${gd.checks[j] ? ' checked' : ''}> ${esc(c)}</label></li>`).join('')}</ul>
            <h4>Gate decision</h4>${deciderNote('cip', gd)}
            <form class="gdf" id="gdf">
              <div class="gdd">${Object.entries(m.dec).map(([k, l]) => `<label class="dd ${k}"><input type="radio" name="dec" value="${k}"${gd.dec === k ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}<label class="dd none"><input type="radio" name="dec" value=""${!gd.dec ? ' checked' : ''}><span>Not decided</span></label></div>
              <div class="gdg"><label>Planned date<input type="date" name="plan" value="${esc(gd.plan)}"></label><label>Decision date<input type="date" name="date" value="${esc(gd.date)}"></label>
                <label class="wide">Gatekeepers<input name="keepers" maxlength="160" value="${esc(gd.keepers)}" placeholder="e.g. Head R&D, Operations, Sales, Quality"></label>
                <label class="wide">Notes and conditions<textarea name="note" rows="3" maxlength="800" placeholder="Conditions of a Go, reasons for Hold / Recycle / ${esc(m.dec.kill)}">${esc(gd.note)}</textarea></label></div>
              <div class="gdx"><button type="submit" class="btn btn-primary">Save the decision</button><span class="ctm-note">${nHave < nReq || nChk < g.crit.length ? `Before a ${esc(m.dec.go)}: ${nReq - nHave} document${nReq - nHave === 1 ? '' : 's'} and ${g.crit.length - nChk} criteri${g.crit.length - nChk === 1 ? 'on' : 'a'} still open.` : 'Every criterion met and every document in.'}${gd.at ? ` Last saved ${esc(dIN(gd.at))}${gd.by ? ` by ${esc(gd.by)}` : ''}.` : ''}</span></div>
            </form>${gateAsk('cip', gd)}
          </div>
          <div class="gd-r">
            <h4>Documents for this ${m.name === 'DMAIC' ? 'tollgate' : 'gate'} <small>${nHave} of ${nReq} in</small></h4>
            <ul class="dls">${g.docs.map((label, j) => slot(String(j), label, true)).join('')}${slot('other', 'Other documents', false)}</ul>
            <p class="ctm-note">${ASSETS && window.__NME_LOCAL__ ? 'Files up to 32 MB: PDF, images, Office files, drawings, mails.' : ASSETS ? 'Upload PDF, images or CSV (up to 32 MB). Word, Excel and PowerPoint files can’t be stored here: save them as PDF, or add their OneDrive link.' : window.__NME_LOCAL__ ? 'This host doesn’t keep uploaded files: add each document’s OneDrive link instead.' : 'Uploading needs edit access to this tracker on claude.ai; anyone can add a link.'}</p>
          </div>
        </div>${histBox([['gates', gateKey(w, g)], ['roadmap', w.id]])}
      </section>`);
}
let PLC_MCP = false; mcpReady.then((m) => { PLC_MCP = !!m; if (m && PLC.ws && $('#plc')) renderPlc(); });
const mcpAvailable = () => PLC_MCP;
async function gateSave(w, gi, patch, note) {
  const g = METH[w.prog.kind].gates[gi];   // only what changed goes out, so a colleague's entries in the same gate stay
  const res = await STORE.merge('gates', gateKey(w, g), { ...patch, at: new Date().toISOString().slice(0, 10), by: whoAmI() });
  if (res === 'fail') toast(storeErr()); else if (note) toast(note);
  return res;
}
// Someone who may not decide hands the gate to those who may: it then stands in their "My actions".
const gateAsk = (k, gd) => (canDecide(k) || gd.dec === 'go' || document.body.classList.contains('lab-ro') ? '' : `<button type="button" class="btn btn-ghost sm" data-gask>${gd.ask ? 'Ask again for the decision' : 'Ask for the decision'}</button>`);
// What a person changed in a form since it was drawn: fields left alone are not sent, so they can't overwrite anyone.
function formChanges(f) {
  const o = {}; for (const x of f.elements) { if (!x.name || x.disabled) continue;
    if (x.type === 'radio') { if (x.checked && !x.defaultChecked) o[x.name] = x.value; } else if (x.tagName === 'SELECT') { const d = [...x.options].find((p) => p.defaultSelected) || x.options[0]; if (d && x.value !== d.value) o[x.name] = x.value; } else if (x.value !== x.defaultValue) o[x.name] = x.value; }
  return o;
}
function bindPlc(w) {
  const root = $('#modal-root'), m = METH[w.prog.kind];
  root.onclick = async (e) => {
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) return closeModal();
    const gb = e.target.closest('button[data-gate]'); if (gb) { PLC.gate = +gb.dataset.gate; PLC.rec = null; renderPlc(); if (gb.matches('.dsi-ap')) $('#gd-t').closest('.gd').scrollIntoView({ block: 'start' }); return; }
    if (w.prog.kind === 'npd' && dsgClick(w, e)) return;
    if (e.target.closest('button[data-gask]')) { const k = w.prog.kind === 'npd' ? 'npd' : 'cip', l = decidersOf(k); await gateSave(w, PLC.gate, { ask: { by: whoAmI(), at: new Date().toISOString() } }, `${l.slice(0, 3).join(', ') || 'The approvers'} now see${l.length === 1 ? 's' : ''} this gate under “My actions”.`); return renderPlc(); }
    const rm = e.target.closest('button[data-docrm]');
    if (rm) { const [gi, k, j] = rm.dataset.docrm.split('|'), gd = gateDoc(w, m.gates[+gi]), list = (gd.docs[k] || []).slice(), [d] = list.splice(+j, 1); if (!d) return; await gateSave(w, +gi, { docs: { [k]: list } }, `Removed “${d.name}” from ${m.gates[+gi].id}.`); if (d.kind === 'asset' && d.id && ASSETS && ASSETS.delete) { try { await ASSETS.delete(d.id); } catch {} } return renderPlc(); }
    const lb = e.target.closest('button[data-link]');
    if (lb) { const [gi, k] = lb.dataset.link.split('|'), box = $(`#dlx-${gi}-${k}`); box.hidden = false; box.innerHTML = `<input type="url" placeholder="https://example…sharepoint.com/…" aria-label="Document link"><input type="text" placeholder="Name (optional)" aria-label="Document name"><button type="button" class="btn btn-ghost sm" data-linkgo="${gi}|${k}">Add</button>`; box.querySelector('input').focus(); return; }
    const lg = e.target.closest('button[data-linkgo]');
    if (lg) { const [gi, k] = lg.dataset.linkgo.split('|'), box = $(`#dlx-${gi}-${k}`), [u, n] = box.querySelectorAll('input'), url = u.value.trim(); if (!/^https:\/\/\S+$/i.test(url)) { toast('Paste a link that starts with https://'); return u.focus(); } const name = (n.value.trim() || decodeURIComponent(url.split('?')[0].split('/').pop() || 'Linked document')).slice(0, 160); await addDoc(w, +gi, k, { kind: 'link', url, name }); return; }
    const ob = e.target.closest('button[data-od]');
    if (ob) { const [gi, k] = ob.dataset.od.split('|'), box = $(`#dlx-${gi}-${k}`); box.hidden = false; box.innerHTML = `<input type="search" placeholder="File name in OneDrive or SharePoint" aria-label="Search OneDrive"><button type="button" class="btn btn-ghost sm" data-odgo="${gi}|${k}">Search</button><div class="od-r"></div>`; box.querySelector('input').focus(); return; }
    const og = e.target.closest('button[data-odgo]');
    if (og) { const [gi, k] = og.dataset.odgo.split('|'), box = $(`#dlx-${gi}-${k}`), q = box.querySelector('input').value.trim(), out = box.querySelector('.od-r'); if (!q) return; out.textContent = 'Searching…';
      try { const mcp = await mcpReady; if (!mcp) throw new Error('OneDrive is not connected in this view'); const hits = blocks(await mcp.callTool(M365, 'sharepoint_search', { query: q, limit: 10, offset: 0 })).filter((h) => h && h.name && /^https:\/\//i.test(String(h.webUrl || ''))).slice(0, 10);
        out.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="od-h" data-odpick="${gi}|${k}|${i}"><b>${esc(h.name)}</b><small>${esc(String(h.webUrl).replace(/^https:\/\/[^/]+/, '').split('/').slice(0, -1).join('/').slice(-70))}</small></button>`).join('') : '<span class="na">Nothing found with that name.</span>';
        out._hits = hits; } catch (err) { out.textContent = `Couldn’t search: ${err && err.message ? err.message : err}`; }
      return; }
    const op = e.target.closest('button[data-odpick]');
    if (op) { const [gi, k, i] = op.dataset.odpick.split('|'), h = op.closest('.od-r')._hits[+i]; if (h) await addDoc(w, +gi, k, { kind: 'link', url: String(h.webUrl), name: String(h.name).slice(0, 160) }); return; }
  };
  root.onchange = async (e) => {
    const t = e.target;
    if (w.prog.kind === 'npd' && await dsgChange(w, t)) return;
    if (t.dataset.chk != null) { const gd = gateDoc(w, m.gates[PLC.gate]), checks = m.gates[PLC.gate].crit.map((_, j) => !!gd.checks[j]); checks[+t.dataset.chk] = t.checked; await gateSave(w, PLC.gate, { checks }); return renderPlc(); }
    if (t.dataset.up && t.files && t.files[0]) {
      const [gi, k] = t.dataset.up.split('|'), f = t.files[0];
      if (!window.__NME_LOCAL__ && OFFICE_RE.test(f.name)) { toast(`${f.name}: Word, Excel, PowerPoint and archive files can’t be stored here. Save it as PDF and upload that, or add its OneDrive link.`); t.value = ''; return; }
      if (!ASSETS) { toast('Uploading needs edit access to this tracker.'); return; }
      const lab = t.closest('.dl-up'); if (lab) lab.classList.add('busy');
      try { const a = await ASSETS.upload(f); await addDoc(w, +gi, k, { kind: 'asset', id: String(a.id), url: String(a.url || ''), name: f.name.slice(0, 160), size: a.sizeBytes || f.size }); }
      catch (err) { toast(err && err.message ? String(err.message) : 'The upload failed.'); if (lab) lab.classList.remove('busy'); }
      return;
    }
    if (t.closest('#plc-plan') && t.name) {
      const v = String(t.value || '').trim(), max = { lead: 60, next: 140, model: 60, seg: 80, pos: 140, chan: 100 }[t.name]; if (!['target', 'status', 'price'].includes(t.name) && !max) return;
      if (await STORE.merge('roadmap', w.id, { [t.name]: t.name === 'price' ? (v !== '' && +v > 0 ? Math.round(+v * 100) / 100 : null) : max ? v.slice(0, max) : v, at: new Date().toISOString(), by: whoAmI() }) === 'fail') toast(storeErr());
    }
  };
  const f = $('#gdf'); document.querySelectorAll('#dsp-f,#dsi-f,#rcf,#plc-plan').forEach((x) => { x.onsubmit = (e) => e.preventDefault(); });
  if (f) f.onsubmit = async (e) => {
    e.preventDefault(); const ch = formChanges(f); if (w.prog.kind === 'npd') return dsgDecide(w, ch, f);
    const dec = f.elements.dec.value || '', patch = {}; if ('dec' in ch) patch.dec = ch.dec; if ('plan' in ch) patch.plan = ch.plan; if ('date' in ch) patch.date = ch.date; else if (dec && !f.elements.date.value) patch.date = today(); if ('keepers' in ch) patch.keepers = ch.keepers.trim().slice(0, 160); if ('note' in ch) patch.note = ch.note.trim().slice(0, 800); if ('life' in ch) patch.life = ch.life;
    if (!Object.keys(patch).length) return toast('Nothing has changed.');
    if ('dec' in ch) Object.assign(patch, apprNow(!!ch.dec));
    const g = m.gates[PLC.gate], gd = gateDoc(w, g), openD = g.docs.filter((_, j) => !(gd.docs[j] || []).length).length, openC = g.crit.filter((_, j) => !gd.checks[j]).length;
    const cond = dec === 'go' && (openD || openC) ? ` Open at this ${m.dec.go}: ${[openD ? `${openD} document${openD === 1 ? '' : 's'}` : '', openC ? `${openC} criteri${openC === 1 ? 'on' : 'a'}` : ''].filter(Boolean).join(' and ')}.` : '';
    const ok = await gateSave(w, PLC.gate, patch, dec ? `${g.id} · ${g.n}: ${m.dec[dec]}${dec === 'go' && PLC.gate + 1 < m.gates.length ? `. ${w.t} moves to ${m.stages[Math.min(PLC.gate + 1, m.stages.length - 1)].n}.` : '.'}${cond}` : `${g.id} saved.`);
    if (ok !== 'fail' && ch.dec === 'go' && PLC.gate + 1 < m.gates.length) PLC.gate++;
    renderPlc();
  };
}
async function addDoc(w, gi, k, d) {
  const m = METH[w.prog.kind], gd = gateDoc(w, m.gates[gi]), list = [...(gd.docs[k] || []), { ...d, at: today(), by: whoAmI() }].slice(-40);
  const res = await gateSave(w, gi, { docs: { [k]: list } }, `Added “${d.name}” to ${m.gates[gi].id}.`);
  if (res !== 'fail') renderPlc();
}
STORE.watch('gates', () => { if (S.view === 'npd') renderNpd(); plcRefresh(); });
STORE.watch('design', () => { if (S.view === 'npd') renderNpd(); plcRefresh(); });
