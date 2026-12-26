// Small file store for what the server must remember between restarts, all inside data/private/:
// the session key, personal passwords (encrypted), Microsoft tokens for OneDrive reading (encrypted), the sign-in log.
// Back up data/private/ with the rest of data/. Never email it or commit it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PRIVATE_DIR, IS_VERCEL, env } from './config.mjs';

fs.mkdirSync(PRIVATE_DIR, { recursive: true, mode: 0o700 });

const file = (name) => path.join(PRIVATE_DIR, `${name}.json`);
let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn));

export function readJSON(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}
// Writes go one at a time and replace the file in one step, so a crash never leaves half a file.
export const writeJSON = (name, data) => serial(() => {
  const f = file(name), tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600, flush: true });
  fs.renameSync(tmp, f);
});
export const update = (name, fallback, fn) => serial(() => {
  const cur = readJSON(name, fallback), next = fn(cur) ?? cur;
  const f = file(name), tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 1), { mode: 0o600, flush: true });
  fs.renameSync(tmp, f);
  return next;
});

// For records that must never be lost: a file that is there but can't be read stops the work instead of counting as empty,
// so a damaged file is never overwritten. Restore it from the backup of data/private/.
export function readStrict(name, fallback) {
  const f = file(name); if (!fs.existsSync(f)) return fallback;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw Object.assign(new Error(`${name}.json on the server is damaged. Nothing was saved. Restore it from the backup of data/private.`), { status: 500, code: 'damaged' }); }
}
export const updateStrict = (name, fallback, fn) => serial(() => {
  const next = fn(readStrict(name, fallback)), f = file(name), tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 1), { mode: 0o600, flush: true });
  fs.renameSync(tmp, f);
  return next;
});
export const logLine = (name, entry) => { try { fs.appendFileSync(path.join(PRIVATE_DIR, `${name}.log`), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', { mode: 0o600 }); } catch {} };

// Session signing key: SESSION_SECRET if set, otherwise made once and kept in data/private/secret.json.
let secret = null;
export function secretKey() {
  if (secret) return secret;
  if (env('SESSION_SECRET')) return (secret = env('SESSION_SECRET'));
  if (IS_VERCEL) throw new Error('SESSION_SECRET is not set in the Vercel project settings');
  let s = readJSON('secret', null);
  if (!s || !s.key) {
    s = { key: crypto.randomBytes(48).toString('base64url'), made: new Date().toISOString() };
    fs.writeFileSync(file('secret'), JSON.stringify(s), { mode: 0o600 });
  }
  return (secret = s.key);
}

const aesKey = (purpose) => crypto.createHash('sha256').update(`nme:${purpose}:${secretKey()}`).digest();
export function encrypt(purpose, text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', aesKey(purpose), iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64url')).join('.');
}
export function decrypt(purpose, value) {
  const [iv, tag, ct] = String(value).split('.').map((x) => Buffer.from(x, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', aesKey(purpose), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

export function logSignIn(entry) {
  console.log(`[sign-in] ${JSON.stringify(entry)}`); // Vercel keeps these in the project's runtime logs
  if (IS_VERCEL) return;
  try { fs.appendFileSync(path.join(PRIVATE_DIR, 'signins.log'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', { mode: 0o600 }); } catch {}
}
