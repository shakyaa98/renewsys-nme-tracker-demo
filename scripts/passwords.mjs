// Personal passwords for email sign-in, run on the computer that hosts the tracker:
//   npm run passwords                      list everyone on the access list with their password
//   npm run passwords -- reset <email>     give one person a new password (their open sessions end)
// Passwords are worked out from the session key (SESSION_SECRET, or data/private/secret.json) and a version per person,
// so the list here matches the site that uses the same key, including the Vercel deployment.
import { listPasswords, resetPassword } from '../server/auth.mjs';

const [cmd, email] = process.argv.slice(2);
if (cmd === 'reset') {
  if (!email) { console.error('Usage: npm run passwords -- reset firstname.lastname@example.com'); process.exit(1); }
  const r = await resetPassword(email);
  console.log(`New password for ${r.email}: ${r.password}`);
} else {
  const rows = await listPasswords();
  const w = Math.max(...rows.map((r) => r.email.length));
  console.log(`${'Email'.padEnd(w)}  Password  Admin`);
  for (const r of rows) console.log(`${r.email.padEnd(w)}  ${r.password}  ${r.admin ? 'yes' : ''}`);
  console.log(`\n${rows.length} people. Send each person only their own password.`);
}
