// ===================== Month by month CTM as a mind map =====================
// The same map as the evaluations and the qualification matrix (.mm-*, wires drawn by mmWire). All lines: a branch per
// line, its months as leaves. Choosing a line or a month grows that line's tree: months as branches, their PPs as leaves.
// "Table" keeps the earlier month-by-month table. PCT is a var: a render before this file has loaded shows the table.
var PCT = { line: 'ALL', at: '', pop: true, ro: null, raf: 0, last: '', mode: (() => { try { return localStorage.getItem('nmeTracker.pcMode.v1') === 'table' ? 'table' : 'tree'; } catch { return 'tree'; } })() };
const pctNo = (x) => String(x).replace(/^\s*PP[\s-]*/i, '');   // uploaded files may write PP12302, the workbook 12302
const pctD = (rows) => {   // one month of a line, PP by PP, from the daily workbook
  const g = new Map(); rows.forEach((r) => (g.get(r.pp) || g.set(r.pp, []).get(r.pp)).push(r));
  const uniq = (rs, k) => [...new Set(rs.map((r) => r[k]).filter(Boolean))];
  return [...g.entries()].map(([pp, rs]) => { const a = dcAgg(rs), ds = rs.map((r) => r.d).sort(), ef = uniq(rs, 'ef').sort(); return { pp, a, from: ds[0], to: ds[ds.length - 1], days: a.days.size, cu: uniq(rs, 'cu'), mk: uniq(rs, 'mk'), ff: uniq(rs, 'ff'), lb: uniq(rs, 'lb').sort(), lc: uniq(rs, 'lc').sort(), ef }; }).sort((x, y) => y.from.localeCompare(x.from) || y.to.localeCompare(x.to) || y.a.q - x.a.q);
};
function pctPoints(inR, by) {   // every line-month on show, newest first, with what the table shows and the daily detail
  const daily = new Map(); dcRows().forEach((r) => { const k = `${r.l}|${r.d.slice(0, 7)}`; (daily.get(k) || daily.set(k, []).get(k)).push(r); });
  return PC_LINES.filter((l) => PC.on[l]).map((l) => {
    const ps = inR.filter((p) => p.line === l).sort((a, b) => b.month.localeCompare(a.month));
    return { l, ms: ps.map((p, i) => { const pr = by(l, addMon(p.month, -1)), bj = (x) => ((x && x.bom) || []).join(), rows = daily.get(`${l}|${p.month}`) || [], a = rows.length ? dcAgg(rows) : null; return { p, m: p.month, ctm: +p.ctm, prev: ps[i + 1] || null, chg: !!(bj(pr) && bj(p) && bj(p) !== bj(pr)), a, det: pctD(rows), pps: [...new Set((p.derived && a ? [...a.pp] : p.pp || []).map(pctNo))] }; }) };
  }).filter((x) => x.ms.length);
}
const pctAvg = (ms) => ms.reduce((a, x) => a + x.ctm, 0) / ms.length;   // plain average of the months, as in the tiles above
const pctW = (ms) => { const w = ms.filter((x) => x.a), q = w.reduce((a, x) => a + x.a.q, 0); return q && w.length === ms.length ? w.reduce((a, x) => a + x.ctm * x.a.q, 0) / q : null; };   // weighted by modules, as the daily card has it
const pctOf = (x) => [...x.pps, ...x.det.map((d) => d.pp)];   // every PP of a month: those the file names and those the workbook has
const pctPPs = (pps) => pps.map((x) => { const lr = labProjOf(x); return lr ? `<button type="button" class="pp" data-open="${esc(lr.id)}" title="Open the Reliability Lab evaluation">${esc(x)}</button>` : esc(x); }).join(', ');
const pctSrc = (x) => (x.p.derived ? `${plural(x.p.n, 'PP-day')} · from the daily CTM workbook` : `${x.p.n ? `${plural(x.p.n, 'value')} · ` : ''}${x.p.file || 'uploaded file'}`);
const pctRm = (x) => (x.p.derived ? '' : `<button type="button" class="rm" data-pcrm="${esc(x.p._id)}" title="Remove ${x.p.line} ${monLong(x.m)}">Remove</button>`);
const pctDelta = (x) => (x.prev ? `${sgn((x.ctm - x.prev.ctm) * 100)} pp vs ${monLabel(x.prev.month)}` : 'first month shown');
// CTM on a scale shared by every leaf of the map; the tick is the average it is compared with
function pctScale(vals) { const lo = Math.floor(Math.min(...vals) * 200) / 200, hi = Math.ceil(Math.max(...vals) * 200) / 200; return { lo, hi: hi > lo ? hi : lo + 0.005 }; }
function pctDot(v, sc, avg, what) { const X = (x) => `${(Math.min(1, Math.max(0, (x - sc.lo) / (sc.hi - sc.lo))) * 100).toFixed(1)}%`; return `<span class="pct-dot" data-tip="${esc(`CTM ${pctS(v)}\n${what} ${pctS(avg)}\nScale ${pctS(sc.lo, 1)} to ${pctS(sc.hi, 1)}`)}"><i class="av" style="left:${X(avg)}"></i><i class="v" style="left:${X(v)}"></i></span>`; }
function pctRing(parts, size) {   // parts: [colour, share]
  const r = size / 2 - 7, C = 2 * Math.PI * r, n = parts.reduce((a, p) => a + p[1], 0) || 1; let off = 0;
  const arcs = parts.map(([c, v]) => { const len = (v / n) * C, d = Math.max(0.6, len - (parts.length > 1 ? 2.6 : 0)); const a = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${c}" stroke-width="12" stroke-dasharray="${d.toFixed(2)} ${(C - d).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`; off += len; return a; }).join('');
  return `<svg class="mm-ring" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E3EDF2" stroke-width="12"/>${arcs}</svg>`;
}
const pctFacts = (rows) => `<dl class="mx-facts">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const pctIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20h18M5 20V9l5 3V9l5 3V5h4v15"/></svg>';

// ---------- all lines ----------
function pctAll(L, period) {
  const all = L.flatMap((x) => x.ms), sc = pctScale(all.map((x) => x.ctm)), sorted = all.slice().sort((a, b) => a.ctm - b.ctm), q = all.reduce((a, x) => a + (x.a ? x.a.q : 0), 0), pps = new Set(all.flatMap(pctOf)); let n = 0;
  const at = (x) => `${pctS(x.ctm)} <small>${x.p.line}, ${monLabel(x.m)}</small>`;
  return `<p class="mm-hint">Each line branches into its months. Choose a line or a month to see it PP by PP. The dot is the month’s CTM, the tick is the line’s average.</p>
    <div class="mm mm-tree pct tall" id="pcm"><svg class="mm-wires" aria-hidden="true"></svg>
    <div class="mm-root mx-root" data-root><div class="mm-disc">${pctRing(L.map((x) => [PC_COL[x.l], q ? x.ms.reduce((a, m) => a + (m.a ? m.a.q : 0), 0) : x.ms.length]), 150)}<div class="mm-rc"><span class="mm-ric">${pctIcon}</span><b>${(pctAvg(all) * 100).toFixed(2)}<em>%</em></b><span>average of the months</span></div></div>
      ${pctFacts([['Period', esc(period)], ['Line-months', all.length], ['PPs', pps.size], q ? ['Modules tested', nIN(q)] : null, pctW(all) != null ? ['Weighted by modules', pctS(pctW(all))] : null, ['Highest', at(sorted[sorted.length - 1])], ['Lowest', at(sorted[0])]])}</div>
    <div class="mm-branches">${L.map((x, gi) => { const avg = pctAvg(x.ms), mq = x.ms.reduce((a, m) => a + (m.a ? m.a.q : 0), 0); return `<div class="mm-br">
      <button type="button" class="mm-sup mx-sup pct-b" data-pct="${x.l}" data-wire="root" data-n="${mq || x.ms.length}" data-sup="${gi}" style="--c:${PC_COL[x.l]};--d:${gi}" aria-label="${esc(`${x.l}: average CTM ${pctS(avg)} over ${plural(x.ms.length, 'month')}. Show it PP by PP.`)}"><b>${x.l}</b><span class="pct-v">${pctS(avg)}</span><span>average of ${plural(x.ms.length, 'month')}</span>${mq ? `<span>${nIN(mq)} modules</span>` : ''}<span class="pct-go">See its PPs</span></button>
      <div class="mm-leaves">${x.ms.map((m) => pctMonthLeaf(m, x, gi, n++, sc, avg)).join('')}</div>${x.ms.length > 3 ? `<button type="button" class="ph-more">Show all ${x.ms.length} months of ${x.l}</button>` : ''}</div>`; }).join('')}</div></div>`;
}
function pctMonthLeaf(x, L, gi, i, sc, avg) {
  const mk = x.a ? [...x.a.mk] : [];
  return `<article class="mm-leaf pct-leaf" data-wire="sup" data-of="${gi}" style="--c:${PC_COL[L.l]};--d:${Math.min(i, 24)}">
    <span class="mm-date"><b>${MON3[+x.m.slice(5) - 1]}</b><small>${x.m.slice(0, 4)}</small></span>
    <div class="mm-lm"><button type="button" class="mm-open" data-pct="${L.l}" data-pctm="${x.m}" aria-label="${esc(`${L.l}, ${monLong(x.m)}: CTM ${pctS(x.ctm)}. Show its PPs.`)}">${pctS(x.ctm)}</button><span>${pctDelta(x)}</span></div>
    ${pctDot(x.ctm, sc, avg, `${L.l} average`)}
    <div class="pct-pp"><span>PP ${x.pps.length ? pctPPs(x.pps) : '–'}</span>${x.p.derived ? (mk.length ? `<small>Cells: ${esc(mk.join(', '))}</small>` : '') : `<small>BOM ${esc((x.p.bom || []).join(', ') || '–')}</small>`}</div>
    <div class="pct-s">${x.chg ? '<span class="bomchg">BOM changed</span>' : ''}${x.a ? `<b>${nIN(x.a.q)} modules</b>` : ''}<small title="${esc(`${x.p.file || ''} · ${x.p.where || ''}`)}">${esc(pctSrc(x))}</small>${pctRm(x)}</div></article>`;
}

// ---------- one line, PP by PP ----------
function pctLine(L) {
  const ms = L.ms, avg = pctAvg(ms), vals = ms.flatMap((x) => (x.det.length ? x.det.map((d) => 1 - d.a.loss) : [x.ctm])), sc = pctScale(vals), sorted = ms.slice().sort((a, b) => a.ctm - b.ctm), q = ms.reduce((a, x) => a + (x.a ? x.a.q : 0), 0), mw = ms.reduce((a, x) => a + (x.a ? x.a.mwp : 0), 0), pps = new Set(ms.flatMap(pctOf)); let n = 0;
  return `<div class="mm-crumb"><button type="button" class="mm-back" data-pct="ALL"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>All lines</button><span class="mm-here"><i class="pct-k" style="background:${PC_COL[L.l]}"></i>${L.l}</span><span class="mm-cnt">${plural(ms.length, 'month')}, ${plural(pps.size, 'PP')}, newest first</span></div>
    <div class="mm mm-tree pct tall" id="pcm"><svg class="mm-wires" aria-hidden="true"></svg>
    <div class="mm-root mx-root" data-root><div class="mm-disc">${pctRing(ms.map((x) => [PC_COL[L.l], q ? (x.a ? x.a.q : 0) : 1]).filter((x) => x[1]), 150)}<div class="mm-rc"><span class="mm-ric">${pctIcon}</span><b>${(avg * 100).toFixed(2)}<em>%</em></b><span>average of the months</span></div></div>
      ${pctFacts([['Months', ms.length], ['PPs', pps.size], q ? ['Modules tested', nIN(q)] : null, mw ? ['Power tested', `${nIN(mw, 1)} MWp`] : null, pctW(ms) != null ? ['Weighted by modules', pctS(pctW(ms))] : null, ['Highest', `${pctS(sorted[sorted.length - 1].ctm)} <small>${monLabel(sorted[sorted.length - 1].m)}</small>`], ['Lowest', `${pctS(sorted[0].ctm)} <small>${monLabel(sorted[0].m)}</small>`]])}</div>
    <div class="mm-branches">${ms.map((x, gi) => `<div class="mm-br" data-pctat="${x.m}">
      <div class="mm-sup mx-sup pct-b" data-wire="root" data-n="${x.a ? x.a.q : 1}" data-sup="${gi}" style="--c:${PC_COL[L.l]};--d:${gi}"><b>${monLong(x.m)}</b><span class="pct-v">${pctS(x.ctm)}</span><span>${pctDelta(x)}</span>${x.chg ? '<span class="bomchg">BOM changed</span>' : ''}${x.a ? `<span>${nIN(x.a.q)} modules, ${nIN(x.a.mwp, 1)} MWp</span>` : ''}${x.p.derived ? '' : `<span>BOM ${esc((x.p.bom || []).join(', ') || '–')}</span>`}<span title="${esc(`${x.p.file || ''} · ${x.p.where || ''}`)}">${x.p.derived ? '' : 'CTM from '}${esc(pctSrc(x))}</span>${!x.p.derived && x.det.length ? '<span>PPs from the daily CTM workbook</span>' : ''}${pctRm(x)}</div>
      <div class="mm-leaves">${pctLeaves(x, gi, sc, L.l).map((f) => f(n++)).join('')}</div></div>`).join('')}</div></div>`;
}
function pctLeaves(x, gi, sc, l) {
  const known = new Set(x.det.map((d) => d.pp)), rest = x.pps.filter((p) => !known.has(p)), wrap = (i, h) => `<article class="mm-leaf pct-leaf pp" data-wire="sup" data-of="${gi}" style="--c:${PC_COL[l]};--d:${Math.min(i, 24)}">${h}</article>`;
  const name = (pp) => { const lr = labProjOf(pp); return lr ? `<button type="button" class="mm-open" data-open="${esc(lr.id)}" aria-haspopup="dialog" title="Open the Reliability Lab evaluation">PP ${esc(pp)}</button>` : `<b class="pct-n">PP ${esc(pp)}</b>`; };
  return [...x.det.map((d) => (i) => { const c = 1 - d.a.loss, [, m, a] = d.from.split('-'), spec = [d.mk.join(', ') && `${d.mk.join(', ')} cells`, d.ef.length && `${d.ef.map((e) => +(e * 100).toFixed(2)).filter((_, k, z) => z.length < 3 || k === 0 || k === z.length - 1).join(d.ef.length > 2 ? ' to ' : ', ')} %`, d.lb.length && `${d.lb.join('/')} Wp`, d.ff.length && `${d.ff.join('/')}X`, d.lc.length && `${d.lc.join('/')} m cable`].filter(Boolean).join(' · ');
    return wrap(i, `<span class="mm-date" title="${esc(`First run ${dcDY(d.from)}, last run ${dcDY(d.to)}`)}"><b>${+a}</b><small>${MON3[+m - 1]}</small>${d.to !== d.from ? `<i>to ${dcD(d.to)}</i>` : ''}</span>
    <div class="mm-lm">${name(d.pp)}<span>${esc(d.cu.join(' / ') || 'Customer not given')}</span></div>
    ${pctDot(c, sc, x.ctm, `${monLong(x.m)} average`)}
    <div class="pct-pp"><span>${esc(spec)}</span><small>Tested ${(d.a.tp / d.a.q).toFixed(1)} of ${(d.a.th / d.a.q).toFixed(1)} W theoretical</small></div>
    <div class="pct-s"><b class="pct-c">${pctS(c)}</b><small>${nIN(d.a.q)} modules, ${plural(d.days, 'day')}</small>${d.a.bin != null ? `<small>Binning loss ${pctS(d.a.bin)}</small>` : ''}</div>`); }),
  ...rest.map((pp) => (i) => wrap(i, `<span class="mm-date none"><b>–</b></span><div class="mm-lm">${name(pp)}<span>named in ${esc(x.p.file || 'the uploaded file')}</span></div><span class="pct-pp"><small>Not in the daily CTM workbook</small></span>`)), ...(!x.det.length && !rest.length ? [(i) => wrap(i, '<span class="mm-date none"><b>–</b></span><div class="mm-lm"><b class="pct-n">No PP number</b><span>The file gives the month’s CTM only</span></div>')] : [])];
}

// ---------- the card ----------
function pctCard(inR, by, table, period) {
  const L = pctPoints(inR, by); if (PCT.line !== 'ALL' && !L.some((x) => x.l === PCT.line)) PCT.line = 'ALL';
  const tree = PCT.mode === 'tree', body = !tree ? table : !L.length ? '<p class="ctm-note">Nothing for the selected lines in this period.</p>' : PCT.line === 'ALL' ? pctAll(L, period) : pctLine(L.find((x) => x.l === PCT.line));
  setTimeout(pctMount, 0);
  return `<div class="pct-card${tree ? '' : ' chart-card'}" id="pct-card"><div class="pct-h"><h4>Month by month <small>CTM with the BOM and PP numbers found in the files. Underlined PP numbers open their Reliability Lab evaluation.</small></h4><div class="seg" role="group" aria-label="Show the months as"><button type="button" data-pctmode="tree" aria-pressed="${tree}">Tree</button><button type="button" data-pctmode="table" aria-pressed="${!tree}">Table</button></div></div>${body}</div>`;
}
function pctMount() {
  const mm = $('#pcm'); if (PCT.ro) PCT.ro.disconnect(); if (!mm) return;
  if (PCT.pop) { mm.classList.add('pop'); setTimeout(() => mm.classList.remove('pop'), 2400); PCT.pop = false; }
  const wire = () => { cancelAnimationFrame(PCT.raf); PCT.raf = requestAnimationFrame(() => mmWire(mm)); };
  if (typeof ResizeObserver === 'function') { PCT.ro = new ResizeObserver(wire); PCT.ro.observe(mm); } wire();
  if (PCT.at) { const el = mm.querySelector(`[data-pctat="${PCT.at}"]`); PCT.at = ''; if (el) pctTo(el); }
}
function pctTo(el) { if (window.__LX_SHOW__) window.__LX_SHOW__(el); const v = $('.views'), t = $('.topbar'), off = (getComputedStyle(t).position === 'static' ? 0 : t.offsetHeight) + (getComputedStyle(v).position === 'sticky' ? v.offsetHeight : 0); window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - off - 14), behavior: 'auto' }); }
document.addEventListener('click', (e) => {
  const b = e.target.closest('#pct-card [data-pct], #pct-card [data-pctmode]'); if (!b) return;
  if (b.dataset.pctmode) { PCT.mode = b.dataset.pctmode; PCT.pop = true; try { localStorage.setItem('nmeTracker.pcMode.v1', PCT.mode); } catch {} renderPc(); const f = $(`#pct-card [data-pctmode="${PCT.mode}"]`); if (f) f.focus({ preventScroll: true }); return; }
  const from = PCT.line; PCT.line = b.dataset.pct; PCT.at = b.dataset.pctm || ''; PCT.pop = true; renderPc();
  const card = $('#pct-card'), f = $(PCT.line === 'ALL' ? `#pct-card .pct-b[data-pct="${from}"]` : '#pct-card .mm-back'); if (card && !PCT.at) pctTo(card); if (f) f.focus({ preventScroll: true });
});
