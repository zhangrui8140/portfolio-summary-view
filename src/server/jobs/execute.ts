import type { DatabaseSync } from "node:sqlite";
import { intradayPnlOrNull, unrealizedPnlOrNull } from "../../shared/estimate.ts";
import { forecastReference, type QuoteQuality, type Sentiment } from "../../shared/forecast.ts";
import { round2 } from "../../shared/number.ts";
import { aggregateSentiment, decideNews, isSourceUrl, type NewsDraft } from "../../shared/news.ts";
import { sectorIndexFor } from "../../shared/symbols.ts";
import { isTradingDay, previousTradingDay, shanghaiStamp } from "../../shared/time.ts";
import { num, one, rows, text } from "../db.ts";
import {
  fetchAnnouncements,
  fetchArticles,
  fetchCsi300,
  fetchFundInfo,
  fetchGold,
  fetchGoldEtf,
  fetchIndex,
  fetchOfficialNav,
  fetchPolicy,
  fetchTencent,
} from "../providers/live.ts";
import type { ParsedPoint } from "../providers/parse.ts";

export type InjectPoint = {
  changePct?: number | null;
  price?: number | null;
  prev?: number | null;
  quotedAt?: string;
  sourceUrl?: string | null;
};

export type InjectPayload = {
  officialEstimates?: Record<string, InjectPoint>;
  proxies?: Partial<Record<string, InjectPoint>>;
  quotes?: Record<string, InjectPoint>;
  navs?: Record<string, InjectPoint>;
  sectors?: Record<string, InjectPoint>;
  news?: NewsDraft[];
};

export type JobRequest = {
  tradingDate: string;
  force?: boolean;
  mode: "live" | "inject";
  trigger: "schedule" | "manual" | "inject";
  inject?: InjectPayload;
};

export type JobResult = { runId: number; status: "ok" | "skipped" | "error"; message: string };

type FundRecord = { code: string; name: string; shares: number | null; proxyKind: string };
type StockRecord = { code: string; name: string; sector: string; shares: number | null; cost: number | null };

function fromInject(raw: InjectPoint | undefined, label: string): ParsedPoint {
  if (!raw || typeof raw.changePct !== "number" || !Number.isFinite(raw.changePct)) return { ok: false, reason: "未查到" };
  if (!isSourceUrl(raw.sourceUrl)) return { ok: false, reason: "行情缺少来源链接" };
  const quotedAt = raw.quotedAt ?? "";
  const sessionDate = quotedAt.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return { ok: false, reason: "行情时间未查到" };
  return {
    ok: true,
    price: typeof raw.price === "number" ? raw.price : null,
    prev: typeof raw.prev === "number" ? raw.prev : null,
    changePct: raw.changePct,
    quotedAt,
    sessionDate,
    sourceName: "测试注入",
    sourceUrl: raw.sourceUrl,
    label,
  };
}

function usable(point: ParsedPoint, tradingDate: string, priorDate: string | null, allowPrior: boolean): ParsedPoint {
  if (!point.ok) return point;
  if (point.sessionDate === tradingDate) return point;
  if (allowPrior && priorDate && point.sessionDate === priorDate) return point;
  return { ok: false, reason: "行情不是该交易日，未当作当日估算" };
}

function fundsOf(db: DatabaseSync): FundRecord[] {
  return rows(db, "SELECT * FROM funds ORDER BY code").map((row) => ({
    code: text(row, "code") ?? "",
    name: text(row, "name") ?? "",
    shares: num(row, "shares"),
    proxyKind: text(row, "proxy_kind") ?? "unknown",
  }));
}

function stocksOf(db: DatabaseSync): StockRecord[] {
  return rows(db, "SELECT * FROM stocks ORDER BY code").map((row) => ({
    code: text(row, "code") ?? "",
    name: text(row, "name") ?? "",
    sector: text(row, "sector") ?? "未分类",
    shares: num(row, "shares"),
    cost: num(row, "cost_price"),
  }));
}

function beginRun(db: DatabaseSync, job: string, tradingDate: string, trigger: string, startedAt: string): number {
  const info = db.prepare(
    "INSERT INTO runs (job, trading_date, trigger, status, message, started_at, finished_at) VALUES (?, ?, ?, 'running', '', ?, ?)",
  ).run(job, tradingDate, trigger, startedAt, startedAt);
  return Number(info.lastInsertRowid);
}

function finishRun(db: DatabaseSync, runId: number, status: string, message: string, finishedAt: string): void {
  db.prepare("UPDATE runs SET status = ?, message = ?, finished_at = ? WHERE id = ?").run(status, message, finishedAt, runId);
}

function marketConfidence(point: ParsedPoint, quality: string, injected: boolean): string {
  if (!point.ok) return "未查到";
  if (injected) return "测试注入";
  return quality === "proxy" ? "中" : "高";
}

function insertPoint(db: DatabaseSync, input: {
  runId: number;
  symbolType: string;
  symbolCode: string;
  tradingDate: string;
  slot: string;
  point: ParsedPoint;
  quality: string;
  pnl: number | null;
  prevNav: number | null;
  injected: boolean;
  capturedAt: string;
}): void {
  const point = input.point;
  const ok = point.ok;
  const note = !ok
    ? point.reason
    : input.injected
      ? "测试注入，不是行情抓取。"
      : input.quality === "proxy"
        ? `代理行情：${point.label}`
        : point.label;
  db.prepare(
    `INSERT INTO points (
      run_id, symbol_type, symbol_code, trading_date, slot, status, quality, label,
      price, prev_value, change_pct, pnl_yuan, source_name, source_url, quoted_at,
      captured_at, confidence, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.runId,
    input.symbolType,
    input.symbolCode,
    input.tradingDate,
    input.slot,
    ok ? "ok" : "missing",
    ok ? input.quality : "missing",
    ok ? point.label : "未查到",
    ok ? point.price : null,
    ok ? (input.prevNav ?? point.prev) : null,
    ok ? point.changePct : null,
    ok ? input.pnl : null,
    ok ? point.sourceName : null,
    ok ? point.sourceUrl : null,
    ok ? point.quotedAt : null,
    input.capturedAt,
    marketConfidence(point, input.quality, input.injected),
    note,
  );
}

function insertForecast(db: DatabaseSync, input: {
  runId: number;
  symbolType: string;
  symbolCode: string;
  tradingDate: string;
  slot: string;
  quoteChangePct: number | null;
  sectorChangePct: number | null;
  sentiment: Sentiment;
  quoteQuality: QuoteQuality;
  asOf: string;
}): void {
  const result = forecastReference({
    quoteChangePct: input.quoteChangePct,
    sectorChangePct: input.sectorChangePct,
    sentiment: input.sentiment,
    quoteQuality: input.quoteQuality,
    asOf: input.asOf,
  });
  db.prepare(
    `INSERT INTO forecasts (
      run_id, symbol_type, symbol_code, trading_date, slot, direction, range_low, range_high,
      center_pct, method, confidence, computed_at, detail_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.runId,
    input.symbolType,
    input.symbolCode,
    input.tradingDate,
    input.slot,
    result.direction,
    result.rangeLowPct,
    result.rangeHighPct,
    result.centerPct,
    result.method,
    result.confidence,
    result.computedAt,
    JSON.stringify(result),
  );
}

function insertNews(db: DatabaseSync, runId: number, drafts: NewsDraft[], capturedAt: string): void {
  const decision = decideNews(drafts);
  const insert = db.prepare(
    `INSERT INTO news (run_id, topic, status, title, url, published_at, source_name, sentiment, reason, captured_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const item of decision.shown) {
    insert.run(runId, item.topic, "shown", item.title, item.url, item.publishedAt, item.sourceName, item.sentiment, "有来源链接", capturedAt);
  }
  for (const item of decision.rejected) {
    insert.run(runId, item.topic, "rejected", "", null, null, null, null, item.reason, capturedAt);
  }
}

async function proxyPoint(kind: string, tradingDate: string, request: JobRequest): Promise<ParsedPoint> {
  if (request.mode === "inject") {
    const label = kind === "gold" ? "黄金代理" : kind === "csi300" ? "沪深300代理" : kind === "semi" ? "中证半导体产业代理" : "代理";
    return fromInject(request.inject?.proxies?.[kind], label);
  }
  if (kind === "gold") {
    const gold = await fetchGold();
    if (gold.ok && gold.sessionDate === tradingDate) return gold;
    const etf = await fetchGoldEtf();
    if (etf.ok && etf.sessionDate === tradingDate) return etf;
    return { ok: false, reason: "黄金代理行情未查到" };
  }
  if (kind === "csi300") return fetchCsi300(tradingDate);
  if (kind === "semi") return fetchIndex("931865", tradingDate, "中证半导体产业指数");
  return { ok: false, reason: "没有对应的代理指数" };
}

function macroTopic(kind: string): string | null {
  if (kind === "gold") return "macro:gold";
  if (kind === "csi300") return "macro:csi300";
  if (kind === "semi") return "macro:semi";
  return null;
}

async function collectMacro(request: JobRequest): Promise<NewsDraft[]> {
  if (request.mode === "inject") return (request.inject?.news ?? []).filter((item) => item.topic.startsWith("macro:"));
  const specs = [
    ["macro:semi", "半导体"],
    ["macro:gold", "黄金"],
    ["macro:csi300", "沪深300"],
  ] as const;
  const batches = await Promise.all(specs.map(async ([topic, keyword]) => {
    const [articles, policy] = await Promise.all([fetchArticles(keyword), fetchPolicy(keyword)]);
    return [...articles, ...policy].map((item) => ({ ...item, topic }));
  }));
  return batches.flat();
}

function sectorKeyword(sector: string, name: string): string {
  if (sector.includes("半导体")) return "半导体";
  if (sector.includes("人工智能")) return "人工智能";
  if (sector.includes("机器人") || sector.includes("轴承")) return "机器人";
  if (sector.includes("精密") || sector.includes("传动")) return "机床";
  return name;
}

function skip(db: DatabaseSync, job: string, tradingDate: string, trigger: string, now: string): JobResult {
  const runId = beginRun(db, job, tradingDate, trigger, now);
  const message = "非交易日（Asia/Shanghai），未抓取。测试可传 force=true。";
  finishRun(db, runId, "skipped", message, now);
  return { runId, status: "skipped", message };
}

async function guarded(db: DatabaseSync, runId: number, work: () => Promise<string>): Promise<JobResult> {
  try {
    const message = await work();
    finishRun(db, runId, "ok", message, shanghaiStamp().iso);
    return { runId, status: "ok", message };
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* no open transaction */ }
    finishRun(db, runId, "error", "任务失败", shanghaiStamp().iso);
    console.error(error);
    return { runId, status: "error", message: "任务失败" };
  }
}

export async function runFundEstimate(db: DatabaseSync, slot: "11:20" | "14:30", request: JobRequest): Promise<JobResult> {
  const now = shanghaiStamp().iso;
  const job = slot === "11:20" ? "fund_1120" : "fund_1430";
  if (!request.force && !isTradingDay(request.tradingDate)) return skip(db, job, request.tradingDate, request.trigger, now);
  const runId = beginRun(db, job, request.tradingDate, request.trigger, now);
  return guarded(db, runId, async () => {
    const news = await collectMacro(request);
    const prior = previousTradingDay(request.tradingDate);
    const prepared = [];
    for (const fund of fundsOf(db)) {
      let officialRaw: ParsedPoint;
      let prevNav: number | null;
      if (request.mode === "inject") {
        officialRaw = fromInject(request.inject?.officialEstimates?.[fund.code], "官方日内估值");
        prevNav = officialRaw.ok ? officialRaw.prev : null;
        const nav = request.inject?.navs?.[fund.code];
        if (prevNav === null && nav && isSourceUrl(nav.sourceUrl) && typeof nav.price === "number") prevNav = nav.price;
      } else {
        const live = await fetchFundInfo(fund.code, request.tradingDate);
        officialRaw = live.official;
        prevNav = live.prevNav;
      }
      const official = usable(officialRaw, request.tradingDate, prior, false);
      const proxyRaw = await proxyPoint(fund.proxyKind, request.tradingDate, request);
      const proxy = usable(proxyRaw, request.tradingDate, prior, false);
      const chosen = official.ok ? official : proxy.ok ? proxy : official.ok === false ? official : proxy;
      const quality = official.ok ? "official" : proxy.ok ? "proxy" : "missing";
      const quoteChange = chosen.ok ? chosen.changePct : null;
      const sectorChange = official.ok && proxy.ok ? proxy.changePct : null;
      const topic = macroTopic(fund.proxyKind);
      prepared.push({ fund, chosen, quality, prevNav, quoteChange, sectorChange, topic });
    }
    db.exec("BEGIN");
    insertNews(db, runId, news, now);
    for (const item of prepared) {
      const pnl = item.chosen.ok ? intradayPnlOrNull({ prevNav: item.prevNav, changePct: item.quoteChange, shares: item.fund.shares }) : null;
      insertPoint(db, {
        runId,
        symbolType: "fund",
        symbolCode: item.fund.code,
        tradingDate: request.tradingDate,
        slot,
        point: item.chosen,
        quality: item.quality,
        pnl,
        prevNav: item.prevNav,
        injected: request.mode === "inject",
        capturedAt: now,
      });
      insertForecast(db, {
        runId,
        symbolType: "fund",
        symbolCode: item.fund.code,
        tradingDate: request.tradingDate,
        slot,
        quoteChangePct: item.quoteChange,
        sectorChangePct: item.sectorChange,
        sentiment: aggregateSentiment(decideNews(news.filter((entry) => entry.topic === item.topic)).shown),
        quoteQuality: (item.quality === "official" || item.quality === "proxy" ? item.quality : "missing") satisfies QuoteQuality,
        asOf: now,
      });
    }
    db.exec("COMMIT");
    return `${slot} 已处理 ${prepared.length} 只基金`;
  });
}

export async function runNavCalibration(db: DatabaseSync, request: JobRequest & { estimateDate: string }): Promise<JobResult> {
  const now = shanghaiStamp().iso;
  const estimateDate = request.estimateDate;
  if (!request.force && !isTradingDay(estimateDate)) return skip(db, "nav_calibration", estimateDate, request.trigger, now);
  const runId = beginRun(db, "nav_calibration", estimateDate, request.trigger, now);
  return guarded(db, runId, async () => {
    const prepared = [];
    for (const fund of fundsOf(db)) {
      let estimateChange: number | null = null;
      let estimateSlot: string | null = null;
      for (const slot of ["14:30", "11:20"]) {
        const row = one(
          db,
          "SELECT change_pct FROM points WHERE symbol_code = ? AND trading_date = ? AND slot = ? AND status = 'ok' ORDER BY id DESC LIMIT 1",
          fund.code,
          estimateDate,
          slot,
        );
        if (num(row, "change_pct") !== null) {
          estimateChange = num(row, "change_pct");
          estimateSlot = slot;
          break;
        }
      }
      let official: ParsedPoint;
      if (request.mode === "inject") official = fromInject(request.inject?.navs?.[fund.code], "官方单位净值");
      else official = await fetchOfficialNav(fund.code, estimateDate);
      if (official.ok && official.sessionDate !== estimateDate) official = { ok: false, reason: "官方净值不是该交易日" };
      const officialChange = official.ok ? official.changePct : null;
      const deviation = estimateChange !== null && officialChange !== null ? round2(officialChange - estimateChange) : null;
      let note = "偏差 = 官方涨跌幅 − 估算涨跌幅";
      if (estimateChange === null) note = "当日估算未查到，无法对照官方净值";
      else if (!official.ok) note = official.reason;
      prepared.push({ fund, estimateChange, estimateSlot, official, officialChange, deviation, note });
    }
    const insert = db.prepare(
      `INSERT INTO calibrations (
        run_id, fund_code, estimate_date, estimate_slot, estimate_change_pct, official_nav,
        official_change_pct, deviation_pct, source_name, source_url, confidence, note, calibrated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    db.exec("BEGIN");
    for (const item of prepared) {
      const ok = item.official.ok;
      insert.run(
        runId,
        item.fund.code,
        estimateDate,
        item.estimateSlot,
        item.estimateChange,
        ok ? item.official.price : null,
        item.officialChange,
        item.deviation,
        ok ? item.official.sourceName : null,
        ok ? item.official.sourceUrl : null,
        !ok || item.estimateChange === null ? "未查到" : request.mode === "inject" ? "测试注入" : "高",
        item.note,
        now,
      );
    }
    db.exec("COMMIT");
    return `已对照 ${estimateDate} 的官方净值`;
  });
}

async function stockQuotes(stocks: StockRecord[], request: JobRequest): Promise<Map<string, ParsedPoint>> {
  if (request.mode === "inject") {
    return new Map(stocks.map((stock) => [stock.code, fromInject(request.inject?.quotes?.[stock.code], stock.name)]));
  }
  return fetchTencent(stocks.map((stock) => stock.code));
}

async function sectorQuotes(stocks: StockRecord[], request: JobRequest, tradingDate: string): Promise<Map<string, ParsedPoint>> {
  const map = new Map<string, ParsedPoint>();
  for (const stock of stocks) {
    const index = sectorIndexFor(stock.sector);
    if (!index || map.has(index.code)) continue;
    if (request.mode === "inject") map.set(index.code, fromInject(request.inject?.sectors?.[index.code], index.name));
    else map.set(index.code, await fetchIndex(index.code, tradingDate, index.name));
  }
  return map;
}

async function stockNews(stock: StockRecord, request: JobRequest): Promise<NewsDraft[]> {
  if (request.mode === "inject") {
    return (request.inject?.news ?? []).filter((item) => item.topic.endsWith(stock.code));
  }
  const [announcements, policy, articles] = await Promise.all([
    fetchAnnouncements(stock.code),
    fetchPolicy(stock.name),
    fetchArticles(sectorKeyword(stock.sector, stock.name)),
  ]);
  return [
    ...announcements.map((item) => ({ ...item, topic: `ann:${stock.code}`, sourceName: "东方财富公告" })),
    ...policy.map((item) => ({ ...item, topic: `policy:${stock.code}` })),
    ...articles.map((item) => ({ ...item, topic: `sector:${stock.code}` })),
  ];
}

async function runStockJob(db: DatabaseSync, slot: "preopen" | "10:00", job: string, request: JobRequest): Promise<JobResult> {
  const now = shanghaiStamp().iso;
  if (!request.force && !isTradingDay(request.tradingDate)) return skip(db, job, request.tradingDate, request.trigger, now);
  const runId = beginRun(db, job, request.tradingDate, request.trigger, now);
  return guarded(db, runId, async () => {
    const stocks = stocksOf(db);
    const prior = previousTradingDay(request.tradingDate);
    const allowPrior = slot === "preopen";
    const quotes = await stockQuotes(stocks, request);
    const sectors = await sectorQuotes(stocks, request, request.tradingDate);
    const newsByCode = new Map<string, NewsDraft[]>();
    for (const stock of stocks) newsByCode.set(stock.code, await stockNews(stock, request));
    db.exec("BEGIN");
    for (const [indexCode, point] of sectors) {
      const usablePoint = usable(point, request.tradingDate, prior, allowPrior);
      insertPoint(db, {
        runId,
        symbolType: "index",
        symbolCode: indexCode,
        tradingDate: request.tradingDate,
        slot,
        point: usablePoint,
        quality: "quote",
        pnl: null,
        prevNav: usablePoint.ok ? usablePoint.prev : null,
        injected: request.mode === "inject",
        capturedAt: now,
      });
    }
    for (const stock of stocks) {
      const raw = quotes.get(stock.code) ?? { ok: false as const, reason: "行情未查到" };
      const point = usable(raw, request.tradingDate, prior, allowPrior);
      const index = sectorIndexFor(stock.sector);
      const sectorPoint = index ? sectors.get(index.code) : undefined;
      const sectorUsable = sectorPoint ? usable(sectorPoint, request.tradingDate, prior, allowPrior) : { ok: false as const, reason: "板块未查到" };
      const drafts = newsByCode.get(stock.code) ?? [];
      insertNews(db, runId, drafts, now);
      insertPoint(db, {
        runId,
        symbolType: "stock",
        symbolCode: stock.code,
        tradingDate: request.tradingDate,
        slot,
        point,
        quality: "quote",
        pnl: point.ok ? unrealizedPnlOrNull(point.price, stock.cost, stock.shares) : null,
        prevNav: point.ok ? point.prev : null,
        injected: request.mode === "inject",
        capturedAt: now,
      });
      insertForecast(db, {
        runId,
        symbolType: "stock",
        symbolCode: stock.code,
        tradingDate: request.tradingDate,
        slot,
        quoteChangePct: point.ok && point.sessionDate === request.tradingDate ? point.changePct : null,
        sectorChangePct: sectorUsable.ok && sectorUsable.sessionDate === request.tradingDate ? sectorUsable.changePct : null,
        sentiment: aggregateSentiment(decideNews(drafts).shown),
        quoteQuality: point.ok && point.sessionDate === request.tradingDate ? "quote" : "missing",
        asOf: now,
      });
    }
    db.exec("COMMIT");
    return slot === "preopen" ? `盘前简报已处理 ${stocks.length} 只股票` : `10:00 区间已处理 ${stocks.length} 只股票`;
  });
}

export function runStockPreopen(db: DatabaseSync, request: JobRequest): Promise<JobResult> {
  return runStockJob(db, "preopen", "stock_preopen", request);
}

export function runStockRange(db: DatabaseSync, request: JobRequest): Promise<JobResult> {
  return runStockJob(db, "10:00", "stock_1000", request);
}
