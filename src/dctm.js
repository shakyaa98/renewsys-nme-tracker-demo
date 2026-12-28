// ===================== Daily production CTM (SolA lines LN-4, LN-5, LN-6) =====================
// From the "Daily Summary" sheet of the Daily CTM Loss workbook: one row per PP per line per day. Each window
// (day, week, half-month, month) is weighted the way the sheet weighs it: Σ(loss × testing qty) / Σ(testing qty).
// The built-in copy is the workbook read on 23 Dec 2026; "Update from workbook" reads a newer one and saves it
// month by month in shared storage ('dailyctm'), where it replaces those months of the built-in copy.
var DCTM_SNAP = /*__DCTM_DATA__*/ null;   // var, with DCTM_READY: renders that run before this file has loaded skip the daily data
var DCTM_READY = false;
const DC_METRIC = {
  loss: ['CTM loss', 'Average CTM loss: 1 − tested ÷ theoretical power'],
  bin: ['Binning loss (A/C)', 'Binning loss A/C from the sheet'],
  tech: ['Technical binning loss', 'Technical binning loss from the sheet'],
};
const DC_WIN = { day: 'Day', week: 'Week', half: 'Half-month', month: 'Month' };
const DC = { from: '', to: '', month: 'ALL', win: 'week', metric: 'loss', on: { 'LN-4': true, 'LN-5': true, 'LN-6': true }, busy: false };
const DC_TOTAL = 'var(--c-total)';
// one compact row: [date, line, qty, theoretical W, tested W, CTM loss, binning loss, technical binning loss, PP, customer, cell make, cells,
//                   cell efficiency (fraction), nameplate (Wp), junction box cable length (m, where the remark gives it)]
const dcRow = (a) => ({ d: a[0], l: a[1], q: +a[2], th: +a[3], tp: +a[4], loss: +a[5], bin: a[6] == null ? null : +a[6], tech: a[7] == null ? null : +a[7], pp: a[8] || '', cu: a[9] || '', mk: a[10] || '', ff: a[11] || null, ef: a[12] || null, lb: a[13] || null, lc: a[14] || null });
function dcRows() {
  const byM = new Map();
  ((DCTM_SNAP && DCTM_SNAP.rows) || []).forEach((a) => { const m = a[0].slice(0, 7); (byM.get(m) || byM.set(m, []).get(m)).push(a); });
  (typeof STORE !== 'undefined' ? STORE.all('dailyctm') : []).forEach((doc) => { const m = doc._id || doc.id; if (/^\d{4}-\d{2}$/.test(m || '') && Array.isArray(doc.rows)) byM.set(m, doc.rows); });
  return [...byM.keys()].sort().flatMap((m) => byM.get(m)).map(dcRow).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.d) && PC_LINES.includes(r.l) && r.q > 0 && Number.isFinite(r.loss));
}
const dcT = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const dcIso = (t) => new Date(t).toISOString().slice(0, 10);
const dcLast = (ym) => dcIso(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0));
const dcD = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON3[m - 1]}`; };
const dcDY = (iso) => `${dcD(iso)} ${iso.slice(0, 4)}`;
function dcKey(iso, w) {
  if (w === 'day') return iso;
  if (w === 'month') return iso.slice(0, 7);
  if (w === 'half') return `${iso.slice(0, 7)}-${+iso.slice(8, 10) <= 15 ? 'a' : 'b'}`;
  const t = dcT(iso), dow = (new Date(t).getUTCDay() + 6) % 7; return dcIso(t - dow * 864e5);   // week: its Monday
}
function dcSpan(key, w) {   // first and last day of a window
  if (w === 'day') return [key, key];
  if (w === 'month') return [`${key}-01`, dcLast(key)];
  if (w === 'half') { const ym = key.slice(0, 7); return key.endsWith('a') ? [`${ym}-01`, `${ym}-15`] : [`${ym}-16`, dcLast(ym)]; }
  return [key, dcIso(dcT(key) + 6 * 864e5)];
}
function dcLabel(key, w, short) {
  const [a, b] = dcSpan(key, w), [, m] = a.split('-').map(Number);
  if (w === 'day') return short ? dcD(a) : dcDY(a);
  if (w === 'month') return short ? monLabel(key) : monLong(key);
  if (w === 'half') return `${+a.slice(8)}–${+b.slice(8)} ${MON3[m - 1]}${short ? '' : ` ${a.slice(0, 4)}`}`;
  return short ? dcD(a) : `Week of ${dcDY(a)} (to ${dcD(b)})`;
}
function dcLabelIn(key, w) {   // the window's label, cut to the chosen From / To where the range cuts it
  if (w === 'day') return dcLabel(key, w);
  const [a, b] = dcSpan(key, w), a2 = a < DC.from ? DC.from : a, b2 = b > DC.to ? DC.to : b;
  return a2 === a && b2 === b ? dcLabel(key, w) : `${dcD(a2)} – ${dcDY(b2)} (part of ${dcLabel(key, w, true)})`;
}
function dcWindows(from, to, w) { const out = []; for (let t = dcT(from), e = dcT(to); t <= e; t += 864e5) { const k = dcKey(dcIso(t), w); if (out[out.length - 1] !== k) out.push(k); } return out; }
function dcAgg(rows) {
  const a = { q: 0, sl: 0, sb: 0, qb: 0, st: 0, qt: 0, tp: 0, th: 0, n: rows.length, pp: new Set(), mk: new Set(), days: new Set() };
  rows.forEach((r) => {
    a.q += r.q; a.sl += r.loss * r.q; a.tp += r.tp * r.q; a.th += r.th * r.q; a.days.add(r.d);
    if (r.bin != null) { a.sb += r.bin * r.q; a.qb += r.q; } if (r.tech != null) { a.st += r.tech * r.q; a.qt += r.q; }
    if (r.pp) a.pp.add(r.pp); if (r.mk) a.mk.add(r.mk);
  });
  a.loss = a.q ? a.sl / a.q : null; a.bin = a.qb ? a.sb / a.qb : null; a.tech = a.qt ? a.st / a.qt : null;
  a.mwp = a.tp / 1e6; a.lostKw = (a.th - a.tp) / 1e3;
  return a;
}
// Monthly points for the month-wise chart and table, where no uploaded month-wise file covers that line and month.
function dctmMonthly() {
  const rows = dcRows(), by = new Map();
  rows.forEach((r) => { const k = `${r.l}|${r.d.slice(0, 7)}`; (by.get(k) || by.set(k, []).get(k)).push(r); });
  return [...by.entries()].map(([k, rs]) => { const [line, month] = k.split('|'), a = dcAgg(rs); return { _id: `daily:${line}:${month}`, derived: true, line, month, ctm: 1 - a.loss, n: rs.length, pp: [...a.pp].slice(0, 12), bom: [], file: 'Daily CTM workbook', where: 'Daily Summary' }; });
}
const nIN = (x, d = 0) => (Number.isFinite(x) ? x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
function dcRange(rows) {
  const ds = rows.map((r) => r.d).sort(), lo = ds[0], hi = ds[ds.length - 1];
  if (!DC.from || DC.from < lo || DC.from > hi) DC.from = lo;
  if (!DC.to || DC.to > hi || DC.to < lo) DC.to = hi;
  if (DC.from > DC.to) [DC.from, DC.to] = [DC.to, DC.from];
  return [lo, hi];
}
function dctmPanel() {
  const all = dcRows(); if (!all.length) return '';
  const [lo, hi] = dcRange(all), months = [...new Set(all.map((r) => r.d.slice(0, 7)))].sort();
  const lines = PC_LINES.filter((l) => DC.on[l]), sel = all.filter((r) => r.d >= DC.from && r.d <= DC.to && DC.on[r.l]);
  const st = STORE.all('dailyctm'), newest = st.reduce((a, d) => (d.at > (a.at || '') ? d : a), {});
  const src = newest.at ? `${esc(newest.file || 'workbook')} · updated ${esc(fmtAt(newest.at))}${newest.by ? ` by ${esc(newest.by)}` : ''}` : `${esc(DCTM_SNAP.file)} · read ${esc(dIN(DCTM_SNAP.read))}`;
  const ctl = `<div class="dc-ctl" role="group" aria-label="Daily CTM filters">
      <label class="dc-f">Month<select id="dc-month"><option value="ALL"${DC.month === 'ALL' ? ' selected' : ''}>All months</option>${months.map((m) => `<option value="${m}"${DC.month === m ? ' selected' : ''}>${monLong(m)}</option>`).join('')}${DC.month === 'custom' ? '<option value="custom" selected>Custom range</option>' : ''}</select></label>
      <label class="dc-f">From<input type="date" id="dc-from" value="${DC.from}" min="${lo}" max="${hi}"></label>
      <label class="dc-f">To<input type="date" id="dc-to" value="${DC.to}" min="${lo}" max="${hi}"></label>
      <div class="dc-f"><span>Window</span><div class="seg" id="dc-win">${Object.entries(DC_WIN).map(([k, l]) => `<button type="button" data-dcw="${k}" aria-pressed="${DC.win === k}">${l}</button>`).join('')}</div></div>
      <label class="dc-f">Measure<select id="dc-metric">${Object.entries(DC_METRIC).map(([k, [l]]) => `<option value="${k}"${DC.metric === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="dc-f"><span>Lines</span><div class="lchips">${PC_LINES.map((l) => `<button type="button" class="lchip" data-dcl="${l}" aria-pressed="${!!DC.on[l]}"><i style="background:${PC_COL[l]}"></i>${l}</button>`).join('')}</div></div></div>`;
  const head = `<div class="chart-card dc-card"><div class="dc-head"><div><h3 class="dc-h3">Daily CTM, North lines</h3><span class="sub">${nIN(all.length)} PP-days from ${dcDY(lo)} to ${dcDY(hi)} · ${src}</span></div><span class="sp"></span><button type="button" class="btn btn-ghost" id="dc-up">${DC.busy ? 'Reading…' : 'Update from workbook'}</button><input type="file" id="dc-file" accept=".xlsx" hidden></div>${ctl}`;
  if (!sel.length) return `${head}<p class="ctm-note">No production in this range for the selected lines.</p></div>`;
  const A = dcAgg(sel), lineDays = dcLineDays(sel);
  const ext = lineDays.slice().sort((a, b) => a.v - b.v), best = ext[0], worst = ext[ext.length - 1];
  const kpis = `<div class="dc-kpis">
      <div class="dck"><span>CTM</span><b>${pctS(1 - A.loss)}</b><small>CTM loss ${pctS(A.loss)}</small></div>
      <div class="dck"><span>Binning loss (A/C)</span><b>${pctS(A.bin)}</b><small>technical ${pctS(A.tech)}</small></div>
      <div class="dck"><span>Modules tested</span><b>${nIN(A.q)}</b><small>${nIN(A.mwp, 1)} MWp</small></div>
      <div class="dck"><span>Power lost to CTM</span><b>${A.lostKw >= 1000 ? `${nIN(A.lostKw / 1000, 2)} MWp` : `${nIN(A.lostKw, 1)} kWp`}</b><small>theoretical − tested, all modules</small></div>
      <div class="dck"><span>Production days</span><b>${A.days.size}</b><small>${lineDays.length} line-days · ${A.pp.size} PP</small></div>
      <div class="dck"><span title="${esc(DC_METRIC[DC.metric][0])} of one line on one day">Lowest · highest line-day</span><b class="sm">${best ? pctS(best.v) : '–'} · ${worst ? pctS(worst.v) : '–'}</b><small>${best ? `${best.l} ${dcD(best.d)} · ${worst.l} ${dcD(worst.d)}` : ''}</small></div></div>`;
  return `${head}${kpis}
    <div class="dc-chart"><h4>${esc(DC_METRIC[DC.metric][0])} by ${DC_WIN[DC.win].toLowerCase()} <small>${dcDY(DC.from)} – ${dcDY(DC.to)} · weighted by modules tested · dashed: average for the range${DC.win !== 'day' ? ` · ${vizW(1100) < 700 ? 'tap' : 'click'} a bar to zoom in` : ''}</small></h4>${dcBars(sel, lines)}</div>
    <div class="dc-chart"><h4>How the line-days spread <small>${esc(DC_METRIC[DC.metric][0])} of each line on each day, in steps of 0.25 % · stacked by line</small></h4>${dcHist(lineDays, lines, A[DC.metric])}</div>
    ${dcTable(sel, lines)}</div>`;
}
// one value per line per day (several PPs on a day are weighted together)
function dcLineDays(rows) {
  const by = new Map(); rows.forEach((r) => { const k = `${r.l}|${r.d}`; (by.get(k) || by.set(k, []).get(k)).push(r); });
  return [...by.entries()].map(([k, rs]) => { const [l, d] = k.split('|'), a = dcAgg(rs); return { l, d, v: a[DC.metric], q: a.q, a }; }).filter((x) => Number.isFinite(x.v));
}
function dcBars(sel, lines) {
  const wins = dcWindows(DC.from, DC.to, DC.win), keyOf = (r) => dcKey(r.d, DC.win);
  const W = vizW(1100), nar = W < 700;
  const strips = [...(lines.length > 1 ? [['ALL', nar ? 'All lines' : 'All selected lines', DC_TOTAL, nar ? 112 : 132]] : []), ...lines.map((l) => [l, l, PC_COL[l], lines.length > 1 ? 78 : 132])];
  const cell = new Map(); // `${strip}|${win}` → agg
  strips.forEach(([s]) => { const rs = s === 'ALL' ? sel : sel.filter((r) => r.l === s); const g = new Map(); rs.forEach((r) => { const k = keyOf(r); (g.get(k) || g.set(k, []).get(k)).push(r); }); g.forEach((v, k) => cell.set(`${s}|${k}`, dcAgg(v))); });
  const val = (s, w) => { const a = cell.get(`${s}|${w}`); return a ? a[DC.metric] : null; };
  const vs = [...cell.values()].map((a) => a[DC.metric]).filter(Number.isFinite);
  const vmin = Math.min(0, ...vs), vmax = Math.max(0.001, ...vs), tk = ticksOf(vmin, vmax, 3), ylo = Math.min(vmin, tk.out[0]), yhi = Math.max(vmax, tk.out[tk.out.length - 1]);
  const ml = nar ? 42 : 60, mr = nar ? 4 : 78, gapS = 16, top = 8, axis = 30, pw = W - ml - mr, band = pw / wins.length;
  const bw = Math.max(1, band - (band > 8 ? 3 : band > 4 ? 1.5 : band > 2.5 ? 0.6 : 0));
  let y0 = top - 4, g = '';
  const months = DC.win === 'day' || DC.win === 'week' || DC.win === 'half';
  const HEAD = 20;
  strips.forEach(([s, label, col, h], si) => {
    y0 += HEAD;
    const Y = (v) => y0 + h - ((v - ylo) / (yhi - ylo)) * h, base = Y(0);
    const rs = s === 'ALL' ? sel : sel.filter((r) => r.l === s), avg = dcAgg(rs)[DC.metric];
    tk.out.forEach((v) => { g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--c-grid)"/><text x="${ml - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--c-axis)">${(v * 100).toFixed(tk.st * 100 < 0.5 ? 2 : 1)}%</text>`; });
    if (ylo < 0) g += `<line x1="${ml}" x2="${W - mr}" y1="${base.toFixed(1)}" y2="${base.toFixed(1)}" stroke="var(--c-axis)" stroke-width=".8"/>`;
    wins.forEach((w, i) => {
      const v = val(s, w); if (!Number.isFinite(v)) return;
      const x = ml + band * i + (band - bw) / 2, yv = Y(v), y1 = Math.min(yv, base), hh = Math.max(0.8, Math.abs(base - yv)), r = bw >= 5 ? 2 : 0;
      g += `<rect x="${x.toFixed(2)}" y="${y1.toFixed(2)}" width="${bw.toFixed(2)}" height="${hh.toFixed(2)}" rx="${r}" fill="${col}"${s === 'ALL' ? ' fill-opacity=".9"' : ''}/>`;
    });
    if (Number.isFinite(avg)) g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(avg).toFixed(1)}" y2="${Y(avg).toFixed(1)}" stroke="#0B1F2A" stroke-width="1.2" stroke-dasharray="5 4" opacity=".55"/>${nar ? '' : `<text x="${W - mr + 8}" y="${(Y(avg) + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="var(--ink)">${pctS(avg)}</text>`}`;
    g += `<circle cx="${ml + 5}" cy="${y0 - 9}" r="4.5" fill="${col}"/><text x="${ml + 15}" y="${y0 - 5}" font-size="12" fill="var(--c-axis)"><tspan font-weight="700" fill="var(--ink)">${esc(label)}</tspan>${Number.isFinite(avg) ? `<tspan dx="10">average ${pctS(avg)}${DC.metric === 'loss' ? ` · CTM ${pctS(1 - avg)}` : ''}${nar ? '' : ` · ${nIN(dcAgg(rs).q)} modules`}</tspan>` : ''}</text>`;
    y0 += h + gapS;
  });
  const yEnd = y0 - gapS;
  // x axis: month starts for short windows, else every k-th window
  const every = Math.max(1, Math.ceil(wins.length / (nar ? 5 : 13))); let mon = 0;
  wins.forEach((w, i) => {
    const [a] = dcSpan(w, DC.win), x = ml + band * i, newMonth = i === 0 || dcSpan(wins[i - 1], DC.win)[0].slice(0, 7) !== a.slice(0, 7);
    if (months && newMonth && i > 0) g = `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${top}" y2="${yEnd + 6}" stroke="var(--c-axis)" stroke-opacity=".25"/>` + g;
    const show = DC.win === 'day' ? (wins.length <= 35 ? i % Math.max(1, Math.ceil(wins.length / (nar ? 5 : 12))) === 0 : newMonth && (!nar || mon++ % 2 === 0)) : DC.win === 'month' && !nar ? true : i % every === 0;
    if (show) g += `<text x="${(DC.win === 'day' && wins.length > 35 ? x + 2 : x + band / 2).toFixed(1)}" y="${yEnd + 20}" text-anchor="${DC.win === 'day' && wins.length > 35 ? 'start' : 'middle'}" font-size="11" fill="var(--c-axis)">${esc(DC.win === 'day' && wins.length > 35 ? monLabel(a.slice(0, 7)) : dcLabel(w, DC.win, true))}</text>`;
  });
  // one hover / click target per window, across every strip
  wins.forEach((w, i) => {
    const per = strips.map(([s, label]) => { const a = cell.get(`${s}|${w}`); return a ? `${label}: ${pctS(a[DC.metric])}${DC.metric === 'loss' ? ` (CTM ${pctS(1 - a.loss)})` : ''} · ${nIN(a.q)} modules` : ''; }).filter(Boolean);
    const aAll = cell.get(`${strips[0][0]}|${w}`), pps = aAll ? [...aAll.pp] : [], mks = aAll ? [...aAll.mk] : [];
    const tip = [dcLabelIn(w, DC.win), ...(per.length ? per : ['No production']), pps.length ? `PP ${pps.slice(0, 6).join(', ')}${pps.length > 6 ? ` +${pps.length - 6}` : ''}` : '', mks.length ? `Cells: ${mks.join(', ')}` : ''];
    g += `<rect class="hit dc-hit" x="${(ml + band * i).toFixed(2)}" y="${top}" width="${band.toFixed(2)}" height="${(yEnd - top).toFixed(1)}"${wins.length <= 62 ? ' tabindex="0"' : ''} ${DC.win !== 'day' && per.length ? `data-dcz="${w}" role="button"` : ''} ${tipAttr(tip)}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${yEnd + 30}" role="img" aria-label="${esc(`${DC_METRIC[DC.metric][0]} by ${DC_WIN[DC.win].toLowerCase()} for ${lines.join(', ')}, ${dcDY(DC.from)} to ${dcDY(DC.to)}`)}">${g}</svg>`;
}
function dcHist(lineDays, lines, avg) {
  if (!lineDays.length) return '<p class="ctm-note">No line-days in this range.</p>';
  const step = 0.0025, vs = lineDays.map((x) => x.v), b0 = Math.floor(Math.min(...vs) / step), b1 = Math.ceil(Math.max(...vs) / step + 1e-9), nb = Math.max(1, b1 - b0);
  const cnt = Array.from({ length: nb }, () => Object.fromEntries(lines.map((l) => [l, 0])));
  lineDays.forEach((x) => { const i = Math.min(nb - 1, Math.max(0, Math.floor(x.v / step - b0))); if (cnt[i][x.l] != null) cnt[i][x.l]++; });
  const tot = cnt.map((c) => lines.reduce((a, l) => a + c[l], 0)), ymax = Math.max(1, ...tot), tk = ticksOf(0, ymax, 4), yhi = Math.max(ymax, tk.out[tk.out.length - 1]);
  const W = vizW(1100), nar = W < 700, H = nar ? 220 : 230, ml = nar ? 28 : 60, mr = nar ? 18 : 78, mt = 12, mb = 30, pw = W - ml - mr, ph = H - mt - mb, band = pw / nb, bw = Math.max(2, band - (band > 10 ? 4 : 2));
  const Y = (v) => mt + ph - (v / yhi) * ph, X = (v) => ml + ((v / step - b0) / nb) * pw;
  let g = tk.out.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--c-grid)"/><text x="${ml - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--c-axis)">${v}</text>`).join('');
  cnt.forEach((c, i) => {
    let acc = 0; const x = ml + band * i + (band - bw) / 2;
    lines.forEach((l) => { const v = c[l]; if (!v) return; const y1 = Y(acc + v), y2 = Y(acc); g += `<rect x="${x.toFixed(2)}" y="${y1.toFixed(2)}" width="${bw.toFixed(2)}" height="${Math.max(1, y2 - y1 - (acc ? 2 : 0)).toFixed(2)}" rx="${bw > 6 ? 2 : 0}" fill="${PC_COL[l]}"/>`; acc += v; });
    const a = (b0 + i) * step, b = a + step;
    g += `<rect class="hit" x="${(ml + band * i).toFixed(2)}" y="${mt}" width="${band.toFixed(2)}" height="${ph}" ${tipAttr([`${(a * 100).toFixed(2)} – ${(b * 100).toFixed(2)} %`, ...lines.map((l) => `${l}: ${c[l]} line-day${c[l] === 1 ? '' : 's'}`), `Total: ${tot[i]}`])}/>`;
  });
  const every = Math.max(1, Math.ceil(nb / (nar ? 5 : 14)));
  for (let i = 0; i <= nb; i += every) g += `<text x="${(ml + band * i).toFixed(1)}" y="${H - mb + 18}" text-anchor="middle" font-size="11" fill="var(--c-axis)">${(((b0 + i) * step) * 100).toFixed(2).replace(/0$/, '')}%</text>`;
  if (Number.isFinite(avg)) { const x = X(avg); g += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${mt}" y2="${mt + ph}" stroke="#0B1F2A" stroke-width="1.2" stroke-dasharray="5 4" opacity=".6"/><text x="${(nar && x > W - 130 ? x - 6 : x + 6).toFixed(1)}"${nar && x > W - 130 ? ' text-anchor="end"' : ''} y="${mt + 12}" font-size="11.5" font-weight="700" fill="var(--ink)">average ${pctS(avg)}</text>`; }
  const legend = `<div class="dc-legend">${lines.map((l) => `<span><i style="background:${PC_COL[l]}"></i>${l}</span>`).join('')}<span class="dc-yl">bars: number of line-days</span></div>`;
  return `${legend}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Distribution of daily ${DC_METRIC[DC.metric][0].toLowerCase()} for ${lines.join(', ')}`)}">${g}</svg>`;
}
function dcTable(sel, lines) {
  const wins = dcWindows(DC.from, DC.to, DC.win).slice().reverse();
  const at = (rs) => (rs.length ? dcAgg(rs) : null), keyOf = (r) => dcKey(r.d, DC.win), byW = new Map();
  sel.forEach((r) => { const k = keyOf(r); (byW.get(k) || byW.set(k, []).get(k)).push(r); });
  const body = wins.filter((w) => byW.has(w)).map((w) => { const rs = byW.get(w), all = at(rs); return `<tr><td>${esc(dcLabelIn(w, DC.win))}</td>${lines.map((l) => { const a = at(rs.filter((r) => r.l === l)); return a ? `<td class="num">${pctS(a[DC.metric])}<span class="meta">${nIN(a.q)} mod.</span></td>` : '<td class="na">–</td>'; }).join('')}${lines.length > 1 ? `<td class="num"><b>${pctS(all[DC.metric])}</b></td>` : ''}<td class="num">${nIN(all.q)}</td><td class="num">${nIN(all.mwp, 2)}</td></tr>`; }).join('');
  return `<details class="dc-tbl"><summary>Table of the ${DC_WIN[DC.win].toLowerCase()}s (${byW.size})</summary><div class="tbl-wrap"><table class="pc-t"><thead><tr><th>${DC_WIN[DC.win]}</th>${lines.map((l) => `<th class="num">${l}</th>`).join('')}${lines.length > 1 ? '<th class="num">All selected</th>' : ''}<th class="num">Modules</th><th class="num">MWp</th></tr></thead><tbody>${body}</tbody></table></div></details>`;
}
// ---------- reading a newer workbook ----------
function dcMake(s) {
  const t = String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), k = t.toLowerCase().replace(/[^a-z]/g, '');
  return ({ makera: 'Maker A', makerb: 'Maker B', makerc: 'Maker C', makerd: 'Maker D', makere: 'Maker E', makerf: 'Maker F' })[k] || t;
}
function dctmParse(sheets) {
  const norm = (s) => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  for (const sh of sheets) {
    for (let h = 0; h < Math.min(12, sh.grid.length); h++) {
      const hdr = (sh.grid[h] || []).map(norm), col = (re) => hdr.findIndex((c) => re.test(c));
      const C = { d: col(/^date$/), l: col(/^line$/), pp: col(/pp ?number|^pp$/), q: col(/^testing qty$/), q2: col(/^tested qty$/), th: col(/power theoretical/), tp: col(/average tested power/), loss: col(/average ctm loss/), bin: col(/binning loss a\/?c/), tech: col(/technical binning loss/), cu: col(/^customer$/), mk: col(/cell make/), ff: col(/form factor/), ef: col(/^cell eff/), lb: col(/^data label/), rm: col(/^remarks?$/) };
      if (C.d < 0 || C.l < 0 || C.loss < 0 || (C.q < 0 && C.q2 < 0)) continue;
      const rows = [], skipped = [];
      sh.grid.slice(h + 1).forEach((r, i) => {
        if (!r || !r.length) return; const cell = (k) => (C[k] >= 0 ? String(r[C[k]] ?? '').trim() : '');
        let d = cell('d'); const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(d); if (m) d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { if (cell('l')) skipped.push(h + i + 2); return; }
        const lm = /hm\s*-?\s*(\d)/i.exec(cell('l')), q = +(cell('q') || cell('q2')), loss = +cell('loss');
        if (!lm || !(q > 0) || cell('loss') === '' || !Number.isFinite(loss)) { skipped.push(h + i + 2); return; }
        const fr = (v) => (v === '' || !Number.isFinite(+v) ? null : Math.abs(+v) > 0.5 ? +v / 100 : +v);
        rows.push([d, `LN-${lm[1]}`, Math.round(q), +(+cell('th')).toFixed(3), +(+cell('tp')).toFixed(2), +fr(String(loss)).toFixed(6), fr(cell('bin')), fr(cell('tech')), cell('pp').replace(/\.0+$/, ''), cell('cu').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), dcMake(cell('mk')), Number.isFinite(+cell('ff')) && cell('ff') ? +cell('ff') : null, +cell('ef') > 0 ? (+cell('ef') > 1 ? +cell('ef') / 100 : +cell('ef')) : null, +cell('lb') > 0 ? +cell('lb') : null, +((/(\d(?:\.\d+)?)\s*(?:mtr|meter)/i.exec(cell('rm')) || [])[1]) || null]);
      });
      if (rows.length) return { sheet: sh.name, rows, skipped };
    }
  }
  return null;
}
async function dcUpload(file) {
  if (!file) return;
  if (!/\.xlsx$/i.test(file.name)) { toast('Choose the Daily CTM Loss workbook (.xlsx).'); return; }
  DC.busy = true; renderPc();
  try {
    const parsed = dctmParse(await readXlsxBrowser(await file.arrayBuffer()));
    if (!parsed) { toast('No sheet with DATE, Line, Testing Qty and Average CTM Loss columns was found in that workbook.'); return; }
    const byM = new Map(); parsed.rows.forEach((r) => { const m = r[0].slice(0, 7); (byM.get(m) || byM.set(m, []).get(m)).push(r); });
    const at = new Date().toISOString(), by = whoAmI(); let fail = 0;
    for (const [m, rows] of byM) { const res = await STORE.put('dailyctm', m, { rows, file: file.name.slice(0, 120), sheet: parsed.sheet, at, by }); if (res === 'fail') fail++; }
    const ms = [...byM.keys()].sort();
    if (fail) toast(storeErr());
    else toast(`Read ${nIN(parsed.rows.length)} rows from “${parsed.sheet}”, ${monLong(ms[0])} to ${monLong(ms[ms.length - 1])}.${parsed.skipped.length ? ` ${parsed.skipped.length} row${parsed.skipped.length === 1 ? '' : 's'} without a date, line, quantity or loss were left out.` : ''}`);
    DC.from = ''; DC.to = ''; DC.month = 'ALL';
  } catch (err) { toast(`That workbook couldn’t be read: ${err && err.message ? err.message : err}`); }
  finally { DC.busy = false; renderPc(); }
}
function dcSetMonth(m) {
  DC.month = m; const all = dcRows(), ds = all.map((r) => r.d).sort();
  if (m === 'ALL') { DC.from = ds[0]; DC.to = ds[ds.length - 1]; if (DC.win === 'day' && ds.length > 0) DC.win = 'week'; }
  else if (/^\d{4}-\d{2}$/.test(m)) { DC.from = `${m}-01`; DC.to = dcLast(m); if (DC.win === 'month' || DC.win === 'half' || DC.win === 'week') DC.win = 'day'; }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#pc-root [data-dcw], #pc-root [data-dcl], #pc-root #dc-up, #pc-root [data-dcz]'); if (!b) return;
  if (b.id === 'dc-up') return $('#dc-file').click();
  if (b.dataset.dcw) DC.win = b.dataset.dcw;
  else if (b.dataset.dcl) { DC.on[b.dataset.dcl] = !DC.on[b.dataset.dcl]; if (!PC_LINES.some((l) => DC.on[l])) DC.on[b.dataset.dcl] = true; }
  else if (b.dataset.dcz) { const [a, z] = dcSpan(b.dataset.dcz, DC.win); DC.from = a < DC.from ? DC.from : a; DC.to = z > DC.to ? DC.to : z; DC.month = DC.win === 'month' ? b.dataset.dcz : 'custom'; DC.win = 'day'; }
  renderPc();
});
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('#pc-root [data-dcz]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
document.addEventListener('change', (e) => {
  const t = e.target; if (!t.closest || !t.closest('#pc-root')) return;
  if (t.id === 'dc-month') dcSetMonth(t.value);
  else if (t.id === 'dc-metric') DC.metric = t.value;
  else if (t.id === 'dc-from' || t.id === 'dc-to') { if (!/^\d{4}-\d{2}-\d{2}$/.test(t.value)) return; const ds = dcRows().map((r) => r.d).sort(); if (t.id === 'dc-from') { DC.from = t.value; if (DC.to < DC.from) DC.to = ds[ds.length - 1]; } else { DC.to = t.value; if (DC.to < DC.from) DC.from = ds[0]; } const m = DC.from.slice(0, 7); DC.month = DC.from === `${m}-01` && DC.to === dcLast(m) ? m : 'custom'; }
  else if (t.id === 'dc-file') { const f = t.files && t.files[0]; t.value = ''; return dcUpload(f); }
  else return;
  renderPc();
});
STORE.watch('dailyctm', () => { renderPc(); });
DCTM_READY = true;
