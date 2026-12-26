// Settings: read once from .env (next to package.json) and the environment. The environment wins.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) { // Notepad may add a BOM
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

export const env = (k, d = '') => String(process.env[k] ?? d).trim();
export const list = (k) => env(k).split(',').map((s) => s.trim()).filter(Boolean);

export const PORT = Number(env('PORT', '8000'));
// On Vercel the server runs as one function (api/index.mjs); files outside /tmp are read-only there.
export const IS_VERCEL = !!process.env.VERCEL;
// 127.0.0.1 keeps the site on this computer. Use 0.0.0.0 only behind your own firewall or reverse proxy.
export const HOST = env('HOST', '127.0.0.1');
export const BASE_URL = (env('APP_BASE_URL') || (env('VERCEL_PROJECT_PRODUCTION_URL') ? `https://${env('VERCEL_PROJECT_PRODUCTION_URL')}` : `http://localhost:${PORT}`)).replace(/\/+$/, '');
export const SECURE_COOKIES = BASE_URL.startsWith('https://') || IS_VERCEL;
export const DATA_DIR = path.resolve(ROOT, env('DATA_DIR', 'data'));
// data/private on your own computer; on Vercel only /tmp is writable (and it is per instance, so nothing there must matter).
export const PRIVATE_DIR = IS_VERCEL ? '/tmp/nme-private' : path.join(DATA_DIR, 'private');

// Microsoft Entra ID (the same app registration as the Certification dashboard can be used; add this site's
// redirect URI to it: <APP_BASE_URL>/auth/callback).
export const SSO = {
  tenant: env('AZURE_AD_TENANT_ID') || 'example.com',
  clientId: env('AZURE_AD_CLIENT_ID'),
  clientSecret: env('AZURE_AD_CLIENT_SECRET'),
  authority: env('AUTHORITY_BASE', 'https://login.microsoftonline.com').replace(/\/+$/, ''),
};
export const ssoEnabled = () => !!(SSO.clientId && SSO.clientSecret);
// auto: ask Microsoft for OneDrive read access at sign-in, and stop asking if the tenant refuses it.
// on: always ask. off: never ask (the tracker then shows its saved snapshot).
export const ONEDRIVE_LIVE = ['on', 'off'].includes(env('ONEDRIVE_LIVE').toLowerCase()) ? env('ONEDRIVE_LIVE').toLowerCase() : 'auto';
export const GRAPH_BASE = env('GRAPH_BASE', 'https://graph.microsoft.com/v1.0').replace(/\/+$/, '');

export const altLoginEnabled = () => env('ALT_LOGIN_ENABLED', 'true').toLowerCase() !== 'false';
export const SESSION_HOURS = Number(env('SESSION_HOURS', '12')) || 12;

export const AGENT = { key: env('ANTHROPIC_API_KEY'), model: env('AGENT_MODEL', 'claude-sonnet-5-5'), base: env('ANTHROPIC_BASE_URL', 'https://api.anthropic.com').replace(/\/+$/, '') };

export const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch { return 'unknown'; } })();
