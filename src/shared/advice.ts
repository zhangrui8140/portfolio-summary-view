import { FUND_MOVE_ALERT_PCT } from "./constants.ts";
import { isFiniteNumber, round2 } from "./number.ts";

export type FundAdvice = { dca: string; extra: string };

export function fundAdvice(changePct: number | null): FundAdvice {
  if (!isFiniteNumber(changePct)) {
    return {
      dca: "日常定投：今日估算未查到。定投仍按已经写下的频率和金额执行，不因为本页缺少数字而改期或加额。",
      extra: "额外加仓：估算缺失，不讨论加仓。额外加仓和定投分开决定，本页不给金额。",
    };
  }
  const pct = `${changePct > 0 ? "+" : ""}${changePct.toFixed(2)}%`;
  const dca = `日常定投：按既定频率和金额执行，不因今日估算涨跌（${pct}）暂停、延期或加大定投额。`;
  if (changePct < -FUND_MOVE_ALERT_PCT) {
    return {
      dca,
      extra: `额外加仓：今日估算跌幅超过 ${FUND_MOVE_ALERT_PCT}%（${pct}），只作为观察信号。只有书面规则允许在这种回撤下加仓时才单独决定，不要把今天的定投自动升级成加仓。本页不给金额。`,
    };
  }
  if (changePct > FUND_MOVE_ALERT_PCT) {
    return {
      dca,
      extra: `额外加仓：今日估算涨幅超过 ${FUND_MOVE_ALERT_PCT}%（${pct}）。不因上涨追加。额外加仓和定投分开，维持观望。本页不给金额。`,
    };
  }
  return {
    dca,
    extra: `额外加仓：今日估算 ${pct}，未超过 ±${FUND_MOVE_ALERT_PCT}% 观察阈值。不加仓，也不把定投解释成加仓。`,
  };
}

export type Observation = {
  above: number | null;
  below: number | null;
  observation: string;
  triggerRule: string;
};

export function observationBand(price: number | null): Observation {
  if (!isFiniteNumber(price) || price <= 0) {
    return {
      above: null,
      below: null,
      observation: "观察：行情未查到，不设触发价，也不做方向判断。",
      triggerRule: "触发价规则未启用：缺少来源价格。",
    };
  }
  const above = round2(price * 1.02);
  const below = round2(price * 0.98);
  return {
    above,
    below,
    observation: `观察：价格上穿 ${above.toFixed(2)} 或下穿 ${below.toFixed(2)} 时，再看公告和板块强弱。这是盯盘触发，不是买卖指令。`,
    triggerRule: "触发价 = 最近来源价格 × (1±2%)，四舍五入到分。不是目标价。",
  };
}

export function riskNotes(input: {
  missingQuote: boolean;
  proxy: boolean;
  moveAlert: boolean;
  sentiment: "positive" | "negative" | "neutral" | "unknown";
  demoHolding: boolean;
}): string[] {
  const notes: string[] = [];
  if (input.demoHolding) notes.push("份额或成本来自演示种子，不代表真实持仓。");
  if (input.missingQuote) notes.push("行情未查到，页面不补数字。");
  if (input.proxy) notes.push("官方估值未取到，盈亏使用代理行情，可能偏离基金实际净值。");
  if (input.moveAlert) notes.push("单日估算波动超过 3% 观察阈值。");
  if (input.sentiment === "negative") notes.push("已挂来源的相关标题偏负向，详见新闻链接。");
  if (notes.length === 0) notes.push("没有额外的规则风险标记。");
  return notes;
}
