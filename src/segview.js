// ===================== Evaluations: segmented view, one panel per BOM item =====================
// Each panel: a bar of the item's evaluations split by status, then one row per evaluation whose bar has a segment per
// test in its plan, coloured by result. A row opens the same evaluation card as the Cards view.
const SEG_ST = { new: ['Not started', '#B4C7D3'], test: ['In test', '#00AEEF'], done: ['Tests complete', '#1F6391'], approved: ['Approved', '#0aac23'], conditional: ['Conditional', '#f2a600'], rejected: ['Rejected', '#dc3c3d'], hold: ['On hold', '#8C99A3'] };
const SEG_RES = { pass: ['Pass', '#0aac23'], fail: ['Fail', '#dc3c3d'], done: ['Completed', '#1F6391'], word: ['Report on file', '#8FA9D6'], run: ['Running', '#00AEEF'], plan: ['Planned', '#E1E7EB'] };
const SEG_ORDER = { test: 0, new: 1, hold: 2, done: 3, conditional: 4, approved: 5, rejected: 6 };
const SEG_LIM = 8;
// the line beside the status chip, left out where it would only repeat the chip
const dueTxt = (r) => { const [d, c] = dueOf(r); return d === STATUS[r.st][0] || d === 'Decided' ? ['', ''] : [d, c]; };
S.segAll = new Set();
function renderSeg(rows) {
  const el = $('#ev-seg'); if (!el) return;
  if (!rows.length) { el.innerHTML = `<div class="ev-empty">${R.length ? 'Nothing matches these filters.' : 'Waiting for the GRN tracker from OneDrive.'}</div>`; return; }
  const keys = [...new Set(rows.map((r) => r.key))]; // rows arrive in GRN order, so each panel is led by its first sample
  const legend = `<div class="sg-lg"><span class="sg-lgt">Status</span>${Object.values(SEG_ST).map(([l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}<span class="sg-lgt">Tests</span>${Object.values(SEG_RES).map(([l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>`;
  el.innerHTML = legend + keys.map((k) => {
    const rs = rows.filter((r) => r.key === k), n = rs.length;
    const by = Object.keys(SEG_ST).map((s) => [s, rs.filter((r) => r.st === s).length]).filter(([, v]) => v);
    const bar = by.map(([s, v]) => `<i style="flex:${v};background:${SEG_ST[s][1]}" data-tip="${esc(`${MATRIX[k].label}: ${v} ${SEG_ST[s][0].toLowerCase()}`)}"></i>`).join('');
    const all = S.segAll.has(k), shown = all ? rs : rs.slice(0, SEG_LIM);
    return `<section class="sg-p"><div class="sg-h"><span class="sg-t">${matIcon(k)}${esc(MATRIX[k].label)}</span><span class="sg-n">${n} evaluation${n === 1 ? '' : 's'}</span>
      <div class="sg-bar" role="img" aria-label="${esc(by.map(([s, v]) => `${v} ${SEG_ST[s][0]}`).join(', '))}">${bar}</div>
      <span class="sg-c">${by.map(([s, v]) => `<b>${v}</b> ${SEG_ST[s][0].toLowerCase()}`).join(' · ')}</span></div>
      <ul class="sg-rows">${shown.map(segRow).join('')}</ul>
      ${n > SEG_LIM ? `<button type="button" class="linkbtn sg-more" data-segall="${k}">${all ? 'Show fewer' : `Show all ${n}`}</button>` : ''}</section>`;
  }).join('');
}
function segRow(r) {
  const ts = tests(r), c = tcount(r), [due, dc] = dueTxt(r);
  const bar = ts.length ? ts.map((t) => `<i style="background:${(SEG_RES[t.res] || SEG_RES.plan)[1]}" data-tip="${esc(`${t.n}: ${(SEG_RES[t.res] || SEG_RES.plan)[0]}${t.deg != null ? ` · power change ${t.deg > 0 ? '+' : ''}${t.deg} %` : ''}`)}"></i>`).join('') : '<i class="none"></i>';
  return `<li class="sg-r" data-find="rec:${esc(r.id)}"><button type="button" class="sg-open" data-open="${esc(r.id)}" aria-haspopup="dialog"><b>${esc(r.item)}</b><span>${esc([grnDate(r) ? `${grnViaLab(r) ? 'At lab' : 'GRN'} ${dIN(grnDate(r))}` : 'No GRN date', r.vendor, r.id, plantOf(r)].filter(Boolean).join(' · '))}</span></button>
    ${progMini(r)}
    <div class="sg-tests"><div class="sg-tb" role="img" aria-label="${esc(ts.length ? `${c.fin} of ${c.n} tests done${c.fail ? `, ${c.fail} failed` : ''}` : 'No tests in the plan')}">${bar}</div><span class="sg-tc">${ts.length ? `${c.fin} of ${c.n} tests done${c.fail ? ` · <b class="bad">${c.fail} failed</b>` : ''}${c.run ? ` · ${c.run} running` : ''}` : 'No tests in the plan'}</span></div>
    <div class="sg-s">${chip(r.st)}${due ? `<span class="sg-d${dc ? ' over' : ''}">${esc(due)}</span>` : ''}${ctmTag(r)}</div></li>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#ev-seg button[data-segall]'); if (!b) return;
  const k = b.dataset.segall; S.segAll.has(k) ? S.segAll.delete(k) : S.segAll.add(k); renderEv();
});
