// The section's sign-in against its own server: a personal password, or Microsoft in a window of its own (Microsoft's page
// can't be shown inside a frame). The window reports back over a channel only this site can use, then closes.
const LX_B = window.__NME_BASE__ || '', LX_C = window.__NME_SIGNIN__ || {};
const LX_LIVE = {
  onlySso: LX_C.alt === false,
  async password(id, password) {
    try {
      const r = await fetch(`${LX_B}/auth/login`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${id}@example.com`, password }) }), j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return { ok: true, id, name: j.name };
      return { error: j.code === 'wrong' ? LX_MSG.wrong() : j.code === 'denied' ? LX_MSG.denied(id) : j.error || LX_MSG.down() };
    } catch { return { error: LX_MSG.down() }; }
  },
  sso: (card) => new Promise((go) => {
    if (LX_C.sso === false) return go({ error: LX_MSG.sso_off() });
    const w = window.open(`${LX_B}/auth/sso`, 'nme-sign-in', 'width=520,height=680'); if (!w) return go({ error: LX_MSG.popup() });
    card.innerHTML = `<h3>Finish in the Microsoft window</h3><p class="sgn-sub">Choose your Example Solar account there. This page carries on by itself.</p><i class="sgn-bar wait"></i><button type="button" class="sgn-back">Cancel</button>`;
    const ch = new BroadcastChannel('nme-sign-in'); let over = false, timer = 0;
    const end = (r) => { if (over) return; over = true; clearInterval(timer); ch.close(); try { w.close(); } catch {} go(r); };
    ch.onmessage = (e) => { const m = e.data || {}; if (m.ok) end({ ok: true, name: m.name }); else if (m.e) end({ error: (LX_MSG[m.e] || LX_MSG.sso_error)(m.u, m.d), kind: m.e === 'cancelled' ? 'info' : 'error' }); };
    // the window was closed: see whether the sign-in went through before that
    timer = setInterval(async () => { if (!w.closed) return; clearInterval(timer); try { const j = await (await fetch(`${LX_B}/auth/me`, { credentials: 'same-origin' })).json(); if (j.ok) return end({ ok: true, name: j.name }); } catch {} setTimeout(() => end({ error: LX_MSG.cancelled(), kind: 'info' }), 300); }, 700);
    card.querySelector('.sgn-back').addEventListener('click', () => end({ error: LX_MSG.cancelled(), kind: 'info' }));
  }),
};
{
  const e = LX_C.e && LX_MSG[LX_C.e] ? LX_C.e : ''; if (location.search) history.replaceState(null, '', location.pathname);
  lxLogin(document.querySelector('#sgn-main'), LX_LIVE, () => location.reload(), e ? { error: LX_MSG[e](), kind: e === 'signed_out' ? 'info' : 'error' } : null);
}
