import assert from "node:assert/strict";
import test from "node:test";
import { closePriceRange, forecastReference } from "./forecast.ts";

const at = "2026-12-03T11:20:00+08:00";

test("aligned positive inputs produce 偏多 and a conservative range", () => {
  const result = forecastReference({
    quoteChangePct: 3,
    sectorChangePct: 2,
    sentiment: "positive",
    quoteQuality: "official",
    asOf: at,
  });
  assert.equal(result.direction, "偏多");
  assert.equal(result.centerPct, 3);
  assert.equal(result.halfWidthPct, 2.3);
  assert.equal(result.rangeLowPct, 0.7);
  assert.equal(result.rangeHighPct, 5.3);
  assert.equal(result.confidence, "高");
  assert.match(result.method, /F1/);
  assert.equal(result.computedAt, at);
});

test("score exactly 0.15 stays 震荡", () => {
  const result = forecastReference({
    quoteChangePct: 0.45,
    sectorChangePct: null,
    sentiment: "unknown",
    quoteQuality: "quote",
    asOf: at,
  });
  assert.equal(result.score, 0.15);
  assert.equal(result.direction, "震荡");
  assert.equal(result.confidence, "低");
});

test("proxy quote caps confidence at 中", () => {
  const result = forecastReference({
    quoteChangePct: 3,
    sectorChangePct: 2,
    sentiment: "positive",
    quoteQuality: "proxy",
    asOf: at,
  });
  assert.equal(result.direction, "偏多");
  assert.equal(result.confidence, "中");
});

test("sector-only input uses the sector as the center and does not invent a quote", () => {
  const result = forecastReference({
    quoteChangePct: null,
    sectorChangePct: -4,
    sentiment: "unknown",
    quoteQuality: "missing",
    asOf: at,
  });
  assert.equal(result.centerSource, "sector");
  assert.equal(result.direction, "偏空");
  assert.equal(result.rangeLowPct, -6.9);
  assert.equal(result.rangeHighPct, -1.1);
  assert.equal(result.confidence, "低");
});

test("sentiment without a market print does not produce a direction or a range", () => {
  const result = forecastReference({
    quoteChangePct: null,
    sectorChangePct: null,
    sentiment: "positive",
    quoteQuality: "missing",
    asOf: at,
  });
  assert.equal(result.direction, "数据不足");
  assert.equal(result.rangeLowPct, null);
  assert.equal(result.rangeHighPct, null);
  assert.equal(result.confidence, "低");
});

test("no inputs are marked 未查到", () => {
  const result = forecastReference({
    quoteChangePct: null,
    sectorChangePct: null,
    sentiment: "unknown",
    quoteQuality: "missing",
    asOf: at,
  });
  assert.equal(result.direction, "数据不足");
  assert.equal(result.confidence, "未查到");
  assert.equal(result.rangeLowPct, null);
});

test("the same inputs always return the same forecast", () => {
  const input = {
    quoteChangePct: -1.2,
    sectorChangePct: 0.4,
    sentiment: "neutral" as const,
    quoteQuality: "official" as const,
    asOf: at,
  };
  assert.deepEqual(forecastReference(input), forecastReference(input));
});

test("close range is withheld when the previous close is missing", () => {
  const forecast = forecastReference({
    quoteChangePct: 1,
    sectorChangePct: 1,
    sentiment: "neutral",
    quoteQuality: "quote",
    asOf: at,
  });
  assert.deepEqual(closePriceRange(null, forecast), { center: null, low: null, high: null });
  const priced = closePriceRange(100, forecast);
  assert.equal(priced.center, 101);
  assert.ok(priced.low !== null && priced.high !== null && priced.low < priced.high);
});
