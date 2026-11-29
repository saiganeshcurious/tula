// Storage: one SQLite file (Node's built-in sqlite). Money is stored in whole rupees.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { seedDemo } from './seed.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS shop (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  upi_id TEXT NOT NULL,
  upi_name TEXT NOT NULL,
  phone TEXT,
  owner TEXT,
  lang TEXT NOT NULL DEFAULT 'en'
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  aliases TEXT NOT NULL DEFAULT '[]',
  price INTEGER NOT NULL,
  unit TEXT NOT NULL DEFAULT 'piece'
);
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  email TEXT
);
-- The demo phone book. In the Android app the phone book never leaves the phone;
-- the web demo keeps a fake one here so judges can try credit without an app.
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE
);
-- A customer with a khata (running tab).
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  company_id INTEGER REFERENCES companies(id),
  email TEXT,
  lang TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL
);
-- Every bill and every payment. kind: sale | payment.
-- mode for a sale: upi (pay now by UPI), cash, khata. status: open | paid | void.
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  account_id INTEGER REFERENCES accounts(id),
  company_id INTEGER REFERENCES companies(id),
  items TEXT NOT NULL DEFAULT '[]',
  total INTEGER NOT NULL,
  cash_given INTEGER,
  said TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en',
  paid_at TEXT,
  paid_via TEXT,
  pay_ref TEXT,
  token TEXT
);
-- A pay link sent to a khata customer. A matching UPI alert settles it.
CREATE TABLE IF NOT EXISTS pay_links (
  token TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  company_id INTEGER REFERENCES companies(id),
  amount INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT
);
-- Payment alerts the phone saw, kept so the same alert is never counted twice.
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY,
  amount INTEGER NOT NULL,
  payer_name TEXT,
  source_app TEXT,
  reference TEXT,
  seen_at TEXT NOT NULL,
  result TEXT NOT NULL,
  entry_id INTEGER
);
-- Messages to customers (WhatsApp). status: queued | sent | opened_for_owner.
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  account_id INTEGER,
  company_id INTEGER,
  phone TEXT,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_account ON entries(account_id);
CREATE INDEX IF NOT EXISTS entries_status ON entries(status, mode);
`;

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  // Older demo databases: add the columns that came later.
  for (const [t, c] of [['shop', 'owner TEXT'], ['companies', 'email TEXT'], ['accounts', 'email TEXT'], ['pay_links', 'company_id INTEGER']]) {
    try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch { /* already there */ }
  }
  const has = db.prepare('SELECT COUNT(*) AS n FROM shop').get().n;
  if (!has) seedDemo(db);
  return db;
}

export const now = () => new Date().toISOString();
export const json = (s, fallback = []) => { try { return JSON.parse(s); } catch { return fallback; } };

// Khata balance for one account: credit sales minus payments.
export function balanceOf(db, accountId) {
  const r = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN kind = 'sale' AND mode = 'khata' AND status != 'void' THEN total END), 0) AS owed,
      COALESCE(SUM(CASE WHEN kind = 'payment' AND status != 'void' THEN total END), 0) AS paid
    FROM entries WHERE account_id = ?`).get(accountId);
  return r.owed - r.paid;
}

export function companyBalance(db, companyId) {
  const ids = db.prepare('SELECT id FROM accounts WHERE company_id = ?').all(companyId).map((r) => r.id);
  return ids.reduce((s, id) => s + balanceOf(db, id), 0);
}
