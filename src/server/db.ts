import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type SqlRow = Record<string, unknown>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  salt_hex TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS funds (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  shares REAL,
  cost_nav REAL,
  proxy_kind TEXT NOT NULL,
  is_demo INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stocks (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sector TEXT NOT NULL,
  shares REAL,
  cost_price REAL,
  is_demo INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY,
  job TEXT NOT NULL,
  trading_date TEXT NOT NULL,
  trigger TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS points (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL,
  symbol_type TEXT NOT NULL,
  symbol_code TEXT NOT NULL,
  trading_date TEXT NOT NULL,
  slot TEXT NOT NULL,
  status TEXT NOT NULL,
  quality TEXT NOT NULL,
  label TEXT NOT NULL,
  price REAL,
  prev_value REAL,
  change_pct REAL,
  pnl_yuan REAL,
  source_name TEXT,
  source_url TEXT,
  quoted_at TEXT,
  captured_at TEXT NOT NULL,
  confidence TEXT NOT NULL,
  note TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS news (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL,
  topic TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  published_at TEXT,
  source_name TEXT,
  sentiment TEXT,
  reason TEXT NOT NULL,
  captured_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS forecasts (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL,
  symbol_type TEXT NOT NULL,
  symbol_code TEXT NOT NULL,
  trading_date TEXT NOT NULL,
  slot TEXT NOT NULL,
  direction TEXT NOT NULL,
  range_low REAL,
  range_high REAL,
  center_pct REAL,
  method TEXT NOT NULL,
  confidence TEXT NOT NULL,
  computed_at TEXT NOT NULL,
  detail_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS calibrations (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL,
  fund_code TEXT NOT NULL,
  estimate_date TEXT NOT NULL,
  estimate_slot TEXT,
  estimate_change_pct REAL,
  official_nav REAL,
  official_change_pct REAL,
  deviation_pct REAL,
  source_name TEXT,
  source_url TEXT,
  confidence TEXT NOT NULL,
  note TEXT NOT NULL,
  calibrated_at TEXT NOT NULL
);
`;

export function openDatabase(file: string): DatabaseSync {
  if (file !== ":memory:") mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  return db;
}

export function rows(db: DatabaseSync, sql: string, ...params: (string | number | null)[]): SqlRow[] {
  return db.prepare(sql).all(...params) as SqlRow[];
}

export function one(db: DatabaseSync, sql: string, ...params: (string | number | null)[]): SqlRow | undefined {
  return rows(db, sql, ...params)[0];
}

export function text(row: SqlRow | undefined, key: string): string | null {
  const value = row?.[key];
  return typeof value === "string" ? value : value == null ? null : String(value);
}

export function num(row: SqlRow | undefined, key: string): number | null {
  const value = row?.[key];
  if (typeof value === "bigint") return Number(value);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function int(row: SqlRow | undefined, key: string): number {
  return num(row, key) ?? 0;
}
