import { useState } from "react";
import { previousTradingDay, shanghaiStamp } from "../../shared/time.ts";
import { Button } from "../components/ui/button.tsx";
import { api } from "../lib/api.ts";

type JobResult = { status: string; message: string };

function at(date: string, time: string): string {
  return `${date}T${time}:00+08:00`;
}

function jobsFor(today: string, prior: string) {
  const sampleNews = [
    { topic: "macro:semi", title: "半导体设备订单增长", url: "https://example.test/news/semi", publishedAt: at(today, "09:00"), sourceName: "测试注入" },
    { topic: "macro:gold", title: "这条没有链接，页面上不该出现", url: "", publishedAt: at(today, "09:00") },
    { topic: "macro:csi300", title: "沪深300指数下跌", url: "https://example.test/news/csi", publishedAt: at(today, "09:00"), sourceName: "测试注入" },
  ];
  return [
  {
    name: "基金 11:20",
    path: "/api/test/jobs/fund-estimate",
    live: { slot: "11:20", mode: "live" },
    inject: {
      slot: "11:20",
      mode: "inject",
      force: true,
      inject: {
        officialEstimates: {
          "000307": { changePct: 4.2, prev: 2.5, price: 2.605, quotedAt: at(today, "11:20"), sourceUrl: "https://example.test/fund/000307" },
        },
        proxies: {
          csi300: { changePct: 1.2, price: 4000, quotedAt: at(today, "11:20"), sourceUrl: "https://example.test/index/000300" },
          semi: { changePct: -3.4, price: 7000, quotedAt: at(today, "11:20"), sourceUrl: "https://example.test/index/931865" },
          gold: { changePct: 0.4, price: 780, quotedAt: at(today, "11:20"), sourceUrl: "https://example.test/au9999" },
        },
        navs: {
          "010736": { price: 1.2, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/010736" },
          "020465": { price: 1.1, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/020465" },
          "014320": { price: 1.05, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/014320" },
        },
        news: sampleNews,
      },
    },
  },
  {
    name: "基金 14:30",
    path: "/api/test/jobs/fund-estimate",
    live: { slot: "14:30", mode: "live" },
    inject: {
      slot: "14:30",
      mode: "inject",
      force: true,
      inject: {
        proxies: {
          csi300: { changePct: 0.6, price: 4010, quotedAt: at(today, "14:30"), sourceUrl: "https://example.test/index/000300" },
          semi: { changePct: 3.1, price: 7100, quotedAt: at(today, "14:30"), sourceUrl: "https://example.test/index/931865" },
          gold: { changePct: -0.8, price: 770, quotedAt: at(today, "14:30"), sourceUrl: "https://example.test/au9999" },
        },
        navs: {
          "000307": { price: 2.5, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/000307" },
          "010736": { price: 1.2, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/010736" },
          "020465": { price: 1.1, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/020465" },
          "014320": { price: 1.05, changePct: 0, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/014320" },
        },
        news: sampleNews,
      },
    },
  },
  {
    name: "次日净值对照",
    path: "/api/test/jobs/nav-calibration",
    live: { mode: "live" },
    inject: {
      mode: "inject",
      force: true,
      estimateDate: prior,
      tradingDate: prior,
      inject: {
        navs: {
          "000307": { changePct: -0.78, price: 2.5333, quotedAt: at(prior, "00:00"), sourceUrl: "https://example.test/nav/000307" },
        },
      },
    },
  },
  {
    name: "股票盘前简报",
    path: "/api/test/jobs/stock-preopen",
    live: { mode: "live" },
    inject: {
      mode: "inject",
      force: true,
      inject: {
        quotes: {
          "600584.SH": { changePct: 4.7, price: 62.32, prev: 59.52, quotedAt: at(prior, "16:14"), sourceUrl: "https://example.test/600584" },
          "002230.SZ": { changePct: 1.7, price: 36.54, prev: 35.93, quotedAt: at(prior, "16:14"), sourceUrl: "https://example.test/002230" },
        },
        sectors: {
          "931865": { changePct: 2.37, price: 7143.21, quotedAt: at(prior, "15:00"), sourceUrl: "https://example.test/931865" },
          "931071": { changePct: 3.05, price: 2137.97, quotedAt: at(prior, "15:00"), sourceUrl: "https://example.test/931071" },
        },
        news: [
          { topic: "ann:600584.SH", title: "长电科技临时公告", url: "https://example.test/ann/600584", publishedAt: at(prior, "18:00"), sourceName: "测试注入" },
          { topic: "policy:600584.SH", title: "无链接政策", url: "" },
          { topic: "sector:002230.SZ", title: "人工智能订单增长", url: "https://example.test/ai", publishedAt: at(today, "08:00"), sourceName: "测试注入" },
        ],
      },
    },
  },
  {
    name: "股票 10:00 区间",
    path: "/api/test/jobs/stock-range",
    live: { mode: "live" },
    inject: {
      mode: "inject",
      force: true,
      inject: {
        quotes: {
          "600584.SH": { changePct: 1.5, price: 63.2, prev: 62.32, quotedAt: at(today, "10:00"), sourceUrl: "https://example.test/600584-am" },
          "002230.SZ": { changePct: -1.1, price: 36.1, prev: 36.54, quotedAt: at(today, "10:00"), sourceUrl: "https://example.test/002230-am" },
        },
        sectors: {
          "931865": { changePct: 1, price: 7200, quotedAt: at(today, "10:00"), sourceUrl: "https://example.test/931865-am" },
          "931071": { changePct: -0.4, price: 2120, quotedAt: at(today, "10:00"), sourceUrl: "https://example.test/931071-am" },
        },
      },
    },
  },
  ];
}

export function LabPage() {
  const today = shanghaiStamp().date;
  const prior = previousTradingDay(today) ?? today;
  const jobs = jobsFor(today, prior);
  const [pending, setPending] = useState("");
  const [results, setResults] = useState<Record<string, string>>({});

  async function run(name: string, path: string, body: unknown) {
    setPending(name + JSON.stringify(body).slice(0, 12));
    try {
      const result = await api<JobResult>(path, { method: "POST", body: JSON.stringify(body) });
      setResults((current) => ({ ...current, [name]: `${result.status} · ${result.message}` }));
    } catch (caught) {
      setResults((current) => ({ ...current, [name]: caught instanceof Error ? caught.message : "触发失败" }));
    } finally {
      setPending("");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl">测试台</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          五个任务都可以立刻触发，不用等到 09:15、10:00、11:20 或 14:30。抓取公开来源时，非交易日会跳过；取不到的数字标成未查到。
          演示注入会强制写成「测试注入」，只用于看清界面和公式，不是行情。
        </p>
      </div>
      <div className="grid gap-3">
        {jobs.map((job) => (
          <section key={job.name} className="rounded-lg border border-line bg-card p-4">
            <h3 className="font-semibold">{job.name}</h3>
            <p className="mt-1 text-xs text-muted">{job.path}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={pending !== ""} onClick={() => void run(job.name, job.path, job.live)}>抓取公开来源</Button>
              <Button variant="outline" disabled={pending !== ""} onClick={() => void run(`${job.name}注入`, job.path, job.inject)}>演示注入</Button>
            </div>
            <p className="mt-3 text-sm">公开来源：{results[job.name] || "尚未触发"}</p>
            <p className="text-sm">演示注入：{results[`${job.name}注入`] || "尚未触发"}</p>
          </section>
        ))}
      </div>
      <p className="text-sm text-stamp">仅供参考，非投资建议</p>
    </div>
  );
}
