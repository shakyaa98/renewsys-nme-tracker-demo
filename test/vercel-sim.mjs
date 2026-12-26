// Runs api/index.mjs the way Vercel calls it (every path rewritten to /api/index?__p=<path>), for npm test.
// Start it from the folder that holds api/: node test/vercel-sim.mjs  (PORT, SESSION_SECRET and the rest from the env)
import http from 'node:http';
process.env.VERCEL = '1';
const { default: handle } = await import(new URL('../api/index.mjs', import.meta.url));
const port = Number(process.env.PORT || 8000);
http.createServer((req, res) => {
  if (/^\/(runtime\.js|assets\/)/.test(req.url)) return handle(req, res); // Vercel would serve these from public/
  const u = new URL(req.url, 'http://x'); const q = new URLSearchParams(u.search); q.set('__p', u.pathname);
  req.url = `/api/index?${q}`;
  handle(req, res);
}).listen(port, '127.0.0.1', () => console.log(`NME Tracker (Vercel simulation) is running on ${port}`));
