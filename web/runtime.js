// Connects the tracker page to this server. The tracker was built for claude.ai, where window.claude gives it the
// Microsoft 365 connector and Claude. Here the same calls go to this server instead:
//   use('mcp')    -> /api/m365/<tool>  (OneDrive through Microsoft Graph, with the signed-in person's own access)
//   use('sample') -> /api/agent        (Ask Agent through Claude, when the server has an API key)
// When either is unavailable, the tracker falls back as it does on claude.ai: saved snapshot, offline Ask Agent.
(() => {
  const U = window.__NME_USER__ || {}, B = window.__NME_BASE__ || ''; // B: the path the page lives under inside the lab dashboard
  const m365 = U.m365 || { ok: false, why: '' };
  window.__NME_LOCAL__ = {
    why: m365.why || 'Live OneDrive reading isn’t available here, so the tracker shows the saved snapshot.',
    msg: {
      needs_reauth: 'Your Microsoft sign-in for OneDrive has expired. Sign out and sign in with Microsoft again; the saved snapshot stays loaded meanwhile.',
      server_not_connected: m365.why,
      signed_out: 'Your session on this server has ended. Sign in again to fetch from OneDrive.',
      server_unavailable: 'Microsoft (or the tracker server) didn’t answer. Try again in a moment.',
    },
  };

  async function post(path, body) {
    let r;
    try { r = await fetch(B + path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
    catch { throw { code: 'server_unavailable', message: 'The tracker server didn’t answer' }; }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { setTimeout(() => { if (U.lab && U.own && j.code === 'signed_out') location.replace(`${B}/?e=expired`); else if (U.lab) (window.top || window).location.reload(); else location.href = `/login?e=expired&next=${encodeURIComponent(location.pathname)}`; }, 2500); throw { code: 'signed_out', message: j.error || '' }; }
    if (!r.ok) throw { code: j.code || 'tool_error', message: j.error || '' };
    return j;
  }

  const cache = new Map();
  const mcp = {
    async callTool(server, tool, args, opts = {}) {
      const key = `${tool} ${JSON.stringify(args)}`, c = opts.cache || {}, hit = cache.get(key);
      if (hit && !c.refresh && Date.now() - hit.at < (c.staleTime || 0)) return hit.res;
      const j = await post(`/api/m365/${encodeURIComponent(tool)}`, { args });
      const res = { content: [{ type: 'text', text: j.text || '' }], cache: { storedAt: j.at || Date.now() } };
      cache.set(key, { at: Date.now(), res });
      return res;
    },
    watchTool(server, tool, args, cb, opts = {}) {
      let stopped = false;
      const run = (refresh) => mcp.callTool(server, tool, args, { cache: { ...(opts.cache || {}), refresh } })
        .then((result) => { if (!stopped) cb({ type: 'data', result }); }, (error) => { if (!stopped) cb({ type: 'error', error: { code: error.code || 'tool_error', message: error.message || '' } }); });
      run(false);
      const t = setInterval(() => run(true), 5 * 60e3); // keep the GRN log fresh while the page is open
      return () => { stopped = true; clearInterval(t); };
    },
  };
  const sample = async (input, opts = {}) => {
    const j = await post('/api/agent', { messages: input });
    if (opts.onText) opts.onText({ text: j.text });
    return { text: j.text };
  };

  // Shared storage, in the shape the tracker uses on claude.ai (collection / doc). patch sends only the fields that changed;
  // the server lays them over whatever colleagues have saved by then, and keeps who changed what.
  const db = U.store ? (() => {
    const subs = {}, timers = {}, held = {};
    const snap = (docs) => ({ metadata: { fromCache: false }, docs: Object.entries(docs || {}).map(([id, v]) => ({ id, data: () => v })) });
    const poll = (col, all) => post('/api/store', { op: 'list', col, rev: all || !held[col] ? '' : held[col] }).then((j) => { if (j.same) return; held[col] = j.rev; (subs[col] || []).forEach((s) => s.cb(snap(j.docs))); }, (e) => (subs[col] || []).forEach((s) => s.err && s.err(e)));
    return {
      collection: (col) => ({
        onSnapshot(cb, err) {
          const s = { cb, err }; (subs[col] ||= []).push(s); poll(col, true);
          if (!timers[col]) timers[col] = setInterval(() => { if (!document.hidden) poll(col); }, 10e3); // see colleagues' changes while the page is open
          return () => { subs[col] = subs[col].filter((x) => x !== s); };
        },
      }),
      refresh: (col) => poll(col, true),
      rights: () => post('/api/store', { op: 'rights', col: 'approvers' }),
      doc: (path) => {
        const [col, id] = String(path).split('/');
        return {
          set: (data) => post('/api/store', { op: 'set', col, id, data }).then(() => { poll(col); }),
          patch: (ops) => post('/api/store', { op: 'patch', col, id, ops }),
          history: () => post('/api/store', { op: 'history', col, id }).then((j) => j.log || []),
          delete: () => post('/api/store', { op: 'del', col, id }).then(() => { poll(col); }),
        };
      },
    };
  })() : null;

  // Gate documents (PDF, images, CSV, text) uploaded to this server, in the shape of claude.ai's assets.
  const assets = U.store ? {
    async upload(blob) {
      let r;
      try { r = await fetch(`${B}/api/files?name=${encodeURIComponent(blob.name || 'document')}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': blob.type || 'application/octet-stream' }, body: blob }); }
      catch { throw { code: 'server_unavailable', message: 'The tracker server didn’t answer. Try again in a moment.' }; }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw { code: j.code || 'tool_error', message: j.error || 'The upload failed.' };
      return j;
    },
    async delete(id) { await post('/api/files/del', { id }); },
  } : null;

  window.claude = {
    use: async (what) => {
      if (what === 'db' && db) return db;
      if (what === 'assets' && assets) return assets;
      if (what === 'mcp' && m365.ok) return mcp;
      if (what === 'sample' && U.agent) return sample;
      throw { code: 'not_granted' };
    },
  };
})();
