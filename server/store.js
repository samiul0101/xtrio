// Plan storage. Uses MySQL when DB_HOST is set (recommended on Hostinger,
// because redeploys replace the app folder), otherwise a local JSON file.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_PLANS } from './default-plans.js';

const CATEGORIES = ['restaurant', 'custom'];

const str = (v, max) => String(v ?? '').trim().slice(0, max);

export function cleanPlan(input = {}) {
  const features = Array.isArray(input.features)
    ? input.features
    : String(input.features ?? '').split('\n');
  return {
    name: str(input.name, 80) || 'Untitled plan',
    category: CATEGORIES.includes(input.category) ? input.category : 'restaurant',
    badge: str(input.badge, 40),
    price: str(input.price, 40),
    pricePeriod: str(input.pricePeriod, 40),
    priceNote: str(input.priceNote, 200),
    description: str(input.description, 500),
    features: features.map((f) => str(f, 160)).filter(Boolean).slice(0, 20),
    ctaLabel: str(input.ctaLabel, 40) || 'Get started',
    highlighted: Boolean(input.highlighted),
    // Prices are hidden on the website unless this is ticked, so each client gets a tailored quote.
    showPrice: Boolean(input.showPrice),
    visible: input.visible === undefined ? true : Boolean(input.visible),
    sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.round(Number(input.sortOrder)) : 0,
  };
}

const byOrder = (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
const newId = () => crypto.randomBytes(6).toString('hex');

/* ---------- JSON file store ---------- */
function fileStore(file) {
  let cache = null;
  async function load() {
    if (cache) return cache;
    try {
      cache = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {
      cache = DEFAULT_PLANS.map((p) => ({ id: newId(), ...cleanPlan(p) }));
      await save();
    }
    return cache;
  }
  async function save() {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(cache, null, 2));
    await fs.rename(tmp, file);
  }
  return {
    kind: 'file',
    async list() { return [...(await load())].sort(byOrder); },
    async create(data) { await load(); const p = { id: newId(), ...cleanPlan(data) }; cache.push(p); await save(); return p; },
    async update(id, data) {
      await load();
      const i = cache.findIndex((p) => p.id === id);
      if (i < 0) return null;
      cache[i] = { id, ...cleanPlan(data) }; await save(); return cache[i];
    },
    async remove(id) {
      await load();
      const n = cache.length; cache = cache.filter((p) => p.id !== id);
      if (cache.length === n) return false; await save(); return true;
    },
  };
}

/* ---------- MySQL store ---------- */
async function mysqlStore(cfg) {
  const mysql = await import('mysql2/promise');
  const pool = mysql.createPool({ ...cfg, connectionLimit: 5, waitForConnections: true });
  await pool.query('SELECT 1');
  await pool.query(`CREATE TABLE IF NOT EXISTS plans (
    id VARCHAR(24) PRIMARY KEY,
    data JSON NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM plans');
  if (n === 0) {
    for (const p of DEFAULT_PLANS) {
      await pool.query('INSERT INTO plans (id, data) VALUES (?, ?)', [newId(), JSON.stringify(cleanPlan(p))]);
    }
  }
  const row = (r) => ({ id: r.id, ...(typeof r.data === 'string' ? JSON.parse(r.data) : r.data) });
  return {
    kind: 'mysql',
    async list() { const [rows] = await pool.query('SELECT id, data FROM plans'); return rows.map(row).sort(byOrder); },
    async create(data) {
      const p = { id: newId(), ...cleanPlan(data) };
      await pool.query('INSERT INTO plans (id, data) VALUES (?, ?)', [p.id, JSON.stringify(cleanPlan(p))]);
      return p;
    },
    async update(id, data) {
      const clean = cleanPlan(data);
      const [r] = await pool.query('UPDATE plans SET data = ? WHERE id = ?', [JSON.stringify(clean), id]);
      return r.affectedRows ? { id, ...clean } : null;
    },
    async remove(id) { const [r] = await pool.query('DELETE FROM plans WHERE id = ?', [id]); return r.affectedRows > 0; },
  };
}

// Hostinger's MySQL wizard sets DATABASE_URL; separate DB_* variables also work.
export function dbConfig() {
  if (process.env.DATABASE_URL) return { uri: process.env.DATABASE_URL };
  if (process.env.DB_HOST) {
    return {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    };
  }
  return null;
}

export async function createStore() {
  const fallback = () => fileStore(process.env.PLANS_FILE || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'plans.json'));
  const cfg = dbConfig();
  if (!cfg) return fallback();
  try {
    const store = await mysqlStore(cfg);
    console.log('Plans database connected (MySQL)');
    return store;
  } catch (e) {
    // Keep the site up if the database is unreachable; log why.
    console.error(`MySQL connection failed, using file storage instead: ${e.code || ''} ${e.message}`);
    return fallback();
  }
}
