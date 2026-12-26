// Tests the lab server's side of the test request link. Needs only Node.js 20+ and this folder.
//   LAB_SHARED_KEY=… node check-lab-endpoint.mjs http://127.0.0.1:9001/_internal/evaluation-requests
//       safe on the live dashboard: only trial memos (dryRun), nothing is raised
//   … --create               raises ONE request marked TEST, sends it five more times, and checks there is still only one
//   … --deleted <key>        after you deleted that TEST request in the dashboard: checks that the link notices
// Put the key in the environment, not on the command line. Exit code 0: everything passed.
import fs from 'node:fs';
const url = process.argv[2], KEY = process.env.LAB_SHARED_KEY || '', has = (f) => process.argv.includes(f);
if (!/^https?:\/\//.test(url || '') || KEY.length < 24) { console.error('Usage: LAB_SHARED_KEY=<the shared key> node check-lab-endpoint.mjs <address> [--create | --deleted <key>]'); process.exit(2); }
const sample = JSON.parse(fs.readFileSync(new URL('./example-request.json', import.meta.url), 'utf8'));
let n = 0, bad = 0; const ok = (c, t, why = '') => { n++; if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${t}${c || !why ? '' : `  (${why})`}`); };
const call = async (method, body, key = KEY, q = '') => { const r = await fetch(url + q, { method, redirect: 'manual', headers: { 'x-lab-key': key, accept: 'application/json', ...(body ? { 'content-type': 'application/json', 'idempotency-key': body.key || '' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20e3) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t: t.slice(0, 120) }; };
const list = async () => ((await call('GET', null, KEY, '?source=nme')).j || {}).requests, N = sample.plan.tests.length, id = `TEST-${Date.now().toString(36).toUpperCase()}`;
const memo = (x = {}) => ({ ...structuredClone(sample), key: id, title: `TEST, please ignore: ${sample.title}`, fingerprint: `fp-${id}`, dryRun: true, ...x });
try {
  if (has('--deleted')) {
    const k = process.argv[process.argv.indexOf('--deleted') + 1], q = (await list() || []).find((x) => x.key === k), r = await call('POST', memo({ key: k, dryRun: false }));
    ok(q && q.deleted === true, 'the list still names the deleted request, with deleted: true', q ? 'deleted is not true' : 'it is not in the list'); ok(r.s === 410, 'sending its memo again answers 410 and raises nothing', `answered ${r.s}`);
  } else {
    let r = await call('POST', memo(), ''); ok([401, 403].includes(r.s), 'without the key: refused', `answered ${r.s}`);
    r = await call('POST', memo(), 'x'.repeat(48)); ok([401, 403].includes(r.s), 'with a wrong key: refused', `answered ${r.s}`);
    r = await call('GET', null, 'x'.repeat(48), '?source=nme'); ok([401, 403].includes(r.s), 'the list is closed without the right key', `answered ${r.s}`);
    const l0 = await list(); ok(Array.isArray(l0), 'the list answers with { requests: [...] }');
    r = await call('POST', memo()); ok(r.s === 200 && r.j && r.j.dryRun === true && !r.j.number, 'a trial memo is accepted, with dryRun: true and without a number', `${r.s} ${r.t}`);
    ok(r.j && r.j.key === id, 'the answer repeats the key'); ok(r.j && r.j.tests === N, `all ${N} tests are taken over`, `it says ${r.j && r.j.tests}`);
    r = await call('POST', memo({ evaluation: { ...sample.evaluation, vendor: '' } })); ok(r.s === 422 && r.j && r.j.error && Array.isArray(r.j.fields) && r.j.fields.length, 'a memo without its vendor: 422, with the reason and the field names', `${r.s} ${r.t}`);
    r = await call('POST', memo({ version: 99 })); ok(r.s === 422, 'an unknown memo version: 422', `answered ${r.s}`);
    const l1 = await list(); ok(Array.isArray(l1) && l1.length === (l0 || []).length, 'trial memos raised nothing');
    if (has('--create')) {
      const m = memo({ dryRun: false, evaluation: { ...sample.evaluation, note: 'TEST <b>bold</b> & "quotes" – ₹ · 測試. This must show as plain text.' } }), a = await Promise.all([1, 2, 3].map(() => call('POST', m)));
      const no = a[0].j && a[0].j.number; ok(a.every((x) => [200, 201].includes(x.s) && x.j && x.j.number), 'the same memo, three times at once: every answer has a number', a.map((x) => x.s).join(', ')); ok(new Set(a.map((x) => x.j && x.j.number)).size === 1, 'and it is the same number', a.map((x) => x.j && x.j.number).join(', '));
      r = await call('POST', m); ok(r.s === 200 && r.j.number === no, 'sent again later: 200 and the same number'); ok(r.j && r.j.fingerprint === m.fingerprint && r.j.tests === N, 'the answer repeats the fingerprint and the number of tests');
      r = await call('POST', { ...m, fingerprint: 'other', title: 'TEST, changed' }); ok(r.s === 200 && r.j.number === no && r.j.fingerprint === m.fingerprint, 'a changed memo under the same key: the first request stays as it is');
      const mine = (await list() || []).filter((x) => x.key === id); ok(mine.length === 1 && mine[0].number === no && mine[0].status, 'the list has it exactly once, with number and status', `${mine.length} found`);
      console.log(`\n  Now look at request ${no} in Requests > Requests: every field filled, all ${N} tests there, the note as plain text,\n  the lab notified. Then delete it there and run this again with:  --deleted ${id}`);
    }
  }
} catch (e) { ok(false, 'the lab server answers', e.cause ? e.cause.code || e.message : e.message); }
console.log(`\n${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
