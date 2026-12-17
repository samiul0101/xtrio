// Makes a value for ADMIN_PASSWORD_HASH, so the admin password isn't stored in plain text.
// Usage: npm run hash-password   (then type the password)
import readline from 'node:readline';
import { hashPassword } from '../server/auth.js';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('New admin password (12+ characters): ', async (pw) => {
  rl.close();
  if (pw.length < 12) { console.error('Use at least 12 characters.'); process.exit(1); }
  console.log(`\nADMIN_PASSWORD_HASH=${await hashPassword(pw)}\n`);
  console.log('Add this on Hostinger (Node.js app > Environment variables), remove ADMIN_PASSWORD, and redeploy.');
});
