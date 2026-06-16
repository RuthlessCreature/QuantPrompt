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

    const planYaml = readFileSync("${cwd}/samples/setup_router_plan.yaml", "utf8");
    const plan = parsePlanYaml(planYaml);
    const weak = plan.stocks.find((x) => x.name === "弱转强股份");
    const pullback = plan.stocks.find((x) => x.name === "趋势回踩股份");
    const unknown = plan.stocks.find((x) => x.name === "未知股份");
    if (!weak || weak.setup_type !== "weak_to_strong") throw new Error("weak_to_strong setup_type not parsed");
    if (!pullback || pullback.setup_type !== "trend_pullback") throw new Error("trend_pullback setup_type not parsed");
    if (!unknown || unknown.setup_type !== "unknown") throw new Error("unknown setup_type not normalized");
    if (pullback.entry_zone_low !== 10 || pullback.entry_zone_high !== 10.5 || pullback.invalid_price !== 9.8) throw new Error("trend pullback price fields not parsed");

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
  console.log("smoke PASS: setup router, old YAML, category safety, and dashboard render");
} finally {
  await rm(tmp, { recursive: true, force: true });
}
