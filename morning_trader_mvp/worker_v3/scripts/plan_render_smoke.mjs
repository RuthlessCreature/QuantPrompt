import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = await mkdtemp(join(tmpdir(), "worker-v3-smoke-"));
const require = createRequire(import.meta.url);
const cwd = process.cwd().replaceAll("\\", "\\\\");

try {
  const entry = join(tmp, "entry.ts");
  const outfile = join(tmp, "bundle.cjs");
  await writeFile(entry, `
    import { readFileSync } from "node:fs";
    import { runRuleEngine } from "${cwd}/src/engine.ts";
    import { parsePlanYaml } from "${cwd}/src/plan.ts";
    import { renderDashboard } from "${cwd}/src/render.ts";
    import { autoPhase } from "${cwd}/src/util.ts";

    function quote(code, name, price, pct, open, prevClose, high, low) {
      return {
        code,
        name,
        price,
        pct_chg: pct,
        open,
        prev_close: prevClose,
        high,
        low,
        amount: 100000000,
        volume: 1000000,
        turnover: 3.2,
        volume_ratio: 1.4,
        source: "smoke"
      };
    }

    function poolStock(q) {
      return {
        code: q.code,
        name: q.name,
        pct_chg: q.pct_chg,
        price: q.price,
        limit_up_days: 1,
        board_span_days: 1,
        board_count: 1,
        board_label: "首板",
        break_limit_up_times: 0,
        first_limit_at: null,
        last_limit_at: null,
        last_break_at: null,
        plates: ["AI硬件"],
        reason: "smoke"
      };
    }

    function stockContext(q, support, vwap, nearSupport = true, aboveVwap = true) {
      return {
        name: q.name,
        code: q.code,
        quote: q,
        daily: [
          { date: "2098-12-29", open: support, close: support * 1.01, high: support * 1.03, low: support * 0.99, volume: 1 },
          { date: "2098-12-30", open: support, close: support * 1.02, high: support * 1.04, low: support * 0.995, volume: 1 },
          { date: "2098-12-31", open: support, close: support * 1.015, high: support * 1.035, low: support * 0.998, volume: 1 },
          { date: "2099-01-04", open: support, close: support * 1.02, high: support * 1.04, low: support, volume: 1 },
          { date: "2099-01-05", open: q.open, close: q.price, high: q.high, low: q.low, volume: 1 }
        ],
        minute: [
          { time: "09:30", open: q.open, close: q.open, high: q.high, low: q.low, volume: 1, amount: 1 },
          { time: "09:31", open: q.open, close: q.price, high: q.high, low: q.low, volume: 1, amount: 1 },
          { time: "09:32", open: q.open, close: q.price, high: q.high, low: q.low, volume: 1, amount: 1 }
        ],
        support_price: support,
        vwap,
        minute_bias_pct: q.price !== null && vwap ? (q.price / vwap - 1) * 100 : null,
        near_support: nearSupport,
        above_vwap: aboveVwap,
        chasing_risk: false
      };
    }

    const oldYaml = readFileSync("${cwd}/../samples/sample_plan.yaml", "utf8");
    const oldPlan = parsePlanYaml(oldYaml);
    if (!oldPlan.stocks.length) throw new Error("old sample did not parse stocks");
    if (oldPlan.stocks[0].entry_zone_low !== null) throw new Error("old sample optional entry_zone_low should default null");
    if (oldPlan.stocks[0].setup_type !== "low_absorb") throw new Error("old sample should default setup_type to low_absorb");
    if (!Array.isArray(oldPlan.stocks[0].promotion_conditions) || oldPlan.stocks[0].promotion_conditions.length !== 0) throw new Error("old sample should default promotion_conditions to []");
    if (autoPhase(new Date("2099-01-05T01:25:00Z")) !== "925") throw new Error("autoPhase should use Asia/Shanghai 09:25");
    if (autoPhase(new Date("2099-01-05T01:35:00Z")) !== "935") throw new Error("autoPhase should use Asia/Shanghai 09:35");
    if (autoPhase(new Date("2099-01-05T01:45:00Z")) !== "intraday") throw new Error("autoPhase should use Asia/Shanghai intraday");

    const planYaml = readFileSync("${cwd}/samples/setup_router_plan.yaml", "utf8");
    const plan = parsePlanYaml(planYaml);
    const weak = plan.stocks.find((x) => x.name === "弱转强股份");
    const pullback = plan.stocks.find((x) => x.name === "趋势回踩股份");
    const unknown = plan.stocks.find((x) => x.name === "未知股份");
    if (!weak || weak.setup_type !== "weak_to_strong") throw new Error("weak_to_strong setup_type not parsed");
    if (!pullback || pullback.setup_type !== "trend_pullback") throw new Error("trend_pullback setup_type not parsed");
    if (!unknown || unknown.setup_type !== "unknown") throw new Error("unknown setup_type not normalized");
    if (pullback.entry_zone_low !== 10 || pullback.entry_zone_high !== 10.5 || pullback.invalid_price !== 9.8) throw new Error("trend pullback price fields not parsed");

    const observeYaml = readFileSync("${cwd}/samples/observe_promotion_plan.yaml", "utf8");
    const observePlan = parsePlanYaml(observeYaml);
    const promoteStock = observePlan.stocks.find((x) => x.name === "晋级观察股份");
    const blockedObserveStock = observePlan.stocks.find((x) => x.name === "阻断观察股份");
    if (!promoteStock || promoteStock.category !== "observe") throw new Error("observe promotion fixture did not parse promoted observe stock");
    if (promoteStock.promotion_conditions.length !== 3) throw new Error("promotion_conditions not parsed");
    if (!blockedObserveStock || blockedObserveStock.promotion_conditions.length !== 2) throw new Error("blocked observe promotion_conditions not parsed");

    const quotes = {
      "弱转强股份": quote("600010", "弱转强股份", 10.2, 1.2, 10.0, 10.08, 10.35, 9.8),
      "趋势回踩股份": quote("600011", "趋势回踩股份", 10.2, -0.5, 10.1, 10.25, 10.7, 10.0),
      "前排确认股份": quote("600012", "前排确认股份", 12.5, 3.0, 12.1, 12.14, 12.7, 11.9),
      "未知股份": quote("600013", "未知股份", 7.2, 1.0, 7.1, 7.13, 7.3, 7.0),
      "锚定股份": quote("600014", "锚定股份", 9.2, 2.0, 9.0, 9.02, 9.3, 8.9)
    };
    const live = {
      generated_at: "2099-01-05 09:35:00",
      pool: {
        source: "eastmoney",
        source_label: "smoke",
        realtime: true,
        date: "2099-01-05",
        fetched_at: "2099-01-05 09:35:00",
        limit_up_count: 28,
        broken_count: 6,
        limit_down_count: 1,
        seal_rate: 0.82,
        broken_rate: 0.18,
        high_board: 4,
        emotion_score: 62,
        risk_level: "warm",
        limit_up: [],
        broken: [],
        limit_down: [],
        plates: []
      },
      fallback_pool: null,
      health: [{ name: "smoke", ok: true, age_ms: 1, ttl_ms: 1000, detail: "ok" }],
      stock_context: Object.fromEntries(Object.values(quotes).map((q) => [q.name, stockContext(q, q.name === "趋势回踩股份" ? 10.1 : q.price * 0.985, q.price * 0.995, true, true)])),
      plan_opportunities: [],
      radar_opportunities: [],
      opportunities: []
    };

    const at925 = runRuleEngine(plan, quotes, "925", live);
    if (at925.some((d) => d.action.startsWith("BUY"))) throw new Error("925 emitted buy action");

    const at935 = runRuleEngine(plan, quotes, "935", live);
    const byName = Object.fromEntries(at935.map((d) => [d.name, d]));
    if (byName["弱转强股份"].action !== "BUY_SMALL") throw new Error("weak_to_strong should route to BUY_SMALL at 935");
    if (byName["趋势回踩股份"].setup_stage !== "ENTER_ZONE") throw new Error("trend_pullback should enter zone");
    if (byName["趋势回踩股份"].action !== "BUY_SMALL") throw new Error("trend_pullback should route to BUY_SMALL at 935");
    if (byName["未知股份"].action.startsWith("BUY")) throw new Error("unknown setup_type should not buy");
    if (byName["锚定股份"].action.startsWith("BUY")) throw new Error("benchmark should not buy");
    if (byName["弱转强股份"].trace.find((x) => x.label === "setup_route")?.detail !== "setup_type=weak_to_strong") throw new Error("setup route trace missing for weak_to_strong");

    const result = {
      ok: true,
      generated_at: "2099-01-05 09:35:00",
      elapsed_ms: 1,
      phase: "935",
      selected_date: "2099-01-05",
      plan_date: "2099-01-05",
      provider: "smoke",
      live,
      decisions: at935
    };
    const html = renderDashboard(result, plan, 5);
    for (const needle of ["路由", "阶段", "首阻断", "人工", "weak_to_strong", "trend_pullback", "ENTER_ZONE", "优先队列", "交易分层", "10.00-10.50", "9.80", "11.20"]) {
      if (!html.includes(needle)) throw new Error("render missing " + needle);
    }
    const prioritySection = html.slice(html.indexOf("优先队列"), html.indexOf("交易分层"));
    if (prioritySection.includes("锚定股份")) throw new Error("benchmark leaked into priority queue");

    const observeQuotes = {
      "可交易股份": quote("600020", "可交易股份", 10.15, 1.2, 10.00, 10.03, 10.30, 9.90),
      "晋级观察股份": quote("600021", "晋级观察股份", 10.30, 2.0, 10.05, 10.10, 10.35, 9.95),
      "阻断观察股份": quote("600022", "阻断观察股份", 9.10, -8.5, 9.20, 10.00, 9.25, 9.00),
      "锚定股份": quote("600023", "锚定股份", 9.55, 0.5, 9.50, 9.50, 9.70, 9.40),
      "禁买股份": quote("600024", "禁买股份", 8.30, 2.0, 8.20, 8.14, 8.50, 8.10)
    };
    const observeLive = {
      generated_at: "2099-01-06 09:35:00",
      pool: {
        source: "eastmoney",
        source_label: "smoke",
        realtime: true,
        date: "2099-01-06",
        fetched_at: "2099-01-06 09:35:00",
        limit_up_count: 32,
        broken_count: 5,
        limit_down_count: 1,
        seal_rate: 0.86,
        broken_rate: 0.14,
        high_board: 4,
        emotion_score: 66,
        risk_level: "warm",
        limit_up: [],
        broken: [],
        limit_down: [],
        plates: []
      },
      fallback_pool: null,
      health: [{ name: "smoke", ok: true, age_ms: 1, ttl_ms: 1000, detail: "ok" }],
      stock_context: Object.fromEntries(Object.values(observeQuotes).map((q) => [q.name, stockContext(q, q.price * 0.985, q.price * 0.995, true, q.name !== "阻断观察股份")])),
      plan_opportunities: [],
      radar_opportunities: [],
      opportunities: []
    };
    const observe925 = runRuleEngine(observePlan, observeQuotes, "925", observeLive);
    if (observe925.some((d) => d.action.startsWith("BUY"))) throw new Error("observe fixture emitted buy at 925");
    if (observe925.find((d) => d.name === "晋级观察股份")?.promotion_status === "candidate") throw new Error("925 promoted observe to candidate");

    const observe935 = runRuleEngine(observePlan, observeQuotes, "935", observeLive);
    const observeByName = Object.fromEntries(observe935.map((d) => [d.name, d]));
    if (observeByName["晋级观察股份"].promotion_status !== "candidate") throw new Error("observe stock should become promotion candidate");
    if (observeByName["晋级观察股份"].action !== "WAIT" || observeByName["晋级观察股份"].position_pct !== 0) throw new Error("promoted observe must remain WAIT/0");
    if (observeByName["晋级观察股份"].setup_stage !== "PROMOTE_CANDIDATE") throw new Error("promoted observe should show PROMOTE_CANDIDATE");
    if (observeByName["晋级观察股份"].trace.find((x) => x.label === "observe_promotion")?.status !== "pass") throw new Error("observe promotion trace missing");
    if (observeByName["阻断观察股份"].promotion_status !== "blocked") throw new Error("blocked observe should be blocked");
    if (observeByName["阻断观察股份"].action !== "WAIT") throw new Error("blocked observe should still wait");
    if (observeByName["锚定股份"].action.startsWith("BUY")) throw new Error("benchmark in observe fixture should not buy");
    if (observeByName["禁买股份"].action.startsWith("BUY")) throw new Error("forbidden in observe fixture should not buy");

    const observeResult = {
      ok: true,
      generated_at: "2099-01-06 09:35:00",
      elapsed_ms: 1,
      phase: "935",
      selected_date: "2099-01-06",
      plan_date: "2099-01-06",
      provider: "smoke",
      live: observeLive,
      decisions: observe935
    };
    const observeHtml = renderDashboard(observeResult, observePlan, 5);
    for (const needle of ["可晋级观察", "晋级观察股份", "PROMOTE_CANDIDATE", "OBSERVE_BLOCKED", "仅人工复核"]) {
      if (!observeHtml.includes(needle)) throw new Error("observe render missing " + needle);
    }
    const promotionSection = observeHtml.slice(observeHtml.indexOf("可晋级观察"), observeHtml.indexOf("交易分层"));
    if (!promotionSection.includes("晋级观察股份")) throw new Error("promotion section missing promoted observe");
    if (promotionSection.includes("阻断观察股份")) throw new Error("blocked observe leaked into promotion section");
    const observePrioritySection = observeHtml.slice(observeHtml.indexOf("优先队列"), observeHtml.indexOf("可晋级观察"));
    if (observePrioritySection.includes("晋级观察股份") || observePrioritySection.includes("锚定股份") || observePrioritySection.includes("禁买股份")) throw new Error("non-executable leaked into observe fixture priority queue");
  `);

  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node24",
    logLevel: "silent"
  });
  require(outfile);
  console.log("smoke PASS: setup router, observe promotion, old YAML, category safety, and dashboard render");
} finally {
  await rm(tmp, { recursive: true, force: true });
}
