import type { Sentiment } from "./forecast.ts";

export type NewsDraft = {
  title: string;
  url?: string | null;
  publishedAt?: string | null;
  sourceName?: string | null;
  topic: string;
};

export type ShownNews = {
  title: string;
  url: string;
  publishedAt: string | null;
  sourceName: string;
  topic: string;
  sentiment: Sentiment;
};

export type NewsDecision = {
  shown: ShownNews[];
  rejected: { topic: string; reason: string }[];
};

const POSITIVE = ["增长", "上调", "利好", "突破", "回购", "中标", "景气", "超预期", "新高", "增持"];
const NEGATIVE = ["下跌", "下调", "利空", "减持", "处罚", "亏损", "调查", "制裁", "下滑", "暴跌", "问询"];

export function cleanTitle(title: string): string {
  return title.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

export function isSourceUrl(url: string | null | undefined): url is string {
  if (!url || /\s/.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

export function titleSentiment(title: string): Sentiment {
  let positive = 0;
  let negative = 0;
  for (const word of POSITIVE) if (title.includes(word)) positive += 1;
  for (const word of NEGATIVE) if (title.includes(word)) negative += 1;
  if (positive === 0 && negative === 0) return "unknown";
  if (positive > negative) return "positive";
  if (negative > positive) return "negative";
  return "neutral";
}

/** Titles without an http(s) source URL are counted as missing and not returned for display. */
export function decideNews(items: NewsDraft[]): NewsDecision {
  const shown: ShownNews[] = [];
  const rejected: { topic: string; reason: string }[] = [];
  for (const item of items) {
    const title = cleanTitle(item.title ?? "");
    if (!title) {
      rejected.push({ topic: item.topic, reason: "标题为空，未展示" });
      continue;
    }
    if (!isSourceUrl(item.url)) {
      rejected.push({ topic: item.topic, reason: "缺少可用来源链接，未展示" });
      continue;
    }
    shown.push({
      title,
      url: item.url,
      publishedAt: item.publishedAt ?? null,
      sourceName: item.sourceName?.trim() || "来源页面",
      topic: item.topic,
      sentiment: titleSentiment(title),
    });
  }
  return { shown, rejected };
}

export function aggregateSentiment(items: ShownNews[]): Sentiment {
  const scores = items
    .map((item) => item.sentiment)
    .filter((sentiment) => sentiment !== "unknown");
  if (scores.length === 0) return "unknown";
  let value = 0;
  for (const sentiment of scores) {
    if (sentiment === "positive") value += 1;
    else if (sentiment === "negative") value -= 1;
  }
  if (value > 0) return "positive";
  if (value < 0) return "negative";
  return "neutral";
}
