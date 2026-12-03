export type NewsView = {
  title: string;
  url: string;
  publishedAt: string | null;
  sourceName: string;
  sentiment: string;
};

export type PointView = {
  status: "ok" | "missing";
  quality: string;
  label: string;
  changePct: number | null;
  price: number | null;
  prev: number | null;
  pnlYuan: number | null;
  sourceName: string | null;
  sourceUrl: string | null;
  quotedAt: string | null;
  confidence: string;
  note: string;
};

export type ForecastView = {
  direction: string;
  rangeLowPct: number | null;
  rangeHighPct: number | null;
  centerPct: number | null;
  centerSource: string;
  confidence: string;
  method: string;
  computedAt: string;
  closeLow: number | null;
  closeCenter: number | null;
  closeHigh: number | null;
};

export type RunView = {
  status: string;
  trigger: string;
  message: string;
  finishedAt: string;
} | null;

export type FundRow = {
  code: string;
  name: string;
  shares: number | null;
  costNav: number | null;
  proxyKind: string;
  isDemo: boolean;
  alert: boolean;
  point: PointView;
  forecast: ForecastView | null;
  advice: { dca: string; extra: string };
  risks: string[];
};

export type NewsBlock = {
  topic: string;
  title: string;
  items: NewsView[];
  hiddenWithoutUrl: number;
  state: "已展示" | "未查到";
};

export type FundDashboard = {
  disclaimer: string;
  holdingsNote: string;
  tradingDate: string;
  isTradingDay: boolean;
  slots: {
    slot: "11:20" | "14:30";
    run: RunView;
    totalPnl: number | null;
    totalComplete: boolean;
    totalAlert: boolean;
    totalNote: string;
    alerts: string[];
    rows: FundRow[];
  }[];
  calibrations: {
    fundCode: string;
    fundName: string;
    estimateDate: string;
    estimateChangePct: number | null;
    officialChangePct: number | null;
    officialNav: number | null;
    deviationPct: number | null;
    sourceName: string | null;
    sourceUrl: string | null;
    confidence: string;
    note: string;
  }[];
  news: NewsBlock[];
};

export type StockRow = {
  code: string;
  name: string;
  sector: string;
  sectorIndex: string | null;
  shares: number | null;
  costPrice: number | null;
  isDemo: boolean;
  point: PointView;
  pnlVsCost: number | null;
  relative: { spread: number | null; label: string };
  sectorMove: PointView | null;
  forecast: ForecastView | null;
  observation: { above: number | null; below: number | null; text: string; rule: string };
  risks: string[];
  announcements: NewsView[];
  policy: NewsView[];
  sectorNews: NewsView[];
  hiddenWithoutUrl: number;
};

export type StockDashboard = {
  disclaimer: string;
  holdingsNote: string;
  tradingDate: string;
  isTradingDay: boolean;
  preopen: { run: RunView; rows: StockRow[] };
  ten: { run: RunView; rows: StockRow[] };
};
