import { parse } from "yaml";
import type { Action, Category, HumanActionSummary, Plan, SectorPlan, SetupType, StockPlan } from "./types";
import { toNumber } from "./util";

const ACTIONS = new Set<Action>(["BUY_SMALL", "BUY_CONFIRM", "HOLD", "REDUCE", "SELL", "WAIT", "NO_TRADE"]);
const CATEGORIES = new Set<Category>(["executable", "observe", "benchmark", "forbidden"]);
const SETUP_TYPES = new Set<SetupType>(["low_absorb", "weak_to_strong", "trend_pullback", "front_switch_board", "reboard", "momentum_confirm", "unknown"]);

export function extractYamlText(text: string): string {
  let raw = String(text || "").trim();
  const fenced = raw.match(/```(?:yaml|yml)?\s*([\s\S]*?)```/i);
  if (fenced) raw = fenced[1].trim();
  return raw.replace(/\r\n/g, "\n").trim();
}

export function parsePlanYaml(text: string): Plan {
  const yamlText = extractYamlText(text);
  if (!yamlText) throw new Error("YAML 为空。");
  const data = parse(yamlText);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("YAML 顶层必须是 mapping。");
  }
  const plan = dictToPlan(data as Record<string, unknown>);
  validatePlan(plan);
  return plan;
}

export function dictToPlan(data: Record<string, unknown>): Plan {
  const sectorsRaw = Array.isArray(data.sectors) ? data.sectors : [];
  const stocksRaw = Array.isArray(data.stocks) ? data.stocks : [];
  const sectors: SectorPlan[] = sectorsRaw
    .filter((x): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x))
    .map((s) => ({
      raw: s,
      name: str(s.name),
      status: str(s.status),
      rank: intOrNull(s.rank),
      role: str(s.role),
      strength: str(s.strength),
      front_stocks: list(s.front_stocks),
      medium_stocks: list(s.medium_stocks),
      benchmark_stocks: list(s.benchmark_stocks),
      confirm_conditions: list(s.confirm_conditions),
      fail_conditions: list(s.fail_conditions),
      trade_permission: str(s.trade_permission),
      notes: str(s.notes)
    }));

  const stocks: StockPlan[] = stocksRaw
    .filter((x): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x))
    .map((st) => {
      const actionRaw = st.action_if && typeof st.action_if === "object" && !Array.isArray(st.action_if) ? st.action_if as Record<string, unknown> : {};
      const action_if: Record<string, Action> = {};
      for (const [k, v] of Object.entries(actionRaw)) {
        const action = sanitizeAction(v);
        if (action) action_if[String(k)] = action;
      }
      const category = categoryOf(st.category);
      return {
        raw: st,
        code: noneOrCode(st.code),
        name: str(st.name),
        sector: str(st.sector),
        category,
        role: str(st.role),
        setup: str(st.setup),
        setup_type: setupTypeOf(st.setup_type, category),
        entry_zone_low: toNumber(st.entry_zone_low),
        entry_zone_high: toNumber(st.entry_zone_high),
        invalid_price: toNumber(st.invalid_price),
        first_reduce_price: toNumber(st.first_reduce_price),
        allow_trade: Boolean(st.allow_trade),
        no_trade_reason: str(st.no_trade_reason),
        score: toNumber(st.score),
        max_position_pct: toNumber(st.max_position_pct) ?? 0,
        action_if,
        invalid_conditions: list(st.invalid_conditions),
        auction_conditions: dictOfLists(st.auction_conditions),
        intraday_confirm_conditions: dictOfLists(st.intraday_confirm_conditions),
        promotion_conditions: list(st.promotion_conditions),
        watch_points: list(st.watch_points),
        missing_fields: list(st.missing_fields)
      };
    });

  return {
    raw: data,
    date: str(data.date),
    market: data.market && typeof data.market === "object" && !Array.isArray(data.market) ? data.market as Record<string, unknown> : {},
    sectors,
    stocks,
    human_action_summary: humanSummaryOf(data.human_action_summary),
    quality_gate: data.quality_gate && typeof data.quality_gate === "object" && !Array.isArray(data.quality_gate) ? data.quality_gate as Record<string, unknown> : {}
  };
}

export function validatePlan(plan: Plan): void {
  if (!plan.stocks.length) throw new Error("plan.stocks 为空。");
  for (const st of plan.stocks) {
    if (!st.name) throw new Error("存在缺失 name 的股票计划。");
    if (!CATEGORIES.has(st.category)) throw new Error(`${st.name}: category=${st.category} 非法。`);
    if (st.category !== "executable" && st.max_position_pct !== 0) {
      throw new Error(`${st.name}: 非 executable 的 max_position_pct 必须为 0。`);
    }
    if (st.category === "executable" && st.max_position_pct <= 0) {
      throw new Error(`${st.name}: executable 必须有 max_position_pct > 0。`);
    }
    if (st.category === "forbidden" && !st.no_trade_reason) {
      throw new Error(`${st.name}: forbidden 必须有 no_trade_reason。`);
    }
    for (const [key, value] of Object.entries(st.action_if)) {
      if (!ACTIONS.has(value)) throw new Error(`${st.name}: action_if.${key}=${value} 非法。`);
    }
  }
}

function str(value: unknown): string {
  return String(value ?? "");
}

function intOrNull(value: unknown): number | null {
  const n = toNumber(value);
  return n === null ? null : Math.trunc(n);
}

function list(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((x) => String(x ?? "")).filter((x) => x.trim());
}

function dictOfLists(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = list(v);
  return out;
}

function humanSummaryOf(value: unknown): HumanActionSummary {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    executable: list(raw.executable),
    observe: list(raw.observe),
    benchmark: list(raw.benchmark),
    forbidden: list(raw.forbidden),
    priority_next_morning: list(raw.priority_next_morning)
  };
}

function noneOrCode(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const digits = String(value).replace(/\D/g, "");
  return digits ? digits.padStart(6, "0") : null;
}

function sanitizeAction(value: unknown): Action | null {
  const raw = String(value ?? "").trim().toUpperCase();
  return ACTIONS.has(raw as Action) ? raw as Action : null;
}

function categoryOf(value: unknown): Category {
  const raw = String(value || "observe") as Category;
  return CATEGORIES.has(raw) ? raw : "observe";
}

function setupTypeOf(value: unknown, category: Category): SetupType {
  const raw = String(value ?? "").trim() as SetupType;
  if (!raw) return category === "executable" ? "low_absorb" : "unknown";
  return SETUP_TYPES.has(raw) ? raw : "unknown";
}
