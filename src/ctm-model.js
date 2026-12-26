// CTM (cell-to-module) power model — a line-by-line port of CTM_Fundamentals_Model.xlsx
// (sheets Inputs, Spectral, Optical, Electrical, Summary; k-factor method after Haedrich et al. 2014).
// With busOpt = 0 the result equals the workbook exactly. busOpt = 1 adds one term the workbook does not have:
// light reflected by the bus ribbons (edge + centre) replaces the rear-grid reflection of the area they cover (k11).
// This is the built-in engine and always stays in the page. An uploaded workbook (src/ctm-book.js, src/engine.js) takes its
// place through CTM.use(); CTM.use(null) brings the built-in one back.
const CTM = (() => {
  // Spectral sheet: wavelength (nm), AM1.5G (W/m²/nm), cell front EQE in air, n of Si.
  const SPEC = [
    [300, 0.005, 0.1, 5], [320, 0.2, 0.35, 5], [340, 0.4, 0.6, 5.3], [360, 0.47, 0.78, 6], [380, 0.63, 0.87, 6.4],
    [400, 1.1, 0.92, 5.57], [450, 1.6, 0.96, 4.67], [500, 1.55, 0.97, 4.29], [550, 1.53, 0.97, 4.08], [600, 1.49, 0.97, 3.94],
    [650, 1.4, 0.97, 3.85], [700, 1.28, 0.96, 3.78], [750, 1.18, 0.96, 3.73], [800, 1.1, 0.95, 3.69], [850, 0.97, 0.94, 3.65],
    [900, 0.8, 0.92, 3.63], [950, 0.35, 0.89, 3.6], [1000, 0.74, 0.83, 3.57], [1050, 0.66, 0.65, 3.56], [1100, 0.35, 0.3, 3.54],
    [1150, 0.1, 0.08, 3.53], [1200, 0.47, 0.02, 3.52],
  ];
  // Current weight per band, as in column F: irradiance × λ × Δλ × EQE (Δλ = half the distance to the neighbours).
  const WT = SPEC.map(([l, b, eqe], i) => {
    const prev = SPEC[Math.max(0, i - 1)][0], next = SPEC[Math.min(SPEC.length - 1, i + 1)][0];
    const dl = i === 0 ? (next - l) / 2 : i === SPEC.length - 1 ? (l - prev) / 2 : (next - prev) / 2;
    return b * l * dl * eqe;
  });
  const WSUM = WT.reduce((a, b) => a + b, 0);

  // Every input of the workbook (sheet Inputs, column C), plus the bus-ribbon optics extension.
  const DEFAULTS = {
    W: 182.2, L: 210, cuts: 2, chamfer: 0, eta: 0.255, bin: 'Pre-cut', cutloss: 0.004, Vmp: 0.625, nARC: 2.05, dARC: 75,
    Rair_meas: null, cf: 0.018, Rf: 0.6, st: 0.004,
    Nw: 18, dw: 0.24, tc: 0.01, rcu: 1.72e-8, rsn: 1.3e-7, Rw: 0.7, gc: 1, gx: 1, Rcx: 0, kcal: 1,
    cols: 6, rows: 22, par: 2, gs: 2, gm: 4, ML: 2382, MW: 1134, lip: 5,
    Tcoa: 0.94, tg: 2, ag: 0.025, ng: 1.52,
    ne: 1.49, uv: 300, eb: 0.002,
    Rg: 0.8, Rb: 0.8, Pg: 0.8, Pb: 0.35, Pc: 0.9, ftrap_ovr: null,
    bwe: 4, bwc: 6, bt: 0.35, Lbm: 1.2, Lbc: 0.3, nct: 6, Rct: 0.5, Ac: 4, Lc: 0.3,
    mm: 0.0015, moff: 0,
    // Extension (not in the workbook): bus ribbon surface. Off by default, so results match the workbook.
    busOpt: 0, busSurf: 'plain', busR: 0.75, busT: 0.05, busVisE: 1, busVisC: 0.5,
  };
  // Bus ribbon surfaces: reflectance R and the share of reflected light trapped in the module (T).
  const BUS_SURF = {
    plain: { label: 'Non-reflective (plain Sn coating)', R: 0.75, T: 0.05 },
    refl: { label: 'Reflective (light-redirecting surface)', R: 0.85, T: 0.7 },
    custom: { label: 'Custom (enter R and trapped share)' },
  };

  // Factor names as on the workbook's Summary sheet.
  const FACTORS = [
    ['k3', 'Front glass reflection', 'Glass refl.', 'opt'],
    ['k4', 'Glass absorption', 'Glass abs.', 'opt'],
    ['k5', 'Glass/encapsulant interface', 'Glass/enc.', 'opt'],
    ['k6', 'Encapsulant absorption', 'Enc. abs.', 'opt'],
    ['k7', 'Wire shading (net of tester)', 'Wire shade', 'opt'],
    ['k8', 'Coupling gain at cell surface', 'Cell coupl.', 'opt'],
    ['k9', 'Coupling gain from fingers', 'Fingers', 'opt'],
    ['k10', 'Coupling gain from wires', 'Wires opt.', 'opt'],
    ['k11', 'Recapture from gaps/border', 'Gaps/border', 'opt'],
    ['k12', 'Cell interconnection resistance', 'Wire R', 'ele'],
    ['k13', 'String/JB/cable resistance', 'Bus/JB R', 'ele'],
    ['k14', 'Mismatch', 'Mismatch', 'ele'],
    ['k15', 'Cutting loss', 'Cutting', 'ele'],
  ];

  const num = (v, d) => (v === '' || v == null || !Number.isFinite(+v) ? d : +v);

  function spectral(p) {
    const nA = p.nARC, G = (1 - nA) / (1 + nA), H = (p.ne - nA) / (p.ne + nA);
    let air = 0, enc = 0, uv = 0;
    SPEC.forEach(([l, , , nSi], i) => {
      const I = (nA - nSi) / (nA + nSi), J = Math.cos((4 * Math.PI * nA * p.dARC) / l);
      const K = (G * G + I * I + 2 * G * I * J) / (1 + G * G * I * I + 2 * G * I * J);
      const Lf = (H * H + I * I + 2 * H * I * J) / (1 + H * H * I * I + 2 * H * I * J);
      air += WT[i] * K * K; enc += WT[i] * Lf * Lf; if (l < p.uv) uv += WT[i];
    });
    air /= WSUM; enc /= WSUM; uv /= WSUM;
    return { Rair: air, Renc: enc, ratio: air ? enc / air : 1, uvLoss: uv };
  }

  // Inputs as numbers: what isn't given or can't be read stays at the default; the two optional ones may be blank.
  function clean(input, D) {
    const p = { ...D };
    for (const k of Object.keys(D)) if (input && input[k] !== undefined) p[k] = input[k];
    for (const [k, d] of Object.entries(D)) if (typeof d === 'number') p[k] = num(p[k], d);
    for (const k of ['Rair_meas', 'ftrap_ovr']) if (k in D) { const v = input && input[k] !== undefined ? input[k] : D === BUILT ? null : D[k]; p[k] = v !== '' && v != null && Number.isFinite(+v) ? +v : null; }
    if (p.busSurf !== 'custom' && BUS_SURF[p.busSurf]) { p.busR = BUS_SURF[p.busSurf].R; p.busT = BUS_SURF[p.busSurf].T; }
    return p;
  }
  const BUILT = { ...DEFAULTS }, BUILT_F = FACTORS.map((f) => [...f]), EXTRA = ['busOpt', 'busSurf', 'busR', 'busT', 'busVisE', 'busVisC'];

  function builtin(input) {
    const p = clean(input, BUILT);
    const sp = spectral(p), k = {}, x = {};

    // Optical sheet
    const Rrear = ((p.ng - 1) / (p.ng + 1)) ** 2, Aglass = 1 - Math.exp((-p.ag * p.tg) / 10);
    const R_AR = 1 - p.Tcoa / ((1 - Aglass) * (1 - Rrear));
    k.k3 = 1 - R_AR; k.k4 = 1 - Aglass; k.k5 = 1 - ((p.ng - p.ne) / (p.ng + p.ne)) ** 2;
    k.k6 = (1 - sp.uvLoss) * (1 - p.eb);
    const Rair = p.Rair_meas != null ? p.Rair_meas : sp.Rair, Renc = Rair * sp.ratio;
    const ftrap = p.ftrap_ovr != null ? p.ftrap_ovr : 1 - 1 / p.ne ** 2;
    const thc = (Math.asin(1 / p.ne) * 180) / Math.PI, fesc = 1 - Math.sin(((thc / 2) * Math.PI) / 180);
    const B21 = 1 - Rair, B22 = (1 - Renc) / (1 - Renc * ftrap * p.Pc);
    k.k8 = B22 / B21;
    k.k9 = 1 + (p.cf * p.Rf * fesc * p.Pc * (1 - Renc)) / ((1 - p.cf) * B22);
    const wcov = (p.Nw * p.dw) / p.W;
    k.k7 = (1 - wcov) / (1 - p.st);
    k.k10 = 1 + (wcov * p.Rw * fesc * p.Pc * (1 - Renc)) / ((1 - wcov) * B22);
    const pieceL = p.L / p.cuts, cellA = p.cols * p.rows * (p.W * pieceL - (p.chamfer * 100) / p.cuts);
    const mH = p.rows * pieceL + (p.rows - p.par) * p.gc + (p.par - 1) * p.gm, mW = p.cols * p.W + (p.cols - 1) * p.gs;
    const gapS = p.cols * p.W * ((p.rows - p.par) * p.gc + (p.par - 1) * p.gm), gapC = (p.cols - 1) * p.gs * mH, modA = p.ML * p.MW;
    const border = Math.max(0, modA - mH * mW - 2 * (p.ML + p.MW) * p.lip);
    let rec = ((gapS + gapC) * p.Rg * p.Pg + border * p.Rb * p.Pb) * ftrap;
    // Extension: bus ribbons seen from the front (edge connectors in the border, centre leads in the centre gap).
    const farLen = (p.par * Math.floor(p.cols / 2) * (p.W + p.gs)) / 1000;
    const busAe = p.bwe * farLen * 1000 * p.busVisE, busAc = p.bwc * p.Lbm * 1000 * p.busVisC;
    const busTerm = p.busOpt ? busAe * p.Pb * (p.busR * p.busT - p.Rb * ftrap) + busAc * p.Pg * (p.busR * p.busT - p.Rg * ftrap) : 0;
    rec += busTerm;
    k.k11 = 1 + (rec * (1 - Renc)) / (cellA * B22);

    // Electrical sheet
    const pieceA = (p.W * p.L) / p.cuts / 100 - p.chamfer / p.cuts, pieceP = pieceA * 0.1 * p.eta, n = p.cols * p.rows, cellSum = n * pieceP;
    const Ipc = pieceP / p.Vmp, Imod = Ipc * p.par;
    const cuA = Math.PI * ((p.dw - 2 * p.tc) / 2) ** 2, coA = Math.PI * (p.dw / 2) ** 2 - cuA;
    const Rwire = 1 / ((cuA * 1e-6) / p.rcu + (coA * 1e-6) / p.rsn), Iw = Ipc / p.Nw;
    const lossOnCell = (p.Nw * 2 * Iw ** 2 * Rwire * (pieceL / 1000)) / 3, lossGap = (p.Nw * Iw ** 2 * Rwire * (p.gc + p.gx)) / 1000, lossJoint = (Ipc ** 2 * p.Rcx) / 1000;
    k.k12 = 1 - (p.kcal * (lossOnCell + lossGap) + lossJoint) / pieceP;
    const rE = p.rcu / (p.bwe * p.bt * 1e-6), rC = p.rcu / (p.bwc * p.bt * 1e-6);
    const lossFar = Ipc ** 2 * rE * farLen, lossCen = Ipc ** 2 * rC * p.Lbm + Imod ** 2 * rC * p.Lbc;
    const lossCt = (Imod ** 2 * p.nct * p.Rct) / 1000, lossCab = (Imod ** 2 * 2 * p.rcu * p.Lc) / (p.Ac * 1e-6);
    k.k13 = 1 - (lossFar + lossCen + lossCt + lossCab) / cellSum;
    k.k14 = 1 - p.mm;
    k.k15 = p.bin === 'Pre-cut' ? 1 - p.cutloss : 1;

    // Summary sheet: each factor's power change is cell sum × (k − 1), as in column E. The factors multiply, so those
    // changes do not add up exactly to module − cell power; the remainder is shown as its own "compounding" step.
    const steps = BUILT_F.map(([id, label, short, kind]) => ({ id, label, short, kind, k: k[id], dW: cellSum * (k[id] - 1) }));
    const ctm = BUILT_F.reduce((a, [id]) => a * k[id], 1), pmod = cellSum * ctm, modEff = pmod / ((modA / 1e6) * 1000);
    const compound = pmod - cellSum - steps.reduce((a, t) => a + t.dW, 0);
    Object.assign(x, { Rair, Renc, ftrap, Rair_model: sp.Rair, uvLoss: sp.uvLoss, cellA, modA, border, pieceP, n, Ipc, Imod, busTerm, busAe, busAc });
    return { p, k, steps, compound, cellSum, ctm, ctmRep: ctm * (1 + p.moff), pmod, modEff, ctmEff: modEff / p.eta, x };
  }

  // ---------- an uploaded workbook in its place ----------
  let on = null;   // { D, run } from BOOK.make, or null for the built-in engine
  function fromBook(input) {
    const p = clean(input, DEFAULTS); let r; try { r = on.run(p); } catch (e) { r = { k: Object.fromEntries(FACTORS.map(([id]) => [id, NaN])), cell: NaN, ctm: NaN, pmod: NaN, eff: NaN, ctmEff: NaN, rep: NaN, error: e.message }; }
    const k = { ...r.k }; let f = 1;
    if (p.busOpt && k.k11) { const d = builtin(p).k.k11 - builtin({ ...p, busOpt: 0 }).k.k11; f = (k.k11 + d) / k.k11; k.k11 += d; }   // the bus ribbon addition of the CTM studies, on the workbook's own k11
    const cellSum = r.cell, ctm = r.ctm * f, pmod = r.pmod * f, steps = FACTORS.map(([id, label, short, kind]) => ({ id, label, short, kind, k: k[id], dW: cellSum * (k[id] - 1) }));
    return { p, k, steps, compound: pmod - cellSum - steps.reduce((a, t) => a + t.dW, 0), cellSum, ctm, ctmRep: r.rep * f, pmod, modEff: r.eff * f, ctmEff: r.ctmEff * f, x: {}, ...(r.error ? { error: r.error } : {}) };
  }
  function use(eng) {
    on = eng || null; const D = on ? { ...on.D, ...Object.fromEntries(EXTRA.map((k) => [k, BUILT[k]])) } : BUILT, was = new Map(BUILT_F.map((f) => [f[0], f]));
    for (const k of Object.keys(DEFAULTS)) delete DEFAULTS[k]; Object.assign(DEFAULTS, D);
    FACTORS.splice(0, FACTORS.length, ...(on ? on.book.out.k.map(([id, label, at]) => { const b = was.get(id); return [id, label, b ? b[2] : id, b ? b[3] : /electr/i.test(on.book.f[at] || '') ? 'ele' : 'opt']; }) : BUILT_F.map((f) => [...f])));
    api.sd = (on && on.book.sd) || MC_SD;
  }
  const run = (input) => (on ? fromBook(input) : builtin(input)), MC_SD = 0.00948;   // SD of physical CTM in the workbook's own Monte Carlo (Summary, Std deviation)
  const api = { DEFAULTS, FACTORS, BUS_SURF, BUILT, run, builtin, use, spectral, sd: MC_SD };
  return api;
})();
