import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { parseFundDraft, parseStockDraft } from "../shared/symbols.ts";
import { shanghaiStamp } from "../shared/time.ts";
import { clearCookie, createSession, readCookie, sessionCookie, userIdForToken, verifyPassword } from "./auth.ts";
import { fundDashboard, stockDashboard } from "./dashboard.ts";
import { int, one, rows, text } from "./db.ts";
import { runFundEstimate, runNavCalibration, runStockPreopen, runStockRange, type InjectPayload, type JobRequest } from "./jobs/execute.ts";

export type ServerOptions = {
  db: DatabaseSync;
  testTriggers: boolean;
  serveStatic: boolean;
  staticDir: string;
};

type Body = Record<string, unknown>;

async function readBody(req: IncomingMessage): Promise<Body> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_000_000) throw new Error("请求体过大");
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("请求体需要是 JSON 对象");
  return parsed as Body;
}

function send(res: ServerResponse, status: number, body: unknown, extra?: Record<string, string>): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...extra });
  res.end(JSON.stringify(body));
}

function contentType(file: string): string {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}

async function serveFile(res: ServerResponse, root: string, pathname: string): Promise<void> {
  const relative = pathname === "/" ? "/index.html" : pathname;
  const file = path.normalize(path.join(root, decodeURIComponent(relative)));
  if (!file.startsWith(root)) {
    send(res, 403, { error: "路径无效" });
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("missing");
    res.writeHead(200, { "content-type": contentType(file) });
    createReadStream(file).pipe(res);
  } catch {
    const index = path.join(root, "index.html");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    createReadStream(index).pipe(res);
  }
}

function requestOf(body: Body, fallbackDate: string): JobRequest {
  const mode = body.mode === "inject" ? "inject" : "live";
  return {
    tradingDate: typeof body.tradingDate === "string" ? body.tradingDate : fallbackDate,
    force: body.force === true,
    mode,
    trigger: mode === "inject" ? "inject" : "manual",
    inject: body.inject && typeof body.inject === "object" ? body.inject as InjectPayload : undefined,
  };
}

export function createHttpServer(options: ServerOptions) {
  const { db } = options;
  return createServer((req, res) => {
    void route(req, res, options).catch((error) => {
      const message = error instanceof Error && error.message === "请求体过大" ? error.message : "请求无法处理";
      if (!res.headersSent) send(res, 400, { error: message });
    });
  });

  async function route(req: IncomingMessage, res: ServerResponse, opts: ServerOptions): Promise<void> {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathName = url.pathname;
    const method = req.method ?? "GET";
    if (method === "GET" && pathName === "/api/health") {
      one(db, "SELECT 1 AS ok");
      const stamp = shanghaiStamp();
      send(res, 200, {
        ok: true,
        db: "up",
        service: "portfolio-monitor",
        shanghaiTime: stamp.iso,
        testTriggers: opts.testTriggers,
      });
      return;
    }
    if (!pathName.startsWith("/api/")) {
      if (opts.serveStatic && method === "GET") await serveFile(res, opts.staticDir, pathName);
      else send(res, 404, { error: "未找到" });
      return;
    }
    if (method === "POST" && pathName === "/api/auth/login") {
      const body = await readBody(req);
      const username = typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      const user = one(db, "SELECT id, salt_hex, password_hash FROM users WHERE username = ?", username);
      const salt = text(user, "salt_hex") ?? "";
      const hash = text(user, "password_hash") ?? "";
      if (!user || !verifyPassword(password, salt, hash)) {
        send(res, 401, { error: "账号或密码不正确" });
        return;
      }
      const token = createSession(db, int(user, "id"), new Date().toISOString());
      send(res, 200, { username }, { "set-cookie": sessionCookie(token) });
      return;
    }
    const userId = userIdForToken(db, readCookie(req.headers.cookie, "pm_session"), Date.now());
    if (!userId) {
      send(res, 401, { error: "请先登录" });
      return;
    }
    if (method === "POST" && pathName === "/api/auth/logout") {
      const token = readCookie(req.headers.cookie, "pm_session");
      if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
      send(res, 200, { ok: true }, { "set-cookie": clearCookie() });
      return;
    }
    if (method === "GET" && pathName === "/api/auth/me") {
      const user = one(db, "SELECT username FROM users WHERE id = ?", userId);
      send(res, 200, { username: text(user, "username") });
      return;
    }
    if (method === "GET" && pathName === "/api/funds") {
      send(res, 200, { funds: symbolList("funds") });
      return;
    }
    if (method === "POST" && pathName === "/api/funds") {
      const body = await readBody(req);
      const draft = parseFundDraft({ code: stringOf(body.code), name: stringOf(body.name) });
      if (!draft.ok) {
        send(res, 400, { error: draft.message });
        return;
      }
      if (one(db, "SELECT code FROM funds WHERE code = ?", draft.code)) {
        send(res, 409, { error: "这只基金已经在列表里" });
        return;
      }
      db.prepare("INSERT INTO funds (code, name, shares, cost_nav, proxy_kind, is_demo, created_at) VALUES (?, ?, NULL, NULL, ?, 0, ?)").run(
        draft.code,
        draft.name,
        draft.proxyKind,
        shanghaiStamp().iso,
      );
      send(res, 201, { code: draft.code, name: draft.name, proxyKind: draft.proxyKind, shares: null });
      return;
    }
    if (method === "GET" && pathName === "/api/funds/dashboard") {
      const date = url.searchParams.get("date") ?? shanghaiStamp().date;
      send(res, 200, fundDashboard(db, date));
      return;
    }
    if (method === "GET" && pathName === "/api/stocks") {
      send(res, 200, { stocks: symbolList("stocks") });
      return;
    }
    if (method === "POST" && pathName === "/api/stocks") {
      const body = await readBody(req);
      const draft = parseStockDraft({ code: stringOf(body.code), name: stringOf(body.name), sector: stringOf(body.sector) });
      if (!draft.ok) {
        send(res, 400, { error: draft.message });
        return;
      }
      if (one(db, "SELECT code FROM stocks WHERE code = ?", draft.code)) {
        send(res, 409, { error: "这只股票已经在列表里" });
        return;
      }
      db.prepare("INSERT INTO stocks (code, name, sector, shares, cost_price, is_demo, created_at) VALUES (?, ?, ?, NULL, NULL, 0, ?)").run(
        draft.code,
        draft.name,
        draft.sector,
        shanghaiStamp().iso,
      );
      send(res, 201, draft);
      return;
    }
    if (method === "GET" && pathName === "/api/stocks/dashboard") {
      const date = url.searchParams.get("date") ?? shanghaiStamp().date;
      send(res, 200, stockDashboard(db, date));
      return;
    }
    if (pathName.startsWith("/api/test/")) {
      if (!opts.testTriggers) {
        send(res, 404, { error: "测试触发已关闭" });
        return;
      }
      if (method === "GET" && pathName === "/api/test/jobs") {
        send(res, 200, {
          jobs: [
            { path: "/api/test/jobs/fund-estimate", body: { slot: "11:20 或 14:30", tradingDate: "YYYY-MM-DD", mode: "live 或 inject", force: false } },
            { path: "/api/test/jobs/nav-calibration", body: { estimateDate: "YYYY-MM-DD", mode: "live 或 inject", force: false } },
            { path: "/api/test/jobs/stock-preopen", body: { tradingDate: "YYYY-MM-DD", mode: "live 或 inject", force: false } },
            { path: "/api/test/jobs/stock-range", body: { tradingDate: "YYYY-MM-DD", mode: "live 或 inject", force: false } },
          ],
        });
        return;
      }
      if (method !== "POST") {
        send(res, 404, { error: "未找到" });
        return;
      }
      const body = await readBody(req);
      const today = shanghaiStamp().date;
      const request = requestOf(body, today);
      if (pathName === "/api/test/jobs/fund-estimate") {
        const slot = body.slot === "14:30" ? "14:30" : body.slot === "11:20" ? "11:20" : null;
        if (!slot) {
          send(res, 400, { error: "slot 需要是 11:20 或 14:30" });
          return;
        }
        send(res, 200, await runFundEstimate(db, slot, request));
        return;
      }
      if (pathName === "/api/test/jobs/nav-calibration") {
        const estimateDate = typeof body.estimateDate === "string" ? body.estimateDate : today;
        send(res, 200, await runNavCalibration(db, { ...request, tradingDate: estimateDate, estimateDate }));
        return;
      }
      if (pathName === "/api/test/jobs/stock-preopen") {
        send(res, 200, await runStockPreopen(db, request));
        return;
      }
      if (pathName === "/api/test/jobs/stock-range") {
        send(res, 200, await runStockRange(db, request));
        return;
      }
    }
    send(res, 404, { error: "未找到" });
  }

  function stringOf(value: unknown): string {
    return typeof value === "string" ? value : "";
  }

  function symbolList(table: "funds" | "stocks") {
    return rows(db, `SELECT * FROM ${table} ORDER BY code`).map((row) => ({
      code: text(row, "code"),
      name: text(row, "name"),
      sector: text(row, "sector"),
      shares: row.shares ?? null,
      costNav: row.cost_nav ?? null,
      costPrice: row.cost_price ?? null,
      proxyKind: text(row, "proxy_kind"),
      isDemo: row.is_demo === 1,
    }));
  }
}
