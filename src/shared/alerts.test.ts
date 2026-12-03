import assert from "node:assert/strict";
import test from "node:test";
import { isFundMoveAlert, isTotalPnlAlert } from "./alerts.ts";

test("fund move alert starts strictly beyond ±3%", () => {
  assert.equal(isFundMoveAlert(3), false);
  assert.equal(isFundMoveAlert(-3), false);
  assert.equal(isFundMoveAlert(3.01), true);
  assert.equal(isFundMoveAlert(-3.01), true);
  assert.equal(isFundMoveAlert(null), false);
});

test("total pnl alert starts strictly beyond ±1000 yuan and requires a complete total", () => {
  assert.equal(isTotalPnlAlert(1000, true), false);
  assert.equal(isTotalPnlAlert(-1000, true), false);
  assert.equal(isTotalPnlAlert(1000.01, true), true);
  assert.equal(isTotalPnlAlert(-1000.01, true), true);
  assert.equal(isTotalPnlAlert(1500, false), false);
  assert.equal(isTotalPnlAlert(null, true), false);
});
