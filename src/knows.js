// ===================== What the search and Ask Agent know besides evaluations and standards =====================
// Projects with their stage documents and design records, production orders (PP) of the daily CTM workbook, forecast BOMs,
// requests from the review meeting, test requests at the lab, and who approves.
const PJ_WORDS = { '1a': /slim frame/, '1b': /frame alloy/, '3a': /light\s*-?weight/, '4a': /module format/, '2a': /front glass|glass transmittance/, '2b': /rear reflection/, '2c': /glass coating/, '2d': /reflective (bus )?ribbon/, '5a': /benchmark/ };
const pjFind = (s) => { const n = /\b(npd|cip)\s*-?\s*(\d[a-z]?)\b/.exec(s); if (n) { const w = NPD_WS.find((x) => x.full.toLowerCase() === `${n[1]} ${n[2]}`); if (w) return w; } const id = Object.keys(PJ_WORDS).find((k) => PJ_WORDS[k].test(s)); return id ? NPD_WS.find((w) => w.id === id) : null; };
const pjStage = (w) => { const g = plcState(w); return g.done ? (w.prog.kind === 'npd' ? 'Volume production' : 'Closed out') : `${w.prog.kind === 'npd' ? `Stage ${DSG[g.stage].no}, ${DSG[g.stage].t}` : `${g.m.stages[g.stage].n} phase`}${g.flag === 'hold' ? ', on hold' : g.flag === 'recycle' ? ', being reworked' : g.flag === 'kill' ? ', stopped' : ''}`; };
// One production order of the daily workbook: what was recorded, and what the CTM engine estimates from its BOM.
function ppStat(pp, from, to) {
  const all = bnRows().filter((r) => r.pp === pp), rs = all.filter((r) => (!from || r.d >= from) && (!to || r.d <= to)); if (!rs.length) return null;
  const ff = rs[0].ff, fmt = Object.keys(BN_FMT).find((k) => BN_FMT[k].ff === ff), lc = (all.filter((r) => r.lc).pop() || {}).lc || 0, n = rs.reduce((a, r) => a + r.q, 0), w = (f) => rs.reduce((a, r) => a + r.q * f(r), 0) / n, ds = rs.map((r) => r.d).sort();
  const bom = typeof bomOf === 'function' ? bomOf(pp) : null, E = new Map(rs.map((r) => [r, ppEngine(fmt, r, lc, bom)])), sh = (f, c) => w((r) => bnIn(f(r), BN.sd, c, c + BN_W));
  const st = { pp, ff, fmt, n, lc, bom, a: ds[0], b: ds[ds.length - 1], lines: [...new Set(rs.map((r) => r.l))], cu: [...new Set(rs.map((r) => r.cu).filter(Boolean))].join(', '), mk: [...new Set(rs.map((r) => r.mk).filter(Boolean))].join(', '), lb: [...new Set(rs.map((r) => r.lb))].sort(), eta: [Math.min(...rs.map((r) => r.ef || 1)), Math.max(...rs.map((r) => r.ef || 0))], w: w((r) => r.tp), ctm: 1 - dcAgg(rs).loss, ew: w((r) => E.get(r).w), ectm: w((r) => E.get(r).ctm), days: ds.length, rows: rs };
  const lo = bnCls(Math.min(st.w, st.ew) - 6), hi = bnCls(Math.max(st.w, st.ew) + 6); st.bins = []; for (let c = lo; c <= hi; c += BN_W) { const x = [c, sh((r) => r.tp, c), sh((r) => E.get(r).w, c)]; if (x[1] > 0.0005 || x[2] > 0.0005) st.bins.push(x); } return st;
}
const ppEngine = (fmt, r, lc, bom) => { const m = bom && typeof bomRun === 'function' ? bomRun(bom, fmt, r.ef, lc) : bnEngine(fmt, r.ef || CTM.DEFAULTS.eta, lc || CTM.DEFAULTS.Lc); return { w: m.pmod, ctm: m.pmod / m.cellSum, cs: m.cellSum }; };
const ppNos = () => { const m = new Map(); bnRows().forEach((r) => { const x = m.get(r.pp) || m.set(r.pp, { pp: r.pp, ff: r.ff, l: new Set(), cu: new Set(), mk: new Set(), lb: new Set(), q: 0, a: r.d, b: r.d }).get(r.pp); x.l.add(r.l); x.cu.add(r.cu); x.mk.add(r.mk); x.lb.add(r.lb); x.q += r.q; if (r.d < x.a) x.a = r.d; if (r.d > x.b) x.b = r.d; }); return [...m.values()]; };

// ---------- search ----------
function findMore(q) {
  const ws = qWords(q), has = (h) => ws.every((x) => h.includes(x)), ql = q.toLowerCase().trim(), out = [], add = (id, kind, t, s, sc) => out.push({ id, kind, t, s, sc });
  NPD_WS.forEach((w) => {
    const s = npdState(w), g = plcState(w), K = NP_TRACK[w.prog.kind], head = `${w.full} ${w.t} ${w.prog.name}`.toLowerCase();
    if (has(`${head} ${w.d} ${w.prog.tags.join(' ')} project ${s.lead} ${s.next} ${s.model} ${s.seg}`.toLowerCase())) add(`proj:${w.id}`, `${K} project`, `${w.full} · ${w.t}`, [pjStage(w), s.lead && `lead ${s.lead}`].filter(Boolean).join(' · '), head.includes(ql) ? 100 : 35);
    if (w.prog.kind !== 'npd') return;
    DSG.forEach((S0, gi) => {
      S0.items.forEach(([n, dept], i) => { const it = g.gs[gi].items[i], h = `${n} ${it.own} ${it.rem} ${head} stage ${S0.no}`.toLowerCase(); if (has(h) && ws.some((x) => `${n} ${it.own} ${it.rem}`.toLowerCase().includes(x))) add(`pdoc:${w.id}|${gi}|${i}`, 'Stage document', n, `${w.full} ${w.t} · Stage ${S0.no} · ${[it.own || dept, DST[it.st], it.due && `due ${dIN(it.due)}`].filter(Boolean).join(' · ')}`, 22 + (it.own || it.st ? 12 : 0)); });
      S0.rec.forEach((k) => { const F = DREC[k], r = recState(w, k, gi), h = `${F.n} ${F.no} design record ${head} ${r.d.rows.join(' ')} ${r.d.eng} ${r.d.head}`.toLowerCase(); if (has(h) && ws.some((x) => `${F.n} ${F.no} design record ${r.d.rows.join(' ')} ${r.d.eng} ${r.d.head}`.toLowerCase().includes(x))) add(`drec:${w.id}|${k}|${gi}`, 'Design record', F.n, `${w.full} ${w.t} · ${F.no} · ${r.done ? 'complete' : r.any ? `${r.n} of ${r.of} filled` : 'not started'}`, F.n.toLowerCase().startsWith(ql) ? 60 : 28); });
    });
  });
  ppNos().forEach((p) => { const cu = [...p.cu].join(', '), mk = [...p.mk].filter(Boolean).join(', '); if (has(`pp ${p.pp} ${cu} ${mk} ${[...p.l].join(' ')} ${[...p.lb].join(' ')}wp production order line ctm`.toLowerCase())) add(`ppn:${p.pp}`, 'Production order', `PP ${p.pp} · ${cu}`, `${[...p.l].join(', ')} · ${[...p.lb].sort().join('/')} Wp · ${nIN(p.q)} modules · ${p.a === p.b ? dcDY(p.a) : `${dcD(p.a)} to ${dcDY(p.b)}`}${mk ? ` · cells ${mk}` : ''}`, p.pp === ql.replace(/^pp\s*/, '') ? 110 : 18 + (p.b > '2026-10' ? 4 : 0)); });
  PC_LINES.forEach((l) => { if (has(`${l} ${l.replace('-', '')} ${l.replace('-', ' ')} production line ctm`.toLowerCase())) add(`line:${l}`, 'Line', `${l}: CTM day by day`, 'Line-wise CTM data', ql.replace(/[\s-]/g, '') === l.toLowerCase().replace('-', '') ? 105 : 20); });
  mtReqs().forEach((x) => { if (has(`${x.item} ${x.vendor} ${x.purpose} ${x.by} ${x.note} new evaluation request meeting`.toLowerCase())) add(`mreq:${x.review}`, 'Meeting request', x.item, `raised ${mtWd(x.review)} · ${x.vendor || 'vendor to be found'} · ${MT_RST[x.status || 'open']}`, 40); });
  BN.boms.forEach((b, i) => { if (b.name && has(`${bnName(i)} ${b.name} forecast bom`.toLowerCase())) add('ppn:', 'Forecast BOM', `${bnName(i)}: ${b.name}`, `${bnRun(b).mean.toFixed(1)} W, CTM ${pctS(bnRun(b).ctm)}`, 38); });
  if (typeof actAll === 'function') actAll().forEach((a) => { if (a.own && has(`${a.own} ${a.t} ${a.w}`.toLowerCase()) && a.own.toLowerCase().includes(ws[0])) add(a.go, 'Action', a.t, `${a.own} · ${a.w}${a.due ? ` · due ${dIN(a.due)}` : ''}`, 30); });
  return out;
}
{ const base = findItems; findItems = function (q) { const a = base(q), b = findMore(q); return b.length ? [...a, ...b].sort((x, y) => y.sc - x.sc) : a; }; }
function goPP(pp) {
  document.querySelector('#vt-npd').click(); S.npd = 'ctm'; renderNpd(); const r = pp && bnRows().find((x) => x.pp === pp);
  if (r) Object.assign(BN, { src: 'book', ff: r.ff, pp, from: '', to: '', target: 0 }); renderPc();
  const e = $('#bn-root'); if (e && window.__LX_SHOW__) window.__LX_SHOW__(e); if (e) window.scrollTo({ top: Math.max(0, e.getBoundingClientRect().top + scrollY - $('.topbar').offsetHeight - 80), behavior: 'auto' });
}
function goTo(id) {
  const [kind, ...rest] = id.split(':'), key = rest.join(':'), [w, x, y] = key.split('|');
  if (kind === 'proj' || kind === 'pdoc' || kind === 'drec' || kind === 'gate') {
    const W = NPD_WS.find((z) => z.id === w); if (!W) return false; document.querySelector('#vt-npd').click(); S.npd = W.prog.kind; renderNpd(); openPlc(W.id, null, kind === 'proj' ? undefined : +(kind === 'drec' ? y : x));
    if (kind === 'drec') { PLC.rec = x; renderPlc(); $('#gd-t')?.closest('.gd').scrollIntoView({ block: 'start' }); }
    if (kind === 'pdoc') { const e = $(`#dsi-${y}`); if (e) { e.scrollIntoView({ block: 'center' }); e.classList.add('found'); setTimeout(() => e.classList.remove('found'), 3200); } }
    if (kind === 'gate') { const e = $('#gdf'); if (e) e.scrollIntoView({ block: 'center' }); } return true;
  }
  if (kind === 'ppn') { goPP(key); return true; }
  if (kind === 'line') { document.querySelector('#vt-npd').click(); S.npd = 'ctm'; PC_LINES.forEach((l) => { DC.on[l] = l === key; }); renderNpd(); renderPc(); return true; }
  if (kind === 'mreq' || kind === 'meet') { document.querySelector('#vt-ov').click(); mtOpen(); return true; }
  if (kind === 'eval') { document.querySelector('#vt-ev').click(); openRec(key, null); return true; }
  return false;
}
{ const base = jumpTo; jumpTo = function (h) { if (!goTo(h.id)) base(h); }; }

// ---------- Ask Agent without AI ----------
const MON_RE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(20\d\d)?\b/;
const ASK_CTM = /\bctm\b|power bin|\bbins?\b|estimat|recorded|nameplate|wattpeak|\bwatts?\b|\bwp\b/;
function ppAnswer(p) {
  const d = p.ctm - p.ectm, c = CTM.sd;
  return `**PP ${p.pp}** · ${p.cu}, ${p.lines.join(', ')}, ${nIN(p.n)} modules, ${p.a === p.b ? dcDY(p.a) : `${dcD(p.a)} to ${dcDY(p.b)}`}\n\n| | Average | CTM |\n|---|---|---|\n| Recorded (daily workbook) | ${p.w.toFixed(1)} W | ${pctS(p.ctm)} |\n| Estimated (CTM engine, from the BOM) | ${p.ew.toFixed(1)} W | ${pctS(p.ectm)} |\n${pdList('').filter((x) => x.p.pp === p.pp).map((x) => `| About to get${x.st === 'run' ? ', rest of the run' : ', as it stood before the start'} | ${x.now.w.toFixed(1)} W ± ${x.now.u.toFixed(1)} | ${pctS(x.now.ctm)} |\n`).join('')}\n| Bin | Recorded | Estimated |\n|---|---|---|\n${p.bins.map((b) => `| ${b[0]} Wp | ${bnP(b[1])} | ${bnP(b[2])} |`).join('\n')}\n\nThe record is ${Math.abs(d * 100).toFixed(2)} points ${d >= 0 ? 'higher' : 'lower'}; the engine itself is uncertain by about ±${(c * 100).toFixed(1)} points. Nameplate ${p.lb.join('/')} Wp, cells ${p.mk || 'not named'} at ${pctS(p.eta[0])}${p.eta[1] > p.eta[0] ? ` to ${pctS(p.eta[1])}` : ''}. ${p.bom ? 'BOM from the PP BOM record.' : 'Wires, glass and encapsulant are the engine’s defaults.'} No delta bias is added here.`;
}
function pjAnswer(w, s) {
  const g = plcState(w), st = npdState(w), out = [`**${w.full} · ${w.t}** is in ${pjStage(w)}.`];
  if (g.nextG) out.push(`Next: ${g.nextG.id}, ${g.nextG.n}${g.nextPlan ? `, target ${dIN(g.nextPlan)}` : ', no date set'}.`); if (st.lead) out.push(`Lead: ${st.lead}.`); if (st.next) out.push(`Next milestone: ${st.next}.`); if (st.target) out.push(`${w.prog.kind === 'npd' ? 'Launch' : 'Target'}: ${fyQ(st.target)}.`);
  if (w.prog.kind === 'npd') {
    const m = /\bstage\s*(gate)?\s*(iv|v|i{1,3}|[1-5])\b/.exec(s), gi = m ? ({ i: 0, ii: 1, iii: 2, iv: 3, v: 4 }[m[2]] ?? +m[2] - 1) : g.stage, S0 = DSG[gi], gd = g.gs[gi], rec = S0.rec.map((k) => [DREC[k], recState(w, k, gi)]);
    out.push(`\n\nStage ${S0.no}, ${S0.t}: ${dsgReady(gd)} of ${S0.items.length} documents reviewed.\n\n| Document | Owner | Due | Status |\n|---|---|---|---|\n${S0.items.map(([n, dept], i) => { const it = gd.items[i]; return dsgOk(it) && /open|missing|pending|left/.test(s) ? '' : `| ${n} | ${cell(it.own || dept)} | ${it.due ? dIN(it.due) : '–'} | ${DST[it.st]} |`; }).filter(Boolean).join('\n')}${rec.length ? `\n\nDesign records: ${rec.map(([F, r]) => `${F.n} ${r.done ? 'complete' : r.any ? `${r.n} of ${r.of} filled` : 'not started'}`).join('; ')}.` : ''}`);
  } else { const gd = g.gs[Math.min(g.stage, g.gs.length - 1)], G = g.m.gates[Math.min(g.stage, g.gs.length - 1)]; out.push(`\n\n${G.n}: ${G.crit.filter((_, i) => gd.checks[i]).length} of ${G.crit.length} criteria met, ${G.docs.filter((_, i) => (gd.docs[i] || []).length).length} of ${G.docs.length} documents in.\n${G.docs.map((x, i) => `- ${x}: ${(gd.docs[i] || []).length ? gd.docs[i].map((f) => f.name).join(', ') : 'missing'}`).join('\n')}`); }
  return out.join(' ');
}
function askMore(q) {
  const s = q.toLowerCase(), pp = (s.match(/\b(1[0-3]\d{3})\b/) || [])[1], p = pp && ppStat(pp), inLab = pp && R.some((r) => r.src === 'lab' && r.pp.includes(pp));
  const pl = pp && !p && pdList('').find((x) => x.st === 'plan' && x.p.pp === pp); if (pl) return `**PP ${pp}** hasn’t started. It is about to get **${pctS(pl.now.ctm)}**, ${pl.now.w.toFixed(1)} W ± ${pl.now.u.toFixed(1)}, at ${pl.p.lb} Wp nameplate. The CTM engine estimates ${pctS(pl.eng.ctm)}, ${pl.eng.w.toFixed(1)} W, from its BOM.\n\n${pdHow()}`;
  if (/about to get|predict|forecast accuracy|how (good|accurate)/.test(s) && !p) { const l = pdList('').filter((x) => x.st !== 'done').slice(0, 12); return `${l.length ? `| PP | State | About to get | CTM engine |\n|---|---|---|---|\n${l.map((x) => `| ${x.p.pp} | ${PD_ST[x.st]} | ${pctS(x.now.ctm)}, ${x.now.w.toFixed(1)} W ± ${x.now.u.toFixed(1)} | ${pctS(x.eng.ctm)} |`).join('\n')}\n\n` : ''}${pdHow()} ${pdUses()}`; }
  if (p && (!inLab || (ASK_CTM.test(s) && !/test report|lab/.test(s)))) return ppAnswer(p);
  if (/ctm (engine|model|workbook)|fundamentals/.test(s) && !p) return engAnswer();
  if (/who (approves|decides|can (approve|decide))|approvers?\b/.test(s)) return `Decisions are taken by:\n\n${Object.entries(DECIDE).map(([k, l]) => `- **${l}:** ${decidersOf(k).join(', ') || 'nobody named yet'}${(RIGHTS.approvers[k] || []).length ? '' : ' (admins, until names are ticked)'}`).join('\n')}`;
  if (/test requests?|memo\b|requests? (at|to) the lab/.test(s)) { const l = R.filter((r) => r.saved && r.q); return l.length ? `${l.length} evaluation${l.length === 1 ? '' : 's'} raised a test request:\n\n| Evaluation | Item | Vendor | Request | State |\n|---|---|---|---|---|\n${l.map((r) => `| ${r.id} | ${cell(r.item)} | ${cell(r.vendor)} | ${cell(r.q.number)} | ${(RQ_ST[r.q.state] || ['–'])[0]} |`).join('\n')}` : 'No new evaluation has raised a test request yet. “New evaluation” raises one by itself.'; }
  if (/\b(action|owe|to[- ]?do|overdue task|my tasks?)/.test(s) && typeof actAll === 'function') { const who = /\bmy\b|\bi\b/.test(s) ? whoAmI() : (/\b(?:of|for|by|does|has)\s+([a-z]+(?:\s[a-z]+)?)/.exec(q.toLowerCase()) || [])[1] || '', l = actAll().filter((a) => !who || actMine(a, who)); return l.length ? `${l.length} open action${l.length === 1 ? '' : 's'}${who ? ` for ${who}` : ''}, the earliest first:\n\n| What | Where | Owner | Due |\n|---|---|---|---|\n${l.slice(0, 15).map((a) => `| ${cell(a.t)} | ${cell(a.w)} | ${cell(a.own)} | ${a.due ? dIN(a.due) : '–'} |`).join('\n')}${l.length > 15 ? `\n\n…and ${l.length - 15} more under My actions.` : ''}` : `No open action${who ? ` for ${who}` : ''}.`; }
  if (/new evaluation requests?|raised in the (meeting|review)/.test(s)) { const l = mtReqs().filter((x) => !/closed|all/.test(s) ? ['open', 'samples'].includes(x.status || 'open') : true); return l.length ? `${l.length} request${l.length === 1 ? '' : 's'} from the Purchase review:\n\n| Item | Vendor | Raised | Status |\n|---|---|---|---|\n${l.map((x) => `| ${cell(x.item)} | ${cell(x.vendor)} | ${mtWd(x.review)} | ${MT_RST[x.status || 'open']} |`).join('\n')}` : 'No request from the Purchase review is open.'; }
  const lines = PC_LINES.filter((l) => s.replace(/[\s-]/g, '').includes(l.toLowerCase().replace('-', ''))), mon = MON_RE.exec(s);
  if ((lines.length || /\blines?\b|production/.test(s)) && ASK_CTM.test(s) && !pjFind(s)) {
    const rows = bnRows().length ? dcRows() : [], last = rows.reduce((a, r) => (r.d > a ? r.d : a), ''), ym = mon ? (() => { const m = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(mon[1]) + 1, mm = String(m).padStart(2, '0'); return mon[2] ? `${mon[2]}-${mm}` : [...new Set(rows.map((r) => r.d.slice(0, 7)))].sort().reverse().find((x) => x.endsWith(`-${mm}`)); })() : last.slice(0, 7);
    if (!ym) return `The daily CTM workbook has no rows for that month; it runs to ${dcDY(last)}.`; const L = lines.length ? lines : PC_LINES;
    const T = L.map((l) => { const r = rows.filter((x) => x.l === l && x.d.startsWith(ym)); return r.length ? [l, dcAgg(r), [...new Set(r.map((x) => x.pp))]] : [l, null, []]; });
    return `CTM in ${monLong(ym)}, from the daily workbook (${last.startsWith(ym) ? `to ${dcDY(last)}` : 'whole month'}), weighted by modules tested:\n\n| Line | CTM | Modules | PPs |\n|---|---|---|---|\n${T.map(([l, a, x]) => `| ${l} | ${a ? pctS(1 - a.loss) : 'no production'} | ${a ? nIN(a.q) : '–'} | ${x.slice(0, 6).join(', ')}${x.length > 6 ? ` +${x.length - 6}` : ''} |`).join('\n')}\n\nAsk for a PP number to see its bins and the engine’s estimate.`;
  }
  const w = pjFind(s); if (w && /stage|gate|project|document|record|owner|lead|launch|status|where|open|missing|npd|cip|phase|milestone|plan/.test(s)) return pjAnswer(w, s);
  if (/\b(npd|cip|projects?|roadmap|stage gates?|programmes?|tollgates?)\b/.test(s) && !/nme project|lab/.test(s)) { const k = /\bnpd\b/.test(s) ? 'npd' : /\bcip\b|tollgate/.test(s) ? 'ci' : ''; return `| Project | Where it stands | Next | Lead |\n|---|---|---|---|\n${NPD_WS.filter((x) => !k || x.prog.kind === k).map((x) => { const g = plcState(x), n = npdState(x); return `| ${x.full} ${cell(x.t)} | ${pjStage(x)} | ${g.nextG ? `${g.nextG.id}${g.nextPlan ? `, ${dIN(g.nextPlan)}` : ''}` : '–'} | ${cell(n.lead)} |`; }).join('\n')}\n\nName a project to see its documents and design records.`; }
  return null;
}
{ const base = offline; offline = function (q) { return askMore(q) || base(q); }; }
SUGS.splice(0, SUGS.length, 'What is the CTM of PP 80447, recorded and estimated?', 'Which stage is the slim frame in?', 'CTM of the lines in December', 'Which evaluations are past the plan?');
// For the AI version of Ask Agent: the same facts as data.
function knowsForAI() {
  return { ctmEngine: { workbook: engName(), builtIn: !ENG.id, uploadedBy: (engNow() || {}).by || '', at: (engNow() || {}).at || '' }, productionOrders: ppNos().map((p) => ppStat(p.pp)).filter(Boolean).map((p) => ({ pp: p.pp, customer: p.cu, lines: p.lines, from: p.a, to: p.b, modules: p.n, nameplateWp: p.lb, cellMake: p.mk, recordedW: +p.w.toFixed(1), recordedCTM: +p.ctm.toFixed(4), engineW: +p.ew.toFixed(1), engineCTM: +p.ectm.toFixed(4) })), approvers: Object.fromEntries(Object.keys(DECIDE).map((k) => [DECIDE[k], decidersOf(k)])), openActions: typeof actAll === 'function' ? actAll().slice(0, 150).map((a) => ({ what: a.t, where: a.w, owner: a.own, due: a.due })) : [], testRequests: R.filter((r) => r.saved && r.q).map((r) => ({ evaluation: r.id, request: r.q.number || '', state: r.q.state })) };
}
