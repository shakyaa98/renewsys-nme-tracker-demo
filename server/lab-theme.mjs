// Gives the lab edition its dark theme without a second set of styles: every fixed light-theme colour in the tracker's
// CSS and SVG becomes light-dark(<as it is>, <its dark counterpart>), and the page's color-scheme picks one.
// White text on a coloured ground, and mid-tone colours that read on both grounds, stay as they are.
const hexRe = /#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/gi;
const full = (h) => { const x = h.replace('#', ''); return (x.length === 3 ? [...x].map((c) => c + c).join('') : x).toLowerCase(); };
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
function toLch(hex) {
  const n = parseInt(full(hex), 16), r = lin((n >> 16) / 255), g = lin(((n >> 8) & 255) / 255), b = lin((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function toHex([L, C, H]) {
  for (let c = C; c >= 0; c -= 0.005) {
    const A = c * Math.cos(H), B = c * Math.sin(H), l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (rgb.every((v) => v >= -0.001 && v <= 1.001) || c < 0.005) return `#${rgb.map((v) => Math.round(gam(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
  return '#808080';
}
const NAVY = (270 * Math.PI) / 180;
// role: 'text' (color, and dark fills of SVG text) or 'paint' (backgrounds, borders, strokes)
export function darkOf(hex, role) {
  const [L, C, H] = toLch(hex);
  if (role === 'text') { if (L > 0.72) return null; return C < 0.05 ? toHex([Math.min(0.94, 1.12 - L * 0.78), 0.022, NAVY]) : toHex([0.8, Math.min(0.14, C + 0.02), H]); }
  if (L > 0.985) return '#14192f';
  if (L > 0.86) return C < 0.03 ? toHex([0.235 + (1 - L) * 0.85, 0.035, NAVY]) : toHex([0.27 + (1 - L) * 0.7, Math.min(0.075, C + 0.03), H]);
  if (L > 0.7 && C < 0.05) return toHex([0.47, 0.03, NAVY]);
  return null;
}
const pair = (hex, role) => { const d = darkOf(hex, role); return d ? `light-dark(${hex},${d})` : hex; };
export function cssDark(css) {
  return css.replace(/([a-z-]+)\s*:\s*([^;{}]*#[0-9a-f]{3,6}[^;{}]*)/gi, (all, prop, val) => {
    if (/light-dark|url\(/.test(val)) return all;
    const p = prop.toLowerCase();
    if (!/^(color|fill|stroke|background|background-color|border|border-(top|right|bottom|left)|border-color|border-(top|right|bottom|left)-color|box-shadow|outline)$/.test(p)) return all;
    return `${prop}:${val.replace(hexRe, (h) => pair(h, p === 'color' ? 'text' : 'paint'))}`;
  });
}
// SVG drawn by the page's scripts: fill="#…" and stroke="#…" attributes, and the colour argument of text helpers.
export function svgDark(js) {
  return js.replace(/\b(fill|stroke)="(#[0-9a-f]{3,6})"/gi, (all, a, h) => { const [L] = toLch(h); return `${a}="${pair(h, L < 0.6 ? 'text' : 'paint')}"`; })
    .replace(/'(#0A2A3C|#567080|#2B4656)'/g, (all, h) => `'${pair(h, 'text')}'`)
    .replace(/: '(#D5E2E9)'/g, (all, h) => `: '${pair(h, 'paint')}'`);
}
