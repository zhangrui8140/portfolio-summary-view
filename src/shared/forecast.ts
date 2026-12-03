import { FORECAST_METHOD_ID, FORECAST_METHOD_TEXT } from "./constants.ts";
import { clamp, isFiniteNumber, round2 } from "./number.ts";

export type Sentiment = "positive" | "negative" | "neutral" | "unknown";
export type QuoteQuality = "official" | "proxy" | "quote" | "missing";
export type Direction = "偏多" | "偏空" | "震荡" | "数据不足";
export type Confidence = "高" | "中" | "低" | "未查到";

export type ForecastInput = {
  quoteChangePct: number | null;
  sectorChangePct: number | null;
  sentiment: Sentiment;
  quoteQuality: QuoteQuality;
  asOf: string;
};

export type ForecastResult = {
  methodId: string;
  method: string;
  direction: Direction;
  rangeLowPct: number | null;
  rangeHighPct: number | null;
  centerPct: number | null;
  centerSource: "quote" | "sector" | "none";
  halfWidthPct: number | null;
  confidence: Confidence;
  computedAt: string;
  score: number | null;
  quotePart: number | null;
  sectorPart: number | null;
  sentimentPart: number | null;
};

export function sentimentToScore(sentiment: Sentiment): number | null {
  if (sentiment === "positive") return 1;
  if (sentiment === "negative") return -1;
  if (sentiment === "neutral") return 0;
  return null;
}

export function forecastHalfWidth(centerPct: number): number {
  return clamp(Math.abs(centerPct) * 0.6 + 0.5, 0.8, 3);
}

export function forecastReference(input: ForecastInput): ForecastResult {
  const quotePart = isFiniteNumber(input.quoteChangePct)
    ? clamp(input.quoteChangePct / 3, -1, 1)
    : null;
  const sectorPart = isFiniteNumber(input.sectorChangePct)
    ? clamp(input.sectorChangePct / 2, -1, 1)
    : null;
  const sentimentPart = sentimentToScore(input.sentiment);

  const parts: { value: number; weight: number }[] = [];
  if (quotePart !== null) parts.push({ value: quotePart, weight: 0.5 });
  if (sectorPart !== null) parts.push({ value: sectorPart, weight: 0.3 });
  if (sentimentPart !== null) parts.push({ value: sentimentPart, weight: 0.2 });

  const weightSum = parts.reduce((sum, part) => sum + part.weight, 0);
  const score = weightSum > 0 ? parts.reduce((sum, part) => sum + part.value * part.weight, 0) / weightSum : null;
  const available = parts.length;

  const centerPct = isFiniteNumber(input.quoteChangePct)
    ? input.quoteChangePct
    : isFiniteNumber(input.sectorChangePct)
      ? input.sectorChangePct
      : null;
  const centerSource = isFiniteNumber(input.quoteChangePct)
    ? "quote"
    : isFiniteNumber(input.sectorChangePct)
      ? "sector"
      : "none";

  let direction: Direction = "数据不足";
  let rangeLowPct: number | null = null;
  let rangeHighPct: number | null = null;
  let halfWidthPct: number | null = null;
  if (centerPct !== null && score !== null) {
    if (score > 0.15) direction = "偏多";
    else if (score < -0.15) direction = "偏空";
    else direction = "震荡";
    halfWidthPct = round2(forecastHalfWidth(centerPct));
    rangeLowPct = round2(centerPct - halfWidthPct);
    rangeHighPct = round2(centerPct + halfWidthPct);
  }

  let confidence: Confidence;
  if (available === 0) confidence = "未查到";
  else if (centerPct === null) confidence = "低";
  else if (available === 3) confidence = "高";
  else if (available === 2) confidence = "中";
  else confidence = "低";

  if (input.quoteQuality === "proxy" && confidence === "高") confidence = "中";

  return {
    methodId: FORECAST_METHOD_ID,
    method: FORECAST_METHOD_TEXT,
    direction,
    rangeLowPct,
    rangeHighPct,
    centerPct: centerPct === null ? null : round2(centerPct),
    centerSource,
    halfWidthPct,
    confidence,
    computedAt: input.asOf,
    score: score === null ? null : round2(score * 1000) / 1000,
    quotePart,
    sectorPart,
    sentimentPart,
  };
}

export function closePriceRange(
  prevClose: number | null,
  forecast: Pick<ForecastResult, "centerPct" | "rangeLowPct" | "rangeHighPct">,
): { center: number | null; low: number | null; high: number | null } {
  if (
    !isFiniteNumber(prevClose) ||
    !isFiniteNumber(forecast.centerPct) ||
    !isFiniteNumber(forecast.rangeLowPct) ||
    !isFiniteNumber(forecast.rangeHighPct)
  ) {
    return { center: null, low: null, high: null };
  }
  return {
    center: round2(prevClose * (1 + forecast.centerPct / 100)),
    low: round2(prevClose * (1 + forecast.rangeLowPct / 100)),
    high: round2(prevClose * (1 + forecast.rangeHighPct / 100)),
  };
}
