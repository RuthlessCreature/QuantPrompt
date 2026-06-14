import type { Quote, SectorPlan } from "./types";
import { highOpenLowGo, isNuke, isRed, quoteOpenGapPct } from "./util";

export interface EvalResult {
  passed: string[];
  failed: string[];
  manual: string[];
  pass_ratio: number;
}

export interface SectorContext {
  front_red_count: number;
  medium_red_count: number;
  benchmark_red_count: number;
  front_nuke_count: number;
  medium_green_break_count: number;
  benchmark_nuke_count: number;
  avg_pct: number | null;
  index_pct: number;
  front_total: number;
  medium_total: number;
  benchmark_total: number;
}

export function evalConditions(conditions: string[], quote: Quote | null, sectorCtx: Partial<SectorContext> = {}): EvalResult {
  const passed: string[] = [];
  const failed: string[] = [];
  const manual: string[] = [];
  for (const cond of conditions || []) {
    const status = evalOneCondition(cond, quote, sectorCtx);
    if (status === "pass") passed.push(cond);
    else if (status === "fail") failed.push(cond);
    else manual.push(cond);
  }
  const total = passed.length + failed.length;
  return { passed, failed, manual, pass_ratio: total === 0 ? 0 : passed.length / total };
}

export function evalOneCondition(cond: string, quote: Quote | null, sectorCtx: Partial<SectorContext>): "pass" | "fail" | "manual" {
  const c = String(cond);
  if (!quote) return "manual";

  const pct = quote.pct_chg;
  const gap = quoteOpenGapPct(quote);

  if (c.includes("红盘")) return pct !== null && pct > 0 ? "pass" : "fail";
  if (c.includes("绿盘")) return pct !== null && pct < 0 ? "pass" : "fail";
  if (c.includes("低开")) return gap !== null && gap < 0 ? "pass" : "fail";
  if (c.includes("高开低走")) return highOpenLowGo(quote) ? "pass" : "fail";
  if (c.includes("被核") || c.includes("核按钮")) return isNuke(quote) ? "pass" : "fail";
  if (c.includes("竞价不被核") || c.includes("不被核")) return !isNuke(quote) ? "pass" : "fail";
  if (c.includes("强于指数")) {
    const idxPct = sectorCtx.index_pct ?? 0;
    return pct !== null && pct > idxPct ? "pass" : "fail";
  }
  if (c.includes("跌破前日低点") || c.includes("跌破前一日低点")) return "manual";
  if (c.includes("冲高无量") || c.includes("放量") || c.includes("缩量") || c.includes("分时均线") || c.includes("承接")) return "manual";

  if (c.includes("助攻") && (c.includes("2只") || c.includes("至少2"))) {
    return (sectorCtx.front_red_count ?? 0) >= 2 ? "pass" : "fail";
  }
  if (c.includes("前排") && (c.includes("未被核") || c.includes("不被核"))) {
    return (sectorCtx.front_nuke_count ?? 0) === 0 ? "pass" : "fail";
  }
  if (c.includes("集中炸板") || c.includes("炸板扩散")) return "manual";
  return "manual";
}

export function buildSectorContext(sector: SectorPlan, quotesByName: Record<string, Quote>): SectorContext {
  const frontQuotes = sector.front_stocks.map((n) => quotesByName[n]).filter(Boolean);
  const mediumQuotes = sector.medium_stocks.map((n) => quotesByName[n]).filter(Boolean);
  const benchQuotes = sector.benchmark_stocks.map((n) => quotesByName[n]).filter(Boolean);
  const allQuotes = [...frontQuotes, ...mediumQuotes, ...benchQuotes];
  const vals = allQuotes.map((q) => q.pct_chg).filter((x): x is number => x !== null);

  return {
    front_red_count: frontQuotes.filter(isRed).length,
    medium_red_count: mediumQuotes.filter(isRed).length,
    benchmark_red_count: benchQuotes.filter(isRed).length,
    front_nuke_count: frontQuotes.filter(isNuke).length,
    medium_green_break_count: mediumQuotes.filter((q) => q.pct_chg !== null && q.pct_chg <= -2.0).length,
    benchmark_nuke_count: benchQuotes.filter(isNuke).length,
    avg_pct: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
    index_pct: 0,
    front_total: frontQuotes.length,
    medium_total: mediumQuotes.length,
    benchmark_total: benchQuotes.length
  };
}
