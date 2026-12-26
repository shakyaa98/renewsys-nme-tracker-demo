// ===================== One-page monthly executive summaries (NME evaluations, Production CTM) =====================
// A page is laid out once as drawing operations in points (A4), then drawn twice: as SVG for the preview on screen and
// as a PDF for download. Text uses Helvetica (Arial on screen), so the preview matches the PDF.
const PDFK = (() => {
  const CH = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u00b7\u2013\u2014\u2019\u2018\u201c\u201d\u2022\u2026\u20ac\u00b0\u00d7\u00b1\u00b2\u00b5\u00bd\u00bc\u00be";
  const WR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 278, 556, 1000, 222, 222, 333, 333, 350, 1000, 556, 400, 584, 584, 333, 556, 834, 834, 834];
  const WB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 278, 556, 1000, 278, 278, 500, 500, 350, 1000, 556, 400, 584, 584, 333, 611, 834, 834, 834];
  const IDX = new Map([...CH].map((c, i) => [c, i]));
  // Windows-1252 codes for the few characters above 0x7F that are not Latin-1.
  const CP = { '\u20ac': 0x80, '\u2026': 0x85, '\u2018': 0x91, '\u2019': 0x92, '\u201c': 0x93, '\u201d': 0x94, '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97 };
  const norm = (s) => String(s ?? '').replace(/\u2212/g, '\u2013').replace(/\u03bc/g, '\u00b5').replace(/\u20b9\s*\//g, 'INR/').replace(/\u20b9\s*/g, 'INR ').replace(/\u2192/g, '->').replace(/\u2248/g, '~').replace(/[\u2009\u202f\u00a0]/g, ' ').replace(/[\u25c6\u2666]/g, '*').replace(/\s+/g, ' ');
  const cw = (c, b) => { const i = IDX.get(c); return i == null ? 556 : (b ? WB : WR)[i]; };
  const width = (s, size, bold) => ([...norm(s)].reduce((a, c) => a + cw(c, bold), 0) * size) / 1000;
  function fit(s, maxW, size, bold) { s = norm(s); if (width(s, size, bold) <= maxW) return s; let t = s; while (t.length > 1 && width(t + '\u2026', size, bold) > maxW) t = t.slice(0, -1); return t.trimEnd() + '\u2026'; }
  function wrap(s, maxW, size, bold, maxLines = 99) {
    const words = norm(s).split(' '), lines = []; let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (width(t, size, bold) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { const keep = lines.slice(0, maxLines); keep[maxLines - 1] = fit(keep[maxLines - 1] + ' ' + lines.slice(maxLines).join(' '), maxW, size, bold); return keep; }
    return lines.map((l) => fit(l, maxW, size, bold));
  }
  const enc = (s) => { let o = ''; for (const c of norm(s)) { let code = c.charCodeAt(0); if (code > 0xff || (code >= 0x80 && code < 0xa0)) code = CP[c] ?? 0x3f; if (code === 0x28 || code === 0x29 || code === 0x5c) o += '\\' + c; else if (code < 0x20 || code > 0x7e) o += '\\' + code.toString(8).padStart(3, '0'); else o += c; } return o; };
  const rgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || '#000000'); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => +(v / 255).toFixed(4)).join(' '); };
  return { width, fit, wrap, enc, rgb, norm };
})();

const RPT_W = 595.28, RPT_H = 841.89;
const RC = { brand: '#0077B3', brand8: '#005A87', b50: '#EAF8FE', ink: '#0B1F2A', ink2: '#2D4350', muted: '#5E707B', line: '#D9E2E8', line2: '#EEF3F6', bg: '#F4F8FA', good: '#0a8f1f', bad: '#c8312f', warn: '#9a6700' };
class RptPage {
  constructor() { this.ops = []; }
  text(x, y, s, o = {}) { this.ops.push({ t: 'text', x, y, s: PDFK.norm(s), size: o.size || 9, bold: !!o.bold, color: o.color || RC.ink, align: o.align || 'left' }); }
  rect(x, y, w, h, o = {}) { this.ops.push({ t: 'rect', x, y, w, h, fill: o.fill || null, stroke: o.stroke || null, lw: o.lw || 0.75, r: o.r || 0 }); }
  line(x1, y1, x2, y2, o = {}) { this.ops.push({ t: 'line', pts: [[x1, y1], [x2, y2]], color: o.color || RC.line, lw: o.lw || 0.75, dash: o.dash || null }); }
  poly(pts, o = {}) { if (pts.length > 1) this.ops.push({ t: 'line', pts, color: o.color || RC.ink, lw: o.lw || 1.5, dash: o.dash || null }); }
  circle(cx, cy, r, o = {}) { this.ops.push({ t: 'circle', cx, cy, r, fill: o.fill || null, stroke: o.stroke || null, lw: o.lw || 1 }); }
  img(x, y, w, h, key) { this.ops.push({ t: 'img', x, y, w, h, key }); }
  // wrapped paragraph; returns the y below it
  para(x, y, w, s, o = {}) { const size = o.size || 9, lh = o.lh || size * 1.32, lines = PDFK.wrap(s, w, size, o.bold, o.max || 99); lines.forEach((l, i) => this.text(x, y + i * lh, l, { ...o, size })); return y + lines.length * lh; }
  svg(images) {
    const e = (v) => esc(v), n = (v) => +v.toFixed(2);
    const body = this.ops.map((o) => {
      if (o.t === 'text') return `<text x="${n(o.x)}" y="${n(o.y)}" font-size="${o.size}" font-weight="${o.bold ? 700 : 400}" fill="${o.color}" text-anchor="${o.align === 'right' ? 'end' : o.align === 'center' ? 'middle' : 'start'}">${e(o.s)}</text>`;
      if (o.t === 'rect') return `<rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" rx="${o.r}" fill="${o.fill || 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.lw}"` : ''}/>`;
      if (o.t === 'line') return `<polyline points="${o.pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="none" stroke="${o.color}" stroke-width="${o.lw}" stroke-linejoin="round" stroke-linecap="round"${o.dash ? ` stroke-dasharray="${o.dash.join(' ')}"` : ''}/>`;
      if (o.t === 'circle') return `<circle cx="${n(o.cx)}" cy="${n(o.cy)}" r="${o.r}" fill="${o.fill || 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.lw}"` : ''}/>`;
      if (o.t === 'img') return images[o.key] ? `<image href="${images[o.key].src}" x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}"/>` : '';
      return '';
    }).join('');
    return `<svg viewBox="0 0 ${RPT_W} ${RPT_H}" xmlns="http://www.w3.org/2000/svg" font-family="Helvetica, Arial, sans-serif" role="img" aria-label="One-page summary">${'<rect width="100%" height="100%" fill="#fff"/>'}${body}</svg>`;
  }
  content() {
    const H = RPT_H, f = (v) => +v.toFixed(2), out = [];
    const rr = (x, y, w, h, r) => { const k = 0.5523 * r, X = x, Y = H - y - h; return `${f(X + r)} ${f(Y)} m ${f(X + w - r)} ${f(Y)} l ${f(X + w - r + k)} ${f(Y)} ${f(X + w)} ${f(Y + r - k)} ${f(X + w)} ${f(Y + r)} c ${f(X + w)} ${f(Y + h - r)} l ${f(X + w)} ${f(Y + h - r + k)} ${f(X + w - r + k)} ${f(Y + h)} ${f(X + w - r)} ${f(Y + h)} c ${f(X + r)} ${f(Y + h)} l ${f(X + r - k)} ${f(Y + h)} ${f(X)} ${f(Y + h - r + k)} ${f(X)} ${f(Y + h - r)} c ${f(X)} ${f(Y + r)} l ${f(X)} ${f(Y + r - k)} ${f(X + r - k)} ${f(Y)} ${f(X + r)} ${f(Y)} c h`; };
    for (const o of this.ops) {
      if (o.t === 'text') { const w = PDFK.width(o.s, o.size, o.bold), x = o.align === 'right' ? o.x - w : o.align === 'center' ? o.x - w / 2 : o.x; out.push(`BT /${o.bold ? 'F2' : 'F1'} ${o.size} Tf ${PDFK.rgb(o.color)} rg ${f(x)} ${f(H - o.y)} Td (${PDFK.enc(o.s)}) Tj ET`); }
      else if (o.t === 'rect') { const path = o.r ? rr(o.x, o.y, o.w, o.h, Math.min(o.r, o.w / 2, o.h / 2)) : `${f(o.x)} ${f(H - o.y - o.h)} ${f(o.w)} ${f(o.h)} re`; if (o.fill) out.push(`${PDFK.rgb(o.fill)} rg ${path} f`); if (o.stroke) out.push(`${o.lw} w ${PDFK.rgb(o.stroke)} RG ${path} S`); }
      else if (o.t === 'line') out.push(`${o.lw} w 1 J 1 j ${o.dash ? `[${o.dash.join(' ')}] 0 d ` : ''}${PDFK.rgb(o.color)} RG ${o.pts.map(([x, y], i) => `${f(x)} ${f(H - y)} ${i ? 'l' : 'm'}`).join(' ')} S${o.dash ? ' [] 0 d' : ''}`);
      else if (o.t === 'circle') { const k = 0.5523 * o.r, x = o.cx, y = H - o.cy, r = o.r; const p = `${f(x + r)} ${f(y)} m ${f(x + r)} ${f(y + k)} ${f(x + k)} ${f(y + r)} ${f(x)} ${f(y + r)} c ${f(x - k)} ${f(y + r)} ${f(x - r)} ${f(y + k)} ${f(x - r)} ${f(y)} c ${f(x - r)} ${f(y - k)} ${f(x - k)} ${f(y - r)} ${f(x)} ${f(y - r)} c ${f(x + k)} ${f(y - r)} ${f(x + r)} ${f(y - k)} ${f(x + r)} ${f(y)} c h`; if (o.fill) out.push(`${PDFK.rgb(o.fill)} rg ${p} f`); if (o.stroke) out.push(`${o.lw} w ${PDFK.rgb(o.stroke)} RG ${p} S`); }
      else if (o.t === 'img') out.push(`q ${f(o.w)} 0 0 ${f(o.h)} ${f(o.x)} ${f(H - o.y - o.h)} cm /Im_${o.key} Do Q`);
    }
    return out.join('\n');
  }
  async pdf(images, title) {
    const te = new TextEncoder(), parts = [], offs = [], used = [...new Set(this.ops.filter((o) => o.t === 'img' && images[o.key]).map((o) => o.key))];
    let len = 0; const push = (x) => { const b = typeof x === 'string' ? te.encode(x) : x; parts.push(b); len += b.length; };
    const deflate = async (u8) => { if (typeof CompressionStream !== 'function') return { data: u8, filter: '' }; const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate')); return { data: new Uint8Array(await new Response(s).arrayBuffer()), filter: '/Filter /FlateDecode ' }; };
    const objs = []; // [dictionary, streamBytes?]
    const imgRefs = {};
    for (const k of used) {
      const im = images[k], rgbz = await deflate(im.rgb), az = await deflate(im.alpha);
      objs.push([`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceGray /BitsPerComponent 8 ${az.filter}/Length ${az.data.length} >>`, az.data]);
      const smask = objs.length + 6;
      objs.push([`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${smask} 0 R ${rgbz.filter}/Length ${rgbz.data.length} >>`, rgbz.data]);
      imgRefs[k] = objs.length + 6;
    }
    const cz = await deflate(te.encode(this.content()));
    const head = [
      ['<< /Type /Catalog /Pages 2 0 R >>'],
      ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
      [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${RPT_W} ${RPT_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${used.length ? ` /XObject << ${used.map((k) => `/Im_${k} ${imgRefs[k]} 0 R`).join(' ')} >>` : ''} >> /Contents 6 0 R >>`],
      ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'],
      ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'],
      [`<< ${cz.filter}/Length ${cz.data.length} >>`, cz.data],
    ];
    const all = [...head, ...objs, [`<< /Title (${PDFK.enc(title)}) /Producer (Example Solar NME Tracker) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}) >>`]];
    push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n'.replace(/[\u0080-\u00ff]/g, 'a'));
    all.forEach(([dict, stream], i) => { offs.push(len); push(`${i + 1} 0 obj\n${dict}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); } push('endobj\n'); });
    const xref = len;
    push(`xref\n0 ${all.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${all.length + 1} /Root 1 0 R /Info ${all.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let p = 0; for (const b of parts) { out.set(b, p); p += b.length; } return out;
  }
}
// The Example Solar logo from the page header, as pixels for the PDF and as a data URL for the preview.
let RPT_IMG = null;
function rptImages() {
  if (RPT_IMG) return RPT_IMG;
  RPT_IMG = {};
  const el = $('.brand-logo');
  try {
    if (el && el.complete && el.naturalWidth) {
      const w = el.naturalWidth, h = el.naturalHeight, c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(el, 0, 0); const d = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) { rgb[j * 3] = d[i]; rgb[j * 3 + 1] = d[i + 1]; rgb[j * 3 + 2] = d[i + 2]; alpha[j] = d[i + 3]; }
      RPT_IMG.logo = { w, h, rgb, alpha, src: el.src, ratio: w / h };
    }
  } catch { RPT_IMG = {}; }
  return RPT_IMG;
}

// ---------- shared layout pieces ----------
const R_M = 36, R_CW = RPT_W - 2 * R_M;
const ymEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
const inYm = (d, ym) => !!d && String(d).slice(0, 7) === ym;
function rptFrame(pg, title, month, foot) {
  const im = rptImages().logo;
  if (im) { const h = 30, w = h * im.ratio; pg.img(RPT_W - R_M - w, 26, w, h, 'logo'); }
  pg.text(R_M, 44, title, { size: 17, bold: true });
  pg.text(R_M, 60, `${month} · Monthly executive summary · Department of Innovations (R&D), Example Solar`, { size: 9, color: RC.muted });
  pg.rect(R_M, 70, R_CW, 2, { fill: RC.brand });
  const fy = RPT_H - 34;
  pg.line(R_M, fy - 10, RPT_W - R_M, fy - 10, { color: RC.line });
  pg.para(R_M, fy - 2, R_CW - 140, foot, { size: 6.6, color: RC.muted, max: 3, lh: 8 });
  pg.text(RPT_W - R_M, fy, `Generated ${dIN(today())} · internal`, { size: 6.8, color: RC.muted, align: 'right' });
  return 84;
}
function rptSec(pg, x, y, w, title, note) {
  pg.text(x, y + 9, title, { size: 10, bold: true, color: RC.ink });
  if (note) pg.text(x + PDFK.width(title, 10, true) + 6, y + 9, PDFK.fit(note, w - PDFK.width(title, 10, true) - 6, 7.2), { size: 7.2, color: RC.muted });
  pg.line(x, y + 14, x + w, y + 14, { color: RC.line });
  return y + 22;
}
function rptHighlights(pg, y, items) {
  const size = 8.6, lh = 11.2, lines = items.map((s) => PDFK.wrap(s, R_CW - 30, size, false, 3)), h = lines.reduce((a, l) => a + l.length * lh, 0) + 14 + (items.length - 1) * 2;
  pg.rect(R_M, y, R_CW, h, { fill: RC.b50, r: 4 });
  pg.rect(R_M, y, 3, h, { fill: RC.brand });
  let yy = y + 15;
  lines.forEach((ls) => { pg.circle(R_M + 14, yy - 3, 1.6, { fill: RC.brand }); ls.forEach((l) => { pg.text(R_M + 22, yy, l, { size, color: RC.ink2 }); yy += lh; }); yy += 2; });
  return y + h + 10;
}
function rptTiles(pg, y, tiles, h = 60) {
  const gap = 8, w = (R_CW - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach((t, i) => {
    const x = R_M + i * (w + gap);
    pg.rect(x, y, w, h, { fill: RC.bg, r: 4 });
    if (t.mark) pg.rect(x, y + 8, 3, 16, { fill: t.mark });
    pg.text(x + 10, y + 13, PDFK.fit(t.label, w - 16, 7.4, true), { size: 7.4, bold: true, color: RC.muted });
    pg.text(x + 10, y + 34, PDFK.fit(t.value, w - 16, t.vs || 18, true), { size: t.vs || 18, bold: true, color: t.color || RC.ink });
    (Array.isArray(t.sub) ? t.sub.map((l) => PDFK.fit(l, w - 16, 7)) : PDFK.wrap(t.sub || '', w - 16, 7, false, 2)).slice(0, 2).forEach((l, j) => pg.text(x + 10, y + 45 + j * 8.4, l, { size: 7, color: RC.ink2 }));
  });
  return y + h + 12;
}
// columns: [{ h, w (share), align }]; returns the y below the table
function rptTable(pg, x, y, w, cols, rows, o = {}) {
  const size = o.size || 7.6, rh = o.rh || 13, tot = cols.reduce((a, c) => a + c.w, 0), ws = cols.map((c) => (c.w / tot) * w);
  const cx = (i) => x + ws.slice(0, i).reduce((a, b) => a + b, 0);
  pg.rect(x, y, w, rh, { fill: RC.line2 });
  cols.forEach((c, i) => pg.text(c.align === 'right' ? cx(i) + ws[i] - 5 : cx(i) + 5, y + rh - 4, PDFK.fit(c.h, ws[i] - 8, 6.8, true), { size: 6.8, bold: true, color: RC.muted, align: c.align === 'right' ? 'right' : 'left' }));
  let yy = y + rh;
  rows.forEach((r) => {
    cols.forEach((c, i) => { const cell = r[i] && typeof r[i] === 'object' ? r[i] : { v: r[i] }; pg.text(c.align === 'right' ? cx(i) + ws[i] - 5 : cx(i) + 5, yy + rh - 4, PDFK.fit(cell.v ?? '', ws[i] - 8, size, cell.b), { size, bold: !!cell.b, color: cell.c || RC.ink2, align: c.align === 'right' ? 'right' : 'left' }); });
    yy += rh; pg.line(x, yy, x + w, yy, { color: RC.line2, lw: 0.5 });
  });
  if (o.more) { pg.text(x + 5, yy + 10, o.more, { size: 7, color: RC.muted }); yy += 12; }
  return yy + 4;
}
function rptLegend(pg, x, y, items) { let xx = x; items.forEach(([l, c, kind]) => { if (kind === 'line') pg.line(xx, y - 2.5, xx + 10, y - 2.5, { color: c, lw: 2 }); else pg.rect(xx, y - 6.5, 8, 8, { fill: c, r: 1.5 }); pg.text(xx + 12, y, l, { size: 7, color: RC.ink2 }); xx += 20 + PDFK.width(l, 7); }); }
function rptNice(lo, hi, n) { const st = niceStep(hi - lo || 1, n); return { lo: Math.floor(lo / st) * st, hi: Math.ceil(hi / st) * st, st }; }

// ---------- NME evaluations ----------
function rptNme(ym) {
  const pg = new RptPage(), me = ymEnd(ym), asOf = me < today() ? me : today(), mLong = monLong(ym), ended = me < today();
  const sheetIn = SHEET.filter((r) => inYm(r.rec, ym)), starts = R.filter((r) => r.src !== 'sheet' && inYm(r.rec, ym));
  const open = R.filter((r) => r.rec && r.rec <= me && ['new', 'test', 'hold'].includes(r.st));
  const inTest = open.filter((r) => r.st === 'test'), waiting = open.filter((r) => r.st === 'new'), held = open.filter((r) => r.st === 'hold');
  const lateOf = (r) => { const p = plan(r); return r.st === 'test' && r.rec && p ? days(r.rec, asOf) - p : 0; };
  const late = inTest.filter((r) => lateOf(r) > 0).sort((a, b) => lateOf(b) - lateOf(a));
  const fy = fyOf(ym), fyStart = `${fy.slice(0, 4)}-04-01`;
  const fyScope = R.filter((r) => r.rec && r.rec >= fyStart && r.rec <= me), res = (s) => fyScope.filter((r) => r.st === s).length;
  const mats = (rs) => { const m = {}; rs.forEach((r) => { const l = MATRIX[r.key] ? MATRIX[r.key].label : 'Other'; m[l] = (m[l] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const worst = R.filter((r) => r.worst != null && r.worst < -5 && r.rec && r.rec <= me && (open.includes(r) || inYm(r.rec, ym))).sort((a, b) => a.worst - b.worst);
  const hl = [];
  hl.push(sheetIn.length ? `${sheetIn.length} GRN receipt${sheetIn.length === 1 ? '' : 's'} of new material came in: ${mats(sheetIn).slice(0, 4).map(([l, n]) => `${n} ${l.toLowerCase()}`).join(', ')}.` : `No GRN receipts of new material in ${mLong}.`);
  hl.push(starts.length ? `${starts.length} evaluation${starts.length === 1 ? '' : 's'} started at the Reliability Lab: ${starts.slice(0, 3).map((r) => `${MATRIX[r.key].label.toLowerCase()} from ${r.vendor || 'an unnamed supplier'}`).join('; ')}${starts.length > 3 ? ` and ${starts.length - 3} more` : ''}.` : `No new evaluation started at the Reliability Lab in ${mLong}.`);
  hl.push(`${open.length} evaluation${open.length === 1 ? ' was' : 's were'} open ${ended ? 'at month end' : `on ${dIN(asOf)}`}: ${inTest.length} in test and ${waiting.length} waiting to start${held.length ? `, ${held.length} on hold` : ''} (status today). ${late.length ? `${late.length} ran past the planned duration; the longest is ${late[0].item} (${late[0].vendor || 'supplier not named'}), ${lateOf(late[0])} days over.` : 'None was past its planned duration.'}`);
  hl.push(`FY ${fy} so far: ${res('approved')} approved, ${res('conditional') ? `${res('conditional')} conditional, ` : ''}${res('rejected')} rejected, ${res('done')} with tests complete awaiting a decision.${worst.length ? ` Largest power loss logged: ${fmtDeg(worst[0].worst)} on ${worst[0].item}.` : ''}`);
  let y = rptFrame(pg, 'NME evaluations', mLong, `Sources: GRN tracker ${SRC.name || ''}; Reliability Lab project folders (snapshot ${dIN(LAB.read)}); test plans per PLAN-01 Rev 05. Status is as recorded on ${dIN(today())}; the source files hold no decision dates, so results are counted for the financial year to date.`);
  y = rptHighlights(pg, y, hl);
  y = rptTiles(pg, y, [
    { label: 'GRN RECEIPTS', value: String(sheetIn.length), sub: mats(sheetIn).slice(0, 2).map(([l, n]) => `${n} ${l}`), mark: RC.brand },
    { label: 'LAB STARTS', value: String(starts.length), sub: starts.length ? mats(starts).slice(0, 2).map(([l, n]) => `${n} ${l}`) : ['none this month'], mark: '#7c3aed' },
    { label: 'IN TEST', value: String(inTest.length), sub: [`${waiting.length} waiting to start`, held.length ? `${held.length} on hold` : 'status today'], mark: '#00AEEF' },
    { label: 'PAST PLAN', value: String(late.length), sub: late.length ? [`longest ${lateOf(late[0])} days over`, 'of the in-test ones'] : ['all within plan'], mark: late.length ? '#f2a600' : RC.good, color: late.length ? RC.warn : RC.ink },
    { label: `FY ${fy} RESULTS`, value: `${res('approved')} / ${res('rejected')}`, vs: 16, sub: ['approved / rejected', `${res('done')} awaiting decision`], mark: RC.good },
  ]);
  // where every evaluation stands today, on the seven steps
  { const at = Array(9).fill(0); R.forEach((r) => { at[Math.min(8, progOf(r).cur)]++; });
    y = rptSec(pg, R_M, y, R_CW, 'Where evaluations stand today', 'number waiting at each of the seven steps, from PR to reports shared');
    const items = [...PSTEPS.map(([l, , s], i) => [`${i + 1} ${s}`, at[i + 1], RC.brand]), ['Complete', at[8], RC.good]], gap = 4, w = (R_CW - gap * 7) / 8;
    items.forEach(([l, v, col], i) => { const x = R_M + i * (w + gap); pg.rect(x, y, w, 30, { fill: RC.bg, r: 3 }); pg.text(x + 6, y + 10, PDFK.fit(l, w - 10, 6.6, true), { size: 6.6, bold: true, color: RC.muted }); pg.text(x + 6, y + 25, String(v), { size: 13, bold: true, color: v ? RC.ink : RC.muted }); if (i < 7) pg.text(x + w + gap / 2, y + 18, '>', { size: 7, color: RC.line, align: 'center' }); pg.rect(x, y + 28, w * (v / Math.max(1, ...items.map((t) => t[1]))), 2, { fill: col }); });
    y += 42; }
  // left: by BOM item (segmented bars); right: 12-month activity
  const colW = R_CW * 0.56, rx = R_M + colW + 18, rw = R_CW - colW - 18, top = y;
  let yl = rptSec(pg, R_M, y, colW, 'By BOM item', 'evaluations open or started this month, by status today');
  const scope = R.filter((r) => r.rec && r.rec <= me && (open.includes(r) || inYm(r.rec, ym)));
  const keys = Object.keys(MATRIX).filter((k) => scope.some((r) => r.key === k)).sort((a, b) => scope.filter((r) => r.key === b).length - scope.filter((r) => r.key === a).length).slice(0, 9);
  const maxN = Math.max(1, ...keys.map((k) => scope.filter((r) => r.key === k).length)), lw = 112, bw = colW - lw - 26;
  keys.forEach((k) => {
    const rs = scope.filter((r) => r.key === k); let xx = R_M + lw;
    pg.text(R_M, yl + 8, PDFK.fit(MATRIX[k].label, lw - 6, 7.6), { size: 7.6, color: RC.ink2 });
    Object.keys(SEG_ST).forEach((s) => { const n = rs.filter((r) => r.st === s).length; if (!n) return; const w = (n / maxN) * bw; pg.rect(xx, yl + 1, Math.max(1.5, w - 1), 9, { fill: SEG_ST[s][1] }); xx += w; });
    pg.text(xx + 4, yl + 8.5, String(rs.length), { size: 7.4, bold: true, color: RC.ink });
    yl += 14;
  });
  if (!keys.length) { pg.text(R_M, yl + 8, 'Nothing open or started in this month.', { size: 7.6, color: RC.muted }); yl += 14; }
  yl += 4; rptLegend(pg, R_M, yl + 4, Object.values(SEG_ST).filter(([l]) => !/Conditional|On hold/.test(l)).map(([l, c]) => [l, c])); yl += 12;
  let yr = rptSec(pg, rx, top, rw, 'Last 12 months', 'GRN receipts and lab starts');
  const months = Array.from({ length: 12 }, (_, i) => addMon(ym, i - 11)), a1 = months.map((m) => SHEET.filter((r) => inYm(r.rec, m)).length), a2 = months.map((m) => R.filter((r) => r.src !== 'sheet' && inYm(r.rec, m)).length);
  const ch = 92, cy0 = yr + 6, mx = Math.max(4, ...a1, ...a2), sc = rptNice(0, mx, 4), gw = (rw - 20) / 12;
  for (let v = 0; v <= sc.hi + 1e-9; v += sc.st) { const yy = cy0 + ch - (v / sc.hi) * ch; pg.line(rx + 16, yy, rx + rw, yy, { color: RC.line2, lw: 0.5 }); pg.text(rx + 12, yy + 2.5, String(+v.toFixed(1)), { size: 6.2, color: RC.muted, align: 'right' }); }
  months.forEach((m, i) => {
    const x0 = rx + 20 + i * gw, b = Math.max(2, gw / 2 - 2.5), cur = m === ym;
    if (cur) pg.rect(x0 - 1, cy0 - 2, gw, ch + 4, { fill: RC.b50 });
    [a1[i], a2[i]].forEach((v, j) => { if (v) pg.rect(x0 + j * (b + 1), cy0 + ch - (v / sc.hi) * ch, b, (v / sc.hi) * ch, { fill: j ? '#7c3aed' : RC.brand }); });
    if (i % 2 === 11 % 2 || cur) pg.text(x0 + gw / 2 - 1, cy0 + ch + 9, monLabel(m).replace(' ', " '"), { size: 5.8, color: cur ? RC.ink : RC.muted, bold: cur, align: 'center' });
  });
  yr = cy0 + ch + 18; rptLegend(pg, rx, yr, [['GRN receipts', RC.brand], ['Lab starts', '#7c3aed']]); yr += 8;
  y = Math.max(yl, yr) + 8;
  // started / received this month
  const newRows = [...starts.map((r) => [r.rec, r, 'Lab']), ...sheetIn.filter((s) => !starts.some((r) => (r.grnHits || []).includes(s.id))).map((r) => [r.rec, r, 'GRN'])].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  const roomRows = (yy, reserve) => Math.max(1, Math.floor((RPT_H - 56 - reserve - yy - 30) / 13));
  const dShort = (d) => (d ? `${+String(d).slice(8, 10)} ${MON3[+String(d).slice(5, 7) - 1]}` : '–');
  y = rptSec(pg, R_M, y, R_CW, `New this month · ${newRows.length}`, 'materials received (GRN) or started at the Reliability Lab');
  if (!newRows.length) { pg.text(R_M, y + 6, `Nothing new in ${mLong}.`, { size: 7.6, color: RC.muted }); y += 16; }
  else { const attN = Math.min(8, late.length + Math.min(2, worst.length) + Math.min(2, held.length)), lim = Math.min(newRows.length, roomRows(y, 40 + Math.max(1, attN) * 12.5), 16); y = rptTable(pg, R_M, y, R_CW, [{ h: 'Date', w: 0.55 }, { h: 'BOM item', w: 1.3 }, { h: 'Material', w: 2.7 }, { h: 'Supplier', w: 1.85 }, { h: 'GRN / project', w: 1.05 }, { h: 'Plant', w: 0.5 }, { h: 'Status today', w: 1 }],
    newRows.slice(0, lim).map(([d, r, src]) => [dShort(d), MATRIX[r.key] ? MATRIX[r.key].label : '', r.item, r.vendor || '–', src === 'Lab' ? r.id : r.grn || r.id, plantOf(r), { v: STATUS[r.st][0], b: r.st === 'test' }]), { more: newRows.length > lim ? `+ ${newRows.length - lim} more in the tracker` : '' }); }
  // needs attention + CTM studies
  const att = [...late.slice(0, 6).map((r) => [r, `${lateOf(r)} days past the ${plan(r)}-day plan`, RC.warn]), ...worst.slice(0, 2).map((r) => [r, `Power change ${fmtDeg(r.worst)} logged`, RC.bad]), ...held.slice(0, 2).map((r) => [r, 'On hold', RC.muted])];
  const studies = STORE.all('ctm').map(ctmNorm).filter(Boolean);
  const half = studies.length ? R_CW * 0.52 : R_CW, y0 = y + 4;
  let ya = rptSec(pg, R_M, y0, half, 'Needs attention', att.length ? `${late.length} past plan${worst.length ? ` · ${worst.length} with power loss beyond 5 %` : ''}` : 'nothing flagged');
  att.slice(0, Math.max(1, Math.floor((RPT_H - 62 - ya) / 12.5))).forEach(([r, why, c]) => { pg.circle(R_M + 3, ya + 4.5, 2.2, { fill: c }); pg.text(R_M + 10, ya + 7, PDFK.fit(`${r.item} · ${r.vendor || '–'}`, half - 150, 7.6), { size: 7.6, color: RC.ink2 }); pg.text(R_M + half, ya + 7, why, { size: 7.4, bold: true, color: c, align: 'right' }); ya += 12.5; });
  if (studies.length) {
    const sx = R_M + half + 16, sw = R_CW - half - 16; let ys = rptSec(pg, sx, y0, sw, 'CTM studies', 'expected gain against the control');
    studies.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 5).forEach((d) => { const rs = ctmRun(d), ctl = rs.find((x) => x.ctl) || rs[0], best = rs.filter((x) => !x.ctl).sort((a, b) => b.res.pmod - a.res.pmod)[0]; pg.text(sx, ys + 7, PDFK.fit(`${CTM_ITEMS[d.item].label} · ${d.recItem || d.rec}`, sw - 70, 7.4), { size: 7.4, color: RC.ink2 }); pg.text(sx + sw, ys + 7, best ? `${sgn(best.res.pmod - ctl.res.pmod)} W` : '–', { size: 7.4, bold: true, color: best && best.res.pmod >= ctl.res.pmod ? RC.good : RC.bad, align: 'right' }); ys += 12.5; });
  }
  return pg;
}

// ---------- Production CTM ----------
function rptCtm(ym) {
  const pg = new RptPage(), mLong = monLong(ym), pts = pcPoints(), at = (l, m) => pts.find((p) => p.line === l && p.month === m), fy = fyOf(ym), fyStart = `${fy.slice(0, 4)}-04`;
  const fyAvg = (l) => { const ps = pts.filter((p) => p.line === l && p.month >= fyStart && p.month <= ym); return ps.length ? ps.reduce((a, p) => a + +p.ctm, 0) / ps.length : null; };
  const cur = PC_LINES.map((l) => ({ l, p: at(l, ym), prev: at(l, addMon(ym, -1)), avg: fyAvg(l) }));
  const have = cur.filter((x) => x.p), mean = have.length ? have.reduce((a, x) => a + +x.p.ctm, 0) / have.length : null;
  const best = have.slice().sort((a, b) => b.p.ctm - a.p.ctm)[0], low = have.slice().sort((a, b) => a.p.ctm - b.p.ctm)[0];
  const bomChg = have.filter((x) => x.prev && (x.p.bom || []).join() && (x.prev.bom || []).join() && (x.p.bom || []).join() !== (x.prev.bom || []).join());
  const hl = [];
  if (have.length) {
    hl.push(`North lines averaged ${pctS(mean)} CTM in ${mLong}${have.length < 3 ? ` (${have.map((x) => x.l).join(', ')} reported; ${PC_LINES.filter((l) => !at(l, ym)).join(', ')} had no data)` : ''}.${have.length > 1 ? ` ${best.l} led at ${pctS(+best.p.ctm)}, ${f2((best.p.ctm - low.p.ctm) * 100)} pp above ${low.l}.` : ''}`);
    const mov = have.filter((x) => x.prev).map((x) => [x, (x.p.ctm - x.prev.ctm) * 100]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    if (mov.length) hl.push(`Against ${monLong(addMon(ym, -1))}: ${mov.map(([x, d]) => `${x.l} ${sgn(d)} pp`).join(', ')}.${Math.abs(mov[0][1]) >= 0.2 ? ` The largest move was on ${mov[0][0].l}.` : ''}`);
    hl.push(bomChg.length ? `BOM changed on ${bomChg.map((x) => `${x.l} (${(x.prev.bom || []).join(', ')} to ${(x.p.bom || []).join(', ')})`).join('; ')}: read the CTM move on ${bomChg.length === 1 ? 'that line' : 'those lines'} with the change in mind.` : 'No BOM change on any line against the month before.');
    const below = have.filter((x) => x.avg != null && x.p.ctm < x.avg - 0.0005);
    hl.push(below.length ? `Below the FY ${fy} average: ${below.map((x) => `${x.l} (${sgn((x.p.ctm - x.avg) * 100)} pp)`).join(', ')}.` : `Every line was at or above its FY ${fy} average.`);
  } else hl.push(`No production CTM was uploaded for ${mLong}. Upload the month's file under NPD & CIP Programmes, Line-wise CTM data, then make the summary again.`);
  const files = [...new Set(have.map((x) => x.p.file).filter(Boolean))].join(', ');
  let y = rptFrame(pg, 'Production CTM · LN-4, LN-5, LN-6', mLong, `Source: month-wise CTM uploaded to the NME tracker${files ? ` (${files})` : ''}; values for the same line and month are averaged. CTM = module power ÷ sum of cell power, as reported in the production files. North average = mean of the lines that reported.`);
  y = rptHighlights(pg, y, hl);
  y = rptTiles(pg, y, [
    ...cur.map((x) => ({ label: x.l, value: x.p ? pctS(+x.p.ctm) : 'No data', vs: x.p ? 18 : 13, color: x.p ? RC.ink : RC.muted, mark: { 'LN-4': '#257de0', 'LN-5': '#f47230', 'LN-6': '#00b894' }[x.l], sub: x.p ? [x.prev ? `${sgn((x.p.ctm - x.prev.ctm) * 100)} pp vs ${monLabel(addMon(ym, -1))}` : 'no previous month', `FY ${fy} average ${pctS(x.avg)}`] : ['nothing uploaded'] })),
    { label: 'HYDERABAD AVERAGE', value: mean != null ? pctS(mean) : '–', mark: RC.brand, sub: best ? [`highest ${best.l}`, `lowest ${low.l}`] : [] },
  ], 62);
  // trend chart
  y = rptSec(pg, R_M, y, R_CW, 'CTM by month', `12 months to ${mLong}; a ring marks a BOM change`);
  const months = Array.from({ length: 12 }, (_, i) => addMon(ym, i - 11)), vals = pts.filter((p) => months.includes(p.month)).map((p) => +p.ctm);
  const ch = 170, cx0 = R_M + 34, cw = R_CW - 70, gw = cw / 12, colr = { 'LN-4': '#257de0', 'LN-5': '#f47230', 'LN-6': '#00b894' };
  if (vals.length) {
    const mn = Math.min(...vals), mx = Math.max(...vals), pad = Math.max(0.002, (mx - mn) * 0.15), sc = rptNice(mn - pad, mx + pad, 4), yv = (v) => y + ch - ((v - sc.lo) / (sc.hi - sc.lo)) * ch;
    pg.rect(cx0 + gw * 11, y - 2, gw, ch + 4, { fill: RC.b50 });
    for (let v = sc.lo; v <= sc.hi + 1e-9; v += sc.st) { pg.line(cx0, yv(v), cx0 + cw, yv(v), { color: RC.line2, lw: 0.5 }); pg.text(cx0 - 5, yv(v) + 2.5, `${(v * 100).toFixed(sc.st * 100 < 0.1 ? 2 : 1)} %`, { size: 6.4, color: RC.muted, align: 'right' }); }
    months.forEach((m, i) => pg.text(cx0 + gw * (i + 0.5), y + ch + 10, monLabel(m), { size: 6.4, color: m === ym ? RC.ink : RC.muted, bold: m === ym, align: 'center' }));
    PC_LINES.forEach((l) => {
      let seg = [];
      const flush = () => { pg.poly(seg, { color: colr[l], lw: 1.6 }); seg = []; };
      months.forEach((m, i) => { const p = at(l, m); if (p) seg.push([cx0 + gw * (i + 0.5), yv(+p.ctm)]); else flush(); });
      flush();
      months.forEach((m, i) => { const p = at(l, m); if (!p) return; const pr = at(l, addMon(m, -1)), chg = pr && (p.bom || []).join() && (pr.bom || []).join() && (p.bom || []).join() !== (pr.bom || []).join(); const X = cx0 + gw * (i + 0.5), Y = yv(+p.ctm); if (chg) pg.circle(X, Y, 4.6, { stroke: colr[l], lw: 0.9 }); pg.circle(X, Y, 2.3, { fill: colr[l] }); });
      const lastI = months.map((m, i) => (at(l, m) ? i : -1)).filter((i) => i >= 0).pop();
      if (lastI != null) pg.text(cx0 + gw * (lastI + 0.5) + 7, yv(+at(l, months[lastI]).ctm) + 2.5, l, { size: 6.8, bold: true, color: RC.ink });
    });
    y += ch + 24;
  } else { pg.text(R_M, y + 8, 'No production CTM in these 12 months.', { size: 7.6, color: RC.muted }); y += 20; }
  rptLegend(pg, R_M, y + 2, PC_LINES.map((l) => [l, colr[l], 'line'])); y += 16;
  // month table
  y = rptSec(pg, R_M, y, R_CW, `${mLong} by line`, 'BOM and PP numbers as found in the uploaded files');
  y = rptTable(pg, R_M, y, R_CW, [{ h: 'Line', w: 0.6 }, { h: 'CTM', w: 0.8, align: 'right' }, { h: `vs ${monLabel(addMon(ym, -1))}`, w: 0.85, align: 'right' }, { h: `vs FY ${fy} avg`, w: 0.9, align: 'right' }, { h: 'Values', w: 0.6, align: 'right' }, { h: 'BOM', w: 1.9 }, { h: 'PP', w: 1.6 }],
    cur.map((x) => x.p ? [{ v: x.l, b: true }, { v: pctS(+x.p.ctm), b: true, c: RC.ink }, x.prev ? { v: `${sgn((x.p.ctm - x.prev.ctm) * 100)} pp`, c: x.p.ctm >= x.prev.ctm ? RC.good : RC.bad } : '–', x.avg != null ? `${sgn((x.p.ctm - x.avg) * 100)} pp` : '–', String(x.p.n || '–'), (x.p.bom || []).join(', ') || '–', (x.p.pp || []).join(', ') || '–'] : [{ v: x.l, b: true }, { v: 'No data', c: RC.muted }, '', '', '', '', '']), { rh: 14 });
  // the financial year so far, month by month
  const fyMonths = []; for (let m = fyStart; m <= ym && fyMonths.length < 12; m = addMon(m, 1)) fyMonths.push(m);
  if (fyMonths.length > 1) {
    y = rptSec(pg, R_M, y + 4, R_CW, `FY ${fy} so far`, 'CTM by month and line; average of the months with data');
    y = rptTable(pg, R_M, y, R_CW, [{ h: 'Line', w: 0.9 }, ...fyMonths.map((m) => ({ h: monLabel(m), w: 1, align: 'right' })), { h: 'Average', w: 1.1, align: 'right' }],
      PC_LINES.map((l) => [{ v: l, b: true }, ...fyMonths.map((m) => { const p = at(l, m); return p ? { v: (p.ctm * 100).toFixed(2), b: m === ym, c: m === ym ? RC.ink : RC.ink2 } : { v: '–', c: RC.muted }; }), { v: fyAvg(l) != null ? (fyAvg(l) * 100).toFixed(2) : '–', b: true, c: RC.ink }]), { rh: 14, size: 7.4 });
  }
  // R&D CTM studies that bear on these lines
  const studies = STORE.all('ctm').map(ctmNorm).filter(Boolean);
  y = rptSec(pg, R_M, y + 4, R_CW, 'From R&D: CTM studies in evaluation', studies.length ? 'expected effect on module power, from the CTM model' : 'none recorded yet');
  studies.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, Math.max(0, Math.floor((RPT_H - 60 - y) / 12.5))).forEach((d) => {
    const rs = ctmRun(d), ctl = rs.find((x) => x.ctl) || rs[0], bst = rs.filter((x) => !x.ctl).sort((a, b) => b.res.pmod - a.res.pmod)[0];
    pg.text(R_M, y + 7, PDFK.fit(`${CTM_ITEMS[d.item].label} · ${d.recItem || d.rec}${d.vendor ? ` · ${d.vendor}` : ''}`, R_CW * 0.6, 7.4), { size: 7.4, color: RC.ink2 });
    pg.text(R_M + R_CW * 0.62, y + 7, PDFK.fit(bst ? `best: ${ctmCaseLabel(d, bst.c)}` : 'control only', R_CW * 0.26, 7.4), { size: 7.4, color: RC.muted });
    pg.text(R_M + R_CW, y + 7, bst ? `${sgn(bst.res.pmod - ctl.res.pmod)} W · ${sgn((bst.res.ctm - ctl.res.ctm) * 100)} pp` : '–', { size: 7.4, bold: true, color: bst && bst.res.pmod >= ctl.res.pmod ? RC.good : RC.bad, align: 'right' }); y += 12.5;
  });
  return pg;
}

// ---------- the dialog ----------
const RP_S = { nme: ['NME evaluations', 'NME_Evaluations'], ctm: ['Production CTM', 'Production_CTM'], pred: ['Prediction report', 'Prediction_Report'], full: ['Full summary', 'Full'] };
const rptPages = (sec, ym) => (sec === 'ctm' ? [rptCtm(ym)] : sec === 'pred' ? rptPred(ym) : sec === 'full' ? [rptNme(ym), rptCtm(ym), ...rptPred(ym)] : [rptNme(ym)]);
const RP = { sec: 'nme', ym: '', busy: false };
function rptMonths(sec) {
  if (sec === 'pred') return pdMonths();
  if (sec === 'ctm') { const ms = [...new Set(pcPoints().map((p) => p.month))].sort().reverse(); return ms; }
  const out = [], t = today().slice(0, 7); for (let i = 0; i < 24; i++) out.push(addMon(t, -i)); return out;
}
function rptDefault(sec) { const ms = rptMonths(sec); if (sec === 'pred') return ms[0] || today().slice(0, 7); if (sec === 'ctm') return ms[0] || addMon(today().slice(0, 7), -1); return addMon(today().slice(0, 7), -1); }
function openSummary(sec, from) {
  opener = from || opener; RP.sec = sec || 'nme'; RP.ym = rptDefault(RP.sec); RP.busy = false;
  renderSummary(); document.body.classList.add('md-open'); ($('#rp-dl') || $('#modal-root [data-close].rowbtn')).focus();
}
function renderSummary() {
  const ms = rptMonths(RP.sec); if (ms.length && !ms.includes(RP.ym)) RP.ym = ms[0];
  const pgs = rptPages(RP.sec, RP.ym || today().slice(0, 7));
  const cur = RP.ym === today().slice(0, 7);
  $('#modal-root').innerHTML = `<div class="bt-backdrop" data-close><div class="bt-modal" role="dialog" aria-modal="true" aria-labelledby="md-t" style="width:min(980px,100%)">
    <div class="bt-head"><div class="bt-ttl"><h2 id="md-t">Monthly summary</h2><div class="sub">For management · A4 · PDF</div></div><button type="button" class="rowbtn" data-close>Close</button></div>
    <div class="rp-tools"><div class="seg" aria-label="Section">${Object.entries(RP_S).map(([k, [l]]) => `<button type="button" data-rpsec="${k}" aria-pressed="${RP.sec === k}">${l}</button>`).join('')}</div>
      <label>Month <select id="rp-month">${(ms.length ? ms : [RP.ym]).map((m) => `<option value="${m}"${m === RP.ym ? ' selected' : ''}>${monLong(m)}${m === today().slice(0, 7) ? ' (so far)' : ''}</option>`).join('')}</select></label>
      <span class="sp"></span><button type="button" class="btn btn-primary" id="rp-dl"${RP.busy ? ' disabled' : ''}>${RP.busy ? 'Preparing…' : 'Download PDF'}</button></div>
    <div class="md-scroll"><div class="rp-stage">${pgs.map((pg) => `<div class="rp-sheet">${pg.svg(rptImages())}</div>`).join('')}</div>
    <p class="rp-note">${RP.sec === 'ctm' && !ms.length ? 'No production CTM is uploaded yet, so this page is empty: upload data under NPD &amp; CIP Programmes, Line-wise CTM data, first. ' : ''}${cur ? 'This month is not over: the figures run to today. ' : ''}The PDF is exactly ${pgs.length === 1 ? 'this page' : `these ${pgs.length} pages`}. Figures come from the data loaded in the tracker right now.</p></div></div></div>`;
  bindSummary(pgs);
}
function bindSummary(pgs) {
  const root = $('#modal-root');
  root.onchange = (e) => { if (e.target.id === 'rp-month') { RP.ym = e.target.value; renderSummary(); } };
  root.onclick = async (e) => {
    if (e.target.matches('.bt-backdrop') || e.target.closest('button[data-close]')) return closeModal();
    const s = e.target.closest('button[data-rpsec]'); if (s) { RP.sec = s.dataset.rpsec; RP.ym = rptDefault(RP.sec); return renderSummary(); }
    if (e.target.closest('#rp-dl') && !RP.busy) {
      const name = `${RP_S[RP.sec][1]}_Monthly_Summary_${RP.ym}.pdf`;
      RP.busy = true; const b = $('#rp-dl'); b.disabled = true; b.textContent = 'Preparing…';
      try { const bytes = await momPdf(pgs, `${RP_S[RP.sec][0]} · ${monLong(RP.ym)}`); await saveFile(name, bytes, 'application/pdf'); }
      catch (err) { toast(`Couldn’t make the PDF: ${err && err.message ? err.message : err}`); }
      RP.busy = false; if ($('#rp-dl')) { $('#rp-dl').disabled = false; $('#rp-dl').textContent = 'Download PDF'; }
    }
  };
}
// Saving a file: the claude.ai downloads capability, or an ordinary browser download elsewhere.
const dlReady = (async () => { try { return window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch { return null; } })();
async function saveFile(filename, bytes, type) {
  const dl = await dlReady;
  if (dl) {
    try { await dl.save({ filename, data: new Blob([bytes], { type }) }); toast(`${filename} saved.`); return; }
    catch (e) {
      const c = String((e && (e.code || e.name || e.message)) || '');
      if (/declin|cancel|abort|denied|reject/i.test(c)) return toast('Download cancelled.');
      try { await dl.save({ filename, data: bytes }); toast(`${filename} saved.`); return; } catch (e2) { const c2 = String((e2 && (e2.code || e2.message)) || ''); if (/declin|cancel|abort|denied|reject/i.test(c2)) return toast('Download cancelled.'); throw e2; }
    }
  }
  if (window.claude && !window.__NME_LOCAL__) { toast('Downloads aren’t available in this view. Open the tracker on claude.ai while signed in.'); return; }
  const url = URL.createObjectURL(new Blob([bytes], { type })), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(`${filename} downloaded.`);
}
document.addEventListener('click', (e) => { const b = e.target.closest('button[data-summary]'); if (b && !b.closest('#modal-root')) openSummary(b.dataset.summary, b); });
