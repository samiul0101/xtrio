// A small JSON document store used by the admin (clients, sessions, activity log).
// MySQL when the database is configured (same settings as plans), otherwise a JSON file in data/.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { dbConfig } from './store.js';

export const newId = () => crypto.randomBytes(6).toString('hex');
const TABLE_RE = /^[a-z_]+$/;
const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

function fileCollection(file) {
  let cache = null;
  let writing = Promise.resolve();
  let loading = null;   // one read, also when several requests ask at the same moment
  function load() {
    loading ||= fs.readFile(file, 'utf8').then(JSON.parse).catch(() => []).then((l) => { cache = l; });
    return loading.then(() => cache);
  }
  function save() {
    // Serialise writes so two requests can't interleave a rename.
    writing = writing.then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(`${file}.tmp`, JSON.stringify(cache, null, 2));
      await fs.rename(`${file}.tmp`, file);
    });
    return writing;
  }
  return {
    kind: 'file',
    async list() { return [...(await load())].sort(byNewest); },
    async get(id) { return (await load()).find((r) => r.id === id) || null; },
    async put(rec) {
      await load();
      const i = cache.findIndex((r) => r.id === rec.id);
      if (i < 0) cache.push(rec); else cache[i] = rec;
      await save(); return rec;
    },
    async remove(id) {
      await load(); const n = cache.length; cache = cache.filter((r) => r.id !== id);
      if (cache.length === n) return false; await save(); return true;
    },
    async removeWhere(fn) {
      await load(); const n = cache.length; cache = cache.filter((r) => !fn(r));
      if (cache.length !== n) await save(); return n - cache.length;
    },
    async trim(max) {
      await load(); if (cache.length <= max) return;
      cache = cache.sort(byNewest).slice(0, max); await save();
    },
  };
}

async function mysqlCollection(cfg, table) {
  const mysql = await import('mysql2/promise');
  const pool = mysql.createPool({ ...cfg, connectionLimit: 2, waitForConnections: true });
  await pool.query(`CREATE TABLE IF NOT EXISTS ${table} (
    id VARCHAR(64) PRIMARY KEY,
    data LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX (created_at)
  )`);
  const parse = (r) => (r ? JSON.parse(r.data) : null);
  const all = async () => { const [rows] = await pool.query(`SELECT data FROM ${table}`); return rows.map(parse); };
  return {
    kind: 'mysql',
    async list() { return (await all()).sort(byNewest); },
    async get(id) { const [rows] = await pool.query(`SELECT data FROM ${table} WHERE id = ?`, [id]); return parse(rows[0]); },
    async put(rec) {
      await pool.query(`INSERT INTO ${table} (id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)`, [rec.id, JSON.stringify(rec)]);
      return rec;
    },
    async remove(id) { const [r] = await pool.query(`DELETE FROM ${table} WHERE id = ?`, [id]); return r.affectedRows > 0; },
    async removeWhere(fn) {
      const ids = (await all()).filter(fn).map((r) => r.id);
      if (ids.length) await pool.query(`DELETE FROM ${table} WHERE id IN (?)`, [ids]);
      return ids.length;
    },
    async trim(max) {
      const [rows] = await pool.query(`SELECT id FROM ${table} ORDER BY created_at DESC, id LIMIT 18446744073709551615 OFFSET ?`, [max]);
      if (rows.length) await pool.query(`DELETE FROM ${table} WHERE id IN (?)`, [rows.map((r) => r.id)]);
    },
  };
}

/** Open a collection. Never throws: falls back to a file if MySQL is unreachable. */
export async function createCollection(table) {
  if (!TABLE_RE.test(table)) throw new Error(`Bad table name: ${table}`);
  const dataDir = process.env.DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
  const fallback = () => fileCollection(path.join(dataDir, `${table}.json`));
  const cfg = dbConfig();
  if (!cfg) return fallback();
  try { return await mysqlCollection(cfg, table); } catch (e) {
    console.error(`${table}: MySQL failed, using file storage instead: ${e.code || ''} ${e.message}`);
    return fallback();
  }
}

/** Wrap a promised collection so callers don't have to await it first.
 * One instance per table, so file-backed collections share a single cache. */
const opened = new Map();
export function lazyCollection(table) {
  if (opened.has(table)) return opened.get(table);
  const ready = createCollection(table);
  ready.catch((e) => console.error(`${table} storage failed to start:`, e));
  const call = (m) => async (...args) => (await ready)[m](...args);
  const c = { ready, list: call('list'), get: call('get'), put: call('put'), remove: call('remove'), removeWhere: call('removeWhere'), trim: call('trim') };
  opened.set(table, c);
  return c;
}
