// Example Lab edition: frame and tab bar. Runs right after theme.js, first in <body>.
//   shell (preview): draws the lab dashboard's menu and top bar around the section, with the lab's other pages inert.
//   embed (inside the lab dashboard): only the section; the lab draws its own menu, title and account.
(() => {
  const root = document.documentElement, SHELL = document.body.classList.contains('lab-shell');
  const TABS = '__TABS__'.split(',').filter(Boolean); // e.g. ov,ev,npd,mx to leave Standards out; empty: all
  // The lab hides its pages when the mouse leaves the window. A frame swallows those mouse events, so the section passes
  // them on: { nme: 'pointer', inside: true | false }. The lab page keeps its own rule and its own cover.
  if (window.parent !== window) {
    const tell = (inside) => { try { window.parent.postMessage({ nme: 'pointer', inside }, location.origin); } catch {} };
    root.addEventListener('mouseenter', () => tell(true)); root.addEventListener('mouseleave', () => tell(false));
    addEventListener('focus', () => tell(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) tell(false); });
  }
  const ICONS = { ov: '🧭', ev: '🧪', npd: '🚀', mx: '🗂️', kb: '📜' };
  const SUBS = { ov: 'Where every new material stands, across the module', ev: 'Suppliers, samples and tests, step by step', npd: 'New products, improvement projects and line-wise CTM', mx: 'What each BOM item has to pass, and how long it takes', kb: 'IEC and IS editions behind the tests' };
  const LAB_MENU = [['🏠', 'Home'], ['📊', 'Summary'], ['🏭', 'Lab'], ['📅', 'Schedule'], ['🤝', 'Customers'], ['🔲', 'Requests'], ['🧪', 'Material Evaluation'], ['🔮', 'Insights'], ['📚', 'Knowledge base'], ['🛠️', 'Admin']];
  if (SHELL) {
    const side = document.createElement('aside'); side.className = 'lx-side';
    side.innerHTML = `<div class="lx-brand"><span class="lx-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M8 15h8"/></svg></span><span><b>Example Lab</b><small>Preview on saved data</small></span></div>
      <nav aria-label="Lab dashboard">${LAB_MENU.map(([i, l]) => { const on = l === 'Material Evaluation', t = l.replace('&', '&amp;'); return `<button type="button" data-p="${t}" class="${on ? 'on' : 'lx-other'}"${on ? ' aria-current="page"' : ''} title="${t}"><i>${i}</i>${t}</button>`; }).join('')}</nav>`;
    document.body.prepend(side);
  }
  document.addEventListener('DOMContentLoaded', () => {
    const $ = (s) => document.querySelector(s), top = $('.topbar'), views = $('nav.views'), layout = $('.layout');
    const t = $('.topbar .title'); t.textContent = 'Material Evaluation';
    const sub = document.createElement('div'); sub.className = 'lx-sub'; t.after(sub);
    const paint = () => { const on = views.querySelector('[aria-selected=true]'); sub.textContent = SUBS[on ? on.dataset.v : 'ov'] || ''; };
    views.querySelectorAll('.vt').forEach((b) => {
      if (TABS.length && !TABS.includes(b.dataset.v)) { b.hidden = true; return; }
      const i = document.createElement('i'); i.className = 'lx-i'; i.setAttribute('aria-hidden', 'true'); i.textContent = ICONS[b.dataset.v]; b.prepend(i);
    });
    new MutationObserver(paint).observe(views, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] }); paint();
    const user = $('.topbar .user'), th = document.createElement('button');
    th.type = 'button'; th.className = 'lx-theme'; th.textContent = '🌓';
    th.addEventListener('click', () => window.__LX_THEME__.flip());
    top.insertBefore(th, user); window.__LX_THEME__.paint();
    const name = document.createElement('span'); name.className = 'lx-name'; name.textContent = ((window.__NME_USER__ || {}).name || 'Demo Admin'); $('#avatar').after(name);
    if ((window.__NME_USER__ || {}).own) document.body.classList.add('lx-signed');
    if ((window.__NME_USER__ || {}).canWrite === false) { document.body.classList.add('lab-ro'); const ro = document.createElement('span'); ro.className = 'lx-ro'; ro.textContent = '👁 View only'; views.querySelector('.sp').after(ro); }
    layout.prepend(views);
  });
})();
