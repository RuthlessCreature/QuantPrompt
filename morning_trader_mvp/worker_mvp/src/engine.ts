import { buildSectorContext, evalConditions, type EvalResult, type SectorContext } from "./conditions";
import type { Action, Decision, Plan, Quote, SectorPlan, SignalStep, StockPlan } from "./types";
import { highOpenLowGo, isNuke, isRed, namesMatch, quoteOpenGapPct } from "./util";

const ACTIONS = new Set<Action>(["BUY_SMALL", "BUY_CONFIRM", "HOLD", "REDUCE", "SELL", "WAIT", "NO_TRADE"]);

export function runRuleEngine(plan: Plan, quotesByName: Record<string, Quote>, phase: string): Decision[] {
  const sectorByName = Object.fromEntries(plan.sectors.map((s) => [s.name, s]));
  const sectorCtx: Record<string, SectorContext> = Object.fromEntries(plan.sectors.map((s) => [s.name, buildSectorContext(s, quotesByName)]));
  const [globalRisk, globalReasons] = globalRiskCheck(plan, quotesByName);
  return plan.stocks.map((st) => decideStock(st, quotesByName[st.name] || null, sectorByName[st.sector] || null, sectorCtx[st.sector] || null, globalRisk, globalReasons, phase));
}

function globalRiskCheck(plan: Plan, quotesByName: Record<string, Quote>): [boolean, string[]] {
  const reasons: string[] = [];
  for (const st of plan.stocks) {
    const q = quotesByName[st.name];
    const text = `${st.role} ${st.setup} ${st.category} ${st.name}`;
    if (q && isNuke(q) && ["高标", "风险", "情绪", "龙头", "最高标"].some((k) => text.includes(k))) {
      reasons.push(`风险锚 ${st.name} 疑似核按钮/大幅低开：pct=${fmtPct(q.pct_chg)}, gap=${fmtPct(quoteOpenGapPct(q))}`);
    }
  }

  const riskLevel = String(plan.market.risk_level || "").toLowerCase();
  const emotion = typeof plan.market.emotion_score === "number" ? plan.market.emotion_score : null;
  if (emotion !== null && emotion < 35) reasons.push(`情绪分过低：${emotion}`);
  if (["high", "very_high", "extreme"].includes(riskLevel)) reasons.push(`市场风险级别过高：${riskLevel}`);
  return [reasons.length > 0, reasons];
}

function sectorFailed(sector: SectorPlan | null, ctx: SectorContext | null): [boolean, string[]] {
  if (!sector || !ctx) return [false, []];
  const reasons: string[] = [];
  if (ctx.medium_green_break_count >= 1) reasons.push(`板块中军绿盘破位风险：${sector.name}`);
  if (ctx.front_nuke_count >= 1) reasons.push(`板块前排出现核按钮：${sector.name}`);
  if (sector.trade_permission === "no_trade") reasons.push(`板块交易权限为 no_trade：${sector.name}`);
  if (["avoid", "weak"].includes(String(sector.status).toLowerCase())) reasons.push(`板块状态为规避/弱：${sector.status}`);
  return [reasons.length > 0, reasons];
}

function sectorConfirmed(sector: SectorPlan | null, ctx: SectorContext | null): [boolean, string[], string[]] {
  if (!sector || !ctx) return [false, [], ["缺少板块配置"]];
  const reasons: string[] = [];
  const manual: string[] = [];
  if (ctx.front_red_count >= 2) reasons.push(`前排红盘数量 >= 2：${ctx.front_red_count}`);
  if (ctx.medium_red_count >= 1) reasons.push(`中军红盘数量 >= 1：${ctx.medium_red_count}`);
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
  phase: string
): Decision {
  const warnings: string[] = [];
  const trace: SignalStep[] = [];
  let manual: string[] = [];
  const push = (label: string, status: SignalStep["status"], detail: string) => trace.push({ label, status, detail });

  if (!q) {
    push("行情", "block", "未获取到行情，禁止给买入信号");
    return decision(st.code, st, "NO_TRADE", 0, ["未获取到行情，禁止给买入信号"], ["检查 code 是否为空、名称是否与行情源一致、或数据源是否断连"], st.watch_points, null, trace);
  }

  if (q.name && !namesMatch(st.name, q.name)) warnings.push(`行情名称与计划名称不一致：计划=${st.name}，行情=${q.name}，代码=${q.code}`);
  push("行情", "pass", `pct=${fmtPct(q.pct_chg)} gap=${fmtPct(quoteOpenGapPct(q))} price=${fmtNum(q.price)} open=${fmtNum(q.open)}`);

  if (st.category === "forbidden") {
    push("分类", "block", "forbidden 分类，禁止交易");
    return decision(q.code, st, "NO_TRADE", 0, [st.no_trade_reason || "forbidden 分类，禁止交易"], warnings, st.watch_points, q, trace);
  }
  if (st.category === "benchmark") {
    push("分类", "wait", "benchmark 只用于判断板块/情绪，不直接交易");
    return decision(q.code, st, "WAIT", 0, ["benchmark 只用于判断板块/情绪，不直接交易"], warnings, st.watch_points, q, trace);
  }
  if (st.category === "observe") {
    push("分类", "wait", "observe 分类，只观察不交易");
    return decision(q.code, st, "WAIT", 0, [st.no_trade_reason || "observe 分类，只观察不交易"], warnings, st.watch_points, q, trace);
  }
  if (st.category !== "executable") {
    push("分类", "block", `未知 category=${st.category}`);
    return decision(q.code, st, "NO_TRADE", 0, [`未知 category=${st.category}`], warnings, st.watch_points, q, trace);
  }
  push("分类", "pass", "executable 可交易池");

  if (globalRisk) {
    push("全局风控", "block", globalReasons.join("；") || "全局风控触发");
    return decision(q.code, st, "NO_TRADE", 0, ["全局风控触发", ...globalReasons], warnings, st.watch_points, q, trace);
  }
  push("全局风控", "pass", "未触发全局禁买");

  const [failed, failReasons] = sectorFailed(sector, ctx);
  if (failed) {
    push("板块风险", "block", failReasons.join("；"));
    return decision(q.code, st, "NO_TRADE", 0, ["板块失败/风险触发", ...failReasons], warnings, st.watch_points, q, trace);
  }
  push("板块风险", "pass", "未触发板块禁买");

  const weakEv = evalConditions(st.auction_conditions.weak || [], q, ctx || {});
  if (weakEv.pass_ratio >= 0.5 && weakEv.passed.length) {
    push("个股弱条件", "block", `${ratioText(weakEv)}：${weakEv.passed.join("；")}`);
    return decision(q.code, st, "NO_TRADE", 0, ["个股弱条件触发", ...weakEv.passed], warnings, [...weakEv.manual, ...st.watch_points], q, trace);
  }
  push("个股弱条件", weakEv.manual.length ? "manual" : "pass", weakEv.passed.length || weakEv.failed.length ? ratioText(weakEv) : "无机器可判弱条件");

  if (isNuke(q)) {
    push("核按钮", "block", "个股疑似核按钮/大幅低开");
    return decision(q.code, st, "NO_TRADE", 0, ["个股疑似核按钮/大幅低开"], warnings, st.watch_points, q, trace);
  }
  push("核按钮", "pass", "未触发核按钮");

  if (highOpenLowGo(q)) {
    push("高开低走", "block", "高开后明显走弱，禁止追买");
    return decision(q.code, st, "NO_TRADE", 0, ["高开低走风险，禁止追买"], warnings, st.watch_points, q, trace);
  }
  push("高开低走", "pass", "未触发高开低走禁买");

  const [confirmed, confirmReasons, confirmManual] = sectorConfirmed(sector, ctx);
  manual = [...manual, ...confirmManual];
  push("板块确认", confirmed ? "pass" : "wait", confirmed ? confirmReasons.join("；") || "板块通过确认" : "前排/中军红盘确认不足");

  const strongEv = evalConditions(st.auction_conditions.strong || [], q, ctx || {});
  const normalEv = evalConditions(st.auction_conditions.normal || [], q, ctx || {});
  const buyEv = evalConditions(st.intraday_confirm_conditions.buy || [], q, ctx || {});
  const reduceEv = evalConditions(st.intraday_confirm_conditions.reduce || [], q, ctx || {});
  const sellEv = evalConditions(st.intraday_confirm_conditions.sell || [], q, ctx || {});
  manual.push(...strongEv.manual, ...normalEv.manual, ...buyEv.manual, ...reduceEv.manual, ...sellEv.manual);

  if (sellEv.pass_ratio >= 0.5 && sellEv.passed.length) {
    push("卖出优先", "block", `${ratioText(sellEv)}：${sellEv.passed.join("；")}`);
    return decision(q.code, st, "SELL", 0, ["清仓条件触发", ...sellEv.passed], warnings, manual, q, trace);
  }
  push("卖出优先", "pass", "未触发清仓条件");

  if (reduceEv.pass_ratio >= 0.5 && reduceEv.passed.length) {
    push("减仓优先", "block", `${ratioText(reduceEv)}：${reduceEv.passed.join("；")}`);
    return decision(q.code, st, "REDUCE", Math.max(0, st.max_position_pct / 2), ["减仓条件触发", ...reduceEv.passed], warnings, manual, q, trace);
  }
  push("减仓优先", "pass", "未触发减仓条件");

  if (!confirmed) {
    return decision(q.code, st, "WAIT", 0, ["板块未确认，等待", ...confirmReasons], warnings, [...manual, ...st.watch_points], q, trace);
  }

  const pressure = buyPressure(q, buyEv, strongEv, normalEv);
  push("买入压力", pressure.ok ? "pass" : "wait", pressure.detail);

  if (phase === "925") {
    push("阶段", "wait", "925 只观察，不直接买入");
    return decision(q.code, st, "WAIT", 0, ["竞价不弱也不在 9:25 直接追买，等待 9:30-9:35 承接", ...confirmReasons, ...strongEv.passed], warnings, [...manual, ...st.watch_points], q, trace);
  }

  if (pressure.ok) {
    const configured = st.action_if.intraday_confirmed || st.action_if.sector_confirmed || "BUY_SMALL";
    let action: Action = ACTIONS.has(configured) ? configured : "BUY_SMALL";
    let pos = 0;
    const richConfirm = (buyEv.pass_ratio >= 0.5 && buyEv.passed.length > 0) || (strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0);
    const phaseCap = phase === "935" ? 5 : 10;

    if (action === "BUY_CONFIRM" && phase === "intraday" && richConfirm) {
      pos = Math.min(st.max_position_pct, 15);
    } else if (action.startsWith("BUY")) {
      action = "BUY_SMALL";
      pos = Math.min(st.max_position_pct, phaseCap);
    }
    push("阶段", "pass", phase === "935" ? `935 只允许小仓试错，cap=${phaseCap}%` : `intraday 允许确认/小仓，cap=${phaseCap}%`);
    return decision(q.code, st, action, pos, ["板块确认 + 个股红盘/承接压力满足", ...confirmReasons, ...buyEv.passed, ...strongEv.passed, pressure.reason], warnings, [...manual, ...st.watch_points], q, trace);
  }

  return decision(q.code, st, "WAIT", 0, ["未触发买点，继续等待", pressure.detail], warnings, [...manual, ...st.watch_points], q, trace);
}

function buyPressure(q: Quote, buyEv: EvalResult, strongEv: EvalResult, normalEv: EvalResult): { ok: boolean; detail: string; reason: string } {
  const pct = q.pct_chg ?? null;
  const gap = quoteOpenGapPct(q);
  const holdsOpen = q.price !== null && q.open !== null && q.price >= q.open;
  const red = isRed(q);
  const machineBuy = buyEv.pass_ratio >= 0.3 && buyEv.passed.length > 0;
  const strongAuction = strongEv.pass_ratio >= 0.5 && strongEv.passed.length > 0;
  const normalAuction = normalEv.pass_ratio >= 0.5 && normalEv.passed.length > 0;
  const quoteFallback = red && (holdsOpen || (pct !== null && pct >= 1.0) || (gap !== null && gap >= 0 && pct !== null && pct >= 0.5));
  const ok = red && (machineBuy || strongAuction || normalAuction || quoteFallback);
  const reason = quoteFallback ? "行情兜底：红盘且承接不弱" : "条件命中：买入/强竞价/正常竞价";
  const detail = `red=${red ? "Y" : "N"} holds_open=${holdsOpen ? "Y" : "N"} buy=${ratioText(buyEv)} strong=${ratioText(strongEv)} normal=${ratioText(normalEv)} pct=${fmtPct(pct)} gap=${fmtPct(gap)}`;
  return { ok, detail, reason };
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
