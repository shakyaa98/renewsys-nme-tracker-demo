// ===================== Minutes of the Wednesday review (MoM) =====================
// A compact A4 record of a review, from the tracker's data and the review saved in meetings/<date>:
// 1. the in-house tests running, 2. what comes next, 3. the action points agreed per vendor (one per line of the
// vendor's "Actions agreed today"), with attendees and general points. Preview, PDF (one or more pages) and plain text.
const MOM = { date: '', busy: false, t: 0 };
const MOM_OWNERS = /^(purchase|r&d|r & d|rnd|iqc|qa|quality|stores?|rm stores?|vendor|supplier|production|engineering|planning|accounts)\b/i;
const MOM_DUE = /\bby\s+((?:mon|tues|wednes|thurs|fri|satur|sun)day|next week|eow|end of (?:the )?(?:week|month)|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}|\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?)/i;
const momRes = { pass: '#0aac23', done: '#0aac23', fail: '#dc3c3d', run: '#00AEEF', word: '#7d8f9b', plan: '#DCE5EA' };
function momDates() {
  const ds = mtDocs().map((d) => d._id).reverse(), t = today();
  return ds.includes(t) ? ds : [t, ...ds];
}
function momActions(doc, base, vs) {
  const name = (k) => (vs.find((v) => v.k === k) || {}).name || (k === '?' ? 'Supplier not named' : k), out = [];
  const lines = (txt) => String(txt || '').split(/\n+/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const item = (k, l, open) => { const o = MOM_OWNERS.exec(l), d = MOM_DUE.exec(l); return { k, vendor: name(k), text: l, owner: o ? o[1].replace(/^r ?& ?d$|^rnd$/i, 'R&D').replace(/^\w/, (c) => c.toUpperCase()) : '', due: d ? d[1] : '', open }; };
  const now = (doc && doc.notes) || {}, prev = (base && base.notes) || {};
  Object.keys(now).forEach((k) => lines(now[k]).forEach((l) => out.push(item(k, l, ''))));
  Object.keys(prev).filter((k) => !now[k]).forEach((k) => lines(prev[k]).forEach((l) => out.push(item(k, l, base._id))));
  return out;
}
function momData(date) {
  const doc = STORE.get('meetings', date) || null, base = mtBase(date), vs = mtVendors(date), nextRev = addDays(date, 7);
  const items = vs.flatMap((v) => v.items.map((x) => ({ ...x, v })));
  const st = (x) => progOf(x.r).cur;
  const inTest = items.filter((x) => x.r.st === 'test').sort((a, b) => a.v.name.localeCompare(b.v.name) || a.r.item.localeCompare(b.r.item));
  const endOf = (r) => (r.rec && plan(r) ? addDays(r.rec, plan(r)) : '');
  const horizon = addDays(nextRev, 7);
  const finishing = inTest.filter((x) => { const e = endOf(x.r); return e && e >= date && e <= horizon; }).sort((a, b) => endOf(a.r).localeCompare(endOf(b.r)));
  const overdue = inTest.filter((x) => { const e = endOf(x.r); return e && e < date; });
  const starting = items.filter((x) => mtWaiting(x.r) && st(x) >= 3).sort((a, b) => days(b.r.rec, date) - days(a.r.rec, date));
  const deciding = items.filter((x) => mtDue(x.r)).sort((a, b) => a.v.name.localeCompare(b.v.name));
  const awaited = items.filter((x) => mtWaiting(x.r) && st(x) <= 2);
  const moved = items.filter((x) => x.moves.length);
  const passed = moved.reduce((a, x) => a + x.moves.reduce((s, m) => s + (+((/(\d+) tests? passed/.exec(m) || [])[1] || 0)), 0), 0);
  const failed = moved.reduce((a, x) => a + x.moves.reduce((s, m) => s + (+((/(\d+) tests? failed/.exec(m) || [])[1] || 0)), 0), 0);
  const requests = mtReqsFor(date), nextTests = (r) => { const ts = tests(r).filter((t) => t.res === 'plan'); if (ts.length) return ts.slice(0, 2).map((t) => t.n.replace(/ with 1\.5 × Impp/i, '').replace(/\s*\(.*\)$/, '')).join(', ') + (ts.length > 2 ? ` +${ts.length - 2}` : ''); const m = MATRIX[r.key]; return m && r.key !== 'unk' ? `${m.t.length} matrix tests, ${m.days} d` : 'test plan to be set'; };
  return { date, doc, base, vs, nextRev, inTest, finishing, overdue, requests, nextTests, starting, deciding, awaited, moved, passed, failed, endOf, horizon, actions: momActions(doc, base, vs) };
}
// ---------- the pages ----------
class MomDoc {
  constructor(D) { this.D = D; this.pages = []; this.add(); }
  add() {
    const pg = new RptPage(), im = rptImages().logo, first = !this.pages.length, D = this.D;
    if (im) { const h = first ? 30 : 20, w = h * im.ratio; pg.img(RPT_W - R_M - w, first ? 26 : 22, w, h, 'logo'); }
    if (first) {
      pg.text(R_M, 44, 'Minutes of meeting', { size: 17, bold: true });
      pg.text(R_M, 60, `NME evaluations · weekly review with Purchase · ${mtWdY(D.date)}`, { size: 9, color: RC.muted });
      pg.rect(R_M, 70, R_CW, 2, { fill: RC.brand }); this.y = 82;
    } else {
      pg.text(R_M, 36, `Minutes of meeting · ${mtWdY(D.date)} (continued)`, { size: 10, bold: true, color: RC.ink2 });
      pg.rect(R_M, 46, R_CW, 1.2, { fill: RC.brand }); this.y = 58;
    }
    this.pages.push(pg); this.pg = pg;
  }
  need(h) { if (this.y + h > RPT_H - 50) { this.add(); return true; } return false; }
  finish() {
    const n = this.pages.length;
    this.pages.forEach((pg, i) => {
      const fy = RPT_H - 30;
      pg.line(R_M, fy - 10, RPT_W - R_M, fy - 10, { color: RC.line });
      pg.text(R_M, fy, `Department of Innovations (R&D), Example Solar · from the NME tracker, ${dIN(today())} · internal`, { size: 6.8, color: RC.muted });
      pg.text(RPT_W - R_M, fy, `Page ${i + 1} of ${n}`, { size: 6.8, color: RC.muted, align: 'right' });
    });
    return this.pages;
  }
}
function momSec(M, title, note, minH = 40) { M.need(22 + minH); M.y = rptSec(M.pg, R_M, M.y, R_CW, title, note); }
function momDots(pg, x, y, r) { const g = progOf(r); PSTEPS.forEach((_, i) => { const k = i + 1, cx = x + i * 6.4 + 2.4; if (k <= g.up) pg.circle(cx, y, 2.3, { fill: RC.brand }); else if (k === g.cur) pg.circle(cx, y, 2, { stroke: RC.brand, lw: 1, fill: '#fff' }); else pg.circle(cx, y, 2.3, { fill: '#DCE5EA' }); }); }
function momChips(pg, x, y, w, r) { const ts = tests(r); if (!ts.length) return 0; const cw = Math.max(2, Math.min(6, (w - (ts.length - 1)) / ts.length)); ts.forEach((t, i) => pg.rect(x + i * (cw + 1), y - 3.5, cw, 5, { fill: momRes[t.res] || momRes.plan, r: 0.8 })); return ts.length * (cw + 1); }
function momBuild(D) {
  const M = new MomDoc(D), doc = D.doc;
  // meeting details
  const meta = [['Date', mtWdY(D.date)], ['Changes since', D.base ? mtWdY(D.base._id) : 'the last 7 days'], ['Next review', mtWdY(D.nextRev)], ['Minutes by', (doc && (doc.editedBy || doc.by)) || whoAmI() || 'R&D']];
  const cw = R_CW / 4; let pg = M.pg;
  meta.forEach(([k, v], i) => { pg.text(R_M + i * cw, M.y + 7, k, { size: 6.8, bold: true, color: RC.muted }); pg.text(R_M + i * cw, M.y + 18, PDFK.fit(v, cw - 8, 8.2, true), { size: 8.2, bold: true, color: RC.ink }); });
  M.y += 28;
  const att = (doc && doc.attendees) || '';
  pg.text(R_M, M.y + 7, 'Attendees', { size: 6.8, bold: true, color: RC.muted });
  M.y = pg.para(R_M + 50, M.y + 7, R_CW - 50, att || 'Not recorded', { size: 8, color: att ? RC.ink2 : RC.muted, max: 3, lh: 10 }) + 6;
  // tiles
  const oldest = D.starting.length ? days(D.starting[0].r.rec, D.date) : 0;
  M.y = rptTiles(pg, M.y, [
    { label: 'Vendors', value: String(D.vs.length), sub: `${D.vs.reduce((a, v) => a + v.items.length, 0)} evaluations`, mark: RC.brand },
    { label: 'In test', value: String(D.inTest.length), sub: `${new Set(D.inTest.map((x) => x.v.k)).size} vendors` },
    { label: 'Moved', value: String(D.moved.length), sub: [D.base ? `since ${dShort(D.base._id)}` : 'in 7 days', D.passed || D.failed ? `${D.passed} passed · ${D.failed} failed` : 'no new results'], color: RC.brand8 },
    { label: 'Pipeline', value: String(D.starting.length), sub: `next tests planned${D.awaited.length ? ` · ${D.awaited.length} awaited` : ''}` },
    { label: 'Decision due', value: String(D.deciding.length), sub: 'tests done' },
    { label: 'New requests', value: String(D.requests.filter((q) => q.review === D.date).length), sub: D.requests.some((q) => q.review !== D.date) ? `+${D.requests.filter((q) => q.review !== D.date).length} still open` : 'raised today', color: '#5B3FB8' },
    { label: 'Actions', value: String(D.actions.filter((a) => !a.open).length), sub: D.actions.some((a) => a.open) ? `+${D.actions.filter((a) => a.open).length} open` : 'agreed today' },
  ], 50);
  // key points
  const kp = [];
  if (D.moved.length) kp.push(`${D.moved.length} evaluation${D.moved.length === 1 ? '' : 's'} moved ${D.base ? `since ${mtWd(D.base._id)}` : 'in the last 7 days'}: ${D.moved.slice(0, 3).map((x) => `${x.r.item} (${x.v.name}) — ${x.moves[0]}`).join('; ')}${D.moved.length > 3 ? `; +${D.moved.length - 3} more` : ''}.`);
  const fails = D.inTest.concat(D.deciding).filter((x) => tcount(x.r).fail);
  if (fails.length) kp.push(`Failed tests to take up with the vendor: ${fails.slice(0, 3).map((x) => `${tests(x.r).filter((t) => t.res === 'fail').map((t) => t.n).join(', ')} on ${x.r.item} (${x.v.name})`).join('; ')}${fails.length > 3 ? `; +${fails.length - 3} more` : ''}.`);
  const soon = D.inTest.filter((x) => D.endOf(x.r) >= D.date).sort((a, b) => D.endOf(a.r).localeCompare(D.endOf(b.r)));
  if (soon.length) kp.push(`Next expected completions as per the NME matrix: ${soon.slice(0, 3).map((x) => `${x.r.item} (${x.v.name}) on ${dShort(D.endOf(x.r))}`).join('; ')}.`);
  if (D.starting.length) kp.push(`Next in the pipeline: ${D.starting.slice(0, 3).map((x) => `${x.r.item} (${x.v.name}) for ${D.nextTests(x.r)}`).join('; ')}${D.starting.length > 3 ? `; ${D.starting.length - 3} more samples queued` : ''}.`);
  const newQ = D.requests.filter((q) => q.review === D.date);
  if (newQ.length) kp.push(`${newQ.length} new evaluation request${newQ.length === 1 ? '' : 's'} raised: ${newQ.slice(0, 3).map((q) => `${q.item}${q.vendor ? ` (${q.vendor})` : ''}`).join('; ')}${newQ.length > 3 ? `; +${newQ.length - 3} more` : ''}.`);
  if (kp.length) { M.need(60); M.y = rptHighlights(M.pg, M.y, kp.slice(0, 4)); }
  // 1. in-house tests
  momSec(M, '1. In-house tests in progress', `${D.inTest.length} evaluation${D.inTest.length === 1 ? '' : 's'} · progress through the 7 steps · one square per test · expected completion as per the NME matrix`, 40);
  const cols = [['Vendor', 0.17], ['Material', 0.26], ['Progress', 0.1], ['Tests', 0.15], ['Running now', 0.19], ['Expected completion', 0.13]], X = [];
  let acc = R_M; cols.forEach(([, f]) => { X.push(acc); acc += f * R_CW; });
  const W = cols.map(([, f]) => f * R_CW), rh = 13;
  const thead = () => { M.pg.rect(R_M, M.y, R_CW, 12, { fill: RC.line2 }); cols.forEach(([h], i) => M.pg.text(X[i] + 4, M.y + 8.5, h, { size: 6.6, bold: true, color: RC.muted })); M.y += 12; };
  thead();
  let lastV = null, band = false;
  D.inTest.forEach((x) => {
    if (M.need(rh + 2)) { thead(); lastV = null; }
    const r = x.r, c = tcount(r), e = D.endOf(r), y = M.y; pg = M.pg;
    if (x.v.k !== lastV) { band = !band; if (lastV !== null) pg.line(R_M, y, R_M + R_CW, y, { color: RC.line, lw: 0.6 }); }
    if (band) pg.rect(R_M, y, R_CW, rh, { fill: '#FAFCFD' });
    if (x.v.k !== lastV) pg.text(X[0] + 4, y + 9, PDFK.fit(x.v.name, W[0] - 8, 7.2, true), { size: 7.2, bold: true, color: RC.ink });
    pg.text(X[1] + 4, y + 9, PDFK.fit(`${r.item}`, W[1] - 8, 7.2), { size: 7.2, color: RC.ink2 });
    momDots(pg, X[2] + 4, y + 6.5, r);
    const cwid = momChips(pg, X[3] + 4, y + 7, W[3] - 40, r);
    pg.text(X[3] + 4 + (cwid ? cwid + 4 : 0), y + 9, c.n ? `${c.fin}/${c.n}${c.fail ? ` · ${c.fail} failed` : ''}` : 'not listed', { size: 6.8, color: c.fail ? RC.bad : RC.muted, bold: !!c.fail });
    const run = tests(r).filter((t) => t.res === 'run').map((t) => t.n.replace(/ with 1\.5 × Impp/i, '').replace(/\s*\(.*\)$/, ''));
    const stTxt = run.length ? `${run.slice(0, 2).join(', ')}${run.length > 2 ? ' …' : ''}` : !c.n ? 'in test' : c.fin === c.n ? 'tests done, report next' : `next: ${D.nextTests(r)}`;
    pg.text(X[4] + 4, y + 9, PDFK.fit(stTxt, W[4] - 6, 6.9), { size: 6.9, color: RC.ink2 });
    pg.text(X[5] + 4, y + 9, e ? dIN(e) : '–', { size: 7, bold: true, color: RC.ink });
    M.y += rh; lastV = x.v.k;
  });
  if (!D.inTest.length) { M.pg.text(R_M + 4, M.y + 10, 'No evaluation is in test.', { size: 7.6, color: RC.muted }); M.y += 14; }
  M.pg.line(R_M, M.y, R_M + R_CW, M.y, { color: RC.line, lw: 0.6 });
  // legend
  M.y += 10; pg = M.pg; let lx = R_M;
  [['passed / done', momRes.pass], ['failed', momRes.fail], ['running', momRes.run], ['planned', momRes.plan]].forEach(([l, c]) => { pg.rect(lx, M.y - 5.5, 6, 5, { fill: c, r: 0.8 }); pg.text(lx + 9, M.y - 1, l, { size: 6.6, color: RC.muted }); lx += 18 + PDFK.width(l, 6.6); });
  pg.circle(lx + 4, M.y - 3, 2.3, { fill: RC.brand }); pg.text(lx + 9, M.y - 1, 'step done', { size: 6.6, color: RC.muted }); lx += 52;
  pg.circle(lx + 4, M.y - 3, 2, { stroke: RC.brand, lw: 1, fill: '#fff' }); pg.text(lx + 9, M.y - 1, 'current step', { size: 6.6, color: RC.muted });
  M.y += 10;
  // 2. upcoming plans
  momSec(M, '2. Upcoming plans', 'completion dates as per the NME matrix · samples whose tests are planned next', 110);
  const boxes = [
    ['Running tests · expected completion', D.inTest.filter((x) => D.endOf(x.r)).slice().sort((a, b) => D.endOf(a.r).localeCompare(D.endOf(b.r))), (x) => dIN(D.endOf(x.r)), ''],
    ['Next in the pipeline', D.starting, (x) => `next: ${D.nextTests(x.r)}`, ''],
    ['Decision and reports due', D.deciding, (x) => (progOf(x.r).cur <= 6 ? 'report to issue' : 'decision to record'), ''],
  ];
  const bw = (R_CW - 16) / 3, lines = 7, bh = 20 + lines * 11.5 + 10; M.need(bh + 6); pg = M.pg;
  boxes.forEach(([t, arr, sub, foot], i) => {
    const x = R_M + i * (bw + 8), y = M.y;
    pg.rect(x, y, bw, bh, { fill: RC.bg, r: 4 }); pg.rect(x, y, bw, 3, { fill: [RC.brand, '#7C5CD6', '#0E8F63'][i], r: 1 });
    pg.text(x + 8, y + 15, PDFK.fit(`${t}`, bw - 30, 7.6, true), { size: 7.6, bold: true, color: RC.ink }); pg.text(x + bw - 8, y + 15, String(arr.length), { size: 9, bold: true, color: RC.brand8, align: 'right' });
    arr.slice(0, lines).forEach((xx, j) => { const yy = y + 28 + j * 11.5, s = sub(xx); pg.circle(x + 10, yy - 2.6, 1.4, { fill: RC.muted }); const sF = PDFK.fit(s, bw * 0.42, 6.4); pg.text(x + 15, yy, PDFK.fit(`${xx.r.item} · ${xx.v.name}`, bw - 30 - PDFK.width(sF, 6.4), 6.9), { size: 6.9, color: RC.ink2 }); pg.text(x + bw - 8, yy, sF, { size: 6.4, color: RC.muted, align: 'right' }); });
    if (arr.length > lines) pg.text(x + 15, y + 28 + lines * 11.5, `+${arr.length - lines} more`, { size: 6.6, color: RC.muted });
    if (!arr.length) pg.text(x + 10, y + 30, 'None in this window', { size: 7, color: RC.muted });
    if (foot) pg.para(x + 10, y + (arr.length ? 28 + (Math.min(arr.length, lines) + (arr.length > lines ? 1 : 0)) * 11.5 : 44), bw - 20, foot, { size: 6.6, color: RC.warn, max: 2, lh: 8.4 });
  });
  M.y += bh + 6;
  if (D.awaited.length) { M.need(14); M.y = M.pg.para(R_M, M.y + 8, R_CW, `Material awaited from vendors (${D.awaited.length}): ${D.awaited.slice(0, 4).map((x) => `${x.r.item} (${x.v.name})`).join('; ')}${D.awaited.length > 4 ? `; +${D.awaited.length - 4} more` : ''}.`, { size: 7.2, color: RC.ink2, max: 2, lh: 9 }) + 2; }
  // 3. action points
  momSec(M, '3. Action points agreed', D.doc ? `one line per action in "Actions agreed today" · owner and due read from the text` : 'the review is not held yet: no actions recorded', 30);
  const ac = [['#', 0.04], ['Vendor', 0.2], ['Action', 0.5], ['Owner', 0.1], ['Due', 0.08], ['Status', 0.08]], AX = []; acc = R_M; ac.forEach(([, f]) => { AX.push(acc); acc += f * R_CW; });
  const AW = ac.map(([, f]) => f * R_CW);
  const ahead = () => { M.pg.rect(R_M, M.y, R_CW, 12, { fill: RC.line2 }); ac.forEach(([h], i) => M.pg.text(AX[i] + 4, M.y + 8.5, h, { size: 6.6, bold: true, color: RC.muted })); M.y += 12; };
  if (D.actions.length) ahead();
  D.actions.forEach((a, i) => {
    const wl = PDFK.wrap(a.text, AW[2] - 8, 7.4, false, 4), h = Math.max(13, wl.length * 9.4 + 4);
    if (M.need(h + 2)) ahead();
    pg = M.pg; const y = M.y;
    if (i % 2) pg.rect(R_M, y, R_CW, h, { fill: '#FAFCFD' });
    pg.text(AX[0] + 4, y + 9, String(i + 1), { size: 7.2, bold: true, color: RC.brand8 });
    pg.text(AX[1] + 4, y + 9, PDFK.fit(a.vendor, AW[1] - 8, 7.2, true), { size: 7.2, bold: true, color: RC.ink });
    wl.forEach((l, j) => pg.text(AX[2] + 4, y + 9 + j * 9.4, l, { size: 7.4, color: a.open ? RC.muted : RC.ink2 }));
    pg.text(AX[3] + 4, y + 9, PDFK.fit(a.owner || '–', AW[3] - 6, 7.2), { size: 7.2, color: RC.ink2 });
    pg.text(AX[4] + 4, y + 9, PDFK.fit(a.due || '–', AW[4] - 6, 7.2), { size: 7.2, color: RC.ink2 });
    const sx = AX[5] + 4, lab = a.open ? `open, ${dShort(a.open)}` : 'new';
    pg.rect(sx, y + 2.5, PDFK.width(lab, 6.4, true) + 8, 9.5, { fill: a.open ? '#FFF4D6' : RC.b50, r: 4.5 }); pg.text(sx + 4, y + 9.5, lab, { size: 6.4, bold: true, color: a.open ? RC.warn : RC.brand8 });
    M.y += h; pg.line(R_M, M.y, R_M + R_CW, M.y, { color: RC.line2, lw: 0.5 });
  });
  if (!D.actions.length) { M.pg.text(R_M + 4, M.y + 10, D.doc ? 'No action recorded. Type them for each vendor in meeting mode, under "Actions agreed today".' : 'Hold the review in meeting mode to record the actions.', { size: 7.6, color: RC.muted }); M.y += 16; }
  M.y += 6;
  // new evaluation requests
  if (D.requests.length) {
    momSec(M, '4. New evaluation requests', 'raised in the review · open ones from earlier reviews carried', 30);
    const qc = [['#', 0.04], ['Item', 0.27], ['BOM item', 0.13], ['Vendor', 0.15], ['Purpose', 0.12], ['Samples', 0.1], ['Needed by', 0.09], ['Status', 0.1]], QX = []; acc = R_M; qc.forEach(([, f]) => { QX.push(acc); acc += f * R_CW; });
    const QW = qc.map(([, f]) => f * R_CW);
    const qhead = () => { M.pg.rect(R_M, M.y, R_CW, 12, { fill: RC.line2 }); qc.forEach(([h], i) => M.pg.text(QX[i] + 4, M.y + 8.5, h, { size: 6.6, bold: true, color: RC.muted })); M.y += 12; };
    qhead();
    D.requests.forEach((q, i) => {
      const sub = [q.by ? `by ${q.by}` : '', q.note].filter(Boolean).join(' · '), h = sub ? 22 : 13;
      if (M.need(h + 2)) qhead();
      pg = M.pg; const y = M.y, m = MATRIX[q.key];
      if (i % 2) pg.rect(R_M, y, R_CW, h, { fill: '#FAFCFD' });
      pg.text(QX[0] + 4, y + 9, String(i + 1), { size: 7.2, bold: true, color: '#5B3FB8' });
      pg.text(QX[1] + 4, y + 9, PDFK.fit(q.item, QW[1] - 8, 7.4, true), { size: 7.4, bold: true, color: RC.ink });
      if (sub) pg.text(QX[1] + 4, y + 18, PDFK.fit(sub, QW[1] + QW[2] + QW[3] - 8, 6.4), { size: 6.4, color: RC.muted });
      pg.text(QX[2] + 4, y + 9, PDFK.fit(m ? `${m.label}${q.key !== 'unk' ? ` · ${m.days} d` : ''}` : 'to be fixed', QW[2] - 6, 6.9), { size: 6.9, color: RC.ink2 });
      pg.text(QX[3] + 4, y + 9, PDFK.fit(q.vendor || 'to be found', QW[3] - 6, 6.9), { size: 6.9, color: RC.ink2 });
      pg.text(QX[4] + 4, y + 9, PDFK.fit(q.purpose || '', QW[4] - 6, 6.9), { size: 6.9, color: RC.ink2 });
      pg.text(QX[5] + 4, y + 9, PDFK.fit(q.qty || '–', QW[5] - 6, 6.9), { size: 6.9, color: RC.ink2 });
      pg.text(QX[6] + 4, y + 9, q.need ? dShort(q.need) : '–', { size: 6.9, color: RC.ink2 });
      const lab = q.review !== D.date ? `open, ${dShort(q.review)}` : (MT_RST[q.status || 'open'] || 'Open').toLowerCase().replace(/^open$/, 'new');
      pg.rect(QX[7] + 4, y + 2.5, PDFK.width(lab, 6.4, true) + 8, 9.5, { fill: q.review !== D.date ? '#FFF4D6' : '#EFEAFB', r: 4.5 }); pg.text(QX[7] + 8, y + 9.5, lab, { size: 6.4, bold: true, color: q.review !== D.date ? RC.warn : '#5B3FB8' });
      M.y += h; pg.line(R_M, M.y, R_M + R_CW, M.y, { color: RC.line2, lw: 0.5 });
    });
    M.y += 6;
  }
  // general points
  const gen = String((doc && doc.general) || '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (gen.length) { momSec(M, `${D.requests.length ? 5 : 4}. General points`, '', 20); gen.forEach((g) => { M.need(12); M.pg.circle(R_M + 4, M.y + 4.4, 1.5, { fill: RC.brand }); M.y = M.pg.para(R_M + 10, M.y + 7, R_CW - 10, g, { size: 7.6, color: RC.ink2, max: 4, lh: 9.6 }) + 3; }); }
  return M.finish();
}
const dShort = (s) => { const [, m, d] = String(s).split('-').map(Number); return `${d} ${MON3[m - 1]}`; };
async function momPdf(pages, title) {   // several RptPages in one PDF
  const images = rptImages(), te = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? te.encode(x) : x; parts.push(b); len += b.length; };
  const deflate = async (u8) => { if (typeof CompressionStream !== 'function') return { data: u8, filter: '' }; const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate')); return { data: new Uint8Array(await new Response(s).arrayBuffer()), filter: '/Filter /FlateDecode ' }; };
  const used = [...new Set(pages.flatMap((p) => p.ops.filter((o) => o.t === 'img' && images[o.key]).map((o) => o.key)))];
  const objs = [['<< /Type /Catalog /Pages 2 0 R >>'], null, ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'], ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>']];
  const imgRef = {};
  for (const k of used) { const im = images[k], a = await deflate(im.alpha), c = await deflate(im.rgb); objs.push([`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceGray /BitsPerComponent 8 ${a.filter}/Length ${a.data.length} >>`, a.data]); const sm = objs.length; objs.push([`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${sm} 0 R ${c.filter}/Length ${c.data.length} >>`, c.data]); imgRef[k] = objs.length; }
  const kids = [];
  for (const p of pages) {
    const cz = await deflate(te.encode(p.content())); objs.push([`<< ${cz.filter}/Length ${cz.data.length} >>`, cz.data]); const cref = objs.length;
    objs.push([`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${RPT_W} ${RPT_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${used.length ? ` /XObject << ${used.map((k) => `/Im_${k} ${imgRef[k]} 0 R`).join(' ')} >>` : ''} >> /Contents ${cref} 0 R >>`]); kids.push(objs.length);
  }
  objs[1] = [`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`];
  objs.push([`<< /Title (${PDFK.enc(title)}) /Producer (Example Solar NME Tracker) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}) >>`]);
  push('%PDF-1.4\n%aaaa\n');
  objs.forEach(([dict, stream], i) => { offs.push(len); push(`${i + 1} 0 obj\n${dict}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); } push('endobj\n'); });
  const xref = len;
  push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len); let q = 0; for (const b of parts) { out.set(b, q); q += b.length; } return out;
}
function momText(D) {
  const L = [], a = D.doc && D.doc.attendees;
  L.push(`Minutes of meeting — NME evaluations, weekly review with Purchase`, `Date: ${mtWdY(D.date)} · Next review: ${mtWdY(D.nextRev)}`, `Attendees: ${a || 'not recorded'}`, '');
  L.push(`1. In-house tests in progress (${D.inTest.length})`);
  D.inTest.forEach((x) => { const c = tcount(x.r), e = D.endOf(x.r); L.push(`- ${x.v.name} — ${x.r.item}: ${c.n ? `${c.fin} of ${c.n} tests done` : 'tests not listed'}${c.fail ? `, ${c.fail} failed` : ''}${e ? `; expected completion ${dIN(e)} (NME matrix)` : ''}`); });
  L.push('', '2. Upcoming plans');
  L.push(`Next in the pipeline: ${D.starting.length ? D.starting.slice(0, 8).map((x) => `${x.r.item} (${x.v.name}) — next: ${D.nextTests(x.r)}`).join('; ') + (D.starting.length > 8 ? `; +${D.starting.length - 8} more` : '') : 'none'}`);
  L.push(`Decision and reports due: ${D.deciding.length ? D.deciding.slice(0, 8).map((x) => `${x.r.item} (${x.v.name})`).join('; ') + (D.deciding.length > 8 ? `; +${D.deciding.length - 8} more` : '') : 'none'}`);
  L.push('', '3. Action points agreed');
  if (!D.actions.length) L.push('None recorded.');
  D.actions.forEach((x, i) => L.push(`${i + 1}. ${x.vendor} — ${x.text}${x.owner ? ` [${x.owner}]` : ''}${x.due ? ` (by ${x.due})` : ''}${x.open ? ` — open from ${mtWd(x.open)}` : ''}`));
  if (D.requests.length) { L.push('', '4. New evaluation requests'); D.requests.forEach((q, i) => L.push(`${i + 1}. ${q.item}${q.vendor ? ` — ${q.vendor}` : ''}${MATRIX[q.key] ? ` [${MATRIX[q.key].label}, ${MATRIX[q.key].days} d per NME matrix]` : ''}${q.purpose ? ` · ${q.purpose}` : ''}${q.qty ? ` · samples: ${q.qty}` : ''}${q.by ? ` · requested by ${q.by}` : ''}${q.need ? ` · needed by ${dIN(q.need)}` : ''}${q.note ? ` · ${q.note}` : ''}${q.review !== D.date ? ` — open since ${mtWd(q.review)}` : ''}`)); }
  const gen = String((D.doc && D.doc.general) || '').trim(); if (gen) L.push('', `${D.requests.length ? 5 : 4}. General points`, ...gen.split(/\n+/).map((g) => `- ${g.trim()}`));
  return L.join('\n');
}
// ---------- the dialog ----------
function openMom(from) {
  MOM.from = from || document.activeElement; const ds = momDates(); MOM.date = ds.includes(MOM.date) ? MOM.date : ds[0]; MOM.busy = false;
  renderMom(); document.body.classList.add('md-open'); const f = $('#mom-dl'); if (f) f.focus();
}
function momPreview(D) { const pages = momBuild(D), im = rptImages(); return { pages, html: pages.map((p, i) => `<div class="rp-sheet mom-sheet" aria-label="Page ${i + 1}">${p.svg(im)}</div>`).join('') }; }
function renderMom() {
  const ds = momDates(), D = momData(MOM.date), held = !!D.doc, { html } = momPreview(D);
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal" role="dialog" aria-modal="true" aria-labelledby="md-t" style="width:min(1000px,100%)">
    <div class="bt-head"><div class="bt-ttl"><h2 id="md-t">Minutes of meeting</h2><div class="sub">Weekly review with Purchase · A4 · PDF or text for e-mail</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="mom-tools"><label>Review<select id="mom-date">${ds.map((d) => `<option value="${d}"${d === MOM.date ? ' selected' : ''}>${mtWdY(d)}${mtDocs().some((x) => x._id === d) ? '' : ' (not held yet)'}</option>`).join('')}</select></label>
      <label class="wide">Attendees<input id="mom-att" maxlength="400" value="${esc((D.doc && D.doc.attendees) || '')}" placeholder="e.g. R&amp;D: Shakya A.; Purchase: …; IQC: …"${held ? '' : ' disabled'}></label>
      <label class="wide">General points <small>one per line</small><textarea id="mom-gen" rows="2" maxlength="1500" placeholder="Points not tied to one vendor"${held ? '' : ' disabled'}>${esc((D.doc && D.doc.general) || '')}</textarea></label>
      <div class="mom-btns"><span class="mom-saved" id="mom-saved">${held ? '' : 'Hold the review in meeting mode to record attendees, actions and general points.'}</span><button type="button" class="btn btn-ghost" id="mom-copy">Copy as text</button><button type="button" class="btn btn-primary" id="mom-dl"${MOM.busy ? ' disabled' : ''}>${MOM.busy ? 'Preparing…' : 'Download PDF'}</button></div></div>
    <div class="md-scroll"><div class="rp-stage mom-stage" id="mom-stage">${html}</div>
    <p class="rp-note">Action points are the lines typed for each vendor under “Actions agreed today” in meeting mode; start a line with the owner (Purchase, R&amp;D, IQC, Stores, Vendor) and add “by Friday” or “by 30 Dec” to fill those columns. Actions agreed at the last review with nothing new this week are carried as open. Test status is as loaded in the tracker now.</p></div></div></div>`;
  bindMom();
}
async function momSave(field, val) {
  const d = STORE.get('meetings', MOM.date); if (!d) return;
  const { _id, ...rest } = d, res = await STORE.put('meetings', MOM.date, { ...rest, [field]: val, edited: new Date().toISOString(), editedBy: whoAmI() });
  const s = $('#mom-saved'); if (s) s.textContent = res === 'fail' ? storeErr() : 'Saved';
  const st = $('#mom-stage'); if (st && res !== 'fail') st.innerHTML = momPreview(momData(MOM.date)).html;
}
function bindMom() {
  const root = $('#modal-root');
  root.onchange = (e) => { if (e.target.id === 'mom-date') { MOM.date = e.target.value; renderMom(); } };
  root.oninput = (e) => { const t = e.target; if (t.id !== 'mom-att' && t.id !== 'mom-gen') return; const s = $('#mom-saved'); if (s) s.textContent = 'Saving…'; clearTimeout(MOM.t); MOM.t = setTimeout(() => momSave(t.id === 'mom-att' ? 'attendees' : 'general', t.value.trim().slice(0, t.id === 'mom-att' ? 400 : 1500)), 700); };
  root.onclick = async (e) => {
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) { closeModal(); if (MOM.from && MOM.from.focus && MOM.from.isConnected) MOM.from.focus(); return; }
    if (e.target.closest('#mom-copy')) {
      const txt = momText(momData(MOM.date));
      try { await navigator.clipboard.writeText(txt); toast('Minutes copied as text: paste them into an e-mail.'); }
      catch { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); toast(ok ? 'Minutes copied as text: paste them into an e-mail.' : 'Copying isn’t allowed here; download the PDF instead.'); }
      return;
    }
    if (e.target.closest('#mom-dl') && !MOM.busy) {
      MOM.busy = true; const b = $('#mom-dl'); b.disabled = true; b.textContent = 'Preparing…';
      try { const D = momData(MOM.date), bytes = await momPdf(momBuild(D), `Minutes of meeting · NME review with Purchase · ${mtWdY(MOM.date)}`); await saveFile(`MoM_NME_Purchase_Review_${MOM.date}.pdf`, bytes, 'application/pdf'); }
      catch (err) { toast(`Couldn’t make the PDF: ${err && err.message ? err.message : err}`); }
      MOM.busy = false; if ($('#mom-dl')) { $('#mom-dl').disabled = false; $('#mom-dl').textContent = 'Download PDF'; }
    }
  };
}
document.addEventListener('click', (e) => { const b = e.target.closest('button[data-mom="open"]'); if (b && !b.closest('#modal-root')) openMom(b); });
