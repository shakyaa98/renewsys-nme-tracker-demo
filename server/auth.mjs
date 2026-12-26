// Who may sign in, and how: Microsoft SSO (Entra ID, auth code + PKCE) or a personal password per person.
// The access list and admins are the Certification dashboard's (lib/auth.js there), so the same people get in.
import crypto from 'node:crypto';
import { env, list, SSO, ssoEnabled, ONEDRIVE_LIVE, BASE_URL, SECURE_COOKIES, SESSION_HOURS, IS_VERCEL } from './config.mjs';
import { LAB_ON, LAB_BASE } from './lab.mjs';
import { secretKey, readJSON, update, encrypt, decrypt } from './store.mjs';

export const SESSION_COOKIE = 'nme_session';
const OAUTH_COOKIE = 'nme_oauth';
const DOMAINS = () => (list('ALLOWED_EMAIL_DOMAINS').length ? list('ALLOWED_EMAIL_DOMAINS') : ['example.com']).map((d) => d.toLowerCase());

// ---- the access list (made-up people; SSO_ALLOWED_EMAILS replaces it) ----
const ACCESS_DEFAULT = ['demo.admin', 'demo.member', 'demo.second', 'demo.viewer'].map((u) => `${u}@example.com`);
const ADMINS_DEFAULT = ['demo.admin', 'demo.second'].map((u) => `${u}@example.com`);
// "exmple.com" is read as example.com, as in the Certification dashboard, so a misspelt entry still matches.
export const normEmail = (e) => String(e || '').trim().toLowerCase().replace(/@exmple\.com$/, '@example.com');
export const accessList = () => (list('SSO_ALLOWED_EMAILS').length ? list('SSO_ALLOWED_EMAILS') : ACCESS_DEFAULT).map(normEmail);
export const admins = () => (list('ADMINS').length ? list('ADMINS') : ADMINS_DEFAULT).map(normEmail);
export const allowed = (email) => accessList().includes(normEmail(email));
export const isAdmin = (s) => !!s && admins().includes(normEmail(s.email));
export const domainOk = (email) => { const m = /^[a-z0-9._%+'-]+@([a-z0-9.-]+)$/i.exec(String(email || '').trim()); return !!m && DOMAINS().includes(m[1].toLowerCase()); };

// ---- signed cookies ----
const b64u = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secretKey()).update(data).digest('base64url');
function seal(obj) { const body = b64u(JSON.stringify(obj)); return `${body}.${sign(body)}`; }
function unseal(token) {
  if (!token || !String(token).includes('.')) return null;
  const [body, sig] = String(token).split('.');
  const a = Buffer.from(sig || ''), b = Buffer.from(sign(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const o = JSON.parse(Buffer.from(body, 'base64url').toString()); return o.exp && o.exp < Date.now() ? null : o; } catch { return null; }
}
export const parseCookies = (req) => Object.fromEntries(String(req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
export const cookie = (name, value, maxAgeSec) => `${name}=${encodeURIComponent(value)}; Path=${LAB_ON ? LAB_BASE : '/'}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE_COOKIES ? '; Secure' : ''}`;

export function newSessionCookie(user) {
  const s = { sid: crypto.randomBytes(16).toString('base64url'), email: normEmail(user.email), name: user.name || user.email.split('@')[0], method: user.method, ...(user.pv != null ? { pv: user.pv } : {}), exp: Date.now() + SESSION_HOURS * 3600e3 };
  return { session: s, header: cookie(SESSION_COOKIE, seal(s), SESSION_HOURS * 3600) };
}
export const clearSessionCookie = () => cookie(SESSION_COOKIE, '', 0);
export function getSession(req) {
  const s = unseal(parseCookies(req)[SESSION_COOKIE]);
  if (!s || !allowed(s.email)) return null; // taken off the list: the session ends
  if (s.method === 'password' && passwordVersion(s.email) !== s.pv) return null; // password reset since
  return s;
}
export const firstName = (s) => { const n = String(s.name || '').trim(); const f = n.includes(' ') || !n.includes('.') ? n.split(/\s+/)[0] : n.split('.')[0]; return (f || s.email.split(/[.@]/)[0]).replace(/^./, (c) => c.toUpperCase()); };
export const initials = (s) => { const p = String(s.name || s.email.split('@')[0]).split(/[\s.]+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); };

// ---- personal passwords (one 8-character password per person, as in the Certification dashboard) ----
// Each password is worked out from the session key, the address and a version number, so nothing has to be stored:
// the same key gives the same passwords on your computer and on Vercel. A reset raises that person's version:
// PASSWORD_VERSIONS=first.last@example.com=2,... in the settings, or `npm run passwords -- reset <email>` locally.
const PW_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
function derivePassword(email, v) {
  for (let i = 0; ; i++) {
    const h = crypto.createHmac('sha256', secretKey()).update(`nme-password:${email}:${v}:${i}`).digest();
    let p = ''; for (let k = 0; k < 8; k++) p += PW_ALPHABET[h[k] % PW_ALPHABET.length];
    if (/[A-Z]/.test(p) && /[a-z]/.test(p) && /[2-9]/.test(p)) return p;
  }
}
function passwordVersion(email) {
  const e = normEmail(email);
  for (const kv of list('PASSWORD_VERSIONS')) { const [k, v] = kv.split('='); if (normEmail(k) === e && Number(v) > 0) return Number(v); }
  return Number(readJSON('password-versions', {})[e]) || 1;
}
export async function ensurePasswords() { return accessList().length; }
export async function checkPassword(email, pw) {
  const e = normEmail(email);
  if (!allowed(e)) return null;
  const v = passwordVersion(e);
  const a = crypto.createHash('sha256').update(String(pw ?? '')).digest(), b = crypto.createHash('sha256').update(derivePassword(e, v)).digest();
  return crypto.timingSafeEqual(a, b) ? v : null;
}
export async function listPasswords() {
  return accessList().map((e) => ({ email: e, password: derivePassword(e, passwordVersion(e)), version: passwordVersion(e), admin: admins().includes(e) }));
}
export async function resetPassword(email) {
  const e = normEmail(email);
  if (!allowed(e)) throw new Error(`${e} is not on the access list`);
  if (IS_VERCEL || list('PASSWORD_VERSIONS').some((kv) => normEmail(kv.split('=')[0]) === e)) throw new Error(`Set PASSWORD_VERSIONS=${e}=${passwordVersion(e) + 1} in the settings instead (Vercel: Project → Settings → Environment Variables, then redeploy).`);
  await update('password-versions', {}, (d) => { d[e] = passwordVersion(e) + 1; return d; });
  return { email: e, password: derivePassword(e, passwordVersion(e)) };
}
export const canViewPasswords = (s) => isAdmin(s) && (s.method === 'sso' || !ssoEnabled()); // with SSO on, only after Microsoft sign-in

// Wrong passwords: at most 8 tries per address and per computer in 15 minutes.
const tries = new Map();
export function throttled(key) {
  const now = Date.now(), t = (tries.get(key) || []).filter((x) => now - x < 15 * 60e3);
  tries.set(key, t);
  return t.length >= 8;
}
export const noteFailure = (key) => tries.set(key, [...(tries.get(key) || []), Date.now()]);

// ---- Microsoft SSO ----
const GRAPH_SCOPES = ['https://graph.microsoft.com/Files.Read.All', 'https://graph.microsoft.com/Sites.Read.All'];
const graphState = () => readJSON('onedrive', { refused: null });
const REFUSED_COOKIE = 'nme_od_refused';
const askGraph = (req) => ONEDRIVE_LIVE === 'on' || (ONEDRIVE_LIVE === 'auto' && !graphState().refused && !(req && parseCookies(req)[REFUSED_COOKIE]));
const redirectUri = () => `${BASE_URL}${LAB_ON ? LAB_BASE : ''}/auth/callback`;
const tokenUrl = () => `${SSO.authority}/${encodeURIComponent(SSO.tenant)}/oauth2/v2.0/token`;

export function ssoStart({ next = '/app', basic = false } = {}, req = null) {
  const state = b64u(crypto.randomBytes(16)), nonce = b64u(crypto.randomBytes(16)), verifier = b64u(crypto.randomBytes(32));
  const graph = !basic && askGraph(req);
  const scope = ['openid', 'profile', 'email', 'offline_access', ...(graph ? GRAPH_SCOPES : [])].join(' ');
  const q = new URLSearchParams({
    client_id: SSO.clientId, response_type: 'code', response_mode: 'query', redirect_uri: redirectUri(), scope, state, nonce,
    code_challenge: b64u(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', prompt: 'select_account', domain_hint: DOMAINS()[0],
  });
  return {
    url: `${SSO.authority}/${encodeURIComponent(SSO.tenant)}/oauth2/v2.0/authorize?${q}`,
    cookie: cookie(OAUTH_COOKIE, seal({ state, nonce, verifier, graph, next: safeNext(next), exp: Date.now() + 10 * 60e3 }), 600),
  };
}
export const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)[\w\-./?=&%#]*$/.test(n) && !n.startsWith('/auth') ? n : '/app');

// The tenant refused OneDrive read access (consent needs an admin): remember it and sign in without it.
const CONSENT_REFUSED = /AADSTS(65001|65004|90094|90008|900971)|consent/i;

export async function ssoFinish(url, req) {
  const saved = unseal(parseCookies(req)[OAUTH_COOKIE]);
  const err = url.searchParams.get('error');
  if (err) {
    const desc = url.searchParams.get('error_description') || err;
    if (saved?.graph && (err === 'consent_required' || CONSENT_REFUSED.test(desc))) {
      if (ONEDRIVE_LIVE === 'auto') await update('onedrive', {}, () => ({ refused: new Date().toISOString(), reason: desc.split('\n')[0].slice(0, 300) }));
      return { retryBasic: true, next: saved.next, refusedCookie: cookie(REFUSED_COOKIE, '1', 30 * 86400) };
    }
    throw Object.assign(new Error(desc.split('\n')[0]), { code: err === 'access_denied' ? 'cancelled' : 'sso_error' });
  }
  if (!saved || saved.state !== url.searchParams.get('state')) throw Object.assign(new Error('The sign-in took too long or was started in another tab. Please try again.'), { code: 'sso_state' });
  const res = await fetch(tokenUrl(), {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: SSO.clientId, client_secret: SSO.clientSecret, grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: redirectUri(), code_verifier: saved.verifier }),
  });
  const tok = await res.json().catch(() => ({}));
  if (!res.ok || !tok.id_token) throw Object.assign(new Error(String(tok.error_description || 'Microsoft did not complete the sign-in').split('\n')[0]), { code: 'sso_error' });
  // The ID token comes straight from Microsoft's token endpoint over TLS, so its claims are checked, not its signature
  // (OpenID Connect Core 3.1.3.7).
  const claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString());
  if (claims.aud !== SSO.clientId) throw Object.assign(new Error('Token audience mismatch'), { code: 'sso_error' });
  if (claims.nonce !== saved.nonce) throw Object.assign(new Error('Token nonce mismatch'), { code: 'sso_error' });
  if (claims.exp * 1000 < Date.now()) throw Object.assign(new Error('Token expired'), { code: 'sso_error' });
  if (/^[0-9a-f-]{36}$/i.test(SSO.tenant) && claims.tid !== SSO.tenant) throw Object.assign(new Error('Account is not from the Example Solar tenant'), { code: 'sso_tenant' });
  const email = normEmail(claims.email || claims.preferred_username || claims.upn || '');
  if (!domainOk(email)) throw Object.assign(new Error(`Only ${DOMAINS().map((d) => '@' + d).join(', ')} accounts can sign in.`), { code: 'domain', email });
  if (!allowed(email)) throw Object.assign(new Error("This Microsoft account isn't on the tracker's access list."), { code: 'denied', email });
  const graph = saved.graph && /Files\.Read\.All/i.test(tok.scope || '') && tok.access_token ? { access: tok.access_token, refresh: tok.refresh_token || '', exp: Date.now() + (Number(tok.expires_in) || 3600) * 1000, scope: tok.scope } : null;
  if (graph && ONEDRIVE_LIVE === 'auto' && graphState().refused) await update('onedrive', {}, () => ({ refused: null }));
  const clearRefused = graph && parseCookies(req)[REFUSED_COOKIE] ? cookie(REFUSED_COOKIE, '', 0) : null;
  return { email, name: claims.name || '', method: 'sso', graph, next: saved.next, clear: [cookie(OAUTH_COOKIE, '', 0), ...(clearRefused ? [clearRefused] : [])] };
}

// ---- Microsoft tokens for OneDrive reading ----
// The refresh token rides in an encrypted, HttpOnly cookie tied to the session (split over several cookies if long),
// so nothing is stored on the server and it works on Vercel, where each request may reach a different instance.
// Access tokens are kept in memory for the hour they last; a fresh instance gets a new one with the refresh token.
const OD_COOKIE = 'nme_od', OD_CHUNK = 3500;
const access = new Map(); // sid -> { access, exp }
function odCookies(sid, t) {
  const v = encrypt('graph', JSON.stringify({ sid, refresh: t.refresh, scope: t.scope || '' })), out = [];
  for (let i = 0, k = 0; i < v.length || k === 0; i += OD_CHUNK, k++) out.push(cookie(`${OD_COOKIE}${k}`, v.slice(i, i + OD_CHUNK), SESSION_HOURS * 3600));
  for (let k = out.length, n = Math.max(out.length, 4); k < n; k++) out.push(cookie(`${OD_COOKIE}${k}`, '', 0)); // drop leftovers of a longer one
  return out;
}
function readOd(req, sid) {
  const c = parseCookies(req); let v = '';
  for (let k = 0; c[`${OD_COOKIE}${k}`]; k++) v += c[`${OD_COOKIE}${k}`];
  if (!v) return null;
  try { const t = JSON.parse(decrypt('graph', v)); return t.sid === sid && t.refresh ? t : null; } catch { return null; }
}
export function saveGraphToken(sid, t) { if (t.access) access.set(sid, { access: t.access, exp: t.exp }); return t.refresh ? odCookies(sid, t) : []; }
export function dropGraphToken(sid) { access.delete(sid); return [0, 1, 2, 3].map((k) => cookie(`${OD_COOKIE}${k}`, '', 0)); }
export const hasGraphToken = (req, sid) => access.has(sid) || !!readOd(req, sid);
// -> { token, cookies } where cookies carry a renewed refresh token when Microsoft issued one
export async function graphToken(req, sid) {
  const hit = access.get(sid);
  if (hit && hit.exp - 120e3 > Date.now()) return { token: hit.access, cookies: [] };
  const t = readOd(req, sid);
  if (!t) throw Object.assign(new Error('expired'), { code: hit ? 'needs_reauth' : 'server_not_connected' });
  const res = await fetch(tokenUrl(), {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: SSO.clientId, client_secret: SSO.clientSecret, grant_type: 'refresh_token', refresh_token: t.refresh, scope: ['offline_access', ...GRAPH_SCOPES].join(' ') }),
  });
  const tok = await res.json().catch(() => ({}));
  if (!res.ok || !tok.access_token) { access.delete(sid); throw Object.assign(new Error('expired'), { code: 'needs_reauth' }); }
  const nt = { access: tok.access_token, refresh: tok.refresh_token || t.refresh, exp: Date.now() + (Number(tok.expires_in) || 3600) * 1000, scope: tok.scope || t.scope };
  access.set(sid, { access: nt.access, exp: nt.exp });
  return { token: nt.access, cookies: tok.refresh_token && tok.refresh_token !== t.refresh ? odCookies(sid, nt) : [] };
}
export const onedriveStatus = () => ({ mode: ONEDRIVE_LIVE, refused: graphState().refused, reason: graphState().reason || '' });
export { ssoEnabled };
