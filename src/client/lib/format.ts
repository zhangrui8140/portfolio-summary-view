export function signed(value: number, digits: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}`;
}

export function pct(value: number | null): string {
  if (value === null) return "未查到";
  return `${signed(value, 2)}%`;
}

export function yuan(value: number | null): string {
  if (value === null) return "未查到";
  return `${signed(value, 2)} 元`;
}

export function tone(value: number | null): string {
  if (value === null || value === 0) return "text-ink";
  return value > 0 ? "text-up" : "text-down";
}

export function qualityLabel(quality: string): string {
  if (quality === "official") return "官方估值";
  if (quality === "proxy") return "代理";
  if (quality === "quote") return "行情";
  if (quality === "missing") return "未查到";
  return quality;
}

export function proxyLabel(kind: string): string {
  if (kind === "gold") return "黄金";
  if (kind === "csi300") return "沪深300";
  if (kind === "semi") return "半导体";
  return "未对应指数";
}

export function when(value: string | null): string {
  if (!value) return "时间未查到";
  return value.replace("T", " ").replace("+08:00", "").slice(0, 16);
}
