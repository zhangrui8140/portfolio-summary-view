import type { DatabaseSync } from "node:sqlite";
import { shanghaiStamp } from "../shared/time.ts";
import { hashPassword } from "./auth.ts";
import { one } from "./db.ts";

const FUNDS = [
  ["000307", "易方达黄金ETF联接A", 1000, 1.5, "gold"],
  ["010736", "易方达沪深300指数精选增强A", 800, 1.2, "csi300"],
  ["020465", "招商中证半导体产业ETF联接C", 500, 1.1, "semi"],
  ["014320", "德邦半导体产业混合C", 600, 1.05, "semi"],
] as const;

const STOCKS = [
  ["600584.SH", "长电科技", "半导体封装", 100, 30],
  ["002230.SZ", "科大讯飞", "人工智能", 200, 45],
  ["300718.SZ", "长盛轴承", "轴承/机器人", 150, 40],
  ["002965.SZ", "祥鑫科技", "精密零部件", 120, 28],
  ["003021.SZ", "兆威机电", "微型传动", 80, 55],
] as const;

/** Local test accounts only. Documented in DEPLOY.md. Not production credentials. */
const USERS = [
  ["demo", "demo-portfolio-2026"],
  ["reviewer", "reviewer-portfolio-2026"],
] as const;

export function seedIfEmpty(db: DatabaseSync, now = new Date()): void {
  const existing = one(db, "SELECT value FROM meta WHERE key = 'seed_version'");
  if (existing) return;
  const createdAt = shanghaiStamp(now).iso;
  const insertUser = db.prepare("INSERT INTO users (username, salt_hex, password_hash) VALUES (?, ?, ?)");
  for (const [username, password] of USERS) {
    const hashed = hashPassword(password);
    insertUser.run(username, hashed.saltHex, hashed.hashHex);
  }
  const insertFund = db.prepare(
    "INSERT INTO funds (code, name, shares, cost_nav, proxy_kind, is_demo, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
  );
  for (const [code, name, shares, cost, proxy] of FUNDS) insertFund.run(code, name, shares, cost, proxy, createdAt);
  const insertStock = db.prepare(
    "INSERT INTO stocks (code, name, sector, shares, cost_price, is_demo, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)",
  );
  for (const [code, name, sector, shares, cost] of STOCKS) insertStock.run(code, name, sector, shares, cost, createdAt);
  db.prepare("INSERT INTO meta (key, value) VALUES ('seed_version', '1')").run();
  db.prepare("INSERT INTO meta (key, value) VALUES ('holdings_note', ?)").run(
    "演示持仓：份额与成本为虚构整数，供界面与盈亏公式使用，不是真实仓位。",
  );
}
