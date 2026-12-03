import { FUND_MOVE_ALERT_PCT, TOTAL_PNL_ALERT_YUAN } from "./constants.ts";
import { isFiniteNumber } from "./number.ts";

export function isFundMoveAlert(changePct: number | null): boolean {
  return isFiniteNumber(changePct) && Math.abs(changePct) > FUND_MOVE_ALERT_PCT;
}

export function isTotalPnlAlert(total: number | null, complete: boolean): boolean {
  return complete && isFiniteNumber(total) && Math.abs(total) > TOTAL_PNL_ALERT_YUAN;
}

export function fundAlertText(name: string, code: string, changePct: number): string {
  const sign = changePct > 0 ? "+" : "";
  return `${name} ${code} 估算 ${sign}${changePct.toFixed(2)}%，超过 ±${FUND_MOVE_ALERT_PCT}% 观察阈值，已置顶`;
}

export function totalAlertText(total: number): string {
  const sign = total > 0 ? "+" : "";
  return `合计估算盈亏 ${sign}${total.toFixed(2)} 元，超过 ±${TOTAL_PNL_ALERT_YUAN} 元观察阈值，已置顶`;
}
