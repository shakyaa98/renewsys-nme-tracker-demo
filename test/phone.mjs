// Which devices get the phone layout: src/lab/phone.js run against made-up browsers, and the page that carries it.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { buildLab, labSignInPage } from '../server/pages.mjs';
const src = fs.readFileSync(path.join(ROOT, 'src', 'lab', 'phone.js'), 'utf8'); let n = 0, bad = 0;
const ok = (c, l, x = '') => { if (c) n++; else bad++; console.log(`${c ? '✓' : '✗ FAIL'} ${l}${c ? '' : `  ${x}`}`); };
function run({ ua, w, h, sw = w, sh = h, touch = 0, uad }) {
  const cls = new Set(), root = { dataset: {}, classList: { toggle: (k, on) => (on ? cls.add(k) : cls.delete(k)), contains: (k) => cls.has(k) } };
  const g = { navigator: { userAgent: ua, maxTouchPoints: touch, userAgentData: uad }, screen: { width: sw, height: sh }, innerWidth: w, innerHeight: h, console, setTimeout, clearTimeout, addEventListener() {}, document: { documentElement: root, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} } };
  g.window = g; vm.runInNewContext(src, g); return `${root.dataset.os || '-'} ${root.dataset.device} ${cls.has('phone') ? 'phone' : 'full'}${cls.has('flat') ? ' flat' : ''}`;
}
const IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1', AN = 'Mozilla/5.0 (Linux; Android 16; CPH2645) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19.0 Safari/605.1.15', WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36';
for (const [l, b, want] of [
  ['iPhone upright', { ua: IP, w: 402, h: 760, sw: 402, sh: 874, touch: 5 }, 'ios phone phone'],
  ['iPhone sideways', { ua: IP, w: 874, h: 380, sw: 402, sh: 874, touch: 5 }, 'ios phone phone flat'],
  ['iPhone asking for the desktop site', { ua: MAC, w: 980, h: 1800, sw: 402, sh: 874, touch: 5 }, 'ios phone phone'],
  ['Android phone upright', { ua: AN, w: 412, h: 800, sw: 412, sh: 915, touch: 5 }, 'android phone phone'],
  ['Android phone sideways', { ua: AN, w: 915, h: 380, sw: 915, sh: 412, touch: 5 }, 'android phone phone flat'],
  ['Android named only by the newer browser field', { ua: 'Mozilla/5.0', w: 412, h: 800, touch: 5, uad: { platform: 'Android' } }, 'android phone phone'],
  ['iPad', { ua: MAC, w: 820, h: 1100, sw: 820, sh: 1180, touch: 5 }, 'ios tablet full'],
  ['Android tablet', { ua: AN.replace('Mobile ', ''), w: 800, h: 1200, touch: 5 }, 'android tablet full'],
  ['Mac', { ua: MAC, w: 1440, h: 800, sw: 1512, sh: 982 }, '- desktop full'],
  ['Windows laptop with a touch screen', { ua: WIN, w: 1366, h: 700, sw: 1366, sh: 768, touch: 10 }, '- desktop full'],
  ['narrow window on a computer', { ua: WIN, w: 600, h: 900, sw: 1920, sh: 1080 }, '- desktop phone'],
]) { const got = run(b); ok(got === want, l, got); }
const page = buildLab({}), sign = labSignInPage('/nme', {});
ok(page.includes('__LX_DEV__') && page.includes('.phone nav.views'), 'the section carries the phone layout'); ok(sign.includes('__LX_DEV__'), 'so does its sign-in page');
ok(page.indexOf('window.__LX_DEV__ = DEV') < page.indexOf('const vizW'), 'the device is known before the first chart is drawn');
console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
