// Light and dark for the lab edition, used by the section and by its sign-in page. Runs first in <body>.
(() => {
  const root = document.documentElement, SHELL = document.body.classList.contains('lab-shell');
  const KEY = 'nmeLab.theme.v1', q = new URLSearchParams(location.search).get('theme');
  const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  // Light or dark. The switch is the lab's own (half-moon, top right) and the choice is remembered in this browser. The
  // theme is pinned on the page itself, so a host that sets data-theme or color-scheme can't change it behind the switch.
  const setTheme = (t, keep) => {
    const v = t === 'light' ? 'light' : 'dark'; root.dataset.labTheme = v;
    document.querySelectorAll('.lx-theme').forEach((b) => { const to = v === 'dark' ? 'light' : 'dark'; b.title = `Switch to the ${to} theme`; b.setAttribute('aria-label', b.title); });
    if (keep) try { localStorage.setItem(KEY, v); } catch {}
  };
  const flip = () => setTheme(root.dataset.labTheme === 'dark' ? 'light' : 'dark', true);
  setTheme(q || saved || 'dark'); window.__LX_THEME__ = { flip, paint: () => setTheme(root.dataset.labTheme) };
  // Inside the lab the lab's switch rules: the section reads the page around its frame and changes with it. The lab can also
  // say so itself: frame.contentWindow.postMessage({ nme: 'theme', value: 'light' }, location.origin). Where neither works
  // (the section opened on its own), the section shows its own switch.
  const around = () => {   // 'light', 'dark' or '' when the page around can't be read
    try {
      const f = window.frameElement; if (!f) return ''; const w = f.ownerDocument.defaultView;
      for (let e = f.parentElement; e; e = e.parentElement) { const m = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[, /]+([\d.]+))?/.exec(w.getComputedStyle(e).backgroundColor); if (m && (m[4] === undefined || +m[4] > 0.5)) return 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3] < 128 ? 'dark' : 'light'; }
      const n = [f.ownerDocument.documentElement, f.ownerDocument.body].map((e) => `${e.className} ${e.dataset.theme || ''}`).join(' '); return /dark/i.test(n) ? 'dark' : /light/i.test(n) ? 'light' : '';
    } catch { return ''; }
  };
  if (!SHELL) {
    const follow = () => { const t = around(); if (t && t !== root.dataset.labTheme) setTheme(t); return t; };
    if (q ? false : follow()) { const d = window.frameElement.ownerDocument, again = () => { follow(); setTimeout(follow, 120); setTimeout(follow, 450); }; const ob = new MutationObserver(again); [d.documentElement, d.body].forEach((e) => ob.observe(e, { attributes: true })); }
    else document.body.classList.add('lx-own');
  }
  addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.nme === 'theme') { document.body.classList.remove('lx-own'); setTheme(e.data.value); } });
})();
