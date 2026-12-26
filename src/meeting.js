// ===================== Meeting mode: the Wednesday review with the Purchase team =====================
// A card in NME Evaluations opens a full-screen review, vendor by vendor: where each evaluation stands, what moved
// since the last review, the test outcomes, and what Purchase can act on. Each review is kept in shared storage
// (meetings/<date>): a snapshot of every evaluation's progress, so the next review can say exactly what moved, and the
// actions agreed per vendor, shown again the week after. The register and its layout are not changed by any of this.
var MT_READY = false;
const MT = { open: false, vk: null, filter: 'all', q: '', last: null };
const MT_WED = 3;
const mtDow = (s) => parse(s).getDay();
const mtNext = () => { const t = today(), add = (MT_WED - mtDow(t) + 7) % 7; return addDays(t, add); };   // today if Wednesday
const mtDocs = () => STORE.all('meetings').filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d._id || '')).sort((a, b) => a._id.localeCompare(b._id));
const mtToday = () => mtDocs().find((d) => d._id === today()) || null;
const mtBase = (ref = today()) => mtDocs().filter((d) => d._id < ref).pop() || null;   // the last review before ref
const mtSince = (ref = today()) => { const b = mtBase(ref); return b ? b._id : addDays(ref, -7); };
const mtWd = (s) => parse(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const mtWdY = (s) => parse(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
// one evaluation's state, as kept in a review's snapshot: [step, tests done, tests, passed, failed, reports, status]
function mtState(r) { const g = progOf(r), c = tcount(r); return [g.cur, c.fin, c.n, c.pass, c.fail, c.rep, r.st]; }
function mtSnap() { const o = {}; R.forEach((r) => { o[r.id] = mtState(r); }); return o; }
// What moved since the last review: from its snapshot when there is one, else from the dated events of the last 7 days.
function mtMoves(r, base, since) {
  const out = [], now = mtState(r), b = base && base.snap ? base.snap[r.id] : null;
  if (b) {
    if (now[0] > b[0]) out.push(now[0] > 7 ? 'all seven steps done' : `moved to “${PSTEPS[now[0] - 1][0]}”${now[0] - b[0] > 1 ? ` (${now[0] - b[0]} steps)` : ''}`);
    if (now[3] > b[3]) out.push(`${now[3] - b[3]} test${now[3] - b[3] === 1 ? '' : 's'} passed`);
    if (now[4] > b[4]) out.push(`${now[4] - b[4]} test${now[4] - b[4] === 1 ? '' : 's'} failed`);
    const done = now[1] - b[1] - Math.max(0, now[3] - b[3]) - Math.max(0, now[4] - b[4]); if (done > 0) out.push(`${done} more test${done === 1 ? '' : 's'} done`);
    if (now[5] > b[5]) out.push(`${now[5] - b[5]} report${now[5] - b[5] === 1 ? '' : 's'} on file`);
    if (now[6] !== b[6]) out.push(`status ${STATUS[b[6]] ? STATUS[b[6]][0].toLowerCase() : b[6]} → ${STATUS[now[6]][0].toLowerCase()}`);
    return out;
  }
  if (base && base.snap) { if (r.rec && r.rec >= since) out.push(`new: ${r.src === 'lab' ? 'samples at the lab' : 'GRN'} on ${mtWd(r.rec)}`); else if (!r.rec) out.push('new in the register'); return out; }
  const rx = [...(r.rx || []), ...(r.grnRx || [])].filter((x) => x && x.date && x.date >= since);
  if (r.rec && r.rec >= since) out.push(`${r.src === 'lab' ? 'samples reached the lab' : 'GRN received'} ${mtWd(r.rec)}`);
  else if (rx.length) out.push(`GRN ${rx[0].grn || ''} received ${mtWd(rx[0].date)}`.replace('  ', ' '));
  progMan(r).log.filter((x) => x && x.at >= since && +x.upTo > 0).slice(-2).forEach((x) => out.push(`“${PSTEPS[Math.min(7, +x.upTo) - 1][0]}” marked done ${mtWd(x.at)}`));
  if (r.dec && r.dec >= since && CLOSED.has(r.st)) out.push(`${STATUS[r.st][0].toLowerCase()} ${mtWd(r.dec)}`);
  return out;
}
// Where it stands now, in one line
function mtNow(r) {
  const g = progOf(r), c = tcount(r), ts = tests(r), wait = r.rec ? days(r.rec, today()) : 0;
  const res = c.n ? `${c.pass} passed${c.fail ? `, ${c.fail} failed` : ''}${c.done ? `, ${c.done} done` : ''}` : '';
  if (CLOSED.has(r.st)) return `${STATUS[r.st][0]}${res ? ` · ${res}` : ''}`;
  if (r.st === 'hold') return `On hold${res ? ` · ${res}` : ''}`;
  if (g.cur <= 2) return g.cur === 1 ? 'PR to raise' : 'Material not received yet';
  if (g.cur === 3) return `Awaiting IQC release${wait ? ` · ${wait} d since receipt` : ''}`;
  if (g.cur === 4) return `Visual inspection next${wait ? ` · ${wait} d since receipt` : ''}`;
  if (g.cur === 5) { const run = ts.filter((t) => t.res === 'run').map((t) => t.n.replace(/ with 1\.5 × Impp/i, '')); return `Reliability tests · ${c.fin} of ${c.n} done${c.fail ? ` · ${c.fail} failed` : ''}${run.length ? ` · running ${run.slice(0, 3).join(', ')}${run.length > 3 ? ' …' : ''}` : ''}`; }
  if (g.cur === 6) return `Tests done${res ? ` (${res})` : ''} · report being prepared`;
  if (g.cur === 7) return `Reports ready${res ? ` (${res})` : ''} · decision and sharing due`;
  return `All steps done${res ? ` · ${res}` : ''}`;
}
// What Purchase can act on, for a vendor
function mtAsks(rs) {
  const out = [], docs = new Map(), fails = [], await_ = [];
  rs.forEach((r) => {
    if (r.src !== 'lab') r.d.forEach((x, i) => { if (x === '') docs.set(DOCS[i][0], (docs.get(DOCS[i][0]) || 0) + 1); });
    tests(r).filter((t) => t.res === 'fail').forEach((t) => fails.push(`${t.n} (${r.item})`));
    if (!CLOSED.has(r.st) && progOf(r).cur <= 2) await_.push(r.item);
  });
  if (await_.length) out.push(`Material awaited: ${await_.slice(0, 2).join('; ')}${await_.length > 2 ? ` +${await_.length - 2}` : ''}`);
  if (docs.size) out.push(`Supplier documents to chase: ${[...docs.keys()].join(', ')}`);
  if (fails.length) out.push(`Share the failed test${fails.length === 1 ? '' : 's'} with the vendor: ${fails.slice(0, 2).join('; ')}${fails.length > 2 ? ` +${fails.length - 2}` : ''}`);
  const appr = rs.filter((r) => r.st === 'approved' || r.st === 'conditional');
  if (appr.length) out.push(`${appr.length === 1 ? 'Approved' : `${appr.length} approved`}: can go on the approved vendor list${appr.some((r) => r.st === 'conditional') ? ' (one with conditions)' : ''}`);
  return out;
}
// The vendors in the review: open evaluations, and those closed since the last review
function mtVendors(ref = today()) {
  const base = mtBase(ref), since = mtSince(ref), by = new Map();
  R.forEach((r) => {
    const moves = mtMoves(r, base, since);
    if (CLOSED.has(r.st) && !moves.length) return;
    const k = supKey(r.vendor) || '?'; (by.get(k) || by.set(k, []).get(k)).push({ r, moves });
  });
  return [...by.entries()].map(([k, items]) => {
    const names = {}; items.forEach(({ r }) => { const v = String(r.vendor || '').trim(); if (v) names[v] = (names[v] || 0) + 1; });
    const name = k === '?' ? 'Supplier not named' : Object.entries(names).sort((a, b) => b[1] - a[1])[0][0];
    const rs = items.map((x) => x.r), gs = rs.map((r) => progOf(r).cur);
    const moved = items.filter((x) => x.moves.length).length, inTest = rs.filter((r) => r.st === 'test').length;
    const due = rs.filter((r) => mtDue(r)).length, waiting = rs.filter((r) => mtWaiting(r)).length;
    const fails = rs.reduce((a, r) => a + tcount(r).fail, 0), oldest = Math.max(0, ...rs.filter((r, i) => gs[i] <= 4 && r.rec).map((r) => days(r.rec, today())));
    return { k, name, items, moved, inTest, due, waiting, fails, oldest, asks: mtAsks(rs) };
  }).sort((a, b) => (b.moved > 0) - (a.moved > 0) || (b.fails > 0) - (a.fails > 0) || b.due - a.due || b.inTest - a.inTest || b.oldest - a.oldest || a.name.localeCompare(b.name));
}
// the same three groups everywhere: in test, tests done with a decision or report due, and waiting to start
const mtDue = (r) => !CLOSED.has(r.st) && r.st !== 'test' && r.st !== 'hold' && (r.st === 'done' || progOf(r).cur >= 6);
const mtWaiting = (r) => !CLOSED.has(r.st) && r.st !== 'test' && r.st !== 'hold' && !mtDue(r);
const MT_F = { all: 'All vendors', moved: 'Moved since last review', test: 'In test', due: 'Decision due', wait: 'Waiting to start' };
const mtFilt = (v, f) => f === 'all' || (f === 'moved' && v.moved) || (f === 'test' && v.inTest) || (f === 'due' && v.due) || (f === 'wait' && v.waiting);

// ---------- the card in NME Evaluations ----------
function renderMtCard() {
  const host = $('#mt-card'); if (!host) return;
  const next = mtNext(), isWed = next === today(), held = mtToday(), base = mtBase(), vs = mtVendors();
  const moved = vs.reduce((a, v) => a + v.moved, 0), [, m, d] = next.split('-').map(Number);
  host.innerHTML = `<div class="mt-cal${isWed ? ' now' : ''}" aria-hidden="true"><span>${isWed ? 'Today' : 'Wed'}</span><b>${d}</b><small>${MON3[m - 1]}</small></div>
    <div class="mt-cc"><h2>Purchase review <small>${isWed ? `today, ${mtWd(next)}` : `next on ${mtWd(next)}`}</small></h2>
      <p>${vs.length} vendor${vs.length === 1 ? '' : 's'} · ${vs.reduce((a, v) => a + v.inTest, 0)} evaluations in test · ${vs.reduce((a, v) => a + v.due, 0)} with a decision due · <b>${moved}</b> moved ${base ? `since the review on ${mtWd(base._id)}` : 'in the last 7 days'}${held ? ' · review in progress' : ''}</p></div>
    <span class="mt-cb"><button type="button" class="btn btn-ghost" data-mom="open">Minutes (MoM)</button><button type="button" class="btn btn-primary" data-mt="open"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4" stroke-linecap="round"/></svg>Enter meeting mode</button></span>`;
}

// ---------- meeting mode ----------
function mtOpen() {
  MT.open = true; MT.vk = null; MT.last = document.activeElement;
  if (mtNext() === today() && !mtToday()) mtHold(true);
  let el = $('#mt-root'); if (!el) { el = document.createElement('div'); el.id = 'mt-root'; document.body.appendChild(el); }
  document.body.classList.add('mt-on'); renderMt();
  requestAnimationFrame(() => { const f = $('#mt-root .mt-x'); if (f) f.focus(); });
}
function mtClose() {
  MT.open = false; document.body.classList.remove('mt-on'); const el = $('#mt-root'); if (el) el.innerHTML = '';
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  if (MT.last && MT.last.focus) MT.last.focus();
}
async function mtHold(quiet) {   // start today's review: the snapshot the next review compares with
  if (mtToday()) return;
  const res = await STORE.put('meetings', today(), { snap: mtSnap(), notes: {}, at: new Date().toISOString(), by: whoAmI() });
  if (res === 'fail') toast(storeErr()); else if (!quiet) toast(`Review held today, ${mtWd(today())}. Next week’s review will show what moved since now.`);
}
const mtDots = (r) => { const g = progOf(r); return `<span class="mt-dots${g.hold ? ' hold' : ''}" data-tip="${esc(progTip(g))}" aria-label="${esc(progLabel(g))}">${PSTEPS.map((_, i) => `<i class="${i + 1 <= g.up ? 'd' : i + 1 === g.cur ? 'c' : ''}"></i>`).join('')}</span>`; };
function mtTestChips(r) {
  const ts = tests(r); if (!ts.length) return '';
  return `<span class="mt-tc">${ts.map((t) => `<i class="${t.res}" data-tip="${esc(`${t.n}: ${(SEG_RES[t.res] || SEG_RES.plan)[0]}`)}"></i>`).join('')}</span>`;
}
function renderMt() {
  const root = $('#mt-root'); if (!root || !MT.open) return;
  const vs = mtVendors(), base = mtBase(), held = mtToday(), next = mtNext(), isWed = next === today();
  const since = base ? `since the review on ${mtWd(base._id)}` : `in the last 7 days (no earlier review saved)`;
  const head = `<header class="mt-top"><div class="mt-brand">${(document.querySelector('.brand img') || {}).outerHTML || ''}<div><h1>Purchase review</h1><span>${held || isWed ? mtWdY(today()) : `Preview · the review is on ${mtWdY(next)}`} · NME evaluations by vendor · changes ${since}</span></div></div>
    <div class="mt-tools">${!held ? `<button type="button" class="btn btn-ghost" data-mt="hold">${isWed ? 'Save today’s review' : 'Hold the review today'}</button>` : `<span class="mt-held"><i></i>Review saved ${mtWd(held._id)}</span>`}<button type="button" class="btn btn-ghost" data-mom="open">Minutes (MoM)</button>${document.fullscreenEnabled ? '<button type="button" class="btn btn-ghost" data-mt="fs">Full screen</button>' : ''}<button type="button" class="btn btn-primary mt-x" data-mt="close">Exit meeting mode</button></div></header>`;
  if (MT.vk) { const i = vs.findIndex((v) => v.k === MT.vk); if (i >= 0) { root.innerHTML = `<div class="mt-wrap ctm-viz" role="dialog" aria-modal="true" aria-label="Purchase review">${head}${mtVendor(vs, i, base, held)}</div>`; return; } MT.vk = null; }
  const shown = vs.filter((v) => mtFilt(v, MT.filter) && (!MT.q || `${v.name} ${v.items.map((x) => `${x.r.item} ${MATRIX[x.r.key].label}`).join(' ')}`.toLowerCase().includes(MT.q.toLowerCase())));
  const all = vs.flatMap((v) => v.items.map((x) => x.r)), moved = vs.reduce((a, v) => a + v.moved, 0);
  const outcomes = vs.reduce((a, v) => a + v.items.filter((x) => x.moves.some((m) => /passed|failed|approved|rejected|conditional|→ (approved|rejected|conditional)/.test(m))).length, 0);
  const kpis = `<div class="mt-kpis">
      <div><b>${vs.length}</b><span>vendors</span></div><div><b>${all.length}</b><span>evaluations</span></div>
      <div class="hl"><b>${moved}</b><span>moved ${base ? 'since last review' : 'in 7 days'}</span></div><div><b>${outcomes}</b><span>with new outcomes</span></div>
      <div><b>${all.filter((r) => r.st === 'test').length}</b><span>in test</span></div><div><b>${vs.reduce((a, v) => a + v.due, 0)}</b><span>decision or report due</span></div>
      <div><b>${vs.reduce((a, v) => a + v.waiting, 0)}</b><span>waiting to start</span></div></div>`;
  const chips = `<div class="mt-bar"><div class="seg" role="group" aria-label="Show">${Object.entries(MT_F).map(([k, l]) => `<button type="button" data-mtf="${k}" aria-pressed="${MT.filter === k}">${l} <span class="n">${vs.filter((v) => mtFilt(v, k)).length}</span></button>`).join('')}</div><input type="search" id="mt-q" placeholder="Find a vendor or material" value="${esc(MT.q)}" aria-label="Find a vendor or material"></div>`;
  const cards = shown.map((v) => {
    const its = v.items, mv = its.filter((x) => x.moves.length);
    return `<button type="button" class="mt-v${v.moved ? ' moved' : ''}" data-mtv="${esc(v.k)}">
      <span class="mt-vh"><b>${esc(v.name)}</b><span class="mt-vn">${its.length} evaluation${its.length === 1 ? '' : 's'}</span></span>
      <span class="mt-mats">${[...new Set(its.map((x) => x.r.key))].map((k) => `<span class="mt-mat">${matIcon(k)}${esc(MATRIX[k].label)}</span>`).join('')}</span>
      <span class="mt-rows">${its.slice(0, 4).map((x) => `<span class="mt-row">${mtDots(x.r)}<span class="mt-it">${esc(x.r.item)}</span></span>`).join('')}${its.length > 4 ? `<span class="mt-more">+${its.length - 4} more</span>` : ''}</span>
      <span class="mt-mv">${mv.length ? `<b>Moved:</b> ${esc(mv.slice(0, 2).map((x) => `${x.r.item.length > 34 ? x.r.item.slice(0, 33) + '…' : x.r.item} — ${x.moves[0]}`).join('; '))}${mv.length > 2 ? ` +${mv.length - 2}` : ''}` : '<span class="mt-q0">No change since the last review</span>'}</span>
      <span class="mt-foot">${v.inTest ? `<span>${v.inTest} in test</span>` : ''}${v.due ? `<span>${v.due} decision due</span>` : ''}${v.waiting ? `<span>${v.waiting} waiting${v.oldest ? ` · oldest ${v.oldest} d` : ''}</span>` : ''}${v.fails ? `<span class="bad">${v.fails} test${v.fails === 1 ? '' : 's'} failed</span>` : ''}${v.asks.length ? `<span class="ask">${v.asks.length} for Purchase</span>` : ''}</span></button>`;
  }).join('');
  root.innerHTML = `<div class="mt-wrap ctm-viz" role="dialog" aria-modal="true" aria-label="Purchase review">${head}<main class="mt-main">${kpis}${chips}
    ${mtReqPanel(null)}
    <p class="mt-hint">Vendors with movement come first. Open a vendor to go through its evaluations; ← and → step through the vendors, Esc comes back here.</p>
    <div class="mt-grid">${cards || '<p class="mt-q0">No vendor matches.</p>'}</div></main></div>`;
}
function mtVendor(vs, i, base, held) {
  const v = vs[i], prev = vs[i - 1], next = vs[i + 1], note = held && held.notes ? held.notes[v.k] || '' : '', lastNote = base && base.notes ? base.notes[v.k] || '' : '';
  const rows = v.items.map(({ r, moves }) => {
    const c = tcount(r), lab = r.src === 'lab';
    return `<article class="mt-e${moves.length ? ' moved' : ''}">
      <div class="mt-eh"><span class="mt-eic">${matIcon(r.key)}</span><div><button type="button" class="mt-open" data-open="${esc(r.id)}">${esc(r.item)}</button><span>${esc([MATRIX[r.key].label, lab ? r.id : r.grn ? `GRN ${r.grn}` : '', r.rec ? `${lab ? 'at lab' : 'GRN'} ${dIN(r.rec)}` : '', plantOf(r)].filter(Boolean).join(' · '))}</span></div>${chip(r.st)}</div>
      <div class="mt-eg"><div class="mt-k">Progress</div><div>${mtDots(r)}<span class="mt-pl">${esc(progLabel(progOf(r)))}</span></div>
        <div class="mt-k">Now</div><div>${esc(mtNow(r))}</div>
        <div class="mt-k">${base ? 'Since last review' : 'Last 7 days'}</div><div class="${moves.length ? 'mt-up' : 'mt-q0'}">${moves.length ? esc(moves.join(' · ')) : 'No change'}</div>
        ${c.n ? `<div class="mt-k">Outcomes</div><div>${mtTestChips(r)}<span class="mt-res">${[[c.pass, 'passed'], [c.fail, 'failed'], [c.done, 'done'], [c.run, 'running'], [c.plan, 'planned']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ')}</span></div>` : ''}</div></article>`;
  }).join('');
  return `<main class="mt-main mt-vmain">
    <nav class="mt-nav"><button type="button" class="mm-back" data-mt="all"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>All vendors</button>
      <span class="mt-pos">Vendor ${i + 1} of ${vs.length}</span><span class="sp"></span>
      <button type="button" class="btn btn-ghost" data-mtv="${prev ? esc(prev.k) : ''}"${prev ? '' : ' disabled'}>‹ ${prev ? esc(prev.name.length > 26 ? prev.name.slice(0, 25) + '…' : prev.name) : 'First'}</button>
      <button type="button" class="btn btn-ghost" data-mtv="${next ? esc(next.k) : ''}"${next ? '' : ' disabled'}>${next ? esc(next.name.length > 26 ? next.name.slice(0, 25) + '…' : next.name) : 'Last'} ›</button></nav>
    <h2 class="mt-vt">${esc(v.name)} <small>${v.items.length} evaluation${v.items.length === 1 ? '' : 's'}${v.moved ? ` · ${v.moved} moved` : ''}${v.fails ? ` · ${v.fails} test${v.fails === 1 ? '' : 's'} failed` : ''}</small></h2>
    <div class="mt-cols"><div class="mt-es">${rows}</div>
      <aside class="mt-side">${mtReqPanel(v.k)}<section><h3>For Purchase</h3>${v.asks.length ? `<ul>${v.asks.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<p class="mt-q0">Nothing to chase this week.</p>'}</section>
        ${lastNote ? `<section><h3>Agreed on ${mtWd(base._id)}</h3><p class="mt-last">${esc(lastNote)}</p></section>` : ''}
        <section><h3>Actions agreed today</h3>${held ? `<textarea id="mt-note" data-k="${esc(v.k)}" rows="6" maxlength="1200" placeholder="Who does what by when, e.g. Purchase to get the COA from the vendor by Friday">${esc(note)}</textarea><span class="mt-saved" id="mt-saved"></span>` : `<p class="mt-q0">Hold today’s review to note the actions; they are shown again next week.</p><button type="button" class="btn btn-ghost" data-mt="hold">Hold the review today</button>`}</section></aside></div></main>`;
}
// ---------- new evaluation requests raised in the review ----------
// Kept in the review where they were raised (meetings/<date>.requests); open ones come back at every review until
// their status changes, and they go into the minutes.
const MT_PURPOSE = ['Alternate source', 'New vendor', 'Cost reduction', 'Design change', 'Quality improvement', 'Other'];
const MT_RST = { open: 'Open', samples: 'Samples received', added: 'In the register', dropped: 'Dropped' };
const mtReqs = () => mtDocs().flatMap((d) => (d.requests || []).map((q) => ({ ...q, review: d._id })));
// the requests a review deals with: raised at it, or raised earlier and still open
const mtReqsFor = (ref = today()) => mtReqs().filter((q) => q.review === ref || (q.review < ref && (q.status === 'open' || q.status === 'samples')));
async function mtPatch(id, fn) {
  const d = STORE.get('meetings', id); if (!d) return 'fail';
  const { _id, ...rest } = d, next = fn(JSON.parse(JSON.stringify(rest)));
  return STORE.put('meetings', id, { ...next, edited: new Date().toISOString(), editedBy: whoAmI() });
}
function mtReqRow(q, own) {
  const m = MATRIX[q.key] || MATRIX.unk;
  return `<li class="mt-rq"><span class="mt-rqi">${matIcon(q.key || 'unk')}</span><span class="mt-rqt"><b>${esc(q.item)}</b><small>${esc([m.label !== 'Not in matrix' ? m.label : '', q.vendor || 'vendor to be found', q.purpose, q.qty ? `samples: ${q.qty}` : '', q.by ? `by ${q.by}` : '', q.need ? `needed by ${dIN(q.need)}` : '', q.review !== today() ? `raised ${mtWd(q.review)}` : ''].filter(Boolean).join(' · '))}</small>${q.note ? `<small class="mt-rqn">${esc(q.note)}</small>` : ''}</span>
    <select data-mtqst="${esc(q.id)}" data-rv="${q.review}" aria-label="Status of ${esc(q.item)}">${Object.entries(MT_RST).map(([k, l]) => `<option value="${k}"${(q.status || 'open') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>${own ? `<button type="button" class="mt-rqx" data-mtqrm="${esc(q.id)}" title="Remove this request" aria-label="Remove ${esc(q.item)}">×</button>` : ''}</li>`;
}
function mtReqPanel(vk) {
  const qs = mtReqsFor().filter((q) => !vk || supKey(q.vendor) === vk);
  return `<section class="mt-rqs"><div class="mt-rqh"><h3>New evaluation requests <small>${qs.length ? `${qs.length} for this review` : 'none yet'}</small></h3><button type="button" class="btn btn-ghost" data-mtq="new"${vk ? ` data-vk="${esc(vk)}"` : ''}>+ New evaluation request</button></div>${qs.length ? `<ul>${qs.map((q) => mtReqRow(q, q.review === today())).join('')}</ul>` : `<p class="mt-q0">Raised in the meeting? Note it here: it goes into the minutes and comes back at the next review until it is in the register.</p>`}</section>`;
}
function mtReqForm(vk) {
  const v = vk ? mtVendors().find((x) => x.k === vk) : null;
  const opts = Object.entries(MXG).map(([g, gl]) => `<optgroup label="${gl}">${Object.entries(MATRIX).filter(([, m]) => m.g === g).map(([k, m]) => `<option value="${k}">${esc(m.label)}</option>`).join('')}</optgroup>`).join('');
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><form class="bt-modal md" role="dialog" aria-modal="true" aria-labelledby="mtq-t" id="mtq">
    <div class="bt-head"><div class="bt-ttl"><h2 id="mtq-t">New evaluation request</h2><div class="sub">Raised in the review of ${mtWdY(today())} · goes into the minutes</div></div><button type="button" class="rowbtn" data-close>Cancel</button></div>
    <div class="md-scroll"><div class="form">
      <label class="full">Item &amp; specification<input name="qitm" required maxlength="120" placeholder="e.g. Rear glass 2.0 mm, heat-strengthened" autocomplete="off"></label>
      <label>BOM item (matrix row)<select name="qkey"><option value="">Not sure yet</option>${opts}</select></label>
      <label>Vendor<input name="qven" maxlength="80" value="${esc(v ? v.name : '')}" placeholder="Vendor, or leave empty if still to be found"></label>
      <label>Purpose<select name="qpur">${MT_PURPOSE.map((p) => `<option>${p}</option>`).join('')}</select></label>
      <label>Samples to arrange<input name="qqty" maxlength="60" placeholder="As the matrix asks"></label>
      <label>Requested by<input name="qby" maxlength="60" value="Purchase"></label>
      <label>Samples needed by<input name="qneed" type="date"></label>
      <label class="full">Note<input name="qnote" maxlength="200" placeholder="Context, e.g. cost target in ₹/Wp, customer ask, quality issue"></label>
      <p class="full hint" id="mtq-plan"></p>
    </div></div>
    <div class="form-foot"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary">Add the request</button></div></form></div>`;
  document.body.classList.add('md-open');
  const f = $('#mtq'), F = (n) => f.querySelector(`[name="${n}"]`); let manual = false;
  const plan = () => { const k = F('qkey').value, m = MATRIX[k]; F('qqty').placeholder = m ? `Matrix asks for ${m.qty}` : 'As the matrix asks'; $('#mtq-plan').textContent = m ? `NME matrix: ${m.t.length} tests, ${mxSamples(k)} test samples, ${m.days} days once the samples are released.` : 'Pick the BOM item to see its test plan from the NME matrix.'; };
  F('qitm').oninput = () => { if (!manual) { F('qkey').value = recognise(F('qitm').value) || ''; plan(); } };
  F('qkey').onchange = () => { manual = !!F('qkey').value; plan(); };
  plan(); F('qitm').focus();
  $('#modal-root').onclick = (e) => { if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) closeModal(); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const q = { id: `Q${Date.now().toString(36)}`, item: F('qitm').value.trim(), key: F('qkey').value, vendor: F('qven').value.trim(), purpose: F('qpur').value, qty: F('qqty').value.trim() || (MATRIX[F('qkey').value] || {}).qty || '', by: F('qby').value.trim(), need: F('qneed').value, note: F('qnote').value.trim(), status: 'open', at: new Date().toISOString(), who: whoAmI() };
    if (!q.item) return F('qitm').focus();
    if (!mtToday()) await mtHold(true);
    const res = mtToday() ? await mtPatch(today(), (d) => ({ ...d, requests: [...(d.requests || []), q] })) : 'fail';
    closeModal(); toast(res === 'fail' ? storeErr() : `Request added: ${q.item}. It is in today’s minutes.`); renderMt();
  };
}
async function mtSaveNote(k, text) {
  const d = mtToday(); if (!d) return;
  const notes = { ...(d.notes || {}) }; if (text.trim()) notes[k] = text.trim().slice(0, 1200); else delete notes[k];
  const { _id, ...rest } = d;
  const res = await STORE.put('meetings', d._id, { ...rest, notes, edited: new Date().toISOString(), editedBy: whoAmI() });
  const s = $('#mt-saved'); if (s) s.textContent = res === 'fail' ? storeErr() : `Saved ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mt], #mt-root [data-mtv], #mt-root [data-mtf]'); if (!b) return;
  const a = b.dataset.mt;
  if (a === 'open') return mtOpen();
  if (!MT.open) return;
  if (a === 'close') return mtClose();
  if (a === 'hold') return mtHold(false);
  if (a === 'fs') { const el = $('#mt-root .mt-wrap'); if (el && el.requestFullscreen) el.requestFullscreen().catch(() => toast('Full screen isn’t allowed here; use the browser’s own full-screen key (F11).')); return; }
  if (a === 'all') { MT.vk = null; renderMt(); return; }
  if (b.dataset.mtf) { MT.filter = b.dataset.mtf; renderMt(); return; }
  if (b.dataset.mtv !== undefined && b.dataset.mtv !== '') { MT.vk = b.dataset.mtv; renderMt(); const m = $('#mt-root .mt-main'); if (m) m.scrollTop = 0; requestAnimationFrame(() => { const f = $('#mt-root .mt-vt'); if (f) { f.setAttribute('tabindex', '-1'); f.focus({ preventScroll: true }); } }); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('#mt-root [data-mtq], #mt-root [data-mtqrm]'); if (!b) return;
  if (b.dataset.mtq === 'new') return mtReqForm(b.dataset.vk || null);
  if (b.dataset.mtqrm) { const id = b.dataset.mtqrm, res = await mtPatch(today(), (d) => ({ ...d, requests: (d.requests || []).filter((q) => q.id !== id) })); toast(res === 'fail' ? storeErr() : 'Request removed.'); renderMt(); }
});
document.addEventListener('change', async (e) => {
  const t = e.target; if (!t.dataset || !t.dataset.mtqst) return;
  const id = t.dataset.mtqst, res = await mtPatch(t.dataset.rv, (d) => ({ ...d, requests: (d.requests || []).map((q) => (q.id === id ? { ...q, status: t.value, statusAt: today() } : q)) }));
  if (res === 'fail') toast(storeErr());
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'mt-q') { MT.q = e.target.value; const pos = e.target.selectionStart; renderMt(); const q = $('#mt-q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch {} } }
  if (e.target.id === 'mt-note') { const t = e.target; clearTimeout(MT.nt); const s = $('#mt-saved'); if (s) s.textContent = 'Saving…'; MT.nt = setTimeout(() => mtSaveNote(t.dataset.k, t.value), 700); }
});
document.addEventListener('keydown', (e) => {
  if (!MT.open || $('#modal-root .bt-backdrop')) return;
  if (e.target.closest && e.target.closest('textarea, input, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.key === 'Escape') { e.preventDefault(); if (MT.vk) { MT.vk = null; renderMt(); } else mtClose(); return; }
  if (!MT.vk || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
  const vs = mtVendors(), i = vs.findIndex((v) => v.k === MT.vk), j = i + (e.key === 'ArrowRight' ? 1 : -1);
  if (vs[j]) { e.preventDefault(); MT.vk = vs[j].k; renderMt(); }
});
STORE.watch('meetings', () => { renderMtCard(); if (MT.open && !(document.activeElement && document.activeElement.id === 'mt-note')) renderMt(); });
STORE.watch('progress', () => { renderMtCard(); });
MT_READY = true;
renderMtCard();
