export type Action = "BUY_SMALL" | "BUY_CONFIRM" | "HOLD" | "REDUCE" | "SELL" | "WAIT" | "NO_TRADE";
export type Category = "executable" | "observe" | "benchmark" | "forbidden";
export type SetupType = "low_absorb" | "weak_to_strong" | "trend_pullback" | "front_switch_board" | "reboard" | "momentum_confirm" | "unknown";
export type PromotionStatus = "none" | "candidate" | "watch" | "blocked";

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

export interface DailyBar {
  date: string;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
}

export interface MinuteBar {
  time: string;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  amount: number | null;
}

export interface PoolStock {
  code: string;
  name: string;
  pct_chg: number | null;
  price: number | null;
  limit_up_days: number;
  board_span_days: number;
  board_count: number;
  board_label: string;
  break_limit_up_times: number;
  first_limit_at: number | null;
  last_limit_at: number | null;
  last_break_at: number | null;
  plates: string[];
  reason: string;
}

export interface PlatePulse {
  name: string;
  limit_up_count: number;
  broken_count: number;
  limit_down_count: number;
  seal_rate: number | null;
}

export interface PoolSnapshot {
  source: "eastmoney" | "xgb";
  source_label: string;
  realtime: boolean;
  date: string;
  fetched_at: string;
  limit_up_count: number;
  broken_count: number;
  limit_down_count: number;
  seal_rate: number | null;
  broken_rate: number | null;
  high_board: number;
  emotion_score: number;
  risk_level: "hot" | "warm" | "neutral" | "cold" | "danger";
  limit_up: PoolStock[];
  broken: PoolStock[];
  limit_down: PoolStock[];
  plates: PlatePulse[];
}

export interface DataHealthItem {
  name: string;
  ok: boolean;
  age_ms: number | null;
  ttl_ms: number;
  detail: string;
}

export interface StockLiveContext {
  name: string;
  code: string | null;
  quote: Quote | null;
  daily: DailyBar[];
  minute: MinuteBar[];
  support_price: number | null;
  vwap: number | null;
  minute_bias_pct: number | null;
  near_support: boolean;
  above_vwap: boolean;
  chasing_risk: boolean;
}

export interface LiveOpportunity {
  name: string;
  code: string | null;
  sector: string;
  source: "plan" | "eastmoney" | "xgb";
  stage: "WAIT_LOW" | "ENTER_ZONE" | "CONFIRM" | "BUY_TEST" | "NO_TOUCH";
  score: number;
  price: number | null;
  pct_chg: number | null;
  zone: string;
  trigger: string;
  invalid: string;
  reasons: string[];
  quote: Quote | null;
}

export interface LiveSnapshot {
  generated_at: string;
  pool: PoolSnapshot | null;
  fallback_pool: PoolSnapshot | null;
  health: DataHealthItem[];
  stock_context: Record<string, StockLiveContext>;
  plan_opportunities: LiveOpportunity[];
  radar_opportunities: LiveOpportunity[];
  opportunities: LiveOpportunity[];
}

export interface StockPlan {
  raw: Record<string, unknown>;
  code: string | null;
  name: string;
  sector: string;
  category: Category;
  role: string;
  setup: string;
  setup_type: SetupType;
  entry_zone_low: number | null;
  entry_zone_high: number | null;
  invalid_price: number | null;
  first_reduce_price: number | null;
  allow_trade: boolean;
  no_trade_reason: string;
  score: number | null;
  max_position_pct: number;
  action_if: Record<string, Action>;
  invalid_conditions: string[];
  auction_conditions: Record<string, string[]>;
  intraday_confirm_conditions: Record<string, string[]>;
  promotion_conditions: string[];
  watch_points: string[];
  missing_fields: string[];
}

export interface HumanActionSummary {
  executable: string[];
  observe: string[];
  benchmark: string[];
  forbidden: string[];
  priority_next_morning: string[];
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
  human_action_summary: HumanActionSummary;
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
  setup_type: SetupType;
  setup_stage: string;
  first_blocker: string;
  next_manual_check: string;
  promotion_status: PromotionStatus;
  promotion_reason: string;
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
  live: LiveSnapshot;
  decisions: Decision[];
}
