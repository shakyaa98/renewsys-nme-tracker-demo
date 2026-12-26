// A stand-in for Microsoft sign-in and Microsoft Graph, so the tracker can be tested without the real tenant.
// Used by `npm test`. It is never used when the server runs normally.
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GRN_DRIVE = 'b!EXAMPLE-MATERIALS-DRIVE';
export const GRN_ITEM = '01EXAMPLEGRNWORKBOOKITEM0000000000';
const idFor = (s) => '01' + crypto.createHash('sha256').update(s).digest('hex').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 32);
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export function startMock({ user = 'demo.admin@example.com', name = 'Demo Admin', refuseGraph = false, clientId = 'test-client' } = {}) {
  const codes = new Map(), opts = { user, name, refuseGraph };
  const items = new Map(); // id -> { drive, name, folder, path }
  const xlsx = fs.readFileSync(path.join(HERE, 'fixtures', 'grn_test.xlsx'));
  items.set(GRN_ITEM, { drive: GRN_DRIVE, name: 'material_vendor_status.xlsx', folder: false, size: xlsx.length });
  const folderItem = (drive, p) => { const id = idFor(drive + p); items.set(id, { drive, name: p.split('/').pop() || 'root', folder: true, path: p }); return id; };
  const meta = (id) => { const it = items.get(id); return { id, name: it.name, size: it.folder ? 0 : it.size, ...(it.folder ? { folder: { childCount: 3 } } : { file: {} }), webUrl: `https://example.invalid/${it.name}`, lastModifiedDateTime: '2026-12-20T10:00:00Z', parentReference: { driveId: it.drive } }; };

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://mock'), p = decodeURIComponent(u.pathname);
    const body = await new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
    const j = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    // --- sign-in ---
    if (/\/oauth2\/v2\.0\/authorize$/.test(p)) {
      const q = u.searchParams, back = new URL(q.get('redirect_uri'));
      if (opts.refuseGraph && /Files\.Read\.All/.test(q.get('scope'))) {
        back.searchParams.set('error', 'consent_required'); back.searchParams.set('error_description', 'AADSTS65001: The user or administrator has not consented to use the application.');
      } else {
        const code = crypto.randomBytes(8).toString('hex');
        codes.set(code, { nonce: q.get('nonce'), scope: q.get('scope'), challenge: q.get('code_challenge') });
        back.searchParams.set('code', code);
      }
      back.searchParams.set('state', q.get('state'));
      res.writeHead(302, { location: back.toString() }); return res.end();
    }
    if (/\/oauth2\/v2\.0\/token$/.test(p)) {
      const f = new URLSearchParams(body);
      if (f.get('grant_type') === 'refresh_token') return j(200, { access_token: 'mock-access-2', refresh_token: 'mock-refresh', expires_in: 3600, scope: f.get('scope') });
      const c = codes.get(f.get('code')); codes.delete(f.get('code'));
      if (!c) return j(400, { error: 'invalid_grant', error_description: 'AADSTS70008: code expired' });
      if (crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) return j(400, { error: 'invalid_grant', error_description: 'PKCE mismatch' });
      const graph = /Files\.Read\.All/.test(c.scope);
      const idt = `${b64u({ alg: 'none' })}.${b64u({ aud: f.get('client_id'), nonce: c.nonce, exp: Math.floor(Date.now() / 1000) + 3600, tid: 'tenant', email: opts.user, preferred_username: opts.user, name: opts.name })}.x`;
      return j(200, { id_token: idt, ...(graph ? { access_token: 'mock-access', refresh_token: 'mock-refresh', expires_in: 3600, scope: 'Files.Read.All Sites.Read.All openid profile email' } : { access_token: 'id-only', scope: 'openid profile email' }) });
    }
    // --- Graph ---
    if (p.startsWith('/v1.0/')) {
      if (!/^Bearer mock-access/.test(req.headers.authorization || '')) return j(401, { error: { message: 'no token' } });
      let m;
      if (p === '/v1.0/search/query') {
        const qs = JSON.parse(body).requests[0].query.queryString.toLowerCase();
        const hits = [...items.entries()].filter(([, it]) => !it.folder && qs.split(' ')[0] && it.name.toLowerCase().includes(qs.split(' ')[0])).map(([id]) => ({ resource: meta(id) }));
        return j(200, { value: [{ hitsContainers: [{ hits }] }] });
      }
      if ((m = /^\/v1\.0\/drives\/([^/]+)\/root:\/(.+)$/.exec(p))) return j(200, meta(folderItem(m[1], m[2])));
      if ((m = /^\/v1\.0\/drives\/([^/]+)\/items\/([^/]+)\/children$/.exec(p))) {
        const it = items.get(m[2]); if (!it) return j(404, { error: { message: 'not found' } });
        const kids = ['Test Reports', 'IQC Report', 'EL Images'].map((n) => meta(folderItem(m[1], `${it.path}/${n}`)));
        return j(200, { value: kids });
      }
      if ((m = /^\/v1\.0\/drives\/([^/]+)\/items\/([^/]+)\/content$/.exec(p))) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(xlsx); }
      if ((m = /^\/v1\.0\/drives\/([^/]+)\/items\/([^/]+)$/.exec(p))) return items.has(m[2]) ? j(200, meta(m[2])) : j(404, { error: { message: 'not found' } });
      return j(404, { error: { message: `mock: ${p}` } });
    }
    j(404, { error: 'mock: unknown path' });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, opts, clientId })));
}
