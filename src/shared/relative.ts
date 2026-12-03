import { isFiniteNumber, round2 } from "./number.ts";

export type RelativeStrength = {
  spread: number | null;
  label: "强于板块" | "弱于板块" | "基本同步" | "未查到";
};

export function relativeStrength(
  stockChangePct: number | null,
  sectorChangePct: number | null,
): RelativeStrength {
  if (!isFiniteNumber(stockChangePct) || !isFiniteNumber(sectorChangePct)) {
    return { spread: null, label: "未查到" };
  }
  const spread = round2(stockChangePct - sectorChangePct);
  if (spread > 0.3) return { spread, label: "强于板块" };
  if (spread < -0.3) return { spread, label: "弱于板块" };
  return { spread, label: "基本同步" };
}
