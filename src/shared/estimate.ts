import { isFiniteNumber, round2, round4 } from "./number.ts";

export type PnlInput = {
  prevNav: number | null;
  changePct: number | null;
  shares: number | null;
};

/** Intraday estimated P&L in yuan: previous official NAV × change% × demo shares. */
export function intradayEstimatedPnl(prevNav: number, changePct: number, shares: number): number {
  if (!isFiniteNumber(prevNav) || !isFiniteNumber(changePct) || !isFiniteNumber(shares)) {
    throw new Error("估算盈亏的输入必须是有限数字");
  }
  return round2(prevNav * (changePct / 100) * shares);
}

export function estimatedNav(prevNav: number, changePct: number): number {
  if (!isFiniteNumber(prevNav) || !isFiniteNumber(changePct)) {
    throw new Error("估算净值的输入必须是有限数字");
  }
  return round4(prevNav * (1 + changePct / 100));
}

/**
 * Yuan P&L is returned only when every held fund has a sourced change and a previous NAV.
 * Missing inputs stay null and are not treated as zero.
 */
export function intradayPnlOrNull(input: PnlInput): number | null {
  if (!isFiniteNumber(input.shares) || input.shares === 0) return null;
  if (!isFiniteNumber(input.prevNav) || !isFiniteNumber(input.changePct)) return null;
  return intradayEstimatedPnl(input.prevNav, input.changePct, input.shares);
}

export type TotalPnl = {
  total: number | null;
  complete: boolean;
  note: string;
};

export function summarizeIntradayPnl(items: PnlInput[]): TotalPnl {
  const held = items.filter((item) => isFiniteNumber(item.shares) && item.shares !== 0);
  if (held.length === 0) {
    return { total: null, complete: false, note: "没有登记演示份额，合计盈亏未计算" };
  }
  const pnls = held.map((item) => intradayPnlOrNull(item));
  if (pnls.some((pnl) => pnl === null)) {
    return {
      total: null,
      complete: false,
      note: "部分基金估算未查到，合计不使用不完整数字",
    };
  }
  const values = pnls.filter((pnl): pnl is number => pnl !== null);
  const total = round2(values.reduce((sum, pnl) => sum + pnl, 0));
  return { total, complete: true, note: "合计仅包含已登记演示份额且估算齐全的基金" };
}

export function unrealizedPnl(price: number, cost: number, shares: number): number {
  if (!isFiniteNumber(price) || !isFiniteNumber(cost) || !isFiniteNumber(shares)) {
    throw new Error("浮动盈亏的输入必须是有限数字");
  }
  return round2((price - cost) * shares);
}

export function unrealizedPnlOrNull(
  price: number | null,
  cost: number | null,
  shares: number | null,
): number | null {
  if (!isFiniteNumber(price) || !isFiniteNumber(cost) || !isFiniteNumber(shares)) return null;
  return unrealizedPnl(price, cost, shares);
}
