// ===================== NPD & CIP Programmes: three windows, NPD, CIP and Line-wise CTM data =====================
// NPD and CIP share nothing on screen: each window has its own roadmap, totals, projects, method and notes.
// The programmes and workstreams are fixed here; where each one stands (phase, target quarter, status, lead, next
// milestone) is set by the team in the page and shared (roadmap/<workstream>), so the roadmap stays live.
const NPD_PHASES = ['Scope', 'Design', 'Build & trial', 'Validate', 'Report / certify', 'Release'];
const NPD_STATUS = { track: ['On track', '#0aac23'], risk: ['At risk', '#f2a600'], blocked: ['Blocked', '#dc3c3d'], done: ['Done', '#4F7FA6'], hold: ['On hold', '#8C99A3'] };
const NPD = [
  { id: 'frame', n: 1, name: 'Frame programme', rs: 'Frame programme', col: '#2E6FB7', kind: 'npd', tags: ['NPD'], ws: [
    { id: '1a', rs: 'Slim frame', t: 'Slim frame', d: 'Example project: design and in-house validation' },
    { id: '1b', rs: 'New frame alloy', t: 'New frame alloy', d: 'Example project: tests and cost study' },
  ] },
  { id: 'optical', n: 2, name: 'Optical gains', col: '#0098D6', kind: 'ci', tags: ['CIP', 'CTM project'], ws: [
    { id: '2a', rs: 'Front glass\ntransmittance', t: 'Front glass transmittance', d: 'Example project', k: ['k3', 'k4'] },
    { id: '2b', rs: 'Rear reflection', t: 'Rear reflection', d: 'Example project', k: ['k11'] },
    { id: '2c', rs: 'Glass coatings', t: 'Glass coatings compared', d: 'Example project', k: ['k3'] },
    { id: '2d', rs: 'Reflective\nbus ribbon', t: 'Reflective bus ribbon', d: 'Example project with a CTM study', k: ['k11', 'k13'], ctm: 'bus' },
  ] },
  { id: 'light', n: 3, name: 'Lightweight module', rs: 'Lightweight module', col: '#0F9D74', kind: 'npd', tags: ['NPD'], ws: [
    { id: '3a', t: 'Lightweight rooftop module', d: 'Example project' },
  ] },
  { id: 'qcut', n: 4, name: 'New module format', rs: 'New module format', col: '#E0711E', kind: 'npd', tags: ['NPD'], ws: [
    { id: '4a', t: 'New module format', d: 'Example project' },
  ] },
  { id: 'bench', n: 5, name: 'Market benchmark', col: '#7C5CD6', kind: 'ci', tags: ['CIP'], ws: [
    { id: '5a', rs: 'Benchmark', t: 'Benchmark against the market', d: 'Example project' },
  ] },
  { id: 'pctm', n: 6, name: 'Production line CTM data', col: '#C2417A', kind: 'ci', tags: ['CIP'], ws: [
    { id: '6a', rs: 'Production line\nCTM data', t: 'Production line CTM, LN-4 · LN-5 · LN-6', d: 'CTM of the lines with BOM and PP numbers', link: 'ctm' },
  ] },
];
// Numbering on screen is per track. Internal ids (1a, 2d …) do not change, because saved plans and gate decisions are keyed by them.
const NP_TRACK = { npd: 'NPD', ci: 'CIP' };
(function numberTracks() {
  for (const kind of ['npd', 'ci']) {
    let pn = 0, wn = 0;
    for (const p of NPD.filter((x) => x.kind === kind)) {
      if (kind === 'npd') { pn++; p.lbl = String(pn); p.ws.forEach((w, i) => { w.lbl = p.ws.length > 1 ? `${pn}${'abcdefgh'[i]}` : String(pn); }); }
      else { const a = wn + 1; p.ws.forEach((w) => { w.lbl = String(++wn); }); p.lbl = a === wn ? String(a) : `${a}–${wn}`; }
      p.ws.forEach((w) => { w.full = `${NP_TRACK[kind]} ${w.lbl}`; });
    }
  }
})();
const NPD_WS = NPD.flatMap((p) => p.ws.map((w) => ({ ...w, prog: p })));
const kName = (k) => (CTM.FACTORS.find((f) => f[0] === k) || [k, k])[1];
S.npd = 'npd';
function npdState(w) {
  const d = STORE.get('roadmap', w.id) || {};
  const ph = Number.isInteger(+d.phase) && +d.phase >= 0 && +d.phase < NPD_PHASES.length && d.phase !== '' && d.phase != null ? +d.phase : null;
  return { phase: ph, status: NPD_STATUS[d.status] ? d.status : '', target: /^\d{4}-Q[1-4]$/.test(d.target || '') ? d.target : '', lead: String(d.lead || '').slice(0, 60), next: String(d.next || '').slice(0, 140), note: String(d.note || '').slice(0, 400), seg: String(d.seg || '').slice(0, 80), pos: String(d.pos || '').slice(0, 140), chan: String(d.chan || '').slice(0, 100), model: String(d.model || '').slice(0, 60), pdate: isDay(d.pdate), peng: String(d.peng || '').slice(0, 60), phead: String(d.phead || '').slice(0, 60), price: Number.isFinite(+d.price) && d.price !== '' && d.price != null && +d.price > 0 ? +d.price : null, at: String(d.at || '').slice(0, 10), by: String(d.by || '').slice(0, 60) };
}
// FY quarters: 2026-Q4 = Jan–Mar 2027 (FY 2026-27 Q4)
const fyQ = (q) => { if (!q) return ''; const [y, n] = q.split('-Q'); return `Q${n} FY ${y}-${String(+y + 1).slice(2)}`; };
const qMonths = (q) => { const [y, n] = q.split('-Q').map(Number); return [['Apr', 'Jun'], ['Jul', 'Sep'], ['Oct', 'Dec'], ['Jan', 'Mar']][n - 1].map((m, i) => `${m} ${n === 4 ? y + 1 : y}`).join('–'); };
function quarterOpts() { const fy = +curFY().slice(0, 4), out = []; for (let y = fy - 1; y <= fy + 2; y++) for (let n = 1; n <= 4; n++) out.push(`${y}-Q${n}`); return out; }
const progShare = (p) => p.ws.reduce((a, w) => a + plcShare({ ...w, prog: p }), 0) / p.ws.length;

const NP_WIN = {
  npd: ['NPD Programmes', 'New product development in the design stage gate process: the roadmap, and every project’s action plans, design records and GTM strategy.'],
  ci: ['CIP Programmes', 'Continuous improvement on DMAIC: the roadmap, and every project’s tollgates, documents and targets.'],
  ctm: ['Line-wise CTM data', 'Cell-to-module ratio of LN-4, LN-5 and LN-6 by day and month, and the BOM forecast.'],
};
function renderNpd() {
  const root = $('#npd-root'); if (!root) return;
  const [title, sub] = NP_WIN[S.npd]; $('#npd-h1').textContent = title; $('#npd-sub').textContent = sub;
  $('#npd-win').hidden = S.npd !== 'npd'; $('#cip-win').hidden = S.npd !== 'ci'; $('#pc-wrap').hidden = S.npd !== 'ctm';
  document.querySelectorAll('#npd-nav button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.npd === S.npd)));
  if (S.npd === 'ctm') { renderPc(); return; }
  const kind = S.npd, m0 = METH[kind], progs = NPD.filter((p) => p.kind === kind), ws = progs.flatMap((p) => p.ws.map((w) => ({ ...w, prog: p })));
  const st = ws.map(plcState), gatesN = ws.length * m0.gates.length, passed = st.reduce((a, g) => a + g.passed, 0), docs = st.reduce((a, g) => a + g.nDocs, 0), ctmN = ws.filter((w) => w.k).length;
  const gw = kind === 'npd' ? 'stage gate' : 'tollgate', items = kind === 'npd' ? st.reduce((a, g) => [a[0] + g.gs.reduce((b, x) => b + dsgReady(x), 0), a[1] + g.gs.reduce((b, x) => b + x.items.length, 0)], [0, 0]) : null, recs = kind === 'npd' ? ws.flatMap(dsgRecs) : null;
  const board = (kind) => { const m = METH[kind], ps = NPD.filter((p) => p.kind === kind);
    return `<div class="np-board" role="table" aria-label="${esc(m.long)}" style="--ns:${m.stages.length}">
      <div class="np-bt"><h2>${kind === 'npd' ? 'New product development' : 'Continuous improvement'}</h2><span>${esc(m.long)}: ${kind === 'npd' ? 'each stage closes at its stage gate exit, once the departments have prepared and reviewed its documents. Stage Gate V opens volume production' : 'each phase ends at a tollgate review: Pass, Hold, Redo or Stop'}.</span></div>
      <div class="np-row np-hd" role="row"><span role="columnheader">Programme and project</span><span class="np-phs" role="columnheader">${m.stages.map((st, i) => `<span class="np-ph"><i>${st.no || i + 1}</i>${esc(st.n)}</span>`).join('')}</span><span role="columnheader">${kind === 'npd' ? 'GTM Strategy' : 'Next gate · target'}</span></div>
      ${ps.map((p) => `<div class="np-prog" id="np-${p.id}" style="--pc:${p.col}" role="rowgroup">
        <div class="np-ph-h" role="row"><span class="np-pn${p.lbl.length > 2 ? ' wide' : ''}">${p.lbl}</span><b>${esc(p.name)}</b>${p.tags.map((t) => `<span class="np-tag${t === 'CTM project' ? ' ctm' : t === 'NPD' ? ' npd' : ''}">${esc(t)}</span>`).join('')}</div>
        ${p.ws.map((w) => npdRow({ ...w, prog: p }, p)).join('')}</div>`).join('')}</div>`; };
  $(kind === 'npd' ? '#npd-win' : '#cip-win').innerHTML = `${roadSvg(kind)}
    <div class="np-facts"><span><b>${progs.length}</b> programmes</span><span><b>${ws.length}</b> projects${kind === 'npd' ? '' : ` on ${esc(m0.name)}`}</span><span><b>${passed}</b> of ${gatesN} ${gw}s passed</span><span>${items ? `<b>${items[0]}</b> of ${items[1]} documents reviewed</span><span><b>${recs.filter((r) => r.done).length}</b> of ${recs.length} design records complete</span><span>` : ''}<b>${docs}</b> ${items ? 'file' : 'document'}${docs === 1 ? '' : 's'} on file</span>${ctmN ? `<span><b>${ctmN}</b> feed the CTM project</span>` : ''}<span class="np-set">${passed ? esc(STORE.where()) : `No ${gw} is decided yet: ${kind === 'npd' ? 'open a project to set its design planning, action plans and design records, and to approve each stage gate.' : `open a project to plan its ${gw}s, upload the documents and record each decision.`}`}</span></div>
    ${board(kind)}
    <p><button type="button" class="btn btn-ghost sm" data-xl="npd">All projects and stage documents in Excel</button></p>
    <p class="ctm-note">${kind === 'npd' ? `Stages, documents and responsibilities: Design Stage Gate Process, ${DSG_DOC.no}, ${DSG_DOC.rev}. Plans and design records: formats DOC-03 to DOC-08. The stage titles are short labels for this page; the process numbers its stages without naming them.` : 'DMAIC as in Six Sigma. CTM factors are those of the CTM_Fundamentals_Model that the optical work moves.'}</p>`;
}
function npdRow(w, p) {
  const s = npdState(w), g = plcState(w), m = g.m, st = NPD_STATUS[s.status];
  const extra = [];
  if (w.k) extra.push(`<span class="np-k">CTM: ${w.k.map((k) => `<em title="${esc(kName(k))}">${k} ${esc(kName(k))}</em>`).join('')}</span>`);
  if (w.ctm) { const ds = STORE.all('ctm').map(ctmNorm).filter((d) => d && d.item === w.ctm); if (ds.length) { const best = ds.map((d) => { const rs = ctmRun(d), c = rs.find((x) => x.ctl) || rs[0], b = rs.filter((x) => !x.ctl).sort((a, b2) => b2.res.pmod - a.res.pmod)[0]; return b ? b.res.pmod - c.res.pmod : 0; }).sort((a, b) => b - a)[0]; extra.push(`<span class="np-k">${ds.length} bus ribbon CTM stud${ds.length === 1 ? 'y' : 'ies'} · best ${sgn(best)} W vs control</span>`); } }
  if (w.link === 'ctm') { const n = new Set(pcPoints().map((x) => x.month)).size; extra.push(`<button type="button" class="np-go" data-npd="ctm">${n ? `Open Line-wise CTM data · ${n} month${n === 1 ? '' : 's'}` : 'Open Line-wise CTM data'}</button>`); }
  if (w.prog.kind === 'npd' && !g.done) extra.push(`<span class="np-nx">Next: <b>${esc(g.nextG.id)} · ${esc(g.nextG.n)}</b>${g.flag ? ` · ${esc(g.flag === 'kill' ? m.dec.kill.toLowerCase() + 'ped' : g.flag === 'hold' ? 'on hold' : 'recycled')}` : ''}${g.nextPlan ? ` · ${esc(dIN(g.nextPlan))}` : ''}</span>`);
  if (w.prog.kind === 'npd') { const gd = g.gs[g.stage], rq = DSG[g.stage].rec, rn = rq.filter((k) => recState(w, k, g.stage).done).length; extra.push(`<span class="np-docs">${g.done ? `${g.nDocs} file${g.nDocs === 1 ? '' : 's'} on file` : `Stage ${DSG[g.stage].no}: ${dsgReady(gd)} of ${gd.items.length} documents reviewed${rq.length ? `, ${rn} of ${rq.length} design record${rq.length === 1 ? '' : 's'} complete` : ''}${g.nDocs ? ` · ${g.nDocs} file${g.nDocs === 1 ? '' : 's'}` : ''}`}</span>`); }
  else extra.push(`<span class="np-docs">${g.done || !g.need ? `${g.nDocs} document${g.nDocs === 1 ? '' : 's'} on file` : `Gate documents ${g.have} of ${g.need} so far${g.nDocs > g.have ? ` · ${g.nDocs} on file` : ''}`}</span>`);
  const cells = m.stages.map((_, i) => `<span class="np-cell${i < g.passed ? ' past' : ''}${i === g.stage && !g.done ? ' now' : ''}"></span>`).join('');
  const gates = m.gates.slice(0, m.stages.length).map((gt, i) => { const d = g.gs[i].dec; return `<button type="button" class="np-gate ${d || (i === g.passed && !g.done ? 'due' : '')}" data-ws="${w.id}" data-g="${i}" style="left:calc(${((i + 1) / m.stages.length) * 100}% - 7px)" title="${esc(`${gt.id} · ${gt.n}${d ? `: ${m.dec[d]}` : ''}${g.gs[i].plan ? ` · planned ${dIN(g.gs[i].plan)}` : ''}`)}" aria-label="${esc(`${gt.id} ${gt.n}${d ? `, ${m.dec[d]}` : ', not decided'}`)}"></button>`; }).join('');
  const pinAt = g.done ? 1 : (g.stage + 0.5) / m.stages.length;
  return `<div class="np-row np-ws" id="npw-${w.id}" role="row">
    <button type="button" class="np-wt" data-ws="${w.id}" aria-label="${esc(`${w.full} ${w.t}: ${m.stages[g.stage].n}. Open its life-cycle plan`)}"><span class="np-id">${w.lbl}</span><span><b>${esc(w.t)}</b><small>${esc(w.d)}</small></span></button>
    <div class="np-track" role="cell">${cells}<span class="np-fill" style="width:calc(${pinAt * 100}% - 4px)"></span>${gates}<span class="np-pin${g.done ? ' done' : g.flag ? ` ${g.flag}` : ''}" style="left:calc(${pinAt * 100}% - ${g.done ? 4 : 0}px)" title="${esc(m.stages[g.stage].n)}"></span>
      <div class="np-extra">${extra.join('')}</div></div>
    <div class="np-meta" role="cell">${w.prog.kind === 'npd' ? gtmCell(w, s, g, st) : `${g.done ? `<span class="np-q">Closed out</span>` : `<span class="np-ng">${esc(g.nextG.id)} · ${esc(g.nextG.n)}${g.flag ? ` · ${esc(g.flag === 'kill' ? m.dec.kill.toLowerCase() + 'ped' : g.flag === 'hold' ? 'on hold' : 'recycled')}` : ''}</span>${g.nextPlan ? `<span class="np-q">${esc(dIN(g.nextPlan))}</span>` : ''}`}${s.target ? `<span class="np-q" title="${esc(qMonths(s.target))}">Target ${esc(fyQ(s.target))}</span>` : ''}${st ? `<span class="np-st"><i style="background:${st[1]}"></i>${esc(st[0])}</span>` : ''}${s.lead ? `<span class="np-lead">${esc(s.lead)}</span>` : ''}`}</div></div>`;
}
// The GTM Strategy column of an NPD row: market launch quarter, segment, positioning, customers or channel and price.
function gtmCell(w, s, g, st) {
  const rows = [['Segment', s.seg], ['Positioning', s.pos], ['Customers', s.chan], ['Price', s.price != null ? `₹ ${s.price.toFixed(2)}/Wp` : '']].filter((r) => r[1]);
  const launch = g.done ? `<span class="np-q">Volume production${g.life ? ` · ${esc(g.life)}` : ''}</span>` : s.target ? `<span class="np-q" title="${esc(qMonths(s.target))}">Launch ${esc(fyQ(s.target))}</span>` : '';
  const body = rows.map(([k, v]) => `<span class="np-gtm" title="${esc(`${k}: ${v}`)}"><em>${k}</em>${esc(v)}</span>`).join('');
  return `${launch}${body}${!launch && !rows.length ? `<button type="button" class="np-gtm-set" data-ws="${w.id}">Plan the GTM strategy</button>` : ''}${st ? `<span class="np-st"><i style="background:${st[1]}"></i>${esc(st[0])}</span>` : ''}${s.lead ? `<span class="np-lead">${esc(s.lead)}</span>` : ''}`;
}
// The hero: the window's own road. NPD shows its programmes (with their projects listed under them); CIP shows every
// project on its own, with a bracket naming the programme a group of projects belongs to.
const ROAD_LANES = [
  { kind: 'npd', tag: 'NPD', title: 'New product development', sub: 'Stage gates I to V', col: '#0A2A3C' },
  { kind: 'ci', tag: 'CIP', title: 'Continuous improvement', sub: 'DMAIC, five tollgates', col: '#0A2A3C' },
];
// A station: a disc on the track with one arc per stage. Passed stages are solid, the stage it is in now is lit in a
// paler tone, the rest wait in grey.
function roadRing(x, y, r, col, n, passed, stage, num, fs) {
  const C = 2 * Math.PI * r, seg = C / n, gap = 5;
  const arcs = Array.from({ length: n }, (_, i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${i < passed ? col : i === stage ? col : '#D5E2E9'}"${i === stage && i >= passed ? ' stroke-opacity=".45"' : ''} stroke-width="8" stroke-dasharray="${(seg - gap).toFixed(2)} ${(C - seg + gap).toFixed(2)}" stroke-dashoffset="${(-(i * seg + gap / 2)).toFixed(2)}" transform="rotate(-90 ${x} ${y})"/>`).join('');
  return `<circle cx="${x}" cy="${y}" r="${r + 9}" fill="#fff"/>${arcs}<text x="${x}" y="${y + fs * 0.33}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${col}">${esc(num)}</text>`;
}
const roadProg = (ws) => { const g = ws.map(plcState), low = g.reduce((a, b) => (b.passed < a.passed ? b : a)); return [low.m.stages.length, Math.min(low.passed, low.m.stages.length), low.done ? -1 : low.stage]; };
function roadLines(x, y0, lines) {   // [[text, size, weight, colour]] centred under a pin, 16–17 px apart
  let y = y0;
  return lines.map(([t, fz, fw, c]) => { const out = `<text x="${x}" y="${y}" text-anchor="middle" font-size="${fz}" font-weight="${fw}" fill="${c}">${esc(t)}</text>`; y += 17; return out; }).join('');
}
const npStage = (w) => { const g = plcState(w); return g.done ? (w.prog.kind === 'npd' ? 'Volume production' : 'Closed out') : `${g.m.stages[g.stage].no ? `Stage ${g.m.stages[g.stage].no}` : g.m.stages[g.stage].n}`; };
function roadmapProg(p, x, y) {   // an NPD programme: one pin, its projects listed underneath when it has more than one
  const share = progShare(p), many = p.ws.length > 1, wl = p.ws.map((w0) => ({ ...w0, prog: p }));
  const lines = [[p.rs || p.name, 16, 700, '#0A2A3C'], ...(many ? wl.map((w) => [`${w.lbl}  ${w.rs || w.t}`, 13, 500, '#2B4656']) : [[npStage(wl[0]), 13, 400, '#567080']])];
  return `<g class="rd-pin" data-goprog="${p.id}" tabindex="0" role="button" aria-label="${esc(`NPD ${p.lbl}. ${p.name}${many ? `: ${wl.map((w) => `${w.lbl} ${w.t}`).join(', ')}` : ''}. ${Math.round(share * 100)} % of its stage gates passed`)}">
      ${roadRing(x, y, 29, p.col, ...roadProg(wl), p.lbl, 28)}${roadLines(x, y + 60, lines)}</g>`;
}
function roadmapProj(w, x, y) {   // a CIP project: its own pin
  const share = plcShare(w), name = (w.rs || w.t).split('\n');
  const lines = [...name.map((t) => [t, 14, 700, '#0A2A3C']), [npStage(w), 13, 400, '#567080']];
  return `<g class="rd-pin" data-gows="${w.id}" tabindex="0" role="button" aria-label="${esc(`CIP ${w.lbl}. ${w.t} (${w.prog.name}): ${npStage(w)}, ${Math.round(share * 100)} % of its tollgates passed`)}">
      ${roadRing(x, y, 24, w.prog.col, ...roadProg([w]), w.lbl, 23)}${roadLines(x, y + 54, lines)}</g>`;
}
// On a phone the road runs downwards: one station per line, its ring on the road and its words beside it.
function roadPhone(kind) {
  const progs = NPD.filter((p) => p.kind === kind), L = ROAD_LANES.find((x) => x.kind === kind), nProj = progs.reduce((a, p) => a + p.ws.length, 0);
  const ring = (ws, col, num) => `<svg viewBox="0 0 76 76" width="58" height="58" aria-hidden="true">${roadRing(38, 38, 29, col, ...roadProg(ws), num, 27)}</svg>`;
  const items = kind === 'npd' ? progs.map((p) => { const wl = p.ws.map((w0) => ({ ...w0, prog: p })), many = wl.length > 1; return `<li><button type="button" class="rp" data-goprog="${p.id}">${ring(wl, p.col, p.lbl)}<span><b>${esc(p.name)}</b>${many ? wl.map((w) => `<small>${esc(`${w.lbl}  ${w.t}`)}</small>`).join('') : `<small>${esc(npStage(wl[0]))}</small>`}</span></button></li>`; })
    : progs.flatMap((p) => p.ws.map((w0, i) => { const w = { ...w0, prog: p }; return `<li>${i === 0 && p.ws.length > 1 ? `<em style="color:${p.col}">${esc(`${p.name}, ${p.lbl}`)}</em>` : ''}<button type="button" class="rp" data-gows="${w.id}">${ring([w], p.col, w.lbl)}<span><b>${esc(w.t)}</b><small>${esc(npStage(w))}</small></span></button></li>`; }));
  return `<div class="np-hero np-road"><div class="rp-h"><b>${L.tag}</b><span>${esc(L.title)}<small>${esc(L.sub)} · ${kind === 'npd' ? `${progs.length} programmes, ${nProj} projects` : `${nProj} projects in ${progs.length} programmes`}</small></span></div><ol>${items.join('')}</ol>
    <div class="np-key"><b>FY ${esc(curFY())}</b><span><i class="k1"></i>Stage passed</span><span><i class="k2"></i>In this stage now</span><span><i class="k3"></i>To come</span></div></div>`;
}
function roadSvg(kind) {
  if (window.__LX_DEV__ && window.__LX_DEV__.phone) return roadPhone(kind);
  const W = 1200, X0 = 290, X1 = 1186, TOP = kind === 'npd' ? 46 : 62, XA = 372, XB = 1112;
  const lanes = ROAD_LANES.filter((L) => L.kind === kind).map((L) => {
    const y = TOP, progs = NPD.filter((p) => p.kind === L.kind);
    const items = L.kind === 'npd' ? progs.map((p) => ({ p })) : progs.flatMap((p) => p.ws.map((w0) => ({ p, w: { ...w0, prog: p } })));
    const n = items.length, xs = items.map((_, k) => (n === 1 ? XA : (L.kind === 'npd' ? 440 : XA) + (k * ((L.kind === 'npd' ? 1030 : XB) - (L.kind === 'npd' ? 440 : XA))) / (n - 1)));
    const nProj = progs.reduce((a, p) => a + p.ws.length, 0);
    // brackets over CIP projects that share a programme
    const brackets = L.kind === 'ci' ? progs.filter((p) => p.ws.length > 1).map((p) => {
      const ks = items.map((it, k) => (it.p === p ? k : -1)).filter((k) => k >= 0), a = xs[ks[0]] - 34, b = xs[ks[ks.length - 1]] + 34, yb = y - 50;
      return `<path d="M${a},${yb + 8} V${yb} H${b} V${yb + 8}" fill="none" stroke="${p.col}" stroke-width="2"/>
        <rect x="${(a + b) / 2 - 130}" y="${yb - 9}" width="260" height="18" fill="#fff"/>
        <text x="${(a + b) / 2}" y="${yb + 4.5}" text-anchor="middle" font-size="13.5" font-weight="700" fill="${p.col}">${esc(`${p.name}, ${p.lbl}${p.tags.includes('CTM project') ? ' (CTM project)' : ''}`)}</text>`;
    }).join('') : '';
    return `<g class="rd-lane" data-lane="${L.kind}">
      <text x="16" y="${y - 2}" font-size="38" font-weight="700" fill="${L.col}">${L.tag}</text>
      <text x="16" y="${y + 21}" font-size="14.5" font-weight="600" fill="#0A2A3C">${esc(L.title)}</text>
      <text x="16" y="${y + 40}" font-size="13" fill="#567080">${esc(L.sub)}</text>
      <text x="16" y="${y + 57}" font-size="13" fill="#567080">${L.kind === 'npd' ? `${progs.length} programmes, ${nProj} projects` : `${nProj} projects in ${progs.length} programmes`}</text>
      <path d="M${X0},${y - 11} H${X1 - 12} L${X1 + 6},${y} L${X1 - 12},${y + 11} H${X0} Z" fill="#BFE7F8"/>
      <path d="M${X0},${y} H${X1 - 8}" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="16 12"/>
      ${brackets}
      ${items.map((it, k) => (it.w ? roadmapProj(it.w, xs[k], y) : roadmapProg(it.p, xs[k], y))).join('')}</g>`;
  }).join('');
  const H = TOP + 106;
  return `<div class="np-hero"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${kind === 'npd' ? 'Roadmap of the new product development programmes through stage gates I to V' : 'Roadmap of the continuous improvement projects on DMAIC'}">${lanes}</svg>
    <div class="np-key"><b>FY ${esc(curFY())}</b><span><i class="k1"></i>Stage passed</span><span><i class="k2"></i>In this stage now</span><span><i class="k3"></i>To come</span></div></div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#v-npd [data-npd], #v-npd [data-ws], #v-npd [data-goprog], #v-npd [data-gows]'); if (!b) return;
  if (b.dataset.npd) { S.npd = b.dataset.npd; renderNpd(); if (!b.closest('#npd-nav')) window.scrollTo({ top: 0, behavior: 'auto' }); return; }
  if (b.dataset.ws) return openPlc(b.dataset.ws, b, b.dataset.g != null ? +b.dataset.g : undefined);
  if (b.dataset.gows || b.dataset.goprog) { const el = $(b.dataset.gows ? `#npw-${b.dataset.gows}` : `#np-${b.dataset.goprog}`); if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); } }
});
document.addEventListener('keydown', (e) => { const g = e.target.closest && e.target.closest('#v-npd .rd-pin'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
STORE.watch('roadmap', () => { if (S.view === 'npd') renderNpd(); });
function roadmapForAI() { return NPD.map((p) => ({ track: NP_TRACK[p.kind], programme: `${NP_TRACK[p.kind]} ${p.lbl}. ${p.name}`, tags: p.tags, methodology: METH[p.kind].long, workstreams: p.ws.map((w0) => { const w = { ...w0, prog: p }, s = npdState(w), g = plcState(w); return { number: w.full, title: w.t, scope: w.d, ...(p.kind === 'npd' ? { gtmStrategy: { marketLaunch: s.target ? fyQ(s.target) : '', segment: s.seg, positioning: s.pos, customersOrChannel: s.chan, targetPriceINRperWp: s.price } } : {}), ctmFactors: w.k || [], stage: g.done ? (p.kind === 'npd' ? 'volume production' : 'closed out') : `${g.m.stages[g.stage].no ? `Stage ${g.m.stages[g.stage].no}, ` : ''}${g.m.stages[g.stage].n}`, gates: g.m.gates.map((gt, i) => ({ gate: `${gt.id} ${gt.n}`, decision: g.gs[i].dec ? g.m.dec[g.gs[i].dec] : '', planned: g.gs[i].plan, decided: g.gs[i].date, documents: Object.values(g.gs[i].docs).flat().map((d) => d.name), ...(p.kind === 'npd' ? { responsibility: g.gs[i].resp, documentsReviewed: `${dsgReady(g.gs[i])} of ${gt.items.length}`, actionPlan: g.gs[i].items.map((it, k) => ({ document: gt.items[k][0], department: gt.items[k][1], owner: it.own, target: it.due, status: DST[it.st], remarks: it.rem })).filter((x) => x.owner || x.target || x.remarks || x.status !== 'Not started') } : {}) })), ...(p.kind === 'npd' ? { modelNo: s.model, designRecords: DSG.flatMap((sg, gi) => sg.rec.map((k) => { const r = recState(w, k, gi); return { record: DREC[k].n, format: DREC[k].no, stage: sg.no, state: r.done ? `complete ${r.d.date}` : r.any ? `${r.n} of ${r.of} filled` : 'not started', ...(r.any ? { points: DREC[k].rows.map((x, i) => ({ point: x[0], result: r.d.rows[i], ...(r.d.nos[i] ? { testRecordNo: r.d.nos[i] } : {}) })).filter((x) => x.result), conclusion: r.d.concl } : {}) }; })) } : {}), target: s.target ? fyQ(s.target) : '', status: s.status ? NPD_STATUS[s.status][0] : '', lead: s.lead, next: s.next }; }) })); }
