// Put a backup back (developer only). Run on the server, with the same database settings and BACKUP_DIR / BACKUP_KEY:
//   node scripts/restore-backup.js <file> [table,table]
// Takes a locked server backup (.xbk) or a downloaded one (.json.gz). Rows with the same id are replaced, other rows stay.
import fs from 'node:fs/promises';
import readline from 'node:readline/promises';
import { readBackup } from '../server/backup.js';
import { dbConfig } from '../server/store.js';

const [file, only] = process.argv.slice(2);
if (!file || !dbConfig()) { console.log(file ? 'No database settings.' : 'Use: node scripts/restore-backup.js <file> [table,table]'); process.exit(1); }
const data = await readBackup(await fs.readFile(file));
const pick = Object.keys(data.tables).filter((t) => /^[a-z_]+$/i.test(t) && (!only || only.split(',').includes(t)));
console.log(`Backup made ${data.made}. ${pick.map((t) => `${t} (${data.tables[t].length})`).join(', ')}`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question('Type YES to put these rows back: '); rl.close();
if (answer !== 'YES') { console.log('Stopped. Nothing changed.'); process.exit(0); }
const mysql = await import('mysql2/promise');
const db = await mysql.createConnection({ ...dbConfig(), dateStrings: true });
await db.beginTransaction();   // all or nothing
for (const t of pick) {
  for (const row of data.tables[t]) {
    const cols = Object.keys(row);
    await db.query(`REPLACE INTO \`${t}\` (${cols.map((c) => `\`${c.replace(/`/g, '')}\``).join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      cols.map((c) => (row[c] !== null && typeof row[c] === 'object' ? JSON.stringify(row[c]) : row[c])));
  }
}
await db.commit();
console.log('Done. Restart the website.');
process.exit(0);
