// ===================== "About to get": what a production order will record =====================
// Learned from the daily CTM workbook, never from the CTM engine: how far above its nameplate a run was recorded, by module
// type, newer runs weighing more; then whatever of line, cell make and BOM makes proves to help. Every way of predicting is
// tried on the past runs in the order they happened, each time knowing only what was finished before that run began, and the
// one with the smallest miss is used. It is worked out again whenever new days or BOM records come in.
const PD = { key: '', d: null, ym: '', all: false };
const PD_H = 120, PD_MIN = 12;   // a run counts half after 120 days; a way of predicting needs 12 past runs to be judged
function pdRuns() {
  const m = new Map(), last = new Map(); bnRows().forEach((r) => { if (!r.ef) return; const k = `${r.pp}|${r.ff}|${r.lb}`; (m.get(k) || m.set(k, { k, pp: r.pp, ff: r.ff, lb: r.lb, rows: [] }).get(k)).rows.push(r); if (r.lc) last.set(r.pp, r.lc); });
  return [...m.values()].map((p) => {
    p.rows.sort((a, b) => a.d.localeCompare(b.d)); const q = p.rows.reduce((a, r) => a + r.q, 0), w = (f) => p.rows.reduce((a, r) => a + r.q * f(r), 0) / q, L = {}; p.rows.forEach((r) => { L[r.l] = (L[r.l] || 0) + r.q; });
    return { ...p, q, lc: last.get(p.pp) || 0, a: p.rows[0].d, b: p.rows[p.rows.length - 1].d, t0: dcT(p.rows[0].d) / 864e5, t1: dcT(p.rows[p.rows.length - 1].d) / 864e5, l: Object.entries(L).sort((x, y) => y[1] - x[1])[0][0], lines: Object.keys(L).sort(), mk: p.rows[0].mk, cu: p.rows[0].cu, w: w((r) => r.tp), ctm: 1 - dcAgg(p.rows).loss, th: w((r) => r.th), eta: w((r) => r.ef), n: p.rows.length };
  }).sort((a, b) => a.t0 - b.t0 || a.k.localeCompare(b.k));
}
const pdMed = (l) => { const a = l.slice().sort((x, y) => x[0] - y[0]), t = a.reduce((s, x) => s + x[1], 0); let c = 0; for (const [v, w] of a) { c += w; if (c >= t / 2) return v; } return 0; };
const pdQ = (l, q) => { const a = l.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.ceil(q * a.length) - 1)] : 0; };
const pdBom = (part, f) => (p) => { const b = p.bom === undefined ? (p.bom = bomOf(p.pp)) : p.bom; return b ? b[part][f] || '' : ''; };
const PD_G = { l: ['line', (p) => p.l], mk: ['cell make', (p) => ((p.bom === undefined ? (p.bom = bomOf(p.pp)) : p.bom) || { cell: {} }).cell.mk || p.mk || ''], bus: ['bus ribbon make', pdBom('bus', 'mk')], ic: ['INTC make', pdBom('ic', 'mk')], fg: ['front glass make', pdBom('fg', 'mk')], fgt: ['front glass type', pdBom('fg', 'ty')], ef: ['encapsulant make', pdBom('ef', 'mk')], eft: ['encapsulant type', pdBom('ef', 'ty')], bg: ['back glass type', pdBom('bg', 'ty')] };
const PD_M = [['Nameplate and module type', []], ['… and line', ['l']], ['… and cell make', ['mk']], ['… and line and cell make', ['l', 'mk']], ['… and bus ribbon and INTC make', ['bus', 'ic']], ['… and glass make and type', ['fg', 'fgt', 'bg']], ['… and encapsulant make and type', ['ef', 'eft']], ['… and the whole BOM record', ['mk', 'bus', 'ic', 'fg', 'fgt', 'ef', 'eft', 'bg']]];
// Watts expected for a run p, knowing the runs `tr` only
function pdPrior(p, tr, t, by) {
  const same = tr.filter((x) => x.ff === p.ff), u = same.length >= 3 ? same : tr; if (!u.length) return p.lb + BN_W / 2; let off = pdMed(u.map((x) => [x.w - x.lb, Math.min(1, x.q / 3000) * 0.5 ** ((t - x.t1) / PD_H)]));
  for (const g of by) { const f = PD_G[g][1], v = f(p); if (!v) continue; let sw = 0, sr = 0; for (const x of u) if (f(x) === v) { const w = Math.min(1, x.q / 3000); sw += w; sr += w * Math.max(-3, Math.min(3, x.w - x.lb - off)); } off += sr / (sw + 4); }   // few runs move it little
  return p.lb + off;
}
const pdOwn = (rows) => rows.reduce((a, r) => a + r.tp * r.q, 0) / rows.reduce((a, r) => a + r.q, 0);
function pdLearn() {
  const rs = bnRows(), key = `${rs.length}|${rs.length ? rs[rs.length - 1].d : ''}|${rs.reduce((a, r) => a + r.tp, 0).toFixed(1)}|${STORE.all('ppbom').map((d) => d.at).join()}`; if (PD.key === key && PD.d) return PD.d;
  const R0 = pdRuns(), has = (g) => g.every((x) => x === 'l' || x === 'mk' || R0.filter((p) => PD_G[x][1](p)).length >= PD_MIN), M = PD_M.filter(([, g]) => has(g));
  const back = (by) => R0.map((p, i) => { const tr = R0.filter((x) => x.t1 < p.t0); return tr.length < PD_MIN ? null : { p, y: pdPrior(p, tr, p.t0, by) }; }).filter(Boolean).map((x) => ({ ...x, e: x.p.w - x.y }));
  const T = M.map(([n, by]) => { const b = back(by); return { n, by, b, mae: b.length ? b.reduce((a, x) => a + Math.abs(x.e), 0) / b.length : Infinity }; }), plain = T[0];
  const best = T.slice(1).reduce((a, x) => (x.b.length >= PD_MIN && x.mae < a.mae * (a === plain ? 0.95 : 1) ? x : a), plain);   // the simple way stays unless another is 5 % better
  const run = (k) => { const e = []; best.b.forEach(({ p, y }) => { if (p.n <= k) return; e.push([pdOwn(p.rows.slice(k)) - (k * pdOwn(p.rows.slice(0, k)) + y) / (k + 1), p.ff, p.t0]); }); return e; };   // after k days of the run itself
  const cs = {}; R0.forEach((p) => { const c = cs[p.ff] || (cs[p.ff] = [0, 0]); c[0] += (p.th / p.eta) * p.q; c[1] += p.q; }); const cell = Object.fromEntries(Object.entries(cs).map(([k, [a, q]]) => [k, a / q]));
  const eng = best.b.map(({ p }) => p.w - ppEngine(Object.keys(BN_FMT).find((k) => BN_FMT[k].ff === p.ff), { ef: p.eta }, p.lc, bomOf(p.pp)).w), abs = (l) => l.map(Math.abs);
  PD.key = key; return (PD.d = { runs: R0, best, tried: T, cell, last: R0.reduce((a, p) => (p.b > a ? p.b : a), ''), err: { 0: best.b.map((x) => [x.e, x.p.ff, x.p.t0]), 1: run(1), 2: run(2), 3: run(3) }, eng, stat: { n: best.b.length, half: pdQ(abs(best.b.map((x) => x.e)), 0.5), most: pdQ(abs(best.b.map((x) => x.e)), 0.8), ehalf: pdQ(abs(eng), 0.5), emost: pdQ(abs(eng), 0.8) } });
}
// About to get, for one run. days: how many of its own days it may know (0: before the start)
function pdAbout(p, days = 0) {
  const L = pdLearn(), t0 = p.t0 || dcT(today()) / 864e5, tr = L.runs.filter((x) => x.k !== p.k && x.t1 < t0), y0 = pdPrior(p, tr, t0, L.best.by), k = Math.min(days, (p.rows || []).length), y = k ? (k * pdOwn(p.rows.slice(0, k)) + y0) / (k + 1) : y0, A = L.err[Math.min(3, k)].length >= PD_MIN ? L.err[Math.min(3, k)] : L.err[0], B = A.filter((x) => x[2] < t0), C = B.length >= PD_MIN ? B : A, F = C.filter((x) => x[1] === p.ff), E = (F.length >= PD_MIN ? F : C).map((x) => x[0]);   // the range comes from the misses before this run, of the same module type once there are enough
  const cs = (L.cell[p.ff] || 0) * p.eta, u = pdQ(E.map(Math.abs), 0.8), W = y + BN.delta;
  return { w: W, ctm: cs ? W / cs : NaN, u, uc: cs ? u / cs : NaN, days: k, share: (a, b) => (E.length ? E.reduce((s, e) => s + bnIn(W + e, BN.sd, a, b), 0) / E.length : bnIn(W, BN.sd, a, b)) };
}
const pdStart = (p) => ({ ...p, eta: p.rows && p.rows.length ? p.rows[0].ef : p.eta });
// The production orders of a month, and those that haven't started: [{ run, st, before, now, rec, eng, bins }]
function pdList(ym) {
  const L = pdLearn(), out = L.runs.filter((p) => !ym || p.rows.some((r) => r.d.startsWith(ym))).map((p) => {
    const running = p.b >= dcIso(dcT(L.last) - 2 * 864e5) && L.runs.filter((x) => x.l === p.l).every((x) => x.b <= p.b), before = pdAbout(p, 0), now = running ? pdAbout(p, p.n) : before, on = p.rows.map(bnOn), n = p.q, sum = (f) => p.rows.reduce((a, r, i) => a + r.q * f(r, on[i]), 0) / n, fmt = Object.keys(BN_FMT).find((k) => BN_FMT[k].ff === p.ff), bom = bomOf(p.pp), E = p.rows.map((r) => ppEngine(fmt, r, p.lc, bom));
    return { p, st: running ? 'run' : 'done', before, now, rec: { w: sum((r, o) => o.tp), ctm: 1 - dcAgg(on).loss, share: (a, b) => sum((r, o) => bnIn(o.tp, BN.sd, a, b)) }, eng: { w: p.rows.reduce((a, r, i) => a + r.q * E[i].w, 0) / n, ctm: p.rows.reduce((a, r, i) => a + r.q * E[i].ctm, 0) / n, share: (a, b) => p.rows.reduce((s, r, i) => s + r.q * bnIn(E[i].w, BN.sd, a, b), 0) / n } };
  });
  const seen = new Set(L.runs.map((p) => p.pp)); STORE.all('ppbom').forEach((d) => { const b = bomOf(d._id); if (!b || !b.plan || seen.has(d._id) || !b.plan.lb || !b.cell.eta) return; const p = { k: `${d._id}|plan`, pp: d._id, ff: b.plan.ff, lb: b.plan.lb, rows: [], q: b.plan.qty || 0, n: 0, lc: 0, a: b.plan.start, b: '', t0: b.plan.start ? dcT(b.plan.start) / 864e5 : 0, l: b.plan.l, lines: b.plan.l ? [b.plan.l] : [], mk: b.cell.mk, cu: b.plan.cu, eta: b.cell.eta }, fmt = Object.keys(BN_FMT).find((k) => BN_FMT[k].ff === p.ff), e = ppEngine(fmt, { ef: p.eta }, 0, b), now = pdAbout(p, 0); if (ym && p.a && p.a.slice(0, 7) > ym && ym < today().slice(0, 7)) return;
    out.push({ p, st: 'plan', before: now, now, rec: null, eng: { w: e.w, ctm: e.ctm, share: (x, y) => bnIn(e.w, BN.sd, x, y) } }); });
  const o = { plan: 0, run: 1, done: 2 }; return out.sort((x, y) => o[x.st] - o[y.st] || String(y.p.b).localeCompare(String(x.p.b)) || y.p.q - x.p.q);
}
const pdCls = (x) => { const v = [x.now.w, x.eng.w, ...(x.rec ? [x.rec.w] : [])], out = []; for (let c = bnCls(Math.min(...v) - 5); c <= Math.max(...v) + 5; c += BN_W) { const s = [x.rec ? x.rec.share(c, c + BN_W) : null, x.now.share(c, c + BN_W), x.eng.share(c, c + BN_W)]; if (s.some((y) => y > 0.005)) out.push([c, ...s]); } return out; };
const PD_ST = { plan: 'Not started', run: 'On the line', done: 'Finished' };
const pdHow = () => { const L = pdLearn(), s = L.stat; return s.n < PD_MIN ? `Only ${s.n} past runs can be judged so far; ${PD_MIN} are needed.` : `Learned from ${L.runs.length} recorded runs. Tried on the last ${s.n} in the order they happened, knowing only what came before: half landed within ±${s.half.toFixed(1)} W of the record, 8 of 10 within ±${s.most.toFixed(1)} W. The CTM engine alone: half within ±${s.ehalf.toFixed(1)} W, 8 of 10 within ±${s.emost.toFixed(1)} W.`; };
const pdUses = () => { const L = pdLearn(), t = L.tried.length > 1 ? L.tried.slice(1).reduce((a, x) => (x.mae < a.mae ? x : a)) : null, all = L.tried.length === PD_M.length; return L.best.by.length ? `It uses the nameplate, the module type and ${L.best.by.map((g) => PD_G[g][0]).join(', ')}.` : `It uses the nameplate and the module type. ${t ? `Adding ${t.by.map((g) => PD_G[g][0]).join(' and ')} was tried and did not come closer. ` : ''}${all ? '' : 'Makes from the PP BOM record are tried as soon as 12 runs have them.'}`; };
