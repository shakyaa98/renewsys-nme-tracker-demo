// Writes the pages to dist/ without starting the server:
//   dist/tracker-claude-artifact.html  the tracker as one self-contained page, for updating the claude.ai artifact
//   dist/login-preview.html            the sign-in page (needs the server to actually sign in)
// The server itself does not need this: it builds the pages from src/ and data/ on the fly.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { build } from '../server/pages.mjs';

const out = path.join(ROOT, 'dist');
fs.mkdirSync(out, { recursive: true });
const p = build();
fs.writeFileSync(path.join(out, 'tracker-claude-artifact.html'), p.tracker);
fs.writeFileSync(path.join(out, 'login-preview.html'), p.login);
console.log(`dist/ written: tracker (${(p.tracker.length / 1024).toFixed(0)} KB; GRN snapshot ${p.stats.grnRead}, lab ${p.stats.labProjects} projects / ${p.stats.labRecords} evaluations) and sign-in page.`);
