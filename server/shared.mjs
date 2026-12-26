// What people save in the page: data/private/store-<collection>.json, one document per project gate, meeting, study …
// Changes arrive field by field (src/merge.js) and are laid over what is there by then. Every change is written to
// data/private/history/<collection>/<document>.jsonl with who made it, when, the entry before and the entry after.
// Decisions (stage gates, tollgates, evaluations) are accepted from the named approvers only.
import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_DIR } from './config.mjs';
import { readStrict, updateStrict } from './store.mjs';
import { MERGE } from './merge.mjs';
import * as A from './auth.mjs';

export const STORE_COLS = ['ctm', 'ctmbase', 'prodctm', 'progress', 'deleted', 'roadmap', 'gates', 'design', 'dailyctm', 'meetings', 'evalset', 'forecast', 'ppbom', 'approvers', 'engine'];
export const DECISIONS = { npd: 'NPD stage gates', cip: 'CIP tollgates', eval: 'Material evaluations', ctm: 'CTM engine' };
const HIST = path.join(PRIVATE_DIR, 'history'), DOC_MAX = 512 * 1024, CLOSED = ['approved', 'conditional', 'rejected'];
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const properName = (e) => String(e).split('@')[0].split('.').filter(Boolean).map((w) => w.replace(/^./, (c) => c.toUpperCase())).join(' ');
export const nameOf = (s) => String(s.name && /\s/.test(s.name) ? s.name : properName(s.email || s.name || '')).slice(0, 60);

// ---- who may decide ----
const adminOf = (s) => (s.role ? s.role === 'admin' || A.isAdmin(s) : A.isAdmin(s));
export const approverList = () => { const d = readStrict('store-approvers', {}).list || {}; return Object.fromEntries(Object.keys(DECISIONS).map((k) => [k, Object.keys(d[k] || {}).filter((e) => d[k][e])])); };
export function rightsOf(s) {   // a list with names in it counts alone; while it is empty, the admins decide
  const l = approverList(), me = A.normEmail(s.email), adm = adminOf(s), people = (k) => l[k].map(A.normEmail);
  const may = Object.fromEntries(Object.keys(DECISIONS).map((k) => [k, people(k).length ? people(k).some((e) => e === me || e === me.split('@')[0]) : adm]));
  return { admin: adm, may };
}
export const peopleList = () => A.accessList().map((e) => ({ id: e, name: properName(e), admin: A.admins().includes(e) }));
const kindOf = (col, id) => (col === 'evalset' ? 'eval' : col === 'gates' ? (/_S[1-5]$/.test(id) ? 'npd' : 'cip') : '');
function guard(col, id, before, after, done, s) {
  if (col === 'approvers') { if (!rightsOf(s).admin) throw fail(403, 'not_approver', 'Only an admin can change who approves.'); return; }
  if (col === 'engine') { if (!rightsOf(s).may.ctm) throw fail(403, 'not_approver', 'The CTM engine is changed by the people named for it. Nothing was changed.'); return; }
  const k = kindOf(col, id); if (!k) return;
  const field = (f) => done.some((d) => d.p[0] === f), was = (before || {}), dec = k === 'eval' ? (CLOSED.includes(was.st) || CLOSED.includes(after.st)) && (field('st') || field('dec')) : field('dec') || field('date') || field('life') || field('keepers') || field('note');
  if (!dec) return;
  if (!rightsOf(s).may[k]) throw fail(403, 'not_approver', `${DECISIONS[k]} are decided by the named approvers. Nothing was changed.`);
  const st = k === 'eval' ? after.st : after.dec, decided = k === 'eval' ? CLOSED.includes(st) : !!st;
  if (decided) { if (field('st') || (k !== 'eval' && field('dec')) || !after.appr) after.appr = { by: nameOf(s), email: A.normEmail(s.email), at: new Date().toISOString() }; delete after.ask; } else delete after.appr;
}

// ---- history ----
const cut = (v) => { if (v === undefined) return v; const t = JSON.stringify(v); return t.length > 4000 ? { big: t.length } : v; };
const histFile = (col, id) => path.join(HIST, col, `${id}.jsonl`);
function note(col, id, s, entry) {
  const f = histFile(col, id); fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.appendFileSync(f, `${JSON.stringify({ at: new Date().toISOString(), by: nameOf(s), email: A.normEmail(s.email), ...entry })}\n`, { mode: 0o600 });
}
export function history(col, id, max = 200) {
  let t = ''; try { t = fs.readFileSync(histFile(col, id), 'utf8'); } catch { return []; }
  return t.split('\n').filter(Boolean).slice(-max).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse().map(({ email, ...e }) => e);
}

// ---- reading and writing ----
export const listDocs = (col) => readStrict(`store-${col}`, {});
const stamp = (ops, s) => ops.filter((o) => o.p[0] !== 'appr').map((o) => o.p[0] === 'ask' && !o.x && o.p.length <= 2 ? (o.p.length === 1 ? { ...o, v: { by: nameOf(s), at: new Date().toISOString() } } : o.p[1] === 'by' ? { ...o, v: nameOf(s) } : o) : (MERGE.isMeta(o.p) && (o.p[0] === 'by' || o.p[0] === 'editedBy') && !o.x ? { ...o, v: nameOf(s) } : o.a && typeof o.a === 'object' && !Array.isArray(o.a) && 'by' in o.a && o.p[0] !== 'requests' ? { ...o, a: { ...o.a, by: nameOf(s) } } : o));
export async function patchDoc(col, id, ops, s) {
  if (!MERGE.okOps(ops)) throw fail(400, 'bad_request', 'Bad change');
  let out = null;
  await updateStrict(`store-${col}`, {}, (cur) => {
    if (!(id in cur) && Object.keys(cur).length >= 5000) throw fail(507, 'full', 'This collection is full (5000 documents)');
    const r = MERGE.apply(cur[id], stamp(ops, s)); guard(col, id, cur[id], r.doc, r.done, s);
    if (JSON.stringify(r.doc).length > DOC_MAX) throw fail(413, 'too_large', 'This document has grown too large to save.');
    out = r; if (r.done.length) note(col, id, s, { ops: r.done.map((d) => ({ ...d, ...('f' in d ? { f: cut(d.f) } : {}), ...('t' in d ? { t: cut(d.t) } : {}) })) });
    return { ...cur, [id]: r.doc };
  });
  const last = out.clash.length ? history(col, id, 12).slice(1) : [];
  return { ok: true, clash: out.clash.filter((c) => c.p[0] !== 'snap').slice(0, 5).map((c) => { const h = last.find((e) => (e.ops || []).some((o) => JSON.stringify(o.p) === JSON.stringify(c.p))); return { p: c.p, now: cut(c.now), by: h ? h.by : '', at: h ? h.at : '' }; }) };
}
// A whole document at once (imports, older pages): the same as sending what differs from the one on the server.
export const setDoc = (col, id, data, s) => patchDoc(col, id, MERGE.diff(listDocs(col)[id], data).concat([{ p: ['at'], v: data.at || new Date().toISOString() }]), s);
export async function delDoc(col, id, s) {
  await updateStrict(`store-${col}`, {}, (cur) => {
    if (!(id in cur)) return cur; if (col === 'approvers' || col === 'engine') guard(col, id, cur[id], {}, [], s); const k = kindOf(col, id);
    if (k && (cur[id].dec || CLOSED.includes(cur[id].st)) && !rightsOf(s).may[k]) throw fail(403, 'not_approver', `${DECISIONS[k]} are decided by the named approvers. Nothing was changed.`);
    note(col, id, s, { del: 1, was: cut(cur[id]) }); const n = { ...cur }; delete n[id]; return n;
  });
  return { ok: true };
}
