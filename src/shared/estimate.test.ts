import assert from "node:assert/strict";
import test from "node:test";
import { intradayEstimatedPnl, intradayPnlOrNull, summarizeIntradayPnl, unrealizedPnl } from "./estimate.ts";

test("intraday pnl is previous NAV times change times shares", () => {
  assert.equal(intradayEstimatedPnl(1.5, 1, 1000), 15);
  assert.equal(intradayEstimatedPnl(2.5, -4.2, 1000), -105);
  assert.equal(intradayEstimatedPnl(1.2345, 0.33, 800), 3.26);
});

test("missing estimate inputs stay null and are not coerced to zero", () => {
  assert.equal(intradayPnlOrNull({ prevNav: null, changePct: 1, shares: 1000 }), null);
  assert.equal(intradayPnlOrNull({ prevNav: 1, changePct: null, shares: 1000 }), null);
  assert.equal(intradayPnlOrNull({ prevNav: 1, changePct: 1, shares: null }), null);
  assert.equal(intradayPnlOrNull({ prevNav: 1, changePct: 0, shares: 1000 }), 0);
});

test("total pnl is withheld when any held fund is missing", () => {
  const incomplete = summarizeIntradayPnl([
    { prevNav: 2, changePct: 4, shares: 1000 },
    { prevNav: null, changePct: null, shares: 800 },
  ]);
  assert.equal(incomplete.total, null);
  assert.equal(incomplete.complete, false);

  const complete = summarizeIntradayPnl([
    { prevNav: 2, changePct: 4, shares: 1000 },
    { prevNav: 2, changePct: 20, shares: 800 },
    { prevNav: null, changePct: null, shares: null },
  ]);
  assert.equal(complete.total, 400);
  assert.equal(complete.complete, true);
});

test("stock unrealized pnl uses demo cost", () => {
  assert.equal(unrealizedPnl(62.32, 30, 100), 3232);
});
