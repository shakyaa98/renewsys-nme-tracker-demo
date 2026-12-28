// ===================== CTM study (inside an evaluation) and Production CTM tracker =====================
// Inlined into tracker.html by the build (server/pages.mjs), inside the page's main block, so it can use
// $, esc, toast, findRec, R, LABR, LAB, MATRIX, USER, closeModal, openRec, fyOf, curFY, dIN, today …

// ---------- shared storage: the Example Solar server, claude.ai's database, or this browser ----------
// One document per study (ctm/<record>), per saved baseline (ctmbase/<name>), per line-month (prodctm/<line>_<month>) …
// put() takes the whole document, merge() a part of one; either way only the fields that changed are sent (src/merge.js).
const STORE = (() => {
  const cols = {}, Q = new Map();   // Q: what is on its way, per document: { ops, run }
  let db = null, mode = 'pending', lastErr = null, readOnly = false, retry = 0;
  const LSK = (c) => `nmeTracker.store.${c}.v1`, HSK = 'nmeTracker.history.v1';
  const col = (c) => (cols[c] ||= { docs: new Map(), subs: new Set(), state: 'loading', started: false, timer: 0 });
  const emit = (c) => col(c).subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  const lsRead = (k) => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
  const lsWrite = (c) => { try { localStorage.setItem(LSK(c), JSON.stringify(Object.fromEntries(col(c).docs))); return true; } catch { return false; } };
  const mine = { hist: null };   // the history of this browser's own changes, when there is no server
  const note = (key, entry) => { mine.hist ||= lsRead(HSK); (mine.hist[key] ||= []).push({ at: new Date().toISOString(), by: whoAmI() || 'You', ...entry }); mine.hist[key] = mine.hist[key].slice(-60); try { localStorage.setItem(HSK, JSON.stringify(mine.hist)); } catch {} };
  const denied = (e) => /read_only|not_approver|not_granted|not_writer|permission|denied|forbidden|bad_request|damaged|too_large|full/i.test(String((e && e.code) || '')) || /not_granted|not_writer|permission|denied/i.test(String((e && e.message) || ''));
  function start(c) {
    const C = col(c); if (C.started || mode === 'pending') return; C.started = true;
    if (mode === 'local') { C.docs = new Map(Object.entries({ ...lsRead(LSK(c)), ...Object.fromEntries(C.docs) })); C.state = 'ready'; return emit(c); }
    C.timer = setTimeout(() => { if (C.state === 'loading') { C.state = 'slow'; emit(c); } }, 10000);
    try {
      db.collection(c).onSnapshot((snap) => {
        clearTimeout(C.timer);
        const m = new Map();
        (snap.docs || []).forEach((d) => { const id = d.id ?? (d.ref && d.ref.id); if (id != null) m.set(String(id), d.data()); });
        for (const [k, q] of Q) if (k.startsWith(`${c}/`)) { const id = k.slice(c.length + 1); m.set(id, MERGE.apply(m.get(id), [...(q.sent || []), ...q.ops]).doc); }   // not saved yet: stays on top of what colleagues saved
        C.docs = m; C.state = 'ready'; emit(c);
      }, (err) => { clearTimeout(C.timer); C.state = 'err'; lastErr = err; emit(c); });
    } catch (e) { C.state = 'err'; lastErr = e; emit(c); }
  }
  const ready = (async () => {
    // the preview keeps things in the browser; asking claude.ai for a database it hasn't got could take a minute
    try { db = window.claude && window.claude.use && !document.body.classList.contains('lab-shell') ? await window.claude.use('db') : null; } catch { db = null; }
    mode = db ? 'db' : 'local';
    Object.keys(cols).forEach((c) => { if (col(c).subs.size) start(c); });
    Object.keys(cols).forEach(emit);
    return mode;
  })();
  const clean = (o) => JSON.parse(JSON.stringify(o));
  // Sends what is waiting for one document, one request at a time. A server that doesn't answer is tried again every
  // 15 seconds; an entry the server refuses is taken back, so the page never shows something that isn't saved.
  async function send(key) {
    const q = Q.get(key), [c, id] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)]; let res = 'ok';
    try {
      while (q.ops.length) {
        q.sent = q.ops; q.ops = []; const d = db.doc(key);
        if (d.patch) { const r = await d.patch(q.sent); if (r && r.clash && r.clash.length) dispatchEvent(new CustomEvent('nme-clash', { detail: { col: c, id, clash: r.clash } })); }
        else await d.set(col(c).docs.get(id));
        q.sent = null;
      }
      Q.delete(key); if (db.refresh) db.refresh(c);
    } catch (e) {
      res = 'fail'; lastErr = e; if (/read_only|not_granted|not_writer/i.test(String((e && e.code) || ''))) readOnly = true;
      if (denied(e)) { Q.delete(key); if (db.refresh) db.refresh(c); }
      else { q.ops = [...(q.sent || []), ...q.ops]; q.sent = null; q.run = null; if (!retry) retry = setTimeout(() => { retry = 0; for (const [k, x] of Q) if (!x.run && x.ops.length) x.run = send(k).then((r) => { if (r === 'ok' && !Q.size) dispatchEvent(new Event('nme-resent')); return r; }); }, 15000); }
    }
    emit(c); return res;
  }
  // base: the copy an editor started from. Only what the person changed since then goes out, on top of colleagues' changes.
  async function save(c, id, make, base) {
    const C = col(c), was = C.docs.get(id), want = clean(make(was)), ops = MERGE.diff(base === undefined ? was : base, want), next = base === undefined ? want : MERGE.apply(was, ops).doc;
    C.docs.set(id, next); emit(c);
    if (mode === 'pending') await ready;
    if (!C.started && mode === 'local') start(c);
    if (mode === 'local') { C.docs.set(id, next); const done = MERGE.apply(was, ops).done; if (done.length) note(`${c}/${id}`, { ops: done }); const ok = lsWrite(c); if (!ok) lastErr = { message: 'This browser blocked local storage' }; return ok ? 'local' : 'fail'; }
    if (!ops.length && was) return 'ok';
    const key = `${c}/${id}`, q = Q.get(key) || Q.set(key, { ops: [], sent: null, run: null }).get(key); q.ops.push(...ops); emit(c);
    if (q.sent) { await q.run; return Q.has(key) ? 'fail' : 'ok'; }
    return (q.run = send(key));
  }
  async function del(c, id) {
    const C = col(c), was = C.docs.get(id); C.docs.delete(id); emit(c);
    if (mode === 'pending') await ready;
    if (mode === 'local') { note(`${c}/${id}`, { del: 1 }); return lsWrite(c) ? 'local' : 'fail'; }
    try { await db.doc(`${c}/${id}`).delete(); return 'ok'; }
    catch (e) { lastErr = e; if (was && !C.docs.has(id)) { C.docs.set(id, was); emit(c); } if (denied(e)) readOnly = /read_only/.test(String(e.code)); return 'fail'; }
  }
  addEventListener('beforeunload', (e) => { if (Q.size) { e.preventDefault(); e.returnValue = ''; } });
  return {
    ready, del,
    put: (c, id, data, base) => save(c, id, () => data, base),
    merge: (c, id, part) => save(c, id, (was) => MERGE.merge(was, part)),
    // one field put back to an earlier entry, from the history
    setAt: (c, id, p, v) => save(c, id, (was) => MERGE.apply(was, [v === undefined ? { p, x: 1, w: MERGE.get(was, p) } : { p, v, w: MERGE.get(was, p) }]).doc),
    async history(c, id) { await ready; if (mode === 'local') { mine.hist ||= lsRead(HSK); return (mine.hist[`${c}/${id}`] || []).slice().reverse(); } const d = db.doc(`${c}/${id}`); return d.history ? d.history() : []; },
    async rights() { await ready; return mode === 'db' && db.rights ? db.rights() : null; },
    watch(c, fn) { col(c).subs.add(fn); start(c); },
    get: (c, id) => col(c).docs.get(id),
    all: (c) => [...col(c).docs.entries()].map(([id, d]) => ({ ...d, _id: id })),
    state: (c) => (mode === 'pending' ? 'loading' : col(c).state),
    busy: (c) => [...Q.keys()].some((k) => k.startsWith(`${c}/`)),
    get waiting() { return Q.size; },
    get mode() { return mode; }, get readOnly() { return readOnly; }, get lastErr() { return lastErr; },
    where() {
      if (mode === 'db') return 'Saved for everyone who can open this tracker';
      if (mode === 'local') return 'Saved in this browser only';
      return 'Connecting to saved data…';
    },
  };
})();
const storeErr = () => {
  const e = STORE.lastErr, m = e && e.message ? String(e.message).slice(0, 180) : '';
  if (e && e.code === 'not_approver') return m;
  if (STORE.readOnly) return 'You can view this tracker but not change it. Nothing was saved.';
  return STORE.waiting ? 'The server didn’t answer. Your change is kept in this tab and sent again every 15 seconds: leave the page open.' : `Couldn’t save${m ? `: ${m}` : ''}.`;
};

// ---------- numbers ----------
// The width to draw a chart at: the full drawing, or on a phone (src/lab/phone.js) the room there really is, so its labels
// keep their size instead of shrinking with the picture.
const vizW = (w, pad = 54) => (window.__LX_DEV__ && window.__LX_DEV__.phone ? Math.max(270, Math.min(w, window.innerWidth - pad)) : w);
const f2 = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–');
const sgn = (x, d = 2) => (!Number.isFinite(x) ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(d)}`);
const pctS = (x, d = 2) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)} %` : '–');
function niceStep(span, n) { const raw = span / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
function ticksOf(lo, hi, n = 5) { const st = niceStep(hi - lo, n), out = []; for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) out.push(+v.toPrecision(10)); return { st, out }; }
const tipAttr = (lines) => `data-tip="${esc(lines.filter(Boolean).join('\n'))}"`;

// ---------- tooltip for every chart here ----------
const VTIP = (() => { const d = document.createElement('div'); d.className = 'vtip'; d.hidden = true; document.body.appendChild(d); return d; })();
function tipAt(el, x, y) {
  const t = el.getAttribute('data-tip'); if (!t) return;
  VTIP.textContent = t; VTIP.hidden = false;
  const w = VTIP.offsetWidth, h = VTIP.offsetHeight;
  VTIP.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, x + 14))}px`;
  VTIP.style.top = `${y - h - 12 < 8 ? y + 16 : y - h - 12}px`;
}
document.addEventListener('pointermove', (e) => { const el = e.target.closest && e.target.closest('.ctm-viz [data-tip]'); if (el) tipAt(el, e.clientX, e.clientY); else VTIP.hidden = true; });
document.addEventListener('focusin', (e) => { const el = e.target.closest && e.target.closest('.ctm-viz [data-tip]'); if (el) { const b = el.getBoundingClientRect(); tipAt(el, b.left + b.width / 2, b.top); } else VTIP.hidden = true; });
document.addEventListener('scroll', () => { VTIP.hidden = true; }, true);

// ===================== CTM study =====================
const CTM_KEYS = { cell: ['cell'], ribbon: ['intc', 'bus'], jb: ['jb'], eva: ['enc'] };
const CTM_ITEMS = {
  cell: { label: 'Solar cell', noun: 'solar cell' },
  intc: { label: 'Interconnect wire (INTC)', noun: 'interconnect wire' },
  bus: { label: 'Bus ribbon', noun: 'bus ribbon' },
  jb: { label: 'Junction box & cable', noun: 'junction box and cable' },
  enc: { label: 'Encapsulant', noun: 'encapsulant' },
};
// [key, label, unit, options]: pct = shown in %, stored as a fraction; opt = may stay blank; sel = choices; chk = tick box.
const CTM_PARAMS = {
  cell: ['Solar cell', [
    ['W', 'Cell width (edge not cut; wires run across)', 'mm'], ['L', 'Cell length (edge that is cut)', 'mm'], ['chamfer', 'Chamfer area per full cell', 'cm²'],
    ['eta', 'Cell efficiency used for binning', '%', { pct: 1 }], ['bin', 'Efficiency measured', '', { sel: [['Pre-cut', 'Pre-cut (full cell)'], ['Post-cut', 'Post-cut (pieces)']] }],
    ['cutloss', 'Power loss from cutting', '%', { pct: 1 }], ['Vmp', 'Cell voltage at maximum power', 'V'], ['nARC', 'Front ARC refractive index', '–'], ['dARC', 'Front ARC thickness', 'nm'],
    ['Rair_meas', 'Measured front reflectance in air (optional)', '%', { pct: 1, opt: 1 }], ['cf', 'Front finger coverage', '%', { pct: 1 }], ['Rf', 'Finger reflectance', '0–1'], ['st', 'Tester contact shading', '%', { pct: 1 }],
  ]],
  intc: ['Interconnect wire (INTC)', [
    ['Nw', 'Wires per cell side', 'no.'], ['dw', 'Wire diameter incl. coating', 'mm'], ['tc', 'Solder coating thickness', 'mm'], ['rsn', 'Coating resistivity', 'Ω·m'],
    ['Rw', 'Wire surface reflectance', '0–1'], ['Rcx', 'Extra contact resistance per piece', 'mΩ'],
  ]],
  bus: ['Bus ribbon', [
    ['bwe', 'Edge ribbon width (top/bottom)', 'mm'], ['bwc', 'Centre ribbon width (leads to JB)', 'mm'], ['bt', 'Ribbon thickness', 'mm'],
    ['busSurf', 'Surface', '', { sel: Object.entries(CTM.BUS_SURF).map(([k, v]) => [k, v.label]), bus: 1 }], ['busR', 'Surface reflectance', '0–1', { bus: 1 }], ['busT', 'Share of reflected light trapped', '0–1', { bus: 1 }],
  ]],
  jb: ['Junction box & cable', [['nct', 'Contacts in the current path', 'no.'], ['Rct', 'Resistance per contact', 'mΩ'], ['Ac', 'Cable cross-section', 'mm²'], ['Lc', 'Length of each cable (2 cables)', 'm']]],
  enc: ['Front encapsulant', [['ne', 'Refractive index', '–'], ['uv', 'UV cut-off wavelength', 'nm'], ['eb', 'Bulk absorption above cut-off', '%', { pct: 1 }]]],
  glass: ['Front glass', [['Tcoa', 'Solar-weighted transmittance (COA)', '%', { pct: 1 }], ['tg', 'Thickness', 'mm'], ['ag', 'Absorption coefficient', '1/cm'], ['ng', 'Refractive index', '–']]],
  rear: ['Rear side & light recapture', [
    ['Rg', 'Rear reflectance in cell & string gaps', '0–1'], ['Rb', 'Reflectance of the border area', '0–1'], ['Pg', 'Light from a gap that lands on a cell', '0–1'],
    ['Pb', 'Light from the border that lands on a cell', '0–1'], ['Pc', 'Trapped light from cell/finger/wire landing on a cell', '0–1'], ['ftrap_ovr', 'Trapped fraction override (optional)', '0–1', { opt: 1 }],
  ]],
  layout: ['Module design & stringing', [
    ['cuts', 'Pieces per full cell', 'no.'], ['cols', 'Strings (columns)', 'no.'], ['rows', 'Pieces per column', 'no.'], ['par', 'Parallel sections', 'no.'],
    ['gs', 'String-to-string gap', 'mm'], ['gm', 'Centre gap between sections', 'mm'], ['gc', 'Cell-to-cell gap in a string', 'mm'], ['gx', 'Extra wire length per joint', 'mm'],
    ['ML', 'Module length', 'mm'], ['MW', 'Module width', 'mm'], ['lip', 'Frame lip over the glass', 'mm'], ['Lbm', 'Bus length carrying string current', 'm'], ['Lbc', 'Bus length carrying module current', 'm'], ['kcal', 'Wire-loss calibration factor', '–'],
  ]],
  busx: ['Bus ribbon optics (addition to the workbook)', [
    ['busOpt', 'Count light reflected by the bus ribbons', '', { chk: 1 }], ['busVisE', 'Visible share of edge ribbons', '0–1'], ['busVisC', 'Visible share of centre ribbons', '0–1'],
  ]],
  other: ['Other', [['rcu', 'Copper resistivity', 'Ω·m'], ['mm', 'Cell-to-cell mismatch', '%', { pct: 1 }], ['moff', 'Cell tester vs flasher offset (reported CTM only)', '%', { pct: 1 }]]],
};
const CTM_PDEF = Object.fromEntries(Object.entries(CTM_PARAMS).flatMap(([g, [, rows]]) => rows.map(([k, l, u, o]) => [k, { k, l, u, g, ...(o || {}) }])));
const ENC_POS = { front: ['Front encapsulant', ['ne', 'uv', 'eb']], rear: ['Rear encapsulant (white / reflective)', ['Rg', 'Rb']], both: ['Front and rear (same material)', ['ne', 'uv', 'eb', 'Rg', 'Rb']] };
function ctmVars(doc) {
  if (doc.item === 'enc') return ENC_POS[doc.encPos || 'front'][1];
  return CTM_PARAMS[doc.item][1].map((r) => r[0]);
}
const ctmId = (recId) => String(recId).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 120) || 'rec';
const caseId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
// The name is recorded only on the Example Solar server, where people sign in; on claude.ai the page does not know who is viewing.
const whoAmI = () => (window.__NME_USER__ ? String(USER.name || USER.first || USER.email || '').slice(0, 60) : document.body.classList.contains('lab-shell') ? 'Demo Admin' : '');
function ctmFixedDefaults(item) { const f = { ...CTM.DEFAULTS }; if (item === 'bus') f.busOpt = 1; return f; }
function ctmNew(r, item) {
  const fixed = ctmFixedDefaults(item), doc = { v: 1, rec: r.id, recItem: r.item, vendor: r.vendor || '', key: r.key, item, encPos: 'front', fixed, cases: [], ctrl: '', base: engBase(), at: new Date().toISOString(), by: whoAmI() };
  const vals = () => Object.fromEntries(ctmVars(doc).map((k) => [k, fixed[k]]));
  const c1 = { id: caseId(), name: 'Control', kind: 'trial', v: vals(), n: '', pm: '', pc: '' }, c2 = { id: caseId(), name: 'Trial 1', kind: 'trial', v: vals(), n: '', pm: '', pc: '' };
  if (item === 'bus') { c2.v.busSurf = 'refl'; c2.name = 'Trial 1 · reflective'; c1.name = 'Control · non-reflective'; }
  doc.cases = [c1, c2]; doc.ctrl = c1.id;
  return doc;
}
// Parameters of one case: the fixed BOM with the case's own values for the item under evaluation.
function ctmParams(doc, c) {
  const p = { ...CTM.DEFAULTS, ...doc.fixed };
  for (const k of ctmVars(doc)) { const v = c.v ? c.v[k] : undefined; if (v === '' || v == null) { if (CTM_PDEF[k] && CTM_PDEF[k].opt) p[k] = ''; } else p[k] = v; }
  if (doc.item !== 'bus') p.busOpt = +doc.fixed.busOpt ? 1 : 0;
  return p;
}
// Saved studies come back from shared storage: take only the shape this page expects.
function ctmNorm(d) {
  if (!d || typeof d !== 'object' || !CTM_ITEMS[d.item] || !Array.isArray(d.cases)) return null;
  const fixed = { ...CTM.DEFAULTS, ...(d.fixed && typeof d.fixed === 'object' ? d.fixed : {}) };
  const cases = d.cases.filter((c) => c && typeof c === 'object').slice(0, 30).map((c, i) => ({ id: String(c.id || `c${i}`).slice(0, 40), name: String(c.name ?? '').slice(0, 60), kind: c.kind === 'scenario' ? 'scenario' : 'trial', v: c.v && typeof c.v === 'object' ? { ...c.v } : {}, n: c.n ?? '', pm: c.pm ?? '', pc: c.pc ?? '' }));
  if (!cases.length) return null;
  const out = { ...d, fixed, cases, encPos: ENC_POS[d.encPos] ? d.encPos : 'front', rec: String(d.rec || ''), recItem: String(d.recItem || ''), vendor: String(d.vendor || ''), by: String(d.by || ''), at: String(d.at || ''), base: String(d.base || '') };
  if (!cases.some((c) => c.id === out.ctrl)) out.ctrl = cases[0].id;
  for (const c of cases) for (const k of ctmVars(out)) { if (c.v[k] === undefined) c.v[k] = fixed[k]; if (k === 'busSurf' && !CTM.BUS_SURF[c.v[k]]) c.v[k] = 'plain'; if (k === 'bin' && !['Pre-cut', 'Post-cut'].includes(c.v[k])) c.v[k] = 'Pre-cut'; }
  if (!['Pre-cut', 'Post-cut'].includes(fixed.bin)) fixed.bin = 'Pre-cut';
  return out;
}
const ctmGet = (id) => ctmNorm(STORE.get('ctm', id));
const ctrlOf = (doc) => doc.cases.find((c) => c.id === doc.ctrl) || doc.cases[0];
function ctmRun(doc) {
  return doc.cases.map((c) => {
    const res = CTM.run(ctmParams(doc, c)), pm = +c.pm, pc = +c.pc;
    const meas = c.pm !== '' && c.pm != null && Number.isFinite(pm) && pm > 0 ? { p: pm, cell: c.pc !== '' && Number.isFinite(pc) && pc > 0 ? pc : res.cellSum, n: +c.n || null } : null;
    if (meas) meas.ctm = meas.p / meas.cell;
    const ok = Number.isFinite(res.pmod) && res.ctm > 0.5 && res.ctm < 1.3;
    return { c, res, meas, ok, ctl: c.id === doc.ctrl };
  });
}
const ctmCaseLabel = (doc, c) => c.name || `Case ${doc.cases.indexOf(c) + 1}`;

// ---------- the CTM section inside an evaluation card ----------
function ctmSection(r) {
  const items = CTM_KEYS[r.key]; if (!items) return '';
  const st = STORE.state('ctm'), doc = ctmGet(ctmId(r.id));
  if (!doc) {
    const wait = st === 'loading' ? '<p class="na">Loading saved CTM studies…</p>' : '';
    return `<section class="ctm-sec" data-rec="${esc(r.id)}"><h3>CTM study <small>expected module power with this material, from the CTM model</small></h3>
      <p>Enter the fixed BOM once, then the control and each trial ${items.length > 1 ? 'spec of the ribbon' : `spec of the ${CTM_ITEMS[items[0]].noun}`}. Every case shows its CTM waterfall, and one chart compares module power and CTM across the cases.</p>${wait}
      <div class="acts">${items.map((it) => `<button type="button" class="btn ${items.length > 1 ? 'btn-ghost' : 'btn-primary'} sm" data-ctm="start:${it}">Start CTM study${items.length > 1 ? ` · ${CTM_ITEMS[it].label}` : ''}</button>`).join('')}</div></section>`;
  }
  const rs = ctmRun(doc), ctl = rs.find((x) => x.ctl) || rs[0];
  return `<section class="ctm-sec" data-rec="${esc(r.id)}"><h3>CTM study <small>${esc(CTM_ITEMS[doc.item].label)} · ${rs.length} case${rs.length === 1 ? '' : 's'} · updated ${esc(dIN((doc.at || '').slice(0, 10)))}${doc.by ? ` by ${esc(doc.by)}` : ''}</small></h3>
    <div class="ctm-mini">${rs.slice(0, 6).map((x) => `<span class="${x.ctl ? 'ctl' : ''}">${esc(ctmCaseLabel(doc, x.c))} <b>${f2(x.res.pmod)} W</b> · ${pctS(x.res.ctm)}${x.ctl ? (/control/i.test(ctmCaseLabel(doc, x.c)) ? '' : ' · control') : ` · ${sgn(x.res.pmod - ctl.res.pmod)} W`}</span>`).join('')}${rs.length > 6 ? `<span>+${rs.length - 6} more</span>` : ''}</div>
    <div class="acts"><button type="button" class="btn btn-primary sm" data-ctm="open">Open CTM study</button></div></section>`;
}
const ctmTag = (r) => { const d = CTM_KEYS[r.key] && ctmGet(ctmId(r.id)); return d ? `<span class="tag ctm" title="CTM study: ${esc(CTM_ITEMS[d.item].label)}">CTM · ${d.cases.length} cases</span>` : ''; };
function ctmFromRec(r, what) {
  if (what === 'open') return openCtm(r.id);
  const [, item] = what.split(':'); if (!CTM_ITEMS[item]) return;
  const id = ctmId(r.id); if (ctmGet(id)) return openCtm(r.id);
  const doc = ctmNew(r, item); CS = { id, rec: r.id, doc, timer: 0, saving: false, isNew: true };
  ctmSaveNow(); renderCtm();
}

// ---------- the CTM study editor ----------
let CS = null; // { id, rec, doc, timer, isNew }
const ICON_ONLY = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5" stroke-linecap="round"/></svg>';
function openCtm(recId) {
  const r = findRec(recId); if (!r) return;
  const id = ctmId(r.id), saved = ctmGet(id); if (!saved) return;
  CS = { id, rec: r.id, doc: JSON.parse(JSON.stringify(saved)), base: JSON.parse(JSON.stringify(saved)), timer: 0, isNew: false };
  renderCtm();
}
function ctmSaveNow() {
  if (!CS) return; clearTimeout(CS.timer); CS.timer = 0;
  const s = CS; s.doc.at = new Date().toISOString(); s.doc.by = whoAmI();
  paintSave('busy');
  const base = s.base; s.base = JSON.parse(JSON.stringify(s.doc));
  STORE.put('ctm', s.id, s.doc, base).then((res) => { if (res === 'fail') { toast(storeErr()); paintSave('fail'); } else paintSave(res === 'local' ? 'local' : 'ok'); });
}
const ctmSaveSoon = () => { if (!CS) return; clearTimeout(CS.timer); paintSave('busy'); CS.timer = setTimeout(ctmSaveNow, 1200); };
function paintSave(st) {
  const el = $('#ctm-save'); if (!el) return;
  el.className = `ctm-save${st === 'busy' ? ' busy' : st === 'local' || STORE.mode === 'local' ? ' local' : ''}`;
  el.innerHTML = `<i></i>${st === 'busy' ? 'Saving…' : st === 'fail' ? 'Not saved' : esc(STORE.where())}`;
}
const dispVal = (k, v) => { const d = CTM_PDEF[k]; if (v === '' || v == null) return ''; if (d && d.sel) return v; const n = +v; if (!Number.isFinite(n)) return ''; return String(+(d && d.pct ? n * 100 : n).toPrecision(7)); };
const readVal = (k, s) => { const d = CTM_PDEF[k]; if (d && d.sel) return s; if (d && d.chk) return s ? 1 : 0; const t = String(s).trim().replace(',', '.'); if (t === '') return ''; const n = +t; return Number.isFinite(n) ? (d && d.pct ? n / 100 : n) : ''; };
function inputFor(k, v, attrs, dis) {
  const d = CTM_PDEF[k];
  if (d.sel) return `<select ${attrs}${dis ? ' disabled' : ''}>${d.sel.map(([o, l]) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<input type="text" inputmode="decimal" class="n" ${attrs} value="${esc(dispVal(k, v))}"${d.opt ? ' placeholder="model"' : ''}${dis ? ' disabled' : ''}>`;
}
function fixedGrid(doc) {
  const vars = new Set(ctmVars(doc)), groups = Object.keys(CTM_PARAMS).filter((g) => g !== 'busx' || doc.item === 'bus');
  return `<div class="fx-grid">${groups.map((g) => {
    const [title, rows] = CTM_PARAMS[g], all = rows.filter((r) => !(r[3] && r[3].bus) || doc.item === 'bus');
    if (all.length && all.every((r) => vars.has(r[0]))) return `<fieldset class="fx-g var"><legend>${esc(title)}</legend><p class="varnote">Under evaluation: set per case in step 2.</p></fieldset>`;
    return `<fieldset class="fx-g"><legend>${esc(title)}</legend>${all.map(([k, l, u, o]) => {
      if (vars.has(k)) return `<div class="fx-r vary"><label>${esc(l)}</label><input value="per case" disabled aria-label="${esc(l)}: set per case"><span class="u">${esc(u)}</span></div>`;
      if (o && o.chk) return `<label class="fx-chk"><input type="checkbox" data-fx="${k}"${+doc.fixed[k] ? ' checked' : ''}> ${esc(l)}</label>`;
      const off = g === 'busx' && k !== 'busOpt' && !+doc.fixed.busOpt;
      return `<div class="fx-r${off ? ' off' : ''}"><label for="fx-${k}">${esc(l)}</label>${inputFor(k, doc.fixed[k], `id="fx-${k}" data-fx="${k}"`)}<span class="u">${esc(u)}</span></div>`;
    }).join('')}</fieldset>`;
  }).join('')}</div>`;
}
function baselineOpts() {
  const bs = STORE.all('ctmbase').sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return `<option value="wb">${esc(engBase())}</option>${bs.map((b) => `<option value="${esc(b._id)}">${esc(b.name)}${b.by ? ` · ${esc(b.by)}` : ''}</option>`).join('')}`;
}
function casesTable(doc) {
  const vars = ctmVars(doc), ncol = doc.cases.length;
  const head = doc.cases.map((c) => { const ctl = c.id === doc.ctrl; return `<th class="${ctl ? 'ctl' : ''}"><div class="ch">${ctl ? '<span class="ctlb">Control</span>' : `<label class="rad"><input type="radio" name="ctm-ctl" data-ctl="${esc(c.id)}"> Make control</label>`}<span><button type="button" data-dup="${esc(c.id)}" title="Copy this case">Copy</button>${!ctl ? ` <button type="button" data-del="${esc(c.id)}" title="Remove this case">Remove</button>` : ''}</span></div></th>`; }).join('');
  const row = (label, sub, cell) => `<tr><th class="pl" scope="row">${label}${sub ? `<small>${sub}</small>` : ''}</th>${doc.cases.map((c) => `<td class="${c.id === doc.ctrl ? 'ctl' : ''}">${cell(c)}</td>`).join('')}</tr>`;
  const sub = (t) => `<tr class="sub"><th class="pl" scope="rowgroup">${t}</th>${doc.cases.map(() => '<th></th>').join('')}</tr>`;
  const varRows = vars.map((k) => { const d = CTM_PDEF[k]; return row(esc(d.l), esc(d.u), (c) => { const v = c.v[k]; const dis = (k === 'busR' || k === 'busT') && c.v.busSurf !== 'custom'; const shown = dis ? CTM.BUS_SURF[c.v.busSurf]?.[k === 'busR' ? 'R' : 'T'] : v; return inputFor(k, shown, `data-c="${esc(c.id)}" data-f="${k}" aria-label="${esc(d.l)}"`, dis); }); }).join('');
  return `<div class="cs-scroll"><table class="cs-t"><thead><tr><th class="pl" scope="col">Case <small>${ncol} case${ncol === 1 ? '' : 's'}</small></th>${head}</tr></thead><tbody>
    ${row('Name', '', (c) => `<input type="text" data-c="${esc(c.id)}" data-f="name" value="${esc(c.name)}" maxlength="60" aria-label="Case name">`)}
    ${row('Kind', 'Trial: built and flashed · Scenario: what-if', (c) => `<select data-c="${esc(c.id)}" data-f="kind" aria-label="Kind"><option value="trial"${c.kind !== 'scenario' ? ' selected' : ''}>Trial</option><option value="scenario"${c.kind === 'scenario' ? ' selected' : ''}>Scenario</option></select>`)}
    ${sub(`${esc(doc.item === 'enc' ? ENC_POS[doc.encPos || 'front'][0] : CTM_ITEMS[doc.item].label)}: the only thing that changes`)}
    ${varRows}
    ${sub('Measured (optional)')}
    ${row('Modules flashed', 'no.', (c) => `<input type="text" inputmode="numeric" class="n" data-c="${esc(c.id)}" data-f="n" value="${esc(c.n ?? '')}" aria-label="Modules flashed">`)}
    ${row('Average module Pmax', 'W, from the flasher', (c) => `<input type="text" inputmode="decimal" class="n" data-c="${esc(c.id)}" data-f="pm" value="${esc(c.pm ?? '')}" aria-label="Average module Pmax">`)}
    ${row('Cell power per module', 'W, sum of the cells · blank = model', (c) => `<input type="text" inputmode="decimal" class="n" data-c="${esc(c.id)}" data-f="pc" value="${esc(c.pc ?? '')}" placeholder="model" aria-label="Cell power per module">`)}
  </tbody></table></div>`;
}
function comboPanel(doc) {
  const vars = ctmVars(doc).filter((k) => !((k === 'busR' || k === 'busT'))), ctl = ctrlOf(doc);
  return `<details class="combo" id="ctm-combo"><summary>Add a case for every combination of values</summary>
    <p class="ctm-note">List the values to try for each spec, separated by commas. Every combination becomes a case; everything else stays as in the fixed BOM.</p>
    <div class="cg">${vars.map((k) => { const d = CTM_PDEF[k]; return d.sel ? `<div class="cgs"><span>${esc(d.l)}</span><span>${d.sel.filter(([o]) => !(k === 'busSurf' && o === 'custom')).map(([o, l]) => `<label class="fx-chk"><input type="checkbox" data-combo="${k}" value="${esc(o)}"${ctl.v[k] === o ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</span></div>` : `<label>${esc(d.l)}${d.u ? ` (${esc(d.u)})` : ''}<input type="text" data-combo="${k}" value="${esc(dispVal(k, ctl.v[k]))}"></label>`; }).join('')}</div>
    <div class="ctm-bar"><button type="button" class="btn btn-ghost sm" id="ctm-combo-go">Add the combinations</button><span id="ctm-combo-n" class="ctm-note"></span></div></details>`;
}
function comboList() {
  const doc = CS.doc, vars = ctmVars(doc).filter((k) => !(k === 'busR' || k === 'busT')), lists = [];
  for (const k of vars) {
    const d = CTM_PDEF[k];
    let vals = d.sel ? [...document.querySelectorAll(`#ctm-combo input[data-combo="${k}"]:checked`)].map((i) => i.value) : String(($(`#ctm-combo input[data-combo="${k}"]`) || {}).value || '').split(/[,;]+/).map((s) => readVal(k, s)).filter((v) => v !== '');
    vals = [...new Set(vals)];
    if (!vals.length) vals = [ctrlOf(doc).v[k]];
    lists.push([k, vals]);
  }
  let out = [{}];
  for (const [k, vals] of lists) out = out.flatMap((o) => vals.map((v) => ({ ...o, [k]: v })));
  return out;
}
const SHORT = { bwe: 'edge', bwc: 'centre', bt: 't', eta: 'η', W: 'W', L: 'L', Nw: 'wires', dw: 'Ø', ne: 'n', uv: 'UV', eb: 'abs', Rg: 'Rg', Rb: 'Rb', Ac: 'cable', Lc: 'cable L', Rct: 'contact', nct: 'contacts' };
function autoName(doc, v) {
  if (doc.item === 'bus') return `${dispVal('bwc', v.bwc)} × ${dispVal('bt', v.bt)} mm · ${v.busSurf === 'refl' ? 'reflective' : v.busSurf === 'custom' ? 'custom surface' : 'non-reflective'}${+v.bwe !== +v.bwc ? ` · edge ${dispVal('bwe', v.bwe)} mm` : ''}`;
  const ctl = ctrlOf(doc), diff = ctmVars(doc).filter((k) => String(v[k]) !== String(ctl.v[k]));
  return diff.length ? diff.slice(0, 3).map((k) => `${SHORT[k] || CTM_PDEF[k].l.split(' ')[0]} ${dispVal(k, v[k])}${CTM_PDEF[k].u && !CTM_PDEF[k].sel && CTM_PDEF[k].u.length < 4 ? ` ${CTM_PDEF[k].u}` : ''}`).join(' · ') : 'Same as control';
}
function renderCtm(keepScroll) {
  if (!CS) return;
  const r = findRec(CS.rec), doc = CS.doc, it = CTM_ITEMS[doc.item], noun = doc.item === 'enc' ? (doc.encPos === 'rear' ? 'rear encapsulant' : doc.encPos === 'both' ? 'encapsulant' : 'front encapsulant') : it.noun;
  const sc = keepScroll ? (($('#modal-root .md-scroll') || {}).scrollTop || 0) : 0, fxOpen = $('#ctm-fixed') ? $('#ctm-fixed').open : CS.isNew, coOpen = !!($('#ctm-combo') && $('#ctm-combo').open);
  const others = Object.entries(CTM_ITEMS).filter(([k]) => k !== doc.item && !(doc.item === 'enc' && false)).map(([, v]) => v.noun);
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal ctm-viz" role="dialog" aria-modal="true" aria-labelledby="md-t">
    <div class="bt-head"><div class="bt-ttl"><h2 id="md-t">CTM study · ${esc(it.label)}</h2><div class="sub">${esc([doc.recItem || (r && r.item), doc.rec, doc.vendor, r && MATRIX[r.key] && MATRIX[r.key].label].filter(Boolean).join(' · '))}</div></div>
      <div class="bt-badge"><span class="ctm-save" id="ctm-save"></span></div>${r ? '<button type="button" class="rowbtn" data-ctmback>Back to evaluation</button>' : ''}<button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll"><div class="ctm-wrap">
      <div class="ctm-only" role="note">${ICON_ONLY}<div><b>Only the ${esc(noun)} changes between the cases.</b> Every other BOM item (${esc(others.join(', '))}, glass, rear side and the module layout) is the fixed BOM in step 1 and stays exactly the same in every case, so any difference in module power or CTM comes from the ${esc(noun)} alone.</div></div>
      <details class="ctm-step" id="ctm-fixed"${fxOpen ? ' open' : ''}><summary><span class="st-n">1</span>Fixed BOM <small>entered once and shared by every case · ${esc(doc.base || '')}</small></summary><div class="st-b">
        <div class="ctm-bar"><label>Start from <select id="ctm-base">${baselineOpts()}</select></label><button type="button" class="btn btn-ghost sm" id="ctm-base-go">Load into the fixed BOM</button><span class="sp"></span>
          <input type="text" id="ctm-base-name" placeholder="Name, e.g. G12R 620 Wp G-G" maxlength="60" aria-label="Baseline name"><button type="button" class="btn btn-ghost sm" id="ctm-base-save">Save as a baseline</button></div>
        ${fixedGrid(doc)}
        <p class="ctm-note">Values and units as in the Inputs sheet of ${esc(engFile())}; percentages are entered in %. A saved baseline lets the next study start from the same module without typing it again.</p>
      </div></details>
      <section class="ctm-step"><div class="st-h"><span class="st-n">2</span>Cases <small>control and trials of the ${esc(noun)}; nothing else is entered here</small>${doc.item === 'enc' ? `<span class="sp" style="flex:1"></span><label class="ctm-bar">Layer under test <select id="ctm-encpos">${Object.entries(ENC_POS).map(([k, [l]]) => `<option value="${k}"${(doc.encPos || 'front') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}</div><div class="st-b">
        ${casesTable(doc)}
        <div class="ctm-bar"><button type="button" class="btn btn-ghost sm" id="ctm-add">Add a case</button><span class="ctm-note">A new case starts as a copy of the control. Up to 30 cases.</span></div>
        ${comboPanel(doc)}
      </div></section>
      <section class="ctm-step"><div class="st-h"><span class="st-n">3</span>Results <small>expected module power and CTM from the CTM model, with your measured values</small></div><div class="st-b" id="ctm-res">${ctmResults(doc)}</div></section>
      <p class="ctm-note">${ctmMethod(doc)}</p>
    </div></div></div></div>`;
  document.body.classList.add('md-open');
  paintSave(STORE.busy('ctm') ? 'busy' : 'ok');
  if (coOpen && $('#ctm-combo')) $('#ctm-combo').open = true;
  if (sc) $('#modal-root .md-scroll').scrollTop = sc;
  bindCtm();
}
function ctmMethod(doc) {
  return `How the expected values are worked out: the k-factor model of ${esc(engName())}, formula by formula. Its factors ${CTM.FACTORS[0][0]} to ${CTM.FACTORS[CTM.FACTORS.length - 1][0]} follow Haedrich et al., Sol. Energy Mater. Sol. Cells 131 (2014) 14–23, with mismatch and cutting added. With the workbook’s own inputs it gives the workbook’s result: ${(() => { const r = CTM.run({}); return `${f2(r.cellSum)} W of cells → ${f2(r.pmod)} W, CTM ${pctS(r.ctm)}`; })()}. Each factor’s watts are cell power × (k − 1), as on the workbook’s Summary sheet; because the factors multiply, the bars leave a small remainder, shown as “Compounding”.${doc.item === 'bus' || +doc.fixed.busOpt ? ' The bus ribbon’s own reflection is an addition to the workbook: the ribbon area seen from the front (edge connectors in the border, centre leads in the centre gap) reflects with the surface’s R and trapped share instead of the rear-side reflectance it covers, inside k11. Untick it in the fixed BOM to get the workbook exactly.' : ''} Measured CTM = average module Pmax ÷ cell power per module. Studies are shared: everyone who can open this tracker sees them and when they were last changed.`;
}
function ctmResults(doc) {
  const rs = ctmRun(doc), ctl = rs.find((x) => x.ctl) || rs[0], bad = rs.filter((x) => !x.ok);
  const others = rs.filter((x) => !x.ctl), best = others.slice().sort((a, b) => b.res.pmod - a.res.pmod)[0];
  const meas = rs.filter((x) => x.meas), dm = meas.map((x) => x.res.pmod - x.meas.p);
  const kpi = (v, l, s) => `<div class="ctm-kpi"><div class="v">${v}</div><div class="l">${l}</div>${s ? `<div class="s" title="${esc(s)}">${esc(s)}</div>` : ''}</div>`;
  const span = rs.length > 1 ? Math.max(...rs.map((x) => x.res.pmod)) - Math.min(...rs.map((x) => x.res.pmod)) : 0;
  return `${bad.length ? `<p class="up-warn">Check the inputs of ${bad.map((x) => `“${esc(ctmCaseLabel(doc, x.c))}”`).join(', ')}: the model gives no sensible module power with them.</p>` : ''}
    <div class="ctm-kpis">${kpi(`${f2(ctl.res.pmod)} W`, 'Control: expected module power', `CTM ${pctS(ctl.res.ctm)} · cells ${f2(ctl.res.cellSum)} W`)}
      ${best ? kpi(`${sgn(best.res.pmod - ctl.res.pmod)} W`, 'Best case vs control', `${ctmCaseLabel(doc, best.c)} · CTM ${sgn((best.res.ctm - ctl.res.ctm) * 100)} pp`) : kpi('–', 'Best case vs control', 'Add a trial case')}
      ${kpi(`${f2(span)} W`, 'Spread across the cases', `${rs.length} cases · ${others.filter((x) => x.c.kind === 'scenario').length} scenarios`)}
      ${kpi(meas.length ? `${sgn(dm.reduce((a, b) => a + b, 0) / dm.length)} W` : '–', 'Model − measured (average)', meas.length ? `${meas.length} of ${rs.length} cases flashed` : 'Enter measured Pmax to compare')}</div>
    <div class="chart-card"><h4>Module power and CTM by case <small>bars: expected from the model · CTM % on each bar${meas.length ? ' · ◆ measured' : ''}</small></h4>${consolidatedSvg(doc, rs)}
      <div class="lgd"><span><i style="background:var(--c-ctrl)"></i>Control</span><span><i style="background:var(--c-model)"></i>Trial or scenario (model)</span>${meas.length ? '<span><i class="dm" style="background:var(--ink)"></i>Measured average Pmax</span>' : ''}</div></div>
    ${resultsTable(doc, rs)}
    ${rs.length > 1 ? diffTable(doc, rs) : ''}
    <div class="wf-grid">${(() => { const dom = wfDomain(rs); return rs.map((x) => `<div class="chart-card wf-card${x.ctl ? ' ctl' : ''}"><h4>${esc(ctmCaseLabel(doc, x.c))}${x.ctl && !/control/i.test(ctmCaseLabel(doc, x.c)) ? ' · control' : ''} <small>${f2(x.res.cellSum)} W cells → ${f2(x.res.pmod)} W · CTM ${pctS(x.res.ctm)}</small></h4>${waterfallSvg(x, dom, ctl)}
      <details><summary>k-factors</summary><table class="kt"><thead><tr><th>Factor</th><th class="n">k</th><th class="n">W</th>${x.ctl ? '' : '<th class="n">vs control</th>'}</tr></thead><tbody>${x.res.steps.map((s, i) => `<tr><td>${s.id} · ${esc(s.label)}</td><td class="n">${s.k.toFixed(6)}</td><td class="n">${sgn(s.dW)}</td>${x.ctl ? '' : `<td class="n">${sgn(s.dW - ctl.res.steps[i].dW, 3)}</td>`}</tr>`).join('')}<tr><td>Compounding</td><td class="n"></td><td class="n">${sgn(x.res.compound, 3)}</td>${x.ctl ? '' : `<td class="n">${sgn(x.res.compound - ctl.res.compound, 3)}</td>`}</tr></tbody></table></details></div>`).join(''); })()}</div>
    <div class="lgd"><span><i style="background:var(--c-total)"></i>Cell power and module power</span><span><i style="background:var(--c-gain)"></i>Gain</span><span><i style="background:var(--c-loss)"></i>Loss</span><span><i style="background:var(--c-cmp)"></i>Compounding</span></div>`;
}
function resultsTable(doc, rs) {
  const ctl = rs.find((x) => x.ctl) || rs[0];
  return `<div class="tbl-wrap"><table class="res-t"><thead><tr><th>Case</th><th>Kind</th><th class="n">Cell power, W</th><th class="n">Module power, W</th><th class="n">CTM</th><th class="n">vs control, W</th><th class="n">vs control, CTM</th><th class="n">Measured Pmax, W</th><th class="n">Measured CTM</th><th class="n">Model − measured, W</th></tr></thead><tbody>
    ${rs.map((x) => { const d = x.res.pmod - ctl.res.pmod; return `<tr class="${x.ctl ? 'ctl' : ''}"><td>${esc(ctmCaseLabel(doc, x.c))}</td><td><span class="kind">${x.ctl ? 'Control' : x.c.kind === 'scenario' ? 'Scenario' : 'Trial'}</span></td><td class="n">${f2(x.res.cellSum)}</td><td class="n"><b>${f2(x.res.pmod)}</b></td><td class="n">${pctS(x.res.ctm)}</td>
      <td class="n${x.ctl ? '' : d > 0.005 ? ' up' : d < -0.005 ? ' dn' : ''}">${x.ctl ? '–' : sgn(d)}</td><td class="n">${x.ctl ? '–' : `${sgn((x.res.ctm - ctl.res.ctm) * 100)} pp`}</td>
      <td class="n">${x.meas ? `${f2(x.meas.p)}${x.meas.n ? ` <small>(n=${x.meas.n})</small>` : ''}` : '–'}</td><td class="n">${x.meas ? pctS(x.meas.ctm) : '–'}</td><td class="n">${x.meas ? sgn(x.res.pmod - x.meas.p) : '–'}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
function diffTable(doc, rs) {
  const ctl = rs.find((x) => x.ctl) || rs[0], others = rs.filter((x) => !x.ctl);
  const rows = [['Cell power', (x) => x.res.cellSum - ctl.res.cellSum], ...ctl.res.steps.map((s, i) => [`${s.id} · ${s.label}`, (x) => x.res.steps[i].dW - s.dW]), ['Compounding', (x) => x.res.compound - ctl.res.compound]];
  const shown = rows.filter(([, fn]) => others.some((x) => Math.abs(fn(x)) >= 0.005));
  if (!shown.length) return '<p class="ctm-note">No case differs from the control yet: change the spec of a trial in step 2.</p>';
  return `<div class="chart-card"><h4>Where the difference comes from <small>watts gained (+) or lost (−) against the control, factor by factor</small></h4><div class="tbl-wrap"><table class="res-t"><thead><tr><th>Factor</th>${others.map((x) => `<th class="n">${esc(ctmCaseLabel(doc, x.c))}</th>`).join('')}</tr></thead><tbody>
    ${shown.map(([l, fn]) => `<tr><td>${esc(l)}</td>${others.map((x) => { const v = fn(x); return `<td class="n${v > 0.005 ? ' up' : v < -0.005 ? ' dn' : ''}">${Math.abs(v) < 0.005 ? '·' : sgn(v)}</td>`; }).join('')}</tr>`).join('')}
    <tr><td><b>Module power</b></td>${others.map((x) => { const v = x.res.pmod - ctl.res.pmod; return `<td class="n${v > 0.005 ? ' up' : v < -0.005 ? ' dn' : ''}"><b>${sgn(v)}</b></td>`; }).join('')}</tr></tbody></table></div></div>`;
}

// ---------- charts ----------
// Splits a label into at most two lines of about `max` characters, cutting the rest with an ellipsis.
function wrap2(t, max) {
  const words = String(t).split(/\s+/), lines = ['']; 
  for (const w of words) { const cur = lines[lines.length - 1]; if (!cur || (cur + ' ' + w).length <= max) lines[lines.length - 1] = cur ? `${cur} ${w}` : w; else if (lines.length < 2) lines.push(w); else { lines[1] += ' …'; break; } }
  return lines.map((l) => (l.length > max + 2 ? `${l.slice(0, max - 1)}…` : l)).map((l) => l.replace(/ … …$/, ' …'));
}
function consolidatedSvg(doc, rs) {
  const n = rs.length, fit = vizW(1100, 86), nar = fit < 700, W = nar ? Math.max(fit, 62 + n * 96) : 1100, H = 350, ml = nar ? 46 : 58, mr = 16, mt = 46, mb = 72, pw = W - ml - mr, ph = H - mt - mb;
  const vals = rs.flatMap((x) => [x.res.pmod, x.meas ? x.meas.p : null]).filter(Number.isFinite);
  const mn = Math.min(...vals), mx = Math.max(...vals), pad = Math.max(2, (mx - mn) * 0.8);
  const st0 = niceStep(mx - mn + 2 * pad, 5), lo = Math.floor((mn - pad) / st0) * st0, hi = Math.ceil((mx + pad * 0.6) / st0) * st0;
  const y = (v) => mt + ph - ((v - lo) / (hi - lo)) * ph, band = pw / n, bw = Math.min(64, band * 0.5);
  const tk = ticksOf(lo, hi, 5), ctl = rs.find((x) => x.ctl) || rs[0];
  let g = tk.out.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--c-grid)"/><text x="${ml - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--c-axis)">${+v.toFixed(2)}</text>`).join('');
  g += `<text x="${ml - 46}" y="${mt - 26}" font-size="11" fill="var(--c-axis)">Module power, W</text><text x="${W - mr}" y="${mt - 26}" text-anchor="end" font-size="11" fill="var(--c-axis)">Axis starts at ${+lo.toFixed(2)} W, not zero</text>`;
  g += `<path d="M${ml - 5},${mt + ph - 6} l10,-4 M${ml - 5},${mt + ph - 1} l10,-4" stroke="var(--c-axis)" stroke-width="1.2"/>`;
  rs.forEach((x, i) => {
    const cx = ml + band * (i + 0.5), top = y(x.res.pmod), base = mt + ph, h = Math.max(1, base - top), col = x.ctl ? 'var(--c-ctrl)' : 'var(--c-model)', d = x.res.pmod - ctl.res.pmod;
    const name = ctmCaseLabel(doc, x.c), nm = wrap2(name.replace(/ · /g, ' · '), Math.max(8, Math.floor(band / 6.6)));
    g += `<path d="M${cx - bw / 2},${base} V${top + 4} q0,-4 4,-4 H${cx + bw / 2 - 4} q4,0 4,4 V${base} Z" fill="${col}"/>`;
    g += `<text x="${cx}" y="${top - 20}" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">${f2(x.res.pmod)} W</text><text x="${cx}" y="${top - 6}" text-anchor="middle" font-size="11.5" fill="var(--ink-2)">CTM ${pctS(x.res.ctm)}</text>`;
    g += nm.map((l, j) => `<text x="${cx}" y="${base + 17 + j * 14}" text-anchor="middle" font-size="11.5" fill="var(--ink)">${esc(l)}</text>`).join('') + `<text x="${cx}" y="${base + 17 + nm.length * 14 + 2}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--c-axis)">${x.ctl ? (/control/i.test(name) ? 'reference' : 'Control') : `${sgn(d)} W vs control`}</text>`;
    if (x.meas) { const my = y(x.meas.p); g += `<path d="M${cx},${my - 6} l6,6 l-6,6 l-6,-6 Z" fill="var(--ink)" stroke="#fff" stroke-width="2"/>`; }
    g += `<rect class="hit" x="${ml + band * i}" y="${mt - 30}" width="${band}" height="${ph + 30 + 40}" tabindex="0" ${tipAttr([name + (x.ctl ? ' (control)' : ''), `Expected module power: ${f2(x.res.pmod)} W`, `CTM: ${pctS(x.res.ctm)} · cells ${f2(x.res.cellSum)} W`, x.ctl ? '' : `Against control: ${sgn(d)} W, ${sgn((x.res.ctm - ctl.res.ctm) * 100)} pp CTM`, x.meas ? `Measured: ${f2(x.meas.p)} W${x.meas.n ? ` (n=${x.meas.n})` : ''} · CTM ${pctS(x.meas.ctm)}` : ''])}><title>${esc(name)}</title></rect>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}"${nar ? ` style="min-width:${W}px"` : ''} role="img" aria-label="Module power and CTM by case">${g}</svg>`;
}
function wfDomain(rs) {
  let mn = Infinity, mx = -Infinity;
  for (const x of rs) { let run = x.res.cellSum; mn = Math.min(mn, run); mx = Math.max(mx, run); for (const s of x.res.steps) { run += s.dW; mn = Math.min(mn, run); mx = Math.max(mx, run); } }
  const pad = Math.max(1, (mx - mn) * 0.12), st = niceStep(mx - mn + 2 * pad, 5);
  return { lo: Math.floor((mn - pad) / st) * st, hi: Math.ceil((mx + pad) / st) * st };
}
// The same waterfall lying down, one row per step: on a phone the names stay readable and nothing is turned sideways.
function waterfallRows(bars, dom, col) {
  const W = vizW(560, 86), RH = 24, x0 = Math.min(128, W * 0.36), x1 = W - 56, H = bars.length * RH + 6, X = (v) => x0 + ((v - dom.lo) / (dom.hi - dom.lo)) * (x1 - x0);
  const g = bars.map((b, i) => {
    const y = 3 + i * RH, a = X(Math.min(b.a, b.b)), z = X(Math.max(b.a, b.b)), tot = b.t === 'total', lab = tot ? f2(b.v, 1) : Math.abs(b.v) < 0.05 ? '0' : sgn(b.v, 1);
    return `<text x="0" y="${y + 16}" font-size="12"${tot ? ' font-weight="700"' : ''} fill="var(--ink-2)">${esc(b.l)}</text><rect x="${a.toFixed(1)}" y="${y + 4}" width="${Math.max(1.5, z - a).toFixed(1)}" height="${RH - 8}" rx="2" fill="${col[b.t]}"/>${i < bars.length - 1 ? `<line x1="${X(b.b).toFixed(1)}" x2="${X(b.b).toFixed(1)}" y1="${y + RH - 4}" y2="${y + RH + 4}" stroke="var(--c-axis)"/>` : ''}<text x="${W}" y="${y + 16}" text-anchor="end" font-size="12" font-weight="${tot ? 700 : 500}" fill="var(--ink)">${lab}${tot ? ' W' : ''}</text>
      <rect class="hit" x="0" y="${y}" width="${W}" height="${RH}" ${tipAttr([b.full, tot ? `${f2(b.v)} W` : `${sgn(b.v, 3)} W${b.k ? ` (k = ${b.k.toFixed(6)})` : ''}`, b.c != null && Math.abs(b.c) >= 0.0005 ? `Against control: ${sgn(b.c, 3)} W` : ''])}/>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CTM waterfall from cell power to module power">${g}</svg>`;
}
function waterfallSvg(x, dom, ctl) {
  const W = 560, H = 300, ml = 46, mr = 8, mt = 18, mb = 78, pw = W - ml - mr, ph = H - mt - mb;
  const bars = [{ t: 'total', l: 'Cells', full: 'Sum of cell power', a: dom.lo, b: x.res.cellSum, v: x.res.cellSum }];
  let run = x.res.cellSum;
  x.res.steps.forEach((s, i) => { bars.push({ t: s.dW >= 0 ? 'gain' : 'loss', l: s.short, full: `${s.id} · ${s.label}`, a: run, b: run + s.dW, v: s.dW, k: s.k, c: ctl && !x.ctl ? s.dW - ctl.res.steps[i].dW : null }); run += s.dW; });
  bars.push({ t: 'cmp', l: 'Compound.', full: 'Compounding (factors multiply)', a: run, b: run + x.res.compound, v: x.res.compound });
  bars.push({ t: 'total', l: 'Module', full: 'Module power', a: dom.lo, b: x.res.pmod, v: x.res.pmod });
  const y = (v) => mt + ph - ((v - dom.lo) / (dom.hi - dom.lo)) * ph, band = pw / bars.length, bw = Math.max(8, band * 0.62);
  const col = { total: 'var(--c-total)', gain: 'var(--c-gain)', loss: 'var(--c-loss)', cmp: 'var(--c-cmp)' };
  if (vizW(560, 86) < 460) return waterfallRows(bars, dom, col);
  const tk = ticksOf(dom.lo, dom.hi, 5);
  let g = tk.out.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--c-grid)"/><text x="${ml - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="var(--c-axis)">${+v.toFixed(1)}</text>`).join('');
  g += `<text x="${ml - 40}" y="${mt - 6}" font-size="10.5" fill="var(--c-axis)">W</text>`;
  bars.forEach((b, i) => {
    const cx = ml + band * (i + 0.5), y1 = y(Math.max(b.a, b.b)), y2 = y(Math.min(b.a, b.b)), h = Math.max(1, y2 - y1);
    g += `<rect x="${cx - bw / 2}" y="${y1}" width="${bw}" height="${h}" rx="${Math.min(3, h / 2)}" fill="${col[b.t]}"/>`;
    if (i < bars.length - 1) g += `<line x1="${cx + bw / 2}" x2="${cx + band - bw / 2}" y1="${y(b.b)}" y2="${y(b.b)}" stroke="var(--c-axis)" stroke-width="1" stroke-dasharray="2 2"/>`;
    const lab = b.t === 'total' ? f2(b.v, 1) : Math.abs(b.v) < 0.05 ? '' : sgn(b.v, 1);
    if (lab) g += `<text x="${cx}" y="${y1 - 4}" text-anchor="middle" font-size="${b.t === 'total' ? 10.5 : 9.5}" font-weight="${b.t === 'total' ? 700 : 500}" fill="var(--ink-2)">${lab}</text>`;
    g += `<text transform="translate(${cx + 3},${mt + ph + 10}) rotate(-50)" text-anchor="end" font-size="10" fill="var(--ink-2)">${esc(b.l)}</text>`;
    g += `<rect class="hit" x="${ml + band * i}" y="${mt}" width="${band}" height="${ph + mb - 4}" ${tipAttr([b.full, b.t === 'total' ? `${f2(b.v)} W` : `${sgn(b.v, 3)} W${b.k ? ` (k = ${b.k.toFixed(6)})` : ''}`, b.c != null && Math.abs(b.c) >= 0.0005 ? `Against control: ${sgn(b.c, 3)} W` : ''])}/>`;
  });
  g += `<path d="M${ml - 5},${mt + ph - 6} l10,-4 M${ml - 5},${mt + ph - 1} l10,-4" stroke="var(--c-axis)" stroke-width="1.2"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CTM waterfall from cell power to module power">${g}</svg>`;
}

// ---------- editor events ----------
let ctmRecalcT = 0;
const ctmRecalc = () => { cancelAnimationFrame(ctmRecalcT); ctmRecalcT = requestAnimationFrame(() => { const el = $('#ctm-res'); if (el && CS) el.innerHTML = ctmResults(CS.doc); }); };
function bindCtm() {
  const root = $('#modal-root');
  root.oninput = (e) => {
    const t = e.target, doc = CS && CS.doc; if (!doc) return;
    if (t.dataset.fx && t.type !== 'checkbox' && t.tagName !== 'SELECT') { doc.fixed[t.dataset.fx] = readVal(t.dataset.fx, t.value); ctmRecalc(); ctmSaveSoon(); return; }
    if (t.dataset.c && t.tagName !== 'SELECT') {
      const c = doc.cases.find((x) => x.id === t.dataset.c); if (!c) return;
      const f = t.dataset.f;
      if (f === 'name') c.name = t.value.slice(0, 60);
      else if (f === 'n' || f === 'pm' || f === 'pc') { const v = t.value.trim().replace(',', '.'); c[f] = v === '' || !Number.isFinite(+v) ? '' : +v; }
      else c.v[f] = readVal(f, t.value);
      ctmRecalc(); ctmSaveSoon(); return;
    }
    if (t.dataset.combo) { t.dataset.touched = '1'; comboCount(); }
  };
  root.onchange = (e) => {
    const t = e.target, doc = CS && CS.doc; if (!doc) return;
    if (t.dataset.fx && (t.type === 'checkbox' || t.tagName === 'SELECT')) { doc.fixed[t.dataset.fx] = readVal(t.dataset.fx, t.type === 'checkbox' ? t.checked : t.value); ctmSaveSoon(); return renderCtm(true); }
    if (t.dataset.c && t.tagName === 'SELECT') { const c = doc.cases.find((x) => x.id === t.dataset.c); if (!c) return; if (t.dataset.f === 'kind') c.kind = t.value; else c.v[t.dataset.f] = t.value; ctmSaveSoon(); return renderCtm(true); }
    if (t.dataset.ctl) { doc.ctrl = t.dataset.ctl; ctmSaveSoon(); return renderCtm(true); }
    if (t.id === 'ctm-encpos') { const old = new Set(ctmVars(doc)); doc.encPos = t.value; for (const c of doc.cases) for (const k of ctmVars(doc)) if (!old.has(k) || c.v[k] === undefined) c.v[k] = doc.fixed[k]; ctmSaveSoon(); return renderCtm(true); }
    if (t.dataset.combo) { t.dataset.touched = '1'; comboCount(); }
  };
  root.onclick = (e) => {
    const doc = CS && CS.doc; if (!doc) return;
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) { if (CS.timer) ctmSaveNow(); return closeModal(); }
    if (e.target.closest('[data-ctmback]')) { if (CS.timer) ctmSaveNow(); return openRec(CS.rec, null); }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dup) { if (doc.cases.length >= 30) return toast('A study holds up to 30 cases.'); const c = doc.cases.find((x) => x.id === b.dataset.dup); if (!c) return; const n = JSON.parse(JSON.stringify(c)); n.id = caseId(); n.name = `${c.name || 'Case'} (copy)`.slice(0, 60); n.n = n.pm = n.pc = ''; doc.cases.splice(doc.cases.indexOf(c) + 1, 0, n); ctmSaveSoon(); return renderCtm(true); }
    if (b.dataset.del) { const c = doc.cases.find((x) => x.id === b.dataset.del); if (!c || c.id === doc.ctrl) return; doc.cases = doc.cases.filter((x) => x !== c); ctmSaveSoon(); toast(`Removed “${c.name || 'case'}”.`); return renderCtm(true); }
    if (b.id === 'ctm-add') { if (doc.cases.length >= 30) return toast('A study holds up to 30 cases.'); const c0 = ctrlOf(doc); doc.cases.push({ id: caseId(), name: `Trial ${doc.cases.length}`, kind: 'trial', v: JSON.parse(JSON.stringify(c0.v)), n: '', pm: '', pc: '' }); ctmSaveSoon(); return renderCtm(true); }
    if (b.id === 'ctm-combo-go') {
      const list = comboList(), seen = new Set(doc.cases.map((c) => JSON.stringify(ctmVars(doc).map((k) => String(c.v[k])))));
      const add = list.filter((v) => !seen.has(JSON.stringify(ctmVars(doc).map((k) => String(v[k] ?? ctrlOf(doc).v[k])))));
      if (!add.length) return toast('Every one of those combinations is already a case.');
      if (doc.cases.length + add.length > 30) return toast(`That makes ${doc.cases.length + add.length} cases; a study holds up to 30. Remove a few values.`);
      const base = ctrlOf(doc).v;
      for (const v of add) { const vv = { ...base, ...v }; doc.cases.push({ id: caseId(), name: autoName(doc, vv).slice(0, 60), kind: 'scenario', v: vv, n: '', pm: '', pc: '' }); }
      ctmSaveSoon(); toast(`Added ${add.length} case${add.length === 1 ? '' : 's'} as scenarios. Switch a case to Trial once it is built and flashed.`); return renderCtm(true);
    }
    if (b.id === 'ctm-base-go') {
      const v = $('#ctm-base').value, keep = { busOpt: doc.fixed.busOpt };
      if (v === 'wb') { doc.fixed = { ...ctmFixedDefaults(doc.item) }; doc.base = engBase(); }
      else { const bs = STORE.get('ctmbase', v); if (!bs) return; doc.fixed = { ...CTM.DEFAULTS, ...bs.fixed }; doc.base = `Baseline “${bs.name}”`; if (doc.item === 'bus') doc.fixed.busOpt = keep.busOpt; }
      ctmSaveSoon(); toast(`Fixed BOM loaded from ${doc.base}. The cases keep their own ${CTM_ITEMS[doc.item].noun} specs.`); return renderCtm(true);
    }
    if (b.id === 'ctm-base-save') {
      const name = ($('#ctm-base-name').value || '').trim().slice(0, 60); if (!name) { $('#ctm-base-name').focus(); return toast('Give the baseline a name first, e.g. “G12R 620 Wp G-G”.'); }
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'baseline';
      const fx = { ...doc.fixed }; for (const k of ctmVars(doc)) fx[k] = ctrlOf(doc).v[k];
      STORE.put('ctmbase', id, { name, fixed: fx, at: new Date().toISOString(), by: whoAmI() }).then((res) => toast(res === 'fail' ? storeErr() : `Saved baseline “${name}”: the fixed BOM, with the control’s ${CTM_ITEMS[doc.item].noun}. ${res === 'local' ? 'It is kept in this browser.' : 'Everyone can start a study from it.'}`));
      doc.base = `Baseline “${name}”`; ctmSaveSoon(); return;
    }
  };
  // the combination panel starts from the control's current values each time it is opened
  const co = $('#ctm-combo');
  if (co) co.ontoggle = () => { if (!co.open || !CS) return; const c0 = ctrlOf(CS.doc); co.querySelectorAll('input[data-combo]').forEach((el) => { if (el.dataset.touched) return; const k = el.dataset.combo; if (el.type === 'checkbox') el.checked = c0.v[k] === el.value; else el.value = dispVal(k, c0.v[k]); }); comboCount(); };
  comboCount();
}
function comboCount() { const el = $('#ctm-combo-n'); if (!el || !CS) return; const n = comboList().length; el.textContent = `${n} combination${n === 1 ? '' : 's'}`; }

STORE.watch('ctm', () => {
  if (typeof renderEv === 'function' && S.view === 'ev') renderEv();
  // refresh an open evaluation card's CTM section, or the open study if someone else changed it
  const sec = $('#modal-root .ctm-sec');
  if (sec && !CS) { const r = findRec(sec.dataset.rec); if (r && CTM_KEYS[r.key]) sec.outerHTML = ctmSection(r); }
  if (CS && $('#ctm-res') && !CS.timer && !STORE.busy('ctm')) { const fresh = ctmGet(CS.id); if (fresh && fresh.at !== CS.doc.at) { CS.doc = JSON.parse(JSON.stringify(fresh)); CS.base = JSON.parse(JSON.stringify(fresh)); renderCtm(true); } }
});
STORE.watch('ctmbase', () => { const s = $('#ctm-base'); if (s) { const v = s.value; s.innerHTML = baselineOpts(); s.value = v; } });

// ===================== Production CTM tracker =====================
const PC_LINES = ['LN-4', 'LN-5', 'LN-6'];
const PC_COL = { 'LN-4': 'var(--c-hm4)', 'LN-5': 'var(--c-hm5)', 'LN-6': 'var(--c-hm6)' };
const PC = { fy: 'auto', on: { 'LN-4': true, 'LN-5': true, 'LN-6': true } };
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MON3[m - 1]} ${String(y).slice(2)}`; };
const monLong = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MON3[m - 1]} ${y}`; };
const addMon = (ym, k) => { let [y, m] = ym.split('-').map(Number); m += k; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; };
const pcUploaded = () => STORE.all('prodctm').filter((p) => PC_LINES.includes(p.line) && /^\d{4}-\d{2}$/.test(p.month || '') && Number.isFinite(+p.ctm));
// Month-wise points: the uploaded month-wise files, and for any line and month they don't cover, the month worked out
// from the daily CTM workbook (marked derived: it can't be removed here, only replaced by a newer workbook).
const pcPoints = () => { const up = pcUploaded(); if (typeof DCTM_READY === 'undefined' || !DCTM_READY) return up; const have = new Set(up.map((p) => `${p.line}|${p.month}`)); return [...up, ...dctmMonthly().filter((p) => !have.has(`${p.line}|${p.month}`))]; };
function pcFY(pts) { if (PC.fy !== 'auto') return PC.fy; const fys = [...new Set(pts.map((p) => fyOf(p.month)))].sort(); return fys.includes(curFY()) || !fys.length ? curFY() : fys[fys.length - 1]; }
const ppNums = (s) => (String(s || '').match(/\d{4,6}/g) || []).map(Number);
const labProjOf = (pp) => { const ns = ppNums(pp); if (!ns.length) return null; const i = LAB.P.findIndex((p) => ppNums(p.pp).some((n) => ns.includes(n))); return i < 0 ? null : LABR.find((x) => x.p === i) || null; };
function renderPc() {
  const root = $('#pc-root'); if (!root) return;
  const all = pcPoints(), st = STORE.state('prodctm'), fy = pcFY(all);
  const months = fy === 'ALL' ? (() => { const ms = all.map((p) => p.month).sort(); if (!ms.length) return []; const out = []; for (let m = ms[0]; m <= ms[ms.length - 1]; m = addMon(m, 1)) out.push(m); return out; })() : Array.from({ length: 12 }, (_, i) => addMon(`${fy.slice(0, 4)}-04`, i));
  const inR = all.filter((p) => months.includes(p.month)), by = (l, m) => inR.find((p) => p.line === l && p.month === m);
  const fys = [...new Set([curFY(), ...all.map((p) => fyOf(p.month))])].sort().reverse();
  const head = `<div class="pc-head"><div><h2 class="pc-h2">Line-wise CTM data</h2><span class="sub">Cell-to-module ratio of the North lines LN-4, LN-5 and LN-6: day by day from the Daily CTM Loss workbook, and month by month from it and the production files you upload · ${esc(STORE.where())}</span></div><span class="sp"></span>
    <button type="button" class="btn btn-ghost btn-sum" data-summary="ctm">Monthly summary</button><button type="button" class="btn btn-primary" id="pc-up"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" stroke-linecap="round" stroke-linejoin="round"/></svg>Upload CTM data</button></div>
    <div class="pc-ctl"><div class="seg" aria-label="Financial year">${fys.map((f) => `<button type="button" data-pcfy="${f}" aria-pressed="${fy === f}">FY ${f}${f === curFY() ? ' <small>now</small>' : ''}</button>`).join('')}<button type="button" data-pcfy="ALL" aria-pressed="${fy === 'ALL'}">All months</button></div>
    <div class="lchips" aria-label="Lines">${PC_LINES.map((l) => `<button type="button" class="lchip" data-pcl="${l}" aria-pressed="${!!PC.on[l]}"><i style="background:${PC_COL[l]}"></i>${l}</button>`).join('')}</div></div>`;
  if (!all.length) {
    root.innerHTML = `${head}${typeof DCTM_READY !== 'undefined' && DCTM_READY ? `${dctmPanel()}${bnPanel()}${pdPanel()}` : ''}<div class="callout info">${st === 'loading' ? 'Loading saved production CTM…' : st === 'slow' ? 'Saved production CTM is taking long to load; it will appear here when it arrives.' : 'No production CTM yet. Upload the month-wise CTM workbook (or CSV) of LN-4, LN-5 and LN-6. Any layout works: the tracker looks for the words CTM, the line (LN-4 / Line 4), the month or date, and the BOM and PP numbers, wherever they sit in the file.'}</div>`;
    return;
  }
  const lines = PC_LINES.filter((l) => PC.on[l]);
  const kpis = PC_LINES.map((l) => {
    const ps = inR.filter((p) => p.line === l).sort((a, b) => a.month.localeCompare(b.month)), last = ps[ps.length - 1], prev = ps[ps.length - 2];
    const avg = ps.length ? ps.reduce((a, p) => a + +p.ctm, 0) / ps.length : null;
    return `<div class="pck"><div class="t"><i style="background:${PC_COL[l]}"></i>${l}</div>${last ? `<div class="v">${pctS(+last.ctm)}</div><div class="s">${monLong(last.month)}${prev ? ` · ${sgn((last.ctm - prev.ctm) * 100)} pp vs ${monLabel(prev.month)}` : ''}</div><div class="m">${fy === 'ALL' ? 'Average of all months' : `FY ${fy} average`} ${pctS(avg)} · ${ps.length} month${ps.length === 1 ? '' : 's'}</div><div class="m" title="${esc([(last.bom || []).join(', '), (last.pp || []).join(', ')].filter(Boolean).join(' · '))}">${(last.bom || []).length ? `BOM ${esc(last.bom.join(', '))} · ` : ''}PP ${esc((last.pp || []).join(', ') || '–')}</div>` : `<div class="v">–</div><div class="s">No data ${fy === 'ALL' ? 'yet' : `in FY ${fy}`}</div>`}</div>`;
  }).join('');
  const table = `<div class="tbl-wrap"><table class="pc-t"><thead><tr><th>Month</th>${PC_LINES.map((l) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
      ${months.slice().reverse().filter((m) => PC_LINES.some((l) => by(l, m))).map((m) => `<tr><td>${monLong(m)}</td>${PC_LINES.map((l) => { const p = by(l, m); if (!p) return '<td class="na">–</td>'; const pr = by(l, addMon(m, -1)), chg = pr && (p.bom || []).join() && (pr.bom || []).join() && (p.bom || []).join() !== (pr.bom || []).join();
        return `<td><b>${pctS(+p.ctm)}</b>${chg ? '<span class="bomchg">BOM changed</span>' : ''}${p.derived ? '' : `<button type="button" class="rm" data-pcrm="${esc(p._id)}" title="Remove ${l} ${monLong(m)}">Remove</button>`}${p.derived ? '' : `<span class="meta">BOM ${esc((p.bom || []).join(', ') || '–')}</span>`}<span class="meta">PP ${(p.pp || []).length ? p.pp.map((x) => { const lr = labProjOf(x); return lr ? `<button type="button" class="pp" data-open="${esc(lr.id)}">${esc(x)}</button>` : esc(x); }).join(', ') : '–'}</span><span class="meta" title="${esc(`${p.file || ''} · ${p.where || ''}`)}">${p.derived ? `${p.n} PP-day${p.n === 1 ? '' : 's'} · from the daily CTM workbook` : `${p.n ? `${p.n} value${p.n === 1 ? '' : 's'} · ` : ''}${esc(p.file || '')}`}</span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  root.innerHTML = `${head}${typeof DCTM_READY !== 'undefined' && DCTM_READY ? `${dctmPanel()}${bnPanel()}${pdPanel()}` : ''}<h3 class="dc-h3 pc-mh">Month-wise CTM</h3><div class="pc-kpis">${kpis}</div>
    <div class="chart-card"><h4>CTM by month <small>${fy === 'ALL' ? 'all months' : `FY ${fy} (${fyLong(fy)})`} · ring: BOM changed from the month before</small></h4>${inR.some((p) => PC.on[p.line]) ? pcChart(months, lines, by) : '<p class="ctm-note">Nothing for the selected lines in this period.</p>'}</div>
    ${typeof PCT !== 'undefined' && PCT && typeof DCTM_READY !== 'undefined' && DCTM_READY ? pctCard(inR, by, table, fy === 'ALL' ? 'All months' : `FY ${fy}`) : `<div class="chart-card"><h4>Month by month</h4>${table}</div>`}`;
}
function pcChart(months, lines, by) {
  const W = vizW(1100), nar = W < 700, H = nar ? 250 : 320, ml = nar ? 48 : 54, mr = nar ? 46 : 64, mt = nar ? 14 : 20, mb = 36, pw = W - ml - mr, ph = H - mt - mb;
  const vals = months.flatMap((m) => lines.map((l) => by(l, m)).filter(Boolean).map((p) => +p.ctm));
  const mn = Math.min(...vals), mx = Math.max(...vals), pad = Math.max(0.002, (mx - mn) * 0.15), st = niceStep(mx - mn + 2 * pad, 5);
  const lo = Math.floor((mn - pad) / st) * st, hi = Math.ceil((mx + pad) / st) * st, band = pw / months.length;
  const x = (i) => ml + band * (i + 0.5), y = (v) => mt + ph - ((v - lo) / (hi - lo)) * ph;
  let g = ticksOf(lo, hi, 5).out.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--c-grid)"/><text x="${ml - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--c-axis)">${(v * 100).toFixed(st * 100 < 0.1 ? 2 : 1)} %</text>`).join('');
  const every = Math.ceil(months.length / (nar ? 5 : 14));
  months.forEach((m, i) => { if (i % every === 0) g += `<text x="${x(i)}" y="${H - mb + 18}" text-anchor="middle" font-size="11" fill="var(--c-axis)">${monLabel(m)}</text>`; });
  for (const l of lines) {
    let d = '', pen = false;
    months.forEach((m, i) => { const p = by(l, m); if (p) { d += `${pen ? 'L' : 'M'}${x(i)},${y(+p.ctm)} `; pen = true; } else pen = false; });
    g += `<path d="${d}" fill="none" stroke="${PC_COL[l]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    months.forEach((m, i) => { const p = by(l, m); if (!p) return; const pr = by(l, addMon(m, -1)), chg = pr && (p.bom || []).join() && (pr.bom || []).join() && (p.bom || []).join() !== (pr.bom || []).join();
      g += `${chg ? `<circle cx="${x(i)}" cy="${y(+p.ctm)}" r="8" fill="none" stroke="${PC_COL[l]}" stroke-width="1.5"/>` : ''}<circle cx="${x(i)}" cy="${y(+p.ctm)}" r="4.5" fill="${PC_COL[l]}" stroke="#fff" stroke-width="2"/>`; });
    const lastI = months.map((m, i) => (by(l, m) ? i : -1)).filter((i) => i >= 0).pop();
    if (lastI != null) g += `<text x="${x(lastI) + 10}" y="${y(+by(l, months[lastI]).ctm) + 4}" font-size="11.5" font-weight="700" fill="var(--ink)">${l}</text>`;
  }
  months.forEach((m, i) => {
    const ps = lines.map((l) => [l, by(l, m)]).filter(([, p]) => p); if (!ps.length) return;
    g += `<rect class="hit" x="${ml + band * i}" y="${mt}" width="${band}" height="${ph}" tabindex="0" ${tipAttr([monLong(m), ...ps.map(([l, p]) => `${l}: ${pctS(+p.ctm)}${p.n ? ` (${p.n} value${p.n === 1 ? '' : 's'})` : ''} · BOM ${(p.bom || []).join(', ') || '–'} · PP ${(p.pp || []).join(', ') || '–'}`)])}/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Production CTM by month for ${lines.join(', ')}">${g}</svg>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('#pc-root button'); if (!b) return;
  if (b.dataset.pcfy) { PC.fy = b.dataset.pcfy; renderPc(); }
  else if (b.dataset.pcl) { PC.on[b.dataset.pcl] = !PC.on[b.dataset.pcl]; renderPc(); }
  else if (b.id === 'pc-up') openPcUpload(b);
  else if (b.dataset.pcrm) { const id = b.dataset.pcrm, p = STORE.get('prodctm', id); if (!p) return; STORE.del('prodctm', id).then((r) => toast(r === 'fail' ? storeErr() : `Removed ${p.line} ${monLong(p.month)}.`)); }
});
STORE.watch('prodctm', () => { renderPc(); });

// ---------- reading uploaded files (xlsx / csv), in the browser ----------
async function inflateRaw(u8) { const ds = new DecompressionStream('deflate-raw'); return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer()); }
async function unzipBrowser(buf) {
  const b = new Uint8Array(buf), dv = new DataView(buf); let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a valid .xlsx file');
  const count = dv.getUint16(e + 10, true), out = {}, dec = new TextDecoder();
  for (let i = 0, p = dv.getUint32(e + 16, true); i < count && dv.getUint32(p, true) === 0x02014b50; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen)), start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    out[name] = { method, raw: b.subarray(start, start + csize) };
    p += 46 + nlen + elen + clen;
  }
  const bytes = async (n) => { const f = out[n]; return !f ? null : f.method === 0 ? f.raw : f.method === 8 ? new Uint8Array(await inflateRaw(f.raw)) : null; };
  return { names: Object.keys(out), bytes, async text(n) { const u = await bytes(n); return u ? dec.decode(u) : null; } };
}
const xDec = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()] ?? m));
const xAttrs = (s) => { const o = {}; for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = xDec(m[2]); return o; };
const xRuns = (x) => { let o = ''; for (const m of x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) o += xDec(m[1]); return o; };
const serialToIso = (v) => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000)); return d.toISOString().slice(0, 10); };
async function readXlsxBrowser(buf) {
  const z = await unzipBrowser(buf), wb = await z.text('xl/workbook.xml'); if (!wb) throw new Error('not a valid .xlsx file');
  const rels = {}; for (const m of ((await z.text('xl/_rels/workbook.xml.rels')) || '').matchAll(/<Relationship\b([^>]*)\/?>/g)) { const a = xAttrs(m[1]); rels[a.Id] = a.Target.startsWith('/') ? a.Target.slice(1) : 'xl/' + a.Target.replace(/^\.\//, ''); }
  const shared = []; const ss = await z.text('xl/sharedStrings.xml'); if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) shared.push(m[1] ? xRuns(m[1]) : '');
  // date styles: built-in date formats and custom formats with d / m / y outside quotes
  const sty = (await z.text('xl/styles.xml')) || '', fmts = {};
  for (const m of sty.matchAll(/<numFmt\b([^>]*)\/?>/g)) { const a = xAttrs(m[1]); fmts[a.numFmtId] = a.formatCode || ''; }
  const isDateFmt = (id) => { id = +id; if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true; const c = fmts[id]; if (!c) return false; const s = c.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return /[dmy]/i.test(s) && !/^[#0.,%\s]*$/.test(s); };
  const xfs = []; const cx = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(sty); if (cx) for (const m of cx[1].matchAll(/<xf\b([^>]*)\/?>/g)) xfs.push(isDateFmt(xAttrs(m[1]).numFmtId || 0));
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const a = xAttrs(m[1]), xml = rels[a['r:id']] && (await z.text(rels[a['r:id']])); if (!xml) continue;
    const rows = []; let rn = -1;
    for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const ra = xAttrs(rm[1]); rn = ra.r ? +ra.r - 1 : rn + 1; let cn = -1;
      for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ca = xAttrs(cm[1]), pos = /^([A-Z]+)(\d+)$/.exec(ca.r || ''); cn = pos ? [...pos[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cn + 1;
        const body = cm[2] || '', v = /<v>([\s\S]*?)<\/v>/.exec(body); let val = '';
        if (ca.t === 's') val = v ? shared[+v[1]] ?? '' : ''; else if (ca.t === 'inlineStr') val = xRuns(body); else if (ca.t === 'b') val = v ? (v[1] === '1' ? 'TRUE' : 'FALSE') : ''; else if (ca.t === 'str' || ca.t === 'e') val = v ? xDec(v[1]) : '';
        else if (v) { const n = +xDec(v[1]); val = Number.isFinite(n) && ca.s && xfs[+ca.s] && n > 20000 && n < 80000 ? serialToIso(n) : String(Number.isFinite(n) ? +n.toPrecision(12) : xDec(v[1])); }
        if (val !== '') (rows[rn] ||= [])[cn] = String(val);
      }
    }
    sheets.push({ name: a.name, grid: rows.map((r) => (r ? Array.from(r, (x) => x || '') : [])) });
  }
  return sheets;
}
function readCsv(text) {
  const rows = [[]]; let f = '', q = false, i = 0; const delim = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; } else if (ch === '"') q = true; else if (ch === delim) { rows[rows.length - 1].push(f); f = ''; } else if (ch === '\n') { rows[rows.length - 1].push(f.replace(/\r$/, '')); rows.push([]); f = ''; } else f += ch; }
  rows[rows.length - 1].push(f); return [{ name: 'CSV', grid: rows }];
}

// ---------- finding CTM values by keyword, whatever the layout ----------
const RX = {
  ctm: /\bC\s?T\s?M\b|cell[\s-]*to[\s-]*module|\bC2M\b/i,
  skip: /target|\bplan(?:ned)?\b|budget|\bstd\b|standard|\bspec|limit|goal|\b[ul]cl\b|\bmin(?:imum)?\b|\bmax(?:imum)?\b|deviation|\bvar(?:iance)?\b|\bdelta\b|\bdiff/i,
  sum: /^\s*(grand\s+)?(total|average|avg\.?|mean|overall|cumulative|ytd|mtd|summary)\b/i,
  loss: /loss/i,
  lineCol: /\bline\b|\bHM\b|\bassembly\b/i,
  dateCol: /date|month|period|\bmon\b|week|\bday\b|year/i,
  bomCol: /\bBOM\b/i,
  ppCol: /\bPP\b|\bP\.P\.|production\s*plan/i,
  pp: /\bPP[\s\-_/#:.]*(\d{4,6}(?:\s*\/\s*\d{3,6})*)/gi,
  bomInline: /\bBOM\s*(?:no\.?|number|code|id|rev(?:ision)?)?\s*[:#=\-]\s*([A-Za-z0-9][\w\-/.]{1,40})/i,
};
function lineIn(s) {
  s = String(s || '');
  let m = /\bHM[\s\-_.]*0?(\d{1,2})(?!\d)/i.exec(s) || /\bline[\s\-_#.]*(?:no\.?\s*)?0?(\d{1,2})(?!\d)/i.exec(s) || /^\s*L[\s\-]?0?([4-6])\s*$/i.exec(s);
  if (!m) return null; const n = +m[1]; return n >= 4 && n <= 6 ? `LN-${n}` : `other:${n}`;
}
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const ym = (y, m) => (y >= 2000 && y < 2100 && m >= 1 && m <= 12 ? `${y}-${String(m).padStart(2, '0')}` : null);
function monthIn(s, isDateCol) {
  s = String(s || '').trim(); if (!s) return null; let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return { ym: ym(+m[1], +m[2]) };
  if ((m = /\b(20\d{2})[-/.](0?[1-9]|1[0-2])\b(?![-/.]\d)/.exec(s))) return { ym: ym(+m[1], +m[2]) };
  if ((m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/.exec(s))) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return { ym: ym(y, +m[2]) }; }
  if ((m = /\b(0?[1-9]|1[0-2])[-/.](20\d{2})\b/.exec(s))) return { ym: ym(+m[2], +m[1]) };
  if ((m = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?[\s\-'’_,./]*(\d{4}|\d{2})?(?!\d)/i.exec(s))) {
    const mo = MONTHS[m[1].toLowerCase()] || MONTHS[m[1].toLowerCase().slice(0, 3)]; if (!mo) return null;
    if (m[2]) { const y = m[2].length === 2 ? 2000 + +m[2] : +m[2]; return { ym: ym(y, mo) }; }
    return { mo };
  }
  if (isDateCol && /^\d{5}(\.\d+)?$/.test(s) && +s > 36000 && +s < 73000) return { ym: serialToIso(+s).slice(0, 7) };
  return null;
}
function yearFor(mo, ctx) {
  const f = /FY\s*'?(\d{2}|\d{4})\s*[-–/]\s*'?(\d{2,4})/i.exec(ctx || '');
  if (f) { let a = +f[1]; if (a < 100) a += 2000; return mo >= 4 ? a : a + 1; }
  const y = /\b(20\d{2})\b/.exec(ctx || ''); if (y) return +y[1];
  const t = today(), ty = +t.slice(0, 4), tm = +t.slice(5, 7); return mo <= tm ? ty : ty - 1;
}
function numIn(s) { const t = String(s || '').trim().replace(/,/g, ''); const m = /^([-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?)\s*(%)?$/i.exec(t); return m ? { v: +m[1], pct: !!m[2] } : null; }
function ctmVal(n, loss) { if (!n) return null; let f = n.pct || Math.abs(n.v) > 1.5 ? n.v / 100 : n.v; if (loss) f = 1 - f; return f >= 0.8 && f <= 1.1 ? f : null; }
const A1 = (r, c) => { let s = '', n = c + 1; while (n) { const k = (n - 1) % 26; s = String.fromCharCode(65 + k) + s; n = Math.floor((n - 1) / 26); } return s + (r + 1); };

const ppList = (t) => [...String(t || '').matchAll(RX.pp)].map((m) => `PP${m[1].replace(/\s+/g, '')}`);
function pcExtract(file, sheets, opt) {
  const out = [], warn = [], seen = new Set(), fileCtx = file;
  let other = 0;
  for (const sh of sheets) {
    const G = sh.grid, H = G.length, Wd = G.reduce((w, r) => Math.max(w, r.length), 0), T = (r, c) => (r >= 0 && c >= 0 && G[r] && G[r][c] != null ? String(G[r][c]).trim() : '');
    const isTxt = (s) => s !== '' && !numIn(s) && !/^\d{4}-\d{2}-\d{2}$/.test(s);
    const top = Array.from({ length: Math.min(6, H) }, (_, r) => Array.from({ length: Wd }, (_, c) => T(r, c)).join(' ')).join(' ');
    const sheetCtm = RX.ctm.test(sh.name) || RX.ctm.test(top) || RX.ctm.test(file);
    const ctxSheet = `${sh.name} ${top}`;
    // sheet-wide BOM / PP: a label cell with the value beside or below it, or written inline
    const sheetVal = (label, inline) => { for (let r = 0; r < Math.min(H, 40); r++) for (let c = 0; c < Wd; c++) { const t = T(r, c); if (!t || RX.ctm.test(t)) continue; const m = inline && inline.exec(t); if (m) return m[1]; if (!label.test(t)) continue; const nx = T(r, c + 1) || T(r + 1, c); if (nx && !label.test(nx) && nx.length < 60) return nx; } return ''; };
    const sheetBom = opt.bompp ? sheetVal(/^\s*BOM\b\s*(no\.?|number|code|id|rev(ision)?)?\s*[:#.]?\s*$/i, RX.bomInline) : '';
    const sheetPP = opt.bompp ? sheetVal(/^\s*(PP\b\s*(no\.?|number|nos?\.?)?|production\s*plan(\s*no\.?)?)\s*[:#.]?\s*$/i, /\b(PP[\s\-_/#:.]*\d{4,6}(?:\s*\/\s*\d{3,6})*)/i) : '';
    const anchors = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < Wd; c++) {
      const t = T(r, c); if (!isTxt(t)) continue;
      const isC = RX.ctm.test(t) && !RX.skip.test(t), ln = lineIn(t);
      if (isC || (ln && sheetCtm && t.length <= 40)) anchors.push({ r, c, t, isC, loss: isC && RX.loss.test(t), ln });
    }
    for (const a of anchors) for (const dir of ['down', 'right']) {
      const run = []; let blanks = 0, bad = 0;
      for (let k = 1; k < 2000; k++) {
        const r = dir === 'down' ? a.r + k : a.r, c = dir === 'down' ? a.c : a.c + k;
        if (r >= H || c >= Wd) break;
        const t = T(r, c);
        if (!t) { if (++blanks > 3) break; continue; }
        blanks = 0;
        const n = numIn(t); if (!n) break;
        const v = ctmVal(n, a.loss); if (v == null) { if (++bad > 2) break; continue; }
        bad = 0; run.push({ r, c, v });
      }
      if (!run.length) continue;
      for (const p of run) {
        const key = `${sh.name}|${p.r},${p.c}`; if (seen.has(key)) continue;
        const hdr = (pos) => (dir === 'down' ? [T(a.r, pos), T(a.r - 1, pos)] : [T(pos, a.c), T(pos, a.c - 1)]).filter(Boolean).join(' ');
        const rec = (pos) => (dir === 'down' ? T(p.r, pos) : T(pos, p.c));
        const span = dir === 'down' ? Wd : H, field = (re, not) => { for (let i = 0; i < span; i++) { if (i === (dir === 'down' ? a.c : a.r)) continue; const h = hdr(i); if (h && re.test(h) && !(not && not.test(h))) { const v = rec(i); if (v) return v; } } return ''; };
        // the label of this value's record: the row label (values going down) or the column heading (values going right)
        const cross = []; if (dir === 'down') { for (let c = p.c - 1; c >= 0; c--) { const t = T(p.r, c); if (isTxt(t)) cross.push(t); } } else { for (let r = p.r - 1; r >= 0 && cross.length < 4; r--) { const t = T(r, p.c); if (t && !numIn(t)) cross.push(t); } }
        const recAll = Array.from({ length: span }, (_, i) => rec(i)).filter(Boolean);
        if (!a.isC) { const lab = cross.find((t) => !lineIn(t) && !monthIn(t)); if (lab && !RX.ctm.test(lab)) continue; }
        if (cross.some((t) => RX.skip.test(t))) continue;
        const summary = recAll.some((t) => RX.sum.test(t)) || cross.some((t) => RX.sum.test(t));
        seen.add(key);
        // line
        let line = lineIn(field(RX.lineCol, RX.ctm)) || a.ln || null, how = [];
        if (!line) { for (let c = a.c; c >= 0 && !line; c--) line = lineIn(T(a.r - 1, c)) || lineIn(T(a.r - 2, c)); }
        if (!line) for (const t of cross) if ((line = lineIn(t))) break;
        if (!line) for (const t of recAll) if ((line = lineIn(t))) break;
        if (!line) line = lineIn(sh.name) || lineIn(file) || (opt.line !== 'auto' ? opt.line : null);
        if (line && line.startsWith('other:')) { other++; continue; }
        // month
        let mo = monthIn(field(RX.dateCol), true) || null;
        if (!mo) for (const t of cross) if ((mo = monthIn(t))) break;
        if (!mo) mo = monthIn(a.t);
        if (!mo) for (const t of recAll) if ((mo = monthIn(t))) break;
        if (!mo) for (let r = a.r - 1; r >= Math.max(0, a.r - 3) && !mo; r--) mo = monthIn(T(r, a.c));
        if (!mo) mo = monthIn(sh.name) || monthIn(file) || null;
        let month = mo && mo.ym ? mo.ym : mo && mo.mo ? ym(yearFor(mo.mo, `${ctxSheet} ${file}`), mo.mo) : null;
        if (!month && opt.month) month = opt.month;
        // BOM and PP
        let bom = '', pp = [];
        if (opt.bompp) {
          bom = field(RX.bomCol, RX.ctm) || ''; if (!bom) { for (const t of recAll) { const m = RX.bomInline.exec(t); if (m) { bom = m[1]; break; } } }
          if (!bom) bom = sheetBom;
          const ppTxt = field(RX.ppCol, RX.ctm); pp = ppList(`${ppTxt} ${recAll.join(' ')}`);
          if (!pp.length && ppTxt) pp = [ppTxt.slice(0, 40)];
          if (!pp.length && sheetPP) pp = ppList(sheetPP).length ? ppList(sheetPP) : [sheetPP.slice(0, 40)];
        }
        out.push({ file, sheet: sh.name, ref: A1(p.r, p.c), ctm: p.v, line, month, bom: String(bom).slice(0, 60), pp: [...new Set(pp)].slice(0, 6), summary, aid: `${sh.name}|${a.r},${a.c}|${dir}` });
      }
    }
  }
  // averages and totals rows count only when the sheet has no individual values for that line and month
  const keyOf = (p) => `${p.line}|${p.month}`, plain = out.filter((p) => !p.summary), hasPlain = new Set(plain.map(keyOf)), runPlain = new Set(plain.map((p) => p.aid));
  const kept = out.filter((p) => !p.summary || (!hasPlain.has(keyOf(p)) && !runPlain.has(p.aid)));
  if (other) warn.push(`${other} value${other === 1 ? '' : 's'} for lines other than LN-4, LN-5 and LN-6 left out.`);
  if (!out.length) warn.push(`No CTM values found in ${file}. The tracker looks for a heading with “CTM” (or a sheet or file named CTM with line headings such as LN-4) and numbers between 80 % and 110 % next to it.`);
  return { points: kept, warn };
}
function pcGroup(points) {
  const g = new Map();
  for (const p of points) {
    const k = `${p.line || '?'}|${p.month || '?'}`; if (!g.has(k)) g.set(k, { line: p.line || '', month: p.month || '', vals: [], bom: new Map(), pp: new Map(), refs: [], files: new Set(), keep: true });
    const x = g.get(k); x.vals.push(p.ctm); if (p.bom) x.bom.set(p.bom, (x.bom.get(p.bom) || 0) + 1); p.pp.forEach((q) => x.pp.set(q, (x.pp.get(q) || 0) + 1)); x.refs.push(`${p.sheet}!${p.ref}`); x.files.add(p.file);
  }
  return [...g.values()].map((x) => ({ line: x.line, month: x.month, ctm: x.vals.reduce((a, b) => a + b, 0) / x.vals.length, n: x.vals.length, bom: [...x.bom.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, 4).join(', '), pp: [...x.pp.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, 6).join(', '), where: refSummary(x.refs), file: [...x.files].join(', '), keep: !!(x.line && x.month) }))
    .sort((a, b) => (a.line || 'z').localeCompare(b.line || 'z') || (a.month || 'z').localeCompare(b.month || 'z'));
}
function refSummary(refs) { const bySheet = {}; refs.forEach((r) => { const [s, c] = r.split('!'); (bySheet[s] ||= []).push(c); }); return Object.entries(bySheet).map(([s, cs]) => `${s}!${cs.length > 3 ? `${cs[0]}…${cs[cs.length - 1]} (${cs.length})` : cs.join(',')}`).join('; '); }

// ---------- upload dialog ----------
const PU = { files: [], groups: [], warn: [], opt: { line: 'auto', month: '', bompp: true }, busy: false };
function openPcUpload(from) {
  opener = from || opener; Object.assign(PU, { files: [], groups: [], warn: [], busy: false });
  renderPcUpload(); document.body.classList.add('md-open'); $('#pu-drop').focus();
}
function renderPcUpload() {
  const ex = (g) => g.line && g.month && STORE.get('prodctm', `${g.line}_${g.month}`);
  const nKeep = PU.groups.filter((g) => g.keep && g.line && g.month).length;
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal ctm-viz" role="dialog" aria-modal="true" aria-labelledby="md-t" style="width:min(1100px,100%)">
    <div class="bt-head"><div class="bt-ttl"><h2 id="md-t">Upload production CTM</h2><div class="sub">LN-4, LN-5 and LN-6 · .xlsx, .xlsm or .csv · read in your browser</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll"><div class="ctm-wrap">
      <label class="up-drop" id="pu-drop" tabindex="0" role="button" aria-controls="pu-file"><b>Choose or drop the month-wise CTM files</b><small>One file or several. Any layout: daily logs, month-by-line tables, one sheet per line or per month.</small><input type="file" id="pu-file" accept=".xlsx,.xlsm,.csv" multiple hidden></label>
      <div class="up-opts">
        <label>Line, if a file doesn’t say<select id="pu-line"><option value="auto">Find it in the file</option>${PC_LINES.map((l) => `<option value="${l}"${PU.opt.line === l ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Month, if a file doesn’t say<input type="month" id="pu-month" value="${esc(PU.opt.month)}"></label>
        <label>BOM and PP numbers<span class="fx-chk"><input type="checkbox" id="pu-bompp"${PU.opt.bompp ? ' checked' : ''}> Fetch them from the same rows, or the sheet</span></label>
      </div>
      ${PU.busy ? '<p class="ctm-note">Reading…</p>' : ''}
      ${PU.files.length ? `<ul class="up-files">${PU.files.map((f) => `<li>${esc(f.name)} · ${f.sheets ? `${f.sheets.length} sheet${f.sheets.length === 1 ? '' : 's'}` : esc(f.err || '')}</li>`).join('')}</ul>` : ''}
      ${PU.warn.map((w) => `<p class="up-warn">${esc(w)}</p>`).join('')}
      ${PU.groups.length ? `<div class="tbl-wrap"><table class="res-t up-prev"><thead><tr><th>Use</th><th>Line</th><th>Month</th><th class="n">CTM, %</th><th class="n">Values</th><th>BOM</th><th>PP</th><th>Found in</th><th>In the tracker</th></tr></thead><tbody>
        ${PU.groups.map((g, i) => { const e = ex(g); return `<tr><td><input type="checkbox" data-pu="${i}" data-k="keep"${g.keep ? ' checked' : ''} aria-label="Use this row"></td>
          <td><select data-pu="${i}" data-k="line" aria-label="Line"><option value="">Pick…</option>${PC_LINES.map((l) => `<option${g.line === l ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><input type="month" data-pu="${i}" data-k="month" value="${esc(g.month)}" aria-label="Month"></td>
          <td class="n"><input type="text" inputmode="decimal" data-pu="${i}" data-k="ctm" value="${(g.ctm * 100).toFixed(3)}" style="width:80px;text-align:right" aria-label="CTM %"></td><td class="n">${g.n}</td>
          <td><input type="text" data-pu="${i}" data-k="bom" value="${esc(g.bom)}" style="width:130px" aria-label="BOM"></td><td><input type="text" data-pu="${i}" data-k="pp" value="${esc(g.pp)}" style="width:130px" aria-label="PP"></td>
          <td><span class="meta" title="${esc(g.file)}">${esc(g.where)}</span></td><td>${!g.line || !g.month ? '<span class="dn">Pick line and month</span>' : e ? `Replaces ${pctS(+e.ctm)}` : 'New'}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="ctm-bar"><span class="ctm-note">${PU.groups.length} line-month${PU.groups.length === 1 ? '' : 's'} found; several values for the same line and month are averaged. Check them, then save.</span><span class="sp"></span><button type="button" class="btn btn-primary" id="pu-save"${nKeep ? '' : ' disabled'}>Save ${nKeep} to the tracker</button></div>` : ''}
    </div></div></div></div>`;
  bindPcUpload();
}
async function puRead(fileList) {
  PU.busy = true; renderPcUpload();
  for (const f of fileList) {
    const rec = { name: f.name, sheets: null, err: '' };
    try {
      if (/\.xls$/i.test(f.name)) throw new Error('old .xls format: save it as .xlsx first');
      rec.sheets = /\.csv$/i.test(f.name) ? readCsv(await f.text()) : await readXlsxBrowser(await f.arrayBuffer());
    } catch (e) { rec.err = `couldn’t read it (${e.message || e})`; }
    PU.files.push(rec);
  }
  PU.busy = false; puExtract();
}
function puExtract() {
  const pts = [], warn = [];
  for (const f of PU.files) { if (!f.sheets) { warn.push(`${f.name}: ${f.err}`); continue; } const r = pcExtract(f.name, f.sheets, PU.opt); pts.push(...r.points); warn.push(...r.warn); }
  PU.groups = pcGroup(pts); PU.warn = warn;
  const miss = PU.groups.filter((g) => !g.line || !g.month).length;
  if (miss) PU.warn.push(`${miss} row${miss === 1 ? '' : 's'} without a line or month: pick them below, or set the defaults above.`);
  renderPcUpload();
}
function bindPcUpload() {
  const root = $('#modal-root'), drop = $('#pu-drop');
  root.onclick = (e) => {
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) return closeModal();
    if (e.target.closest('#pu-save')) return puSave();
  };
  root.onchange = (e) => {
    const t = e.target;
    if (t.id === 'pu-file' && t.files.length) return puRead([...t.files]);
    if (t.id === 'pu-line') { PU.opt.line = t.value; return PU.files.length ? puExtract() : null; }
    if (t.id === 'pu-month') { PU.opt.month = t.value; return PU.files.length ? puExtract() : null; }
    if (t.id === 'pu-bompp') { PU.opt.bompp = t.checked; return PU.files.length ? puExtract() : null; }
    if (t.dataset.pu != null) {
      const g = PU.groups[+t.dataset.pu], k = t.dataset.k; if (!g) return;
      if (k === 'keep') g.keep = t.checked; else if (k === 'ctm') { const n = numIn(t.value); const v = n ? ctmVal({ v: n.v, pct: true }, false) : null; if (v == null) { toast('Enter the CTM in %, between 80 and 110.'); t.value = (g.ctm * 100).toFixed(3); return; } g.ctm = v; }
      else g[k] = t.value.trim().slice(0, 60);
      if (k === 'line' || k === 'month') { if (g.line && g.month) g.keep = true; return renderPcUpload(); }
      const btn = $('#pu-save'), n = PU.groups.filter((x) => x.keep && x.line && x.month).length; if (btn) { btn.disabled = !n; btn.textContent = `Save ${n} to the tracker`; }
    }
  };
  if (drop) {
    drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#pu-file').click(); } };
    root.ondragover = (e) => { if (e.target.closest('#pu-drop')) { e.preventDefault(); drop.classList.add('over'); } };
    root.ondragleave = () => drop.classList.remove('over');
    root.ondrop = (e) => { if (!e.target.closest('#pu-drop')) return; e.preventDefault(); drop.classList.remove('over'); const fs = [...(e.dataTransfer.files || [])]; if (fs.length) puRead(fs); };
  }
}
async function puSave() {
  const rows = PU.groups.filter((g) => g.keep && g.line && g.month); if (!rows.length) return;
  const at = new Date().toISOString(), by = whoAmI(), split = (s) => String(s || '').split(/\s*,\s*/).filter(Boolean);
  // same line and month picked twice: average them
  const m = new Map(); for (const g of rows) { const k = `${g.line}_${g.month}`; const x = m.get(k); if (x) { x.ctm = (x.ctm * x.n + g.ctm * g.n) / (x.n + g.n); x.n += g.n; x.bom = [...new Set([...x.bom, ...split(g.bom)])]; x.pp = [...new Set([...x.pp, ...split(g.pp)])]; } else m.set(k, { line: g.line, month: g.month, ctm: +g.ctm.toFixed(6), n: g.n, bom: split(g.bom), pp: split(g.pp), file: g.file.slice(0, 200), where: g.where.slice(0, 300), at, by }); }
  closeModal();
  let fail = 0; for (const [id, d] of m) { const r = await STORE.put('prodctm', id, d); if (r === 'fail') fail++; }
  const ms = [...m.values()].map((d) => d.month).sort();
  if (ms.length && PC.fy !== 'ALL' && fyOf(ms[ms.length - 1]) !== pcFY(pcPoints())) PC.fy = fyOf(ms[ms.length - 1]);
  renderPc();
  toast(fail ? storeErr() : `Saved ${m.size} line-month${m.size === 1 ? '' : 's'} (${monLong(ms[0])}${ms.length > 1 ? ` to ${monLong(ms[ms.length - 1])}` : ''}). ${STORE.mode === 'local' ? 'Kept in this browser.' : 'Everyone with access now sees them.'}`);
}

// ---------- for Ask Agent ----------
function ctmForAI() {
  return {
    ctmStudies: STORE.all('ctm').map(ctmNorm).filter(Boolean).map((d) => { const rs = ctmRun(d), ctl = rs.find((x) => x.ctl) || rs[0]; return { evaluation: d.rec, material: d.recItem, itemUnderEvaluation: CTM_ITEMS[d.item]?.label, cases: rs.map((x) => ({ name: x.c.name, kind: x.ctl ? 'control' : x.c.kind, spec: x.c.v, expectedModulePowerW: +x.res.pmod.toFixed(2), expectedCTM: +x.res.ctm.toFixed(5), vsControlW: +(x.res.pmod - ctl.res.pmod).toFixed(2), measuredPmaxW: x.meas ? x.meas.p : null, measuredCTM: x.meas ? +x.meas.ctm.toFixed(5) : null })) }; }),
    evaluationProgress: R.map((r) => { const g = progOf(r); return { id: r.id, material: r.item, step: g.cur > 7 ? 'all 7 done' : `${g.cur} of 7: ${PSTEPS[g.cur - 1][0]}`, evidence: g.ev.slice(1, 8) }; }),
    productionCTM: pcPoints().sort((a, b) => a.month.localeCompare(b.month) || a.line.localeCompare(b.line)).map((p) => ({ line: p.line, month: p.month, ctm: +(+p.ctm).toFixed(5), values: p.n, bom: p.bom, pp: p.pp })),
  };
}
