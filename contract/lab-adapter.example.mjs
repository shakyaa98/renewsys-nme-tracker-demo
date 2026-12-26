// A working example of the two addresses the lab server has to answer, for test requests raised from Material Evaluation.
// Plain Node.js without packages. Copy it if the lab server runs on Node; otherwise build the same in your own language:
// contract/ describes every answer, and check-lab-endpoint.mjs tests yours.
//
//   POST /_internal/evaluation-requests              take one memo, answer with the request number
//   GET  /_internal/evaluation-requests?source=nme   every request that came from Material Evaluation, deleted ones too
//
// Connect the three functions in `store` to your own requests table:
//   find(key)     the request with this nme_key, deleted or not, or null
//   create(memo)  add the request exactly as "New request" does (same numbering, same first stage, same notifications) and
//                 return it. nme_key needs a UNIQUE index: if the insert hits it, return the request that is already there.
//   list()        every request with an nme_key, deleted ones included
// A request is { key, number, status, fingerprint, tests, updatedAt, deleted, pp }.
import crypto from 'node:crypto';

const sha = (x) => crypto.createHash('sha256').update(String(x)).digest();
const need = [['key', (m) => m.key], ['title', (m) => m.title], ['requestedBy.name', (m) => m.requestedBy?.name], ['evaluation.item', (m) => m.evaluation?.item], ['evaluation.vendor', (m) => m.evaluation?.vendor], ['evaluation.samples', (m) => m.evaluation?.samples], ['plan.tests', (m) => Array.isArray(m.plan?.tests) && m.plan.tests.length > 0], ['text', (m) => m.text]];

export function nmeRequests({ key, store }) {
  const line = new Map();                                   // one memo at a time per key, should two arrive together
  const say = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const answer = (q) => ({ key: q.key, number: q.number, status: q.status, fingerprint: q.fingerprint, tests: q.tests });
  async function take(memo) {
    const there = await store.find(memo.key);
    if (there) return there.deleted ? [410, { error: `Request ${there.number} was deleted in the lab dashboard.`, number: there.number }] : [200, answer(there)];
    const missing = need.filter(([, get]) => !get(memo)).map(([f]) => f);
    if (memo.version !== 1) return [422, { error: `This lab server understands version 1 of the memo, not ${memo.version}.`, fields: ['version'] }];
    if (missing.length) return [422, { error: `The lab needs: ${missing.join(', ')}.`, fields: missing }];
    if (memo.dryRun) return [200, { key: memo.key, dryRun: true, tests: memo.plan.tests.length }];
    return [201, answer(await store.create(memo))];
  }
  return async (req, res) => {
    // Checked first, on both addresses. "It comes from this computer" is not enough: a proxy does too.
    if (!key || !crypto.timingSafeEqual(sha(req.headers['x-lab-key'] || ''), sha(key))) return say(res, 403, { error: 'Not allowed' });
    try {
      if (req.method === 'GET') return say(res, 200, { version: 1, requests: (await store.list()).map((q) => ({ key: q.key, number: q.number, status: q.status, updatedAt: q.updatedAt, deleted: !!q.deleted, pp: q.pp || '' })) });
      if (req.method !== 'POST') return say(res, 405, { error: 'Use GET or POST' });
      const chunks = []; let size = 0; for await (const c of req) { size += c.length; if (size > 512 * 1024) return say(res, 413, { error: 'Too large' }); chunks.push(c); }
      let memo; try { memo = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return say(res, 400, { error: 'Not JSON' }); }
      if (!memo || typeof memo !== 'object' || !/^[A-Za-z0-9-]{3,60}$/.test(memo.key || '')) return say(res, 422, { error: 'The key is missing.', fields: ['key'] });
      const before = line.get(memo.key) || Promise.resolve(), mine = before.catch(() => {}).then(() => take(memo)); line.set(memo.key, mine);
      try { return say(res, ...(await mine)); } finally { if (line.get(memo.key) === mine) line.delete(memo.key); }
    } catch (e) { console.error('[evaluation-requests]', e); return say(res, 500, { error: 'The lab server had a problem' }); } // Material Evaluation will ask again
  };
}

// For tests: keeps requests in memory and numbers them the way the lab does.
export function memoryStore(prefix = 'LAB/RT/26-27/') {
  const rows = [];
  return { rows, find: (k) => rows.find((r) => r.key === k) || null, list: () => rows,
    create(memo) { const q = { key: memo.key, number: prefix + String(rows.length + 1).padStart(4, '0'), status: 'New', fingerprint: memo.fingerprint, tests: memo.plan.tests.length, updatedAt: new Date().toISOString(), deleted: false, memo }; rows.push(q); return q; } };
}
