// npm test: starts the server against a stand-in Microsoft (test/mock-microsoft.mjs) with a throwaway copy of data/,
// and checks sign-in, access rules, the tracker page and OneDrive reading end to end. Your data/ is not touched.
// SMOKE_ROOT=<folder made by scripts/vercel-bundle.mjs> runs the same checks against the Vercel build (api/index.mjs).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { startMock, GRN_DRIVE, GRN_ITEM } from './mock-microsoft.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = process.env.SMOKE_ROOT ? path.resolve(process.env.SMOKE_ROOT) : '', VERCEL = !!TARGET;
if (VERCEL) { fs.mkdirSync(path.join(TARGET, 'test'), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'test', 'vercel-sim.mjs'), path.join(TARGET, 'test', 'vercel-sim.mjs')); fs.rmSync('/tmp/nme-private', { recursive: true, force: true }); }
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let failed = 0, passed = 0;
const ok = (cond, what, extra = '') => { if (cond) { passed++; console.log(`  ok   ${what}`); } else { failed++; console.log(`  FAIL ${what} ${extra}`); } };

const mock = await startMock();
const port = await freePort(), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nme-test-'));
for (const f of ['lab_page.json', 'grn_snapshot.json']) fs.copyFileSync(path.join(ROOT, 'data', f), path.join(dataDir, f));
const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', APP_BASE_URL: base, DATA_DIR: VERCEL ? path.join(TARGET, 'data') : dataDir, ...(VERCEL ? { SESSION_SECRET: 'smoke-test-key-' + port } : {}), AZURE_AD_TENANT_ID: 'tenant', AZURE_AD_CLIENT_ID: 'test-client', AZURE_AD_CLIENT_SECRET: 'test-secret', AUTHORITY_BASE: `http://127.0.0.1:${mock.port}`, GRAPH_BASE: `http://127.0.0.1:${mock.port}/v1.0`, ONEDRIVE_LIVE: 'auto', ANTHROPIC_API_KEY: '', SSO_ALLOWED_EMAILS: '', ADMINS: '' };
const entry = VERCEL ? path.join(TARGET, 'test', 'vercel-sim.mjs') : path.join(ROOT, 'server', 'server.mjs');
let srv, log = '';
async function startServer() {
  log = ''; srv = spawn(process.execPath, [entry], { env: { ...env, ...(VERCEL ? { VERCEL: '1' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 50 && !log.includes('is running'); i++) await new Promise((r) => setTimeout(r, 100));
}
await startServer();

// a tiny browser: follows redirects by hand and keeps cookies per host
function client() {
  const jar = {};
  const save = (res, host) => { for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); (jar[host] ||= {}); if (/Max-Age=0/.test(c)) delete jar[host][k]; else jar[host][k] = v; } };
  const go = async (url, init = {}, hops = 0) => {
    const u = new URL(url, base);
    const res = await fetch(u, { ...init, redirect: 'manual', headers: { ...(init.headers || {}), cookie: Object.entries(jar[u.host] || {}).map(([k, v]) => `${k}=${v}`).join('; ') } });
    save(res, u.host);
    if (res.status === 302 && init.follow !== false && hops < 10) return go(new URL(res.headers.get('location'), u).toString(), { headers: {} }, hops + 1);
    res.finalUrl = u.toString(); return res;
  };
  return { go, jar };
}
const post = (c, p, body, origin = base) => c.go(p, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) });

try {
  console.log(`${VERCEL ? 'Vercel build (simulated)' : 'Server'} on ${base}, stand-in Microsoft on ${mock.port}`);
  const a = client();
  let r = await a.go('/', { follow: false }); ok(r.status === 302 && r.headers.get('location') === '/login', '/ sends a signed-out visitor to /login');
  r = await a.go('/login'); const loginHtml = await r.text(); ok(r.status === 200 && loginHtml.includes('Sign in with Microsoft') && !loginHtml.includes('__STACK__'), 'sign-in page is served with its cover');
  r = await a.go('/app', { follow: false }); ok(r.status === 302 && r.headers.get('location').startsWith('/login'), '/app needs sign-in');
  r = await post(a, '/api/m365/read_resource', { args: {} }); ok(r.status === 401, 'APIs need sign-in');

  console.log('Microsoft sign-in with OneDrive access');
  r = await a.go('/auth/sso?next=/app'); ok(r.status === 200 && r.finalUrl.endsWith('/app'), 'SSO lands on the tracker', r.finalUrl);
  const app = await r.text();
  const user = JSON.parse(/window\.__NME_USER__=(\{.*?\});<\/script>/.exec(app)[1]);
  ok(user.first === 'Demo' && user.initials === 'DA' && user.m365.ok === true, 'tracker knows who signed in, OneDrive reading on', JSON.stringify(user));
  ok(app.includes('/runtime.js') && !/__(LAB|GRN|LOGO)__/.test(app) && app.includes('New Material Evaluation'), 'tracker page is complete');
  r = await post(a, '/api/m365/read_resource', { args: { uri: `file:///${GRN_DRIVE}/${GRN_ITEM}` } }); let j = await r.json();
  ok(r.status === 200 && j.text.startsWith('## Sheet: Sheet1') && j.text.includes('MOCK LIVE SUPPLIER') && j.text.split('\n').length >= 88, 'GRN workbook read through Graph as sheet text', r.status + ' ' + JSON.stringify(j).slice(0, 200));
  r = await post(a, '/api/m365/read_resource', { args: { uri: 'file:///b!EXAMPLE-LAB-DRIVE/Lab Drive/RND' } }); j = await r.json();
  ok(r.status === 200 && /^Test Reports \(folder, 0 bytes\) file:\/\/\/b!EXAMPLE-LAB-DRIVE\/[0-9A-Z]{34}$/m.test(j.text), 'lab folder listed in the connector format', j.text);
  r = await post(a, '/api/m365/sharepoint_search', { args: { query: 'material_vendor_status', fileType: 'xlsx', limit: 25 } }); j = await r.json();
  ok(r.status === 200 && JSON.parse(j.text).results[0]?.uri === `file:///${GRN_DRIVE}/${GRN_ITEM}`, 'OneDrive search answers like the connector', j.text);
  srv.kill(); await new Promise((r) => setTimeout(r, 300)); await startServer();
  r = await post(a, '/api/m365/read_resource', { args: { uri: `file:///${GRN_DRIVE}/${GRN_ITEM}` } }); j = await r.json();
  ok(r.status === 200 && j.text.includes('MOCK LIVE SUPPLIER'), 'after a restart (a new Vercel instance), OneDrive still reads via the cookie', r.status + ' ' + JSON.stringify(j).slice(0, 160));
  r = await post(a, '/api/agent', { messages: [{ role: 'user', content: 'hi' }] }); ok(r.status === 403, 'Ask Agent stays offline without an API key');
  // shared CTM studies and production CTM
  if (!VERCEL) {
    const doc = { line: 'LN-4', month: '2026-11', ctm: 0.9713, n: 10, bom: ['RS-BOM-07'], pp: ['PP90101'] };
    r = await post(a, '/api/store', { op: 'set', col: 'prodctm', id: 'LN-4_2026-11', data: doc }); ok(r.status === 200, 'production CTM point saved on the server');
    r = await post(a, '/api/store', { op: 'list', col: 'prodctm' }); j = await r.json(); ok(j.docs && j.docs['LN-4_2026-11'] && j.docs['LN-4_2026-11'].ctm === 0.9713, 'and read back');
    r = await post(a, '/api/store', { op: 'set', col: 'secrets', id: 'x', data: {} }); ok(r.status === 400, 'unknown collections refused');
    r = await post(a, '/api/store', { op: 'set', col: 'ctm', id: '../x', data: {} }); ok(r.status === 400, 'bad document ids refused');
    r = await post(a, '/api/store', { op: 'del', col: 'prodctm', id: 'LN-4_2026-11' }); r = await post(a, '/api/store', { op: 'list', col: 'prodctm' }); j = await r.json(); ok(!j.docs['LN-4_2026-11'], 'and deleted');
    ok(/"store":true/.test(app), 'the page is told shared saving is on');
    r = await post(a, '/api/store', { op: 'set', col: 'gates', id: '4a_G1', data: { dec: 'go', checks: [true, true, true] } }); ok(r.status === 200, 'gate decisions saved on the server');
    r = await post(a, '/api/store', { op: 'set', col: 'design', id: '4a_05G_S2', data: { date: '2026-12-26', rows: ['x'] } }); ok(r.status === 200, 'design records saved on the server');
    const up = (body, type, origin = base) => a.go('/api/files?name=PRS%20quarter%20cut.pdf', { method: 'POST', headers: { 'content-type': type, origin }, body });
    r = await up(Buffer.from('%PDF-1.4\n%%EOF\n'), 'application/pdf'); j = await r.json(); ok(r.status === 200 && /^[a-f0-9]{24}$/.test(j.id) && j.url === `/files/${j.id}`, 'a gate document (PDF) uploads', JSON.stringify(j));
    r = await a.go(j.url); ok(r.status === 200 && r.headers.get('content-type') === 'application/pdf' && (await r.text()).startsWith('%PDF'), 'and opens for a signed-in person');
    const upAs = (name, type) => a.go(`/api/files?name=${name}`, { method: 'POST', headers: { 'content-type': type, origin: base }, body: Buffer.from('PK') });
    r = await upAs('spec.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); const dj = await r.json(), dr = await a.go(dj.url); ok(r.status === 200 && /^attachment/.test(dr.headers.get('content-disposition')) && dr.headers.get('content-type') === 'application/octet-stream', 'Word files are kept and only ever downloaded');
    r = await upAs('tool.exe', 'application/x-msdownload'); ok(r.status === 415, 'programs are refused'); r = await upAs('page.html', 'text/html'); ok(r.status === 415, 'web pages are refused');
    r = await up(Buffer.from('%PDF'), 'application/pdf', 'http://evil.example'); ok(r.status === 403, 'cross-site uploads are refused');
    r = await post(a, '/api/files/del', { id: j.id }); const gone = await a.go(j.url); ok(r.status === 200 && gone.status === 404, 'and the document can be removed');
    r = await a.go('/files/../config.mjs'); ok(r.status === 404 || r.status === 302, 'file paths can’t escape the upload folder');
  } else { r = await post(a, '/api/store', { op: 'list', col: 'ctm' }); ok(r.status === 403, 'on Vercel the page keeps CTM data in the browser'); }
  r = await post(a, '/api/m365/read_resource', { args: { uri: `file:///${GRN_DRIVE}/${GRN_ITEM}` } }, 'http://evil.example'); ok(r.status === 403, 'cross-site requests are refused');
  r = await a.go('/logout'); ok(r.finalUrl.includes('/login?e=signed_out'), 'sign out goes back to the sign-in page');
  r = await a.go('/app', { follow: false }); ok(r.status === 302, 'signed out: tracker closed again');

  console.log('Email sign-in with a personal password');
  const cli = { ...env }; delete cli.VERCEL;
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'passwords.mjs')], { env: cli }).toString();
  const pw = (/demo\.admin@example\.com\s+(\S{8})/.exec(out) || [])[1];
  ok(!!pw && out.includes('4 people'), 'npm run passwords lists the people', out.slice(-120));
  const b = client();
  r = await post(b, '/auth/login', { email: 'demo.admin@example.com', password: 'wrong-one', next: '/app' }); ok(r.status === 401, 'wrong password refused');
  r = await post(b, '/auth/login', { email: 'not.listed@example.com', password: 'whatever1', next: '/app' }); j = await r.json(); ok(r.status === 401 && /access list/.test(j.error), 'someone not on the list is refused');
  r = await post(b, '/auth/login', { email: 'someone@gmail.com', password: 'x' }); ok(r.status === 400, 'other domains refused');
  r = await post(b, '/auth/login', { email: 'demo.admin@example.com', password: pw, next: '/app' }); j = await r.json(); ok(r.status === 200 && j.next === '/app', 'right password signs in');
  r = await b.go('/app'); const app2 = await r.text(); const u2 = JSON.parse(/window\.__NME_USER__=(\{.*?\});<\/script>/.exec(app2)[1]);
  ok(r.status === 200 && u2.method === 'password' && u2.m365.ok === false && /email and password/.test(u2.m365.why), 'password sign-in: tracker opens on the saved snapshot');
  r = await post(b, '/api/m365/read_resource', { args: { uri: `file:///${GRN_DRIVE}/${GRN_ITEM}` } }); ok(r.status === 403, 'password sign-in cannot read OneDrive');
  r = await b.go('/admin/passwords', { follow: false }); let t = await r.text(); ok(r.status === 200 && t.includes('name="key"') && !t.includes(pw), 'password sign-in: the list asks for the key (Microsoft sign-in on)');
  if (env.SESSION_SECRET) {
    r = await b.go('/admin/passwords', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base }, body: 'key=wrong' }); t = await r.text(); ok(!t.includes(pw), 'a wrong key shows nothing');
    r = await client().go('/admin/passwords', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base }, body: `key=${encodeURIComponent(env.SESSION_SECRET)}` }); t = await r.text(); ok(t.includes(pw) && t.includes('demo.second'), 'the session key opens the list (setup step)');
  }
  if (!VERCEL) {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'passwords.mjs'), 'reset', 'demo.admin@example.com'], { env: cli });
    r = await b.go('/app', { follow: false }); ok(r.status === 302, 'resetting a password ends that person’s open sessions');
    const out2 = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'passwords.mjs')], { env: cli }).toString();
    ok(!out2.includes(pw), 'the reset gives a new password');
  }

  console.log('Access rules for Microsoft sign-in');
  mock.opts.user = 'someone.else@example.com';
  const c = client(); r = await c.go('/auth/sso'); ok(r.finalUrl.includes('e=denied') && r.finalUrl.includes('someone.else'), 'SSO account not on the list is refused', r.finalUrl);
  mock.opts.user = 'demo.admin@gmail.com';
  r = await c.go('/auth/sso'); ok(r.finalUrl.includes('e=domain'), 'SSO account from another domain is refused', r.finalUrl);
  mock.opts.user = 'demo.second@example.com'; mock.opts.name = 'Demo Second'; mock.opts.refuseGraph = true;
  const d = client(); r = await d.go('/auth/sso'); const app3 = await r.text();
  const u3 = /window\.__NME_USER__=(\{.*?\});<\/script>/.exec(app3); const u3j = u3 && JSON.parse(u3[1]);
  ok(r.finalUrl.endsWith('/app') && u3j && u3j.first === 'Demo' && u3j.m365.ok === false && /hasn’t approved/.test(u3j.m365.why), 'tenant refuses OneDrive consent: still signs in, snapshot used', r.finalUrl);
  ok(JSON.parse(fs.readFileSync(VERCEL ? '/tmp/nme-private/onedrive.json' : path.join(dataDir, 'private', 'onedrive.json'), 'utf8')).refused && (d.jar[`127.0.0.1:${port}`] || {}).nme_od_refused, 'the refusal is remembered (ONEDRIVE_LIVE=auto), also in the browser');
  r = await d.go('/admin/passwords'); const pwPage = await r.text(); ok(r.status === 200 && pwPage.includes('demo.admin@example.com') && /<code>\S{8}<\/code>/.test(pwPage), 'an admin signed in with Microsoft sees the password list');
  r = await d.go('/logout'); r = await c.go('/admin/passwords'); t = await r.text(); ok(!/<code>\S{8}<\/code>/.test(t), 'signed out: no passwords shown');

  r = await a.go('/healthz'); j = await r.json(); ok(j.ok && j.sso && j.emailSignIn && !j.buildError, '/healthz');
  if (!VERCEL) { const log2 = fs.readFileSync(path.join(dataDir, 'private', 'signins.log'), 'utf8').trim().split('\n'); ok(log2.length >= 5, `sign-in log kept (${log2.length} entries)`); }
  else ok(/\[sign-in\]/.test(log), 'sign-ins go to the runtime log');
  r = await a.go('/healthz'); j = await r.json(); ok(j.host === (VERCEL ? 'vercel' : 'local'), `runs as ${j.host}`);
} catch (e) { failed++; console.error(e); console.error(log); }
finally { srv.kill(); mock.server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
