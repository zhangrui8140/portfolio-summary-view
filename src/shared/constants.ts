/** Shown on every module. Not an investment recommendation. */
export const DISCLAIMER = "仅供参考，非投资建议";

/** Single-fund estimated move that pins the row. Exceeds means strictly greater. */
export const FUND_MOVE_ALERT_PCT = 3;

/** Total intraday estimated P&L that pins the summary. Exceeds means strictly greater. */
export const TOTAL_PNL_ALERT_YUAN = 1000;

export const FORECAST_METHOD_ID = "F1";

export const FORECAST_METHOD_TEXT =
  "F1 透明规则：把当日官方估算或行情涨跌幅（权重 0.5）、对应板块涨跌幅（权重 0.3）、已挂来源链接的新闻情绪（权重 0.2）各自压到 [-1, 1] 后加权。缺失项剔除，再按剩余权重归一。综合分 > 0.15 为偏多，< -0.15 为偏空，否则为震荡。区间中枢优先用当日报价涨跌幅，没有则用板块涨跌幅；半宽为 clamp(0.8, 3.0, |中枢|×0.6+0.5) 个百分点。情绪单独存在时不给方向和区间。代理行情不能把置信度标成高。这不是目标价，也不承诺收益。";

export const HOLDINGS_NOTE =
  "种子持仓的份额和成本是虚构演示数据，不是真实账户，也不能据此推断仓位。";
