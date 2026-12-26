// ===================== Evaluations: order by GRN date, and the mind map =====================
// All materials: one root with a branch per BOM item. Choosing an item (click a branch, or the Material filter) grows
// its tree: the item at the root, its suppliers as branches, each evaluation as a leaf that opens the usual card.
const LS_SORT = 'nmeTracker.evSort.v1';
S.sort = (() => { try { return localStorage.getItem(LS_SORT) === 'old' ? 'old' : 'new'; } catch { return 'new'; } })();
// The sample's GRN date: the GRN row itself, or for a lab evaluation the first GRN receipt filed with it (else the day it reached the lab).
function grnDate(r) { if (r.src === 'lab') { const g = (r.grnRx || []).map((x) => x.date).filter(Boolean).sort(); return g[0] || r.rec || ''; } return r.rec || ''; }
const grnViaLab = (r) => r.src === 'lab' && !(r.grnRx || []).some((x) => x.date);
function sortRows(rows) {
  const dir = S.sort === 'old' ? 1 : -1;
  return rows.slice().sort((a, b) => { const da = grnDate(a), db = grnDate(b); if (!da !== !db) return da ? -1 : 1; return dir * da.localeCompare(db) || dir * (slNum(a) - slNum(b)); });
}
const sortWord = () => (S.sort === 'old' ? 'oldest GRN first' : 'newest GRN first');
function renderSortSeg() { const el = $('#f-sort'); if (el) el.innerHTML = [['new', 'Newest first'], ['old', 'Oldest first']].map(([k, l]) => `<button type="button" data-sort="${k}" aria-pressed="${S.sort === k}">${l}</button>`).join(''); }
document.addEventListener('click', (e) => {
  const b = e.target.closest('#f-sort button[data-sort]'); if (!b) return;
  S.sort = b.dataset.sort; try { localStorage.setItem(LS_SORT, S.sort); } catch {} MM.pop = true; renderAll();
});

// ---------- mind map ----------
const MM = { lastKey: null, pop: true, ro: null, raf: 0 };
const stColor = (st) => (SEG_ST[st] || SEG_ST.new)[1];
function mmDonut(rows, size) {
  const r = size / 2 - 7, C = 2 * Math.PI * r, n = rows.length || 1; let off = 0;
  const arcs = Object.keys(SEG_ST).map((s) => { const v = rows.filter((x) => x.st === s).length; if (!v) return ''; const len = (v / n) * C, d = Math.max(0.6, len - 2.2); const a = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${SEG_ST[s][1]}" stroke-width="12" stroke-dasharray="${d.toFixed(2)} ${(C - d).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`; off += len; return a; }).join('');
  return `<svg class="mm-ring" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E3EDF2" stroke-width="12"/>${arcs}</svg>`;
}
const statusLine = (rows) => Object.keys(SEG_ST).map((s) => [s, rows.filter((r) => r.st === s).length]).filter(([, v]) => v);
const miniBar = (rows) => `<span class="mm-bar" aria-hidden="true">${statusLine(rows).map(([s, v]) => `<i style="flex:${v};background:${SEG_ST[s][1]}"></i>`).join('')}</span>`;
const stSummary = (rows) => statusLine(rows).map(([s, v]) => `${v} ${SEG_ST[s][0].toLowerCase()}`).join(', ');
function dateStamp(r) {
  const d = grnDate(r); if (!d) return '<span class="mm-date none"><b>–</b><small>no date</small></span>';
  const [y, m, dd] = d.split('-');
  return `<span class="mm-date" title="${grnViaLab(r) ? 'Reached the Reliability Lab' : 'GRN date'} ${esc(dIN(d))}"><b>${+dd}</b><small>${MON3[+m - 1]} ${y}</small><i>${grnViaLab(r) ? 'at lab' : 'GRN'}</i></span>`;
}
function renderMap(rows) {
  const host = $('#ev-map'); if (!host) return;
  if (MM.lastKey !== S.key) { MM.pop = true; MM.lastKey = S.key; }
  if (!rows.length) {
    host.innerHTML = `${S.key !== 'ALL' ? crumb([]) : ''}<div class="ev-empty">${R.length ? 'Nothing matches these filters.' : 'Waiting for the GRN tracker from OneDrive.'}</div>`;
    return;
  }
  host.innerHTML = S.key === 'ALL' ? mapAll(rows) : mapTree(rows);
  const mm = $('#mm'); if (mm && MM.pop) { mm.classList.add('pop'); setTimeout(() => mm.classList.remove('pop'), 2400); }
  MM.pop = false;
  if (MM.ro) MM.ro.disconnect();
  if (mm && typeof ResizeObserver === 'function') { MM.ro = new ResizeObserver(() => { cancelAnimationFrame(MM.raf); MM.raf = requestAnimationFrame(mmWire); }); MM.ro.observe(mm); }
  requestAnimationFrame(mmWire);
}
function crumb(rows) {
  const sups = new Set(rows.map((r) => supKey(r.vendor) || '?')).size;
  return `<div class="mm-crumb"><button type="button" class="mm-back" data-mmkey="ALL"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>All materials</button><span class="mm-here">${matIcon(S.key)}${esc(MATRIX[S.key] ? MATRIX[S.key].label : S.key)}</span>${rows.length ? `<span class="mm-cnt">${rows.length} evaluation${rows.length === 1 ? '' : 's'} from ${sups} supplier${sups === 1 ? '' : 's'}, ${sortWord()}</span>` : ''}</div>`;
}
function mapAll(rows) {
  // branches in the chosen GRN order: the item whose newest (or oldest) sample comes first leads
  const keys = [...new Set(rows.map((r) => r.key))];
  const lead = (k) => rows.findIndex((r) => r.key === k);
  keys.sort((a, b) => lead(a) - lead(b));
  const node = (k, i, side) => {
    const rs = rows.filter((r) => r.key === k), first = rs.find((r) => grnDate(r));
    return `<button type="button" class="mm-node ${side}" data-mmkey="${k}" data-wire="root" data-n="${rs.length}" style="--d:${i}" aria-label="${esc(`${MATRIX[k].label}: ${rs.length} evaluations, ${stSummary(rs)}. Show its tree.`)}">
      <span class="mm-ic">${matIcon(k)}</span><span class="mm-nt"><b>${esc(MATRIX[k].label)}</b><small>${first ? `${S.sort === 'old' ? 'oldest' : 'newest'} GRN ${esc(dIN(grnDate(first)))}` : 'no GRN date'}</small></span><span class="mm-nc">${rs.length}</span>${miniBar(rs)}</button>`;
  };
  const L = keys.filter((_, i) => i % 2 === 0), Rt = keys.filter((_, i) => i % 2 === 1);
  return `<p class="mm-hint">Choose a BOM item to grow its tree of suppliers and evaluations. The wider the branch, the more evaluations it carries.</p>
    <div class="mm mm-all" id="mm"><svg class="mm-wires" aria-hidden="true"></svg>
    <div class="mm-col mm-l">${L.map((k, i) => node(k, i * 2, 'l')).join('')}</div>
    <div class="mm-root" data-root><div class="mm-disc">${mmDonut(rows, 168)}<div class="mm-rc"><b>${rows.length}</b><span>evaluations</span><small>${keys.length} BOM items</small></div></div></div>
    <div class="mm-col mm-r">${Rt.map((k, i) => node(k, i * 2 + 1, 'r')).join('')}</div></div>`;
}
function mapTree(rows) {
  const groups = new Map();
  rows.forEach((r) => { const k = supKey(r.vendor) || '?'; (groups.get(k) || groups.set(k, []).get(k)).push(r); });
  const name = (rs) => { const c = {}; rs.forEach((r) => { const v = (r.vendor || '').trim(); if (v) c[v] = (c[v] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Supplier not named'; };
  const gs = [...groups.values()]; // rows are already in GRN order, so groups come out in order of their first sample
  let leafN = 0;
  return `${crumb(rows)}<div class="mm mm-tree${rows.length > 8 ? ' tall' : ''}" id="mm"><svg class="mm-wires" aria-hidden="true"></svg>
    <div class="mm-root" data-root><div class="mm-disc">${mmDonut(rows, 150)}<div class="mm-rc"><span class="mm-ric">${matIcon(S.key)}</span><b>${rows.length}</b><span>${esc(MATRIX[S.key].label)}</span></div></div></div>
    <div class="mm-branches">${gs.map((rs, gi) => `<div class="mm-br">
      <div class="mm-sup" data-wire="root" data-n="${rs.length}" data-sup="${gi}" style="--d:${gi}"><b>${esc(name(rs))}</b><span>${rs.length} evaluation${rs.length === 1 ? '' : 's'}</span>${miniBar(rs)}</div>
      <div class="mm-leaves">${rs.map((r) => mmLeaf(r, gi, leafN++)).join('')}</div></div>`).join('')}</div></div>`;
}
function mmLeaf(r, gi, i) {
  const ts = tests(r), c = tcount(r), [due, dc] = dueTxt(r);
  const bar = ts.length ? ts.map((t) => `<i style="background:${(SEG_RES[t.res] || SEG_RES.plan)[1]}" data-tip="${esc(`${t.n}: ${(SEG_RES[t.res] || SEG_RES.plan)[0]}`)}"></i>`).join('') : '<i class="none"></i>';
  return `<article class="mm-leaf" data-wire="sup" data-of="${gi}" data-find="rec:${esc(r.id)}" style="--c:${stColor(r.st)};--d:${Math.min(i, 24)}">
    ${dateStamp(r)}
    <div class="mm-lm"><button type="button" class="mm-open" data-open="${esc(r.id)}" aria-haspopup="dialog">${esc(r.item)}</button><span>${esc([r.id, plantOf(r), r.src === 'lab' ? 'Reliability Lab' : (r.rx || []).length > 1 ? `${r.rx.length} GRN receipts` : r.grn ? `GRN ${r.grn}` : ''].filter(Boolean).join(' · '))}</span></div>
    ${progMini(r)}
    <div class="mm-lt"><div class="sg-tb">${bar}</div><span class="sg-tc">${ts.length ? `${c.fin} of ${c.n} tests done${c.fail ? ` · <b class="bad">${c.fail} failed</b>` : ''}` : 'No tests in the plan'}</span></div>
    <div class="mm-ls">${chip(r.st)}${due ? `<span class="sg-d${dc ? ' over' : ''}">${esc(due)}</span>` : ''}${ctmTag(r)}</div></article>`;
}
// Draws the branches between the boxes, from their real positions; redrawn whenever the map changes size.
function mmWire(h) {   // h: the map's element (the qualification matrix tree passes its own); else the evaluations map
  const host = h instanceof Element ? h : $('#mm'); if (!host || !host.isConnected) return;
  const svg = host.querySelector('.mm-wires'); svg.setAttribute('width', 0); svg.setAttribute('height', 0);   // measure without the old lines, or the map never gets narrower
  const W = host.scrollWidth, H = host.scrollHeight;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
  if (getComputedStyle(host).getPropertyValue('--wires').trim() === '0') { svg.innerHTML = ''; return; }
  const box = (el) => { let x = 0, y = 0, e = el; while (e && e !== host) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { x, y, w: el.offsetWidth, h: el.offsetHeight, cy: y + el.offsetHeight / 2 }; };
  const root = host.querySelector('[data-root] .mm-disc'), rb = root && box(root), out = [];
  const curve = (x1, y1, x2, y2) => { const dx = Math.max(24, Math.abs(x2 - x1) * 0.5) * Math.sign(x2 - x1 || 1); return `M${x1.toFixed(1)},${y1.toFixed(1)} C${(x1 + dx).toFixed(1)},${y1.toFixed(1)} ${(x2 - dx).toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`; };
  const nmax = Math.max(1, ...[...host.querySelectorAll('[data-wire="root"]')].map((el) => +el.dataset.n || 0));
  host.querySelectorAll('[data-wire="root"]').forEach((el, i) => {
    if (!rb) return; const b = box(el), left = b.x + b.w / 2 < rb.x + rb.w / 2;
    const rx = rb.x + rb.w / 2, ry = rb.y + rb.h / 2, R = rb.w / 2, x2 = left ? b.x + b.w : b.x, y2 = b.cy, ang = Math.atan2(y2 - ry, x2 - rx);
    out.push(`<path class="w0" d="${curve(rx + Math.cos(ang) * R, ry + Math.sin(ang) * R, x2, y2)}" pathLength="1" style="--d:${i}${el.dataset.n ? `;stroke-width:${Math.max(2, (+el.dataset.n / nmax) * 18).toFixed(1)}px` : ''}"/>`);
  });
  const sups = [...host.querySelectorAll('.mm-sup')].map(box);
  host.querySelectorAll('[data-wire="sup"]').forEach((el, i) => {
    const s = sups[+el.dataset.of]; if (!s) return; const b = box(el);
    out.push(`<path class="w1" d="${curve(s.x + s.w, s.cy, b.x, b.cy)}" pathLength="1" stroke="${el.style.getPropertyValue('--c') || '#9EDFF8'}" style="--d:${Math.min(i, 24)}"/>`);
  });
  svg.innerHTML = out.join('');
}
window.addEventListener('resize', () => { cancelAnimationFrame(MM.raf); MM.raf = requestAnimationFrame(mmWire); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('#v-ev button[data-mmkey]'); if (!b) return;
  S.key = b.dataset.mmkey; MM.pop = true; renderAll();
  const top = $('#v-ev .ev-head'); if (top) top.scrollIntoView({ block: 'start', behavior: 'auto' });
  if (S.key !== 'ALL') requestAnimationFrame(() => { const r = $('#mm .mm-root'); if (r) r.setAttribute('tabindex', '-1'); const f = $('#mm .mm-open'); if (f) f.focus({ preventScroll: true }); });
});
