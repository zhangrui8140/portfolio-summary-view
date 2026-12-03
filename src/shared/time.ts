const SHANGHAI = "Asia/Shanghai";

export type ShanghaiStamp = {
  date: string;
  time: string;
  iso: string;
  minutes: number;
};

export function shanghaiStamp(now: Date = new Date()): ShanghaiStamp {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SHANGHAI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  let hour = pick("hour");
  if (hour === "24") hour = "00";
  const minute = pick("minute");
  const second = pick("second");
  const date = `${year}-${month}-${day}`;
  const time = `${hour}:${minute}:${second}`;
  return {
    date,
    time,
    iso: `${date}T${time}+08:00`,
    minutes: Number(hour) * 60 + Number(minute),
  };
}

export function formatShanghai(iso: string | null | undefined): string {
  if (!iso) return "未查到";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const stamp = shanghaiStamp(date);
  return `${stamp.date} ${stamp.time.slice(0, 5)}`;
}

/** Weekday holidays from 上证公告〔2025〕45号. Weekends are closed separately, including makeup office days. */
export const SSE_CLOSED_WEEKDAYS_2026 = [
  "2026-01-01",
  "2026-01-02",
  "2026-02-16",
  "2026-02-17",
  "2026-02-18",
  "2026-02-19",
  "2026-02-20",
  "2026-02-23",
  "2026-04-06",
  "2026-05-01",
  "2026-05-04",
  "2026-05-05",
  "2026-06-19",
  "2026-09-25",
  "2026-10-01",
  "2026-10-02",
  "2026-10-05",
  "2026-10-06",
  "2026-10-07",
] as const;

const CLOSED = new Set<string>(SSE_CLOSED_WEEKDAYS_2026);

export function isWeekend(date: string): boolean {
  const utc = new Date(`${date}T12:00:00+08:00`);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: SHANGHAI,
    weekday: "short",
  }).format(utc);
  return weekday === "Sat" || weekday === "Sun";
}

export function isTradingDay(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  if (isWeekend(date)) return false;
  if (date.startsWith("2026-") && CLOSED.has(date)) return false;
  return true;
}

export function previousTradingDay(date: string): string | null {
  const cursor = new Date(`${date}T12:00:00+08:00`);
  for (let i = 0; i < 20; i += 1) {
    cursor.setTime(cursor.getTime() - 24 * 60 * 60 * 1000);
    const stamp = shanghaiStamp(cursor).date;
    if (isTradingDay(stamp)) return stamp;
  }
  return null;
}

export function addDays(date: string, days: number): string {
  const cursor = new Date(`${date}T12:00:00+08:00`);
  cursor.setTime(cursor.getTime() + days * 24 * 60 * 60 * 1000);
  return shanghaiStamp(cursor).date;
}
