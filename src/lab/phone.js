// Phone layout. Recognises an iPhone, iPad or Android device, and any narrow window, and sets on <html>:
//   data-os="ios|android|"   data-device="phone|tablet|desktop"   class "phone" while the phone layout is in use
// A phone turned sideways keeps the phone layout, although it is as wide as a small tablet. src/lab/phone.css holds the
// look. The charts ask for their drawing width with vizW() in src/ctm.js, so labels keep their size on a small screen.
// Runs before the page's own scripts, so the first drawing already fits.
(() => {
  const root = document.documentElement, nav = navigator, ua = nav.userAgent || '', DEV = { os: '', kind: 'desktop', phone: false };
  window.__LX_DEV__ = DEV;
  // An iPad, or an iPhone asked for the desktop site, says it is a Mac; only touch gives it away.
  const osOf = () => (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1) ? 'ios'
    : /Android/.test(ua) || (nav.userAgentData && nav.userAgentData.platform === 'Android') || (/X11; Linux/.test(ua) && nav.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 600) ? 'android' : '');
  const read = () => {
    const os = osOf(), short = Math.min(screen.width || 9999, screen.height || 9999), hand = !!os && short < 600;
    DEV.os = os; DEV.phone = hand || innerWidth <= 640; DEV.kind = hand ? 'phone' : os ? 'tablet' : 'desktop';
    root.dataset.os = os; root.dataset.device = DEV.kind; root.classList.toggle('phone', DEV.phone); root.classList.toggle('flat', DEV.phone && innerWidth > innerHeight && innerHeight < 520);
  };
  read();
  const vp = document.querySelector('meta[name=viewport]'); if (vp) vp.content = 'width=device-width, initial-scale=1, viewport-fit=cover';

  const $ = (s, r = document) => r.querySelector(s);
  // ---------- the header and the bar at the bottom ----------
  const SHORT = { ov: 'Overview', ev: 'Evaluations', npd: 'NPD & CIP', mx: 'Matrix', kb: 'Standards' };
  let homes = null;
  const place = () => { // New evaluation and the data source move up beside the search on a phone, and back again
    const n = $('#new-ev'), s = $('#src-btn'), top = $('.topbar'), user = $('.topbar .user'), find = $('.topbar .find'); if (!n || !s || !top || !find) return;
    if (!homes) homes = [n, s].map((el) => { const m = document.createComment(''); el.before(m); return m; });
    if (DEV.phone) { if (n.parentNode !== top) { top.insertBefore(n, $('#act-open') && $('#act-open').parentNode === top ? $('#act-open') : user); find.append(s); } }
    else if (n.parentNode === top) { homes[0].after(n); homes[1].after(s); }
  };
  const tabs = () => document.querySelectorAll('nav.views .vt').forEach((b) => { if (!b.querySelector('.ph-l')) { const l = document.createElement('span'); l.className = 'ph-l'; l.textContent = SHORT[b.dataset.v] || ''; b.append(l); if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', b.dataset.v === 'npd' ? 'NPD & CIP Programmes' : { ov: 'Overview', ev: 'NME Evaluations', mx: 'Qualification matrix', kb: 'Standards' }[b.dataset.v]); } });

  // ---------- Line-wise CTM data: one part at a time ----------
  const PARTS = [['day', 'Daily'], ['bin', 'Power bins'], ['pd', 'Forecast'], ['mon', 'Months']]; let part = 'day';
  const partOf = (el) => (el.matches('.pc-head,.ph-parts') ? '' : el.id === 'bn-root' ? 'bin' : el.id === 'pd-root' ? 'pd' : el.matches('.dc-card') ? 'day' : 'mon');
  const parts = () => {
    const r = $('#pc-root'); if (!r || !r.querySelector(':scope > .dc-card')) return;
    for (const el of r.children) { const p = partOf(el); if (p) el.dataset.part = p; }
    let bar = r.querySelector(':scope > .ph-parts');
    if (!bar) { bar = document.createElement('div'); bar.className = 'ph-parts seg'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Part of the CTM data'); bar.innerHTML = PARTS.map(([k, l]) => `<button type="button" data-ph="${k}">${l}</button>`).join(''); const h = r.querySelector(':scope > .pc-head'); if (h) h.after(bar); else r.prepend(bar); }
    if (r.dataset.show !== part) r.dataset.show = part;
    bar.querySelectorAll('button').forEach((b) => { const on = String(b.dataset.ph === part); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); });
  };
  // Opens the part an element is in, for links and searches that jump to it.
  window.__LX_SHOW__ = (el) => { const p = el && el.closest && el.closest('#pc-root > [data-part]'); if (p && p.dataset.part !== part) { part = p.dataset.part; parts(); } else if (el && el.id === 'bn-root' && part !== 'bin') { part = 'bin'; parts(); }
    const t = el && el.closest && el.closest('table.ph-long:not(.ph-open)'); if (t && t.closest('.view.on')) { t.classList.add('ph-open'); return true; } return false; };

  // ---------- tables become cards ----------
  // Each cell learns its column's name; phone.css then stacks the row. Only tables that don't fit are changed.
  const words = (c) => { const out = [], w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode.data.trim(); if (t) out.push(t); } return out.join(' ').replace(/\s+/g, ' '); };
  const cards = () => {
    if (!DEV.phone) return;
    document.querySelectorAll('.view.on table, #modal-root table, .mt-wrap table').forEach((t) => {
      if (t.classList.contains('ph-cards') && t.dataset.n === String(t.rows.length) && t.rows[t.rows.length - 1].cells[0].dataset.th != null) return;
      const head = t.tHead && t.tHead.rows[t.tHead.rows.length - 1]; if (!head || !t.tBodies.length || !t.offsetParent) return;
      if (!t.classList.contains('ph-cards') && head.cells.length < 4 && t.scrollWidth <= t.parentElement.clientWidth + 4) return;
      const names = []; for (const c of head.cells) for (let k = 0; k < (c.colSpan || 1); k++) names.push(words(c));
      for (const b of t.tBodies) { const held = []; for (const r of b.rows) { let i = 0; const cont = held[0] > 0; r.classList.toggle('ph-cont', cont); const next = held.map((h) => Math.max(0, (h || 0) - 1)); for (const c of r.cells) { while (held[i] > 0) i++; if (c.rowSpan > 1) next[i] = c.rowSpan - 1; c.classList.toggle('ph-t', i === 0); c.dataset.th = names[i] || ''; c.classList.toggle('ph-nil', i > 0 && /^[–-]?$/.test(c.textContent.trim()) && !c.querySelector('input,select,button,svg')); if (c.colSpan > 1) c.classList.add('ph-wide'); i += c.colSpan || 1; } held.length = 0; held.push(...Array.from(next, (x) => x || 0)); } }
      t.dataset.n = String(t.rows.length); t.classList.add('ph-cards'); if (t.parentElement.matches('.tbl-wrap')) t.parentElement.classList.add('ph-wrap');
      // a long list shows its first dozen; the rest is one tap away
      const long = t.rows.length > 16 && !t.closest('#modal-root,.mt-wrap'); t.classList.toggle('ph-long', long); let m = t.nextElementSibling; if (long && !(m && m.matches('.ph-all-b'))) { m = document.createElement('button'); m.type = 'button'; m.className = 'btn btn-ghost ph-all-b'; t.after(m); m.addEventListener('click', () => t.classList.add('ph-open')); } if (m && m.matches('.ph-all-b')) m.textContent = t.querySelector('.ph-cont') ? 'Show the rest' : `Show all ${t.rows.length - 1}`;
    });
  };

  // ---------- filters fold away on NME Evaluations ----------
  const filters = () => {
    const row = $('.evbar .evrow:last-child'); if (!row || $('.ph-fl')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-ghost ph-fl'; b.setAttribute('aria-expanded', 'false'); row.id = row.id || 'ev-filters'; b.setAttribute('aria-controls', row.id);
    const say = () => { const n = [...row.querySelectorAll('select')].filter((s) => s.selectedIndex > 0).length; const t = `Filters${n ? ` (${n} on)` : ''}`; if (b.textContent !== t) b.textContent = t; };
    b.addEventListener('click', () => { const on = row.classList.toggle('ph-open'); b.setAttribute('aria-expanded', String(on)); });
    row.addEventListener('change', say); row.before(b); say(); new MutationObserver(say).observe(row, { childList: true, subtree: true });
  };

  let raf = 0; const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { parts(); cards(); }); };
  document.addEventListener('click', () => setTimeout(soon, 0)); // a switch may only unhide what was there
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ph],.ph-more'); if (!b) return;
    if (b.dataset.ph) { part = b.dataset.ph; parts(); cards(); const r = $('#pc-root'), y = r.getBoundingClientRect().top + scrollY - 8; if (scrollY > y) scrollTo({ top: Math.max(0, y), behavior: 'auto' }); return; }
    const l = b.previousElementSibling; if (l) { l.classList.add('ph-all'); dispatchEvent(new Event('resize')); }
  });
  // A finger has no hover: a tap on a bar shows what a mouse would.
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' || typeof tipAt !== 'function') return; const el = e.target.closest && e.target.closest('.ctm-viz [data-tip]'); if (el) setTimeout(() => tipAt(el, e.clientX, e.clientY), 0); });

  document.addEventListener('DOMContentLoaded', () => {
    place(); tabs(); filters(); soon(); new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  });
  // Turning the phone, or dragging a window across the limit, draws the charts again at the new width.
  let w0 = innerWidth, was = DEV.phone, t = 0;
  const turned = () => { read(); if (innerWidth === w0 && DEV.phone === was) return; const redraw = DEV.phone || was; w0 = innerWidth; was = DEV.phone; place(); if (redraw) { clearTimeout(t); t = setTimeout(() => { try { if (typeof renderNpd === 'function') renderNpd(); if (typeof renderPc === 'function') renderPc(); } catch (e) { console.error(e); } soon(); }, 120); } };
  addEventListener('resize', turned); addEventListener('orientationchange', () => setTimeout(turned, 60));
})();
