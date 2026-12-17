// Client agreements storage. MySQL when the database is configured
// (same settings as plans), otherwise data/agreements.json.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { dbConfig } from './store.js';
import { cleanAgreement } from './agreement-template.js';
import { SEED_AGREEMENTS } from './seed-agreements.js';

const newId = () => crypto.randomBytes(6).toString('hex');
const newToken = () => crypto.randomBytes(18).toString('base64url');
const newRef = () => `XT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

export function newAgreement(data) {
  const now = new Date().toISOString();
  return {
    id: newId(),
    token: newToken(),
    reference: newRef(),
    status: 'draft',
    data: cleanAgreement(data),
    createdAt: now,
    updatedAt: now,
    sentAt: null,
    providerSignature: null,
    signature: null,
  };
}

const byNewest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

function fileStore(file) {
  let cache = null;
  async function load() {
    if (cache) return cache;
    try { cache = JSON.parse(await fs.readFile(file, 'utf8')); } catch { cache = SEED_AGREEMENTS.map(newAgreement); await save(); }
    return cache;
  }
  async function save() {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(`${file}.tmp`, JSON.stringify(cache, null, 2));
    await fs.rename(`${file}.tmp`, file);
  }
  return {
    kind: 'file',
    async list() { return [...(await load())].sort(byNewest); },
    async get(id) { return (await load()).find((a) => a.id === id) || null; },
    async byToken(token) { return (await load()).find((a) => a.token === token) || null; },
    async put(rec) {
      await load();
      const i = cache.findIndex((a) => a.id === rec.id);
      if (i < 0) cache.push(rec); else cache[i] = rec;
      await save(); return rec;
    },
    async remove(id) {
      await load(); const n = cache.length; cache = cache.filter((a) => a.id !== id);
      if (cache.length === n) return false; await save(); return true;
    },
  };
}

async function mysqlStore(cfg) {
  const mysql = await import('mysql2/promise');
  const pool = mysql.createPool({ ...cfg, connectionLimit: 3, waitForConnections: true });
  await pool.query(`CREATE TABLE IF NOT EXISTS agreements (
    id VARCHAR(24) PRIMARY KEY,
    token VARCHAR(64) NOT NULL UNIQUE,
    data LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM agreements');
  if (n === 0) {
    for (const s of SEED_AGREEMENTS) {
      const rec = newAgreement(s);
      await pool.query('INSERT INTO agreements (id, token, data) VALUES (?, ?, ?)', [rec.id, rec.token, JSON.stringify(rec)]);
    }
  }
  const parse = (r) => (r ? JSON.parse(r.data) : null);
  return {
    kind: 'mysql',
    async list() { const [rows] = await pool.query('SELECT data FROM agreements'); return rows.map(parse).sort(byNewest); },
    async get(id) { const [rows] = await pool.query('SELECT data FROM agreements WHERE id = ?', [id]); return parse(rows[0]); },
    async byToken(token) { const [rows] = await pool.query('SELECT data FROM agreements WHERE token = ?', [token]); return parse(rows[0]); },
    async put(rec) {
      await pool.query('INSERT INTO agreements (id, token, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)', [rec.id, rec.token, JSON.stringify(rec)]);
      return rec;
    },
    async remove(id) { const [r] = await pool.query('DELETE FROM agreements WHERE id = ?', [id]); return r.affectedRows > 0; },
  };
}

export async function createAgreementStore() {
  const fallback = () => fileStore(process.env.AGREEMENTS_FILE || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'agreements.json'));
  const cfg = dbConfig();
  if (!cfg) return fallback();
  try {
    const s = await mysqlStore(cfg);
    console.log('Agreements database connected (MySQL)');
    return s;
  } catch (e) {
    console.error(`Agreements: MySQL failed, using file storage instead: ${e.code || ''} ${e.message}`);
    return fallback();
  }
}
