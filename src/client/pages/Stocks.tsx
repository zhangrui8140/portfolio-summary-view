import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { HOLDINGS_NOTE } from "../../shared/constants.ts";
import type { StockDashboard, StockRow } from "../../shared/dto.ts";
import { NewsItem } from "../components/NewsList.tsx";
import { Button } from "../components/ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../components/ui/dialog.tsx";
import { Input } from "../components/ui/input.tsx";
import { api } from "../lib/api.ts";
import { pct, qualityLabel, tone, when, yuan } from "../lib/format.ts";

export function StocksPage() {
  const [data, setData] = useState<StockDashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await api<StockDashboard>("/api/stocks/dashboard"));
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
          <h2 className="text-2xl">股票</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{HOLDINGS_NOTE} 浮动盈亏相对演示成本，不是当日实现盈亏。</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()}>刷新</Button>
          <AddStock onAdded={() => void load()} />
        </div>
      </div>
      {loading && <p className="text-muted">正在读取股票摘要</p>}
      {error && (
        <div className="rounded-lg border border-stamp/40 bg-card p-4">
          <p>读取失败：{error}</p>
          <Button className="mt-3" variant="outline" onClick={() => void load()}>重试</Button>
        </div>
      )}
      {data && (
        <>
          <p className="text-sm text-muted">{data.tradingDate} · {data.isTradingDay ? "A 股交易日" : "非交易日"} · {data.disclaimer}</p>
          <SlotBlock title="盘前简报" hint={data.preopen.run ? data.preopen.run.message : "还没有盘前结果。交易日 09:15 自动生成，测试台也可以立刻触发。"} rows={data.preopen.rows} showClose={false} />
          <SlotBlock title="10:00 收盘中枢" hint={data.ten.run ? data.ten.run.message : "还没有 10:00 结果。交易日 10:00 自动生成。"} rows={data.ten.rows} showClose />
        </>
      )}
    </div>
  );
}

function SlotBlock({ title, hint, rows, showClose }: { title: string; hint: string; rows: StockRow[]; showClose: boolean }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-xl">{title}</h3>
        <p className="text-sm text-muted">{hint}</p>
      </div>
      <div className="grid gap-3">
        {rows.map((row) => <StockCard key={row.code} row={row} showClose={showClose} />)}
      </div>
    </section>
  );
}

function StockCard({ row, showClose }: { row: StockRow; showClose: boolean }) {
  const groups = [
    ["公司公告", row.announcements],
    ["国务院政策", row.policy],
    ["板块新闻", row.sectorNews],
  ] as const;
  return (
    <article className="rounded-lg border border-line bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-lg">{row.name}</h4>
          <p className="text-xs text-muted">{row.code} · {row.sector} · 对照 {row.sectorIndex ?? "未查到"} · {row.isDemo ? "演示持仓" : "未登记演示持仓"}</p>
        </div>
        <div className="text-right">
          <p className="num text-2xl">{row.point.price === null ? "未查到" : row.point.price.toFixed(2)}</p>
          <p className={`num text-sm ${tone(row.point.changePct)}`}>{pct(row.point.changePct)}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted">相对演示成本</dt>
          <dd className={`num ${tone(row.pnlVsCost)}`}>{yuan(row.pnlVsCost)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">板块相对强弱</dt>
          <dd>{row.relative.label}{row.relative.spread === null ? "" : ` ${row.relative.spread.toFixed(2)} pct`}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">板块涨跌</dt>
          <dd className={tone(row.sectorMove?.changePct ?? null)}>{pct(row.sectorMove?.status === "ok" ? row.sectorMove.changePct : null)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted">
        来源：{row.point.sourceUrl ? <a className="underline" href={row.point.sourceUrl} target="_blank" rel="noreferrer">{row.point.sourceName}</a> : "未查到"}
        {" · "}{qualityLabel(row.point.quality)} · {when(row.point.quotedAt)} · 置信度 {row.point.confidence}
      </p>
      {row.sectorMove?.sourceUrl && (
        <p className="text-xs text-muted">
          板块来源：<a className="underline" href={row.sectorMove.sourceUrl} target="_blank" rel="noreferrer">{row.sectorMove.sourceName}</a>
          {" · "}{when(row.sectorMove.quotedAt)}
        </p>
      )}
      <p className="mt-1 text-xs text-muted">{row.point.note} · 演示股数 {row.shares ?? "未登记"} · 演示成本 {row.costPrice ?? "未登记"}</p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {groups.map(([title, items]) => (
          <section key={title}>
            <h5 className="text-sm font-semibold">{title}</h5>
            {items.length === 0 ? <p className="mt-2 text-sm text-muted">未查到</p> : (
              <ul className="mt-2 space-y-2">{items.map((item) => <NewsItem key={item.url} item={item} />)}</ul>
            )}
          </section>
        ))}
      </div>
      {row.hiddenWithoutUrl > 0 && <p className="mt-2 text-xs text-muted">已忽略无来源条目 {row.hiddenWithoutUrl} 条</p>}
      <div className="mt-4 border-t border-line pt-3 text-sm">
        <p>{row.observation.text}</p>
        <p className="text-xs text-muted">{row.observation.rule}</p>
        <p className="mt-2">参考方向：{row.forecast?.direction ?? "尚未计算"}</p>
        <p className="num">参考区间：{row.forecast?.rangeLowPct == null ? "未给出" : `${pct(row.forecast.rangeLowPct)} ~ ${pct(row.forecast.rangeHighPct)}`}</p>
        {showClose && (
          <p className="num">收盘中枢：{row.forecast?.closeCenter == null ? "未给出" : `${row.forecast.closeLow?.toFixed(2)} ~ ${row.forecast.closeCenter.toFixed(2)} ~ ${row.forecast.closeHigh?.toFixed(2)}`}</p>
        )}
        <p className="mt-2 text-xs leading-5 text-muted">{row.forecast?.method ?? "任务还未写出预测。"}</p>
        <p className="text-xs text-muted">计算时间 {when(row.forecast?.computedAt ?? null)} · 预测置信度 {row.forecast?.confidence ?? "未查到"}</p>
        <p className="mt-2 text-stamp">仅供参考，非投资建议</p>
      </div>
      <ul className="mt-3 list-disc pl-4 text-xs text-muted">
        {row.risks.map((risk) => <li key={risk}>{risk}</li>)}
      </ul>
    </article>
  );
}

function AddStock({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [sector, setSector] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/stocks", { method: "POST", body: JSON.stringify({ code, name, sector }) });
      setCode("");
      setName("");
      setSector("");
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
        <Button>添加股票</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>添加股票</DialogTitle>
        <DialogDescription>代码可写 600584 或 600584.SH。未填板块时记为未分类，相对强弱显示未查到。</DialogDescription>
        <form className="mt-4 space-y-3" onSubmit={(event) => void submit(event)}>
          <label className="block text-sm">代码<Input className="mt-1" value={code} onChange={(event) => setCode(event.target.value)} placeholder="600584.SH" /></label>
          <label className="block text-sm">名称<Input className="mt-1" value={name} onChange={(event) => setName(event.target.value)} placeholder="公司简称" /></label>
          <label className="block text-sm">板块（可选）<Input className="mt-1" value={sector} onChange={(event) => setSector(event.target.value)} placeholder="半导体封装" /></label>
          {error && <p className="text-sm text-stamp">{error}</p>}
          <Button disabled={pending} type="submit">{pending ? "正在添加" : "加入列表"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
