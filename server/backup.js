// Nightly backup of XTRIO's own database (on top of the hosting's backups).
// - Every night (hourly check; also soon after a start if today has none) a copy is squashed and LOCKED (AES-256-GCM) into
//   a folder outside the website files, so a redeploy doesn't remove it. The newest 14 are kept.
// - Key: BACKUP_KEY on the server, or else a key file made once in that folder.
// - Left out: uploaded documents (IDs must not live on in old copies), and tables that fill themselves again.
// - Same server as the database: it covers mistakes and a damaged database. For a lost server, download a copy now and then.
// - Put back with: node scripts/restore-backup.js <file>
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { dbConfig } from './store.js';

const KEEP = 14;
const HOUR = 36e5;
const SKIP = new Set(['agreement_files', 'admin_sessions', 'monitor_states', 'monitor_checks', 'monitor_expiry']);
const NAME_RE = /^xtrio-\d{4}-\d\d-\d\d\.xbk$/;
const MAGIC = Buffer.from('XTBK1');
const DIR = () => process.env.BACKUP_DIR || path.join(os.homedir(), 'xtrio-backups');
const gzip = promisify(zlib.gzip); const gunzip = promisify(zlib.gunzip);
const ukDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const mkdir = () => fs.mkdir(DIR(), { recursive: true, mode: 0o700 });

async function key() {
  let secret = process.env.BACKUP_KEY;
  if (!secret) {
    const f = path.join(DIR(), '.key'); await mkdir();
    await fs.writeFile(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }).catch((e) => { if (e.code !== 'EEXIST') throw e; });
    secret = (await fs.readFile(f, 'utf8')).trim();
    if (secret.length < 32) throw new Error('The backup key file is damaged.');
  }
  return crypto.createHash('sha256').update(`${secret}:backup`).digest();
}
async function lock(buf) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', await key(), iv);
  const body = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}
async function unlock(buf) {
  if (!buf.subarray(0, 5).equals(MAGIC)) return buf;   // a downloaded copy isn't locked
  const d = crypto.createDecipheriv('aes-256-gcm', await key(), buf.subarray(5, 17)); d.setAuthTag(buf.subarray(17, 33));
  return Buffer.concat([d.update(buf.subarray(33)), d.final()]);
}
/** A backup file (locked, or downloaded .json.gz) → { made, tables: { name: [rows] } } */
export const readBackup = async (buf) => JSON.parse((await gunzip(await unlock(buf))).toString());

async function dump() {
  const cfg = dbConfig();
  if (!cfg) throw new Error('No database is connected.');
  const mysql = await import('mysql2/promise');
  const db = await mysql.createConnection({ ...cfg, dateStrings: true, connectTimeout: 15e3 });
  try {
    await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');   // every table as it was at one moment
    const names = (await db.query('SHOW TABLES'))[0].map((r) => Object.values(r)[0]).filter((t) => /^[a-z_]+$/i.test(t) && !SKIP.has(t));
    const tables = {};
    for (const t of names) [tables[t]] = await db.query(`SELECT * FROM \`${t}\``);
    return { made: new Date().toISOString(), tables };
  } finally { db.destroy(); }
}

export async function listBackups() {
  const names = (await fs.readdir(DIR()).catch(() => [])).filter((f) => NAME_RE.test(f)).sort().reverse();
  return Promise.all(names.map(async (name) => { const st = await fs.stat(path.join(DIR(), name)); return { name, at: st.mtimeMs, kb: Math.max(1, Math.round(st.size / 1024)) }; }));
}
export async function saveBackup() {
  await mkdir();
  const name = `xtrio-${ukDate()}.xbk`; const tmp = path.join(DIR(), `${name}.${process.pid}.tmp`);
  const locked = await lock(await gzip(JSON.stringify(await dump())));
  await readBackup(locked);   // it must open again, or the old one stays
  try { await fs.writeFile(tmp, locked, { mode: 0o600 }); await fs.rename(tmp, path.join(DIR(), name)); } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
  for (const old of (await listBackups()).slice(KEEP)) await fs.rm(path.join(DIR(), old.name), { force: true });
  return name;
}

/** Hours since the newest backup, null = there is none, undefined = can't say yet (just started, or no database). */
export async function backupHours() {
  if (!dbConfig()) return undefined;
  const [n] = await listBackups();
  if (n) return Math.floor((Date.now() - n.at) / HOUR);
  return process.uptime() < 20 * 60 ? undefined : null;
}

async function nightly() {
  if (!dbConfig()) return;
  const lockFile = path.join(DIR(), '.running'); let mine = false;
  try {
    if ((await listBackups()).some((b) => b.name.includes(ukDate()))) return;
    await mkdir();
    // More than one server process: only one makes it. A lock left behind by a crash is ignored after 10 minutes.
    const st = await fs.stat(lockFile).catch(() => null);
    if (st && Date.now() - st.mtimeMs > 10 * 60e3) await fs.rm(lockFile, { force: true });
    try { await fs.writeFile(lockFile, String(process.pid), { flag: 'wx' }); mine = true; } catch (e) { if (e.code === 'EEXIST') return; throw e; }
    console.log('Backup saved:', await saveBackup());
  } catch (e) { console.error('Backup failed:', e.message); } finally { if (mine) await fs.rm(lockFile, { force: true }).catch(() => {}); }
}
let timer = null;
/** Called on the real website only: a preview copy must not write over the real backups. */
export function startBackups() {
  if (timer) return;
  timer = setInterval(nightly, HOUR); timer.unref(); setTimeout(nightly, process.env.MONITOR_LIVE === '1' ? 2e3 : 2 * 60e3).unref();
}

export function mountBackupRoutes(app, { requireAdmin, log }) {
  app.get('/api/admin/backups', requireAdmin, async (_req, res, next) => {
    try { res.json({ backups: await listBackups(), keep: KEEP, possible: Boolean(dbConfig()) }); } catch (e) { next(e); }
  });
  app.post('/api/admin/backups', requireAdmin, async (req, res) => {
    try { const name = await saveBackup(); await log('backup.made', { ip: req.ip, detail: name }); res.status(201).json({ name }); } catch (e) { console.error('Backup failed:', e.message); res.status(500).json({ error: `The backup failed: ${e.code || e.message}` }); }
  });
  app.get('/api/admin/backups/:name', requireAdmin, async (req, res, next) => {
    try {
      const { name } = req.params;
      if (!NAME_RE.test(name)) return res.status(404).json({ error: 'Backup not found.' });
      const buf = await fs.readFile(path.join(DIR(), name)).catch(() => null);
      if (!buf) return res.status(404).json({ error: 'Backup not found.' });
      const open = await unlock(buf);
      await log('export', { ip: req.ip, detail: name });
      res.set({ 'Content-Type': 'application/gzip', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${name.replace('.xbk', '.json.gz')}"` }).send(open);
    } catch (e) { next(e); }
  });
}
