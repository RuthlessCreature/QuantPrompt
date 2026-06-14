import { buildSectorContext, evalConditions, type EvalResult, type SectorContext } from "./conditions";
import type { Action, Decision, LiveSnapshot, Plan, PoolSnapshot, Quote, SectorPlan, SignalStep, StockLiveContext, StockPlan } from "./types";
import { highOpenLowGo, isNuke, isRed, namesMatch, quoteOpenGapPct } from "./util";

const ACTIONS = new Set<Action>(["BUY_SMALL", "BUY_CONFIRM", "HOLD", "REDUCE", "SELL", "WAIT", "NO_TRADE"]);
const LIVE_BUY_RISK = new Set(["limit_down", "limit_up", "broken"]);
const LIVE_OK_RISK = new Set(["hot", "warm", "neutral"]);

export function runRuleEngine(plan: Plan, quotesByName: Record<string, Quote>, phase: string, live: LiveSnapshot | null = null): Decision[] {
  const sectorByName = Object.fromEntries(plan.sectors.map((s) => [s.name, s]));
  const sectorCtx: Record<string, SectorContext> = Object.fromEntries(plan.sectors.map((s) => [s.name, buildSectorContext(s, quotesByName)]));
  const [globalRisk, globalReasons] = globalRiskCheck(plan, quotesByName, live?.pool || null);
  return plan.stocks.map((st) => decideStock(
    st,
    quotesByName[st.name] || null,
    sectorByName[st.sector] || null,
    sectorCtx[st.sector] || null,
    globalRisk,
    globalReasons,
    phase,
    live?.stock_context[st.name] || null,
    live
  ));
}

function globalRiskCheck(plan: Plan, quotesByName: Record<string, Quote>, pool: PoolSnapshot | null): [boolean, string[]] {
  const reasons: string[] = [];
  for (const st of plan.stocks) {
    const q = quotesByName[st.name];
    const text = `${st.role} ${st.setup} ${st.category} ${st.name}`;
    if (q && isNuke(q) && ["high", "risk", "emotion", "leader", "dragon", "gao_biao", "longtou", "高标", "龙头"].some((k) => text.includes(k))) {
      reasons.push(`risk anchor nuked: ${st.name} pct=${fmtPct(q.pct_chg)} gap=${fmtPct(quoteOpenGapPct(q))}`);
    }
  }

  const riskLevel = String(plan.market.risk_level || "").toLowerCase();
  const emotion = typeof plan.market.emotion_score === "number" ? plan.market.emotion_score : null;
  if (emotion !== null && emotion < 35) reasons.push(`plan emotion too low: ${emotion}`);
  if (["high", "very_high", "extreme"].includes(riskLevel)) reasons.push(`plan risk too high: ${riskLevel}`);
  if (pool && pool.realtime && pool.risk_level === "danger") reasons.push(`live pool risk danger: ${pool.source_label} emotion=${pool.emotion_score}`);
  return [reasons.length > 0, reasons];
}

function sectorFailed(sector: SectorPlan | null, ctx: SectorContext | null): [boolean, string[]] {
  if (!sector || !ctx) return [false, []];
  const reasons: string[] = [];
  if (ctx.medium_green_break_count >= 1) reasons.push(`sector medium broke down: ${sector.name}`);
  if (ctx.front_nuke_count >= 1) reasons.push(`sector front stock nuked: ${sector.name}`);
  if (sector.trade_permission === "no_trade") reasons.push(`sector trade_permission=no_trade: ${sector.name}`);
  if (["avoid", "weak"].includes(String(sector.status).toLowerCase())) reasons.push(`sector status weak/avoid: ${sector.status}`);
  return [reasons.length > 0, reasons];
}

function sectorConfirmed(sector: SectorPlan | null, ctx: SectorContext | null): [boolean, string[], string[]] {
  if (!sector || !ctx) return [false, [], ["missing sector config"]];
  const reasons: string[] = [];
  const manual: string[] = [];
  if (ctx.front_red_count >= 2) reasons.push(`front red count >= 2: ${ctx.front_red_count}`);
  if (ctx.medium_red_count >= 1) reasons.push(`medium red count >= 1: ${ctx.medium_red_count}`);
  const ev = evalConditions(sector.confirm_conditions, null, ctx);
  manual.push(...ev.manual);
  const confirmed = (ctx.front_red_count >= 2 || ctx.medium_red_count >= 1) && ctx.front_nuke_count === 0;
  return [confirmed, reasons, manual];
}

function decideStock(
  st: StockPlan,
  q: Quote | null,
  sector: SectorPlan | null,
  ctx: SectorContext | null,
  globalRisk: boolean,
  globalReasons: string[],
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null
): Decision {
  const warnings: string[] = [];
  const trace: SignalStep[] = [];
  let manual: string[] = [];
  const push = (label: string, status: SignalStep["status"], detail: string) => trace.push({ label, status, detail });

  if (!q) {
    push("quote", "block", "missing quote");
    return decision(st.code, st, "NO_TRADE", 0, ["missing quote, buy disabled"], ["check code/name/alias/provider"], st.watch_points, null, trace);
  }

  if (q.name && !namesMatch(st.name, q.name)) warnings.push(`quote name mismatch: plan=${st.name}, quote=${q.name}, code=${q.code}`);
  push("quote", "pass", `pct=${fmtPct(q.pct_chg)} gap=${fmtPct(quoteOpenGapPct(q))} price=${fmtNum(q.price)} open=${fmtNum(q.open)}`);

  if (st.category === "forbidden") {
    push("category", "block", "forbidden");
    return decision(q.code, st, "NO_TRADE", 0, [st.no_trade_reason || "forbidden category"], warnings, st.watch_points, q, trace);
  }
  if (st.category === "benchmark") {
    push("category", "wait", "benchmark only");
    return decision(q.code, st, "WAIT", 0, ["benchmark only, no direct trade"], warnings, st.watch_points, q, trace);
  }
  if (st.category === "observe") {
    push("category", "wait", "observe only");
    return decision(q.code, st, "WAIT", 0, [st.no_trade_reason || "observe only, no direct trade"], warnings, st.watch_points, q, trace);
  }
  if (st.category !== "executable") {
    push("category", "block", `unknown category=${st.category}`);
    return decision(q.code, st, "NO_TRADE", 0, [`unknown category=${st.category}`], warnings, st.watch_points, q, trace);
  }
  push("category", "pass", "executable");

  if (globalRisk) {
    push("global_risk", "block", globalReasons.join(" | ") || "global risk");
    return decision(q.code, st, "NO_TRADE", 0, ["global risk triggered", ...globalReasons], warnings, st.watch_points, q, trace);
  }
  push("global_risk", "pass", "not triggered");

  const [failed, failReasons] = sectorFailed(sector, ctx);
  if (failed) {
    push("sector_risk", "block", failReasons.join(" | "));
    return decision(q.code, st, "NO_TRADE", 0, ["sector risk triggered", ...failReasons], warnings, st.watch_points, q, trace);
  }
  push("sector_risk", "pass", "not triggered");

  const weakEv = evalConditions(st.auction_conditions.weak || [], q, ctx || {});
  if (weakEv.pass_ratio >= 0.5 && weakEv.passed.length) {
    push("weak_conditions", "block", `${ratioText(weakEv)} ${weakEv.passed.join(" | ")}`);
    return decision(q.code, st, "NO_TRADE", 0, ["weak conditions triggered", ...weakEv.passed], warnings, [...weakEv.manual, ...st.watch_points], q, trace);
  }
  push("weak_conditions", weakEv.manual.length ? "manual" : "pass", weakEv.passed.length || weakEv.failed.length ? ratioText(weakEv) : "no machine weak condition");

  if (isNuke(q)) {
    push("nuke", "block", "stock nuked");
    return decision(q.code, st, "NO_TRADE", 0, ["stock nuked"], warnings, st.watch_points, q, trace);
  }
  push("nuke", "pass", "not nuked");

  if (highOpenLowGo(q)) {
    push("high_open_low_go", "block", "high open then weak, chasing disabled");
    return decision(q.code, st, "NO_TRADE", 0, ["high-open-low-go risk, chasing disabled"], warnings, st.watch_points, q, trace);
  }
  push("high_open_low_go", "pass", "not triggered");

  const [confirmed, confirmReasons, confirmManual] = sectorConfirmed(sector, ctx);
  manual = [...manual, ...confirmManual];
  push("sector_confirm", confirmed ? "pass" : "wait", confirmed ? confirmReasons.join(" | ") || "sector confirmed" : "front/medium confirmation not enough");

  const strongEv = evalConditions(st.auction_conditions.strong || [], q, ctx || {});
  const normalEv = evalConditions(st.auction_conditions.normal || [], q, ctx || {});
  const buyEv = evalConditions(st.intraday_confirm_conditions.buy || [], q, ctx || {});
  const reduceEv = evalConditions(st.intraday_confirm_conditions.reduce || [], q, ctx || {});
  const sellEv = evalConditions(st.intraday_confirm_conditions.sell || [], q, ctx || {});
  manual.push(...strongEv.manual, ...normalEv.manual, ...buyEv.manual, ...reduceEv.manual, ...sellEv.manual);

  if (sellEv.pass_ratio >= 0.5 && sellEv.passed.length) {
    push("sell_first", "block", `${ratioText(sellEv)} ${sellEv.passed.join(" | ")}`);
    return decision(q.code, st, "SELL", 0, ["sell condition triggered", ...sellEv.passed], warnings, manual, q, trace);
  }
  push("sell_first", "pass", "not triggered");

  if (reduceEv.pass_ratio >= 0.5 && reduceEv.passed.length) {
    push("reduce_first", "block", `${ratioText(reduceEv)} ${reduceEv.passed.join(" | ")}`);
    return decision(q.code, st, "REDUCE", Math.max(0, st.max_position_pct / 2), ["reduce condition triggered", ...reduceEv.passed], warnings, manual, q, trace);
  }
  push("reduce_first", "pass", "not triggered");

  if (!confirmed) {
    return decision(q.code, st, "WAIT", 0, ["sector not confirmed, keep waiting", ...confirmReasons], warnings, [...manual, ...st.watch_points], q, trace);
  }

  const pressure = buyPressure(q, buyEv, strongEv, normalEv, liveCtx, live);
  push("low_absorb", pressure.ok ? "pass" : "wait", pressure.detail);

  if (phase === "925") {
    push("phase", "wait", "925 observe only");
    return decision(q.code, st, "WAIT", 0, ["925 observe only, wait for 9:30-9:35 liquidity", ...confirmReasons, ...strongEv.passed], warnings, [...manual, ...st.watch_points], q, trace);
  }

  if (pressure.ok) {
    const configured = st.action_if.intraday_confirmed || st.action_if.sector_confirmed || "BUY_SMALL";
    let action: Action = ACTIONS.has(configured) ? configured : "BUY_SMALL";
    let pos = 0;
    const richConfirm = pressure.confirmable && ((buyEv.pass_ratio >= 0.5 && buyEv.passed.length > 0) || (strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0) || pressure.liveConfirm);
    const phaseCap = phase === "935" ? 5 : 10;

    if (action === "BUY_CONFIRM" && phase === "intraday" && richConfirm) {
      pos = Math.min(st.max_position_pct, 15);
    } else if (action.startsWith("BUY")) {
      action = "BUY_SMALL";
      pos = Math.min(st.max_position_pct, phaseCap);
    }
    push("phase", "pass", phase === "935" ? `935 small test only, cap=${phaseCap}%` : `intraday buy allowed, cap=${action === "BUY_CONFIRM" ? 15 : phaseCap}%`);
    return decision(q.code, st, action, pos, ["sector confirmed + live low-absorb gate passed", ...confirmReasons, ...buyEv.passed, ...strongEv.passed, pressure.reason], warnings, [...manual, ...st.watch_points], q, trace);
  }

  return decision(q.code, st, "WAIT", 0, ["buy point not ready", pressure.detail], warnings, [...manual, ...st.watch_points], q, trace);
}

function buyPressure(
  q: Quote,
  buyEv: EvalResult,
  strongEv: EvalResult,
  normalEv: EvalResult,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null
): { ok: boolean; detail: string; reason: string; confirmable: boolean; liveConfirm: boolean } {
  const pct = q.pct_chg ?? null;
  const gap = quoteOpenGapPct(q);
  const holdsOpen = q.price !== null && q.open !== null && q.price >= q.open;
  const red = isRed(q);
  const support = liveCtx?.support_price ?? null;
  const vwap = liveCtx?.vwap ?? null;
  const dailyReady = Boolean(liveCtx && liveCtx.daily.length >= 5 && support !== null);
  const minuteReady = Boolean(liveCtx && liveCtx.minute.length >= 3 && vwap !== null);
  const poolHealthy = Boolean(live?.pool && live.pool.realtime && livePoolHealthOk(live));
  const poolKind = stockPoolKind(q, live?.pool || null);
  const poolRisk = live?.pool?.risk_level || "unknown";
  const poolOk = poolHealthy && LIVE_OK_RISK.has(poolRisk);
  const poolStockOk = !LIVE_BUY_RISK.has(poolKind);

  const nearSupport = liveCtx?.near_support === true;
  const aboveVwap = liveCtx?.above_vwap === true;
  const notChasing = liveCtx ? !liveCtx.chasing_risk : false;
  const hasPullback = q.price !== null && q.high !== null ? q.price <= q.high * 0.988 : true;
  const pctInLowAbsorbBand = pct === null || (pct >= -3.5 && pct <= 3.2);
  const greenDivergence = pct !== null && pct >= -3.5 && pct <= 1.5 && nearSupport && aboveVwap;
  const redSupport = red && (holdsOpen || (q.price !== null && q.open !== null && q.price >= q.open * 0.992));
  const lowAbsorbShape = dailyReady && minuteReady && nearSupport && aboveVwap && notChasing && hasPullback && pctInLowAbsorbBand && !highOpenLowGo(q);

  const machineBuy = buyEv.pass_ratio >= 0.3 && buyEv.passed.length > 0;
  const strongAuction = strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0;
  const normalAuction = normalEv.pass_ratio >= 0.5 && normalEv.passed.length > 0;
  const liveFallback = lowAbsorbShape && (greenDivergence || redSupport);
  const ok = poolOk && poolStockOk && lowAbsorbShape && (machineBuy || strongAuction || normalAuction || liveFallback);
  const liveConfirm = poolOk && poolStockOk && lowAbsorbShape && redSupport && pct !== null && pct >= 0 && pct <= 2.5;
  const confirmable = liveConfirm && !greenDivergence;
  const reason = liveFallback
    ? `live low-absorb: support=${fmtNum(support)} vwap=${fmtNum(vwap)} pct=${fmtPct(pct)}`
    : "plan condition + live support/VWAP gate passed";
  const detail = [
    `pool_live=${poolOk ? "Y" : "N"}(${live?.pool?.source_label || "none"}/${poolRisk})`,
    `pool=${poolKind || "none"}`,
    `daily=${dailyReady ? "Y" : "N"}`,
    `minute=${minuteReady ? "Y" : "N"}`,
    `support=${nearSupport ? "Y" : "N"}@${fmtNum(support)}`,
    `vwap=${aboveVwap ? "Y" : "N"}@${fmtNum(vwap)}`,
    `green_low=${greenDivergence ? "Y" : "N"}`,
    `red_support=${redSupport ? "Y" : "N"}`,
    `chasing=${notChasing ? "N" : "Y"}`,
    `pullback=${hasPullback ? "Y" : "N"}`,
    `buy=${ratioText(buyEv)}`,
    `strong=${ratioText(strongEv)}`,
    `normal=${ratioText(normalEv)}`,
    `pct=${fmtPct(pct)}`,
    `gap=${fmtPct(gap)}`
  ].join(" ");
  return { ok, detail, reason, confirmable, liveConfirm };
}

function stockPoolKind(q: Quote, pool: PoolSnapshot | null): "limit_up" | "broken" | "limit_down" | "" {
  if (!pool) return "";
  const code = cleanCode(q.code);
  const match = (x: { code: string; name: string }) => (code && x.code === code) || namesMatch(q.name, x.name);
  if (pool.limit_down.some(match)) return "limit_down";
  if (pool.broken.some(match)) return "broken";
  if (pool.limit_up.some(match)) return "limit_up";
  return "";
}

function livePoolHealthOk(live: LiveSnapshot): boolean {
  const source = live.pool?.source_label || "";
  const item = live.health.find((x) => x.name.includes(source) || x.name.includes("live 情绪池"));
  return item ? item.ok : Boolean(live.pool?.realtime);
}

function cleanCode(code: string | null): string {
  const digits = String(code || "").replace(/\D/g, "");
  return digits ? digits.padStart(6, "0") : "";
}

function decision(code: string | null, st: StockPlan, action: Action, positionPct: number, reasons: string[], warnings: string[], manualChecks: string[], quote: Quote | null, trace: SignalStep[]): Decision {
  return {
    code,
    name: st.name,
    sector: st.sector,
    category: st.category,
    action,
    position_pct: positionPct,
    reasons,
    warnings,
    manual_checks: manualChecks,
    quote,
    trace
  };
}

function ratioText(ev: EvalResult): string {
  const total = ev.passed.length + ev.failed.length;
  if (!total) return ev.manual.length ? `manual=${ev.manual.length}` : "0/0";
  return `${ev.passed.length}/${total}`;
}

function fmtPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "-";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function fmtNum(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "-";
  return value.toFixed(2);
}
