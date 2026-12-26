// PREVIEW ONLY. Stands in for the server's sign-in so the sequence can be clicked through. Never part of a served page.
const lxName = (id) => id.split('.').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const LX_DEMO = {
  note: '<div class="sgn-demo"><b>Preview sign-in</b>Any user ID written as firstname.lastname, with the password <code>admin123</code>. Nothing is sent or saved, so please don’t type a real password.</div>',
  async password(id, pw) { return pw === 'admin123' ? { ok: true, id, name: lxName(id) } : { error: LX_MSG.wrong() }; },
  sso: (card) => new Promise((go) => {
    card.innerHTML = `<h3>Microsoft sign-in, demo</h3><p class="sgn-sub">On the server, Microsoft’s own page opens here and checks your Example Solar account. Pick an outcome to see what follows.</p>
      <div class="sgn-pick"><button type="button" data-r="ok"><span class="sgn-av">DA</span><span><b>Demo Admin</b><small>On the access list</small></span></button>
      <button type="button" data-r="no"><span class="sgn-av off">GU</span><span><b>Guest User</b><small>Not on the access list</small></span></button></div>
      <button type="button" class="sgn-back" data-r="x">Cancel</button>`;
    card.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => go({ ok: { ok: true, id: 'demo.admin', name: 'Demo Admin' }, no: { error: LX_MSG.denied('guest.user') }, x: { error: LX_MSG.cancelled(), kind: 'info' } }[b.dataset.r])));
    card.querySelector('[data-r]').focus({ preventScroll: true });
  }),
};
// The lab around it: the menu works, Material Evaluation asks for the sign-in once, the other pages are placeholders.
document.addEventListener('DOMContentLoaded', () => {
  document.body.classList.add('lx-signed'); const body = document.body, side = document.querySelector('.lx-side'), gate = document.createElement('div'); let me = null, last = 'Home';
  gate.id = 'lx-gate';
  gate.innerHTML = '<header class="topbar"><div class="titles"><div class="title"></div><div class="lx-sub"></div></div><button type="button" class="lx-theme">🌓</button></header><main></main>';
  side.after(gate);
  const main = gate.querySelector('main'), head = (t, s) => { gate.querySelector('.title').textContent = t; gate.querySelector('.lx-sub').textContent = s; };
  gate.querySelector('.lx-theme').addEventListener('click', () => window.__LX_THEME__.flip()); window.__LX_THEME__.paint();
  const mark = (name) => side.querySelectorAll('nav button').forEach((b) => { const on = b.dataset.p === name; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const out = document.querySelector('#signout'); out.textContent = 'Sign out';
  const enter = (r) => { me = r; dispatchEvent(new CustomEvent('nme-user', { detail: { first: r.name.split(' ')[0], name: r.name, initials: lxInitials(r.name) } })); body.classList.remove('lx-gated'); mark('Material Evaluation'); document.querySelector('#vt-ov').click(); scrollTo(0, 0); dispatchEvent(new Event('resize')); };
  const open = (name, note) => {
    last = name; mark(name); scrollTo(0, 0);
    if (name === 'Material Evaluation') {
      if (me) return enter(me);
      body.classList.add('lx-gated'); head('Material Evaluation', 'Sign in to open this section'); return lxLogin(main, LX_DEMO, (r) => { if (last === 'Material Evaluation') enter(r); else me = r; }, note);
    }
    body.classList.add('lx-gated'); head(name, 'Example Lab');
    main.innerHTML = `<div class="sgn-home"><span>🧪</span><h3>${lxEsc(name)} is a lab dashboard page</h3><p>It isn’t part of this preview. Open Material Evaluation from the menu to go through the sign-in.</p><button type="button" class="sgn-go">Open Material Evaluation</button></div>`;
    main.querySelector('.sgn-go').addEventListener('click', () => open('Material Evaluation'));
  };
  side.addEventListener('click', (e) => { const b = e.target.closest('nav button'); if (b) open(b.dataset.p); });
  addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#signout')) { e.stopPropagation(); e.preventDefault(); me = null; open('Material Evaluation', { error: LX_MSG.signed_out(), kind: 'info' }); } }, true);
  open('Home');
});
