// Sign-in for the Material Evaluation section: the sequence planned for the tracker (cover, Microsoft sign-in or user ID
// and password, then the section), in the lab dashboard's look. `auth` does the checking:
//   auth.password(id, pw) and auth.sso(card) resolve to { ok, id, name } or { error, kind }.
const LX_MSG = {
  denied: (u) => `${u || 'This account'} isn’t on the tracker’s access list (the same people as the Certification dashboard). Ask the Certification team to add it.`,
  domain: () => 'Only @example.com accounts can sign in.',
  id: () => 'Enter your user ID as firstname.lastname.',
  wrong: () => 'That user ID and password don’t match.',
  empty: () => 'Enter your password.',
  cancelled: () => 'Microsoft sign-in was cancelled.',
  sso_off: () => 'Microsoft sign-in isn’t set up on this server yet. Use your user ID and personal password.',
  sso_error: (u, d) => `Microsoft sign-in didn’t finish${d ? `: ${d}` : '.'}`,
  sso_tenant: () => 'That account isn’t from the Example Solar tenant.',
  sso_state: () => 'The sign-in took too long or was started in another tab. Please try again.',
  popup: () => 'Your browser blocked the Microsoft window. Allow pop-ups for this site, then try again.',
  down: () => 'The server didn’t answer. Try again in a moment.',
  expired: () => 'Your session ended. Please sign in again.',
  signed_out: () => 'You’re signed out of Material Evaluation.',
};
const lxEsc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const lxInitials = (n) => n.split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const lxMs = '<svg viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>';
function lxLogin(host, auth, opened, note) {
  host.innerHTML = `<div class="sgn">
    <section class="sgn-cover">
      <div class="sgn-head"><span class="sgn-plate"><img src="data:image/png;base64,__LOGO__" alt="Example Solar" width="190" height="82"></span><span>Department of Innovations</span></div>
      <figure>__STACK__<figcaption>Every BOM layer carries its own test plan, samples and days from PLAN-01.</figcaption></figure>
      <div><h2>New Material Evaluation &amp; BOM Revision Tracker</h2>
        <p>Vendor samples received at the SolA R&amp;D Centre for New Material Evaluation (NME), tested to the IEC / IS standards applicable to PV modules, with test reports and supplier documents in one place.</p>
        <ul><li>GRN log and lab evaluations</li><li>PLAN-01 test plans</li><li>Ask Agent built in</li></ul></div>
      <small>For Example Solar employees only.</small>
    </section>
    <section class="sgn-panel"><div class="sgn-card" aria-live="polite"></div></section>
  </div>`;
  const card = host.querySelector('.sgn-card'), q = (s) => card.querySelector(s);
  const done = (r) => {
    card.innerHTML = `<div class="sgn-ok"><span class="sgn-av">${lxEsc(lxInitials(r.name))}</span><h3>Welcome, ${lxEsc(r.name.split(' ')[0])}</h3><p>Opening Material Evaluation…</p><i class="sgn-bar"></i></div>`;
    setTimeout(() => opened(r), 900);
  };
  const form = (n, id = '') => {
    card.innerHTML = `<h3>Sign in 🔐</h3><p class="sgn-sub">Use your Example Solar account.</p>
      <div class="sgn-alert ${n ? n.kind || 'error' : ''}" role="alert"${n ? '' : ' hidden'}>${n ? lxEsc(n.error) : ''}</div>
      <button type="button" class="sgn-sso">${lxMs}Sign in with Microsoft (Example Solar SSO)</button>
      ${auth.onlySso ? '' : '<div class="sgn-or">or use your user ID</div>'}
      ${auth.onlySso ? '' : `<form novalidate autocomplete="off">
        <label for="sgn-id">User ID</label><input id="sgn-id" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="firstname.lastname" value="${lxEsc(id)}">
        <label for="sgn-pw">Password</label><span class="sgn-pw"><input id="sgn-pw" type="password" autocomplete="new-password"><button type="button" aria-pressed="false">Show</button></span>
        <button type="submit" class="sgn-go">Sign in</button>
      </form>`}${auth.note || (auth.onlySso ? '' : '<p class="sgn-hint">Use the personal password your dashboard admin gave you.</p>')}`;
    const say = (error, at) => { const a = q('.sgn-alert'); a.hidden = false; a.className = 'sgn-alert error'; a.textContent = error; if (at) { at.setAttribute('aria-invalid', 'true'); at.focus(); } };
    q('.sgn-sso').addEventListener('click', async () => { const r = await auth.sso(card); if (r.ok) done(r); else form(r); });
    if (!q('form')) return;
    const uid = q('#sgn-id'), pw = q('#sgn-pw'), eye = q('.sgn-pw button');
    [uid, pw].forEach((e) => e.addEventListener('input', () => e.removeAttribute('aria-invalid')));
    eye.addEventListener('click', () => { const on = pw.type === 'password'; pw.type = on ? 'text' : 'password'; eye.textContent = on ? 'Hide' : 'Show'; eye.setAttribute('aria-pressed', String(on)); pw.focus(); });
    q('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      let v = uid.value.trim().toLowerCase();
      if (v.includes('@')) { if (!v.endsWith('@example.com')) return say(LX_MSG.domain(), uid); v = v.split('@')[0]; }
      if (!/^[a-z][a-z'-]*(\.[a-z][a-z'-]*)+$/.test(v)) return say(LX_MSG.id(), uid);
      if (!pw.value) return say(LX_MSG.empty(), pw);
      const go = q('.sgn-go'); go.disabled = true; const r = await auth.password(v, pw.value);
      if (r.ok) return done(r);
      go.disabled = false; pw.value = ''; say(r.error, pw);
    });
    if (matchMedia('(hover:hover) and (min-width:900px)').matches) (id ? pw : uid).focus({ preventScroll: true });
  };
  form(note);
}
