import { buildSectorContext, evalConditions, type EvalResult, type SectorContext } from "./conditions";
import type { Action, Decision, LiveSnapshot, Plan, PoolSnapshot, PromotionStatus, Quote, SectorPlan, SetupType, SignalStep, StockLiveContext, StockPlan } from "./types";
import { highOpenLowGo, isNuke, isRed, namesMatch, quoteOpenGapPct } from "./util";

const ACTIONS = new Set<Action>(["BUY_SMALL", "BUY_CONFIRM", "HOLD", "REDUCE", "SELL", "WAIT", "NO_TRADE"]);
const LIVE_BUY_RISK = new Set(["limit_down", "limit_up", "broken"]);
const LIVE_OK_RISK = new Set(["hot", "warm", "neutral"]);

interface SetupRouteResult {
  action: Action;
  positionPct: number;
  reasons: string[];
  manualChecks: string[];
  setupStage: string;
  firstBlocker: string;
  nextManualCheck: string;
}

interface ObservePromotionResult {
  status: PromotionStatus;
  setupStage: string;
  firstBlocker: string;
  nextManualCheck: string;
  reason: string;
  reasons: string[];
  manualChecks: string[];
  traceStatus: SignalStep["status"];
  traceDetail: string;
}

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
    if (st.category === "observe") {
      return decision(
        st.code,
        st,
        "WAIT",
        0,
        ["missing quote, observe promotion blocked"],
        ["check code/name/alias/provider"],
        st.watch_points,
        null,
        trace,
        "OBSERVE_BLOCKED",
        "missing quote",
        st.watch_points.find((x) => x.trim()) || "人工检查代码/行情源",
        "blocked",
        "缺少行情，不能晋级候选；仍为观察标的"
      );
    }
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
    const promotion = evaluateObservePromotion(st, q, sector, ctx, globalRisk, globalReasons, phase, liveCtx, live);
    push("observe_promotion", promotion.traceStatus, promotion.traceDetail);
    return decision(
      q.code,
      st,
      "WAIT",
      0,
      promotion.reasons,
      warnings,
      promotion.manualChecks,
      q,
      trace,
      promotion.setupStage,
      promotion.firstBlocker,
      promotion.nextManualCheck,
      promotion.status,
      promotion.reason
    );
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

  const routed = routeSetup(st, q, phase, liveCtx, live, buyEv, strongEv, normalEv, confirmReasons);
  push("setup_route", "pass", `setup_type=${st.setup_type}`);
  push("setup_stage", routed.action.startsWith("BUY") ? "pass" : routed.action === "NO_TRADE" ? "block" : "wait", `${routed.setupStage}: ${routed.firstBlocker}`);
  if (routed.action.startsWith("BUY")) {
    push("phase", "pass", phase === "935" ? "935 small test only" : "intraday setup route allowed");
  } else if (phase === "925") {
    push("phase", "wait", "925 observe only");
  }
  return decision(q.code, st, routed.action, routed.positionPct, routed.reasons, warnings, [...manual, ...routed.manualChecks, ...st.watch_points], q, trace, routed.setupStage, routed.firstBlocker, routed.nextManualCheck);
}

function evaluateObservePromotion(
  st: StockPlan,
  q: Quote,
  sector: SectorPlan | null,
  ctx: SectorContext | null,
  globalRisk: boolean,
  globalReasons: string[],
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null
): ObservePromotionResult {
  const baseReason = st.no_trade_reason || "observe only, no direct trade";
  const promotionEv = evalConditions(st.promotion_conditions, q, ctx || {});
  const strongEv = evalConditions(st.auction_conditions.strong || [], q, ctx || {});
  const normalEv = evalConditions(st.auction_conditions.normal || [], q, ctx || {});
  const buyEv = evalConditions(st.intraday_confirm_conditions.buy || [], q, ctx || {});
  const [confirmed, confirmReasons, confirmManual] = sectorConfirmed(sector, ctx);
  const manualChecks = [
    ...promotionEv.manual,
    ...strongEv.manual,
    ...normalEv.manual,
    ...buyEv.manual,
    ...confirmManual,
    "人工确认：当前仍是 observe，不能直接买入；如需交易，必须另行改计划为 executable",
    ...st.watch_points
  ];
  const conditionSummary = `promotion=${ratioText(promotionEv)} strong=${ratioText(strongEv)} normal=${ratioText(normalEv)} buy=${ratioText(buyEv)}`;
  const block = (firstBlocker: string, reasons: string[], extraManual: string[] = []): ObservePromotionResult => ({
    status: "blocked",
    setupStage: "OBSERVE_BLOCKED",
    firstBlocker,
    nextManualCheck: [...extraManual, ...manualChecks].find((x) => x.trim()) || "人工复核观察阻断",
    reason: `观察晋级阻断：${firstBlocker}`,
    reasons: ["observe promotion blocked, no direct trade", baseReason, ...reasons],
    manualChecks: [...extraManual, ...manualChecks],
    traceStatus: "block",
    traceDetail: firstBlocker
  });
  const watch = (firstBlocker: string, reasons: string[], extraManual: string[] = []): ObservePromotionResult => ({
    status: "watch",
    setupStage: "OBSERVE_WATCH",
    firstBlocker,
    nextManualCheck: [...extraManual, ...manualChecks].find((x) => x.trim()) || "继续观察晋级条件",
    reason: `继续观察：${firstBlocker}`,
    reasons: ["observe promotion not ready, no direct trade", baseReason, ...reasons],
    manualChecks: [...extraManual, ...manualChecks],
    traceStatus: "wait",
    traceDetail: firstBlocker
  });

  if (globalRisk) return block(globalReasons.join(" | ") || "global risk", globalReasons);

  const [failed, failReasons] = sectorFailed(sector, ctx);
  if (failed) return block(failReasons.join(" | ") || "sector risk", failReasons);

  if (phase === "925") {
    return watch("9:25 只观察，不能晋级候选", ["925 observe only, wait for 9:30-9:35 liquidity"], ["等 9:30-9:35 成交和承接"]);
  }

  if (isNuke(q)) return block("stock nuked", ["stock nuked"]);
  if (highOpenLowGo(q)) return block("high-open-low-go risk", ["high-open-low-go risk, observe promotion blocked"]);

  if (!confirmed) {
    return watch("sector confirmation not enough", ["sector not confirmed, keep observing", ...confirmReasons], ["等板块前排/中军确认"]);
  }

  const pct = q.pct_chg ?? null;
  const aboveOpen = q.price !== null && q.open !== null && q.price >= q.open * 0.998;
  const red = isRed(q);
  const aboveVwap = liveCtx?.above_vwap === true;
  const notTooWeak = pct === null || pct >= -1.8;
  const promotionHit = promotionEv.pass_ratio >= 0.5 && promotionEv.passed.length > 0;
  const routeHint = buyEv.pass_ratio >= 0.3 && buyEv.passed.length > 0 || strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0 || normalEv.pass_ratio >= 0.5 && normalEv.passed.length > 0;
  const liveHint = red && (aboveVwap || aboveOpen);
  const detail = `${conditionSummary} confirmed=Y red=${red ? "Y" : "N"} above_open=${aboveOpen ? "Y" : "N"} above_vwap=${aboveVwap ? "Y" : "N"} not_weak=${notTooWeak ? "Y" : "N"} pct=${fmtPct(pct)}`;

  if (!notTooWeak) return watch(`too weak for promotion: ${detail}`, ["observe stock still weak", detail], ["等重新翻红或站回开盘价/VWAP"]);
  if (!(promotionHit || routeHint || liveHint)) {
    return watch(`promotion condition not ready: ${detail}`, ["observe promotion conditions not ready", detail], ["等晋级条件/分时承接同时出现"]);
  }

  const passed = [...confirmReasons, ...promotionEv.passed, ...buyEv.passed, ...strongEv.passed, ...normalEv.passed];
  return {
    status: "candidate",
    setupStage: "PROMOTE_CANDIDATE",
    firstBlocker: "仅人工复核，仍 WAIT/0",
    nextManualCheck: manualChecks.find((x) => x.trim()) || "人工确认是否需要未来改为 executable",
    reason: `可晋级观察：${detail}`,
    reasons: ["observe promotion candidate, manual review only", baseReason, ...passed, detail],
    manualChecks,
    traceStatus: "pass",
    traceDetail: detail
  };
}

function routeSetup(
  st: StockPlan,
  q: Quote,
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null,
  buyEv: EvalResult,
  strongEv: EvalResult,
  normalEv: EvalResult,
  confirmReasons: string[]
): SetupRouteResult {
  if (phase === "925") {
    return setupResult("WAIT", 0, "925_WAIT", "9:25 只观察，不给买点", ["925 observe only, wait for 9:30-9:35 liquidity", ...confirmReasons, ...strongEv.passed], ["等 9:30-9:35 成交和承接"]);
  }

  switch (st.setup_type) {
    case "weak_to_strong":
      return routeWeakToStrong(st, q, phase, liveCtx, live, buyEv, strongEv, normalEv, confirmReasons);
    case "trend_pullback":
      return routeTrendPullback(st, q, phase, liveCtx, live, buyEv, strongEv, normalEv, confirmReasons);
    case "front_switch_board":
    case "reboard":
    case "momentum_confirm":
      return routeConfirmationSetup(st.setup_type, st, q, phase, liveCtx, live, buyEv, strongEv, normalEv, confirmReasons);
    case "low_absorb":
      return routeLowAbsorb(st, q, phase, liveCtx, live, buyEv, strongEv, normalEv, confirmReasons);
    case "unknown":
    default:
      return setupResult("WAIT", 0, "UNKNOWN_SETUP", "未知 setup_type，不自动给买点", ["unknown setup_type, manual confirmation required"], ["人工确认设置类型"]);
  }
}

function routeLowAbsorb(
  st: StockPlan,
  q: Quote,
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null,
  buyEv: EvalResult,
  strongEv: EvalResult,
  normalEv: EvalResult,
  confirmReasons: string[]
): SetupRouteResult {
  const pressure = buyPressure(q, buyEv, strongEv, normalEv, liveCtx, live);
  if (!pressure.ok) {
    return setupResult("WAIT", 0, "WAIT_LOW", pressure.detail, ["buy point not ready", pressure.detail], ["等支撑/VWAP/承接同时出现"]);
  }

  const configured = st.action_if.intraday_confirmed || st.action_if.sector_confirmed || "BUY_SMALL";
  let action: Action = ACTIONS.has(configured) ? configured : "BUY_SMALL";
  const richConfirm = pressure.confirmable && ((buyEv.pass_ratio >= 0.5 && buyEv.passed.length > 0) || (strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0) || pressure.liveConfirm);
  const phaseCap = phase === "935" ? 5 : 10;
  let pos = Math.min(st.max_position_pct, phaseCap);

  if (action === "BUY_CONFIRM" && phase === "intraday" && richConfirm) {
    pos = Math.min(st.max_position_pct, 15);
  } else if (action.startsWith("BUY")) {
    action = "BUY_SMALL";
  }
  return setupResult(action, pos, action === "BUY_CONFIRM" ? "CONFIRM" : "BUY_TEST", pressure.reason, ["sector confirmed + live low-absorb gate passed", ...confirmReasons, ...buyEv.passed, ...strongEv.passed, pressure.reason], ["确认不追高，破 VWAP/支撑即撤"]);
}

function routeWeakToStrong(
  st: StockPlan,
  q: Quote,
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null,
  buyEv: EvalResult,
  strongEv: EvalResult,
  normalEv: EvalResult,
  confirmReasons: string[]
): SetupRouteResult {
  const gate = liveBuyGate(q, live);
  const pct = q.pct_chg ?? null;
  const gap = quoteOpenGapPct(q);
  const aboveOpen = q.price !== null && q.open !== null && q.price >= q.open * 0.998;
  const recovered = (pct !== null && pct >= 0) || aboveOpen;
  const notTooWeak = pct === null || pct >= -1.8;
  const machineBuy = buyEv.pass_ratio >= 0.3 && buyEv.passed.length > 0;
  const auctionOk = strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0 || normalEv.pass_ratio >= 0.5 && normalEv.passed.length > 0;
  const liveSupport = Boolean(liveCtx && (liveCtx.above_vwap || liveCtx.minute_bias_pct !== null && liveCtx.minute_bias_pct >= -0.6));
  const ok = gate.ok && notTooWeak && (recovered || machineBuy || auctionOk || liveSupport);
  const detail = `pool=${gate.detail} recovered=${recovered ? "Y" : "N"} above_open=${aboveOpen ? "Y" : "N"} not_weak=${notTooWeak ? "Y" : "N"} buy=${ratioText(buyEv)} strong=${ratioText(strongEv)} normal=${ratioText(normalEv)} pct=${fmtPct(pct)} gap=${fmtPct(gap)}`;

  if (!ok) return setupResult("WAIT", 0, "WAIT_TURN", detail, ["weak-to-strong confirmation not ready", detail], ["等翻红/站回开盘价/站上 VWAP"]);

  const richConfirm = phase === "intraday" && recovered && (machineBuy || auctionOk) && pct !== null && pct >= 0.5;
  const action: Action = richConfirm ? "BUY_CONFIRM" : "BUY_SMALL";
  const cap = phase === "935" ? 5 : richConfirm ? 12 : 8;
  return setupResult(action, Math.min(st.max_position_pct, cap), richConfirm ? "CONFIRM" : "BUY_TEST", "weak-to-strong route confirmed", ["sector confirmed + weak-to-strong route passed", ...confirmReasons, ...buyEv.passed, ...strongEv.passed], ["确认回落不破开盘价/VWAP"]);
}

function routeTrendPullback(
  st: StockPlan,
  q: Quote,
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null,
  buyEv: EvalResult,
  strongEv: EvalResult,
  normalEv: EvalResult,
  confirmReasons: string[]
): SetupRouteResult {
  const price = q.price;
  if (price !== null && st.invalid_price !== null && price <= st.invalid_price) {
    return setupResult("NO_TRADE", 0, "INVALID", `price=${fmtNum(price)} <= invalid=${fmtNum(st.invalid_price)}`, ["trend pullback invalid price broken"], ["不买，等待重新站回失效价"]);
  }

  const gate = liveBuyGate(q, live);
  const low = st.entry_zone_low !== null && st.entry_zone_high !== null ? Math.min(st.entry_zone_low, st.entry_zone_high) : null;
  const high = st.entry_zone_low !== null && st.entry_zone_high !== null ? Math.max(st.entry_zone_low, st.entry_zone_high) : null;
  const hasZone = low !== null && high !== null;
  const insideZone = price !== null && low !== null && high !== null && price >= low && price <= high;
  const nearZone = price !== null && low !== null && high !== null && price >= low * 0.985 && price <= high * 1.015;
  const supportOk = Boolean(liveCtx && (liveCtx.near_support || liveCtx.above_vwap));
  const machineBuy = buyEv.pass_ratio >= 0.3 && buyEv.passed.length > 0 || strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0 || normalEv.pass_ratio >= 0.5 && normalEv.passed.length > 0;
  const ok = gate.ok && (hasZone ? insideZone : supportOk) && (machineBuy || supportOk || insideZone);
  const detail = hasZone
    ? `zone=${fmtNum(low)}-${fmtNum(high)} price=${fmtNum(price)} inside=${insideZone ? "Y" : "N"} near=${nearZone ? "Y" : "N"} pool=${gate.detail}`
    : `missing entry_zone support=${supportOk ? "Y" : "N"} buy=${ratioText(buyEv)} pool=${gate.detail}`;

  if (!ok) {
    const stage = hasZone && nearZone ? "WAIT_CONFIRM" : "WAIT_ENTRY";
    const blocker = hasZone ? detail : "缺少计划入场区，必须人工确认趋势回踩";
    return setupResult("WAIT", 0, stage, blocker, ["trend pullback entry not ready", detail], [hasZone ? "等进入区间并站稳" : "补充入场区或确认支撑/VWAP"]);
  }

  const richConfirm = phase === "intraday" && machineBuy && (insideZone || supportOk);
  const action: Action = richConfirm ? "BUY_CONFIRM" : "BUY_SMALL";
  const cap = phase === "935" ? 5 : richConfirm ? 12 : 8;
  return setupResult(action, Math.min(st.max_position_pct, cap), insideZone ? "ENTER_ZONE" : "SUPPORT_CONFIRM", detail, ["sector confirmed + trend pullback route passed", ...confirmReasons, ...buyEv.passed, ...strongEv.passed], ["破入场区/失效价撤，不追区间上沿外"]);
}

function routeConfirmationSetup(
  setupType: SetupType,
  st: StockPlan,
  q: Quote,
  phase: string,
  liveCtx: StockLiveContext | null,
  live: LiveSnapshot | null,
  buyEv: EvalResult,
  strongEv: EvalResult,
  normalEv: EvalResult,
  confirmReasons: string[]
): SetupRouteResult {
  const gate = liveBuyGate(q, live);
  const pct = q.pct_chg ?? null;
  const poolKind = stockPoolKind(q, live?.pool || null);
  const red = isRed(q);
  const machineBuy = buyEv.pass_ratio >= 0.3 && buyEv.passed.length > 0;
  const auctionOk = strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0 || normalEv.pass_ratio >= 0.5 && normalEv.passed.length > 0;
  const aboveVwap = liveCtx?.above_vwap === true;
  const tooHot = pct !== null && pct > 6.8 && poolKind !== "limit_up";
  const boardConfirm = poolKind === "limit_up" || red && aboveVwap || machineBuy || auctionOk;
  const ok = gate.ok && boardConfirm && !tooHot;
  const detail = `setup=${setupType} pool=${gate.detail} pool_kind=${poolKind || "none"} board_confirm=${boardConfirm ? "Y" : "N"} above_vwap=${aboveVwap ? "Y" : "N"} too_hot=${tooHot ? "Y" : "N"} pct=${fmtPct(pct)}`;

  if (!ok) {
    return setupResult("WAIT", 0, tooHot ? "NO_CHASE" : "WAIT_CONFIRM", detail, [`${setupType} confirmation not ready`, detail], ["等板块/分时确认，不追高"]);
  }

  const richConfirm = phase === "intraday" && (poolKind === "limit_up" || machineBuy && red && aboveVwap);
  const action: Action = richConfirm ? "BUY_CONFIRM" : "BUY_SMALL";
  const cap = phase === "935" ? 3 : richConfirm ? 8 : 5;
  return setupResult(action, Math.min(st.max_position_pct, cap), richConfirm ? "CONFIRM" : "BUY_TEST", detail, [`sector confirmed + ${setupType} route passed`, ...confirmReasons, ...buyEv.passed, ...strongEv.passed], ["确认封板/回封/承接，炸板扩散则撤"]);
}

function setupResult(action: Action, positionPct: number, setupStage: string, firstBlocker: string, reasons: string[], manualChecks: string[]): SetupRouteResult {
  return {
    action,
    positionPct,
    reasons,
    manualChecks,
    setupStage,
    firstBlocker,
    nextManualCheck: manualChecks.find((x) => x.trim()) || "-"
  };
}

function liveBuyGate(q: Quote, live: LiveSnapshot | null): { ok: boolean; detail: string } {
  const poolKind = stockPoolKind(q, live?.pool || null);
  const poolRisk = live?.pool?.risk_level || "unknown";
  const poolHealthy = Boolean(live?.pool && live.pool.realtime && livePoolHealthOk(live));
  const poolOk = poolHealthy && LIVE_OK_RISK.has(poolRisk);
  const poolStockOk = !LIVE_BUY_RISK.has(poolKind);
  return {
    ok: poolOk && poolStockOk,
    detail: `${poolOk ? "Y" : "N"}(${live?.pool?.source_label || "none"}/${poolRisk}) stock=${poolKind || "none"}`
  };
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

function decision(
  code: string | null,
  st: StockPlan,
  action: Action,
  positionPct: number,
  reasons: string[],
  warnings: string[],
  manualChecks: string[],
  quote: Quote | null,
  trace: SignalStep[],
  setupStage = "",
  firstBlocker = "",
  nextManualCheck = "",
  promotionStatus: PromotionStatus = "none",
  promotionReason = ""
): Decision {
  const firstTrace = trace.find((x) => x.status === "block") || trace.find((x) => x.status === "wait") || trace.find((x) => x.status === "manual");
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
    trace,
    setup_type: st.setup_type,
    setup_stage: setupStage || firstTrace?.label || "-",
    first_blocker: firstBlocker || firstTrace?.detail || reasons[0] || "-",
    next_manual_check: nextManualCheck || manualChecks.find((x) => x.trim()) || st.watch_points.find((x) => x.trim()) || "-",
    promotion_status: promotionStatus,
    promotion_reason: promotionReason || "-"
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
