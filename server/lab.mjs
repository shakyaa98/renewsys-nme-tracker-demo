// Lab mode: the tracker as the "Material Evaluation" section of Example Lab.
// The lab server signs people in and forwards /nme/* to this one with these headers:
//   x-lab-key    the secret both servers share (LAB_SHARED_KEY); without it every request is refused
//   x-lab-user   the person's username or e-mail     x-lab-name  their name     x-lab-role  read | write | admin
// The section then asks for its own sign-in, as planned for the tracker: a personal password or Microsoft, for the people on
// its access list (server/auth.mjs). LAB_SIGN_IN=off trusts the lab's sign-in alone. What a person may change always follows x-lab-role.
// Keep HOST=127.0.0.1, so only the lab server on the same computer can reach this one.
import crypto from 'node:crypto';
import { env } from './config.mjs';

export const LAB_ON = env('LAB_MODE') === '1' || env('LAB_MODE').toLowerCase() === 'on';
export const LAB_BASE = `/${env('LAB_BASE', '/nme').replace(/^\/+|\/+$/g, '')}`;
export const LAB_TABS = env('LAB_TABS'); // e.g. ov,ev,npd,mx leaves Standards out
export const LAB_SIGN_IN = LAB_ON && env('LAB_SIGN_IN', 'on').toLowerCase() !== 'off';
const KEY = env('LAB_SHARED_KEY'), FEED = env('LAB_FEED_URL');
const same = (a, b) => { const h = (x) => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

export function checkLabConfig() {
  if (!LAB_ON) return;
  if (KEY.length < 24) throw new Error('LAB_MODE is on, but LAB_SHARED_KEY is missing or shorter than 24 characters. Set the same key on the lab server and here.');
  if (FEED && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(FEED) && !FEED.startsWith('https://')) throw new Error('LAB_FEED_URL must be on this computer (127.0.0.1 or localhost), or use https.');
}
export const fromLab = (req) => LAB_ON && !!KEY && same(req.headers['x-lab-key'] || '', KEY);
const text = (v, n) => { let s = String(v || ''); try { s = decodeURIComponent(s); } catch {} return s.replace(/[\r\n<>]/g, ' ').trim().slice(0, n); };
const properName = (id) => String(id).split('@')[0].split('.').filter(Boolean).map((w) => w.replace(/^./, (c) => c.toUpperCase())).join(' ');
// Signed in to the section itself: that person's name and access list entry, with the role the lab gave.
export const withLab = (own, lab) => ({ ...own, name: /\s/.test(own.name || '') ? own.name : properName(own.name || own.email), role: lab.role, own: true });
export function labSession(req) {
  if (!fromLab(req)) return null;
  const user = text(req.headers['x-lab-user'], 120); if (!user) return null;
  const role = ['write', 'admin'].includes(req.headers['x-lab-role']) ? req.headers['x-lab-role'] : 'read';
  const name = text(req.headers['x-lab-name'], 80) || properName(user);
  return { sid: `lab:${user}`, email: user, name, method: 'lab', role };
}
export const canWrite = (s) => !!s && s.role !== 'read'; // outside the lab a session has no role: everyone on the list may write

// ---- the lab's register, read server to server ----
let cache = { at: 0, data: null };
const str = (v, n = 160) => (v == null ? '' : String(v).slice(0, n));
const line = (l) => ({
  module: str(l.module, 40), customer: str(l.customer, 80), plan: str(l.plan, 40), pp: str(l.pp, 20), purpose: str(l.purpose, 240), registerStatus: str(l.registerStatus, 40),
  tests: (Array.isArray(l.tests) ? l.tests : []).slice(0, 40).map((t) => ({ code: str(t.code, 12), name: str(t.name, 60), days: Number.isFinite(+t.days) && t.days != null ? +t.days : null, status: str(t.status, 40), chamber: str(t.chamber, 40), start: str(t.start, 25), end: str(t.end, 25), progress: Number.isFinite(+t.progress) && t.progress != null ? +t.progress : null, result: str(t.result, 40) })),
});
export async function labFeed() {
  if (!FEED) throw Object.assign(new Error('The lab register is not connected yet (LAB_FEED_URL is not set).'), { status: 503 });
  if (cache.data && Date.now() - cache.at < 60e3) return cache.data;
  let r;
  try { r = await fetch(FEED, { headers: { 'x-lab-key': KEY, accept: 'application/json' }, signal: AbortSignal.timeout(10e3), redirect: 'error' }); }
  catch { if (cache.data) return cache.data; throw Object.assign(new Error('The lab server did not answer with its register.'), { status: 503 }); }
  if (!r.ok) throw Object.assign(new Error(`The lab server refused to share its register (${r.status}).`), { status: 502 });
  const j = await r.json().catch(() => null);
  if (!j || !Array.isArray(j.lines)) throw Object.assign(new Error('The lab register answered in an unexpected form (no "lines" list).'), { status: 502 });
  cache = { at: Date.now(), data: { version: 1, asOf: str(j.asOf, 40), snapshot: str(j.snapshot, 20), lines: j.lines.filter((l) => l && /nme/i.test(String(l.plan || ''))).slice(0, 5000).map(line) } };
  return cache.data;
}
