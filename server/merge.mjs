// The page's own merge rules (src/merge.js), so page and server can't drift apart.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.mjs';
export const MERGE = new Function(`${fs.readFileSync(path.join(ROOT, 'src', 'merge.js'), 'utf8')};return MERGE;`)();
