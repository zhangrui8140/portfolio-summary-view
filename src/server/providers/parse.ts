export type ParsedPoint = {
  ok: true;
  price: number | null;
  prev: number | null;
  changePct: number;
  quotedAt: string;
  sessionDate: string;
  sourceName: string;
  sourceUrl: string;
  label: string;
} | { ok: false; reason: string };

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function acceptPoint(point: ParsedPoint): ParsedPoint {
  if (!point.ok) return point;
  if (!point.sourceUrl.startsWith("http://") && !point.sourceUrl.startsWith("https://")) {
    return { ok: false, reason: "行情缺少来源链接" };
  }
  if (!Number.isFinite(point.changePct)) return { ok: false, reason: "涨跌幅未查到" };
  return point;
}

export function parseTencentQuotes(text: string): Map<string, ParsedPoint> {
  const found = new Map<string, ParsedPoint>();
  const pattern = /v_([a-z]{2}\d+)="([^"]*)"/g;
  for (const match of text.matchAll(pattern)) {
    const symbol = match[1]?.toUpperCase() ?? "";
    const fields = (match[2] ?? "").split("~");
    const name = fields[1] ?? "";
    const code = fields[2] ?? "";
    const price = num(fields[3]);
    const prev = num(fields[4]);
    const stamp = fields.find((field) => /^20\d{12}$/.test(field));
    const stampIndex = stamp ? fields.indexOf(stamp) : -1;
    const changePct = stampIndex >= 0 ? num(fields[stampIndex + 2]) : null;
    if (!stamp || changePct === null || price === null || price === 0) {
      found.set(symbol, { ok: false, reason: "腾讯行情缺少当日价格或涨跌幅" });
      continue;
    }
    const sessionDate = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
    const quotedAt = `${sessionDate}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:${stamp.slice(12, 14)}+08:00`;
    found.set(symbol, acceptPoint({
      ok: true,
      price,
      prev,
      changePct,
      quotedAt,
      sessionDate,
      sourceName: "腾讯行情",
      sourceUrl: `https://gu.qq.com/${symbol}`,
      label: name || code || symbol,
    }));
  }
  return found;
}

export function parseSinaGold(text: string): ParsedPoint {
  const match = text.match(/hq_str_gds_AU9999="([^"]*)"/);
  if (!match) return { ok: false, reason: "上海金 Au99.99 行情未查到" };
  const fields = match[1].split(",");
  const last = num(fields[0]);
  const prev = num(fields[7]);
  const clock = fields[6] ?? "";
  const date = fields[12] ?? "";
  const name = fields[13] ?? "";
  if (!name.includes("沪金") || last === null || prev === null || prev === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, reason: "上海金 Au99.99 字段不完整" };
  }
  return acceptPoint({
    ok: true,
    price: last,
    prev,
    changePct: round2(((last - prev) / prev) * 100),
    quotedAt: `${date}T${clock || "00:00:00"}+08:00`,
    sessionDate: date,
    sourceName: "新浪行情 上海金Au99.99",
    sourceUrl: "https://finance.sina.com.cn/money/gold/",
    label: "上海金 Au99.99",
  });
}

export type FundInfo = {
  official: ParsedPoint;
  prevNav: number | null;
  prevNavDate: string | null;
};

export function parseFundInfo(payload: unknown, code: string, tradingDate: string): FundInfo {
  const row = (payload as { Datas?: unknown[] } | null)?.Datas?.[0] as Record<string, unknown> | undefined;
  const prevNav = num(row?.NAV);
  const prevNavDate = typeof row?.PDATE === "string" ? row.PDATE : null;
  const changePct = num(row?.GSZZL);
  const estimated = num(row?.GSZ);
  const gzTime = typeof row?.GZTIME === "string" ? row.GZTIME : "";
  const sessionDate = gzTime.slice(0, 10);
  if (!row || changePct === null || sessionDate !== tradingDate) {
    return {
      official: { ok: false, reason: "官方日内估值未查到" },
      prevNav,
      prevNavDate,
    };
  }
  const quotedAt = gzTime.length >= 16 ? `${gzTime.slice(0, 10)}T${gzTime.slice(11, 16)}:00+08:00` : `${sessionDate}T00:00:00+08:00`;
  return {
    official: acceptPoint({
      ok: true,
      price: estimated,
      prev: prevNav,
      changePct,
      quotedAt,
      sessionDate,
      sourceName: "天天基金估值",
      sourceUrl: `https://fund.eastmoney.com/${code}.html`,
      label: "官方日内估值",
    }),
    prevNav,
    prevNavDate,
  };
}

export function parseOfficialNav(
  payload: unknown,
  code: string,
  navDate: string,
): ParsedPoint & { nav?: number } {
  const list = (payload as { Data?: { LSJZList?: Record<string, unknown>[] } } | null)?.Data?.LSJZList ?? [];
  const row = list.find((item) => item.FSRQ === navDate);
  const nav = num(row?.DWJZ);
  const changePct = num(row?.JZZZL);
  if (!row || nav === null || changePct === null) {
    return { ok: false, reason: "官方净值未查到" };
  }
  const point = acceptPoint({
    ok: true,
    price: nav,
    prev: null,
    changePct,
    quotedAt: `${navDate}T00:00:00+08:00`,
    sessionDate: navDate,
    sourceName: "天天基金净值",
    sourceUrl: `https://fundf10.eastmoney.com/jjjz_${code}.html`,
    label: "官方单位净值",
  });
  return point.ok ? { ...point, nav } : point;
}

export type IndexRow = {
  tradeDate: string;
  close: number;
  changePct: number;
  name: string;
};

export function parseCsindex(payload: unknown, indexCode: string, tradingDate: string): ParsedPoint {
  const rows = ((payload as { data?: Record<string, unknown>[] } | null)?.data ?? [])
    .map((row) => ({
      tradeDate: String(row.tradeDate ?? ""),
      close: num(row.close),
      changePct: num(row.changePct),
      name: String(row.indexNameCnAll ?? row.indexNameCn ?? indexCode),
    }))
    .filter((row): row is IndexRow => row.close !== null && row.changePct !== null && /^\d{8}$/.test(row.tradeDate));
  const row = rows.find((item) => `${item.tradeDate.slice(0, 4)}-${item.tradeDate.slice(4, 6)}-${item.tradeDate.slice(6, 8)}` === tradingDate);
  if (!row) return { ok: false, reason: "指数当日点位未查到" };
  const sessionDate = `${row.tradeDate.slice(0, 4)}-${row.tradeDate.slice(4, 6)}-${row.tradeDate.slice(6, 8)}`;
  return acceptPoint({
    ok: true,
    price: row.close,
    prev: null,
    changePct: row.changePct,
    quotedAt: `${sessionDate}T15:00:00+08:00`,
    sessionDate,
    sourceName: "中证指数公司",
    sourceUrl: `https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode=${indexCode}&startDate=${row.tradeDate}&endDate=${row.tradeDate}`,
    label: row.name,
  });
}

export type Announcement = { title: string; url: string; publishedAt: string | null };

export function parseAnnouncements(payload: unknown, code: string): Announcement[] {
  const list = (payload as { data?: { list?: Record<string, unknown>[] } } | null)?.data?.list ?? [];
  const items: Announcement[] = [];
  for (const row of list) {
    const artCode = typeof row.art_code === "string" ? row.art_code : "";
    const title = typeof row.title === "string" ? row.title.trim() : "";
    if (!/^AN\d+$/.test(artCode) || !title) continue;
    const published = typeof row.notice_date === "string" ? row.notice_date : null;
    items.push({
      title,
      url: `https://data.eastmoney.com/notices/detail/${code}/${artCode}.html`,
      publishedAt: published,
    });
  }
  return items;
}

export function parseEastmoneyNews(text: string): { title: string; url: string; publishedAt: string | null; sourceName: string }[] {
  const start = text.indexOf("(");
  const end = text.lastIndexOf(")");
  if (start < 0 || end <= start) return [];
  let payload: unknown;
  try {
    payload = JSON.parse(text.slice(start + 1, end));
  } catch {
    return [];
  }
  const list = (payload as { result?: { cmsArticleWebOld?: Record<string, unknown>[] } }).result?.cmsArticleWebOld ?? [];
  return list.flatMap((row) => {
    const title = typeof row.title === "string" ? row.title : "";
    const url = typeof row.url === "string" ? row.url : "";
    if (!title || !url) return [];
    return [{
      title,
      url,
      publishedAt: typeof row.date === "string" ? row.date : null,
      sourceName: typeof row.mediaName === "string" && row.mediaName ? row.mediaName : "东方财富",
    }];
  });
}

export function parseGovPolicy(payload: unknown, keyword: string): { title: string; url: string; publishedAt: string | null; sourceName: string }[] {
  const cats = (payload as { searchVO?: { catMap?: Record<string, { listVO?: Record<string, unknown>[] }> } } | null)?.searchVO?.catMap ?? {};
  const items: { title: string; url: string; publishedAt: string | null; sourceName: string }[] = [];
  for (const cat of Object.values(cats)) {
    for (const row of cat.listVO ?? []) {
      const title = typeof row.title === "string" ? row.title.replace(/<[^>]+>/g, "").trim() : "";
      const summary = typeof row.summary === "string" ? row.summary : "";
      const url = typeof row.url === "string" ? row.url : "";
      if (!title || !url) continue;
      if (!title.includes(keyword) && !summary.includes(keyword)) continue;
      items.push({
        title,
        url,
        publishedAt: typeof row.pubtimeStr === "string" ? row.pubtimeStr : null,
        sourceName: typeof row.puborg === "string" && row.puborg ? row.puborg : "中国政府网",
      });
    }
  }
  return items;
}
