// Identity documents uploaded by clients when signing. Kept private:
// stored in the database (or data/uploads without one), never in the public site folder,
// and only served to a logged-in admin.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { dbConfig } from './store.js';

export const FILE_KINDS = { id: 'Photo ID', address: 'Proof of address' };
export const MAX_FILE_BYTES = 6 * 1024 * 1024;
export const MAX_FILES_PER_AGREEMENT = 6;

/** Detect the real file type from its first bytes. Only JPEG, PNG, WebP and PDF are accepted. */
export function sniffType(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

const meta = (r) => ({ id: r.id, agreementId: r.agreementId, kind: r.kind, mime: r.mime, name: r.name, size: r.size, createdAt: r.createdAt });

function fileStore(dir) {
  const idx = path.join(dir, 'index.json');
  let cache = null;
  const load = async () => { if (!cache) { try { cache = JSON.parse(await fs.readFile(idx, 'utf8')); } catch { cache = []; } } return cache; };
  const save = async () => { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(idx, JSON.stringify(cache, null, 2)); };
  return {
    async list(agreementId) { return (await load()).filter((f) => f.agreementId === agreementId).map(meta); },
    async add(rec, buf) { await load(); await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, rec.id), buf); cache.push(rec); await save(); return meta(rec); },
    async get(id) { const f = (await load()).find((x) => x.id === id); return f ? { ...meta(f), data: await fs.readFile(path.join(dir, id)) } : null; },
    async remove(id) { await load(); const n = cache.length; cache = cache.filter((f) => f.id !== id); if (cache.length === n) return false; await save(); await fs.rm(path.join(dir, id), { force: true }); return true; },
  };
}

async function mysqlStore(cfg) {
  const mysql = await import('mysql2/promise');
  const pool = mysql.createPool({ ...cfg, connectionLimit: 2, waitForConnections: true });
  await pool.query(`CREATE TABLE IF NOT EXISTS agreement_files (
    id VARCHAR(24) PRIMARY KEY,
    agreement_id VARCHAR(24) NOT NULL,
    kind VARCHAR(20) NOT NULL,
    mime VARCHAR(40) NOT NULL,
    name VARCHAR(160) NOT NULL,
    size INT NOT NULL,
    data LONGBLOB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX (agreement_id)
  )`);
  const row = (r) => ({ id: r.id, agreementId: r.agreement_id, kind: r.kind, mime: r.mime, name: r.name, size: r.size, createdAt: new Date(r.created_at).toISOString() });
  return {
    async list(agreementId) { const [rows] = await pool.query('SELECT id, agreement_id, kind, mime, name, size, created_at FROM agreement_files WHERE agreement_id = ? ORDER BY created_at', [agreementId]); return rows.map(row); },
    async add(rec, buf) {
      await pool.query('INSERT INTO agreement_files (id, agreement_id, kind, mime, name, size, data) VALUES (?, ?, ?, ?, ?, ?, ?)', [rec.id, rec.agreementId, rec.kind, rec.mime, rec.name, rec.size, buf]);
      return meta(rec);
    },
    async get(id) { const [rows] = await pool.query('SELECT * FROM agreement_files WHERE id = ?', [id]); return rows[0] ? { ...row(rows[0]), data: rows[0].data } : null; },
    async remove(id) { const [r] = await pool.query('DELETE FROM agreement_files WHERE id = ?', [id]); return r.affectedRows > 0; },
  };
}

export async function createFileStore() {
  const fallback = () => fileStore(process.env.UPLOADS_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'uploads'));
  const cfg = dbConfig();
  if (!cfg) return fallback();
  try { return await mysqlStore(cfg); } catch (e) {
    console.error(`Agreement files: MySQL failed, using file storage instead: ${e.code || ''} ${e.message}`);
    return fallback();
  }
}

export function newFileRecord(agreementId, kind, mime, name, size) {
  return {
    id: crypto.randomBytes(8).toString('hex'), agreementId, kind, mime, size,
    name: String(name || 'document').replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'document',
    createdAt: new Date().toISOString(),
  };
}
