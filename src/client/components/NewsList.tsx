import type { NewsBlock, NewsView } from "../../shared/dto.ts";

export function NewsList({ block }: { block: NewsBlock }) {
  return (
    <section className="rounded-lg border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">{block.title}</h3>
        <span className="text-xs text-muted">{block.state}</span>
      </div>
      {block.items.length === 0 ? <p className="mt-3 text-sm text-muted">未查到</p> : (
        <ul className="mt-3 space-y-3">
          {block.items.map((item) => <NewsItem key={item.url + item.title} item={item} />)}
        </ul>
      )}
      {block.hiddenWithoutUrl > 0 && (
        <p className="mt-3 text-xs text-muted">已忽略无来源条目 {block.hiddenWithoutUrl} 条</p>
      )}
    </section>
  );
}

export function NewsItem({ item }: { item: NewsView }) {
  return (
    <li>
      <a className="text-sm underline decoration-line underline-offset-4" href={item.url} target="_blank" rel="noreferrer">
        {item.title}
      </a>
      <p className="mt-1 text-xs text-muted">
        {item.sourceName} · {item.publishedAt || "时间未查到"}
      </p>
    </li>
  );
}
