// New evaluations and their test request memos (lab mode only).
//
// Saving an evaluation writes one record that holds the evaluation and its memo, in one step: there is never one without
// the other. The memo then waits in that record until the lab dashboard has confirmed it with a request number. If the lab
// is down, slow, or its answer gets lost, the same memo is sent again under the same key; the lab returns the request it
// already has for that key, so nothing is raised twice. Every 10 minutes the lab's list is compared with ours.
//   data/private/evaluations.json   every evaluation, its memo and where it stands (back it up)
//   data/private/requests.log       one line per step
// What the lab has to provide: contract/.
import crypto from 'node:crypto';
import { env } from './config.mjs';
import { LAB_ON } from './lab.mjs';
import { readStrict, updateStrict, logLine } from './store.mjs';
import { nmeMemo } from '../src/lab/memo.js';

const want = env('LAB_REQUESTS', 'off').toLowerCase();
export const RQ_MODE = LAB_ON && ['on', 'check'].includes(want) ? want : 'off';
const LAB_URL = env('LAB_REQUEST_URL'), KEY = env('LAB_SHARED_KEY');
const TICK = +env('LAB_REQUEST_TICK_MS', '15000'), COMPARE = +env('LAB_REQUEST_COMPARE_MS', '600000');
const WAITS = [1, 4, 20, 60, 120].map((k) => k * TICK); // 15 s, 1, 5, 15, then every 30 minutes, for as long as it takes
const FILE = 'evaluations', EMPTY = { seq: {}, docs: {} };

export function checkRequestConfig() {
  if (!LAB_ON) return;
  if (!['on', 'check', 'off', ''].includes(want)) throw new Error('LAB_REQUESTS must be on, check or off.');
  if (RQ_MODE === 'off') return;
  if (!/^https:\/\//.test(LAB_URL) && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(LAB_URL)) throw new Error(`LAB_REQUESTS is ${RQ_MODE}, so LAB_REQUEST_URL must be set: on this computer (127.0.0.1 or localhost), or with https.`);
}

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const load = () => readStrict(FILE, EMPTY);
const ist = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
const fyOf = (d) => { const y = +d.slice(0, 4), s = +d.slice(5, 7) >= 4 ? y : y - 1; return `${String(s).slice(2)}-${String(s + 1).slice(2)}`; };
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const keyOf = (d) => (d.memo.rev > 1 ? `${d.id}-R${d.memo.rev}` : d.id);
const printOf = (e) => crypto.createHash('sha256').update(JSON.stringify(e)).digest('hex').slice(0, 20);
const memoOf = (d) => ({ ...nmeMemo(d.e, d.by, d.at, keyOf(d)), fingerprint: printOf(d.e) });

// What the page sends is checked here again; who it is from comes from the sign-in, never from the page.
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
function cleanEval(x) {
  const b = x && typeof x === 'object' ? x : {}, t = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n), int = (v) => (v == null || v === '' ? null : Number.isInteger(+v) && +v >= 0 && +v <= 2000 ? +v : NaN);
  const p = b.plan || {}, e = { item: t(b.item, 120), key: t(b.key, 20), bomItem: t(b.bomItem, 80), vendor: t(b.vendor, 80), type: t(b.type, 8), change: t(b.change, 200), cls: t(b.cls, 10), rec: t(b.rec, 10), qty: t(b.qty, 80), disp: t(b.disp, 8), needBy: t(b.needBy, 10), note: t(b.note, 500),
    plan: { doc: t(p.doc, 60), rev: t(p.rev, 20), row: t(p.row, 120), samples: int(p.samples) || 0, days: int(p.days) || 0 },
    tests: (Array.isArray(b.tests) ? b.tests : []).slice(0, 60).map((q) => ({ name: t(q && q.name, 200), samples: int(q && q.samples), days: int(q && q.days) })) };
  const bad = [];
  for (const [k, l] of [['item', 'Item & specification'], ['key', 'BOM item'], ['bomItem', 'BOM item'], ['vendor', 'Vendor'], ['change', 'What changes'], ['qty', 'Samples']]) if (!e[k]) bad.push(l);
  if (!['EVNS', 'NVES', 'NVNS'].includes(e.type)) bad.push('Change type');
  if (!['G12R', 'M10R', 'Both'].includes(e.cls)) bad.push('Product class');
  if (!['SolA', 'SolB'].includes(e.disp)) bad.push('Dispatch to');
  if (!DAY.test(e.rec)) bad.push('Samples received'); if (e.needBy && !DAY.test(e.needBy)) bad.push('Results needed by');
  if (!e.tests.length || e.tests.some((q) => !q.name || Number.isNaN(q.samples) || Number.isNaN(q.days))) bad.push('Test plan');
  if (bad.length) throw fail(400, `Please check: ${[...new Set(bad)].join(', ')}.`, { code: 'invalid' });
  return e;
}

const step = (id, what, more = {}) => logLine('requests', { id, what, ...more });
const patch = (id, fn) => updateStrict(FILE, EMPTY, (cur) => { const d = cur.docs[id]; if (!d || d.deleted) return cur; const m = fn(d.memo, d); return m ? { ...cur, docs: { ...cur.docs, [id]: { ...d, memo: { ...d.memo, ...m } } } } : cur; });
const view = (d) => ({ id: d.id, at: d.at, by: d.by.name, e: d.e, memo: { ...d.memo, key: keyOf(d) }, text: nmeMemo(d.e, d.by, d.at, d.id).text });

export function listEvals() { return { mode: RQ_MODE, evals: Object.values(load().docs).filter((d) => !d.deleted).map(view) }; }
export function requestHealth() { let ds; try { ds = Object.values(load().docs).filter((d) => !d.deleted); } catch { return { mode: RQ_MODE, damaged: true }; } const c = (s) => ds.filter((d) => d.memo.state === s).length; return { mode: RQ_MODE, waiting: c('queued'), attention: c('attention') + c('gone') }; }
const one = (id) => { const d = load().docs[id]; if (!d || d.deleted) throw fail(404, 'This evaluation is not on the server.'); return d; };

export async function addEval(session, labUser, b) {
  const token = String(b.token || ''); if (!/^[A-Za-z0-9-]{16,64}$/.test(token)) throw fail(400, 'The form is out of date. Reload the page and try again.');
  const e = cleanEval(b.eval); let id = '', first = false;
  await updateStrict(FILE, EMPTY, (cur) => {
    const seen = Object.values(cur.docs).find((d) => d.token === token); if (seen) { id = seen.id; return cur; } // the same form, sent twice
    const twin = Object.values(cur.docs).filter((d) => !d.deleted && d.e.key === e.key && norm(d.e.vendor) === norm(e.vendor) && norm(d.e.item) === norm(e.item));
    if (twin.length && b.separate !== true) throw fail(409, `${twin.map((d) => d.id).join(', ')} is already open for this item and vendor.`, { code: 'duplicate', ids: twin.map((d) => d.id) });
    const at = ist(), fy = fyOf(at), n = (cur.seq[fy] || 0) + 1; id = `NME-${fy}-${String(n).padStart(3, '0')}`; first = true;
    return { seq: { ...cur.seq, [fy]: n }, docs: { ...cur.docs, [id]: { id, token, at, by: { name: session.name || '', email: session.email || '', labUser }, e, memo: { state: RQ_MODE === 'on' ? 'queued' : 'off', rev: 1, attempts: 0, next: 0 } } } };
  });
  if (first) { step(id, 'saved', { by: session.email, mode: RQ_MODE }); await quick(id); }
  return view(one(id));
}
// The page waits a few seconds for the lab's answer, so people usually see the request number at once. The record is saved already.
const quick = (id) => Promise.race([RQ_MODE === 'on' ? deliver(id) : RQ_MODE === 'check' ? dryRun(id) : null, new Promise((r) => setTimeout(r, 6000).unref())]);

export async function retryEval(session, id) {
  if (RQ_MODE !== 'on') throw fail(409, RQ_MODE === 'check' ? 'The link to the lab is in its trial: requests are checked, not raised.' : 'Sending test requests to the lab is switched off.');
  one(id); await patch(id, (m) => (m.state === 'raised' ? null : { state: 'queued', next: 0, error: '', fields: [], ...(m.state === 'gone' ? { rev: m.rev + 1, attempts: 0, number: '', labStatus: '', miss: 0, warn: '' } : {}) }));
  step(id, 'retry', { by: session.email }); await quick(id); return view(one(id));
}
export async function amendEval(session, id, x) {
  const e = cleanEval(x);
  await updateStrict(FILE, EMPTY, (cur) => {
    const d = cur.docs[id]; if (!d || d.deleted) throw fail(404, 'This evaluation is not on the server.');
    if (d.memo.state === 'raised' || d.memo.state === 'gone' || (d.memo.state === 'queued' && d.memo.attempts)) throw fail(409, 'The lab may already have this request, so its details can’t be changed here any more.');
    return { ...cur, docs: { ...cur.docs, [id]: { ...d, e, memo: { ...d.memo, state: RQ_MODE === 'on' ? 'queued' : 'off', next: 0, error: '', fields: [] } } } };
  });
  step(id, 'amended', { by: session.email }); await quick(id); return view(one(id));
}
export async function removeEval(session, id) {
  await updateStrict(FILE, EMPTY, (cur) => {
    const d = cur.docs[id]; if (!d || d.deleted) throw fail(404, 'This evaluation is not on the server.'); const m = d.memo;
    if (m.state === 'raised') throw fail(409, `The lab has test request ${m.number} for this evaluation. Ask the lab to cancel it first; this evaluation can be deleted once the lab’s list no longer has it.`);
    if (m.state === 'queued' && m.attempts) throw fail(409, 'The test request may already be with the lab. Wait for its answer, then delete.');
    return { ...cur, docs: { ...cur.docs, [id]: { ...d, deleted: { at: ist(), by: session.email || '' } } } }; // kept in the file; its number is not used again
  });
  step(id, 'deleted', { by: session.email }); return { ok: true };
}

// ---------- sending ----------
const busy = new Set();
const post = (body) => fetch(LAB_URL, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-lab-key': KEY, 'idempotency-key': body.key }, body: JSON.stringify(body), signal: AbortSignal.timeout(15e3), redirect: 'error' });
const said = (j, n = 300) => String((j && j.error) || '').replace(/\s+/g, ' ').slice(0, n);
const names = (j) => (Array.isArray(j && j.fields) ? j.fields : []).slice(0, 20).map((f) => String(f).slice(0, 80));
const later = (id, error) => { step(id, 'not delivered', { error }); return patch(id, (m) => ({ state: 'queued', error, next: Date.now() + WAITS[Math.min(Math.max(m.attempts - 1, 0), WAITS.length - 1)] })); };

async function deliver(id) {
  if (RQ_MODE !== 'on' || busy.has(id)) return; busy.add(id);
  try {
    let d = load().docs[id]; if (!d || d.deleted || d.memo.state !== 'queued') return;
    // Counted before sending: after a crash in between, we know the lab may have it.
    await patch(id, (m) => ({ attempts: m.attempts + 1, tried: ist(), firstTry: m.firstTry || ist() }));
    d = load().docs[id]; if (!d || d.deleted) return; // as it is now: from here on it can no longer be edited or deleted
    const memo = memoOf(d); let r, j;
    try { r = await post({ ...memo, dryRun: false }); j = await r.json().catch(() => null); } catch { return await later(id, 'The lab server did not answer.'); }
    if (r.ok) {
      const number = String((j && j.number) || '').trim().slice(0, 60);
      if (!number || j.key !== memo.key) return await later(id, number ? 'The lab answered for another evaluation.' : 'The lab answered without a request number.');
      const warn = j.fingerprint !== memo.fingerprint ? 'The lab holds this request with earlier details. Compare the two.' : +j.tests !== memo.plan.tests.length ? `The lab took over ${Number.isFinite(+j.tests) ? +j.tests : 'an unknown number'} of the ${memo.plan.tests.length} tests. Compare the request with the memo.` : '';
      step(id, 'raised', { number, warn }); return await patch(id, () => ({ state: 'raised', number, raisedAt: ist(), labStatus: String(j.status || '').slice(0, 40), warn, error: '', fields: [], miss: 0 }));
    }
    if (r.status === 410) { step(id, 'deleted at the lab', { number: j && j.number }); return await patch(id, () => ({ state: 'gone', number: String((j && j.number) || '').slice(0, 60), error: '' })); }
    if ([400, 409, 413, 422].includes(r.status)) { // asking again won't help: someone has to look
      const error = said(j) || `The lab refused the request (${r.status}).`, fields = names(j); step(id, 'refused', { status: r.status, error, fields });
      return await patch(id, () => ({ state: 'attention', error, fields, attempts: 0 }));
    }
    return await later(id, r.status === 401 || r.status === 403 ? 'The lab server refused this server’s key (LAB_SHARED_KEY).' : r.status === 404 || r.status === 405 ? 'The lab server has no address for test requests yet.' : `The lab server had a problem (${r.status}).`);
  } finally { busy.delete(id); }
}
// LAB_REQUESTS=check: the lab checks the memo and says whether it would take it; nothing is raised.
async function dryRun(id) {
  const d = load().docs[id]; if (!d) return; let ok = false, error = '', fields = [];
  try { const r = await post({ ...memoOf(d), dryRun: true }), j = await r.json().catch(() => null); ok = r.ok && !!j && j.dryRun === true && !j.number; fields = names(j); if (!ok) error = r.ok ? 'The lab server ignored the trial flag (dryRun). Stop the trial until that is fixed.' : said(j) || `The lab answered ${r.status}.`; } catch { error = 'The lab server did not answer.'; }
  step(id, 'trial', { ok, error }); await patch(id, () => ({ checked: { at: ist(), ok, error, fields } }));
}

// ---------- comparing both sides ----------
export async function compare() {
  if (RQ_MODE !== 'on') return; let j;
  try { const r = await fetch(`${LAB_URL}${LAB_URL.includes('?') ? '&' : '?'}source=nme`, { headers: { 'x-lab-key': KEY, accept: 'application/json' }, signal: AbortSignal.timeout(15e3), redirect: 'error' }); if (!r.ok) return; j = await r.json(); } catch { return; }
  if (!j || !Array.isArray(j.requests)) return;
  const by = new Map(j.requests.map((q) => [String(q.key || ''), q]));
  for (const d of Object.values(load().docs)) {
    if (d.deleted || !['raised', 'gone', 'queued'].includes(d.memo.state) || busy.has(d.id)) continue; const q = by.get(keyOf(d)), live = q && !q.deleted && q.number;
    if (live) {
      const n = { state: 'raised', number: String(q.number).slice(0, 60), labStatus: String(q.status || '').slice(0, 40), pp: (String(q.pp || '').match(/\d{5}/) || [''])[0], miss: 0, error: '', raisedAt: d.memo.raisedAt || ist() };
      if (Object.keys(n).some((k) => n[k] !== d.memo[k])) { if (d.memo.state !== 'raised') step(d.id, 'found in the lab’s list', { number: n.number }); await patch(d.id, (m) => (m.rev === d.memo.rev ? n : null)); }
    } else if (d.memo.state === 'raised') { // missing twice in a row, or marked deleted: not a hiccup
      const miss = (d.memo.miss || 0) + 1, gone = (q && q.deleted) || miss >= 2; if (gone) step(d.id, 'no longer at the lab', { number: d.memo.number });
      await patch(d.id, (m) => (m.state === 'raised' ? { miss, ...(gone ? { state: 'gone' } : {}) } : null));
    }
  }
}
let last = 0, ticking = false;
async function tick() {
  if (ticking) return; ticking = true;
  try {
    for (const d of Object.values(load().docs)) if (!d.deleted && d.memo.state === 'queued' && (d.memo.next || 0) <= Date.now()) await deliver(d.id);
    if (Date.now() - last >= COMPARE) { last = Date.now(); await compare(); }
  } catch (e) { console.error(`[test-request] ${e.message}`); } finally { ticking = false; }
}
export function startRequests() { if (RQ_MODE !== 'on') return; tick(); setInterval(tick, TICK); }
