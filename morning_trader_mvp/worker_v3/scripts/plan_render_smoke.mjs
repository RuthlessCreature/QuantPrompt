import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = await mkdtemp(join(tmpdir(), "worker-v3-smoke-"));
const require = createRequire(import.meta.url);

try {
  const entry = join(tmp, "entry.ts");
  const outfile = join(tmp, "bundle.cjs");
  await writeFile(entry, `
    import { readFileSync } from "node:fs";
    import { parsePlanYaml } from "${process.cwd().replaceAll("\\", "\\\\")}/src/plan.ts";
    import { renderDashboard } from "${process.cwd().replaceAll("\\", "\\\\")}/src/render.ts";

    const oldYaml = readFileSync("${process.cwd().replaceAll("\\", "\\\\")}/../samples/sample_plan.yaml", "utf8");
    const oldPlan = parsePlanYaml(oldYaml);
    if (!oldPlan.stocks.length) throw new Error("old sample did not parse stocks");
    if (oldPlan.stocks[0].entry_zone_low !== null) throw new Error("old sample optional entry_zone_low should default null");

    const newYaml = \`
date: "2099-01-02"
source_type: "full_market_review_to_plan"
version: "1.1"
market:
  state: "test"
  emotion_score: 55
  risk_level: "medium"
  cycle_stage: "test"
  allowed_modes: ["趋势低吸"]
  forbidden_modes: ["追高"]
  max_total_position_pct: 20
  global_no_trade_conditions: ["最高标核按钮"]
  market_confirm_conditions: ["主线中军红盘"]
  market_fail_conditions: ["炸板扩散"]
sectors:
  - name: "AI硬件"
    status: "current_mainline"
    rank: 1
    role: "第一主线"
    strength: "medium"
    front_stocks: ["测试股份"]
    medium_stocks: ["锚定股份"]
    benchmark_stocks: ["锚定股份"]
    confirm_conditions: ["测试股份红盘"]
    fail_conditions: ["锚定股份绿盘"]
    trade_permission: "confirmed_only"
    notes: ""
stocks:
  - code: "600000"
    name: "测试股份"
    sector: "AI硬件"
    category: "executable"
    role: "主线前排"
    setup: "趋势低吸"
    setup_type: "low_absorb"
    entry_zone_low: 10.20
    entry_zone_high: 10.60
    invalid_price: 9.90
    first_reduce_price: 11.20
    allow_trade: true
    no_trade_reason: ""
    score: 80
    max_position_pct: 10
    key_prices:
      support: [10.20]
      resistance: [11.20]
      stop_loss: 9.90
      strong_weak_line: null
    auction_conditions:
      strong: ["红盘"]
      normal: []
      weak: ["绿盘"]
    intraday_confirm_conditions:
      buy: ["红盘"]
      hold: []
      reduce: []
      sell: []
    invalid_conditions: ["跌破9.90"]
    action_if:
      intraday_confirmed: "BUY_SMALL"
    watch_points: ["板块助攻"]
    missing_fields: []
  - code: "600001"
    name: "锚定股份"
    sector: "AI硬件"
    category: "benchmark"
    role: "中军锚"
    setup: "板块强弱对标"
    setup_type: "no_trade"
    entry_zone_low: null
    entry_zone_high: null
    invalid_price: null
    first_reduce_price: null
    allow_trade: false
    no_trade_reason: "只作板块锚定"
    score: 60
    max_position_pct: 0
    key_prices:
      support: []
      resistance: []
      stop_loss: null
      strong_weak_line: null
    auction_conditions:
      strong: []
      normal: []
      weak: []
    intraday_confirm_conditions:
      buy: []
      hold: []
      reduce: []
      sell: []
    invalid_conditions: ["板块走弱"]
    action_if:
      intraday_confirmed: "WAIT"
    watch_points: []
    missing_fields: []
human_action_summary:
  executable: ["测试股份"]
  observe: []
  benchmark: ["锚定股份"]
  forbidden: []
  priority_next_morning: ["测试股份", "锚定股份"]
quality_gate:
  stock_count: 2
  yaml_ready_for_python: true
\`;
    const plan = parsePlanYaml(newYaml);
    const test = plan.stocks[0];
    if (test.setup_type !== "low_absorb") throw new Error("setup_type not parsed");
    if (test.entry_zone_low !== 10.2 || test.entry_zone_high !== 10.6) throw new Error("entry zone not parsed");
    if (test.invalid_price !== 9.9 || test.first_reduce_price !== 11.2) throw new Error("price levels not parsed");

    const result = {
      ok: true,
      generated_at: "2099-01-02 09:35:00",
      elapsed_ms: 1,
      phase: "935",
      selected_date: "2099-01-02",
      plan_date: "2099-01-02",
      provider: "smoke",
      live: {
        generated_at: "2099-01-02 09:35:00",
        pool: null,
        fallback_pool: null,
        health: [],
        stock_context: {},
        plan_opportunities: [],
        radar_opportunities: [],
        opportunities: []
      },
      decisions: plan.stocks.map((st) => ({
        code: st.code,
        name: st.name,
        sector: st.sector,
        category: st.category,
        action: st.category === "executable" ? "WAIT" : "WAIT",
        position_pct: 0,
        reasons: ["smoke"],
        warnings: [],
        manual_checks: st.watch_points,
        quote: { code: st.code || "", name: st.name, price: 10.4, pct_chg: 1.2, open: 10.3, prev_close: 10.28, high: 10.6, low: 10.1, amount: null, volume: null, turnover: null, volume_ratio: null, source: "smoke" },
        trace: [{ label: "smoke", status: "wait", detail: "render" }]
      }))
    };
    const html = renderDashboard(result, plan, 5);
    for (const needle of ["设置", "入场区", "失效", "减仓", "优先队列", "交易分层", "10.20-10.60", "9.90", "11.20"]) {
      if (!html.includes(needle)) throw new Error("render missing " + needle);
    }
    if (html.includes("锚定股份</li>") && html.includes("优先队列")) throw new Error("benchmark leaked into priority queue");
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
  console.log("smoke PASS: old/new YAML parse and dashboard render");
} finally {
  await rm(tmp, { recursive: true, force: true });
}
