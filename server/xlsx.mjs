// Minimal, dependency-free .xlsx reader: returns every worksheet as a 2-D grid of strings.
// Positions are never hard-coded downstream — the parser searches these grids by keyword.
import { inflateRawSync } from 'node:zlib';

function unzip(input) {
  const b = Buffer.from(input);
  let eocd = b.length - 22;
  while (eocd >= 0 && b.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('Not a valid .xlsx/zip file');
  const count = b.readUInt16LE(eocd + 10);
  const files = {};
  for (let i = 0, p = b.readUInt32LE(eocd + 16); i < count && b.readUInt32LE(p) === 0x02014b50; i++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nlen = b.readUInt16LE(p + 28);
    const elen = b.readUInt16LE(p + 30), clen = b.readUInt16LE(p + 32), lho = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nlen);
    const start = lho + 30 + b.readUInt16LE(lho + 26) + b.readUInt16LE(lho + 28);
    const raw = b.subarray(start, start + size);
    if (method === 0 || method === 8) files[name] = method === 0 ? raw : inflateRawSync(raw);
    p += 46 + nlen + elen + clen;
  }
  return files;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e.toLowerCase()] ?? m;
  }).replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const attrs = (s) => {
  const o = {};
  for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = decode(m[2]);
  return o;
};

const textRuns = (xml) => {
  let out = '';
  for (const m of xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decode(m[1]);
  return out;
};

const colIndex = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const ref = (r) => { const m = /^([A-Z]+)(\d+)$/.exec(r || ''); return m ? { c: colIndex(m[1]), r: +m[2] - 1 } : null; };

const fmtNum = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return Number.isInteger(n) ? String(n) : String(+n.toPrecision(12));
};

export function readXlsx(buffer) {
  const files = unzip(buffer);
  const get = (p) => (files[p] ? files[p].toString('utf8') : null);
  const wbXml = get('xl/workbook.xml');
  if (!wbXml) throw new Error('Not a valid .xlsx file (xl/workbook.xml missing)');

  const rels = {};
  for (const m of (get('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    rels[a.Id] = a.Target.startsWith('/') ? a.Target.slice(1) : 'xl/' + a.Target.replace(/^\.\//, '');
  }

  const shared = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) shared.push(m[1] ? textRuns(m[1]) : '');

  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    const path = rels[a['r:id']];
    const xml = path && get(path);
    if (!xml) continue;
    const rows = [];
    let rowNo = -1;
    for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const ra = attrs(rm[1]);
      rowNo = ra.r ? +ra.r - 1 : rowNo + 1;
      let colNo = -1;
      for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ca = attrs(cm[1]);
        const pos = ref(ca.r);
        colNo = pos ? pos.c : colNo + 1;
        const body = cm[2] || '';
        let val = '';
        const v = /<v>([\s\S]*?)<\/v>/.exec(body);
        if (ca.t === 's') val = v ? shared[+v[1]] ?? '' : '';
        else if (ca.t === 'inlineStr') val = textRuns(body);
        else if (ca.t === 'b') val = v ? (v[1] === '1' ? 'TRUE' : 'FALSE') : '';
        else if (ca.t === 'str' || ca.t === 'e') val = v ? decode(v[1]) : '';
        else val = v ? fmtNum(decode(v[1])) : '';
        if (val === '' || val == null) continue;
        (rows[rowNo] ||= [])[colNo] = String(val);
      }
    }
    const width = rows.reduce((w, r) => Math.max(w, r ? r.length : 0), 0);
    const grid = Array.from({ length: rows.length }, (_, i) => Array.from({ length: width }, (_, j) => (rows[i] && rows[i][j]) || ''));
    sheets.push({ name: a.name, hidden: a.state === 'hidden' || a.state === 'veryHidden', grid });
  }
  // Workbook's own "last saved" time (docProps/core.xml), used to decide which copy is newest.
  const core = get('docProps/core.xml') || '';
  const mod = /<dcterms:modified[^>]*>([^<]+)<\/dcterms:modified>/.exec(core);
  const modified = mod && !isNaN(Date.parse(mod[1].trim())) ? new Date(mod[1].trim()).toISOString() : null;
  return { sheets, modified };
}
