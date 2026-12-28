// Writes dist/lab-preview.html: the lab edition as one page, with a drawing of the lab's menu around it, to look at
// without a server. Inside the lab, server/server.mjs with LAB_MODE=1 serves the section itself.
//   --bins     three example BOMs in "Power bins and BOM forecast", and the page opens there
//   --months   the same, but the page opens at the month-by-month mind map
//   --npd      the same, but the page opens at the NPD window
//   --ev       the same, but the page opens at NME Evaluations
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { buildLab } from '../server/pages.mjs';
import { peopleList } from '../server/shared.mjs';
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const META = '<meta name="claude:search" content="Preview of a materials evaluation section inside a reliability lab dashboard. Five tabs: overview, evaluations as a tree with test steps, NPD and CIP programmes with line CTM charts and a power bin forecast by BOM, a qualification matrix and standards. Dark navy with blue gradients, a left menu and a light theme. Also called the NME lab edition.">';
let p = buildLab({ shell: true }).replace(/<meta name="claude:search"[^>]*>\s*/, '').replace(/<title>[^<]*<\/title>/, `<title>NME in the lab dashboard</title>${META}`);
const EV = process.argv.includes('--ev'), NPD = EV || process.argv.includes('--npd'), START = process.argv.includes('--months') ? 'pct-card' : 'bn-root';
if (NPD) p = p.replace('const BN_EXAMPLE = false;', 'const BN_EXAMPLE = true;').replace('</body>', `<script>addEventListener('load', () => document.getElementById('${EV ? 'vt-ev' : 'vt-npd'}').click());</script></body>`);
else if (process.argv.includes('--bins') || START === 'pct-card') {
  p = p.replace('const BN_EXAMPLE = false;', 'const BN_EXAMPLE = true;');
  p = p.replace('</body>', `<script>addEventListener('load', () => { document.getElementById('vt-npd').click(); document.querySelector('[data-npd=ctm]').click(); const go = () => { const b = document.getElementById('${START}'); if (b && window.__LX_SHOW__) window.__LX_SHOW__(b); if (b) scrollTo(0, b.getBoundingClientRect().top + scrollY - 150); }; go(); setTimeout(go, 400); });</script>\n</body>`);
}
p = p.replace(/<body[^>]*>/, (m) => `${m}\n<script>window.__NME_PEOPLE__=${JSON.stringify(peopleList())};window.__NME_CTM_FILE__=${JSON.stringify(fs.readFileSync(path.join(ROOT, 'data', 'ctm', 'CTM_Fundamentals_Model.xlsx')).toString('base64'))};window.__NME_FORMATS__=${JSON.stringify(Object.fromEntries(['03', '04', '05', '06', '07', '08'].filter((n) => fs.existsSync(path.join(ROOT, 'data', 'formats', `${n}.docx`))).map((n) => [n, fs.readFileSync(path.join(ROOT, 'data', 'formats', `${n}.docx`)).toString('base64')])))};</script>`);
fs.writeFileSync(path.join(ROOT, 'dist', 'lab-preview.html'), p);
console.log(`dist/lab-preview.html written (${(p.length / 1024).toFixed(0)} KB)`);
