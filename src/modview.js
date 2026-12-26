// ===================== Overview: the module taken apart, one label per BOM item =====================
// The picture stands in for the material tiles: every item of the qualification matrix sits where it belongs in a
// glass-to-glass module (frame, sealant, glass, encapsulant, cells with ribbon and fixing tape, junction box, label,
// RFID) or in its packing. A label carries the item's evaluations by status and opens them, as the tiles did.
const MV_TOP = ['frame', 'glass', 'eva', 'cell', 'jb', 'rfid', 'box'];
const MV_LOW = ['seal', '', 'ribbon', 'cfix', 'label', 'cap', 'pallet'];
const MV_W = 1400, MV_H = 292;
// One parallel projection for the whole drawing: u runs along the module, v up, n through the stack (front to rear).
const mvP = (x, y) => (u, v, n = 0) => [x + u * 150 + n * 12, y + u * 44 - v * 172 - n * 0.6];
const mvPts = (a) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
const mvQuad = (P, u0, v0, u1, v1, attr, n = 0) => `<polygon points="${mvPts([P(u0, v0, n), P(u1, v0, n), P(u1, v1, n), P(u0, v1, n)])}" ${attr}/>`;
const mvLine = (P, u0, v0, u1, v1) => { const a = P(u0, v0), b = P(u1, v1); return `M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`; };
const mvShadow = (P) => `<polygon points="${mvPts([P(0, 0), P(1, 0), [P(1, 0)[0] + 62, P(1, 0)[1] - 6], [P(0, 0)[0] + 62, P(0, 0)[1] - 6]])}" fill="#0077B3" fill-opacity=".10"/>`;
// A sheet with a real edge: the front face, plus its top and far side seen through the thickness n.
function mvSlab(P, n, face, top, side, stroke) {
  return `<polygon points="${mvPts([P(0, 1), P(1, 1), P(1, 1, n), P(0, 1, n)])}" fill="${top}"/><polygon points="${mvPts([P(1, 0), P(1, 1), P(1, 1, n), P(1, 0, n)])}" fill="${side}"/>${mvQuad(P, 0, 0, 1, 1, `fill="${face}" stroke="${stroke}" stroke-width="1"`)}`;
}
const MV_ART = {
  frame() {
    const P = mvP(26, 226), ring = (n, w, h) => { const o = [P(0, 0, n), P(1, 0, n), P(1, 1, n), P(0, 1, n)], i = [P(w, h, n), P(w, 1 - h, n), P(1 - w, 1 - h, n), P(1 - w, h, n)]; return `M${mvPts(o).replace(/ /g, 'L')}ZM${mvPts(i).replace(/ /g, 'L')}Z`; };
    return `${mvShadow(P)}<path d="${ring(1.1, 0.05, 0.045)}" fill="#8CA0AD" fill-rule="evenodd"/>
      <polygon points="${mvPts([P(0, 1), P(1, 1), P(1, 1, 1.1), P(0, 1, 1.1)])}" fill="#F4F7F9"/><polygon points="${mvPts([P(1, 0), P(1, 1), P(1, 1, 1.1), P(1, 0, 1.1)])}" fill="#9FB1BC"/>
      <polygon points="${mvPts([P(0.05, 0.045), P(0.95, 0.045), P(0.95, 0.045, 1.1), P(0.05, 0.045, 1.1)])}" fill="#E4EBEF"/>
      <path d="${ring(0, 0.05, 0.045)}" fill="#C9D4DB" fill-rule="evenodd" stroke="#9FB1BC" stroke-width=".8"/>
      <path d="${mvLine(P, 0.025, 0.02, 0.025, 0.98)}${mvLine(P, 0.02, 0.98, 0.98, 0.98)}" stroke="#fff" stroke-width="1.6" fill="none"/>`;
  },
  seal() {
    const P = mvP(120, 222), c = [P(0.03, 0.03), P(0.97, 0.03), P(0.97, 0.97), P(0.03, 0.97)], d = `M${mvPts(c).replace(/ /g, 'L')}Z`;
    return `<path d="${d}" fill="none" stroke="#8FB4C6" stroke-width="6" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>`;
  },
  glass() {
    const P = mvP(216, 219);
    return `${mvShadow(P)}${mvSlab(P, 0.55, 'url(#mv-g)', '#E9F8FE', '#5DB9DC', '#6CC0E0')}
      ${mvQuad(P, 0.12, 0, 0.3, 1, 'fill="#fff" fill-opacity=".42"').replace(/points="([^"]+)"/, () => `points="${mvPts([P(0.06, 0), P(0.24, 0), P(0.46, 1), P(0.28, 1)])}"`)}
      <polygon points="${mvPts([P(0.32, 0), P(0.38, 0), P(0.6, 1), P(0.54, 1)])}" fill="#fff" fill-opacity=".34"/>`;
  },
  eva1() { return mvFilm(mvP(330, 216)); },
  cell() {
    const P = mvP(452, 213), cols = 24, rows = 6, a = [], b = [], bb = [];
    const m = 0.028, mid = 0.018, cw = (1 - 2 * m - mid) / cols, rh = (1 - 0.06) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const u = m + i * cw + (i >= cols / 2 ? mid : 0), v = 0.03 + j * rh;
      const q = `M${mvPts([P(u + cw * 0.05, v + rh * 0.03), P(u + cw * 0.95, v + rh * 0.03), P(u + cw * 0.95, v + rh * 0.97), P(u + cw * 0.05, v + rh * 0.97)]).replace(/ /g, 'L')}Z`;
      ((i + j) % 5 === 0 ? b : a).push(q);
    }
    for (let j = 0; j < rows; j++) for (let k = 1; k < 5; k++) { const v = 0.03 + j * rh + (rh * k) / 5; bb.push(mvLine(P, m, v, 0.5 - mid / 2, v), mvLine(P, 0.5 + mid / 2, v, 1 - m, v)); }
    return `${mvShadow(P)}<path d="${a.join('')}" fill="#0E3A5F"/><path d="${b.join('')}" fill="#124B78"/><path class="mv-in" d="${bb.join('')}" stroke="#8FC6E6" stroke-opacity=".5" stroke-width=".6"/>`;
  },
  ribbon() {
    const P = mvP(452, 213), d = [];
    for (const u of [0.006, 0.5, 0.994]) d.push(mvLine(P, u, 0.02, u, 0.98));
    return `<path d="${d.join('')}" stroke="#C4702B" stroke-width="3.2" stroke-linecap="round"/><path d="${mvLine(P, 0.5, 0.98, 0.5, 1.08)}${mvLine(P, 0.006, 0.98, 0.006, 1.06)}${mvLine(P, 0.994, 0.98, 0.994, 1.06)}" stroke="#E39A5A" stroke-width="3.2" stroke-linecap="round"/>`;
  },
  cfix() {
    const P = mvP(452, 213), out = [];
    for (const u of [0.2, 0.76]) for (const j of [1, 3, 5]) { const v = 0.03 + (0.94 / 6) * j; out.push(mvQuad(P, u, v - 0.035, u + 0.075, v + 0.035, 'fill="#FFE27A" stroke="#C99A12" stroke-width=".7"')); }
    return out.join('');
  },
  eva2() { return mvFilm(mvP(576, 210)); },
  rglass() {
    const P = mvP(690, 207), g = [];
    for (let i = 1; i < 12; i++) g.push(mvLine(P, i / 12, 0.02, i / 12, 0.98));
    for (let j = 1; j < 6; j++) g.push(mvLine(P, 0.02, j / 6, 0.98, j / 6));
    return `${mvShadow(P)}${mvSlab(P, 0.55, 'url(#mv-g)', '#E9F8FE', '#5DB9DC', '#6CC0E0')}<path d="${g.join('')}" stroke="#fff" stroke-width="2"/>`;
  },
  jb() {
    const P = mvP(838, 204), one = (u) => { const f = (a, b, c, d, n, fill) => `<polygon points="${mvPts([P(a, b, n), P(c, b, n), P(c, d, n), P(a, d, n)])}" fill="${fill}"/>`;
      return `<polygon points="${mvPts([P(u, 0.6), P(u + 0.13, 0.6), P(u + 0.13, 0.6, 1), P(u, 0.6, 1)])}" fill="#4A6273"/><polygon points="${mvPts([P(u + 0.13, 0.4), P(u + 0.13, 0.6), P(u + 0.13, 0.6, 1), P(u + 0.13, 0.4, 1)])}" fill="#0A1C28"/>${f(u, 0.4, u + 0.13, 0.6, 0, '#1D3442')}${f(u + 0.03, 0.45, u + 0.1, 0.55, 0, '#2F4B5C')}`; };
    const c1 = P(0.13, 0.42), c2 = P(0.93, 0.42);
    return `${mvQuad(P, 0, 0, 1, 1, 'fill="#fff" fill-opacity=".35" stroke="#8FB4C6" stroke-width="1" stroke-dasharray="4 4"')}
      <path d="M${c1[0]},${c1[1]}c-6,26 -22,30 -8,56" fill="none" stroke="#1D3442" stroke-width="2.6" stroke-linecap="round"/><path d="M${c2[0]},${c2[1]}c6,26 -14,30 4,54" fill="none" stroke="#1D3442" stroke-width="2.6" stroke-linecap="round"/>
      ${one(0.1)}${one(0.435)}${one(0.77)}`;
  },
  label() {
    const P = mvP(838, 204), l = [];
    for (let i = 0; i < 4; i++) l.push(mvLine(P, 0.36, 0.235 - i * 0.035, 0.36 + [0.22, 0.17, 0.2, 0.12][i], 0.235 - i * 0.035));
    const bars = [0, 1, 2.4, 3, 4.4, 5].map((k) => mvLine(P, 0.61 + k * 0.012, 0.11, 0.61 + k * 0.012, 0.24)).join('');
    return `${mvQuad(P, 0.33, 0.08, 0.71, 0.29, 'fill="#fff" stroke="#6F8B9A" stroke-width="1"')}<path d="${l.join('')}" stroke="#6F8B9A" stroke-width="1.4"/><path d="${bars}" stroke="#0A2A3C" stroke-width="1.3"/>`;
  },
  rfid() {
    const P = mvP(838, 204);
    return `${mvQuad(P, 0.7, 0.73, 0.93, 0.9, 'fill="#E4F7E8" stroke="#1E8E4A" stroke-width="1"')}${mvQuad(P, 0.735, 0.76, 0.895, 0.87, 'fill="none" stroke="#1E8E4A" stroke-width="1.1"')}${mvQuad(P, 0.795, 0.79, 0.84, 0.84, 'fill="#1E8E4A"')}`;
  },
  box() {
    const P = (u, v, n = 0) => [1126 + u * 158 + n * 86, 186 + u * 46 - v * 116 - n * 26];
    const f = (pts, fill) => `<polygon points="${mvPts(pts)}" fill="${fill}"/>`;
    return `${f([P(0, 1), P(1, 1), P(1, 1, 1), P(0, 1, 1)], '#EBCFA2')}${f([P(1, 0), P(1, 1), P(1, 1, 1), P(1, 0, 1)], '#B78C56')}${f([P(0, 0), P(1, 0), P(1, 1), P(0, 1)], '#D6B07A')}
      ${f([P(0, 1, 0.42), P(1, 1, 0.42), P(1, 1, 0.58), P(0, 1, 0.58)], '#F6E6C8')}${f([P(1, 0.72, 0.42), P(1, 1, 0.42), P(1, 1, 0.58), P(1, 0.72, 0.58)], '#D9BC8C')}
      ${f([P(0.1, 0.3), P(0.42, 0.3), P(0.42, 0.66), P(0.1, 0.66)], '#F9F1E2')}
      <path d="M${P(0.72, 0.26).join(',')}L${P(0.72, 0.62).join(',')}M${P(0.68, 0.52).join(',')}L${P(0.72, 0.64).join(',')}L${P(0.76, 0.5).join(',')}M${P(0.86, 0.24).join(',')}L${P(0.86, 0.6).join(',')}M${P(0.82, 0.5).join(',')}L${P(0.86, 0.62).join(',')}L${P(0.9, 0.48).join(',')}" fill="none" stroke="#7A5630" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
  pallet() {
    const P = (u, v, n = 0) => [1112 + u * 186 + n * 96, 210 + u * 54 - v * 24 - n * 30];
    const f = (pts, fill) => `<polygon points="${mvPts(pts)}" fill="${fill}"/>`, out = [];
    out.push(`<polygon points="${mvPts([P(0, 0), P(1, 0), [P(1, 0)[0] + 100, P(1, 0)[1] - 26], [P(0, 0)[0] + 100, P(0, 0)[1] - 30]])}" fill="#0077B3" fill-opacity=".10"/>`);
    for (const u of [0, 0.44, 0.88]) out.push(f([P(u, 0), P(u + 0.12, 0), P(u + 0.12, 0.72), P(u, 0.72)], '#8F5F31'), f([P(u + 0.12, 0), P(u + 0.12, 0.72), P(u + 0.12, 0.72, 0.16), P(u + 0.12, 0, 0.16)], '#6F4822'));
    for (const n of [0.42, 0.84]) out.push(f([P(1, 0, n), P(1, 0.72, n), P(1, 0.72, n + 0.16), P(1, 0, n + 0.16)], '#6F4822'));
    out.push(f([P(0, 0.72), P(1, 0.72), P(1, 1), P(0, 1)], '#B67F45'), f([P(1, 0.72), P(1, 1), P(1, 1, 1), P(1, 0.72, 1)], '#8F5F31'), f([P(0, 1), P(1, 1), P(1, 1, 1), P(0, 1, 1)], '#CF9A5E'));
    return out.join('');
  },
  cap() {
    const one = (x, y) => `<path d="M${x},${y}l30,9 0,-10 -20,-6 0,-26 -10,-3z" fill="#2F5166"/><path d="M${x},${y - 36}l10,3 9,-3 -10,-3zM${x + 10},${y - 7}l20,6 9,-3 -20,-6z" fill="#5C8199"/><path d="M${x + 30},${y + 9}l9,-3 0,-10 -9,3z" fill="#1D3442"/><path d="M${x + 10},${y - 33}l9,-3 0,26 -9,3z" fill="#1D3442"/>`;
    return `${one(1032, 238)}${one(1056, 206)}`;
  },
};
function mvFilm(P) {   // encapsulant: a milky sheet whose lower far corner lifts
  const a = P(0, 0), b = P(0.8, 0), c = P(1, 0.17), d = P(1, 1), e = P(0, 1), k = P(0.84, 0.15);
  return `${mvShadow(P)}<path d="M${a}L${b}Q${P(0.9, 0.02)} ${c}L${d}L${e}Z" fill="#fff" fill-opacity=".62" stroke="#9CC7DA" stroke-width="1"/><path d="M${b}Q${P(0.88, 0.07)} ${k}Q${P(0.95, 0.18)} ${c}Q${P(0.94, 0.05)} ${b}Z" fill="#D5EDF7" stroke="#9CC7DA" stroke-width=".8"/>`;
}
// leader lines: from each label's left edge (sevenths of the width) to its part
const MV_LEAD = {
  frame: [0.5, 0, 'V24L36,46', 36, 58], glass: [200.5, 0, 'V24L240,48', 240, 62], eva: [400.5, 0, 'V24L416,40V62', 416, 74], cell: [600.5, 0, 'V24L574,62', 574, 86], jb: [800.5, 0, 'V24L862,70V116', 862, 125], rfid: [1000.5, 0, 'V26L966,90', 962, 95], box: [1200.5, 0, 'V24L1236,60V80', 1236, 86],
  seal: [0.5, MV_H, 'V280H214', 240, 252], ribbon: [400.5, MV_H, 'V268L446,222', 453, 212], cfix: [600.5, MV_H, 'V268L574,236', 571, 230], label: [800.5, MV_H, 'V268L900,214', 906, 210], cap: [1000.5, MV_H, 'V262L1036,244', 1040, 236], pallet: [1200.5, MV_H, 'V268L1216,250V238', 1216, 232],
};
function mvSvg() {
  // far parts first, so nearer sheets cover them
  const g = (k, id = k) => `<g class="mv-p" data-k="${id}">${MV_ART[k]()}</g>`;
  const lead = Object.entries(MV_LEAD).map(([k, [x, y, d, cx, cy]]) => `<g class="mv-l" data-k="${k}"><path d="M${x},${y}${d}L${cx},${cy}"/><circle cx="${cx}" cy="${cy}" r="3.5"/></g>`).join('');
  return `<svg class="mv-svg" viewBox="0 0 ${MV_W} ${MV_H}" aria-hidden="true"><defs><linearGradient id="mv-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D9F3FD" stop-opacity=".82"/><stop offset="1" stop-color="#7CCBEA" stop-opacity=".62"/></linearGradient></defs>
    ${g('pallet')}${g('box')}${g('cap')}<g class="mv-p" data-k="jb">${MV_ART.jb()}</g>${g('label')}${g('rfid')}${g('rglass', 'glass')}${g('eva2', 'eva')}<g class="mv-p" data-k="cell">${MV_ART.cell()}</g>${g('ribbon')}${g('cfix')}${g('eva1', 'eva')}${g('glass')}${g('seal')}${g('frame')}${lead}</svg>`;
}
// the words of the status band above the drawing, so the two read as one
const MV_ST = { new: 'waiting to start', test: 'in testing', done: 'with tests complete', approved: 'approved', conditional: 'approved with conditions', rejected: 'rejected', hold: 'on hold' };
const mvWords = (rs) => statusLine(rs).map(([s, v]) => `${v} ${MV_ST[s]}`).join(', ');
const mvLate = (n, o) => (!o ? '' : `, <em>${o === n && n > 1 ? 'all' : o === n ? '' : o} past plan</em>`.replace('<em> ', '<em>'));
function mvLabel(k, RS) {
  const rs = RS.filter((r) => r.key === k), n = rs.length, t = rs.filter(active).length, o = rs.filter(late).length;
  const txt = !n ? 'No evaluation here' : t ? `${t} in testing${mvLate(t, o)}` : mvWords(rs);
  return `<button type="button" class="ml${n ? '' : ' none'}" data-go="key:${k}" data-find="mat:${k}" data-k="${k}"${n ? '' : ' disabled'} aria-label="${esc(`${MATRIX[k].label}: ${n ? `${n} evaluation${n === 1 ? '' : 's'}, ${mvWords(rs)}${o ? `, ${o} past plan` : ''}` : 'no evaluation in this period'}`)}"><b>${n}</b><span class="ml-t">${esc(MATRIX[k].label)}</span>${miniBar(rs)}<small>${txt}</small></button>`;
}
function renderModule(RS) {
  const el = $('#ov-mats'); if (!el) return;
  const other = Object.keys(MATRIX).filter((k) => !MV_TOP.includes(k) && !MV_LOW.includes(k) && RS.some((r) => r.key === k));
  const seen = Object.keys(SEG_ST).filter((s) => RS.some((r) => r.st === s));
  const key = `<div class="ml-key"><span>${seen.map((s) => `<i style="background:${SEG_ST[s][1]}"></i>${MV_ST[s].replace('with tests', 'tests').replace(/^./, (c) => c.toUpperCase())}`).join('</span><span>')}</span>${other.map((k) => `<button type="button" class="linkbtn" data-go="key:${k}" data-find="mat:${k}">${RS.filter((r) => r.key === k).length} ${esc(MATRIX[k].label.toLowerCase())}</button>`).join('')}</div>`;
  el.innerHTML = `<div class="ml-row top">${MV_TOP.map((k) => mvLabel(k, RS)).join('')}</div>${mvSvg()}<div class="ml-row low">${MV_LOW.map((k) => (k ? mvLabel(k, RS) : key)).join('')}</div>`;
}
// pointing at a label (or tabbing to it) lights its part and dims the rest; pointing at a part lights its label
function mvLight(k) {
  const el = $('#ov-mats'); if (!el) return; el.classList.toggle('lit', !!k);
  el.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x.dataset.k === k));
}
for (const [on, off] of [['mouseover', 'mouseout'], ['focusin', 'focusout']]) {
  document.addEventListener(on, (e) => { const b = e.target.closest && e.target.closest('#ov-mats [data-k]'); if (b) mvLight(b.dataset.k); });
  document.addEventListener(off, (e) => { if (e.target.closest && e.target.closest('#ov-mats [data-k]')) mvLight(''); });
}
document.addEventListener('click', (e) => { const p = e.target.closest && e.target.closest('#ov-mats .mv-p'); if (!p) return; const b = document.querySelector(`#ov-mats .ml[data-k="${p.dataset.k}"]`); if (b && !b.disabled) b.click(); });
