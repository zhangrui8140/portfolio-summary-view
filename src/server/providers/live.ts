import { addDays } from "../../shared/time.ts";
import {
  parseAnnouncements,
  parseCsindex,
  parseEastmoneyNews,
  parseFundInfo,
  parseGovPolicy,
  parseOfficialNav,
  parseSinaGold,
  parseTencentQuotes,
  type FundInfo,
  type ParsedPoint,
} from "./parse.ts";

const UA = "Mozilla/5.0 portfolio-monitor/0.1";

async function getText(url: string, headers: Record<string, string>, encoding: "utf8" | "gbk"): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal: controller.signal });
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return encoding === "gbk" ? new TextDecoder("gbk").decode(buffer) : buffer.toString("utf8");
  } finally {
    clearTimeout(timer);
  }
}

function compact(date: string): string {
  return date.replaceAll("-", "");
}

export function tencentSymbol(code: string): string {
  const [digits, market] = code.split(".");
  return `${market === "SH" ? "sh" : "sz"}${digits}`;
}

export async function fetchFundInfo(code: string, tradingDate: string): Promise<FundInfo> {
  try {
    const url = `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=1&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Fcodes=${code}`;
    const text = await getText(url, { Referer: "https://fund.eastmoney.com/" }, "utf8");
    return parseFundInfo(JSON.parse(text), code, tradingDate);
  } catch {
    return { official: { ok: false, reason: "官方日内估值未查到" }, prevNav: null, prevNavDate: null };
  }
}

export async function fetchOfficialNav(code: string, navDate: string): Promise<ParsedPoint> {
  try {
    const url = `https://api.fund.eastmoney.com/f10/lsjz?fundCode=${code}&pageIndex=1&pageSize=10`;
    const text = await getText(url, { Referer: "https://fundf10.eastmoney.com/" }, "utf8");
    return parseOfficialNav(JSON.parse(text), code, navDate);
  } catch {
    return { ok: false, reason: "官方净值未查到" };
  }
}

export async function fetchTencent(codes: string[]): Promise<Map<string, ParsedPoint>> {
  const mapped = new Map<string, ParsedPoint>();
  if (codes.length === 0) return mapped;
  try {
    const query = codes.map(tencentSymbol).join(",");
    const text = await getText(`https://qt.gtimg.cn/q=${query}`, { Referer: "https://gu.qq.com/" }, "gbk");
    const parsed = parseTencentQuotes(text);
    for (const code of codes) {
      const point = parsed.get(tencentSymbol(code).toUpperCase());
      mapped.set(code, point ?? { ok: false, reason: "行情未查到" });
    }
  } catch {
    for (const code of codes) mapped.set(code, { ok: false, reason: "行情未查到" });
  }
  return mapped;
}

export async function fetchGold(): Promise<ParsedPoint> {
  try {
    const text = await getText("https://hq.sinajs.cn/list=gds_AU9999", { Referer: "https://finance.sina.com.cn" }, "gbk");
    return parseSinaGold(text);
  } catch {
    return { ok: false, reason: "上海金 Au99.99 行情未查到" };
  }
}

export async function fetchGoldEtf(): Promise<ParsedPoint> {
  const quotes = await fetchTencent(["518880.SH"]);
  const point = quotes.get("518880.SH");
  if (!point?.ok) return { ok: false, reason: "黄金ETF行情未查到" };
  return { ...point, sourceName: "腾讯行情 黄金ETF 518880", label: "黄金ETF 518880（上海金未查到时的代理）" };
}

export async function fetchCsi300(tradingDate: string): Promise<ParsedPoint> {
  const quotes = await fetchTencent(["000300.SH"]);
  const intraday = quotes.get("000300.SH");
  if (intraday?.ok && intraday.sessionDate === tradingDate) return { ...intraday, label: "沪深300", sourceName: "腾讯行情 沪深300" };
  return fetchIndex("000300", tradingDate, "沪深300");
}

export async function fetchIndex(indexCode: string, tradingDate: string, label: string): Promise<ParsedPoint> {
  try {
    const start = compact(addDays(tradingDate, -12));
    const end = compact(tradingDate);
    const url = `https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode=${indexCode}&startDate=${start}&endDate=${end}`;
    const text = await getText(url, { Referer: "https://www.csindex.com.cn/" }, "utf8");
    const point = parseCsindex(JSON.parse(text), indexCode, tradingDate);
    if (!point.ok) return point;
    return { ...point, label };
  } catch {
    return { ok: false, reason: "指数当日点位未查到" };
  }
}

export async function fetchAnnouncements(code: string): Promise<{ title: string; url: string; publishedAt: string | null }[]> {
  try {
    const digits = code.slice(0, 6);
    const url = `https://np-anotice-stock.eastmoney.com/api/security/ann?page_size=5&page_index=1&ann_type=A&client_source=web&stock_list=${digits}`;
    const text = await getText(url, { Referer: "https://data.eastmoney.com/" }, "utf8");
    return parseAnnouncements(JSON.parse(text), digits);
  } catch {
    return [];
  }
}

export async function fetchArticles(keyword: string): Promise<{ title: string; url: string; publishedAt: string | null; sourceName: string }[]> {
  try {
    const param = JSON.stringify({
      uid: "",
      keyword,
      type: ["cmsArticleWebOld"],
      client: "web",
      clientType: "web",
      clientVersion: "curr",
      param: { cmsArticleWebOld: { searchScope: "default", sort: "time", pageIndex: 1, pageSize: 5 } },
    });
    const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=cb&param=${encodeURIComponent(param)}`;
    const text = await getText(url, { Referer: "https://so.eastmoney.com/" }, "utf8");
    return parseEastmoneyNews(text).slice(0, 5);
  } catch {
    return [];
  }
}

export async function fetchPolicy(keyword: string): Promise<{ title: string; url: string; publishedAt: string | null; sourceName: string }[]> {
  try {
    const url = `https://sousuo.www.gov.cn/search-gov/data?t=zhengcelibrary&q=${encodeURIComponent(keyword)}&sort=pubtime&sortType=1&searchfield=&p=1&n=5&inpro=&type=gwyzcwjk`;
    const text = await getText(url, { Referer: "https://www.gov.cn/" }, "utf8");
    return parseGovPolicy(JSON.parse(text), keyword).slice(0, 5);
  } catch {
    return [];
  }
}
