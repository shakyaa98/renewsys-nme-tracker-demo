// ===================== The CTM workbook as the engine =====================
// Reads a CTM_Fundamentals_Model.xlsx and runs its own formulas: every cell the CTM and the module power depend on is taken
// from the file (inputs, spectral table, formulas) and calculated here as Excel would. Nothing is guessed: a function this
// file doesn't know, a missing row or a result that differs from the one Excel saved stops the upload with the cell's name.
// The built-in engine (src/ctm-model.js) is the same workbook ported by hand; test/engine.mjs holds the two together.
const BOOK = (() => {
  const stop = (m) => { throw new Error(m); };
  class XErr extends Error {}                       // an Excel error value (#DIV/0! and so on); IFERROR catches it
  const err = (e) => { throw new XErr(e); };
  const colN = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), colS = (n) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - 1 - r) / 26; } return s; };
  const trimT = (x) => String(x ?? '').replace(/\s+/g, ' ').trim();

  // ---------- reading a formula ----------
  const TOK = [['s', /"(?:[^"]|"")*"/y], ['e', /#(?:N\/A|[A-Z0-9/]+[!?])/y], ['n', /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y],
    ['r', /(?:(?:'((?:[^']|'')+)'|([A-Za-z_][\w.]*))!)?(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![\w(.])/y], ['w', /[A-Za-z_\\][\w.]*/y], ['o', /<=|>=|<>|[-+*/^&=<>%(),:]/y]];
  function tokens(f) {
    const out = []; let i = 0;
    next: while (i < f.length) {
      if (/\s/.test(f[i])) { i++; continue; }
      for (const [t, re] of TOK) { re.lastIndex = i; const m = re.exec(f); if (!m) continue; i = re.lastIndex; out.push(t === 'r' ? { t, sh: m[1] ? m[1].replace(/''/g, "'") : m[2] || '', ca: m[3], c: m[4], ra: m[5], r: +m[6], x: m[0] } : { t, x: m[0] }); continue next; }
      stop(f[i] === '[' ? 'refers to another file' : `has “${f[i]}”, which can’t be read`);
    }
    return out;
  }
  // A formula copied down by Excel ("shared") is stored once; the others are that one, moved.
  const move = (f, dc, dr) => { let i = 0, out = ''; const T = tokens(f); T.forEach((t) => { const at = f.indexOf(t.x, i); out += f.slice(i, at); i = at + t.x.length; out += t.t === 'r' ? `${t.x.slice(0, t.x.length - `${t.ca}${t.c}${t.ra}${t.r}`.length)}${t.ca}${t.ca ? t.c : colS(colN(t.c) + dc)}${t.ra}${t.ra ? t.r : t.r + dr}` : t.x; }); return out + f.slice(i); };
  function parse(f, sheet, names = {}, depth = 0) {   // the order of Excel: %, minus sign, ^, * /, + -, &, comparisons
    const T = tokens(f); let i = 0; const pk = () => (T[i] ? T[i].x : ''), op = (...l) => T[i] && T[i].t === 'o' && l.includes(T[i].x), eat = (x) => (op(x) ? T[i++] : stop(`has “${pk() || 'nothing'}” where “${x}” is expected`));
    const chain = (sub, ops) => () => { let a = sub(); while (op(...ops)) { const o = T[i++].x; a = { k: 'b', o, a, b: sub() }; } return a; };
    const prim = () => {
      const t = T[i++]; if (!t) return stop('ends too early');
      if (t.t === 'n') return { k: 'v', v: +t.x }; if (t.t === 's') return { k: 'v', v: t.x.slice(1, -1).replace(/""/g, '"') }; if (t.t === 'e') return { k: 'e', v: t.x };
      if (t.t === 'r') { const sh = t.sh || sheet, a = { k: 'r', sh, c: colN(t.c), r: t.r }; if (op(':')) { i++; const u = T[i++]; if (!u || u.t !== 'r') stop('has a range that can’t be read'); const c = colN(u.c); return { k: 'g', sh, c1: Math.min(a.c, c), c2: Math.max(a.c, c), r1: Math.min(a.r, u.r), r2: Math.max(a.r, u.r) }; } return a; }
      if (t.t === 'w') {
        const n = t.x.toUpperCase().replace(/^_XLFN\.(_XLWS\.)?/, '');
        if (op('(')) { i++; const a = []; if (!op(')')) for (;;) { a.push(op(',', ')') ? { k: 'v', v: null } : cmp()); if (op(',')) { i++; continue; } break; } eat(')'); return { k: 'f', n, a }; }
        if (n === 'TRUE' || n === 'FALSE') return { k: 'v', v: n === 'TRUE' };
        const d = names[t.x.toLowerCase()]; if (d && depth < 8) return parse(d, sheet, names, depth + 1); return stop(`uses the name “${t.x}”, which the file doesn’t explain`);
      }
      if (t.x === '(') { const a = cmp(); eat(')'); return a; } return stop(`has “${t.x}” in a place where it can’t be read`);
    };
    const post = () => { let a = prim(); while (op('%')) { i++; a = { k: 'b', o: '/', a, b: { k: 'v', v: 100 } }; } return a; }, un = () => (op('-', '+') ? (T[i++].x === '-' ? { k: 'm', a: un() } : un()) : post());
    const cmp = chain(chain(chain(chain(chain(un, ['^']), ['*', '/']), ['+', '-']), ['&']), ['=', '<>', '<', '>', '<=', '>=']), a = cmp(); if (i < T.length) stop(`has “${pk()}” in a place where it can’t be read`); return a;
  }
  const walk = (n, fn) => { fn(n); if (n.a && !Array.isArray(n.a)) walk(n.a, fn); if (n.b) walk(n.b, fn); if (Array.isArray(n.a)) n.a.forEach((x) => walk(x, fn)); };
  const key = (sh, c, r) => `${sh}!${colS(c)}${r}`, cellsOf = (g) => { const l = []; for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) l.push(key(g.sh, c, r)); return l; };
  function refs(ast) { const s = new Set(); walk(ast, (n) => { if (n.k === 'r') s.add(key(n.sh, n.c, n.r)); else if (n.k === 'g') { if ((n.r2 - n.r1 + 1) * (n.c2 - n.c1 + 1) > 20000) stop('uses a range that is too large'); cellsOf(n).forEach((k) => s.add(k)); } }); return s; }

  // ---------- calculating ----------
  const M = (r, c, v) => ({ M: 1, r, c, v }), isM = (x) => !!x && x.M === 1;
  const num = (x) => { if (isM(x)) x = x.v.length === 1 ? x.v[0] : err('#VALUE!'); if (x === null || x === undefined) return 0; if (typeof x === 'number') return x; if (typeof x === 'boolean') return +x; const n = x.trim() === '' ? NaN : +x; return Number.isNaN(n) ? err('#VALUE!') : n; };
  const fin = (x) => (Number.isFinite(x) ? x : err('#NUM!')), str = (x) => (x === null || x === undefined ? '' : x === true ? 'TRUE' : x === false ? 'FALSE' : String(x)), bool = (x) => (typeof x === 'boolean' ? x : typeof x === 'string' ? (/^true$/i.test(x) ? true : /^false$/i.test(x) ? false : err('#VALUE!')) : num(x) !== 0);
  const rank = (x) => (typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2);
  const cmpV = (a, b) => { if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0; if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0; if (rank(a) !== rank(b)) return rank(a) - rank(b); if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); } return a < b ? -1 : a > b ? 1 : 0; };
  const OPS = { '+': (a, b) => num(a) + num(b), '-': (a, b) => num(a) - num(b), '*': (a, b) => num(a) * num(b), '/': (a, b) => { const d = num(b), n = num(a); return d === 0 ? err('#DIV/0!') : n / d; }, '^': (a, b) => fin(num(a) ** num(b)), '&': (a, b) => str(a) + str(b), '=': (a, b) => cmpV(a, b) === 0, '<>': (a, b) => cmpV(a, b) !== 0, '<': (a, b) => cmpV(a, b) < 0, '>': (a, b) => cmpV(a, b) > 0, '<=': (a, b) => cmpV(a, b) <= 0, '>=': (a, b) => cmpV(a, b) >= 0 };
  const at = (x, i, j) => (isM(x) ? x.v[(x.r === 1 ? 0 : i) * x.c + (x.c === 1 ? 0 : j)] : x);
  const each = (fn, ...xs) => { const l = xs.filter(isM); if (!l.length) return fn(...xs); const r = Math.max(...l.map((m) => m.r)), c = Math.max(...l.map((m) => m.c)), v = []; if (l.some((m) => (m.r !== 1 && m.r !== r) || (m.c !== 1 && m.c !== c))) err('#N/A'); for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) v.push(fn(...xs.map((x) => at(x, i, j)))); return M(r, c, v); };
  const nums = (a) => a.flatMap((x) => (isM(x) ? x.v.filter((v) => typeof v === 'number') : x === null ? [0] : [num(x)])), sum = (l) => l.reduce((a, b) => a + b, 0), vec = (x) => (isM(x) ? x.v : [x]);
  const rnd = (x, d, how) => { const p = 10 ** Math.abs(d), y = Math.abs(x), z = +(d >= 0 ? y * p : y / p).toPrecision(15), q = how(z); return (Math.sign(x) || 1) * (d >= 0 ? +(q / p).toPrecision(15) : q * p); };
  const hit = (c) => { if (typeof c !== 'string') return (v) => v !== null && cmpV(v, c) === 0; const m = /^(<=|>=|<>|=|<|>)?(.*)$/s.exec(c), o = m[1] || '=', n = m[2].trim() !== '' && !Number.isNaN(+m[2]) ? +m[2] : null; if (n !== null) return (v) => (typeof v === 'number' ? OPS[o](v, n) : o === '<>'); const re = new RegExp(`^${m[2].replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i'); return (v) => (o === '<>' ? !re.test(str(v)) : re.test(str(v))); };
  const find = (v, l, type) => { if (type === 0) { const i = l.findIndex((x) => x !== null && rank(x) === rank(v) && (typeof v === 'string' ? hit(v)(x) : cmpV(x, v) === 0)); return i < 0 ? err('#N/A') : i; } let best = -1; l.forEach((x, i) => { if (x !== null && rank(x) === rank(v) && (type > 0 ? cmpV(x, v) <= 0 : cmpV(x, v) >= 0)) best = i; }); return best < 0 ? err('#N/A') : best; };
  const xy = (a, b) => { const p = vec(a).map((v, i) => [v, vec(b)[i]]).filter(([u, v]) => typeof u === 'number' && typeof v === 'number'), n = p.length, my = sum(p.map((q) => q[0])) / n, mx = sum(p.map((q) => q[1])) / n, sxx = sum(p.map((q) => (q[1] - mx) ** 2)); if (!n || !sxx) err('#DIV/0!'); const s = sum(p.map((q) => (q[1] - mx) * (q[0] - my))) / sxx; return { s, i: my - s * mx }; };
  const m1 = (f) => ([x]) => each((v) => fin(f(num(v))), x), m2 = (f, d) => ([x, y = d]) => each((a, b) => fin(f(num(a), num(b))), x, y);
  const log = (f) => (x) => (x > 0 ? f(x) : err('#NUM!'));
  const FN = {
    SUM: (a) => sum(nums(a)), PRODUCT: (a) => { const l = nums(a); return l.length ? l.reduce((x, y) => x * y, 1) : 0; }, MIN: (a) => { const l = nums(a); return l.length ? Math.min(...l) : 0; }, MAX: (a) => { const l = nums(a); return l.length ? Math.max(...l) : 0; }, AVERAGE: (a) => { const l = nums(a); return l.length ? sum(l) / l.length : err('#DIV/0!'); }, COUNT: (a) => nums(a).length, COUNTA: (a) => a.flatMap(vec).filter((v) => v !== null).length, SUMSQ: (a) => sum(nums(a).map((x) => x * x)),
    SUMPRODUCT: (a) => { const r = isM(a[0]) ? a[0].r : 1, c = isM(a[0]) ? a[0].c : 1; let t = 0; a.forEach((x) => { if ((isM(x) ? x.r : 1) !== r || (isM(x) ? x.c : 1) !== c) err('#VALUE!'); }); for (let i = 0; i < r * c; i++) t += a.reduce((p, x) => { const v = isM(x) ? x.v[i] : x; return p * (typeof v === 'number' ? v : 0); }, 1); return t; },
    ABS: m1(Math.abs), SQRT: m1((x) => (x < 0 ? err('#NUM!') : Math.sqrt(x))), EXP: m1(Math.exp), LN: m1(log(Math.log)), LOG10: m1(log(Math.log10)), LOG: m2((x, b) => (x > 0 && b > 0 ? (b === 10 ? Math.log10(x) : Math.log(x) / Math.log(b)) : err('#NUM!')), 10), POWER: m2((a, b) => a ** b), PI: () => Math.PI, SIGN: m1(Math.sign),
    SIN: m1(Math.sin), COS: m1(Math.cos), TAN: m1(Math.tan), ASIN: m1(Math.asin), ACOS: m1(Math.acos), ATAN: m1(Math.atan), ATAN2: m2((x, y) => Math.atan2(y, x)), SINH: m1(Math.sinh), COSH: m1(Math.cosh), TANH: m1(Math.tanh), DEGREES: m1((x) => (x * 180) / Math.PI), RADIANS: m1((x) => (x * Math.PI) / 180),
    ROUND: m2((x, d) => rnd(x, Math.trunc(d), (z) => Math.floor(z + 0.5)), 0), ROUNDUP: m2((x, d) => rnd(x, Math.trunc(d), Math.ceil), 0), ROUNDDOWN: m2((x, d) => rnd(x, Math.trunc(d), Math.floor), 0), TRUNC: m2((x, d) => rnd(x, Math.trunc(d), Math.floor), 0), INT: m1(Math.floor), MOD: m2((a, b) => (b === 0 ? err('#DIV/0!') : a - b * Math.floor(a / b))),
    AND: (a) => a.flatMap(vec).filter((v) => v !== null).every(bool), OR: (a) => a.flatMap(vec).filter((v) => v !== null).some(bool), NOT: ([x]) => each((v) => !bool(v), x), TRUE: () => true, FALSE: () => false, NA: () => err('#N/A'), N: ([x]) => (typeof x === 'number' || typeof x === 'boolean' ? +x : 0), ISNUMBER: ([x]) => each((v) => typeof v === 'number', x), ISBLANK: ([x]) => each((v) => v === null, x), ISTEXT: ([x]) => each((v) => typeof v === 'string', x), LEN: ([x]) => str(x).length, TRIM: ([x]) => trimT(str(x)), UPPER: ([x]) => str(x).toUpperCase(), LOWER: ([x]) => str(x).toLowerCase(), EXACT: ([a, b]) => str(a) === str(b), CONCATENATE: (a) => a.map(str).join(''), CONCAT: (a) => a.flatMap(vec).map(str).join(''),
    INDEX: ([m, r = 1, c]) => { if (!isM(m)) return m; let i = num(r), j = c === undefined ? 0 : num(c); if (c === undefined && m.r === 1) { j = i; i = 1; } if (!j && m.c === 1) j = 1; if (!i && m.r === 1) i = 1; if (!i || !j) return i ? M(1, m.c, m.v.slice((i - 1) * m.c, i * m.c)) : j ? M(m.r, 1, m.v.filter((_, x) => x % m.c === j - 1)) : m; return i > m.r || j > m.c || i < 0 || j < 0 ? err('#REF!') : m.v[(i - 1) * m.c + j - 1]; },
    MATCH: ([v, m, t = 1]) => find(v, vec(m), num(t)) + 1, VLOOKUP: ([v, m, c, near = true]) => { const l = Array.from({ length: m.r }, (_, i) => m.v[i * m.c]); return m.v[find(v, l, bool(near) ? 1 : 0) * m.c + num(c) - 1] ?? null; }, HLOOKUP: ([v, m, r, near = true]) => m.v[(num(r) - 1) * m.c + find(v, m.v.slice(0, m.c), bool(near) ? 1 : 0)] ?? null, LOOKUP: ([v, a, b = a]) => vec(b)[find(v, vec(a), 1)],
    XLOOKUP: ([v, a, b, no]) => { let i; try { i = find(v, vec(a), 0); } catch (e) { if (no === undefined || no === null) throw e; return no; } return vec(b)[i]; }, SUMIF: ([m, c, s = m]) => { const h = hit(c), v = vec(s); return vec(m).reduce((t, x, i) => t + (h(x) && typeof v[i] === 'number' ? v[i] : 0), 0); }, SUMIFS: ([s, ...r]) => vec(s).reduce((t, x, i) => { for (let k = 0; k < r.length; k += 2) if (!hit(r[k + 1])(vec(r[k])[i])) return t; return t + (typeof x === 'number' ? x : 0); }, 0),
    SLOPE: ([y, x]) => xy(y, x).s, INTERCEPT: ([y, x]) => xy(y, x).i, FORECAST: ([v, y, x]) => { const q = xy(y, x); return q.i + q.s * num(v); }, 'FORECAST.LINEAR': (a) => FN.FORECAST(a),
  };
  const LAZY = { IF: 1, IFERROR: 1, IFNA: 1, CHOOSE: 1 };
  function code(n, idx) {   // a formula as a function of V, the reader of cells
    const s = (x) => code(x, idx);
    if (n.k === 'v') return () => n.v; if (n.k === 'e') return () => err(n.v);
    if (n.k === 'r') { const i = idx(key(n.sh, n.c, n.r)); return (V) => V(i); }
    if (n.k === 'g') { const l = cellsOf(n).map(idx), r = n.r2 - n.r1 + 1, c = n.c2 - n.c1 + 1; return (V) => M(r, c, l.map(V)); }
    if (n.k === 'm') { const a = s(n.a); return (V) => each((x) => -num(x), a(V)); }
    if (n.k === 'b') { const a = s(n.a), b = s(n.b), f = OPS[n.o]; return (V) => { const x = a(V), y = b(V); return isM(x) || isM(y) ? each(f, x, y) : f(x, y); }; }
    const a = n.a.map(s);
    if (n.n === 'IF') return (V) => { const c = a[0](V), no = () => (a[2] ? a[2](V) : false); return isM(c) ? each((q, x, y) => (bool(q) ? x : y), c, a[1](V), no()) : bool(c) ? a[1](V) : no(); };
    if (n.n === 'IFERROR' || n.n === 'IFNA') return (V) => { try { return a[0](V); } catch (e) { if (!(e instanceof XErr) || (n.n === 'IFNA' && e.message !== '#N/A')) throw e; return a[1] ? a[1](V) : 0; } };
    if (n.n === 'CHOOSE') return (V) => { const i = Math.trunc(num(a[0](V))); return i >= 1 && i < a.length ? a[i](V) : err('#VALUE!'); };
    const f = FN[n.n]; return (V) => f(a.map((x) => x(V)));
  }

  // ---------- the file ----------
  async function sheets(z) {   // z: { text(name) } of the unzipped file. A sheet is read when something asks for it.
    const wb = await z.text('xl/workbook.xml'); if (!wb) stop('This is not an .xlsx workbook.');
    const rel = {}; for (const m of ((await z.text('xl/_rels/workbook.xml.rels')) || '').matchAll(/<Relationship\b([^>]*)\/?>/g)) { const a = xAttrs(m[1]); rel[a.Id] = a.Target.startsWith('/') ? a.Target.slice(1) : `xl/${a.Target.replace(/^\.\//, '')}`; }
    const names = [], path = {}, defs = {}, got = {}, str0 = []; for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) { const a = xAttrs(m[1]); names.push(a.name); path[a.name] = rel[a['r:id']]; }
    for (const m of wb.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)) { const a = xAttrs(m[1]); if (a.localSheetId === undefined && !/^_xlnm/.test(a.name || '')) defs[String(a.name).toLowerCase()] = xDec(m[2]); }
    const ss = await z.text('xl/sharedStrings.xml'); if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) str0.push(m[1] ? xRuns(m[1]) : '');
    const load = async (name) => {
      if (got[name]) return got[name]; const xml = path[name] && (await z.text(path[name])); if (!xml) return stop(`The sheet “${name}” can’t be read.`);
      const cells = new Map(), shared = {}, kids = []; let rn = 0;
      for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        const ra = xAttrs(rm[1]); rn = ra.r ? +ra.r : rn + 1; let cn = 0;
        for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ca = xAttrs(cm[1]), p = /^([A-Z]+)(\d+)$/.exec(ca.r || ''); cn = p ? colN(p[1]) : cn + 1; const body = cm[2] || '', v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body), fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(body), o = { v: null };
          if (ca.t === 'inlineStr') o.v = xRuns(body); else if (v && (v[1] !== '' || ca.t === 'str')) o.v = ca.t === 's' ? str0[+v[1]] ?? '' : ca.t === 'b' ? v[1] === '1' : ca.t === 'e' ? { e: xDec(v[1]) } : ca.t === 'str' ? xDec(v[1]) : +xDec(v[1]);
          if (fm) { const fa = xAttrs(fm[1]), t = xDec(fm[2] || ''), one = !fa.ref || !fa.ref.includes(':') || fa.ref.split(':')[0] === fa.ref.split(':')[1]; if (fa.t === 'shared') { if (t) { shared[fa.si] = { t, c: cn, r: rn }; o.f = t; } else kids.push([o, fa.si, cn, rn]); } else if (fa.t === 'dataTable' || (fa.t === 'array' && !one)) o.bad = 'is part of an array or data table'; else o.f = t; if (o.f === '') delete o.f; }
          if (o.v !== null || o.f || o.bad || fm) cells.set(`${colS(cn)}${rn}`, o);
        }
      }
      kids.forEach(([o, si, c, r]) => { const s = shared[si]; if (s) o.f = move(s.t, c - s.c, r - s.r); else o.bad = 'has a shared formula that can’t be found'; });
      return (got[name] = { name, cells, get: (c, r) => cells.get(`${c}${r}`) || null, rows: Math.max(0, ...[...cells.keys()].map((k) => +k.replace(/^[A-Z]+/, ''))) });
    };
    return { names, defs, load, sheet: (n) => names.find((x) => trimT(x).toLowerCase() === n.toLowerCase()) };
  }

  // What the dashboard sets from the product's BOM. A workbook without one of these rows can't serve the estimate.
  const NEED = ['W', 'L', 'cuts', 'eta', 'bin', 'cutloss', 'Nw', 'dw', 'cols', 'rows', 'par', 'ML', 'MW', 'Tcoa', 'tg', 'uv', 'eb', 'Rg', 'Rb', 'bwe', 'bwc', 'bt', 'Ac', 'Lc', 'mm'];
  // Everything the CTM depends on, out of the file. Returns { book, seen }: book is what is saved, seen what Excel had calculated.
  async function extract(z, file) {
    const X = await sheets(z), si = X.sheet('Inputs'), su = X.sheet('Summary'); if (!si || !su) stop(`The file has no sheet “${si ? 'Summary' : 'Inputs'}”. Its sheets are: ${X.names.join(', ')}.`);
    const I = await X.load(si), U = await X.load(su), txt = (S, c, r) => { const x = S.get(c, r); return x && typeof x.v === 'string' ? trimT(x.v) : ''; }, COLS = 'ABCDEFGHIJKL'.split('');
    let hr = 0, cs = 'B', cv = 'C', cu = 'D'; for (let r = 1; r <= Math.min(12, I.rows) && !hr; r++) { const f = (re) => COLS.find((c) => re.test(txt(I, c, r))); if (f(/^symbol$/i) && f(/^value$/i)) { hr = r; cs = f(/^symbol$/i); cv = f(/^value$/i); cu = f(/^units?$/i) || cu; } }
    const inputs = [], where = {}, fixedF = []; for (let r = hr + 1; r <= I.rows; r++) {
      const s = txt(I, cs, r); if (!/^[A-Za-z][\w]{0,23}$/.test(s)) continue; if (where[s]) stop(`The symbol “${s}” is in the Inputs sheet twice.`); const c = I.get(cv, r), v = c ? c.v : null; if (v && v.e) stop(`${si}!${cv}${r} (${s}) shows ${v.e}.`); if (c && c.f) fixedF.push(s);
      where[s] = `${si}!${cv}${r}`; inputs.push([s, v === '' ? null : v, txt(I, 'A', r), txt(I, cu, r)]);
    }
    const val = Object.fromEntries(inputs.map((x) => [x[0], x[1]])), miss = NEED.filter((k) => !(k in val)); if (miss.length) stop(`The Inputs sheet has no row with the symbol ${miss.map((k) => `“${k}”`).join(', ')}. The dashboard sets ${miss.length === 1 ? 'it' : 'them'} from the BOM.`);
    if (!/^(Pre|Post)-cut$/.test(val.bin)) stop(`${where.bin} has to be “Pre-cut” or “Post-cut”.`); const notN = inputs.find(([s, v]) => s !== 'bin' && (NEED.includes(s) ? typeof v !== 'number' : typeof v === 'string' && /^[\s\d.,-]+$/.test(v))); if (notN) stop(`${where[notN[0]]} (${notN[0]}) ${notN[1] === null ? 'is empty' : `holds “${notN[1]}”, which is text and not a number`}.`);
    // the Summary sheet: factors k…, the sum of cell power, the CTM and the module power
    let cm = 'C'; for (let r = 1; r <= Math.min(12, U.rows); r++) { const c = COLS.find((x) => /^multiplier$/i.test(txt(U, x, r))); if (c) { cm = c; break; } }
    const out = { k: [] }, L = (c, r) => `${su}!${c}${r}`, has = (c, r) => { const x = U.get(c, r); return !!x && (!!x.f || typeof x.v === 'number'); }; let sd = null, ctmF = '';
    for (let r = 1; r <= U.rows; r++) {
      const a = txt(U, 'A', r), b = txt(U, 'B', r), t = `${a} ${b}`;
      if (/^k ?\d+[a-z]?$/i.test(a) && has(cm, r)) { const id = a.toLowerCase().replace(' ', ''); if (out.k.some((x) => x[0] === id)) stop(`The Summary sheet has ${id} twice.`); out.k.push([id, b || id, L(cm, r)]); }
      else if (!out.cell && (/^cell$/i.test(a) || /sum of cell power/i.test(t))) { const c = COLS.slice(1).reverse().find((x) => has(x, r)); if (c) out.cell = L(c, r); }
      else if (!out.ctm && /CTM power ratio/i.test(t) && has(cm, r)) { out.ctm = L(cm, r); ctmF = (U.get(cm, r) || {}).f || ''; } else if (!out.pmod && /module power at STC/i.test(t) && has(cm, r)) out.pmod = L(cm, r); else if (!out.eff && /^\s*module efficiency/i.test(t.trim()) && has(cm, r)) out.eff = L(cm, r); else if (!out.ctmEff && /CTM efficiency ratio/i.test(t) && has(cm, r)) out.ctmEff = L(cm, r); else if (!out.rep && /reported CTM/i.test(t) && has(cm, r)) out.rep = L(cm, r);
      else if (sd === null && /^std\.? ?dev/i.test(b) && has(cm, r)) sd = U.get(cm, r).v;
    }
    const gone = [['cell', 'the sum of cell power (row “Cell”)'], ['ctm', '“CTM POWER RATIO”'], ['pmod', '“Module power at STC”']].filter(([k]) => !out[k]); if (gone.length || !out.k.length) stop(`The Summary sheet has no row for ${out.k.length ? gone.map((g) => g[1]).join(', ') : 'the factors k3, k4 and so on'}.`);
    // follow every formula down to the inputs and the constants
    const inp = new Set(Object.values(where)), f = {}, c = {}, l = {}, seen = {}, unknown = new Map(), todo = [out.cell, out.ctm, out.pmod, out.eff, out.ctmEff, out.rep, ...out.k.map((x) => x[2])].filter(Boolean), done = new Set();
    while (todo.length) {
      const k = todo.pop(); if (done.has(k)) continue; done.add(k); if (done.size > 6000) stop('The CTM depends on more than 6,000 cells of this file. That is too many to calculate here.'); const [, sh, col, row] = /^(.*)!([A-Z]+)(\d+)$/.exec(k), real = X.sheet(sh); if (!real) stop(`A formula refers to a sheet “${sh}”, which isn’t in the file.`);
      const S0 = await X.load(real), x = S0.get(col, row), a0 = S0.get('A', row), la = txt(S0, 'A', row) || (a0 && typeof a0.v === 'number' ? String(a0.v) : '') || (col === 'B' ? '' : txt(S0, 'B', row)); if (la && (col !== 'A' || typeof a0.v === 'number')) l[k] = la.slice(0, 120);   // the row's name: its text in column A (or B), or the wavelength
      if (inp.has(k)) continue; if (!x) { c[k] = null; continue; } if (x.bad) stop(`${k} ${x.bad}. The dashboard can’t calculate that; use an ordinary formula in each cell.`);
      if (x.f) { let ast; try { ast = parse(x.f, real, X.defs); refs(ast).forEach((q) => todo.push(q)); } catch (e) { stop(`The formula in ${k} ${e.message}.`); } walk(ast, (n) => { if (n.k === 'f' && !FN[n.n] && !LAZY[n.n]) unknown.set(n.n, k); }); f[k] = x.f; seen[k] = x.v; }
      else { if (x.v && x.v.e) stop(`${k} shows ${x.v.e}.`); c[k] = x.v; }
    }
    if (unknown.size) stop(`The dashboard can’t calculate ${[...unknown].map(([n, k]) => `${n} (in ${k})`).join(', ')}. Use other functions for ${unknown.size === 1 ? 'it' : 'them'}, or ask for ${unknown.size === 1 ? 'it' : 'them'} to be added.`);
    const names = {}; Object.values(f).forEach((x) => tokens(x).forEach((t) => { if (t.t === 'w' && X.defs[t.x.toLowerCase()]) names[t.x.toLowerCase()] = X.defs[t.x.toLowerCase()]; }));
    const head = {}; [...new Set([...Object.keys(f), ...Object.keys(c)].map((k) => k.replace(/\d+$/, '')))].forEach((p) => { const i = p.lastIndexOf('!'), S0 = X.sheet(p.slice(0, i)); head[p] = S0; }); for (const p of Object.keys(head)) { const S0 = await X.load(head[p]), col = p.slice(p.lastIndexOf('!') + 1); head[p] = ''; for (let r = 1; r <= 8 && !head[p]; r++) if (txt(S0, 'A', r) && txt(S0, 'B', r) && txt(S0, 'C', r)) head[p] = txt(S0, col, r).slice(0, 60); if (!head[p]) delete head[p]; }
    const used = new Set([...done].filter((k) => inp.has(k))), idle = inputs.map((x) => x[0]).filter((s) => !used.has(where[s]));
    return { book: { v: 1, file: String(file || 'workbook.xlsx').slice(0, 120), inputs, at: where, out, f, c, l, head, ...(Object.keys(names).length ? { names } : {}), ...(typeof sd === 'number' && sd > 0 && sd < 0.1 ? { sd } : {}) }, seen, note: { idle, fixedF, cells: Object.keys(f).length, ctmF } };
  }

  // ---------- the engine made from it ----------
  function make(book) {
    const ids = new Map(), F = [], C = [], who = [], idx = (k) => { if (!ids.has(k)) { ids.set(k, F.length); who.push(k); F.push(null); C.push(null); } return ids.get(k); };
    const inAt = book.inputs.map(([s]) => [s, idx(book.at[s])]); for (const [k, v] of Object.entries(book.c)) C[idx(k)] = v;
    for (const [k, t] of Object.entries(book.f)) { const i = idx(k); try { F[i] = code(parse(t, k.slice(0, k.lastIndexOf('!')), book.names || {}), idx); } catch (e) { throw new Error(`The formula in ${k} ${e.message}.`); } }
    const O = Object.fromEntries(['cell', 'ctm', 'pmod', 'eff', 'ctmEff', 'rep'].filter((k) => book.out[k]).map((k) => [k, idx(book.out[k])])), Kx = book.out.k.map(([id, , at]) => [id, idx(at)]), D = Object.fromEntries(book.inputs.map(([s, v]) => [s, v]));
    let val = [], st = []; const V = (i) => { if (st[i] === 2) return val[i]; if (st[i] === 1) throw new Error(`${who[i]} depends on itself.`); if (!F[i]) { st[i] = 2; return (val[i] = C[i]); } st[i] = 1; let v; try { v = F[i](V); } catch (e) { if (e instanceof XErr && !e.cell) e.cell = who[i]; st[i] = 0; throw e; } if (isM(v)) v = v.v.length === 1 ? v.v[0] : err('#VALUE!'); if (typeof v === 'number' && !Number.isFinite(v)) { const e = new XErr('#NUM!'); e.cell = who[i]; st[i] = 0; throw e; } st[i] = 2; return (val[i] = v); };
    const start = (p) => { val = new Array(F.length); st = new Array(F.length).fill(0); inAt.forEach(([s, i]) => { const v = p && p[s] !== undefined ? p[s] : D[s]; val[i] = v === '' ? null : v; st[i] = 2; }); }, n = (i) => num(V(i));
    // The CTM, the powers and every factor for these inputs. Throws with the cell's name when a formula gives an error.
    const run = (p) => { start(p); try { const k = {}; Kx.forEach(([id, i]) => { k[id] = n(i); }); const cell = n(O.cell), ctm = n(O.ctm), pmod = n(O.pmod), modA = num(p && p.ML !== undefined ? p.ML : D.ML) * num(p && p.MW !== undefined ? p.MW : D.MW), eff = 'eff' in O ? n(O.eff) : pmod / (modA / 1000); return { k, cell, ctm, pmod, eff, ctmEff: 'ctmEff' in O ? n(O.ctmEff) : eff / num(p && p.eta !== undefined ? p.eta : D.eta), rep: 'rep' in O ? n(O.rep) : ctm }; } catch (e) { throw new Error(e instanceof XErr ? `${e.cell || 'A formula'} gives ${e.message}` : e.message); } };
    return { book, D, run, all: () => { start(); const o = {}; for (const k of Object.keys(book.f)) { try { o[k] = V(ids.get(k)); } catch (e) { if (!(e instanceof XErr)) throw e; o[k] = { e: e.message }; } } return o; } };
  }

  // ---------- is it right? every formula against what Excel saved in the file ----------
  const near = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1e-3, Math.abs(a), Math.abs(b))) || ((a === null || a === '') && (b === null || b === '')) || (!!a && !!b && a.e !== undefined && a.e === b.e);
  function check(eng, seen) {
    const got = eng.all(), ks = Object.keys(got), none = ks.filter((k) => seen[k] === null || seen[k] === undefined || seen[k] === ''); if (none.length > ks.length / 2) stop('The file holds formulas without results: it was never calculated by Excel. Open it in Excel, save it, and choose it again.');
    const off = ks.filter((k) => !near(got[k], seen[k] ?? null)), show = (x) => (x && x.e ? x.e : typeof x === 'number' ? String(+x.toPrecision(8)) : x === null || x === undefined ? 'nothing' : String(x));
    if (off.length) { const deep = off.find((k) => [...refs(parse(eng.book.f[k], k.slice(0, k.lastIndexOf('!')), eng.book.names || {}))].every((q) => !off.includes(q))) || off[0]; stop(`${deep}: Excel saved ${show(seen[deep])}, the dashboard calculates ${show(got[deep])}. If the file was saved without recalculating, press F9 in Excel, save, and choose it again.${off.length > 1 ? ` (${off.length} cells differ.)` : ''}`); }
    return ks.length;
  }

  // ---------- what is different between two workbooks ----------
  const tag = (b, k) => { const i = k.lastIndexOf('!'), la = b.l[k]; return la ? `${k.slice(0, i)}|${la}|${k.slice(i + 1).replace(/\d+$/, '')}` : k; };
  const symOf = (b) => { b.sym || Object.defineProperty(b, 'sym', { value: Object.fromEntries(Object.entries(b.at).map(([s, k]) => [k, s])), enumerable: false }); return b.sym; };
  function same(b, k, plain) {   // a formula with its references by name, so a moved row is not a change. plain: for reading
    const sh = k.slice(0, k.lastIndexOf('!')), S0 = symOf(b), T = tokens(b.f[k]); return T.map((t) => { if (t.t !== 'r') return t.t === 'w' ? t.x.toUpperCase().replace(/^_XLFN\./, '') : t.x; const q = `${t.sh || sh}!${t.c}${t.r}`; return S0[q] || (plain ? (t.sh && t.sh !== sh ? `${t.sh}!${t.c}${t.r}` : `${t.c}${t.r}`) : tag(b, q)); }).join('');
  }
  function diff(a, b) {
    const A = new Map(a.inputs.map((x) => [x[0], x])), B = new Map(b.inputs.map((x) => [x[0], x])), inputs = [...B.values()].filter(([s, v]) => A.has(s) && !near(A.get(s)[1], v)).map(([s, v, l, u]) => ({ s, l: l || A.get(s)[2], u: u || A.get(s)[3], a: A.get(s)[1], b: v }));
    const plus = [...B.values()].filter(([s]) => !A.has(s)).map(([s, v, l, u]) => ({ s, l, u, b: v })), minus = [...A.values()].filter(([s]) => !B.has(s)).map(([s, v, l, u]) => ({ s, l, u, a: v }));
    const map = (x) => { const m = new Map(); [...Object.keys(x.f), ...Object.keys(x.c)].forEach((k) => { const t = tag(x, k); m.set(m.has(t) ? k : t, k); }); return m; }, ma = map(a), mb = map(b), l = [];
    const what = (x, k) => (k === undefined ? '' : x.f[k] !== undefined ? `=${same(x, k, true)}` : x.c[k] === null || x.c[k] === undefined ? 'empty' : String(x.c[k])), is = (x, k) => (x.f[k] !== undefined ? `=${same(x, k)}` : x.c[k] ?? null);
    for (const [t, k] of mb) { const o = ma.get(t); if (o === undefined) l.push({ k, a: '', b: what(b, k), n: 1 }); else { const p = is(a, o), q = is(b, k); if (typeof p === 'number' && typeof q === 'number' ? !near(p, q) : p !== q) l.push({ k, a: what(a, o), b: what(b, k) }); } }
    for (const [t, k] of ma) if (!mb.has(t)) l.push({ k, a: what(a, k), b: '', x: 1 });
    const ord = { Spectral: 0, Optical: 1, Electrical: 2, Summary: 3 }, rowN = (k) => +/\d+$/.exec(k)[0], grp = new Map(); l.sort((x, y) => rowN(x.k) - rowN(y.k)).forEach((x) => { const from = x.x ? a : b, i = x.k.lastIndexOf('!'), sh = x.k.slice(0, i), col = x.k.slice(i + 1).replace(/\d+$/, ''), head = (from.head || {})[`${sh}!${col}`] || '', tbl = !!head && !/^(value|multiplier|power|change)/i.test(head), row = tbl && (x.n || x.x) ? from.l[x.k] || '' : '', id = row ? `${sh}|row ${row}|${x.n ? 'n' : 'x'}` : `${sh}|${col}||${tbl ? '' : x.k}`; (grp.get(id) || grp.set(id, { sh, col, head, at: (ord[sh] ?? 9) * 1e4 + colN(col), label: from.l[x.k] || '', row, n: !!x.n, x: !!x.x, l: [] }).get(id)).l.push({ ...x, head, c: colN(col), label: from.l[x.k] || '' }); });
    grp.forEach((g) => { if (g.row) g.l.sort((x, y) => x.c - y.c); });
    return { inputs, plus, minus, cells: [...grp.values()].sort((x, y) => x.at - y.at || rowN(x.l[0].k) - rowN(y.l[0].k)), count: inputs.length + plus.length + minus.length + l.length };
  }
  return { extract, make, check, diff, NEED, FN, parse, tokens, move };
})();
