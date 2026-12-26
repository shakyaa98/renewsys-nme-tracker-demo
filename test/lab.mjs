// Checks lab mode end to end: a stand-in lab server signs people in, forwards /nme/* and shares its register.
// All names, modules and PP lines here are made up. Run: npm run test:lab   (add --keep to leave it running on :9101)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startMock, GRN_DRIVE, GRN_ITEM } from './mock-microsoft.mjs';
import { nmeRequests, memoryStore } from '../contract/lab-adapter.example.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = crypto.randomBytes(24).toString('hex'), NME = 9102, LAB = 9101;
const priv = fs.mkdtempSync(path.join(os.tmpdir(), 'nme-lab-'));
fs.cpSync(path.join(ROOT, 'data'), priv, { recursive: true, filter: (f) => !f.includes('private') });
let feedUp = true;
const PEOPLE = { reader: { name: 'Test Reader', role: 'read' }, writer: { name: 'Test Writer', role: 'write' } };
const FEED = { version: 1, asOf: '2026-12-24T09:59:38+05:30', snapshot: 'T1', lines: [
  { module: 'TEST0000000001', customer: 'Test', plan: 'NME', pp: '90114', purpose: 'made-up line', registerStatus: 'Completed', tests: [{ code: 'TC', name: 'TC-200', days: 45, status: 'Completed', chamber: 'CL-T1', start: '2026-10-12', end: '2026-12-01', progress: 100, result: 'Pass' }] },
  { module: 'TEST0000000002', customer: 'Test', plan: 'NME', pp: '90114', purpose: 'made-up line', registerStatus: 'Completed', tests: [{ code: 'DH', name: 'DH-1000 h', days: 42, status: 'Completed', chamber: 'CL-T2', start: '2026-10-12', end: '2026-11-28', progress: 100, result: 'Pass' }] },
  ...[4, 5, 6].map((i) => ({ module: `TEST000000000${i}`, customer: 'Test', plan: 'NME', pp: '90109', purpose: 'made-up line', registerStatus: 'Completed', tests: [{ code: 'HF', name: 'HF-10', days: 10, status: 'Completed', chamber: 'CL-T3', start: '2026-09-01', end: '2026-09-12', progress: 100, result: 'Pass' }] })),
  { module: 'TEST0000000003', customer: 'Test', plan: 'RMP', pp: '90114', purpose: 'not NME: must not be shared', registerStatus: 'Running', tests: [] },
] };

// The lab's side of the test request link, as in contract/lab-adapter.example.mjs, with switches to break it.
const rq = { store: memoryStore('TEST/RT/26-27/'), how: 'up', posts: 0 }; const rqHandle = nmeRequests({ key: KEY, store: { find: (k) => rq.store.find(k), list: () => rq.store.list(), create: (m) => rq.store.create(m) } });
function labRequests(req, res) {
  if (req.method === 'POST') rq.posts++;
  if (rq.how === 'down') { req.resume(); return req.socket.destroy(); }
  if (rq.how === 'error') { req.resume(); res.writeHead(500); return res.end('oops'); }
  if (rq.how === 'missing') { req.resume(); res.writeHead(404); return res.end(); }
  if (rq.how === 'lose' && req.method === 'POST') { const fake = { writeHead() {}, end() { req.socket.destroy(); } }; return rqHandle(req, fake); } // the request is raised, but the answer never arrives
  if (rq.how === 'refuse' && req.method === 'POST') { req.resume(); res.writeHead(422, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'The lab needs: lot number.', fields: ['lot number'] })); }
  if (rq.how === 'nonumber' && req.method === 'POST') { req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
  if (rq.how === 'short' && req.method === 'POST') { const w = { writeHead: (...a) => res.writeHead(...a), end: (b) => res.end(JSON.stringify({ ...JSON.parse(b), tests: 2 })) }; return rqHandle(req, w); }
  if (rq.how === 'empty' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"version":1,"requests":[]}'); }
  return rqHandle(req, res);
}

// ---- the stand-in lab server: this is all the lab dashboard has to do ----
const lab = http.createServer((req, res) => {
  const who = PEOPLE[(/lab_user=(\w+)/.exec(req.headers.cookie || '') || [])[1]];
  if (req.url.split('?')[0] === '/_internal/evaluation-requests') return labRequests(req, res);
  if (req.url === '/_internal/nme-feed') { if (req.headers['x-lab-key'] !== KEY) { res.writeHead(403); return res.end(); } if (!feedUp) { res.writeHead(500); return res.end(); } res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(FEED)); }
  if (req.url === '/' ) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><title>Stand-in lab</title><style>body{margin:0;background:#0a1020;transition:background .2s}body.light{background:#f4f5f9}header{height:48px;display:flex;justify-content:flex-end;align-items:center;padding:0 20px}iframe{border:0;width:100vw;height:calc(100vh - 48px);display:block}</style><header><button id="t" onclick="document.body.classList.toggle(\'light\')">🌓</button></header><iframe src="/nme/"></iframe>'); }
  if (!req.url.startsWith('/nme')) { res.writeHead(404); return res.end(); }
  if (!who) { res.writeHead(302, { location: '/' }); return res.end(); }
  const headers = { ...req.headers, 'x-forwarded-host': req.headers.host, 'x-lab-key': KEY, 'x-lab-user': Object.keys(PEOPLE).find((k) => PEOPLE[k] === who), 'x-lab-name': encodeURIComponent(who.name), 'x-lab-role': who.role };
  // the lab's own session cookie stays with the lab; only the section's own cookies (nme_…) go through
  headers.cookie = String(req.headers.cookie || '').split(/;\s*/).filter((c) => c.startsWith('nme_')).join('; ');
  const up = http.request({ host: '127.0.0.1', port: NME, method: req.method, path: req.url, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end('Material Evaluation is not running'); }); req.pipe(up);
});

let n = 0, bad = 0;
const ok = (c, t) => { n++; if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${t}`); };
const jar = {};   // the section's cookies, per lab user
const call = async (p, { as, method = 'GET', body, direct, headers = {} } = {}) => {
  const r = await fetch(`http://127.0.0.1:${direct ? NME : LAB}${p}`, { method, redirect: 'manual', headers: { ...(as ? { cookie: [`lab_user=${as}`, ...Object.entries(jar[as] || {}).map(([k, v]) => `${k}=${v}`)].join('; ') } : {}), ...(body ? { 'content-type': 'application/json', origin: `http://127.0.0.1:${LAB}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), k = kv.slice(0, kv.indexOf('=')), v = kv.slice(k.length + 1); jar[as] = jar[as] || {}; if (v) jar[as][k] = v; else delete jar[as][k]; r.path = /Path=([^;]+)/.exec(c)[1]; }
  return r;
};

const mock = await startMock();
const env = { ...process.env, LAB_MODE: '1', LAB_SHARED_KEY: KEY, LAB_FEED_URL: `http://127.0.0.1:${LAB}/_internal/nme-feed`, PORT: String(NME), HOST: '127.0.0.1', DATA_DIR: priv, APP_BASE_URL: `http://127.0.0.1:${LAB}`, AZURE_AD_TENANT_ID: 'test-tenant', AZURE_AD_CLIENT_ID: 'test-client', AZURE_AD_CLIENT_SECRET: 'test', AUTHORITY_BASE: `http://127.0.0.1:${mock.port}`, ONEDRIVE_LIVE: 'off' };
let child = null, stopping = false;
const start = async (extra = {}) => {
  if (child) { stopping = true; child.kill(); await new Promise((r) => child.on('exit', r)); stopping = false; }
  child = spawn(process.execPath, ['server/server.mjs'], { cwd: ROOT, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, no) => { child.stdout.on('data', (d) => /ready for Example Lab/.test(d) && r()); child.on('exit', () => stopping || no(new Error(`The tracker server did not start. Is port ${NME} already in use?`))); });
};
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopping = true; child.kill(); mock.server.close(); fs.rmSync(priv, { recursive: true, force: true }); process.exit(130); });
await start();
// personal passwords of this throwaway server, as `npm run passwords` lists them
const pw = Object.fromEntries(execFileSync(process.execPath, ['scripts/passwords.mjs'], { cwd: ROOT, env }).toString().split('\n').map((l) => /^(\S+)@example\.com\s+(\S+)/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
const signIn = (as, id, password) => call('/nme/auth/login', { as, method: 'POST', body: { email: `${id}@example.com`, password } });
await new Promise((r) => lab.listen(LAB, '127.0.0.1', r));
try {
  ok((await call('/', { direct: true })).status === 401, 'without the lab’s key the section is closed');
  ok((await call('/', { direct: true, headers: { 'x-lab-key': 'x'.repeat(48), 'x-lab-user': 'writer', 'x-lab-role': 'admin' } })).status === 401, 'a wrong key is refused, whatever name it carries');
  ok((await call('/nme/')).status === 302, 'someone not signed in to the lab is sent back by the lab');
  // the section's own sign-in
  const gate = await call('/nme/', { as: 'writer' }), g = await gate.text();
  ok(gate.status === 200 && g.includes('sgn-page') && !g.includes('__LAB__') && !g.includes('"M":['), 'a lab user first gets the sign-in page, without any tracker data in it');
  ok(!g.includes('admin123') && !g.includes(KEY), 'no demo password and no shared key in it');
  ok((await call('/nme/api/store', { as: 'writer', method: 'POST', body: { op: 'list', col: 'progress' } })).status === 401 && (await call('/nme/api/lab', { as: 'writer' })).status === 401, 'before signing in, no data is given');
  let r = await signIn('writer', 'demo.admin', 'admin123'); ok(r.status === 401 && (await r.json()).code === 'wrong', 'a wrong password is refused');
  r = await signIn('writer', 'not.listed', 'whatever'); ok(r.status === 401 && (await r.json()).code === 'denied', 'someone not on the access list is refused');
  ok((await signIn('writer', 'demo.second', pw['demo.admin'])).status === 401, 'one person’s password does not open another’s account');
  r = await signIn('writer', 'demo.admin', pw['demo.admin']); const rj = await r.json();
  ok(r.status === 200 && rj.name === 'Demo Admin' && r.path === '/nme', 'the personal password signs in, and its cookie stays under /nme');
  ok((await (await call('/nme/auth/me', { as: 'writer' })).json()).ok === true && (await (await call('/nme/auth/me', { as: 'reader' })).json()).ok === false, 'the sign-in belongs to that browser only');
  for (let i = 0; i < 8; i++) await signIn('reader', 'materials.team', 'x');
  ok((await signIn('reader', 'demo.second', pw['demo.second'])).status === 429, 'eight wrong tries make that lab user wait');
  r = await call('/nme/logout', { as: 'writer' }); ok(r.status === 302 && r.headers.get('location') === '/nme/?e=signed_out' && (await (await call('/nme/', { as: 'writer' })).text()).includes('sgn-page'), 'signing out closes the section again');
  ok((await signIn('writer', 'demo.admin', pw['demo.admin'])).status === 200, 'another lab user’s wrong tries don’t lock this one out');
  // Microsoft, against a stand-in
  const ms = async (as) => { let x = await call('/nme/auth/sso', { as }); x = await fetch(x.headers.get('location'), { redirect: 'manual' }); const u = new URL(x.headers.get('location')); return { u, r: await call(u.pathname + u.search, { as }) }; };
  let m = await ms('reader'), mt = await m.r.text();
  ok(m.u.pathname === '/nme/auth/callback' && m.r.status === 200 && mt.includes('"ok":true') && (await (await call('/nme/auth/me', { as: 'reader' })).json()).name === 'Demo Admin', 'Microsoft sign-in comes back through the lab and signs in');
  await call('/nme/logout', { as: 'reader' }); mock.opts.user = 'someone.else@example.com'; m = await ms('reader'); mt = await m.r.text();
  ok(mt.includes('"e":"denied"') && (await (await call('/nme/auth/me', { as: 'reader' })).json()).ok === false, 'a Microsoft account that is not on the list is refused');
  mock.opts.user = 'demo.second@example.com'; mock.opts.name = 'Demo Second'; await ms('reader');
  // the section
  const pg = await call('/nme/', { as: 'writer' }), t = await pg.text();
  ok(pg.status === 200 && t.includes('lab-embed'), 'a signed-in person gets the section');
  ok(!t.includes(KEY), 'the shared key never reaches the browser');
  ok(t.includes('"name":"Demo Admin"') && t.includes('"canWrite":true') && (await (await call('/nme/', { as: 'reader' })).text()).includes('"canWrite":false'), 'the section knows who signed in, and takes what they may do from the lab');
  ok(pg.headers.get('x-frame-options') === 'SAMEORIGIN' && /frame-ancestors 'self'/.test(pg.headers.get('content-security-policy') || ''), 'only the lab’s own pages may frame it');
  ok((await call('/nme/runtime.js', { as: 'reader' })).status === 200, 'its files load under /nme');
  ok((await call('/nme/login', { as: 'writer' })).status === 404, 'the standalone sign-in page is switched off');
  const f = await (await call('/nme/api/lab', { as: 'reader' })).json();
  ok(f.lines && f.lines.length === 5 && f.lines.every((l) => l.plan === 'NME'), 'the register comes through, NME lines only');
  const set = { op: 'set', col: 'progress', id: 'T1', data: { upTo: 3 } };
  ok((await call('/nme/api/store', { as: 'reader', method: 'POST', body: set })).status === 403, 'view-only accounts can’t save');
  ok((await call('/nme/api/store', { as: 'writer', method: 'POST', body: set })).status === 200, 'write accounts can save');
  const l = await (await call('/nme/api/store', { as: 'reader', method: 'POST', body: { op: 'list', col: 'progress' } })).json();
  ok(l.docs && l.docs.T1 && l.docs.T1.upTo === 3, 'everyone sees what was saved');
  ok((await call('/nme/api/store', { as: 'writer', method: 'POST', body: set, headers: { origin: 'https://elsewhere.example' } })).status === 403, 'requests from other sites are refused');
  feedUp = false;
  ok((await call('/nme/api/lab', { as: 'reader' })).status === 200, 'if the lab stops answering, the last register stays');
  feedUp = true;
  // ---- a new evaluation raises a test request at the lab ----
  const RQON = { LAB_REQUESTS: 'on', LAB_REQUEST_URL: `http://127.0.0.1:${LAB}/_internal/evaluation-requests`, LAB_REQUEST_TICK_MS: '150', LAB_REQUEST_COMPARE_MS: '300' }, W = (ms) => new Promise((go) => setTimeout(go, ms));
  const EV = (x = {}) => ({ item: 'Rear glass 2.0 mm', key: 'glass', bomItem: 'Tempered glass', vendor: 'Made-up Glass Co', type: 'NVES', change: 'Second source', cls: 'G12R', rec: '2026-12-20', qty: '10 sheets, lot T-1', disp: 'SolA', needBy: '', note: '', plan: { doc: 'PLAN-01', rev: 'Rev 05', row: 'T.Glass', samples: 3, days: 2 }, tests: [{ name: 'Visual inspection', samples: 1, days: 1 }, { name: 'Dimensional check', samples: null, days: null }, { name: 'Hail', samples: 1, days: 2 }], ...x });
  const ev = async (body, as = 'writer', headers) => { const x = await call('/nme/api/evals', { as, method: 'POST', body, headers }); return { s: x.status, j: await x.json() }; }, add = (x, more = {}, as) => ev({ op: 'add', token: crypto.randomUUID(), eval: EV(x), ...more }, as);
  const get = async (id) => (await ev({ op: 'list' })).j.evals.find((e) => e.id === id), until = async (id, st, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms; await W(60)) { const e = await get(id); if (e && e.memo.state === st) return e; } return get(id); }, at = (id) => rq.store.rows.filter((q) => q.key === id);
  await signIn('writer', 'demo.admin', pw['demo.admin']); await ms('reader');
  let v = await add({ item: 'Before go-live' }); ok(v.s === 200 && /^NME-\d\d-\d\d-001$/.test(v.j.ev.id) && v.j.ev.memo.state === 'off' && rq.posts === 0, 'link off: the evaluation is saved with its own number and nothing is sent'); const early = v.j.ev.id;
  await start({ ...RQON, LAB_REQUESTS: 'check' }); v = await add({ item: 'Trial' }); ok(v.j.ev.memo.state === 'off' && v.j.ev.memo.checked.ok === true && rq.store.rows.length === 0, 'trial mode: the lab checks the memo, nothing is raised');
  await start(RQON); await W(400); ok((await get(early)).memo.state === 'off' && rq.store.rows.length === 0, 'switching on does not send what was saved earlier'); v = await ev({ op: 'retry', id: early }); ok(v.j.ev.memo.state === 'raised' && at(early).length === 1, '… until someone raises it');
  v = await add({ item: 'Normal' }); let e1 = v.j.ev; ok(e1.memo.state === 'raised' && at(e1.id)[0].number === e1.memo.number, 'link on: creating an evaluation raises its test request and shows its number at once');
  const m1 = at(e1.id)[0].memo; ok(m1.requestedBy.name === 'Demo Admin' && m1.requestedBy.labUser === 'writer' && m1.plan.tests.length === 3 && m1.plan.tests[1].sharesSamplesWithNo === 1 && m1.plan.tests[2].labCode === 'HAIL' && m1.text.includes('Made-up Glass Co'), 'the memo carries the person, every test and the full text');
  v = await add({ item: 'Spoof', by: { name: 'Someone Else' }, requestedBy: 'x' }); ok(at(v.j.ev.id)[0].memo.requestedBy.name === 'Demo Admin', 'the page can’t raise a request in someone else’s name');
  const tk = crypto.randomUUID(), two = await Promise.all([1, 2, 3].map(() => ev({ op: 'add', token: tk, eval: EV({ item: 'Pressed three times' }) }))); ok(new Set(two.map((x) => x.j.ev.id)).size === 1 && at(two[0].j.ev.id).length === 1, 'the button pressed three times: one evaluation, one test request');
  v = await add({ item: 'normal ', vendor: 'Made-up  GLASS co' }); ok(v.s === 409 && v.j.code === 'duplicate' && v.j.ids[0] === e1.id, 'the same item and vendor again is stopped …'); v = await add({ item: 'Normal' }, { separate: true }); ok(v.s === 200 && v.j.ev.id !== e1.id, '… unless it is said to be a separate evaluation');
  const n0 = rq.store.rows.length; ok((await add({ item: 'x' }, {}, 'reader')).s === 403 && (await ev({ op: 'list' }, 'reader')).s === 200 && rq.store.rows.length === n0, 'view-only accounts see evaluations but can’t raise any');
  ok((await ev({ op: 'add', token: crypto.randomUUID(), eval: EV({ item: 'y' }) }, 'writer', { origin: 'https://elsewhere.example' })).s === 403, 'other sites can’t raise any'); v = await add({ vendor: '', tests: [] }); ok(v.s === 400 && /Vendor/.test(v.j.error) && /Test plan/.test(v.j.error), 'an incomplete evaluation is refused with the reason');
  rq.how = 'down'; v = await add({ item: 'Lab down' }); let id = v.j.ev.id; ok(v.s === 200 && v.j.ev.memo.state === 'queued', 'lab server down: the evaluation is saved, its request waits');
  ok((await ev({ op: 'del', id })).s === 409 && (await ev({ op: 'amend', id, eval: EV() })).s === 409, 'while the lab may already have it, it can’t be edited or deleted');
  await start(RQON); ok((await get(id)).memo.state === 'queued', 'it still waits after this server restarts'); rq.how = 'error'; await W(400); rq.how = 'missing'; await W(400); rq.how = 'nonumber'; await W(700); ok((await get(id)).memo.state === 'queued' && at(id).length === 0, 'errors, a missing address and an answer without a number never count as raised');
  rq.how = 'up'; let e2 = await until(id, 'raised', 15000); ok(e2.memo.state === 'raised' && at(id).length === 1, `once the lab is back it is raised by itself, once (${e2.memo.attempts} tries)`);
  rq.how = 'lose'; v = await add({ item: 'Answer lost' }); id = v.j.ev.id; ok(v.j.ev.memo.state === 'queued' && at(id).length === 1, 'the lab raised it but its answer got lost'); rq.how = 'up'; e2 = await until(id, 'raised'); ok(e2.memo.number === at(id)[0].number && at(id).length === 1, '… sending again finds the same request, not a second one');
  rq.how = 'refuse'; v = await add({ item: 'Refused' }); id = v.j.ev.id; const p0 = rq.posts; await W(700); ok(v.j.ev.memo.state === 'attention' && v.j.ev.memo.fields[0] === 'lot number' && rq.posts === p0, 'the lab refuses it: shown with the reason, and not sent over and over');
  rq.how = 'up'; v = await ev({ op: 'amend', id, eval: EV({ item: 'Refused', qty: '10 sheets, lot T-99' }) }); ok(v.j.ev.memo.state === 'raised' && at(id)[0].memo.evaluation.samples.includes('T-99'), '… corrected, it goes through');
  rq.how = 'short'; v = await add({ item: 'Tests dropped' }); ok(/2 of the 3 tests/.test(v.j.ev.memo.warn), 'if the lab takes over fewer tests than were sent, it says so'); rq.how = 'up';
  ok((await ev({ op: 'del', id: e1.id })).s === 409, 'an evaluation whose request is at the lab can’t be deleted here');
  at(e1.id)[0].status = 'Accepted'; at(e1.id)[0].pp = '12399'; await W(900); e2 = await get(e1.id); ok(e2.memo.labStatus === 'Accepted' && e2.memo.pp === '12399', 'the lab’s status and PP number come back to the evaluation');
  rq.how = 'empty'; await W(320); rq.how = 'up'; await W(700); ok((await get(e1.id)).memo.state === 'raised', 'one empty list from the lab is not taken for a deletion');
  at(e1.id)[0].deleted = true; e2 = await until(e1.id, 'gone'); ok(e2.memo.state === 'gone', 'a request deleted in the lab dashboard shows as deleted here'); v = await ev({ op: 'retry', id: e1.id }); ok(v.j.ev.memo.state === 'raised' && v.j.ev.memo.key === `${e1.id}-R2` && at(`${e1.id}-R2`).length === 1, '… and can be raised again under a new number');
  const hz = await (await call('/nme/healthz', { direct: true })).json(); ok(hz.requests && hz.requests.mode === 'on' && hz.requests.waiting === 0, 'the health page counts what is waiting');
  const pg2 = await (await call('/nme/', { as: 'writer' })).text(); ok(!pg2.includes(KEY) && !pg2.includes('_internal/evaluation-requests'), 'neither the key nor the lab’s internal address reaches the browser');
  const runCheck = (...a) => new Promise((go) => { let o = ''; const c = spawn(process.execPath, ['contract/check-lab-endpoint.mjs', RQON.LAB_REQUEST_URL, ...a], { cwd: ROOT, env: { ...process.env, LAB_SHARED_KEY: KEY } }); c.stdout.on('data', (d) => { o += d; }); c.on('exit', (x) => go([x, o])); });
  let k = await runCheck(); ok(k[0] === 0, 'the checker for the lab’s team passes the example (trial)'); k = await runCheck('--create'); ok(k[0] === 0, '… and with one real test request'); if (k[0]) console.log(k[1]);
  const tid = /--deleted (\S+)/.exec(k[1])[1]; at(tid)[0].deleted = true; k = await runCheck('--deleted', tid); ok(k[0] === 0, '… and after that request is deleted'); rq.how = 'nonumber'; k = await runCheck(); ok(k[0] === 1, 'the checker fails a server that gets it wrong'); rq.how = 'up';
  const f0 = path.join(priv, 'private', 'evaluations.json'), good = fs.readFileSync(f0, 'utf8'); fs.writeFileSync(f0, good.slice(0, 200)); v = await add({ item: 'Damaged' }); ok(v.s === 500 && /damaged/.test(v.j.error) && fs.readFileSync(f0, 'utf8') === good.slice(0, 200), 'a damaged file stops saving and is never overwritten'); fs.writeFileSync(f0, good);
  const ids = Object.keys(JSON.parse(good).docs); ok(new Set(ids).size === ids.length && ids.length === 10, `every evaluation has its own number (${ids.length})`);

  // live OneDrive for people who sign in with Microsoft, when the tenant allows it
  await start({ ONEDRIVE_LIVE: 'on', GRAPH_BASE: `http://127.0.0.1:${mock.port}/v1.0` }); mock.opts.user = 'demo.admin@example.com'; mock.opts.name = 'Demo Admin';
  await call('/nme/logout', { as: 'writer' }); await ms('writer');
  r = await call('/nme/api/m365/read_resource', { as: 'writer', method: 'POST', body: { args: { uri: `file:///${GRN_DRIVE}/${GRN_ITEM}` } } }); const od = await r.json();
  ok(r.status === 200 && /MOCK LIVE SUPPLIER/.test(od.text || ''), `with ONEDRIVE_LIVE on, a Microsoft sign-in reads the GRN workbook live${r.status === 200 ? '' : ` (${r.status} ${JSON.stringify(od).slice(0, 160)})`}`);
  await start({ LAB_SIGN_IN: 'off' }); delete jar.writer;
  const nt = await (await call('/nme/', { as: 'writer' })).text(); ok(nt.includes('"name":"Test Writer"') && !nt.includes('sgn-page') && (await call('/nme/auth/login', { as: 'writer', method: 'POST', body: {} })).status === 404, 'with LAB_SIGN_IN=off the lab’s sign-in is enough');
  if (process.argv.includes('--keep')) await start({ ...RQON, LAB_REQUEST_TICK_MS: '3000', LAB_REQUEST_COMPARE_MS: '10000' });
  // ---------- "About to get": learns from what came before, and from nothing else ----------
  {
    const src = (n) => fs.readFileSync(path.join(ROOT, 'src', n), 'utf8'), all = JSON.parse(src('daily-ctm.json')).rows, dc = src('dctm.js'), from = (a, b) => dc.slice(dc.indexOf(a), dc.indexOf(b, dc.indexOf(a)));
    const make = (rows, boms = {}) => new Function('document', 'rows', 'STORE', 'S', `const PC_LINES = ['LN-4', 'LN-5', 'LN-6'], isDay = (s) => (/^\\d{4}-\\d{2}-\\d{2}$/.test(s || '') ? s : ''), today = () => '2026-12-26', pctS = (x) => (x * 100).toFixed(2) + ' %';${src('ctm-model.js')};${from('const dcRow =', '\n')};${from('const dcT =', '\n')};${from('const dcIso =', '\n')};${from('function dcAgg', '\n}')}\n};const dcRows = () => rows.map(dcRow);${src('bins.js')};const ppEngine = (fmt, r, lc, bom) => { const m = bom ? bomRun(bom, fmt, r.ef, lc) : bnEngine(fmt, r.ef, lc || CTM.DEFAULTS.Lc); return { w: m.pmod, ctm: m.pmod / m.cellSum }; };${src('ppbom.js')};${src('predict.js')};return { L: pdLearn, about: pdAbout, list: pdList, bias: (d) => { BN.delta = d; }, bom: bomOf, run: bomRun };`)({ addEventListener() {}, body: { classList: { contains: () => false } } }, rows, { watch() {}, get: (c, id) => (c === 'ppbom' ? boms[id] : undefined), all: (c) => (c === 'ppbom' ? Object.entries(boms).map(([k, v]) => ({ ...v, _id: k })) : []) }, {});
    const P = make(all), L = P.L(); ok(L.runs.length > 100 && L.stat.n > 90 && L.stat.most < 1 && L.stat.half < 0.3 && L.stat.emost > 5, `about to get: ${L.stat.n} past runs, 8 of 10 within ±${L.stat.most.toFixed(2)} W (engine alone ±${L.stat.emost.toFixed(1)} W)`);
    const run = L.runs.find((p) => p.pp === '80438' && p.lb === 620), cut = run.rows[0].d, was = make(all.filter((r) => r[0] < cut || r[8] === '80438')), r2 = was.L().runs.find((p) => p.pp === '80438' && p.lb === 620), y1 = P.about(run, 0).w, y2 = was.about(r2, 0).w; ok(Math.abs(y1 - y2) < 0.02 && Math.abs(P.about(run, 0).u - was.about(r2, 0).u) < 0.02, `a prediction and its range don’t change when everything after its start is taken away (${y1.toFixed(2)} and ${y2.toFixed(2)} W)`);
    const e0 = P.list('2026-12').map((x) => x.eng.w), a0 = P.about(run, 0).w; P.bias(2.5); const e1 = P.list('2026-12').map((x) => x.eng.w); ok(Math.abs(P.about(run, 0).w - a0 - 2.5) < 1e-9 && JSON.stringify(e0) === JSON.stringify(e1), 'the delta bias moves about to get with the record, never the engine’s reference'); P.bias(0);
    const sh = P.about(run, 0), tot = Array.from({ length: 60 }, (_, i) => sh.share(500 + i * 5, 505 + i * 5)).reduce((a, x) => a + x, 0); ok(Math.abs(tot - 1) < 1e-3, 'the shares of the bins add up to 100 %');
    const Q = make(all, { 80447: { bus: { mk: 'X', we: 6, wc: 8, t: 0.4 }, fg: { tau: 0.948 } }, 80480: { plan: { ff: 132, lb: 620, start: '2026-12-28' }, cell: { eta: 0.256, mk: 'Maker A' } } }), q = Q.list('2026-12'), p0 = P.list('2026-12').find((x) => x.p.pp === '80447'), p1 = q.find((x) => x.p.pp === '80447'), pl = q.find((x) => x.p.pp === '80480'); ok(p1.eng.w > p0.eng.w + 3 && Math.abs(p1.now.w - p0.now.w) < 1e-9, 'a recorded BOM moves the engine’s estimate of that order, and not what it is about to get'); ok(pl && pl.st === 'plan' && Math.abs(pl.now.w - 622.5) < 0.5 && !pl.rec, 'an order that hasn’t started gets a prediction from its nameplate');
  }
  // ---------- shared saving: field by field, with a history, decisions by the approvers ----------
  {
    await start({ LAB_SIGN_IN: 'on' }); PEOPLE.third = { name: 'Test Third', role: 'write' };
    await signIn('writer', 'demo.admin', pw['demo.admin']); await signIn('third', 'demo.member', pw['demo.member']);
    const st = async (as, body) => { const x = await call('/nme/api/store', { as, method: 'POST', body }); return { status: x.status, ...(await x.json()) }; }, D = async (col, id) => (await st('writer', { op: 'list', col })).docs[id];
    let a = await st('writer', { op: 'patch', col: 'gates', id: '1b_S1', ops: [{ p: ['items', '0', 'own'], v: 'Person A' }, { p: ['by'], v: 'Somebody Else' }] }), b = await st('third', { op: 'patch', col: 'gates', id: '1b_S1', ops: [{ p: ['items', '1', 'own'], v: 'Person B' }] }), d = await D('gates', '1b_S1');
    ok(a.status === 200 && b.status === 200 && d.items[0].own === 'Person A' && d.items[1].own === 'Person B' && d.by === 'Demo Admin', 'two people in one gate keep each other’s entries, and the server says who saved');
    b = await st('third', { op: 'patch', col: 'gates', id: '1b_S1', ops: [{ p: ['items', '0', 'own'], v: 'Person C' }] }); ok(b.clash.length === 1 && b.clash[0].now === 'Person A' && b.clash[0].by === 'Demo Admin', 'the same field: the second person is told whose entry they replaced');
    let h = (await st('third', { op: 'history', col: 'gates', id: '1b_S1' })).log; ok(h.length === 3 && h[0].by === 'Demo Member' && h[0].ops[0].f === 'Person A' && h[0].ops[0].t === 'Person C' && !JSON.stringify(h).includes('@'), 'the history has who, before and after, and no e-mail addresses');
    b = await st('third', { op: 'patch', col: 'gates', id: '1b_S1', ops: [{ p: ['dec'], v: 'go' }, { p: ['appr'], v: { by: 'Demo Admin', at: 'x' } }] }); d = await D('gates', '1b_S1'); ok(b.status === 403 && b.code === 'not_approver' && !d.dec && !d.appr, 'someone who is no approver can’t decide a stage gate, nor write an approval into it');
    b = await st('third', { op: 'patch', col: 'gates', id: '1b_S1', ops: [{ p: ['ask'], v: { by: 'x', at: '' } }] }); d = await D('gates', '1b_S1'); ok(b.status === 200 && d.ask.by === 'Demo Member' && !!d.ask.at, 'but can ask for the decision');
    a = await st('writer', { op: 'patch', col: 'gates', id: '1b_S1', ops: [{ p: ['dec'], v: 'go' }, { p: ['date'], v: '2026-12-26' }, { p: ['appr'], v: { by: 'Head of R&D', at: 'x' } }] }); d = await D('gates', '1b_S1'); ok(a.status === 200 && d.dec === 'go' && d.appr.by === 'Demo Admin' && d.appr.at !== 'x' && !d.ask, 'an approver’s decision carries the name of the person signed in');
    ok((await st('third', { op: 'del', col: 'gates', id: '1b_S1' })).status === 403, 'and a decided gate can’t be deleted by others');
    ok((await st('third', { op: 'patch', col: 'approvers', id: 'list', ops: [{ p: ['npd', 'demo.member@example.com'], v: true }] })).status === 403, 'only an admin changes who approves');
    await st('writer', { op: 'patch', col: 'approvers', id: 'list', ops: [{ p: ['npd', 'demo.member@example.com'], v: true }] });
    ok((await st('third', { op: 'patch', col: 'gates', id: '4a_S1', ops: [{ p: ['dec'], v: 'hold' }] })).status === 200 && (await st('writer', { op: 'patch', col: 'gates', id: '4a_S1', ops: [{ p: ['dec'], v: 'go' }] })).status === 403, 'once a name is on the list, only the people on it decide, admins included');
    await st('writer', { op: 'patch', col: 'approvers', id: 'list', ops: [{ p: ['npd', 'demo.member@example.com'], v: false }] });
    ok((await st('writer', { op: 'patch', col: 'gates', id: '2a_TD', ops: [{ p: ['dec'], v: 'go' }] })).status === 200, 'each kind of decision has its own list');
    ok((await st('third', { op: 'patch', col: 'evalset', id: 'SL_1', ops: [{ p: ['st'], v: 'test' }, { p: ['res', 'Hail'], v: 'p' }] })).status === 200 && (await st('third', { op: 'patch', col: 'evalset', id: 'SL_1', ops: [{ p: ['st'], v: 'approved' }] })).status === 403 && (await st('writer', { op: 'patch', col: 'evalset', id: 'SL_1', ops: [{ p: ['st'], v: 'approved' }, { p: ['dec', 'date'], v: '2026-12-26' }] })).status === 200, 'evaluations: results by everyone, approval by approvers');
    ok((await st('third', { op: 'patch', col: 'evalset', id: 'SL_1', ops: [{ p: ['st'], v: 'test' }] })).status === 403 && (await D('evalset', 'SL_1')).appr.by === 'Demo Admin', 'and an approval can’t be taken back by others');
    const l1 = await st('writer', { op: 'list', col: 'gates' }), l2 = await st('writer', { op: 'list', col: 'gates', rev: l1.rev }); ok(l2.same === true && !l2.docs, 'nothing new: the server says so instead of sending everything again');
    ok((await st('writer', { op: 'patch', col: 'gates', id: 'x', ops: [{ p: ['__proto__', 'a'], v: 1 }] })).status === 400 && (await st('writer', { op: 'patch', col: 'gates', id: 'x', ops: [] })).status === 400, 'malformed changes are refused');
    ok((await call('/nme/formats/04.docx', { as: 'third' })).status === 404 && (await call('/nme/formats/..%2f..%2fpackage.json', { as: 'third' })).status === 404 && (await call('/formats/04.docx', { direct: true })).status === 401, 'a design format that is not in data/formats answers “not found”, and nothing else opens');
    const wbk = await call('/nme/ctm/CTM_Fundamentals_Model.xlsx', { as: 'third' }); ok(wbk.status === 200 && Buffer.from(await wbk.arrayBuffer()).equals(fs.readFileSync(path.join(ROOT, 'data', 'ctm', 'CTM_Fundamentals_Model.xlsx'))) && (await call('/ctm/CTM_Fundamentals_Model.xlsx', { direct: true })).status === 401, 'the built-in CTM workbook can be downloaded by people who are signed in');
    const eUse = [{ p: ['id'], v: 'vtest1' }], eDoc = [{ p: ['file'], v: 'Revised.xlsx' }, { p: ['book'], v: '{}' }, { p: ['by'], v: 'x' }]; b = await st('third', { op: 'patch', col: 'engine', id: 'vtest1', ops: eDoc });
    ok(b.status === 403 && b.code === 'not_approver' && (await st('third', { op: 'patch', col: 'engine', id: 'use', ops: eUse })).status === 403 && !(await D('engine', 'use')), 'someone without the right can’t put another CTM engine in use');
    ok((await st('writer', { op: 'patch', col: 'engine', id: 'vtest1', ops: eDoc })).status === 200 && (await st('writer', { op: 'patch', col: 'engine', id: 'use', ops: eUse })).status === 200 && (await D('engine', 'vtest1')).by === 'Demo Admin', 'an admin can, and the server notes who it was');
    await st('writer', { op: 'patch', col: 'approvers', id: 'list', ops: [{ p: ['ctm', 'demo.member@example.com'], v: true }] }); ok((await st('third', { op: 'patch', col: 'engine', id: 'use', ops: [{ p: ['id'], v: 'builtin' }] })).status === 200 && (await st('writer', { op: 'patch', col: 'engine', id: 'use', ops: eUse })).status === 403, 'once someone is named for the CTM engine, that person decides');
    await st('writer', { op: 'patch', col: 'approvers', id: 'list', ops: [{ p: ['ctm', 'demo.member@example.com'], v: false }] }); await st('writer', { op: 'del', col: 'engine', id: 'use' }); await st('writer', { op: 'del', col: 'engine', id: 'vtest1' });
    const N = 25; await Promise.all(Array.from({ length: N }, (_, i) => st(i % 2 ? 'writer' : 'third', { op: 'patch', col: 'design', id: '1b_04', ops: [{ p: ['rows', i], v: `r${i}` }] }))); d = await D('design', '1b_04'); ok(d.rows.length === N && d.rows.every((v, i) => v === `r${i}`), `${N} changes at the same moment: all kept`);
    const f1 = path.join(priv, 'private', 'store-gates.json'), was = fs.readFileSync(f1, 'utf8'); fs.writeFileSync(f1, was.slice(0, 80)); b = await st('writer', { op: 'patch', col: 'gates', id: '1b_S2', ops: [{ p: ['resp'], v: 'x' }] }); ok(b.status === 500 && b.code === 'damaged' && fs.readFileSync(f1, 'utf8') === was.slice(0, 80), 'a damaged file stops saving and is not overwritten'); fs.writeFileSync(f1, was);
  }
  // ---------- the delta bias is the line's calibration: it moves the record and the BOM cases, never the estimate ----------
  {
    const src = (n) => fs.readFileSync(path.join(ROOT, 'src', n), 'utf8'), rows = JSON.parse(src('daily-ctm.json')).rows, dc = src('dctm.js');
    const from = (a, b) => dc.slice(dc.indexOf(a), dc.indexOf(b, dc.indexOf(a))), agg = from('function dcAgg', '\n}') + '\n}', row = from('const dcRow =', '\n');
    const T = new Function('document', 'rows', 'STORE', `${src('ctm-model.js')};${row};${agg};const PC_LINES = ['LN-4', 'LN-5', 'LN-6'], isDay = (x) => x || '', S = {}, dcRows = () => rows.map(dcRow);${src('bins.js')};${src('ppbom.js')};BN.boms = []; const go = (d) => { BN.delta = d; if (!BN.boms.length) BN.boms.push(bnPrefill()); const x = bnData(); return { act: [x.act.mean, x.act.ctm, x.act.share(620, 625)], est: [x.est.mean, x.est.ctm, x.est.share(620, 625), x.est.lo, x.est.hi], bom: [x.fc[0].mean, x.fc[0].ctm], sum: x.fc[0].r.cellSum }; }; BN.pp = '80447'; return { go, list: (v) => { BN.src = 'list'; BN.list = { v: v.map((p) => ({ p, pp: '', d: '' })) }; } };`)({ addEventListener() {}, body: { classList: { contains: () => false } } }, rows, { watch() {}, get() {}, all: () => [] });
    const a = T.go(0), b = T.go(2.5), c = T.go(-3), near = (x, y) => Math.abs(x - y) < 1e-9;
    ok(near(b.act[0] - a.act[0], 2.5) && near(a.act[0] - c.act[0], 3), 'delta bias: the recorded power moves by it');
    ok(b.act[1] > a.act[1] && Math.abs((b.act[1] - a.act[1]) - 2.5 / b.sum) < 1e-4 && b.act[2] !== a.act[2], 'delta bias: the recorded CTM and bins move with it');
    ok(near(b.bom[0] - a.bom[0], 2.5) && near(b.bom[1] - a.bom[1], 2.5 / b.sum), 'delta bias: a BOM case moves by it');
    ok(JSON.stringify(a.est) === JSON.stringify(b.est) && JSON.stringify(a.est) === JSON.stringify(c.est), 'delta bias: the estimate does not move at all');
    T.list([620.1, 621.4, 622.9]); const l0 = T.go(0), l2 = T.go(2.5); ok(near(l2.act[0] - l0.act[0], 2.5) && l0.est[0] === l2.est[0], 'delta bias: a module list moves by it, module by module');
  }
  console.log(`\n${n - bad} passed, ${bad} failed`);
  if (process.argv.includes('--keep')) { console.log(`Running: http://127.0.0.1:${LAB}/ (set the cookie lab_user=writer or lab_user=reader). Sign in to the section as demo.admin with ${pw['demo.admin']} (this throwaway server only), or with lab_user=third as demo.member with ${pw['demo.member']}, who is no admin`); await new Promise(() => {}); }
} finally { stopping = true; child.kill(); lab.close(); mock.server.close(); fs.rmSync(priv, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
