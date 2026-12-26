// Writes dist/sign-in-preview.html: the lab's menu, the sign-in sequence with made-up accounts, then the section.
// Keep it as a file to look at; it is not for a server.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { buildLab } from '../server/pages.mjs';
import { peopleList } from '../server/shared.mjs';
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const p = buildLab({ shell: true, signIn: 'demo' }).replace(/<meta name="claude:search"[^>]*>\s*/, '').replace(/<title>[^<]*<\/title>/, '<title>Preview: Material Evaluation sign-in</title><meta name="robots" content="noindex">');
fs.writeFileSync(path.join(ROOT, 'dist', 'sign-in-preview.html'), p.replace(/<body[^>]*>/, (m) => `${m}\n<script>window.__NME_PEOPLE__=${JSON.stringify(peopleList())};window.__NME_CTM_FILE__=${JSON.stringify(fs.readFileSync(path.join(ROOT, 'data', 'ctm', 'CTM_Fundamentals_Model.xlsx')).toString('base64'))};window.__NME_FORMATS__=${JSON.stringify(Object.fromEntries(['03', '04', '05', '06', '07', '08'].filter((n) => fs.existsSync(path.join(ROOT, 'data', 'formats', `${n}.docx`))).map((n) => [n, fs.readFileSync(path.join(ROOT, 'data', 'formats', `${n}.docx`)).toString('base64')])))};</script>`)); console.log(`dist/sign-in-preview.html written (${(p.length / 1024).toFixed(0)} KB)`);
