export type ProxyKind = "gold" | "csi300" | "semi" | "unknown";

export type SymbolError = { ok: false; message: string };
export type FundDraft = { ok: true; code: string; name: string; proxyKind: ProxyKind };
export type StockDraft = { ok: true; code: string; name: string; sector: string };

export function inferProxyKind(name: string): ProxyKind {
  if (/黄金/.test(name)) return "gold";
  if (/沪深300|中证300/.test(name)) return "csi300";
  if (/半导体/.test(name)) return "semi";
  return "unknown";
}

export function parseFundDraft(input: { code?: string; name?: string }): FundDraft | SymbolError {
  const code = (input.code ?? "").trim();
  const name = (input.name ?? "").trim();
  if (!/^\d{6}$/.test(code)) return { ok: false, message: "基金代码需要 6 位数字" };
  if (name.length < 2 || name.length > 40) return { ok: false, message: "基金名称需要 2 到 40 个字" };
  return { ok: true, code, name, proxyKind: inferProxyKind(name) };
}

export function normalizeStockCode(raw: string): string | null {
  const text = raw.trim().toUpperCase().replace(/\s+/g, "");
  const match = text.match(/^(\d{6})(?:\.(SH|SZ))?$/);
  if (!match) return null;
  const digits = match[1];
  const suffix = match[2] ?? (digits.startsWith("6") || digits.startsWith("9") ? "SH" : "SZ");
  if (suffix === "SH" && !(digits.startsWith("6") || digits.startsWith("9"))) return null;
  if (suffix === "SZ" && !(digits.startsWith("0") || digits.startsWith("3"))) return null;
  return `${digits}.${suffix}`;
}

export function parseStockDraft(input: {
  code?: string;
  name?: string;
  sector?: string;
}): StockDraft | SymbolError {
  const code = normalizeStockCode(input.code ?? "");
  const name = (input.name ?? "").trim();
  const sector = (input.sector ?? "").trim() || "未分类";
  if (!code) return { ok: false, message: "股票代码需要 6 位数字，可带 .SH 或 .SZ" };
  if (name.length < 2 || name.length > 20) return { ok: false, message: "股票名称需要 2 到 20 个字" };
  if (sector.length > 20) return { ok: false, message: "板块名称过长" };
  return { ok: true, code, name, sector };
}

export const SECTOR_INDEX: Record<string, { code: string; name: string }> = {
  半导体封装: { code: "931865", name: "中证半导体产业指数" },
  人工智能: { code: "931071", name: "中证人工智能产业指数" },
  "轴承/机器人": { code: "930599", name: "中证高端装备制造指数" },
  精密零部件: { code: "931866", name: "中证机床指数" },
  微型传动: { code: "931866", name: "中证机床指数" },
};

export function sectorIndexFor(sector: string): { code: string; name: string } | null {
  return SECTOR_INDEX[sector] ?? null;
}
