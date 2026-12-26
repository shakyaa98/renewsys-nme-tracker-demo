// ===================== Saving field by field =====================
// Used by the page (inlined before ctm.js) and by the server (server/merge.mjs), so both merge in the same way.
// The page sends only what changed, as a list of operations; the server applies them to whatever it holds by then. Two people
// working on the same document therefore keep each other's entries, unless both changed the very same field.
//   { p: path, v: value, w: value seen before }   set (b: 1 when the value seen before was too long to send)       { p: path, x: 1, w }   remove      { p: path, a: item }   add to a list
// A path is a list of steps: a name, a number (place in a fixed list), or '#id' (an entry of a list whose entries carry an id).
const MERGE = (() => {
  const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const none = (x) => x === undefined || x === null || x === '' || x === false || (Array.isArray(x) && x.every(none)) || (obj(x) && Object.values(x).every(none));
  const same = (a, b) => (none(a) && none(b)) || JSON.stringify(a) === JSON.stringify(b);
  const kof = (x) => (obj(x) ? String(x.id || x.url || '') : '');
  const keyed = (a) => a.length > 0 && a.every((x) => kof(x)) && new Set(a.map(kof)).size === a.length;
  const plain = (a) => a.every((x) => x === null || typeof x !== 'object');
  const leaves = (x) => (obj(x) ? Object.values(x).reduce((a, v) => a + leaves(v), 0) : 1);
  const BAD = new Set(['__proto__', 'constructor', 'prototype']), META = /^(at|by|edited|editedBy)$/;
  const isMeta = (p) => p.length === 1 && META.test(String(p[0]));
  const at = (d, s) => (d == null ? undefined : typeof s === 'string' && s[0] === '#' ? (Array.isArray(d) ? d.find((x) => kof(x) === s.slice(1)) : undefined) : d[s]);
  const get = (d, p) => p.reduce(at, d);
  function diff(a, b, p = [], out = []) {
    if (same(a, b)) return out;
    const put = () => { out.push({ p, v: b, ...(none(a) ? {} : leaves(a) > 60 ? { b: 1 } : { w: a }) }); return out; };
    if (obj(b) && (obj(a) || (none(a) && (!p.length || leaves(b) <= 60)))) {
      for (const k of Object.keys(b)) diff(a ? a[k] : undefined, b[k], [...p, k], out);
      for (const k of Object.keys(a || {})) if (!(k in b) && !none(a[k])) out.push({ p: [...p, k], x: 1, w: a[k] });
      return out;
    }
    if (Array.isArray(b) && p.length && (Array.isArray(a) || none(a))) {
      const A = Array.isArray(a) ? a : [];
      if ((keyed(b) || !b.length) && (keyed(A) || !A.length) && (b.length || A.length)) {
        for (const x of A) if (!b.some((y) => kof(y) === kof(x))) out.push({ p: [...p, `#${kof(x)}`], x: 1, w: x });
        for (const y of b) { const x = A.find((z) => kof(z) === kof(y)); if (x) diff(x, y, [...p, `#${kof(y)}`], out); else out.push({ p, a: y }); }
        return out;
      }
      if (plain(b) && plain(A) && b.length <= 40 && (A.length === b.length || !A.length)) { b.forEach((v, i) => diff(A[i], v, [...p, i], out)); return out; }
      if (b.length > A.length && A.length && A.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i]))) { b.slice(A.length).forEach((y) => out.push({ p, a: y })); return out; }
    }
    return put();
  }
  // Lays a part of a document over it: names inside objects are kept, everything else is replaced.
  function merge(a, b) {
    if (!obj(b)) return b;
    const r = Array.isArray(a) ? a.slice() : obj(a) ? { ...a } : {}; for (const k of Object.keys(b)) r[k] = merge(r[k], b[k]); return r;
  }
  // Returns the new document, what really changed, and where someone else's newer entry was replaced.
  function apply(doc, ops) {
    const d = doc === undefined ? {} : JSON.parse(JSON.stringify(doc)), done = [], clash = [];
    for (const o of ops) {
      if (o.p.some((s) => BAD.has(String(s)))) continue;
      let c = d; const last = o.p[o.p.length - 1];
      for (let i = 0; i < (o.a !== undefined ? o.p.length : o.p.length - 1); i++) {
        const s = o.p[i], n = o.p[i + 1], end = n === undefined; let x = at(c, s);
        if (x === undefined || x === null || typeof x !== 'object') {
          if (o.x || (typeof s === 'string' && s[0] === '#')) { c = null; break; }   // the entry is gone: nothing to change in it
          x = end || typeof n === 'number' || (typeof n === 'string' && n[0] === '#') ? [] : {}; c[s] = x;
        }
        c = x;
      }
      if (!c) continue;
      if (o.a !== undefined) { if (!Array.isArray(c)) continue; const i = kof(o.a) ? c.findIndex((x) => kof(x) === kof(o.a)) : -1; if (i >= 0) { if (same(c[i], o.a)) continue; done.push({ p: [...o.p, `#${kof(o.a)}`], f: c[i], t: o.a }); c[i] = o.a; } else { c.push(o.a); done.push({ p: o.p, a: 1, t: o.a }); } continue; }
      const was = at(c, last), to = o.x ? undefined : o.v; if (same(was, to)) continue;
      if (!isMeta(o.p) && !o.b && !same(was, o.w) && !none(was)) clash.push({ p: o.p, now: was, v: to === undefined ? null : to });
      if (typeof last === 'string' && last[0] === '#') { const i = Array.isArray(c) ? c.findIndex((x) => kof(x) === last.slice(1)) : -1; if (i < 0) continue; if (o.x) c.splice(i, 1); else c[i] = to; }
      else if (o.x && !Array.isArray(c)) delete c[last]; else c[last] = o.x ? null : to;
      if (!isMeta(o.p)) done.push({ p: o.p, ...(none(was) ? {} : { f: was }), ...(to === undefined ? {} : { t: to }) });
    }
    return { doc: d, done, clash };
  }
  const okOps = (ops) => Array.isArray(ops) && ops.length > 0 && ops.length <= 800 && ops.every((o) => o && Array.isArray(o.p) && o.p.length > 0 && o.p.length <= 8 && o.p.every((s) => (typeof s === 'number' ? Number.isInteger(s) && s >= 0 && s < 1000 : typeof s === 'string' && s.length > 0 && s.length <= 700 && !BAD.has(s))) && (o.x === 1 || 'v' in o || 'a' in o));
  return { diff, merge, apply, get, none, same, okOps, isMeta, kof };
})();
