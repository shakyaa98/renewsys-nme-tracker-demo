// OneDrive / SharePoint reading for the tracker, through Microsoft Graph with the signed-in person's own access.
// It answers in the same shape as the claude.ai Microsoft 365 connector the tracker was built on, so the tracker's
// code is the same in both places:
//   read_resource  { uri: "file:///<driveId>/<itemId>" | "file:///<driveId>/<path>" }
//     folder -> one line per child: "<name> (file|folder, <bytes> bytes) file:///<driveId>/<itemId>"
//     .xlsx  -> "## Sheet: <name>" then one tab-separated line per row, for each visible sheet
//   sharepoint_search { query, fileType, limit } -> {"results":[{ name, uri, webUrl, driveId, lastModifiedDateTime }]}
import { GRAPH_BASE } from './config.mjs';
import { readXlsx } from './xlsx.mjs';

const MAX_FILE = 30 * 1024 * 1024;
const fail = (code, message) => Object.assign(new Error(message), { code });

async function g(token, pathOrUrl, init = {}) {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : GRAPH_BASE + pathOrUrl;
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  if (res.status === 401) throw fail('needs_reauth', 'Microsoft asked for a fresh sign-in');
  if (res.status === 403) throw fail('tool_error', 'Your Microsoft account has no access to this file or folder');
  if (res.status === 404) throw fail('tool_error', 'Not found in OneDrive (it may have been moved, renamed or unshared)');
  if (res.status === 429 || res.status >= 500) throw fail('server_unavailable', `Microsoft Graph answered ${res.status}`);
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw fail('tool_error', j.error?.message || `Microsoft Graph answered ${res.status}`); }
  return res;
}
const SEL = '$select=id,name,size,folder,file,webUrl,lastModifiedDateTime,parentReference';

async function itemOf(token, uri) {
  const m = /^file:\/\/\/([^/]+)\/(.+)$/.exec(String(uri || ''));
  if (!m) throw fail('bad_link', 'Not a OneDrive address the tracker understands');
  const [, drive, rest] = m;
  if (/^[0-9A-Z]{20,40}$/.test(rest)) return { drive, item: await (await g(token, `/drives/${encodeURIComponent(drive)}/items/${rest}?${SEL}`)).json() };
  // path form: raw spaces, and "%" written as "%25"
  const p = rest.replace(/%25/g, '%').replace(/^\/+|\/+$/g, '');
  return { drive, item: await (await g(token, `/drives/${encodeURIComponent(drive)}/root:/${p.split('/').map(encodeURIComponent).join('/')}?${SEL}`)).json() };
}

async function listing(token, drive, item) {
  const out = [];
  let next = `/drives/${encodeURIComponent(drive)}/items/${item.id}/children?$top=999&$select=id,name,size,folder,file`;
  while (next && out.length < 5000) {
    const j = await (await g(token, next)).json();
    for (const c of j.value || []) out.push(`${c.name} (${c.folder ? 'folder' : 'file'}, ${Number(c.size) || 0} bytes) file:///${drive}/${c.id}`);
    next = j['@odata.nextLink'] || '';
  }
  return out.join('\n');
}

export function sheetsToText(buf) {
  const { sheets } = readXlsx(buf);
  return sheets.filter((s) => !s.hidden).map((s) => {
    const rows = s.grid.map((r) => { const a = r.slice(); while (a.length && !String(a[a.length - 1]).trim()) a.pop(); return a.map((c) => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t'); }).filter((l) => l.trim());
    return `## Sheet: ${s.name}\n${rows.join('\n')}`;
  }).join('\n\n');
}

export async function readResource(token, { uri }) {
  const { drive, item } = await itemOf(token, uri);
  if (item.folder) return listing(token, drive, item);
  const name = String(item.name || ''), ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  if (Number(item.size) > MAX_FILE) throw fail('response_too_large', 'The file is too large to read in one go');
  if (['xlsx', 'xlsm'].includes(ext)) {
    const buf = Buffer.from(await (await g(token, `/drives/${encodeURIComponent(drive)}/items/${item.id}/content`)).arrayBuffer());
    try { return sheetsToText(buf); } catch (e) { throw fail('parse', `The workbook could not be read: ${e.message}`); }
  }
  if (['csv', 'tsv', 'txt'].includes(ext)) return (await g(token, `/drives/${encodeURIComponent(drive)}/items/${item.id}/content`)).text();
  return `${name} (file, ${Number(item.size) || 0} bytes) file:///${drive}/${item.id}\n${item.webUrl || ''}`;
}

export async function search(token, { query = '', fileType = '', limit = 25, offset = 0 }) {
  const queryString = `${String(query).trim()}${fileType ? ` filetype:${String(fileType).replace(/[^a-z0-9]/gi, '')}` : ''}`.trim();
  if (!queryString) return JSON.stringify({ results: [] });
  const res = await g(token, '/search/query', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ requests: [{ entityTypes: ['driveItem'], query: { queryString }, from: Number(offset) || 0, size: Math.min(Number(limit) || 25, 50) }] }),
  });
  const j = await res.json();
  const hits = (j.value || []).flatMap((v) => (v.hitsContainers || []).flatMap((h) => h.hits || []));
  const results = hits.map((h) => h.resource || {}).filter((r) => r.id && r.parentReference?.driveId).map((r) => ({
    name: r.name, uri: `file:///${r.parentReference.driveId}/${r.id}`, webUrl: r.webUrl, driveId: r.parentReference.driveId, lastModifiedDateTime: r.lastModifiedDateTime,
  }));
  return JSON.stringify({ results });
}
