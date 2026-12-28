// Builds the two pages from src/ and data/. The server rebuilds them by itself whenever one of these files changes,
// so editing src/tracker.html or replacing a file in data/ only needs a browser refresh.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA_DIR } from './config.mjs';
import { cssDark, svgDark } from './lab-theme.mjs';

const F = {
  tracker: path.join(ROOT, 'src', 'tracker.html'),
  ctmModel: path.join(ROOT, 'src', 'ctm-model.js'),
  ctmJs: path.join(ROOT, 'src', 'ctm.js'),
  ctmCss: path.join(ROOT, 'src', 'ctm.css'),
  segJs: path.join(ROOT, 'src', 'segview.js'),
  mindmapJs: path.join(ROOT, 'src', 'mindmap.js'),
  progressJs: path.join(ROOT, 'src', 'progress.js'),
  deletionJs: path.join(ROOT, 'src', 'deletion.js'),
  mergeJs: path.join(ROOT, 'src', 'merge.js'),
  sharedJs: path.join(ROOT, 'src', 'shared.js'),
  evalsetJs: path.join(ROOT, 'src', 'evalset.js'),
  knowsJs: path.join(ROOT, 'src', 'knows.js'),
  officeJs: path.join(ROOT, 'src', 'office.js'),
  ppbomJs: path.join(ROOT, 'src', 'ppbom.js'),
  predictJs: path.join(ROOT, 'src', 'predict.js'),
  pduiJs: path.join(ROOT, 'src', 'pdui.js'),
  actionsJs: path.join(ROOT, 'src', 'actions.js'),
  exportsJs: path.join(ROOT, 'src', 'exports.js'),
  ctmBook: path.join(ROOT, 'src', 'ctm-book.js'),
  ctmDefault: path.join(ROOT, 'src', 'ctm-default.json'),
  engineJs: path.join(ROOT, 'src', 'engine.js'),
  npdJs: path.join(ROOT, 'src', 'npd.js'),
  plcJs: path.join(ROOT, 'src', 'plc.js'),
  dsgJs: path.join(ROOT, 'src', 'dsg.js'),
  mxtreeJs: path.join(ROOT, 'src', 'mxtree.js'),
  dctmJs: path.join(ROOT, 'src', 'dctm.js'),
  pctJs: path.join(ROOT, 'src', 'pctree.js'),
  pctCss: path.join(ROOT, 'src', 'pctree.css'),
  binsJs: path.join(ROOT, 'src', 'bins.js'),
  binsCss: path.join(ROOT, 'src', 'bins.css'),
  meetingJs: path.join(ROOT, 'src', 'meeting.js'),
  momJs: path.join(ROOT, 'src', 'mom.js'),
  dctmData: path.join(ROOT, 'src', 'daily-ctm.json'),
  reportJs: path.join(ROOT, 'src', 'report.js'),
  extraCss: path.join(ROOT, 'src', 'extras.css'),
  lookCss: path.join(ROOT, 'src', 'look.css'),
  modviewJs: path.join(ROOT, 'src', 'modview.js'),
  font: path.join(ROOT, 'web', 'assets', 'anek-latin.woff2'),
  labCss: path.join(ROOT, 'src', 'lab', 'lab.css'),
  labShell: path.join(ROOT, 'src', 'lab', 'shell.js'),
  labPhone: path.join(ROOT, 'src', 'lab', 'phone.js'),
  labPhoneCss: path.join(ROOT, 'src', 'lab', 'phone.css'),
  labFeed: path.join(ROOT, 'src', 'lab', 'feed.js'),
  labMemo: path.join(ROOT, 'src', 'lab', 'memo.js'),
  labRequests: path.join(ROOT, 'src', 'lab', 'requests.js'),
  labTheme: path.join(ROOT, 'src', 'lab', 'theme.js'),
  labLoginLive: path.join(ROOT, 'src', 'lab', 'login-live.js'),
  labLogin: path.join(ROOT, 'src', 'lab', 'login.js'),
  labLoginCss: path.join(ROOT, 'src', 'lab', 'login.css'),
  labLoginDemo: path.join(ROOT, 'src', 'lab', 'login-demo.js'),
  login: path.join(ROOT, 'src', 'login.html'),
  stack: path.join(ROOT, 'src', 'cover-stack.svg'),
  logo: path.join(ROOT, 'web', 'assets', 'rs-logo.png'),
  lab: path.join(DATA_DIR, 'lab_page.json'),
  grn: path.join(DATA_DIR, 'grn_snapshot.json'),
};
// JSON placed inside a <script>: no "</" and no line separators that end a JS string.
const inScript = (obj) => JSON.stringify(obj).replace(/<\//g, '<\\/').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
// A big file may also be stored as parts next to it (name.part01, name.part02, …): the Vercel upload splits large files.
const partsOf = (f) => { try { return fs.readdirSync(path.dirname(f)).filter((n) => n.startsWith(path.basename(f) + '.part')).sort().map((n) => path.join(path.dirname(f), n)); } catch { return []; } };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : partsOf(f).map((p) => fs.readFileSync(p, 'utf8')).join(''));
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return partsOf(f).map((p) => fs.statSync(p).mtimeMs).join(','); } };

function readData() {
  const lab = JSON.parse(read(F.lab)), grn = JSON.parse(read(F.grn));
  if (!Array.isArray(lab.P) || !Array.isArray(lab.M)) throw new Error('data/lab_page.json has no P (projects) or M (materials) list');
  if (typeof grn.text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(grn.read || '')) throw new Error('data/grn_snapshot.json needs { "read": "YYYY-MM-DD", "text": "..." }');
  return { lab, grn };
}

// Files added since: their place in src/tracker.html is /*__NAME__*/.
const MORE = { MERGE_JS: 'mergeJs', SHARED_JS: 'sharedJs', EVALSET_JS: 'evalsetJs', KNOWS_JS: 'knowsJs', OFFICE_JS: 'officeJs', PPBOM_JS: 'ppbomJs', PREDICT_JS: 'predictJs', PDUI_JS: 'pduiJs', ACTIONS_JS: 'actionsJs', EXPORTS_JS: 'exportsJs', CTMBOOK_JS: 'ctmBook', CTMDEFAULT_JS: 'ctmDefault', ENGINE_JS: 'engineJs' };
export function build(tx = (k, text) => text) { // tx: lets the lab edition adapt a source file before it goes in
  const rd = (k) => tx(k, read(F[k]));
  const logo = fs.readFileSync(F.logo).toString('base64');
  const { lab, grn } = readData();
  // The CTM study and Production CTM code live in their own files (src/ctm-model.js, src/ctm.js, src/ctm.css).
  let tracker = read(F.tracker).split('__LOGO__').join(logo).replace('__LAB__', () => inScript(lab)).replace('__GRN__', () => inScript(grn))
    .replace('/*__CTM_CSS__*/', () => rd('ctmCss')).replace('/*__BINS_CSS__*/', () => rd('binsCss')).replace('/*__BINS_JS__*/', () => rd('binsJs')).replace('/*__PCT_CSS__*/', () => rd('pctCss')).replace('/*__PCT_JS__*/', () => rd('pctJs')).replace('/*__CTM_MODEL__*/', () => rd('ctmModel')).replace('/*__CTM_JS__*/', () => rd('ctmJs'))
    .replace('/*__SEG_JS__*/', () => rd('segJs')).replace('/*__MINDMAP_JS__*/', () => rd('mindmapJs')).replace('/*__PROGRESS_JS__*/', () => rd('progressJs')).replace('/*__DELETION_JS__*/', () => rd('deletionJs')).replace('/*__DSG_JS__*/', () => rd('dsgJs')).replace('/*__PLC_JS__*/', () => rd('plcJs')).replace('/*__MXTREE_JS__*/', () => rd('mxtreeJs')).replace('/*__DCTM_JS__*/', () => rd('dctmJs')).replace('/*__MEETING_JS__*/', () => rd('meetingJs')).replace('/*__MOM_JS__*/', () => rd('momJs')).replace('/*__DCTM_DATA__*/ null', () => rd('dctmData').trim()).replace('/*__NPD_JS__*/', () => rd('npdJs')).replace('/*__REPORT_JS__*/', () => rd('reportJs')).replace('/*__EXTRA_CSS__*/', () => rd('extraCss')).replace('/*__MODVIEW_JS__*/', () => rd('modviewJs')).replace('/*__LOOK_CSS__*/', () => rd('lookCss').replace('__FONT__', fs.readFileSync(F.font).toString('base64')));
  for (const [k, v] of Object.entries(MORE)) { if (!tracker.includes(`/*__${k}__*/`)) throw new Error(`src/tracker.html has no place for ${k}`); tracker = tracker.replace(`/*__${k}__*/`, () => rd(v)); }
  for (const k of ['__LAB__', '__GRN__', '/*__CTM_CSS__*/', '/*__CTM_MODEL__*/', '/*__CTM_JS__*/', '/*__SEG_JS__*/', '/*__MINDMAP_JS__*/', '/*__PROGRESS_JS__*/', '/*__DELETION_JS__*/', '/*__MOM_JS__*/', '/*__MEETING_JS__*/', '/*__DCTM_JS__*/', '/*__BINS_JS__*/', '/*__BINS_CSS__*/', '/*__PCT_JS__*/', '/*__PCT_CSS__*/', '/*__DCTM_DATA__*/', '/*__MXTREE_JS__*/', '/*__DSG_JS__*/', '/*__PLC_JS__*/', '/*__NPD_JS__*/', '/*__REPORT_JS__*/', '/*__EXTRA_CSS__*/', '/*__MODVIEW_JS__*/', '/*__LOOK_CSS__*/', '__FONT__']) if (tracker.includes(k)) throw new Error(`src/tracker.html still has ${k} after the build`);
  const login = read(F.login).split('__LOGO__').join(logo).replace('__STACK__', () => read(F.stack));
  return { tracker, login, stats: { labProjects: lab.P.length, labRecords: lab.M.length, grnRead: grn.read, labRead: lab.read } };
}

let cache = { key: '', pages: null, error: null };
const stamp = () => Object.values(F).map(mtime).join('|');
export function pages() {
  const key = stamp();
  if (key !== cache.key) {
    try { cache = { key, pages: build(), error: null }; }
    catch (e) {
      console.error(`[pages] rebuild failed, keeping the last good pages: ${e.message}`);
      cache = { key, pages: cache.pages, error: e.message };
      if (!cache.pages) throw e;
    }
  }
  return cache.pages;
}
export const lastBuildError = () => cache.error;

// ---------- the edition that lives inside Example Lab ----------
// Same page, features and data as the tracker; src/lab/ adds the lab's look (light and dark), its frame and the link to
// the lab's module register. shell: draw the lab's menu and top bar around it (the preview); inside the lab dashboard the
// host draws them, so shell is false.
const LAB_JS = { npdJs: 1, mindmapJs: 1, mxtreeJs: 1, dctmJs: 1, ctmJs: 1, pctJs: 1 };
const LAB_STATUS = [['#B4C7D3', '#8A97AB'], ['#00AEEF', '#2F7BFF'], ['#1F6391', '#6365F3'], ['#0aac23', '#17A673'], ['#0AAC23', '#17A673'], ['#f2a600', '#F49E0C'], ['#dc3c3d', '#EF4444']];
// signIn: 'demo' puts the sign-in sequence in front of the section, with made-up accounts (preview only)
export function buildLab({ shell = false, tabs = '', signIn = '' } = {}) {
  // status colours of the lab: running blue, completed indigo, passed green, pending grey, failed red
  const recolour = (js) => LAB_STATUS.reduce((a, [x, y]) => a.split(`'${x}'`).join(`'${y}'`), js);
  let t = build((k, text) => (LAB_JS[k] ? svgDark(recolour(text)) : recolour(text))).tracker;
  t = recolour(t).replace(/<style>([\s\S]*?)<\/style>/g, (all, css) => `<style>${cssDark(css)}</style>`);
  // the lab styles must come after the page's own, which sit in the body
  t = t.replace(/(<div id="modal-root"><\/div>)/, (m) => `<style>${read(F.labCss)}\n${read(F.labPhoneCss)}</style>\n${m}`);
  t = t.replace(/<body>/, () => `<body class="lab-ed${shell ? ' lab-shell' : ' lab-embed'}">\n<script>${read(F.labTheme)}</script>\n<script>${read(F.labShell).replace('__TABS__', tabs)}\n${read(F.labPhone)}</script>`);
  if (signIn === 'demo') {
    const js = `${read(F.labLogin)}\n${read(F.labLoginDemo)}`.split('__LOGO__').join(fs.readFileSync(F.logo).toString('base64')).replace('__STACK__', () => read(F.stack));
    t = t.replace(/(<body[^>]*>\n<script>[\s\S]*?<\/script>\n<script>[\s\S]*?<\/script>)/, (m) => `${m}\n<style>${read(F.labLoginCss)}</style>\n<script>{\n${js}\n}</script>`);
  }
  t = t.replace('initSource(); renderChat(); renderPc(); renderNpd();', () => `${read(F.labFeed)}\n${read(F.labMemo).replace(/^export /gm, '')}\n${read(F.labRequests)}\ninitSource(); renderChat(); renderPc(); renderNpd(); labStart();`);
  return t;
}
// The section's own sign-in page inside the lab's frame. c: { sso, alt, e } what is set up, and why the person is here.
export function labSignInPage(base, c = {}) {
  const js = read(F.labLogin).split('__LOGO__').join(fs.readFileSync(F.logo).toString('base64')).replace('__STACK__', () => read(F.stack));
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Sign in · Material Evaluation</title>
<style>${read(F.labCss)}\n${read(F.labPhoneCss)}\n${read(F.labLoginCss)}</style></head><body class="lab-ed lab-embed sgn-page"><script>${read(F.labTheme)}\n${read(F.labPhone)}</script>
<button type="button" class="lx-theme">🌓</button><main id="sgn-main"></main>
<script>window.__NME_BASE__=${inScript(base)};window.__NME_SIGNIN__=${inScript(c)};document.querySelector('.lx-theme').addEventListener('click',()=>window.__LX_THEME__.flip());window.__LX_THEME__.paint();</script>
<script>{\n${js}\n${read(F.labLoginLive)}\n}</script></body></html>`;
}
let labCache = { key: '', page: '' };
export function labPage(user, base, opts = {}) {
  const key = `${stamp()}|${JSON.stringify(opts)}`;
  if (key !== labCache.key) labCache = { key, page: buildLab(opts) };
  const head = `<script>window.__NME_USER__=${inScript(user)};window.__NME_BASE__=${inScript(base)};</script>\n<script src="${base}/runtime.js"></script>\n`;
  return labCache.page.replace(/<meta charset="utf-8">\n?/i, (m) => m + head);
}

// The tracker as served to a signed-in person: who they are, and the small runtime that connects the page to this server.
export function trackerFor(user) {
  const head = `<script>window.__NME_USER__=${inScript(user)};</script>\n<script src="/runtime.js"></script>\n`;
  return pages().tracker.replace(/<meta charset="utf-8">\n?/i, (m) => m + head);
}
