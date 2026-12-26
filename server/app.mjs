// Example Solar New Material Evaluation & BOM Revision Tracker: every page and API, as one request handler.
// server/server.mjs runs it on your own computer (npm start); api/index.mjs runs it on Vercel.
//
//   /                -> the tracker if you are signed in, otherwise the sign-in page
//   /login           -> sign-in page (Microsoft SSO, or email + personal password)
//   /auth/*          -> sign-in, Microsoft callback, settings the sign-in page needs
//   /logout          -> signs out
//   /app             -> the tracker (signed-in people on the access list only)
//   /api/m365/<tool> -> OneDrive reading for the tracker (read_resource, sharepoint_search)
//   /api/agent       -> Ask Agent through Claude (when ANTHROPIC_API_KEY is set)
//   /api/store       -> shared CTM studies, baselines and production CTM (data/private/store-*.json)
//   /api/evals       -> new evaluations and their test requests to the lab (lab mode, server/requests.mjs)
//   /admin/passwords -> admins: everyone's email sign-in password
//   /healthz         -> is it up
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, BASE_URL, VERSION, IS_VERCEL, PRIVATE_DIR, env, altLoginEnabled, ssoEnabled } from './config.mjs';
import * as A from './auth.mjs';
import { pages, trackerFor, labPage, labSignInPage, lastBuildError } from './pages.mjs';
import { LAB_ON, LAB_BASE, LAB_TABS, LAB_SIGN_IN, withLab, labSession, fromLab, canWrite, labFeed } from './lab.mjs';
import { listEvals, addEval, retryEval, amendEval, removeEval, requestHealth } from './requests.mjs';
import { readResource, search } from './graph.mjs';
import { agentReady, askClaude } from './agent.mjs';
import { logSignIn } from './store.mjs';
import { STORE_COLS, listDocs, patchDoc, setDoc, delDoc, history, rightsOf, approverList, peopleList } from './shared.mjs';

const WEB = path.join(ROOT, 'web');
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
// Inside the lab dashboard the section sits in a frame of the same site; everywhere else it may not be framed.
const SECURITY = { 'x-frame-options': LAB_ON ? 'SAMEORIGIN' : 'DENY', ...(LAB_ON ? { 'content-security-policy': "frame-ancestors 'self'" } : {}), 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' };
const MAX_BODY = 4 * 1024 * 1024;

const send = (res, status, body, headers = {}) => { res.writeHead(status, { ...SECURITY, ...headers }); res.end(body); };
const html = (res, body, headers = {}) => send(res, 200, body, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers });
const json = (res, status, obj, headers = {}) => send(res, status, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
const redirect = (res, to, headers = {}) => send(res, 302, '', { location: to, 'cache-control': 'no-store', ...headers });
// Behind the lab server every request comes from the same computer, so there the lab's user stands in for the address:
// eight wrong passwords slow down that person, not everyone.
const ipOf = (req) => (LAB_ON ? `lab:${String(req.headers['x-lab-user'] || '').slice(0, 120)}` : req.socket.remoteAddress || '');

async function readJsonBody(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw Object.assign(new Error('Request too large'), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}
// Requests that change something must come from this site's own pages.
const sameOrigin = (req) => { const o = req.headers.origin; if (!o) return req.headers['sec-fetch-site'] !== 'cross-site'; const host = LAB_ON && fromLab(req) && req.headers['x-forwarded-host'] ? String(req.headers['x-forwarded-host']).split(',')[0].trim() : req.headers.host;
  try { return new URL(o).host === host; } catch { return false; } };

function m365For(s, req) {
  if (s.method === 'lab') return { ok: false, why: 'Inside the lab dashboard the GRN tracker and lab folder come from the copy saved on this server, not live from OneDrive.' };
  if (s.method !== 'sso') return { ok: false, why: 'You signed in with email and password, so the tracker can’t read OneDrive and shows the saved snapshot. Sign out and sign in with Microsoft to fetch live.' };
  if (A.hasGraphToken(req, s.sid)) return { ok: true, why: '' };
  const st = A.onedriveStatus();
  if (st.mode === 'off') return { ok: false, why: 'Live OneDrive reading is switched off on this server (ONEDRIVE_LIVE=off), so the tracker shows the saved snapshot.' };
  if (st.refused) return { ok: false, why: 'Microsoft sign-in worked, but the Example Solar tenant hasn’t approved OneDrive reading (Files.Read.All, Sites.Read.All) for this site, so the tracker shows the saved snapshot. An Entra ID admin can grant it on the app registration.' };
  return { ok: false, why: 'OneDrive reading wasn’t granted at this sign-in, so the tracker shows the saved snapshot. Sign out and sign in with Microsoft again.' };
}
// CTM studies, saved baselines and production CTM are kept in data/private/store-<collection>.json on this computer.
// On Vercel the disk is wiped between runs, so there the tracker keeps them in each browser instead (store: false).
const STORE_DURABLE = !IS_VERCEL;
// Gate documents uploaded from the life-cycle planner, kept in data/private/files on this computer (not on Vercel).
// The same kinds of file claude.ai accepts: PDF, images, video, CSV and plain text, up to 32 MB. Office files are refused.
const FILE_DIR = path.join(PRIVATE_DIR, 'files');
const FILE_MAX = 32 * 1024 * 1024;
const FILE_TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'text/csv': 'csv', 'text/plain': 'txt', 'text/markdown': 'md', 'application/json': 'json' };
// Office files, drawings and mails are kept too; they are only ever downloaded, never opened in the page.
const FILE_EXT = new Set(['docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'dwg', 'dxf', 'step', 'stp', 'msg', 'eml', 'zip']);
const FILE_INLINE = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'text/plain', 'text/csv']);
const fileId = (s) => (/^[a-f0-9]{24}$/.test(String(s || '')) ? String(s) : '');
async function saveUpload(req, url, who) {
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(String(url.searchParams.get('name') || '')) || [])[1], given = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), type = FILE_TYPES[given] ? given : ext && FILE_EXT.has(ext.toLowerCase()) ? 'application/octet-stream' : '';
  if (!type) throw Object.assign(new Error('This kind of file can’t be stored here. PDF, images, video, text, Office files, drawings (DWG, DXF, STEP), mails and ZIP can.'), { status: 415 });
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > FILE_MAX) throw Object.assign(new Error('Files can be up to 32 MB.'), { status: 413 }); chunks.push(c); }
  if (!size) throw Object.assign(new Error('The file is empty.'), { status: 400 });
  fs.mkdirSync(FILE_DIR, { recursive: true, mode: 0o700 });
  const id = crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(path.join(FILE_DIR, id), Buffer.concat(chunks), { mode: 0o600 });
  const name = String(url.searchParams.get('name') || `document.${FILE_TYPES[type]}`).replace(/[\r\n"\\/]/g, ' ').slice(0, 160);
  fs.writeFileSync(path.join(FILE_DIR, `${id}.json`), JSON.stringify({ name, type, size, at: new Date().toISOString(), by: who }), { mode: 0o600 });
  return { id, url: `${LAB_ON ? LAB_BASE : ''}/files/${id}`, sizeBytes: size, contentType: type };
}

const userInfo = (s, req) => ({ name: s.name, first: A.firstName(s), initials: A.initials(s), email: s.email, method: s.method, admin: s.method === 'lab' ? s.role === 'admin' : A.isAdmin(s), ...(STORE_DURABLE ? { rights: rightsOf(s) } : {}), m365: m365For(s, req), agent: agentReady(), store: STORE_DURABLE });

// On Vercel the session key must come from the project settings. Until it is there, every page explains how to add it.
// The suggested value is made in the visitor's browser and never reaches the server.
const SETUP_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Finish setup · NME Tracker</title>
<link rel="icon" type="image/png" href="/assets/favicon-32.png"><style>body{font:15px/1.55 system-ui,Segoe UI,sans-serif;color:#0B1F2A;background:#F4F8FA;margin:0}main{max-width:720px;margin:48px auto;background:#fff;border:1px solid #E3EAEF;border-radius:14px;padding:28px 32px}h1{margin:0 0 6px;font-size:22px}ol{padding-left:20px}li{margin:8px 0}code,#k{font:600 13px ui-monospace,Consolas,monospace;background:#F2F8FB;border:1px solid #CFE0EA;border-radius:6px;padding:2px 6px}#k{display:block;padding:10px;word-break:break-all;margin:8px 0}button{font:600 14px system-ui;background:#0077B3;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer}p.s{color:#5E707B;font-size:13px}</style></head><body><main>
<img src="/assets/rs-logo.png" alt="Example Solar" width="120"><h1>Finish setup: add the session key</h1>
<p>The NME Tracker is deployed. Before anyone can sign in, it needs its own secret key in the Vercel project settings.</p>
<ol><li>Copy this random key. It was made in your browser just now and has not been sent anywhere.<span id="k"></span><button type="button" id="c">Copy key</button></li>
<li>In Vercel, open the project <b>renewsys-nme-tracker</b> → <b>Settings</b> → <b>Environment Variables</b>. Add <code>SESSION_SECRET</code>, paste the key as its value, tick Production (and Preview), mark it <b>Sensitive</b> and save.</li>
<li>Open <b>Deployments</b>, choose <b>⋯</b> next to the latest one, then <b>Redeploy</b>.</li>
<li>Open <code>/admin/passwords</code> on this site and paste the same key to see everyone's email sign-in password.</li></ol>
<p class="s">Keep the key private: it signs sign-in sessions and the personal passwords are worked out from it. If you change it later, everyone signs in again and gets new passwords.</p>
<script>const b=new Uint8Array(48);crypto.getRandomValues(b);const k=btoa(String.fromCharCode(...b)).split('+').join('-').split('/').join('_').split('=').join('');document.getElementById('k').textContent=k;document.getElementById('c').onclick=()=>navigator.clipboard.writeText(k).then(()=>{document.getElementById('c').textContent='Copied'});</script>
</main></body></html>`;

const pwEsc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PW_STYLE = '<style>body{font:14px/1.5 system-ui,Segoe UI,sans-serif;color:#0B1F2A;margin:32px auto;max-width:820px;padding:0 16px}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #E3EAEF}th{font-size:12px;text-transform:uppercase;color:#5E707B}code{font:600 14px ui-monospace,Consolas,monospace;background:#F2F8FB;padding:2px 6px;border-radius:5px}p{color:#5E707B}a{color:#0077B3}input{font:14px ui-monospace,Consolas,monospace;width:100%;max-width:520px;padding:8px;border:1px solid #CFE0EA;border-radius:8px}button{font:600 14px system-ui;background:#0077B3;color:#fff;border:0;border-radius:8px;padding:8px 14px;margin-top:8px;cursor:pointer}</style>';
const pwHead = (t) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${t} · NME Tracker</title>${PW_STYLE}</head><body>`;
async function passwordList(res) {
  const rows = await A.listPasswords();
  return html(res, `${pwHead('Email sign-in passwords')}<h1>Email sign-in passwords</h1><p>One personal password per person on the access list. Send each person only their own. To give someone a new password, raise their number in <b>PASSWORD_VERSIONS</b> (${IS_VERCEL ? 'Vercel: Project → Settings → Environment Variables, then redeploy' : 'or run <code>npm run passwords -- reset &lt;email&gt;</code>'}). <a href="/app">Open the tracker</a></p>
<table><thead><tr><th>Email</th><th>Password</th><th>Version</th><th>Admin</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${pwEsc(r.email)}</td><td><code>${pwEsc(r.password)}</code></td><td>${r.version}</td><td>${r.admin ? 'yes' : ''}</td></tr>`).join('')}</tbody></table></body></html>`, { 'x-robots-tag': 'noindex' });
}
const KEY_FORM = (msg = '') => `${pwHead('Password list')}<h1>Email sign-in passwords</h1><p>Paste the site's session key (<code>SESSION_SECRET</code> from the Vercel project settings, or <code>.env</code>) to see the list. Admins who signed in${ssoEnabled() ? ' with Microsoft' : ''} see it without the key.</p>${msg ? `<p style="color:#B42318">${msg}</p>` : ''}<form method="post" action="/admin/passwords"><input name="key" type="password" autocomplete="off" required autofocus><br><button type="submit">Show the list</button></form></body></html>`;
const keyMatches = (k) => { const s = env('SESSION_SECRET'); if (!s || !k) return false; const a = crypto.createHash('sha256').update(String(k)).digest(), b = crypto.createHash('sha256').update(s).digest(); return crypto.timingSafeEqual(a, b); };

const loginUrl = (e, extra = {}) => `${LAB_ON ? `${LAB_BASE}/` : '/login'}?${new URLSearchParams({ ...(e ? { e } : {}), ...extra })}`;

// The Microsoft window inside the lab: tells the section's sign-in page how it went, then closes itself.
const ssoWindow = (res, msg, headers = {}) => html(res, `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Material Evaluation sign-in</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;margin:20vh auto;max-width:360px;padding:0 20px;text-align:center}</style></head><body><p>${msg.ok ? 'You’re signed in.' : 'The sign-in didn’t finish.'} You can close this window and go back to the lab dashboard.</p><script>const c=new BroadcastChannel('nme-sign-in');c.postMessage(${JSON.stringify(msg).replace(/</g, '\\u003c')});setTimeout(()=>window.close(),150)</script></body></html>`, headers);

async function route(req, res) {
  const url = new URL(req.url, BASE_URL);
  // On Vercel every path is rewritten to /api/index?__p=<path>; put the original path back.
  if (url.searchParams.has('__p')) { const op = url.searchParams.get('__p'); url.searchParams.delete('__p'); url.pathname = op.startsWith('/') ? op : `/${op}`; }
  // Behind the lab server the section lives under LAB_BASE (/nme); the lab may forward the path with or without it.
  if (LAB_ON && (url.pathname === LAB_BASE || url.pathname.startsWith(`${LAB_BASE}/`))) url.pathname = url.pathname.slice(LAB_BASE.length) || '/';
  const p = url.pathname;
  if (IS_VERCEL && !env('SESSION_SECRET') && !(p === '/runtime.js' || p.startsWith('/assets/') || p === '/healthz')) return send(res, 503, SETUP_PAGE, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  if (LAB_ON) {
    if (req.method === 'GET' && p === '/healthz') return json(res, 200, { ok: true, version: VERSION, host: 'lab', requests: requestHealth() });
    if (!fromLab(req)) return send(res, 401, 'Open Material Evaluation from Example Lab.', { 'content-type': 'text/plain; charset=utf-8' });
    if (/^\/(login|admin)(\/|$)/.test(p) || (!LAB_SIGN_IN && /^\/(logout|auth)(\/|$)/.test(p))) return send(res, 404, 'Sign-in is handled by Example Lab.', { 'content-type': 'text/plain; charset=utf-8' });
  }
  const inLab = LAB_ON ? labSession(req) : null, own = LAB_ON && !LAB_SIGN_IN ? null : A.getSession(req);
  const session = !LAB_ON ? own : LAB_SIGN_IN ? inLab && own && withLab(own, inLab) : inLab;
  if (LAB_ON) {
    if (!inLab) return json(res, 401, { error: 'The lab server did not say who is signed in' });
    if (LAB_SIGN_IN && req.method === 'GET') {
      if (p === '/auth/me') return json(res, 200, session ? { ok: true, name: session.name } : { ok: false });
      if ((p === '/' || p === '/app') && !session) return html(res, labSignInPage(LAB_BASE, { sso: ssoEnabled(), alt: altLoginEnabled(), e: String(url.searchParams.get('e') || (A.parseCookies(req)[A.SESSION_COOKIE] ? 'expired' : '')).replace(/[^a-z_]/g, '') }));
    }
    if (req.method === 'GET' && (p === '/' || p === '/app') && session) return html(res, labPage({ ...userInfo(session, req), lab: true, own: !!session.own, canWrite: canWrite(session) }, LAB_BASE, { shell: false, tabs: LAB_TABS }));
    if (req.method === 'GET' && p === '/api/lab' && !session) return json(res, 401, { error: 'Not signed in', code: 'signed_out' });
    if (req.method === 'GET' && p === '/api/lab') { try { return json(res, 200, await labFeed()); } catch (e) { return json(res, e.status || 502, { error: e.message }); } }
  }

  if (req.method === 'GET' && p === '/') return redirect(res, session ? '/app' : '/login');
  if (req.method === 'GET' && p === '/healthz') return json(res, 200, { ok: true, version: VERSION, host: IS_VERCEL ? 'vercel' : 'local', sessionKey: !!env('SESSION_SECRET') || !IS_VERCEL, sso: ssoEnabled(), emailSignIn: altLoginEnabled(), onedrive: A.onedriveStatus().mode, agent: agentReady(), buildError: lastBuildError() });

  // ---- sign-in ----
  if (req.method === 'GET' && p === '/login') return session ? redirect(res, A.safeNext(url.searchParams.get('next') || '/app')) : html(res, pages().login);
  if (req.method === 'GET' && p === '/auth/config') return json(res, 200, { sso: ssoEnabled(), alt: altLoginEnabled(), version: VERSION });
  if (req.method === 'GET' && p === '/auth/sso') {
    if (!ssoEnabled()) return LAB_ON ? ssoWindow(res, { e: 'sso_off' }) : redirect(res, loginUrl('sso_off'));
    const { url: to, cookie } = A.ssoStart({ next: url.searchParams.get('next') || '/app', basic: url.searchParams.get('basic') === '1' }, req);
    return redirect(res, to, { 'set-cookie': cookie });
  }
  if (req.method === 'GET' && p === '/auth/callback') {
    try {
      const r = await A.ssoFinish(url, req);
      if (r.retryBasic) { console.warn('[sso] the tenant refused OneDrive read access; signing in without it'); return redirect(res, `${LAB_ON ? LAB_BASE : ''}/auth/sso?basic=1&next=${encodeURIComponent(r.next || '/app')}`, { 'set-cookie': r.refusedCookie }); }
      const { session: s, header } = A.newSessionCookie(r);
      const od = r.graph ? A.saveGraphToken(s.sid, r.graph) : [];
      logSignIn({ email: s.email, method: 'sso', onedrive: !!r.graph, ip: ipOf(req) });
      if (LAB_ON) return ssoWindow(res, { ok: true, name: withLab(s, inLab).name }, { 'set-cookie': [header, ...r.clear, ...od] });
      return redirect(res, r.next || '/app', { 'set-cookie': [header, ...r.clear, ...od] });
    } catch (e) {
      logSignIn({ email: e.email || '', method: 'sso', failed: e.code || 'error', ip: ipOf(req) });
      if (LAB_ON) return ssoWindow(res, { e: ['denied', 'domain', 'sso_tenant', 'sso_state', 'cancelled'].includes(e.code) ? e.code : 'sso_error', u: String(e.email || '').slice(0, 120), d: e.code === 'sso_error' ? String(e.message).slice(0, 200) : '' });
      return redirect(res, loginUrl(['denied', 'domain', 'sso_tenant', 'sso_state', 'cancelled'].includes(e.code) ? e.code : 'sso_error', { ...(e.email ? { u: e.email } : {}), ...(e.code === 'sso_error' ? { d: String(e.message).slice(0, 200) } : {}) }));
    }
  }
  if (req.method === 'POST' && p === '/auth/login') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'Cross-site request refused' });
    if (!altLoginEnabled()) return json(res, 403, { error: 'Email sign-in is switched off on this server. Use Microsoft sign-in.' });
    const b = await readJsonBody(req), email = A.normEmail(b.email), ip = ipOf(req);
    if (A.throttled(`ip:${ip}`) || A.throttled(`em:${email}`)) return json(res, 429, { error: 'Too many tries. Wait 15 minutes, or use Microsoft sign-in.' });
    if (!A.domainOk(email)) return json(res, 400, { error: 'Please use your @example.com email address.' });
    const pv = await A.checkPassword(email, b.password);
    if (pv == null) {
      A.noteFailure(`ip:${ip}`); A.noteFailure(`em:${email}`);
      logSignIn({ email, method: 'password', failed: A.allowed(email) ? 'password' : 'not_listed', ip });
      return json(res, 401, { error: A.allowed(email) ? 'That email and password don’t match.' : 'This address isn’t on the tracker’s access list. Ask the Certification team to add it.', code: A.allowed(email) ? 'wrong' : 'denied' });
    }
    const { header } = A.newSessionCookie({ email, name: '', method: 'password', pv });
    logSignIn({ email, method: 'password', ip });
    return json(res, 200, { ok: true, next: A.safeNext(b.next), ...(LAB_ON ? { name: withLab({ email, name: '' }, inLab).name } : {}) }, { 'set-cookie': header });
  }
  if (req.method === 'GET' && p === '/logout') {
    return redirect(res, loginUrl('signed_out'), { 'set-cookie': [A.clearSessionCookie(), ...A.dropGraphToken(session ? session.sid : '')] });
  }

  // ---- static files the pages use (no secrets in web/) ----
  if (req.method === 'GET' && (p === '/runtime.js' || p.startsWith('/assets/'))) {
    const f = path.join(WEB, path.normalize(p).replace(/^([/\\])+/, ''));
    if (!f.startsWith(WEB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, 'Not found');
    return send(res, 200, fs.readFileSync(f), { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': p === '/runtime.js' ? 'no-cache' : 'public, max-age=86400' });
  }
  if (req.method === 'GET' && p === '/favicon.ico') return redirect(res, '/assets/favicon-32.png');

  // ---- everything below needs a signed-in person ----
  if (req.method === 'GET' && (p === '/app' || p === '/app/')) {
    if (!session) return redirect(res, loginUrl(A.parseCookies(req)[A.SESSION_COOKIE] ? 'expired' : '', { next: '/app' }));
    return html(res, trackerFor(userInfo(session, req)));
  }
  if (p === '/admin/passwords') {
    if (req.method === 'GET' && session && A.canViewPasswords(session)) return passwordList(res);
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return send(res, 403, 'Cross-site request refused');
      const ip = ipOf(req);
      if (A.throttled(`key:${ip}`)) return html(res, KEY_FORM('Too many tries. Wait 15 minutes.'));
      const chunks = []; for await (const c of req) { chunks.push(c); if (chunks.length > 64) break; }
      const key = new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('key');
      if (keyMatches(key)) return passwordList(res);
      A.noteFailure(`key:${ip}`);
      return html(res, KEY_FORM(env('SESSION_SECRET') ? 'That key doesn’t match this site’s SESSION_SECRET.' : 'This site has no SESSION_SECRET set, so the list opens only for signed-in admins (npm run passwords on the computer that hosts it).'));
    }
    return html(res, KEY_FORM(session && A.isAdmin(session) && ssoEnabled() ? 'Sign in with Microsoft to see the list without the key.' : ''));
  }
  // the company's design formats, filled in the page (src/exports.js); only for people who are signed in
  if (req.method === 'GET' && /^\/formats\/0[3-8]\.docx$/.test(p)) {
    if (!session) return json(res, 401, { error: 'Not signed in', code: 'signed_out' }); const f = path.join(ROOT, 'data', 'formats', path.basename(p)); if (!fs.existsSync(f)) return send(res, 404, 'Not found', { 'content-type': 'text/plain; charset=utf-8' });
    return send(res, 200, fs.readFileSync(f), { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'cache-control': 'private, max-age=3600' });
  }
  // the built-in CTM workbook, to start a revision from (src/engine.js)
  if (req.method === 'GET' && p === '/ctm/CTM_Fundamentals_Model.xlsx') {
    if (!session) return json(res, 401, { error: 'Not signed in', code: 'signed_out' }); const f = path.join(ROOT, 'data', 'ctm', 'CTM_Fundamentals_Model.xlsx'); if (!fs.existsSync(f)) return send(res, 404, 'Not found', { 'content-type': 'text/plain; charset=utf-8' });
    return send(res, 200, fs.readFileSync(f), { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'cache-control': 'private, max-age=3600' });
  }
  if (req.method === 'GET' && p.startsWith('/files/')) {
    if (!session) return redirect(res, loginUrl('', { next: '/app' }));
    const id = fileId(p.slice(7)), f = id && path.join(FILE_DIR, id);
    if (!f || !fs.existsSync(f)) return send(res, 404, 'Not found', { 'content-type': 'text/plain; charset=utf-8' });
    let meta = {}; try { meta = JSON.parse(fs.readFileSync(`${f}.json`, 'utf8')); } catch {}
    const type = FILE_TYPES[meta.type] ? meta.type : 'application/octet-stream', name = String(meta.name || 'document').replace(/[^\w .()-]/g, '_');
    return send(res, 200, fs.readFileSync(f), { 'content-type': type, 'cache-control': 'private, max-age=3600', 'content-security-policy': `default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'${type === 'application/pdf' ? '' : '; sandbox'}`, 'content-disposition': `${FILE_INLINE.has(type) ? 'inline' : 'attachment'}; filename="${name}"` });
  }
  if (p === '/api/files' && req.method === 'POST') {
    if (!session) return json(res, 401, { error: 'Not signed in', code: 'signed_out' });
    if (!sameOrigin(req)) return json(res, 403, { error: 'Cross-site request refused' });
    if (!canWrite(session)) return json(res, 403, { error: 'Your lab account can view but not change this.', code: 'read_only' });
    if (!STORE_DURABLE) return json(res, 403, { error: 'Uploads aren’t kept on this host. Add the document’s OneDrive link instead.', code: 'not_granted' });
    try { return json(res, 200, await saveUpload(req, url, session.name || session.email || '')); }
    catch (e) { return json(res, e.status || 500, { error: e.status ? e.message : 'The upload failed', code: e.status === 415 ? 'unsupported_type' : e.status === 413 ? 'too_large' : 'tool_error' }); }
  }
  if (p.startsWith('/api/')) {
    if (!session) return json(res, 401, { error: 'Not signed in', code: 'signed_out' });
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST' });
    if (!sameOrigin(req)) return json(res, 403, { error: 'Cross-site request refused' });
    const b = await readJsonBody(req);
    if (p === '/api/m365/read_resource' || p === '/api/m365/sharepoint_search') {
      if (!m365For(session, req).ok) return json(res, 403, { error: m365For(session, req).why, code: 'server_not_connected' });
      let renewed = [];
      try {
        const { token, cookies } = await A.graphToken(req, session.sid); renewed = cookies;
        const text = p.endsWith('read_resource') ? await readResource(token, b.args || {}) : await search(token, b.args || {});
        return json(res, 200, { text, at: Date.now() }, renewed.length ? { 'set-cookie': renewed } : {});
      } catch (e) {
        const drop = e.code === 'needs_reauth' ? A.dropGraphToken(session.sid) : renewed;
        return json(res, e.code === 'server_unavailable' ? 503 : e.code === 'server_not_connected' ? 403 : 422, { error: e.code === 'server_not_connected' ? m365For(session, req).why : e.message, code: e.code || 'tool_error' }, drop.length ? { 'set-cookie': drop } : {});
      }
    }
    if (p === '/api/agent') {
      if (!agentReady()) return json(res, 403, { error: 'Ask Agent runs offline on this server', code: 'not_granted' });
      try { return json(res, 200, { text: await askClaude(b.messages) }); }
      catch (e) { return json(res, e.status || 502, { error: e.message, code: 'tool_error' }); }
    }
    if (p === '/api/evals' && LAB_ON) {
      if (b.op !== 'list' && !canWrite(session)) return json(res, 403, { error: 'Your lab account can view but not change this.', code: 'read_only' });
      try {
        if (b.op === 'list') return json(res, 200, listEvals());
        if (b.op === 'add') return json(res, 200, { ev: await addEval(session, inLab.email, b) });
        if (b.op === 'retry') return json(res, 200, { ev: await retryEval(session, String(b.id || '')) });
        if (b.op === 'amend') return json(res, 200, { ev: await amendEval(session, String(b.id || ''), b.eval) });
        if (b.op === 'del') return json(res, 200, await removeEval(session, String(b.id || '')));
      } catch (e) { if (!e.status) throw e; return json(res, e.status, { error: e.message, code: e.code || '', ...(e.ids ? { ids: e.ids } : {}) }); }
      return json(res, 400, { error: 'Unknown operation' });
    }
    if (p === '/api/store') {
      if (!STORE_DURABLE) return json(res, 403, { error: 'Shared saving is not available on this host', code: 'not_granted' });
      if (!STORE_COLS.includes(b.col)) return json(res, 400, { error: 'Unknown collection' });
      const id = String(b.id || ''), okId = /^[A-Za-z0-9_-]{1,120}$/.test(id);
      try {
        if (b.op === 'list') { const docs = listDocs(b.col), rev = crypto.createHash('sha1').update(JSON.stringify(docs)).digest('base64url').slice(0, 16); return json(res, 200, b.rev === rev ? { rev, same: true } : { rev, docs }); }
        if (b.op === 'history' && okId) return json(res, 200, { log: history(b.col, id) });
        if (b.op === 'rights') return json(res, 200, { ...rightsOf(session), approvers: approverList(), people: peopleList() });
        if (!canWrite(session)) return json(res, 403, { error: 'Your lab account can view but not change this.', code: 'read_only' });
        if (!okId) return json(res, 400, { error: 'Bad document id' });
        if (b.op === 'patch') return json(res, 200, await patchDoc(b.col, id, b.ops, session));
        if (b.op === 'set') { if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data) || JSON.stringify(b.data).length > 256 * 1024) return json(res, 400, { error: 'Bad document' }); return json(res, 200, await setDoc(b.col, id, b.data, session)); }
        if (b.op === 'del') return json(res, 200, await delDoc(b.col, id, session));
      } catch (e) { if (!e.status) throw e; return json(res, e.status, { error: e.message, code: e.code || '' }); }
      return json(res, 400, { error: 'Unknown operation' });
    }
    if (p === '/api/files/del') {
      if (!canWrite(session)) return json(res, 403, { error: 'Your lab account can view but not change this.', code: 'read_only' });
      if (!STORE_DURABLE) return json(res, 403, { error: 'Uploads aren’t kept on this host', code: 'not_granted' });
      const id = fileId(b.id); if (!id) return json(res, 400, { error: 'Bad file id' });
      for (const f of [path.join(FILE_DIR, id), path.join(FILE_DIR, `${id}.json`)]) fs.rmSync(f, { force: true });
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'No such API' });
  }
  return send(res, 404, 'Not found', { 'content-type': 'text/plain; charset=utf-8' });
}

export async function handle(req, res) {
  try { await route(req, res); }
  catch (e) {
    console.error(`[server] ${req.method} ${req.url}: ${e.stack || e.message}`);
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server' });
  }
}
export default handle;
