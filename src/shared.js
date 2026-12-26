// ===================== Who changed what, and who may decide =====================
// Every saved entry has a history: who, when, what it was and what it became. An earlier entry can be put back.
// Stage gates, tollgates and evaluation decisions are taken by the named approvers; admins keep the list. The server
// checks both (server/shared.mjs): this file only shows them.
const DECIDE = { npd: 'NPD stage gates', cip: 'CIP tollgates', eval: 'Material evaluations', ctm: 'CTM engine' };
const RIGHTS = { admin: false, may: { npd: false, cip: false, eval: false, ctm: false }, approvers: {}, people: [], known: false };
const IN_PREVIEW = document.body.classList.contains('lab-shell');
function rightsTake(j) { if (!j) return; Object.assign(RIGHTS, { admin: !!j.admin, may: { ...RIGHTS.may, ...(j.may || {}) }, known: true }, j.approvers ? { approvers: j.approvers } : {}, j.people ? { people: j.people } : {}); }
rightsTake(USER.rights);
const ME_ID = () => (IN_PREVIEW ? 'demo.admin@example.com' : String(USER.email || '').toLowerCase());
async function rightsLoad() {
  if (STORE.mode === 'db') { try { rightsTake(await STORE.rights()); } catch {} }
  else {   // no server: the same rules, worked out here
    const d = STORE.get('approvers', 'list') || {}, people = window.__NME_PEOPLE__ || [], ap = Object.fromEntries(Object.keys(DECIDE).map((k) => [k, Object.keys(d[k] || {}).filter((e) => d[k][e])]));
    rightsTake({ admin: true, approvers: ap, people, may: Object.fromEntries(Object.keys(DECIDE).map((k) => [k, !ap[k].length || ap[k].includes(ME_ID())])) });
  }
}
const canDecide = (k) => !!RIGHTS.may[k] && !document.body.classList.contains('lab-ro');
const personName = (e) => (RIGHTS.people.find((p) => p.id === e) || {}).name || String(e).split('@')[0].split('.').filter(Boolean).map((w) => w.replace(/^./, (c) => c.toUpperCase())).join(' ');
const decidersOf = (k) => { const l = RIGHTS.approvers[k] || []; return l.length ? l.map(personName) : RIGHTS.people.filter((p) => p.admin).map((p) => p.name); };
const atT = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${dIN(iso.length > 10 ? localDay(d) : iso)}${iso.length > 10 ? `, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''}`; };
// Without a server (the preview) the page notes who decided; the server does it from the person signed in.
const apprNow = (decided) => (STORE.mode === 'local' ? { appr: decided ? { by: whoAmI(), at: new Date().toISOString() } : null, ask: null } : {});
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// The line over a decision: who may take it, who asked for it, who took it.
function deciderNote(k, d) {
  const l = decidersOf(k), who = l.length ? `${l.slice(0, 4).join(', ')}${l.length > 4 ? ` and ${l.length - 4} more` : ''}` : 'the named approvers', edit = RIGHTS.admin ? ' <button type="button" class="linkbtn" data-approvers>Change who approves</button>' : '';
  const took = d.appr && d.appr.by ? `<span class="apr ok">Decided by <b>${esc(d.appr.by)}</b> on ${esc(atT(d.appr.at))}</span>` : '', ask = d.ask && d.ask.by ? `<span class="apr ask">${esc(d.ask.by)} asked for this decision on ${esc(atT(d.ask.at))}</span>` : '';
  return `<div class="aprs">${took}${ask}<span class="apr">${canDecide(k) ? 'You can decide here.' : `Decided by ${esc(who)}.`}${edit}</span></div>`;
}

// ---------- the approvers dialog ----------
function openApprovers(from) {
  opener = from || opener; const ap = RIGHTS.approvers, ppl = RIGHTS.people;
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal md apd" role="dialog" aria-modal="true" aria-labelledby="ap-t">
    <div class="bt-head"><div class="bt-ttl"><h2 id="ap-t">Who approves</h2><div class="sub">While a column has no tick, the admins decide there. The first tick limits it to the people ticked.</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll">${ppl.length ? `<div class="tbl-wrap"><table class="ttbl ap-tb"><thead><tr><th>Name</th>${Object.values(DECIDE).map((l) => `<th class="c">${l}</th>`).join('')}</tr></thead><tbody>${ppl.map((p) => `<tr><td>${esc(p.name)}${p.admin ? '<small>admin</small>' : ''}</td>${Object.keys(DECIDE).map((k) => `<td class="c"><label><input type="checkbox" data-ap="${k}|${esc(p.id)}"${(ap[k] || []).includes(p.id) ? ' checked' : ''}${RIGHTS.admin ? '' : ' disabled'} aria-label="${esc(`${p.name}: ${DECIDE[k]}`)}"></label></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="ctm-note">The list of people comes from the server.</p>'}
    <p class="ctm-note" id="ap-now">${apNow()}</p>${histBox([['approvers', 'list']])}</div></div></div>`;
  document.body.classList.add('md-open'); $('#modal-root [data-close].rowbtn').focus();
  const root = $('#modal-root'); root.onclick = (e) => { if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) closeModal(); };
  root.onchange = async (e) => { const t = e.target; if (!t.dataset.ap) return; const [k, id] = t.dataset.ap.split('|'); if (await STORE.merge('approvers', 'list', { [k]: { [id]: t.checked }, at: new Date().toISOString(), by: whoAmI() }) === 'fail') { t.checked = !t.checked; return toast(storeErr()); } await rightsLoad(); const n = $('#ap-now'); if (n) n.innerHTML = apNow(); };
}
const apNow = () => Object.entries(DECIDE).map(([k, l]) => `<b>${l}:</b> ${esc(decidersOf(k).join(', ') || 'nobody yet')}${(RIGHTS.approvers[k] || []).length ? '' : ' (admins)'}`).join('<br>');
document.addEventListener('click', (e) => { const b = e.target.closest('button[data-approvers]'); if (b) { e.stopPropagation(); const back = PLC.ws && $('#plc') ? PLC.ws : ''; openApprovers(back ? null : b); if (back) { const c = $('#modal-root'), was = c.onclick, g = PLC.gate; c.onclick = (x) => { was(x); if (!c.innerHTML) openPlc(back, null, g); }; } } }, true);

// ---------- history ----------
const HX = new Map(); let hxN = 0;
const histBox = (refs, label = 'Change history') => `<details class="hx" data-hx="${esc(JSON.stringify(refs))}"><summary>${esc(label)}</summary><div class="hx-b"><p class="ctm-note">Reading…</p></div></details>`;
const hxVal = (v, p, col, id) => {
  if (col === 'engine') return engLabel(v);
  if (MERGE.none(v)) return v === false ? 'no' : 'empty'; if (v === true) return 'yes'; if (typeof v === 'object' && v.big) return 'a long entry';
  const s = String(v), last = p[p.length - 1];
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(s)) return atT(s);
  if (typeof v !== 'object') { const code = col === 'gates' && last === 'dec' ? (METH[/_S\d$/.test(id) ? 'npd' : 'ci'].dec[s]) : last === 'st' && col === 'gates' ? DST[s] : last === 'st' && col === 'evalset' ? (STATUS[s] || [])[0] : last === 'key' ? (MATRIX[s] || {}).label : last === 'type' && col === 'evalset' ? (TYPES[s] || {}).s : p[0] === 'res' ? (RES[s] || [])[1] : last === 'status' && col === 'roadmap' ? (NPD_STATUS[s] || [])[0] : last === 'target' && col === 'roadmap' ? fyQ(s) : last === 'status' && col === 'meetings' ? MT_RST[s] : ''; return code || (s.length > 180 ? `${s.slice(0, 179)}…` : s); }
  if (v.by && v.at && Object.keys(v).length <= 3) return `${v.by}, ${atT(v.at)}`;
  return v.name || v.n || v.item || (Array.isArray(v) ? `${v.length} entr${v.length === 1 ? 'y' : 'ies'}` : 'an entry');
};
const HX_F = { own: 'owner', due: 'target date', st: 'status', rem: 'remarks', dec: 'decision', date: 'date', plan: 'target date', resp: 'responsibility', keepers: 'approved together with', note: 'remarks', life: 'life-cycle stage', ask: 'asked for a decision', target: 'launch target', status: 'status', lead: 'lead', next: 'next milestone', seg: 'target segment', pos: 'positioning', chan: 'customers and channel', price: 'target price', model: 'model no.', pdate: 'planning date', peng: 'Engineer D&D', phead: 'Head D&D', eng: 'Engineer D&D', head: 'Head D&D', remarks: 'remarks', concl: 'conclusion', key: 'BOM item', type: 'change type', disp: 'dispatch to', attendees: 'attendees', general: 'general points', name: 'name', v: 'value' };
function hxLabel(col, id, p) {
  const f = (k) => HX_F[k] || String(k), g = /_(S(\d)|T[DMAIC])$/.exec(id), tail = typeof p[p.length - 1] === 'string' && p[p.length - 1][0] !== '#' ? p[p.length - 1] : '';
  if (col === 'gates' && g) {
    const m = METH[g[2] ? 'npd' : 'ci'], G = m.gates.find((x) => (x.key || x.id) === g[1]) || { docs: [], crit: [] }, S0 = g[2] ? `Stage ${DSG[g[2] - 1].no}` : G.id;
    if (p[0] === 'items') return `${S0}, ${(G.docs[+p[1]] || 'document')}: ${f(p[2])}`;
    if (p[0] === 'docs') { const k = String(p[1]); return `${S0}, files of ${k === 'other' ? 'other documents' : k[0] === 'r' ? (DREC[k.slice(1).split('_')[0]] || {}).n || 'a design record' : G.docs[+k] || 'a document'}`; }
    if (p[0] === 'checks') return `${S0}: ${G.crit[+p[1]] || 'criterion'}`;
    return `${g[2] ? `Stage Gate ${DSG[g[2] - 1].no}` : G.id}: ${f(p[0])}`;
  }
  if (col === 'design') { const k = id.slice(id.indexOf('_') + 1).split('_')[0], F = DREC[k]; return `${F ? F.n : 'Design record'}: ${p[0] === 'rows' && F ? (F.rows[+p[1]] || ['point'])[0] : p[0] === 'nos' && F ? `${F.two}, ${(F.rows[+p[1]] || [''])[0]}` : f(p[0])}`; }
  if (col === 'evalset') return p[0] === 'res' ? `Result, ${p[1]}` : p[0] === 'files' ? (String(p[1])[0] === 'd' ? `Supplier document ${(DOCS[+String(p[1]).slice(2)] || [''])[0]}` : `Test report, ${String(p[1]).slice(2)}`) : p[0] === 'dec' ? `Decision ${f(p[1] || 'date')}` : f(p[0]).replace(/^./, (c) => c.toUpperCase());
  if (col === 'meetings') return p[0] === 'notes' ? `Actions for ${vendorOfKey(p[1])}` : p[0] === 'requests' ? `Request${tail ? `: ${f(tail)}` : ''}` : f(p[0]).replace(/^./, (c) => c.toUpperCase());
  if (col === 'approvers') return `${DECIDE[p[0]] || 'Approver'}: ${personName(p[1] || '')}`;
  if (col === 'engine') return 'CTM engine in use';
  if (col === 'forecast') return typeof FC_LABEL === 'function' ? FC_LABEL(id, p) : 'Forecast';
  return `Project plan: ${f(p[0])}`;
}
const vendorOfKey = (k) => { const r = R.find((x) => supKey(x.vendor) === k); return r ? r.vendor : k; };
async function hxLoad(box) {
  const b = box.querySelector('.hx-b'), refs = JSON.parse(box.dataset.hx); let l = [];
  try { l = (await Promise.all(refs.map(async ([c, id]) => (await STORE.history(c, id)).map((e) => ({ ...e, c, id }))))).flat().sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 80); } catch (e) { b.innerHTML = `<p class="ctm-note">The history could not be read: ${esc(e.message || e)}</p>`; return; }
  const rows = l.map((e) => { const o = e.del ? ['<li>Removed all of it</li>'] : (e.ops || []).filter((x) => !(e.c === 'meetings' && x.p[0] === 'snap') && !(['rec', 'log', 'appr'].includes(x.p[0]))).slice(0, 14).map((x) => { const plainOld = x.f === undefined || typeof x.f !== 'object', can = !x.a && plainOld && x.p[0] !== 'ask' && !document.body.classList.contains('lab-ro') && !(e.c === 'gates' && ['dec', 'date'].includes(x.p[0])) && !(e.c === 'evalset' && ['st', 'dec'].includes(x.p[0])) && e.c !== 'approvers', k = String(++hxN); if (can) HX.set(k, { c: e.c, id: e.id, p: x.p, v: x.f });
      return `<li><span>${esc(hxLabel(e.c, e.id, x.p))}</span> ${x.a ? `added <b>${esc(hxVal(x.t, x.p, e.c, e.id))}</b>` : x.t === undefined ? `removed <b>${esc(hxVal(x.f, x.p, e.c, e.id))}</b>` : MERGE.none(x.f) && e.c !== 'engine' ? `<b>${esc(hxVal(x.t, x.p, e.c, e.id))}</b>` : `<s>${esc(hxVal(x.f, x.p, e.c, e.id))}</s> <b>${esc(hxVal(x.t, x.p, e.c, e.id))}</b>`}${can && !MERGE.none(x.f) && e.c !== 'engine' ? ` <button type="button" class="linkbtn" data-hxback="${k}">Put back</button>` : ''}</li>`; });
    return o.length ? `<li class="hx-e"><span class="hx-w"><b>${esc(e.by || 'Someone')}</b> ${esc(atT(e.at))}</span><ul>${o.join('')}</ul></li>` : ''; }).join('');
  b.innerHTML = rows ? `<ol class="hx-l">${rows}</ol>` : `<p class="ctm-note">Nothing has been changed yet.${STORE.mode === 'local' ? '' : ' Entries from before this version have no history.'}</p>`;
}
document.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('details.hx') && e.target.open) hxLoad(e.target); }, true);
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-hxback]'); if (!b) return; const h = HX.get(b.dataset.hxback); if (!h) return; b.disabled = true;
  const res = await STORE.setAt(h.c, h.id, h.p, h.v); toast(res === 'fail' ? storeErr() : `Put back: ${hxLabel(h.c, h.id, h.p)}.`); const box = b.closest('details.hx'); if (box) hxLoad(box);
});
// Two people in the same field: the later entry stands, and the person who made it is told whose it replaced.
addEventListener('nme-clash', (e) => { const { col, id, clash } = e.detail, c = clash[0]; toast(`${c.by || 'A colleague'} had just set “${hxLabel(col, id, c.p)}” to “${hxVal(c.now, c.p, col, id)}”. Your entry replaced it; theirs is in the change history.`, 9000); });
addEventListener('nme-resent', () => toast('The server is back. Your changes are saved.'));
STORE.watch('approvers', () => { if (STORE.state('approvers') === 'loading') return; const was = JSON.stringify([RIGHTS.may, RIGHTS.approvers]); rightsLoad().then(() => { if (JSON.stringify([RIGHTS.may, RIGHTS.approvers]) !== was) { if ($('#plc')) plcRefresh(); if ($('#eng-line')) $('#eng-line').innerHTML = engLine(); } }); });
