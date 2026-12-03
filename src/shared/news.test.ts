import assert from "node:assert/strict";
import test from "node:test";
import { aggregateSentiment, decideNews, isSourceUrl, titleSentiment } from "./news.ts";

test("news without a source url is marked and not shown", () => {
  const decision = decideNews([
    { topic: "macro:gold", title: "无来源黄金消息", url: "" },
    { topic: "macro:gold", title: "脚本链接", url: "javascript:alert(1)" },
    { topic: "macro:semi", title: "半导体设备订单增长", url: "https://example.test/news/semi", sourceName: "示例" },
    { topic: "macro:csi300", title: "  ", url: "https://example.test/blank" },
  ]);
  assert.equal(decision.shown.length, 1);
  assert.equal(decision.shown[0]?.title, "半导体设备订单增长");
  assert.equal(decision.rejected.length, 3);
  assert.equal(decision.rejected.some((item) => item.reason.includes("来源链接")), true);
  assert.equal(JSON.stringify(decision.shown).includes("无来源黄金消息"), false);
});

test("http and https links are accepted and other schemes are not", () => {
  assert.equal(isSourceUrl("https://www.gov.cn/zhengce/202611/content_7087476.htm"), true);
  assert.equal(isSourceUrl("http://finance.eastmoney.com/a/1.html"), true);
  assert.equal(isSourceUrl("test://inject"), false);
  assert.equal(isSourceUrl("https://localhost/a"), false);
});

test("sentiment ignores unsourced titles", () => {
  const decision = decideNews([
    { topic: "macro:semi", title: "半导体制裁升级", url: "https://example.test/a" },
    { topic: "macro:semi", title: "半导体增长突破", url: null },
  ]);
  assert.equal(titleSentiment("订单增长并上调"), "positive");
  assert.equal(titleSentiment("增长但减持"), "neutral");
  assert.equal(aggregateSentiment(decision.shown), "negative");
});
