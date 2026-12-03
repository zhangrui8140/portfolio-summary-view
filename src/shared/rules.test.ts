import assert from "node:assert/strict";
import test from "node:test";
import { fundAdvice, observationBand } from "./advice.ts";
import { relativeStrength } from "./relative.ts";
import { isTradingDay, previousTradingDay } from "./time.ts";

test("advice discusses 定投 and 额外加仓 separately and does not instruct a buy", () => {
  for (const pct of [null, 0, 3, 3.2, -3.2]) {
    const advice = fundAdvice(pct);
    assert.match(advice.dca, /日常定投/);
    assert.match(advice.extra, /额外加仓/);
    assert.equal(advice.dca.includes("建议买入"), false);
    assert.equal(advice.extra.includes("建议买入"), false);
    assert.equal(advice.extra.includes("目标价"), false);
  }
  assert.match(fundAdvice(3).extra, /未超过/);
  assert.match(fundAdvice(3.01).extra, /不因上涨追加/);
  assert.match(fundAdvice(-3.01).extra, /不要把今天的定投自动升级成加仓/);
});

test("observation triggers are two percent around a sourced price", () => {
  const band = observationBand(50);
  assert.equal(band.above, 51);
  assert.equal(band.below, 49);
  assert.match(band.triggerRule, /不是目标价/);
  const missing = observationBand(null);
  assert.equal(missing.above, null);
  assert.match(missing.observation, /未查到/);
});

test("relative strength is 未查到 unless both changes exist", () => {
  assert.equal(relativeStrength(1, 0.5).label, "强于板块");
  assert.equal(relativeStrength(0.2, 0).label, "基本同步");
  assert.equal(relativeStrength(-1, 0).label, "弱于板块");
  assert.equal(relativeStrength(null, 1).label, "未查到");
});

test("2026 trading calendar follows the SSE closure notice and weekends", () => {
  assert.equal(isTradingDay("2026-12-03"), true);
  assert.equal(isTradingDay("2026-12-05"), false);
  assert.equal(isTradingDay("2026-10-01"), false);
  assert.equal(isTradingDay("2026-01-04"), false);
  assert.equal(previousTradingDay("2026-12-03"), "2026-12-02");
  assert.equal(previousTradingDay("2026-10-08"), "2026-09-30");
});
