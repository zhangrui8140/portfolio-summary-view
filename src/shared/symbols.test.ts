import assert from "node:assert/strict";
import test from "node:test";
import { inferProxyKind, normalizeStockCode, parseFundDraft, parseStockDraft, sectorIndexFor } from "./symbols.ts";

test("fund codes and names are validated without creating a quote", () => {
  const ok = parseFundDraft({ code: "000307", name: "易方达黄金ETF联接A" });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.proxyKind, "gold");
  assert.equal(parseFundDraft({ code: "307", name: "黄金" }).ok, false);
  assert.equal(parseFundDraft({ code: "110022", name: "易方达消费行业股票" }).ok, true);
  assert.equal(inferProxyKind("招商中证半导体产业ETF联接C"), "semi");
  assert.equal(inferProxyKind("易方达沪深300指数精选增强A"), "csi300");
  assert.equal(inferProxyKind("易方达消费行业股票"), "unknown");
});

test("stock codes are normalized and unknown sectors have no index mapping", () => {
  assert.equal(normalizeStockCode("600584"), "600584.SH");
  assert.equal(normalizeStockCode("002230.sz"), "002230.SZ");
  assert.equal(normalizeStockCode("300718"), "300718.SZ");
  assert.equal(normalizeStockCode("600584.SZ"), null);
  const added = parseStockDraft({ code: "600519", name: "贵州茅台" });
  assert.equal(added.ok, true);
  if (added.ok) {
    assert.equal(added.code, "600519.SH");
    assert.equal(added.sector, "未分类");
    assert.equal(sectorIndexFor(added.sector), null);
  }
  assert.equal(sectorIndexFor("半导体封装")?.code, "931865");
});
