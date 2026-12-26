// The test request memo a new evaluation sends to Example Lab. One definition for both sides of the section:
// the server sends it (server/requests.mjs) and the page shows it before and after (src/lab/requests.js).
// The lab's team builds against contract/test-request.schema.json. Change the memo here and there together, and raise MEMO_V.
export const MEMO_V = 1;
const MEMO_TYPES = { EVNS: 'Existing vendor, new spec', NVES: 'New vendor, same spec', NVNS: 'New vendor, new spec' };
const MEMO_PLANTS = { SolA: 'SolA, North', SolB: 'SolB, West' };
// The lab's own test codes, only where the test name leaves no doubt. Sequences and material tests carry none.
export function memoCode(name) {
  const s = String(name || '').toLowerCase(); if (/sequence|\+ *(cml|tc|pid|hail|hf)\b/.test(s)) return null;
  const hit = [[/^tc \d/, 'TC'], [/^dh \d/, 'DH'], [/^hf \d/, 'HF'], [/^uv \d/, 'UV'], [/^pid\b/, 'PID'], [/^letid\b/, 'LETID'], [/^hot ?spot\b/, 'HS'], [/^cmlt\b/, 'MLT'], [/^hail\b/, 'HAIL']].filter(([r]) => r.test(s));
  return hit.length === 1 ? hit[0][1] : null;
}
const memoDay = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${+m[3]} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m[2] - 1]} ${m[1]}` : ''; };
// e: the evaluation; who: { name, email, labUser }; at: ISO time; key: the evaluation's number
export function nmeMemo(e, who, at, key) {
  let sFrom = 1, dFrom = 1;
  const tests = e.tests.map((t, i) => {
    if (t.samples != null) sFrom = i + 1; if (t.days != null) dFrom = i + 1;
    return { no: i + 1, name: t.name, labCode: memoCode(t.name), samples: t.samples, days: t.days, ...(t.samples == null ? { sharesSamplesWithNo: sFrom } : {}), ...(t.days == null ? { sharesDaysWithNo: dFrom } : {}) };
  });
  const title = `NME test request: ${e.item} (${e.vendor})`, n = tests.length;
  const text = [
    'TEST REQUEST', `To: Example Lab`, `From: ${who.name}, Department of Innovations`, `Date: ${memoDay(at)}`, `Evaluation: ${key || 'number given on saving'}`, '',
    `Item: ${e.item}`, `BOM item: ${e.bomItem}`, `Vendor: ${e.vendor}`, `Change type: ${MEMO_TYPES[e.type] || e.type}`, `What changes: ${e.change}`, `Product class: ${e.cls}`,
    `Samples: ${e.qty}`, `Samples received: ${memoDay(e.rec)}`, `Material dispatched to: ${MEMO_PLANTS[e.disp] || e.disp}`, ...(e.needBy ? [`Results needed by: ${memoDay(e.needBy)}`] : []), '',
    `Tests requested (${n}), as in ${e.plan.doc} ${e.plan.rev}, matrix row "${e.plan.row}":`,
    ...tests.map((t) => `${t.no}. ${t.name} | samples: ${t.samples ?? `same as test ${t.sharesSamplesWithNo}`} | days: ${t.days ?? `with test ${t.sharesDaysWithNo}`}`),
    `Test samples in all: ${e.plan.samples}. Complete qualification: ${e.plan.days} days.`, ...(e.note ? ['', `Note to the lab: ${e.note}`] : []),
  ].join('\n');
  return {
    version: MEMO_V, source: 'nme', key: key || '', createdAt: at, title,
    requestedBy: { name: who.name, email: who.email || '', labUser: who.labUser || '', department: 'Department of Innovations' },
    evaluation: { item: e.item, bomItem: e.bomItem, vendor: e.vendor, changeType: MEMO_TYPES[e.type] || e.type, change: e.change, productClass: e.cls, samples: e.qty, samplesReceived: e.rec, dispatchTo: e.disp, resultsNeededBy: e.needBy || null, note: e.note || '' },
    plan: { document: e.plan.doc, revision: e.plan.rev, matrixRow: e.plan.row, testSamples: e.plan.samples, totalDays: e.plan.days, tests },
    text,
  };
}
