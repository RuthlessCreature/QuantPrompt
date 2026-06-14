import { loadEastMoneyPools, loadSinaMinuteBars, loadTencentDailyBars, loadXgbPools, cleanCode, type Loaded } from "./providers";
import type { DailyBar, DataHealthItem, LiveOpportunity, LiveSnapshot, MinuteBar, Plan, PoolSnapshot, Quote, StockLiveContext, StockPlan } from "./types";
import { highOpenLowGo, namesMatch, quoteOpenGapPct } from "./util";

export async function buildLiveSnapshot(plan: Plan, quotesByName: Record<string, Quote>, aliases: Record<string, string>, date: string): Promise<LiveSnapshot> {
  const [poolLoaded, xgbLoaded, dailyLoaded, minuteLoaded] = await Promise.all([
    loadEastMoneyPools(date),
    loadXgbPools(date),
    loadTencentDailyBars(plan.stocks, aliases),
    loadSinaMinuteBars(plan.stocks.filter((x) => x.category === "executable" || x.category === "observe"), aliases)
  ]);
  const pool = poolLoaded.value;
  const fallbackPool = xgbLoaded.value;
  const contexts: Record<string, StockLiveContext> = {};
  for (const st of plan.stocks) {
    contexts[st.name] = buildStockContext(st, quotesByName[st.name] || null, dailyLoaded.value[st.name] || [], minuteLoaded.value[st.name] || []);
  }
  const planOpportunities = buildPlanOpportunities(plan, contexts, pool);
  const radarOpportunities = buildRadarOpportunities(plan, quotesByName, pool);
  return {
    generated_at: new Date().toLocaleString("zh-CN", { hour12: false }),
    pool,
    fallback_pool: fallbackPool,
    health: [
      healthItem("腾讯 quote", Object.keys(quotesByName).length > 0, 0, 2000, `${Object.keys(quotesByName).length}/${plan.stocks.length} stocks`),
      loadedHealth("东财 live 情绪池", poolLoaded, pool ? `${pool.limit_up_count}涨停 ${pool.broken_count}炸板 ${pool.limit_down_count}跌停` : "empty"),
      loadedHealth("XGB fallback", xgbLoaded, fallbackPool ? `${fallbackPool.limit_up_count}涨停 ${fallbackPool.broken_count}炸板 ${fallbackPool.limit_down_count}跌停` : "empty"),
      loadedHealth("腾讯日K", dailyLoaded, `${Object.keys(dailyLoaded.value).length} stocks`),
      loadedHealth("新浪分钟线", minuteLoaded, `${Object.keys(minuteLoaded.value).length} stocks`)
    ],
    stock_context: contexts,
    plan_opportunities: planOpportunities,
    radar_opportunities: radarOpportunities,
    opportunities: [...planOpportunities, ...radarOpportunities].sort((a, b) => b.score - a.score).slice(0, 12)
  };
}

function buildStockContext(st: StockPlan, quote: Quote | null, daily: DailyBar[], minute: MinuteBar[]): StockLiveContext {
  const support = supportPrice(quote, daily);
  const vwap = minuteVwap(minute);
  const price = quote?.price ?? lastMinuteClose(minute);
  const minuteBias = price !== null && vwap !== null && vwap > 0 ? (price / vwap - 1) * 100 : null;
  return {
    name: st.name,
    code: quote?.code || st.code,
    quote,
    daily,
    minute,
    support_price: support,
    vwap,
    minute_bias_pct: minuteBias,
    near_support: price !== null && support !== null && price >= support * 0.985 && price <= support * 1.025,
    above_vwap: price !== null && vwap !== null && price >= vwap * 0.995,
    chasing_risk: chasingRisk(quote, support)
  };
}

function buildPlanOpportunities(plan: Plan, contexts: Record<string, StockLiveContext>, pool: PoolSnapshot | null): LiveOpportunity[] {
  const out: LiveOpportunity[] = [];
  for (const st of plan.stocks) {
    if (st.category !== "executable" && st.category !== "observe") continue;
    const ctx = contexts[st.name];
    if (!ctx) continue;
    out.push(planOpportunity(st, ctx, pool));
  }
  return out
    .filter((x) => x.score >= 35 || x.stage === "BUY_TEST" || x.stage === "CONFIRM")
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

function planOpportunity(st: StockPlan, ctx: StockLiveContext, pool: PoolSnapshot | null): LiveOpportunity {
  const q = ctx.quote;
  const price = q?.price ?? null;
  const poolHit = poolStockKind(st, q, pool);
  const marketOk = !pool || pool.risk_level === "hot" || pool.risk_level === "warm" || pool.risk_level === "neutral";
  const pct = q?.pct_chg ?? null;
  let score = st.category === "executable" ? 24 : 10;
  const reasons: string[] = [];

  if (marketOk) {
    score += 12;
    reasons.push(pool ? `情绪${pool.emotion_score}/${pool.risk_level}` : "情绪未知");
  } else {
    score -= 25;
    reasons.push(`情绪闸门偏弱：${pool.risk_level}`);
  }
  if (poolHit === "limit_down") {
    score -= 60;
    reasons.push("已进入跌停池，禁止低吸");
  } else if (poolHit === "broken") {
    score -= 8;
    reasons.push("炸板池，只能等二次承接");
  } else if (poolHit === "limit_up") {
    score -= 18;
    reasons.push("已在涨停池，不追板");
  }

  if (ctx.near_support) {
    score += 22;
    reasons.push(`靠近支撑 ${fmt(ctx.support_price)}`);
  } else {
    reasons.push(`未到支撑 ${fmt(ctx.support_price)}`);
  }
  if (ctx.above_vwap) {
    score += 16;
    reasons.push(`分时不弱 VWAP ${fmt(ctx.vwap)}`);
  } else {
    score -= 8;
    reasons.push(`未站稳 VWAP ${fmt(ctx.vwap)}`);
  }
  if (!ctx.chasing_risk) {
    score += 12;
    reasons.push("非追高形态");
  } else {
    score -= 22;
    reasons.push("远离低吸区，禁止追高");
  }
  if (pct !== null && pct >= -4 && pct <= 3) score += 10;
  if (q && highOpenLowGo(q)) {
    score -= 25;
    reasons.push("高开低走风险");
  }

  const stage = stageFromScore(score, ctx, marketOk, poolHit);
  return {
    name: st.name,
    code: q?.code || st.code,
    sector: st.sector,
    source: "plan",
    stage,
    score: Math.round(clamp(score, 0, 100)),
    price,
    pct_chg: pct,
    zone: zoneText(ctx.support_price),
    trigger: triggerText(stage, ctx),
    invalid: invalidText(ctx.support_price),
    reasons,
    quote: q
  };
}

function buildRadarOpportunities(plan: Plan, quotesByName: Record<string, Quote>, pool: PoolSnapshot | null): LiveOpportunity[] {
  if (!pool) return [];
  const planSectorNames = new Set(plan.sectors.map((x) => normalize(x.name)).filter(Boolean));
  const planStockCodes = new Set(plan.stocks.map((x) => cleanCode(x.code || "")).filter(Boolean));
  return pool.broken
    .filter((x) => !planStockCodes.has(x.code))
    .filter((x) => x.plates.some((p) => planSectorNames.has(normalize(p))) || x.limit_up_days >= 2 || (x.pct_chg !== null && x.pct_chg >= 5))
    .slice(0, 6)
    .map((x) => {
      const sector = x.plates[0] || "live";
      const score = clamp(42 + Math.min(x.limit_up_days * 5, 18) - Math.min(x.break_limit_up_times * 1.5, 20), 0, 75);
      return {
        name: x.name,
        code: x.code,
        sector,
        source: "eastmoney" as const,
        stage: "WAIT_LOW" as const,
        score: Math.round(score),
        price: x.price,
        pct_chg: x.pct_chg,
        zone: "等回踩均价/分时支撑",
        trigger: "东财炸板池发现，只观察，不直接买",
        invalid: "二次炸板放量或题材炸板扩散",
        reasons: [`炸板${x.break_limit_up_times}次`, x.board_label && x.board_label !== "-" ? x.board_label : `连板${x.limit_up_days}天`, x.reason].filter(Boolean),
        quote: quotesByName[x.name] || null
      };
    });
}

function stageFromScore(score: number, ctx: StockLiveContext, marketOk: boolean, poolHit: string): LiveOpportunity["stage"] {
  if (!marketOk || poolHit === "limit_down" || ctx.chasing_risk) return "NO_TOUCH";
  if (score >= 78 && ctx.near_support && ctx.above_vwap) return "BUY_TEST";
  if (score >= 68 && ctx.near_support && ctx.above_vwap) return "CONFIRM";
  if (ctx.near_support) return "ENTER_ZONE";
  return "WAIT_LOW";
}

function triggerText(stage: LiveOpportunity["stage"], ctx: StockLiveContext): string {
  if (stage === "BUY_TEST") return "低吸区 + 分时承接，允许小仓试错";
  if (stage === "CONFIRM") return "低吸区成立，等待盘口确认";
  if (stage === "ENTER_ZONE") return "进入低吸区，等不破支撑/站稳 VWAP";
  if (stage === "NO_TOUCH") return "不符合低吸纪律";
  return `等回踩 ${fmt(ctx.support_price)}`;
}

function supportPrice(quote: Quote | null, daily: DailyBar[]): number | null {
  const price = quote?.price ?? null;
  const bars = daily.filter((x) => x.close !== null);
  if (!bars.length) return null;
  const recent = bars.slice(-20);
  const prev = bars.length >= 2 ? bars[bars.length - 2] : bars[bars.length - 1];
  const candidates = [
    prev.low,
    ma(recent.slice(-5).map((x) => x.close)),
    ma(recent.slice(-10).map((x) => x.close)),
    ma(recent.slice(-20).map((x) => x.close))
  ].filter((x): x is number => x !== null && Number.isFinite(x));
  if (!candidates.length) return null;
  if (price === null) return candidates[0];
  const below = candidates.filter((x) => x <= price * 1.01).sort((a, b) => Math.abs(price - a) - Math.abs(price - b));
  return below[0] || candidates.sort((a, b) => Math.abs(price - a) - Math.abs(price - b))[0];
}

function minuteVwap(bars: MinuteBar[]): number | null {
  let amount = 0;
  let volume = 0;
  for (const b of bars.slice(-24)) {
    if (b.amount !== null && b.volume !== null && b.volume > 0) {
      amount += b.amount;
      volume += b.volume;
    }
  }
  return volume > 0 ? amount / volume : null;
}

function lastMinuteClose(bars: MinuteBar[]): number | null {
  for (const b of [...bars].reverse()) {
    if (b.close !== null) return b.close;
  }
  return null;
}

function chasingRisk(q: Quote | null, support: number | null): boolean {
  if (!q || q.price === null) return false;
  const pct = q.pct_chg ?? 0;
  const gap = quoteOpenGapPct(q) ?? 0;
  if (pct >= 4.5 || gap >= 4) return true;
  if (q.open !== null && q.price > q.open * 1.025) return true;
  if (support !== null && q.price > support * 1.055) return true;
  return false;
}

function poolStockKind(st: StockPlan, q: Quote | null, pool: PoolSnapshot | null): "limit_up" | "broken" | "limit_down" | "" {
  if (!pool) return "";
  const code = cleanCode(q?.code || st.code || "");
  const match = (x: { code: string; name: string }) => (code && x.code === code) || namesMatch(st.name, x.name);
  if (pool.limit_down.some(match)) return "limit_down";
  if (pool.broken.some(match)) return "broken";
  if (pool.limit_up.some(match)) return "limit_up";
  return "";
}

function loadedHealth<T>(name: string, loaded: Loaded<T>, detail: string): DataHealthItem {
  return healthItem(name, loaded.ok, Date.now() - loaded.fetchedAt, loaded.ttlMs, loaded.error || detail);
}

function healthItem(name: string, ok: boolean, ageMs: number | null, ttlMs: number, detail: string): DataHealthItem {
  const stale = ageMs !== null && ageMs > Math.max(ttlMs * 4, 10000);
  return { name, ok: ok && !stale, age_ms: ageMs, ttl_ms: ttlMs, detail: stale ? `stale: ${detail}` : detail };
}

function zoneText(support: number | null): string {
  if (support === null) return "缺少日K支撑";
  return `${fmt(support * 0.995)} - ${fmt(support * 1.025)}`;
}

function invalidText(support: number | null): string {
  if (support === null) return "跌破分时低点或板块转弱";
  return `跌破 ${fmt(support * 0.985)} 或 VWAP 下方放量`;
}

function ma(vals: Array<number | null>): number | null {
  const xs = vals.filter((x): x is number => x !== null && Number.isFinite(x));
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function fmt(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "-";
}

function normalize(value: string): string {
  return String(value || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
