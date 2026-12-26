// ===================== My actions: every owner and due date in one list =====================
// Gathered from what is already in the dashboard, so nothing has to be entered twice: stage documents and stage gates,
// tollgates, decisions asked for, tests past their plan, results and decisions still missing, test requests that need
// someone, and the actions agreed in the Purchase review.
const ACT_K = { dec: 'Decision', doc: 'Stage document', gate: 'Stage gate', meet: 'Review action', req: 'Test request', test: 'Evaluation' };
const ACT = { who: 'me', k: '', q: '' };
const actNorm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Is this action mine? By my name (full, or the first name alone), or by the department in it when the name is a department.
function actMine(a, who) {
  const me = actNorm(who), first = me.split(' ')[0], own = String(a.own || '').split(/[,;/+]| and /i).map(actNorm).filter(Boolean);
  if (a.mine) return a.mine.some((n) => actNorm(n) === me) || (!!me && !me.includes(' ') && a.mine.some((n) => actNorm(n).split(' ')[0] === me));
  return !!me && own.some((o) => o === me || o === first || (o.split(' ')[0] === first && (o.split(' ').length === 1 || me.startsWith(o) || o.startsWith(me))) || o === me.replace(/^(\w+) (\w).*/, '$1 $2'));
}
// “Purchase to get the COA by Friday” → who and by when, counted from the day of the review
function momAct(line, from) {
  const o = MOM_OWNERS.exec(line), d = MOM_DUE.exec(line); let due = ''; if (d) {
    const t = String(d[1]).toLowerCase(), wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].findIndex((x) => t.startsWith(x)), m = /(\d{1,2})\D{0,4}\s*([a-z]{3})/.exec(t), iso0 = /\d{4}-\d{2}-\d{2}/.exec(t), mi = m ? MON3.findIndex((x) => x.toLowerCase() === m[2]) : -1;
    if (iso0) due = iso0[0]; else if (mi >= 0) { const y = +from.slice(0, 4), md = `${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; due = `${`${y}-${md}` < from ? y + 1 : y}-${md}`; } else if (wd >= 0) { const f = new Date(dcT(from)).getUTCDay(); due = addDays(from, ((wd - f + 7) % 7) || 7); } else if (/next week/.test(t)) due = addDays(from, 7); else if (/month/.test(t)) due = dcLast(from.slice(0, 7)); else if (/week|eow/.test(t)) { const f = new Date(dcT(from)).getUTCDay(); due = addDays(from, (6 - f + 7) % 7); } else { const x = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/.exec(t); if (x) { const y = x[3] ? (x[3].length === 2 ? `20${x[3]}` : x[3]) : from.slice(0, 4); due = `${y}-${x[2].padStart(2, '0')}-${x[1].padStart(2, '0')}`; } }
  } const p = o ? null : /^([A-Z][a-z]+(?: [A-Z][a-z.]*)?) (?:to|will)\b/.exec(line);
  return { who: o ? o[1].replace(/^r ?& ?d$|^rnd$/i, 'R&D').replace(/^\w/, (c) => c.toUpperCase()) : p ? p[1] : '', what: line, due: isDay(due) };
}
function actAll() {
  const out = [], add = (k, go, t, w, own, due, more = {}) => out.push({ k, go, t, w, own: own || '', due: due || '', ...more });
  NPD_WS.forEach((w) => {
    const g = plcState(w), K = w.prog.kind === 'npd', kd = K ? 'npd' : 'cip', at = `${w.full} ${w.t}`, i = Math.min(g.passed, g.gs.length - 1), lead = npdState(w).lead; if (g.flag === 'kill') return;
    g.gs.forEach((gd, gi) => {
      const G = g.m.gates[gi], name = K ? `Stage Gate ${DSG[gi].no}` : G.n; if (gd.dec !== 'go' && gd.ask) add('dec', `gate:${w.id}|${gi}`, `Decide ${name}`, at, decidersOf(kd).join(', '), gd.plan, { mine: decidersOf(kd), note: `asked by ${gd.ask.by}` });
      if (K) gd.items.forEach((it, n) => { if (!dsgOk(it) && (it.own || it.due)) add('doc', `pdoc:${w.id}|${gi}|${n}`, DSG[gi].items[n][0], `${at}, Stage ${DSG[gi].no}`, it.own || DSG[gi].items[n][1], it.due, { note: DST[it.st] }); });
      if (gd.dec !== 'go' && gd.plan && !gd.ask && (gi === i || gd.resp)) add('gate', `gate:${w.id}|${gi}`, `Get ready for ${name}`, at, gd.resp || lead || '', gd.plan, { note: K ? `${dsgReady(gd)} of ${gd.items.length} documents reviewed` : '' });
    });
  });
  R.forEach((r) => {
    const D = evDoc(r), at = `${r.id}, ${r.vendor || 'supplier not named'}`; if (r.dupOf) return;
    if (!CLOSED.has(r.st) && D.ask && D.ask.by) add('dec', `eval:${r.id}`, `Decide: ${r.item}`, at, decidersOf('eval').join(', '), '', { mine: decidersOf('eval'), note: `asked by ${D.ask.by}` });
    else if (r.st === 'done') add('test', `eval:${r.id}`, `Record the outcome: ${r.item}`, at, 'R&D', '', { note: 'tests complete, no decision' });
    else if (r.st === 'test' && late(r)) add('test', `eval:${r.id}`, `Past its plan: ${r.item}`, at, 'R&D', addDays(r.rec, plan(r)));
    if (r.saved && r.q && ['attention', 'gone'].includes(r.q.state)) add('req', `eval:${r.id}`, `Look at the test request: ${r.item}`, at, (r.qx && r.qx.by) || 'R&D', '', { note: r.q.error || '' });
  });
  const last = mtDocs().pop(); if (last) {
    Object.entries(last.notes || {}).forEach(([k, txt]) => String(txt).split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((line) => { const a = momAct(line, last._id); add('meet', 'meet:', a.what || line, `Purchase review ${mtWd(last._id)}, ${vendorOfKey(k)}`, a.who, a.due); }));
    mtReqs().filter((q) => ['open', 'samples'].includes(q.status || 'open')).forEach((q) => add('meet', 'meet:', `New evaluation request: ${q.item}`, `Purchase review ${mtWd(q.review)}`, q.by || 'Purchase', q.need, { note: MT_RST[q.status || 'open'] }));
  }
  return out.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.w.localeCompare(b.w));
}
const actDue = (a) => { if (!a.due) return ['', '']; const n = Math.round((dcT(a.due) - dcT(today())) / 864e5); return n < 0 ? ['late', `${-n} day${n === -1 ? '' : 's'} late`] : n === 0 ? ['late', 'today'] : n <= 7 ? ['soon', `in ${n} day${n === 1 ? '' : 's'}`] : ['', dIN(a.due)]; };
function actFilter(all) {
  const me = whoAmI(), q = actNorm(ACT.q); return all.filter((a) => (ACT.who === 'all' || (ACT.who === 'none' ? !a.own : ACT.who === 'me' ? actMine(a, me) : actNorm(a.own).includes(actNorm(ACT.who)))) && (!ACT.k || a.k === ACT.k) && (!q || actNorm(`${a.t} ${a.w} ${a.own}`).includes(q)));
}
function actBadge() { const b = $('#act-open'); if (!b) return; const l = actAll().filter((a) => actMine(a, whoAmI())), late = l.filter((a) => a.due && a.due < today()).length; b.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg><span>My actions</span>${l.length ? `<b class="act-n${late ? ' late' : ''}">${l.length}</b>` : ''}`; b.setAttribute('aria-label', `My actions: ${l.length} open${late ? `, ${late} late` : ''}`); }
function openActions(from) {
  opener = from || opener; const all = actAll(), me = whoAmI(); if (ACT.who === 'me' && !all.some((a) => actMine(a, me))) ACT.who = 'all';
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal act-m" role="dialog" aria-modal="true" aria-labelledby="act-t"><div class="bt-head"><div class="bt-ttl"><h2 id="act-t">Actions</h2><div class="sub">Collected from projects, evaluations, test requests and the Purchase review</div></div><button type="button" class="rowbtn" data-actx>Download Excel</button><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="md-scroll"><div class="po-w"><div class="act-bar"><div class="seg" role="group" aria-label="Whose">${[['me', `Mine`], ['all', 'Everyone'], ['none', 'No owner']].map(([k, l]) => `<button type="button" data-actw="${k}" aria-pressed="${ACT.who === k}">${l}</button>`).join('')}</div><label class="dc-f">Kind<select id="act-k"><option value="">All</option>${Object.entries(ACT_K).map(([k, l]) => `<option value="${k}"${ACT.k === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label><label class="dc-f act-q">Find a person or a word<input type="search" id="act-q" value="${esc(ACT.q)}"></label></div><div id="act-l"></div></div></div></div></div>`;
  document.body.classList.add('md-open'); actPaint(); $('#modal-root [data-close].rowbtn').focus(); const root = $('#modal-root');
  root.onclick = async (e) => { if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) return closeModal(); const w = e.target.closest('[data-actw]'); if (w) { ACT.who = w.dataset.actw; root.querySelectorAll('[data-actw]').forEach((b) => b.setAttribute('aria-pressed', String(b === w))); return actPaint(); } const g = e.target.closest('[data-actgo]'); if (g) { closeModal(); return goTo(g.dataset.actgo); }
    if (e.target.closest('[data-actx]')) { const l = actFilter(actAll()); try { await saveFile(`Actions_${today()}.xlsx`, await xlsxFile([{ name: 'Actions', cols: [46, 44, 28, 14, 16, 30], rows: [[{ v: 'Open actions', s: 'title' }], [{ v: `Material Evaluation dashboard, ${dIN(today())}`, s: 'note' }], [], ['What', 'Where', 'Owner', 'Due', 'Kind', 'Note'].map((h) => ({ v: h, s: 'h' })), ...l.map((a) => [{ v: a.t, s: 'w' }, { v: a.w, s: 'w' }, { v: a.own, s: 'w' }, a.due, ACT_K[a.k], { v: a.note || '', s: 'w' }])], freeze: [0, 4], filter: `A4:F${4 + l.length}` }]), XLSX_T); } catch (err) { toast(`Couldn’t make the file: ${err.message || err}`); } } };
  root.onchange = (e) => { if (e.target.id === 'act-k') { ACT.k = e.target.value; actPaint(); } }; root.oninput = (e) => { if (e.target.id === 'act-q') { ACT.q = e.target.value; actPaint(); } };
}
function actPaint() {
  const box = $('#act-l'); if (!box) return; const l = actFilter(actAll()), late = l.filter((a) => a.due && a.due < today()).length;
  box.innerHTML = l.length ? `<p class="ctm-note">${plural(l.length, 'open action')}${late ? `, ${late} late` : ''}. The earliest due date comes first; those without a date are at the end.</p><ul class="act-l">${l.slice(0, 200).map((a) => { const [c, d] = actDue(a); return `<li><button type="button" data-actgo="${esc(a.go)}"><span class="act-k ${a.k}">${ACT_K[a.k]}</span><span class="act-tx"><b>${esc(a.t)}</b><small>${esc(a.w)}${a.note ? ` · ${esc(a.note)}` : ''}</small></span><span class="act-o">${a.own ? esc(a.mine && a.mine.length > 3 ? `${a.mine.slice(0, 2).join(', ')} +${a.mine.length - 2}` : a.own) : '<i class="na">no owner</i>'}</span><span class="act-d ${c}">${esc(d || 'no date')}</span></button></li>`; }).join('')}</ul>${l.length > 200 ? `<p class="ctm-note">…and ${l.length - 200} more. Narrow the list with the filters.</p>` : ''}` : `<p class="act-0">${ACT.who === 'me' ? 'Nothing is waiting for you. Actions appear here once you are named as an owner, or a decision is asked of you.' : 'No action matches.'}</p>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('#act-open'); if (b) openActions(b); });
{ const v = $('.topbar .user'); if (v && !$('#act-open')) { const b = document.createElement('button'); b.type = 'button'; b.id = 'act-open'; b.className = 'btn btn-ghost'; v.before(b); } }
let ACT_T = 0; const actSoon = () => { clearTimeout(ACT_T); ACT_T = setTimeout(() => { actBadge(); if ($('#act-l')) actPaint(); }, 250); };
['gates', 'evalset', 'meetings', 'roadmap', 'approvers'].forEach((c) => STORE.watch(c, actSoon)); { const base = renderAll; renderAll = function () { base(); actSoon(); }; }
