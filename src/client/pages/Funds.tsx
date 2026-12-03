import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { HOLDINGS_NOTE } from "../../shared/constants.ts";
import type { FundDashboard, FundRow } from "../../shared/dto.ts";
import { NewsList } from "../components/NewsList.tsx";
import { Button } from "../components/ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../components/ui/dialog.tsx";
import { Input } from "../components/ui/input.tsx";
import { api } from "../lib/api.ts";
import { pct, proxyLabel, qualityLabel, tone, when, yuan } from "../lib/format.ts";

export function FundsPage() {
  const [data, setData] = useState<FundDashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await api<FundDashboard>("/api/funds/dashboard"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">基金</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{HOLDINGS_NOTE}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()}>刷新</Button>
          <AddFund onAdded={() => void load()} />
        </div>
      </div>
      {loading && <p className="text-muted">正在读取基金摘要</p>}
      {error && (
        <div className="rounded-lg border border-stamp/40 bg-card p-4">
          <p>读取失败：{error}</p>
          <Button className="mt-3" variant="outline" onClick={() => void load()}>重试</Button>
        </div>
      )}
      {data && (
        <>
          <p className="text-sm text-muted">
            {data.tradingDate} · {data.isTradingDay ? "A 股交易日" : "非交易日，定时任务不会自动跑"}
            。红涨绿跌。估算缺失时显示未查到，不补数字。
          </p>
          {data.slots.map((slot) => (
            <section key={slot.slot} className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <h3 className="text-xl">{slot.slot} 日内估算</h3>
                <p className="text-xs text-muted">{slot.run ? `${slot.run.trigger} · ${slot.run.message}` : "这个时段还没有结果"}</p>
              </div>
              {slot.alerts.map((alert) => (
                <p key={alert} className="rounded-md bg-stamp px-3 py-2 text-sm text-white">{alert}</p>
              ))}
              <div className="rounded-lg border border-line bg-card p-4">
                <p className="text-xs text-muted">合计估算盈亏</p>
                <p className={`num mt-1 text-3xl ${tone(slot.totalPnl)}`}>{yuan(slot.totalPnl)}</p>
                <p className="mt-1 text-sm text-muted">{slot.totalNote}</p>
              </div>
              {!slot.run && <p className="text-sm text-muted">交易日 11:20 和 14:30 会自动抓取。也可以到测试台手动触发，不必等到整点。</p>}
              <div className="grid gap-3 lg:grid-cols-2">
                {slot.rows.map((row) => <FundCard key={row.code} row={row} />)}
              </div>
            </section>
          ))}
          <section className="space-y-3">
            <h3 className="text-xl">次日净值对照</h3>
            <div className="overflow-x-auto rounded-lg border border-line bg-card">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="p-3 font-medium">基金</th>
                    <th className="p-3 font-medium">估算日</th>
                    <th className="p-3 font-medium">估算涨跌</th>
                    <th className="p-3 font-medium">官方涨跌</th>
                    <th className="p-3 font-medium">偏差</th>
                    <th className="p-3 font-medium">来源</th>
                  </tr>
                </thead>
                <tbody>
                  {data.calibrations.map((item) => (
                    <tr key={item.fundCode} className="border-t border-line">
                      <td className="p-3">{item.fundName}</td>
                      <td className="p-3">{item.estimateDate}</td>
                      <td className={`num p-3 ${tone(item.estimateChangePct)}`}>{pct(item.estimateChangePct)}</td>
                      <td className={`num p-3 ${tone(item.officialChangePct)}`}>{pct(item.officialChangePct)}</td>
                      <td className="num p-3">{item.deviationPct === null ? "未查到" : `${item.deviationPct.toFixed(2)} pct`}</td>
                      <td className="p-3">
                        {item.sourceUrl ? <a className="underline" href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceName}</a> : item.note}
                        <span className="mt-1 block text-xs text-muted">置信度 {item.confidence}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="space-y-3">
            <h3 className="text-xl">相关新闻</h3>
            <div className="grid gap-3 md:grid-cols-3">
              {data.news.map((block) => <NewsList key={block.topic} block={block} />)}
            </div>
          </section>
          <section className="rounded-lg border border-line bg-card p-4 text-sm leading-6 text-muted">
            <p className="text-ink">参考规则写在每张卡片上。官方估值取不到时，才用对应代理：黄金看上海金 Au99.99，取不到再看黄金 ETF；沪深300看沪深300；半导体看中证半导体产业指数。代理和报价是同一条时，板块项不重复计入。没有来源链接的新闻不展示。</p>
            <p className="mt-2">{data.disclaimer}</p>
          </section>
        </>
      )}
    </div>
  );
}

function FundCard({ row }: { row: FundRow }) {
  const forecast = row.forecast;
  return (
    <article className={`rounded-lg border bg-card p-4 ${row.alert ? "border-stamp" : "border-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-lg">{row.name}</h4>
          <p className="text-xs text-muted">{row.code} · 对照 {proxyLabel(row.proxyKind)} · {row.isDemo ? "演示持仓" : "未登记演示份额"}</p>
        </div>
        {row.alert && <span className="rounded bg-stamp px-2 py-1 text-xs text-white">置顶</span>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-muted">估算涨跌</p>
          <p className={`num text-2xl ${tone(row.point.changePct)}`}>{pct(row.point.changePct)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">当日估算盈亏</p>
          <p className={`num text-2xl ${tone(row.point.pnlYuan)}`}>{yuan(row.point.pnlYuan)}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-1 text-xs text-muted">
        <div>来源：{row.point.sourceUrl ? <a className="underline" href={row.point.sourceUrl} target="_blank" rel="noreferrer">{row.point.sourceName}</a> : "未查到"} · {qualityLabel(row.point.quality)}</div>
        <div>行情时间：{when(row.point.quotedAt)} · 置信度 {row.point.confidence}</div>
        <div>演示份额 {row.shares ?? "未登记"} · 演示成本净值 {row.costNav ?? "未登记"}</div>
        <div>{row.point.note}</div>
      </dl>
      <div className="mt-4 border-t border-line pt-3 text-sm">
        <p>参考方向：{forecast?.direction ?? "尚未计算"}</p>
        <p className="num">参考区间：{forecast?.rangeLowPct === null || forecast?.rangeLowPct === undefined ? "未给出" : `${pct(forecast.rangeLowPct)} ~ ${pct(forecast.rangeHighPct)}`}</p>
        <p className="text-xs text-muted">中枢来源：{forecast?.centerSource === "quote" ? "当日报价" : forecast?.centerSource === "sector" ? "板块涨跌" : "无"}</p>
        <p className="mt-2 text-xs leading-5 text-muted">{forecast?.method ?? "任务还未写出预测。"}</p>
        <p className="text-xs text-muted">计算时间 {when(forecast?.computedAt ?? null)} · 预测置信度 {forecast?.confidence ?? "未查到"}</p>
        <p className="mt-2 text-stamp">仅供参考，非投资建议</p>
      </div>
      <div className="mt-3 space-y-2 text-sm">
        <p>{row.advice.dca}</p>
        <p>{row.advice.extra}</p>
      </div>
      <ul className="mt-3 list-disc pl-4 text-xs text-muted">
        {row.risks.map((risk) => <li key={risk}>{risk}</li>)}
      </ul>
    </article>
  );
}

function AddFund({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/funds", { method: "POST", body: JSON.stringify({ code, name }) });
      setCode("");
      setName("");
      setOpen(false);
      onAdded();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "添加失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>添加基金</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>添加基金</DialogTitle>
        <DialogDescription>只登记代码和名称。新基金没有演示份额，在下一次任务前行情显示未查到。</DialogDescription>
        <form className="mt-4 space-y-3" onSubmit={(event) => void submit(event)}>
          <label className="block text-sm">代码<Input className="mt-1" value={code} onChange={(event) => setCode(event.target.value)} placeholder="000307" /></label>
          <label className="block text-sm">名称<Input className="mt-1" value={name} onChange={(event) => setName(event.target.value)} placeholder="基金名称" /></label>
          {error && <p className="text-sm text-stamp">{error}</p>}
          <Button disabled={pending} type="submit">{pending ? "正在添加" : "加入列表"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
