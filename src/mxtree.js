// ===================== Qualification matrix as a tree =====================
// All items: the plan at the root, BOM materials on one side, labels, packing and design changes on the other.
// Choosing an item grows its tree: the item at the root, its tests grouped by kind, each test a leaf with its samples,
// days and nearest IEC reference. "Sheet" keeps the table laid out as PLAN-01 has it.
const LS_MX = 'nmeTracker.mxMode.v1';
S.mxk = 'ALL';
S.mxMode = (() => { try { return localStorage.getItem(LS_MX) === 'sheet' ? 'sheet' : 'tree'; } catch { return 'tree'; } })();
const MXT = { pop: true, ro: null, raf: 0 };
const MXC = {   // kinds of test: label, colour
  insp: ['Inspection', '#6B7F8C'],
  clim: ['Climatic & ageing', '#0A84C6'],
  seq: ['Combined sequences', '#7C5CD6'],
  mech: ['Mechanical & transport', '#B86E00'],
  elec: ['Electrical & safety', '#0E8F63'],
  mat: ['Material properties', '#C2508A'],
};
function mxKind(n) {
  const s = n.toLowerCase();
  if (/sequence|^dh \d+ \+|\+ (cml|pid|hail)/.test(s)) return 'seq';
  if (/^visual|^dimensional/.test(s)) return 'insp';
  if (/wet leakage|insulation|reverse current|bypass|hot ?spot|^pid|letid/.test(s)) return 'elec';
  if (/^(tc|dh|hf|uv|pct|outdoor)/.test(s)) return 'clim';
  if (/^(cmlt|smlt|hail|pallet|mechanical)/.test(s)) return 'mech';
  if (/gel content|peel/.test(s)) return 'mat';
  return 'insp';
}
// Each test with its own samples and days; a merged cell in the sheet (null) shares the test above it.
function mxTests(k) {
  let sOwn = null, dOwn = null;
  return MATRIX[k].t.map((t, i) => {
    if (t[1] != null || !sOwn) sOwn = { i, n: t[0], v: t[1] };
    if (t[2] != null || !dOwn) dOwn = { i, n: t[0], v: t[2] };
    return { i, n: t[0], kind: mxKind(t[0]), s: sOwn.v, sWith: sOwn.i !== i ? sOwn.n : '', d: dOwn.v, dWith: dOwn.i !== i ? dOwn.n : '', basis: basis(t[0]) };
  });
}
const mxCount = (ts) => Object.keys(MXC).map((c) => [c, ts.filter((t) => t.kind === c).length]).filter(([, v]) => v);
const mxBar = (ts) => `<span class="mm-bar" aria-hidden="true">${mxCount(ts).map(([c, v]) => `<i style="flex:${v};background:${MXC[c][1]}"></i>`).join('')}</span>`;
function mxRing(ts, size) {
  const r = size / 2 - 7, C = 2 * Math.PI * r, n = ts.length || 1; let off = 0;
  const arcs = mxCount(ts).map(([c, v]) => { const len = (v / n) * C, d = Math.max(0.6, len - 2.2); const a = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${MXC[c][1]}" stroke-width="12" stroke-dasharray="${d.toFixed(2)} ${(C - d).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`; off += len; return a; }).join('');
  return `<svg class="mm-ring" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#E3EDF2" stroke-width="12"/>${arcs}</svg>`;
}
const mxKeys = (g) => Object.keys(MATRIX).filter((k) => k !== 'unk' && (!g || MATRIX[k].g === g));
const mxLegend = () => `<span class="mx-legend" aria-label="Kinds of test">${Object.values(MXC).map(([l, c]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join('')}</span>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function mxNode(k, i, side) {
  const m = MATRIX[k], ts = mxTests(k);
  return `<button type="button" class="mm-node mx-node ${side}" data-mxk="${k}" data-wire="root" data-n="${m.days}" style="--d:${i}" aria-label="${esc(`${m.label}: ${plural(ts.length, 'test')}, ${m.qty}, ${m.days} days for complete qualification. Show its tests.`)}">
    <span class="mm-ic">${matIcon(k)}</span><span class="mm-nt"><b>${esc(m.label)}</b><small>${plural(ts.length, 'test')} · ${esc(m.qty)}</small></span><span class="mx-days"><b>${m.days}</b> d</span>${mxBar(ts)}</button>`;
}
function mxAll() {
  const all = mxKeys().flatMap((k) => mxTests(k));
  let i = 0;
  const col = (groups, side) => groups.map((g) => `<span class="mx-gcap">${esc(MXG[g])}</span>${mxKeys(g).map((k) => mxNode(k, (i++), side)).join('')}`).join('');
  return `<p class="mm-hint">Choose a BOM item or design change to see its tests, samples and days. The number on each item, and the width of its branch, is its complete qualification time in days.</p>
    <div class="mm mm-all mx-all" id="mxm"><svg class="mm-wires" aria-hidden="true"></svg>
    <div class="mm-col mm-l">${col(['bom'], 'l')}</div>
    <div class="mm-root" data-root><div class="mm-disc">${mxRing(all, 168)}<div class="mm-rc"><b>${mxKeys().length}</b><span>items in the plan</span><small>${all.length} tests · ${esc(MX.rev)}</small></div></div></div>
    <div class="mm-col mm-r">${col(['pack', 'design'], 'r')}</div></div>`;
}
function mxLeaf(t, m, gi, i, longest) {
  const c = MXC[t.kind][1];
  const samples = t.sWith ? `<span class="mx-pill sh" title="One sample set for both tests, as merged in the sheet">same sample as ${esc(t.sWith)}</span>` : t.s != null ? `<span class="mx-pill">${plural(t.s, 'sample')}</span>` : '<span class="mx-pill sh">–</span>';
  const days = t.dWith ? `<span class="mx-same">within the ${t.d != null ? `${t.d} d of ` : ''}${esc(t.dWith)}</span>` : t.d != null ? `<span class="mx-dur" aria-hidden="true"><i style="width:${Math.max(3, Math.min(100, (t.d / Math.max(1, m.days)) * 100)).toFixed(1)}%"></i></span><span class="mx-dn"><b>${t.d}</b> d</span>` : '<span class="mx-same">–</span>';
  const crit = !t.dWith && t.d != null && t.d === longest;
  return `<article class="mx-leaf${crit ? ' crit' : ''}" data-wire="sup" data-of="${gi}" style="--c:${c};--d:${Math.min(i, 24)}">
    <div class="mx-lm"><b>${esc(t.n)}</b><span>${esc(t.basis)}</span></div>
    <div class="mx-lq">${samples}</div>
    <div class="mx-ld">${days}${crit ? `<span class="mx-crit">Longest test</span>` : ''}</div></article>`;
}
function mxTree(k) {
  const m = MATRIX[k], ts = mxTests(k), longest = Math.max(0, ...ts.filter((t) => !t.dWith).map((t) => t.d || 0));
  const groups = Object.keys(MXC).map((c) => [c, ts.filter((t) => t.kind === c)]).filter(([, a]) => a.length);
  const used = R.filter((r) => r.key === k && r.src !== 'lab').length, lab = R.filter((r) => r.key === k && r.src === 'lab').length;
  let n = 0;
  return `<div class="mm-crumb"><button type="button" class="mm-back" data-mxk="ALL"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>All items</button><span class="mm-here">${matIcon(k)}${esc(m.label)}</span><span class="mm-cnt">${esc(MXG[m.g])} · sheet row “${esc(m.row)}”</span></div>
    <div class="mm mm-tree mx-tree${ts.length > 8 ? ' tall' : ''}" id="mxm"><svg class="mm-wires" aria-hidden="true"></svg>
    <div class="mm-root mx-root" data-root data-find="mx:${k}"><div class="mm-disc">${mxRing(ts, 150)}<div class="mm-rc"><span class="mm-ric">${matIcon(k)}</span><b>${m.days}</b><span>days to qualify</span></div></div>
      <dl class="mx-facts"><div><dt>Material to arrange</dt><dd>${esc(m.qty)}</dd></div><div><dt>Tests</dt><dd>${ts.length}</dd></div><div><dt>Test samples</dt><dd>${mxSamples(k)}</dd></div>${used || lab ? `<div><dt>Evaluations so far</dt><dd>${[used ? `${used} GRN` : '', lab ? `${lab} lab` : ''].filter(Boolean).join(' · ')}</dd></div>` : ''}</dl></div>
    <div class="mm-branches">${groups.map(([c, a], gi) => `<div class="mm-br">
      <div class="mm-sup mx-sup" data-wire="root" data-sup="${gi}" style="--c:${MXC[c][1]};--d:${gi}"><b>${esc(MXC[c][0])}</b><span>${plural(a.length, 'test')}${a.some((t) => !t.dWith && t.d === longest) ? ' · includes the longest' : ''}</span></div>
      <div class="mm-leaves">${a.map((t) => mxLeaf(t, m, gi, n++, longest)).join('')}</div></div>`).join('')}</div></div>`;
}
function renderMxTree() {
  const host = $('#mx-tree'); if (!host) return;
  const k = S.mxk !== 'ALL' && MATRIX[S.mxk] ? S.mxk : 'ALL';
  host.innerHTML = k === 'ALL' ? mxAll() : mxTree(k);
  const mm = $('#mxm'); if (mm && MXT.pop) { mm.classList.add('pop'); setTimeout(() => mm.classList.remove('pop'), 2400); }
  MXT.pop = false;
  if (MXT.ro) MXT.ro.disconnect();
  if (mm && typeof ResizeObserver === 'function') { MXT.ro = new ResizeObserver(() => { cancelAnimationFrame(MXT.raf); MXT.raf = requestAnimationFrame(() => mmWire(mm)); }); MXT.ro.observe(mm); }
  requestAnimationFrame(() => mm && mmWire(mm));
}
function mxModeSet(mode, quiet) {   // quiet: a re-render, not a switch, so no pop-in animation
  S.mxMode = mode === 'sheet' ? 'sheet' : 'tree';
  try { localStorage.setItem(LS_MX, S.mxMode); } catch {}
  $('#mx-tree').hidden = S.mxMode !== 'tree'; $('#mx-sheet').hidden = S.mxMode !== 'sheet'; $('#mx-legend').hidden = S.mxMode !== 'tree';
  document.querySelectorAll('#mx-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mxmode === S.mxMode)));
  if (S.mxMode === 'tree') { if (!quiet) MXT.pop = true; renderMxTree(); }
}
document.addEventListener('click', (e) => {
  const mb = e.target.closest('#mx-mode button[data-mxmode]'); if (mb) return mxModeSet(mb.dataset.mxmode);
  const b = e.target.closest('#mx-tree button[data-mxk]'); if (!b) return;
  S.mxk = b.dataset.mxk; MXT.pop = true; renderMxTree();
  const top = $('#v-mx .section-title');   // back to the top of the plan, clear of the sticky bars
  if (top) { const tb = $('.topbar').offsetHeight + (getComputedStyle($('.views')).position === 'sticky' ? $('.views').offsetHeight : 0), y = top.getBoundingClientRect().top + window.scrollY - tb - 8; if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y), behavior: 'auto' }); }
  requestAnimationFrame(() => { const f = $(S.mxk === 'ALL' ? `#mx-tree button[data-mxk="${CSS.escape(b.dataset.mxk === 'ALL' ? (MXT.last || '') : '')}"]` : '#mx-tree .mm-back'); if (f) f.focus({ preventScroll: true }); });
  if (S.mxk !== 'ALL') MXT.last = S.mxk;
});
