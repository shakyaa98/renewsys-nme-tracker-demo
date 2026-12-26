// Example Solar New Material Evaluation & BOM Revision Tracker on your own computer.
// Start it with `npm start` (Windows: double-click start-windows.cmd), then open http://localhost:8000.
// Settings come from .env (see .env.example and README.md). The pages and APIs themselves are in server/app.mjs.
import http from 'node:http';
import { PORT, HOST, BASE_URL, VERSION, altLoginEnabled, ssoEnabled } from './config.mjs';
import * as A from './auth.mjs';
import { pages } from './pages.mjs';
import { agentReady } from './agent.mjs';
import { handle } from './app.mjs';
import { LAB_ON, LAB_BASE, checkLabConfig } from './lab.mjs';
import { RQ_MODE, checkRequestConfig, startRequests } from './requests.mjs';

const server = http.createServer(handle);
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use. Stop the other program, or set PORT in .env to a free port.`);
  else console.error(e);
  process.exit(1);
});

try { checkLabConfig(); checkRequestConfig(); } catch (e) { console.error(e.message); process.exit(1); }
pages(); // fail early if src/ or data/ is broken
server.listen(PORT, HOST, () => {
  if (LAB_ON) { startRequests(); console.log(`\nMaterial Evaluation ${VERSION} is ready for Example Lab: forward ${LAB_BASE}/* to http://${HOST}:${PORT}. Test requests to the lab: ${RQ_MODE}. Stop with Ctrl+C.\n`); return; }
  console.log(`\nNME Tracker ${VERSION} is running: ${BASE_URL}`);
  console.log(`  Microsoft sign-in: ${ssoEnabled() ? `on (redirect URI to register: ${BASE_URL}/auth/callback)` : 'off — fill AZURE_AD_* in .env to turn it on'}`);
  console.log(`  Email sign-in:     ${altLoginEnabled() ? `on (${A.accessList().length} people; list their passwords with: npm run passwords)` : 'off'}`);
  console.log(`  OneDrive live:     ${ssoEnabled() ? A.onedriveStatus().mode + (A.onedriveStatus().refused ? ' (tenant refused consent; snapshot used)' : '') : 'needs Microsoft sign-in; snapshot used'}`);
  console.log(`  Ask Agent:         ${agentReady() ? 'Claude' : 'offline engine (set ANTHROPIC_API_KEY for Claude)'}`);
  console.log('Stop with Ctrl+C.\n');
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.close(); process.exit(0); });
