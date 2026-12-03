import type { DatabaseSync } from "node:sqlite";
import { isTradingDay, previousTradingDay, shanghaiStamp } from "../shared/time.ts";
import { one } from "./db.ts";
import { runFundEstimate, runNavCalibration, runStockPreopen, runStockRange, type JobRequest } from "./jobs/execute.ts";

const PLAN = [
  { job: "nav_calibration", minute: 9 * 60 + 5 },
  { job: "stock_preopen", minute: 9 * 60 + 15 },
  { job: "stock_1000", minute: 10 * 60 },
  { job: "fund_1120", minute: 11 * 60 + 20 },
  { job: "fund_1430", minute: 14 * 60 + 30 },
] as const;

export function startScheduler(db: DatabaseSync): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    const stamp = shanghaiStamp();
    if (!isTradingDay(stamp.date) || stamp.minutes >= 19 * 60) return;
    running = true;
    try {
      for (const plan of PLAN) {
        if (stamp.minutes < plan.minute) continue;
        const tradingDate = plan.job === "nav_calibration" ? previousTradingDay(stamp.date) : stamp.date;
        if (!tradingDate) continue;
        const existing = one(
          db,
          "SELECT id FROM runs WHERE job = ? AND trading_date = ? AND trigger = 'schedule' LIMIT 1",
          plan.job,
          tradingDate,
        );
        if (existing) continue;
        const request: JobRequest = { tradingDate, mode: "live", trigger: "schedule", force: false };
        if (plan.job === "nav_calibration") await runNavCalibration(db, { ...request, estimateDate: tradingDate });
        else if (plan.job === "stock_preopen") await runStockPreopen(db, request);
        else if (plan.job === "stock_1000") await runStockRange(db, request);
        else if (plan.job === "fund_1120") await runFundEstimate(db, "11:20", request);
        else await runFundEstimate(db, "14:30", request);
      }
    } catch (error) {
      console.error(error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), 20_000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
