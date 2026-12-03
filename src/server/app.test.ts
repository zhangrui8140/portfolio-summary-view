import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "./app.ts";

async function start() {
  const dir = mkdtempSync(path.join(tmpdir(), "portfolio-"));
  const app = createApp({
    dbPath: path.join(dir, "test.sqlite"),
    enableScheduler: false,
    serveStatic: false,
    testTriggers: true,
  });
  const port = await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${port}`;
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "demo", password: "demo-portfolio-2026" }),
  });
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  return {
    base,
    cookie,
    async close() { await app.close(); },
  };
}

function auth(cookie: string, extra?: Record<string, string>): HeadersInit {
  return { cookie, "content-type": "application/json", ...extra };
}

test("health, login, add symbol, injected jobs, hidden news, and calibration", async () => {
  const ctx = await start();
  try {
    const health = await fetch(`${ctx.base}/api/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json() as { ok: boolean; db: string };
    assert.equal(healthBody.ok, true);
    assert.equal(healthBody.db, "up");

    const denied = await fetch(`${ctx.base}/api/funds/dashboard`);
    assert.equal(denied.status, 401);

    const badLogin = await fetch(`${ctx.base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "demo", password: "wrong" }),
    });
    assert.equal(badLogin.status, 401);

    const funds = await fetch(`${ctx.base}/api/funds`, { headers: auth(ctx.cookie) });
    const fundList = await funds.json() as { funds: { code: string; isDemo: boolean; shares: number }[] };
    assert.deepEqual(fundList.funds.map((fund) => fund.code), ["000307", "010736", "014320", "020465"]);
    assert.equal(fundList.funds.every((fund) => fund.isDemo), true);

    const added = await fetch(`${ctx.base}/api/funds`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({ code: "110022", name: "易方达消费行业股票" }),
    });
    assert.equal(added.status, 201);
    const duplicate = await fetch(`${ctx.base}/api/funds`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({ code: "110022", name: "易方达消费行业股票" }),
    });
    assert.equal(duplicate.status, 409);
    const invalid = await fetch(`${ctx.base}/api/funds`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({ code: "abc", name: "无效" }),
    });
    assert.equal(invalid.status, 400);

    const before = await fetch(`${ctx.base}/api/funds/dashboard?date=2026-12-03`, { headers: auth(ctx.cookie) });
    const beforeBody = await before.json() as { slots: { rows: { code: string; point: { status: string; price: number | null } }[] }[] };
    const addedRow = beforeBody.slots[0]?.rows.find((row) => row.code === "110022");
    assert.equal(addedRow?.point.status, "missing");
    assert.equal(addedRow?.point.price, null);

    const skipped = await fetch(`${ctx.base}/api/test/jobs/fund-estimate`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({ slot: "11:20", tradingDate: "2026-10-01", mode: "inject", force: false, inject: {} }),
    });
    const skippedBody = await skipped.json() as { status: string };
    assert.equal(skippedBody.status, "skipped");

    const inject = {
      officialEstimates: {
        "000307": { changePct: 4.2, prev: 2.5, price: 2.605, quotedAt: "2026-12-03T11:20:00+08:00", sourceUrl: "https://example.test/fund/000307" },
      },
      proxies: {
        csi300: { changePct: 20, price: 4000, quotedAt: "2026-12-03T11:20:00+08:00", sourceUrl: "https://example.test/index/000300" },
        semi: { changePct: 30, price: 7000, quotedAt: "2026-12-03T11:20:00+08:00", sourceUrl: "https://example.test/index/931865" },
        gold: { changePct: 0.1, price: 780, quotedAt: "2026-12-03T11:20:00+08:00", sourceUrl: "https://example.test/au9999" },
      },
      navs: {
        "010736": { price: 2, changePct: 0, quotedAt: "2026-12-02T00:00:00+08:00", sourceUrl: "https://example.test/nav/010736" },
        "020465": { price: 2, changePct: 0, quotedAt: "2026-12-02T00:00:00+08:00", sourceUrl: "https://example.test/nav/020465" },
        "014320": { price: 2, changePct: 0, quotedAt: "2026-12-02T00:00:00+08:00", sourceUrl: "https://example.test/nav/014320" },
      },
      news: [
        { topic: "macro:semi", title: "半导体设备订单增长", url: "https://example.test/news/semi", publishedAt: "2026-12-03T09:00:00+08:00", sourceName: "示例" },
        { topic: "macro:gold", title: "无来源黄金消息", url: "", publishedAt: "2026-12-03T09:00:00+08:00" },
        { topic: "macro:csi300", title: "沪深300指数下跌", url: "https://example.test/news/csi", publishedAt: "2026-12-03T09:00:00+08:00", sourceName: "示例" },
      ],
    };
    const job = await fetch(`${ctx.base}/api/test/jobs/fund-estimate`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({ slot: "11:20", tradingDate: "2026-12-03", mode: "inject", force: true, inject }),
    });
    assert.equal((await job.json() as { status: string }).status, "ok");

    const dashboardRes = await fetch(`${ctx.base}/api/funds/dashboard?date=2026-12-03`, { headers: auth(ctx.cookie) });
    const raw = await dashboardRes.text();
    assert.equal(raw.includes("无来源黄金消息"), false);
    const dashboard = JSON.parse(raw) as {
      disclaimer: string;
      slots: {
        slot: string;
        totalPnl: number | null;
        totalAlert: boolean;
        alerts: string[];
        rows: {
          code: string;
          alert: boolean;
          point: { changePct: number | null; pnlYuan: number | null; confidence: string; quality: string; sourceName: string | null };
          forecast: { direction: string; method: string; confidence: string; rangeLowPct: number | null } | null;
          advice: { dca: string; extra: string };
        }[];
      }[];
      news: { topic: string; state: string; hiddenWithoutUrl: number; items: { title: string; url: string }[] }[];
    };
    assert.equal(dashboard.disclaimer, "仅供参考，非投资建议");
    const slot = dashboard.slots.find((item) => item.slot === "11:20");
    assert.ok(slot);
    assert.equal(slot.totalPnl, 1085);
    assert.equal(slot.totalAlert, true);
    assert.equal(slot.rows.at(-1)?.code, "110022");
    assert.equal(slot.rows.at(-1)?.point.changePct, null);
    const gold = slot.rows.find((row) => row.code === "000307");
    assert.equal(gold?.point.pnlYuan, 105);
    assert.equal(gold?.alert, true);
    assert.equal(gold?.point.confidence, "测试注入");
    assert.equal(gold?.point.sourceName, "测试注入");
    assert.equal(gold?.forecast?.direction, "偏多");
    assert.match(gold?.forecast?.method ?? "", /F1/);
    assert.ok(gold?.forecast?.rangeLowPct !== null);
    assert.match(gold?.advice.dca ?? "", /日常定投/);
    assert.match(gold?.advice.extra ?? "", /额外加仓/);
    assert.equal((gold?.advice.extra ?? "").includes("建议买入"), false);
    const semi = slot.rows.find((row) => row.code === "020465");
    assert.equal(semi?.point.quality, "proxy");
    assert.equal(dashboard.news.find((item) => item.topic === "macro:semi")?.items[0]?.url, "https://example.test/news/semi");
    const goldNews = dashboard.news.find((item) => item.topic === "macro:gold");
    assert.equal(goldNews?.state, "未查到");
    assert.ok((goldNews?.hiddenWithoutUrl ?? 0) >= 1);

    await fetch(`${ctx.base}/api/test/jobs/fund-estimate`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({
        slot: "14:30",
        tradingDate: "2026-12-02",
        mode: "inject",
        force: true,
        inject: {
          officialEstimates: {
            "000307": { changePct: 4.2, prev: 2.5, price: 2.6, quotedAt: "2026-12-02T14:30:00+08:00", sourceUrl: "https://example.test/fund/000307" },
          },
        },
      }),
    });
    const calibration = await fetch(`${ctx.base}/api/test/jobs/nav-calibration`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({
        estimateDate: "2026-12-02",
        mode: "inject",
        force: true,
        inject: {
          navs: {
            "000307": { changePct: 0.8, price: 2.55, quotedAt: "2026-12-02T00:00:00+08:00", sourceUrl: "https://example.test/nav/000307" },
          },
        },
      }),
    });
    assert.equal((await calibration.json() as { status: string }).status, "ok");
    const calibrated = await fetch(`${ctx.base}/api/funds/dashboard?date=2026-12-03`, { headers: auth(ctx.cookie) });
    const calibratedBody = await calibrated.json() as { calibrations: { fundCode: string; deviationPct: number | null; note: string }[] };
    const row = calibratedBody.calibrations.find((item) => item.fundCode === "000307");
    assert.equal(row?.deviationPct, -3.4);
    const missingNav = calibratedBody.calibrations.find((item) => item.fundCode === "010736");
    assert.match(missingNav?.note ?? "", /未查到/);

    const stockAdded = await fetch(`${ctx.base}/api/stocks`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({ code: "600519", name: "贵州茅台" }),
    });
    assert.equal(stockAdded.status, 201);
    const preopen = await fetch(`${ctx.base}/api/test/jobs/stock-preopen`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({
        tradingDate: "2026-12-03",
        mode: "inject",
        force: true,
        inject: {
          quotes: {
            "600584.SH": { changePct: 4.7, price: 62.32, prev: 59.52, quotedAt: "2026-12-02T16:14:00+08:00", sourceUrl: "https://example.test/600584" },
          },
          sectors: {
            "931865": { changePct: 2.37, price: 7143.21, quotedAt: "2026-12-02T15:00:00+08:00", sourceUrl: "https://example.test/931865" },
          },
          news: [
            { topic: "ann:600584.SH", title: "长电科技临时公告", url: "https://example.test/ann/600584", publishedAt: "2026-12-02T18:00:00+08:00", sourceName: "示例" },
            { topic: "ann:600584.SH", title: "无链接公告", url: null },
          ],
        },
      }),
    });
    assert.equal((await preopen.json() as { status: string }).status, "ok");
    const stocksRes = await fetch(`${ctx.base}/api/stocks/dashboard?date=2026-12-03`, { headers: auth(ctx.cookie) });
    const stocksRaw = await stocksRes.text();
    assert.equal(stocksRaw.includes("无链接公告"), false);
    const stocks = JSON.parse(stocksRaw) as {
      disclaimer: string;
      preopen: { rows: { code: string; pnlVsCost: number | null; relative: { label: string }; observation: { above: number | null; below: number | null }; forecast: { direction: string } | null; point: { status: string }; announcements: { url: string }[] }[] };
    };
    assert.equal(stocks.disclaimer, "仅供参考，非投资建议");
    const jc = stocks.preopen.rows.find((row) => row.code === "600584.SH");
    assert.equal(jc?.pnlVsCost, 3232);
    assert.equal(jc?.relative.label, "强于板块");
    assert.equal(jc?.observation.above, 63.57);
    assert.equal(jc?.observation.below, 61.07);
    assert.equal(jc?.forecast?.direction, "数据不足");
    assert.equal(jc?.announcements[0]?.url, "https://example.test/ann/600584");
    const newStock = stocks.preopen.rows.find((row) => row.code === "600519.SH");
    assert.equal(newStock?.point.status, "missing");

    const ten = await fetch(`${ctx.base}/api/test/jobs/stock-range`, {
      method: "POST",
      headers: auth(ctx.cookie),
      body: JSON.stringify({
        tradingDate: "2026-12-03",
        mode: "inject",
        force: true,
        inject: {
          quotes: {
            "600584.SH": { changePct: 1.5, price: 63.2, prev: 62.32, quotedAt: "2026-12-03T10:00:00+08:00", sourceUrl: "https://example.test/600584-am" },
          },
          sectors: {
            "931865": { changePct: 1, price: 7200, quotedAt: "2026-12-03T10:00:00+08:00", sourceUrl: "https://example.test/931865-am" },
          },
        },
      }),
    });
    assert.equal((await ten.json() as { status: string }).status, "ok");
    const ranged = await fetch(`${ctx.base}/api/stocks/dashboard?date=2026-12-03`, { headers: auth(ctx.cookie) });
    const rangedBody = await ranged.json() as { ten: { rows: { code: string; forecast: { closeCenter: number | null; direction: string; method: string } | null }[] } };
    const rangedJc = rangedBody.ten.rows.find((row) => row.code === "600584.SH");
    assert.equal(rangedJc?.forecast?.direction, "偏多");
    assert.match(rangedJc?.forecast?.method ?? "", /F1/);
    assert.equal(typeof rangedJc?.forecast?.closeCenter, "number");
  } finally {
    await ctx.close();
  }
});
