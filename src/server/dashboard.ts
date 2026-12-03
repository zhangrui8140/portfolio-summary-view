import type { DatabaseSync } from "node:sqlite";
import { fundAdvice, observationBand, riskNotes } from "../shared/advice.ts";
import { DISCLAIMER, FORECAST_METHOD_TEXT, HOLDINGS_NOTE } from "../shared/constants.ts";
import type { FundDashboard, FundRow, NewsBlock, NewsView, PointView, RunView, StockDashboard, StockRow } from "../shared/dto.ts";
import { intradayPnlOrNull, summarizeIntradayPnl } from "../shared/estimate.ts";
import { fundAlertText, isFundMoveAlert, isTotalPnlAlert, totalAlertText } from "../shared/alerts.ts";
import { closePriceRange, type ForecastResult } from "../shared/forecast.ts";
import { aggregateSentiment, type ShownNews } from "../shared/news.ts";
import { relativeStrength } from "../shared/relative.ts";
import { sectorIndexFor } from "../shared/symbols.ts";
import { isTradingDay, previousTradingDay, shanghaiStamp } from "../shared/time.ts";
import { num, one, rows, text, type SqlRow } from "./db.ts";

function runView(row: SqlRow | undefined): RunView {
  if (!row) return null;
  return {
    status: text(row, "status") ?? "",
    trigger: text(row, "trigger") ?? "",
    message: text(row, "message") ?? "",
    finishedAt: text(row, "finished_at") ?? "",
  };
}

function pointView(row: SqlRow | undefined, shares: number | null, kind: "fund" | "stock"): PointView {
  if (!row || text(row, "status") !== "ok") {
    return {
      status: "missing",
      quality: "missing",
      label: "未查到",
      changePct: null,
      price: null,
      prev: null,
      pnlYuan: null,
      sourceName: null,
      sourceUrl: null,
      quotedAt: null,
      confidence: "未查到",
      note: text(row, "note") ?? "尚未抓取",
    };
  }
  const changePct = num(row, "change_pct");
  const prev = num(row, "prev_value");
  const price = num(row, "price");
  const pnlYuan = kind === "fund" ? intradayPnlOrNull({ prevNav: prev, changePct, shares }) : num(row, "pnl_yuan");
  return {
    status: "ok",
    quality: text(row, "quality") ?? "quote",
    label: text(row, "label") ?? "",
    changePct,
    price,
    prev,
    pnlYuan: kind === "stock" ? pnlYuan : pnlYuan,
    sourceName: text(row, "source_name"),
    sourceUrl: text(row, "source_url"),
    quotedAt: text(row, "quoted_at"),
    confidence: text(row, "confidence") ?? "未查到",
    note: text(row, "note") ?? "",
  };
}

function forecastView(row: SqlRow | undefined, prevClose: number | null, withClose: boolean): FundRow["forecast"] {
  if (!row) return null;
  let detail: ForecastResult | null = null;
  try {
    detail = JSON.parse(text(row, "detail_json") ?? "null") as ForecastResult;
  } catch {
    detail = null;
  }
  const forecast = {
    centerPct: num(row, "center_pct"),
    rangeLowPct: num(row, "range_low"),
    rangeHighPct: num(row, "range_high"),
  };
  const close = withClose ? closePriceRange(prevClose, forecast) : { low: null, center: null, high: null };
  return {
    direction: text(row, "direction") ?? "数据不足",
    rangeLowPct: forecast.rangeLowPct,
    rangeHighPct: forecast.rangeHighPct,
    centerPct: forecast.centerPct,
    centerSource: detail?.centerSource ?? "none",
    confidence: text(row, "confidence") ?? "未查到",
    method: text(row, "method") ?? FORECAST_METHOD_TEXT,
    computedAt: text(row, "computed_at") ?? "",
    closeLow: close.low,
    closeCenter: close.center,
    closeHigh: close.high,
  };
}

function latestRun(db: DatabaseSync, job: string, tradingDate: string): SqlRow | undefined {
  return one(db, "SELECT * FROM runs WHERE job = ? AND trading_date = ? ORDER BY id DESC LIMIT 1", job, tradingDate);
}

function latestPoint(db: DatabaseSync, code: string, tradingDate: string, slot: string): SqlRow | undefined {
  return one(
    db,
    "SELECT * FROM points WHERE symbol_code = ? AND trading_date = ? AND slot = ? ORDER BY id DESC LIMIT 1",
    code,
    tradingDate,
    slot,
  );
}

function latestForecast(db: DatabaseSync, code: string, tradingDate: string, slot: string): SqlRow | undefined {
  return one(
    db,
    "SELECT * FROM forecasts WHERE symbol_code = ? AND trading_date = ? AND slot = ? ORDER BY id DESC LIMIT 1",
    code,
    tradingDate,
    slot,
  );
}

function newsBlock(db: DatabaseSync, topic: string, title: string, tradingDate: string): NewsBlock {
  const latest = one(
    db,
    `SELECT n.run_id AS run_id FROM news n JOIN runs r ON r.id = n.run_id
     WHERE n.topic = ? AND r.trading_date = ? ORDER BY n.id DESC LIMIT 1`,
    topic,
    tradingDate,
  );
  if (!latest) {
    return { topic, title, items: [], hiddenWithoutUrl: 0, state: "未查到" };
  }
  const runId = num(latest, "run_id");
  const list = rows(db, "SELECT * FROM news WHERE run_id = ? AND topic = ? ORDER BY id", runId, topic);
  const items: NewsView[] = [];
  let hiddenWithoutUrl = 0;
  for (const row of list) {
    if (text(row, "status") === "shown" && text(row, "url")) {
      items.push({
        title: text(row, "title") ?? "",
        url: text(row, "url") ?? "",
        publishedAt: text(row, "published_at"),
        sourceName: text(row, "source_name") ?? "来源页面",
        sentiment: text(row, "sentiment") ?? "unknown",
      });
    } else {
      hiddenWithoutUrl += 1;
    }
  }
  return { topic, title, items, hiddenWithoutUrl, state: items.length > 0 ? "已展示" : "未查到" };
}

function fundRows(db: DatabaseSync, tradingDate: string, slot: "11:20" | "14:30"): FundRow[] {
  const funds = rows(db, "SELECT * FROM funds ORDER BY code");
  const built = funds.map((fund) => {
    const code = text(fund, "code") ?? "";
    const pointRow = latestPoint(db, code, tradingDate, slot);
    const shares = num(fund, "shares");
    const point = pointView(pointRow, shares, "fund");
    const alert = isFundMoveAlert(point.changePct);
    const proxy = point.status === "ok" && point.quality === "proxy";
    return {
      code,
      name: text(fund, "name") ?? "",
      shares,
      costNav: num(fund, "cost_nav"),
      proxyKind: text(fund, "proxy_kind") ?? "unknown",
      isDemo: num(fund, "is_demo") === 1,
      alert,
      point,
      forecast: forecastView(latestForecast(db, code, tradingDate, slot), null, false),
      advice: fundAdvice(point.status === "ok" ? point.changePct : null),
      risks: riskNotes({
        missingQuote: point.status !== "ok",
        proxy,
        moveAlert: alert,
        sentiment: "unknown",
        demoHolding: num(fund, "is_demo") === 1,
      }),
    } satisfies FundRow;
  });
  return built.sort((a, b) => Number(b.alert) - Number(a.alert) || a.code.localeCompare(b.code));
}

export function fundDashboard(db: DatabaseSync, tradingDate = shanghaiStamp().date): FundDashboard {
  const slots = (["11:20", "14:30"] as const).map((slot) => {
    const job = slot === "11:20" ? "fund_1120" : "fund_1430";
    const list = fundRows(db, tradingDate, slot);
    const summary = summarizeIntradayPnl(list.map((row) => ({
      prevNav: row.point.prev,
      changePct: row.point.status === "ok" ? row.point.changePct : null,
      shares: row.shares,
    })));
    const totalAlert = isTotalPnlAlert(summary.total, summary.complete);
    const alerts = list.filter((row) => row.alert && row.point.changePct !== null).map((row) => fundAlertText(row.name, row.code, row.point.changePct ?? 0));
    if (totalAlert && summary.total !== null) alerts.unshift(totalAlertText(summary.total));
    return {
      slot,
      run: runView(latestRun(db, job, tradingDate)),
      totalPnl: summary.total,
      totalComplete: summary.complete,
      totalAlert,
      totalNote: summary.note,
      alerts,
      rows: list,
    };
  });
  const news = [
    newsBlock(db, "macro:semi", "半导体", tradingDate),
    newsBlock(db, "macro:gold", "黄金", tradingDate),
    newsBlock(db, "macro:csi300", "沪深300", tradingDate),
  ];
  const sentimentFor = (kind: string) => {
    const topic = kind === "gold" ? "macro:gold" : kind === "csi300" ? "macro:csi300" : kind === "semi" ? "macro:semi" : "";
    const block = news.find((item) => item.topic === topic);
    const shown: ShownNews[] = (block?.items ?? []).map((item) => ({
      ...item,
      topic: block?.topic ?? "",
      sentiment: item.sentiment === "positive" || item.sentiment === "negative" || item.sentiment === "neutral" ? item.sentiment : "unknown",
    }));
    return aggregateSentiment(shown);
  };
  for (const slot of slots) {
    slot.rows = slot.rows.map((row) => ({
      ...row,
      risks: riskNotes({
        missingQuote: row.point.status !== "ok",
        proxy: row.point.status === "ok" && row.point.quality === "proxy",
        moveAlert: row.alert,
        sentiment: sentimentFor(row.proxyKind),
        demoHolding: row.isDemo,
      }),
    }));
  }
  const estimateDate = previousTradingDay(tradingDate) ?? tradingDate;
  const calibrations = rows(db, "SELECT * FROM funds ORDER BY code").map((fund) => {
    const code = text(fund, "code") ?? "";
    const row = one(
      db,
      "SELECT * FROM calibrations WHERE fund_code = ? AND estimate_date = ? ORDER BY id DESC LIMIT 1",
      code,
      estimateDate,
    );
    return {
      fundCode: code,
      fundName: text(fund, "name") ?? "",
      estimateDate,
      estimateChangePct: num(row, "estimate_change_pct"),
      officialChangePct: num(row, "official_change_pct"),
      officialNav: num(row, "official_nav"),
      deviationPct: num(row, "deviation_pct"),
      sourceName: text(row, "source_name"),
      sourceUrl: text(row, "source_url"),
      confidence: text(row, "confidence") ?? "未查到",
      note: text(row, "note") ?? "尚未校准",
    };
  });
  return {
    disclaimer: DISCLAIMER,
    holdingsNote: HOLDINGS_NOTE,
    tradingDate,
    isTradingDay: isTradingDay(tradingDate),
    slots,
    calibrations,
    news,
  };
}

function stockRows(db: DatabaseSync, tradingDate: string, slot: "preopen" | "10:00"): StockRow[] {
  return rows(db, "SELECT * FROM stocks ORDER BY code").map((stock) => {
    const code = text(stock, "code") ?? "";
    const sector = text(stock, "sector") ?? "未分类";
    const shares = num(stock, "shares");
    const cost = num(stock, "cost_price");
    const point = pointView(latestPoint(db, code, tradingDate, slot), shares, "stock");
    const index = sectorIndexFor(sector);
    const sectorPoint = index ? latestPoint(db, index.code, tradingDate, slot) : undefined;
    const sectorChange = text(sectorPoint, "status") === "ok" ? num(sectorPoint, "change_pct") : null;
    const quoteDate = point.quotedAt?.slice(0, 10) ?? "";
    const sectorDate = text(sectorPoint, "quoted_at")?.slice(0, 10) ?? "";
    const relative = relativeStrength(
      point.status === "ok" && quoteDate && quoteDate === sectorDate ? point.changePct : null,
      quoteDate && quoteDate === sectorDate ? sectorChange : null,
    );
    const observation = observationBand(point.status === "ok" ? point.price : null);
    const pnlVsCost = point.status === "ok" && point.price !== null && cost !== null && shares !== null
      ? Math.round(((point.price - cost) * shares + Number.EPSILON) * 100) / 100
      : null;
    const announcements = newsBlock(db, `ann:${code}`, "公司公告", tradingDate);
    const policy = newsBlock(db, `policy:${code}`, "国务院政策", tradingDate);
    const sectorNews = newsBlock(db, `sector:${code}`, "板块新闻", tradingDate);
    return {
      code,
      name: text(stock, "name") ?? "",
      sector,
      sectorIndex: index ? `${index.name} ${index.code}` : null,
      shares,
      costPrice: cost,
      isDemo: num(stock, "is_demo") === 1,
      point: { ...point, pnlYuan: pnlVsCost },
      pnlVsCost,
      relative,
      sectorMove: index ? pointView(sectorPoint, null, "fund") : null,
      forecast: forecastView(latestForecast(db, code, tradingDate, slot), point.prev, slot === "10:00"),
      observation: {
        above: observation.above,
        below: observation.below,
        text: observation.observation,
        rule: observation.triggerRule,
      },
      risks: riskNotes({
        missingQuote: point.status !== "ok",
        proxy: false,
        moveAlert: false,
        sentiment: "unknown",
        demoHolding: num(stock, "is_demo") === 1,
      }),
      announcements: announcements.items,
      policy: policy.items,
      sectorNews: sectorNews.items,
      hiddenWithoutUrl: announcements.hiddenWithoutUrl + policy.hiddenWithoutUrl + sectorNews.hiddenWithoutUrl,
    };
  });
}

export function stockDashboard(db: DatabaseSync, tradingDate = shanghaiStamp().date): StockDashboard {
  return {
    disclaimer: DISCLAIMER,
    holdingsNote: HOLDINGS_NOTE,
    tradingDate,
    isTradingDay: isTradingDay(tradingDate),
    preopen: { run: runView(latestRun(db, "stock_preopen", tradingDate)), rows: stockRows(db, tradingDate, "preopen") },
    ten: { run: runView(latestRun(db, "stock_1000", tradingDate)), rows: stockRows(db, tradingDate, "10:00") },
  };
}
