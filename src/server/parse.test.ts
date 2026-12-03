import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAnnouncements,
  parseCsindex,
  parseEastmoneyNews,
  parseFundInfo,
  parseGovPolicy,
  parseOfficialNav,
  parseSinaGold,
  parseTencentQuotes,
} from "./providers/parse.ts";

test("tencent parser keeps a sourced quote and drops an empty print", () => {
  const text = [
    'v_sh600584="1~长电科技~600584~62.32~59.52~60.31~1~1~1~~~~~~~~~~~20261202161455~2.80~4.70~63.70";',
    'v_sz002230="1~科大讯飞~002230~0~36.54~0~~~~~~~~~~~20261203090000~0~0~0";',
  ].join("");
  const parsed = parseTencentQuotes(text);
  const jc = parsed.get("SH600584");
  assert.equal(jc?.ok, true);
  if (jc?.ok) {
    assert.equal(jc.changePct, 4.7);
    assert.equal(jc.sessionDate, "2026-12-02");
    assert.equal(jc.sourceUrl.startsWith("https://"), true);
  }
  assert.equal(parsed.get("SZ002230")?.ok, false);
});

test("shanghai gold change is computed from last and previous close", () => {
  const text = 'var hq_str_gds_AU9999="780.00,0,778.00,780.50,788.04,776.02,09:00:47,773.80,779.00,7898,5.00,298.00,2026-12-03,沪金99";';
  const point = parseSinaGold(text);
  assert.equal(point.ok, true);
  if (point.ok) {
    assert.equal(point.changePct, 0.8);
    assert.equal(point.sessionDate, "2026-12-03");
    assert.match(point.label, /Au99\.99/);
  }
});

test("official fund estimate from another day is not reused", () => {
  const info = parseFundInfo({
    Datas: [{ FCODE: "000307", PDATE: "2026-12-02", NAV: "2.5333", GSZ: "2.54", GSZZL: "0.26", GZTIME: "2026-12-02 15:00" }],
  }, "000307", "2026-12-03");
  assert.equal(info.official.ok, false);
  assert.equal(info.prevNav, 2.5333);

  const today = parseFundInfo({
    Datas: [{ PDATE: "2026-12-02", NAV: "2.5333", GSZ: "2.55", GSZZL: "0.66", GZTIME: "2026-12-03 11:20" }],
  }, "000307", "2026-12-03");
  assert.equal(today.official.ok, true);
  if (today.official.ok) assert.equal(today.official.changePct, 0.66);
});

test("official nav lookup does not invent a missing date", () => {
  const payload = { Data: { LSJZList: [{ FSRQ: "2026-12-02", DWJZ: "2.5333", JZZZL: "-0.78" }] } };
  const found = parseOfficialNav(payload, "000307", "2026-12-02");
  assert.equal(found.ok, true);
  assert.equal(parseOfficialNav(payload, "000307", "2026-12-03").ok, false);
});

test("index parser requires the requested trade date", () => {
  const payload = { data: [{ tradeDate: "20261202", close: 7143.21, changePct: 2.37, indexNameCnAll: "中证半导体产业指数" }] };
  assert.equal(parseCsindex(payload, "931865", "2026-12-03").ok, false);
  const hit = parseCsindex(payload, "931865", "2026-12-02");
  assert.equal(hit.ok, true);
  if (hit.ok) assert.equal(hit.sourceName, "中证指数公司");
});

test("announcements and news without links are dropped", () => {
  const announcements = parseAnnouncements({
    data: { list: [
      { art_code: "AN2026", title: "有编号公告", notice_date: "2026-12-02 00:00:00" },
      { art_code: "", title: "无编号公告", notice_date: "2026-12-02 00:00:00" },
    ] },
  }, "600584");
  assert.equal(announcements.length, 1);
  assert.match(announcements[0]?.url ?? "", /600584\/AN2026/);

  const news = parseEastmoneyNews('cb({"result":{"cmsArticleWebOld":[{"title":"有链接","url":"https://finance.eastmoney.com/a/1.html","date":"2026-12-03 09:00:00","mediaName":"示例"},{"title":"无链接","date":"2026-12-03"}]}})');
  assert.equal(news.length, 1);

  const policy = parseGovPolicy({
    searchVO: { catMap: { gongwen: { listVO: [
      { title: "半导体产业政策", url: "https://www.gov.cn/zhengce/a.htm", pubtimeStr: "2026.12.02", summary: "涉及半导体", puborg: "国务院" },
      { title: "基金会管理条例", url: "https://www.gov.cn/zhengce/b.htm", summary: "无关", puborg: "国务院" },
      { title: "半导体无链接", url: "", summary: "半导体" },
    ] } } },
  }, "半导体");
  assert.equal(policy.length, 1);
  assert.match(policy[0]?.title ?? "", /半导体产业政策/);
});
