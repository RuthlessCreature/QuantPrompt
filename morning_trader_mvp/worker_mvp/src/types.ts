export type Action = "BUY_SMALL" | "BUY_CONFIRM" | "HOLD" | "REDUCE" | "SELL" | "WAIT" | "NO_TRADE";
export type Category = "executable" | "observe" | "benchmark" | "forbidden";

export interface Env {
  PLANS: KVNamespace;
}

export interface Quote {
  code: string;
  name: string;
  price: number | null;
  pct_chg: number | null;
  open: number | null;
  prev_close: number | null;
  high: number | null;
  low: number | null;
  amount: number | null;
  volume: number | null;
  turnover: number | null;
  volume_ratio: number | null;
  source: string;
}

export interface StockPlan {
  raw: Record<string, unknown>;
  code: string | null;
  name: string;
  sector: string;
  category: Category;
  role: string;
  setup: string;
  allow_trade: boolean;
  no_trade_reason: string;
  score: number | null;
  max_position_pct: number;
  action_if: Record<string, Action>;
  invalid_conditions: string[];
  auction_conditions: Record<string, string[]>;
  intraday_confirm_conditions: Record<string, string[]>;
  watch_points: string[];
  missing_fields: string[];
}

export interface SectorPlan {
  raw: Record<string, unknown>;
  name: string;
  status: string;
  rank: number | null;
  role: string;
  strength: string;
  front_stocks: string[];
  medium_stocks: string[];
  benchmark_stocks: string[];
  confirm_conditions: string[];
  fail_conditions: string[];
  trade_permission: string;
  notes: string;
}

export interface Plan {
  raw: Record<string, unknown>;
  date: string;
  market: Record<string, unknown>;
  sectors: SectorPlan[];
  stocks: StockPlan[];
  quality_gate: Record<string, unknown>;
}

export interface Decision {
  code: string | null;
  name: string;
  sector: string;
  category: Category | string;
  action: Action;
  position_pct: number;
  reasons: string[];
  warnings: string[];
  manual_checks: string[];
  quote: Quote | null;
  trace: SignalStep[];
}

export interface SignalStep {
  label: string;
  status: "pass" | "wait" | "block" | "manual";
  detail: string;
}

export interface StatusResult {
  ok: true;
  generated_at: string;
  elapsed_ms: number;
  phase: string;
  selected_date: string;
  plan_date: string;
  provider: string;
  decisions: Decision[];
}
