import type { Category, DailyBar, Decision, LiveOpportunity, Plan, PoolSnapshot, PoolStock, StatusResult, StockLiveContext, StockPlan } from "./types";
import { esc, namesMatch, quoteOpenGapPct, uniq } from "./util";

const ACTION_ORDER = ["SELL", "REDUCE", "BUY_CONFIRM", "BUY_SMALL", "HOLD", "WAIT", "NO_TRADE"];
const ACTION_CLASS: Record<string, string> = {
  BUY_CONFIRM: "buy-confirm",
  BUY_SMALL: "buy-small",
  HOLD: "hold",
  REDUCE: "reduce",
  SELL: "sell",
  WAIT: "wait",
  NO_TRADE: "no-trade"
};

export function renderDashboard(result: StatusResult, plan: Plan, refresh: number, activeTab: "plan" | "live" | "data" = "plan"): string {
  const counts: Record<string, number> = Object.fromEntries(ACTION_ORDER.map((a) => [a, result.decisions.filter((d) => d.action === a).length]));
  const pills = ACTION_ORDER.filter((a) => counts[a]).map((a) => `<span class="mini-pill ${ACTION_CLASS[a]}">${a}<b>${counts[a]}</b></span>`).join("");
  const pool = result.live.pool;
  const poolDateSuffix = pool && pool.date !== result.selected_date ? ` @${pool.date}` : "";
  const fallback = result.live.fallback_pool;
  const fallbackPill = fallback ? `<span class="mini-pill fallback">XGB<b>${esc(fallback.date)}</b></span>` : "";
  return page("粪海狂蛆V3 Dashborad", `
  <body class="dashboard-body">
    <div class="dashboard-shell">
      <header class="topbar">
        <div><h1>粪海狂蛆V3 Dashborad</h1></div>
        <div class="right">
          ${dateControlRow(result.selected_date, "/", refresh, result.generated_at)}
        </div>
      </header>
      ${tabs("dashboard", result.selected_date)}
      <section class="market-strip">
        <div><span>日期</span><b>${esc(result.selected_date)}</b></div>
        <div><span>live 情绪</span><b>${pool ? `${pool.source_label} ${pool.emotion_score} / ${pool.risk_level}${poolDateSuffix}` : "东财未取到"}</b></div>
        <div><span>涨停</span><b class="up-num">${esc(pool?.limit_up_count ?? "-")}</b></div>
        <div><span>炸板</span><b class="warn-num">${esc(pool?.broken_count ?? "-")}</b></div>
        <div><span>跌停</span><b class="down-num">${esc(pool?.limit_down_count ?? "-")}</b></div>
        <div class="action-counts">${fallbackPill}${pills}</div>
      </section>
      ${dashboardSubtabs(activeTab, result.selected_date, refresh)}
      <main class="dashboard-main" data-dashboard-main>
        ${dashboardPanel(activeTab, result, plan)}
        <aside class="side-panel" data-side-panel>
          <button type="button" class="side-toggle" data-side-toggle aria-expanded="true" title="折叠侧栏"><span data-side-toggle-text>折叠</span></button>
          <div class="side-panel-content">${sidePanel(plan, result)}</div>
        </aside>
      </main>
    </div>
  </body>`, refresh);
}

export function renderIntake(date: string, error = ""): string {
  return page("Morning Trader Plan Intake", `
  <body class="intake-body">
    <header class="topbar">
        <div><h1>粪海狂蛆V3 Dashborad</h1></div>
      <div class="right">
        ${dateControlRow(date, "/", 5)}
      </div>
    </header>
    ${tabs("dashboard", date)}
    ${error ? `<div class="notice bad">${esc(error)}</div>` : ""}
    <main class="intake-center">
      <section class="panel missing-plan">
        <h2>请上传复盘和 plan</h2>
        <p class="muted">Dashboard 只读取已保存的 plan.yaml；没有 plan 时不调用 LLM 生成。</p>
        <a class="button-link" href="/review?date=${encodeURIComponent(date)}">去全景复盘页上传</a>
      </section>
    </main>
  </body>`);
}

export function renderActionResult(message: string, date: string, targetPath = "/"): string {
  const targetUrl = `${targetPath}?date=${encodeURIComponent(date)}`;
  const label = targetPath === "/review" ? "打开全景复盘" : "打开 Dashboard";
  return page("Done", `<body><section class="panel result"><h1>${esc(message)}</h1><p><a href="${esc(targetUrl)}">${esc(label)}：${esc(date)}</a></p></section></body>`, 1, targetUrl);
}

export function renderReviewPage(date: string, markdown: string | null, error = ""): string {
  const content = markdown?.trim()
    ? `<article class="markdown-body">${markdownToHtml(markdown)}</article>`
    : `<div class="empty-review"><h2>还没有全景复盘</h2><p>请在左侧上传或粘贴全景复盘 Markdown。</p></div>`;
  return page("粪海狂蛆V3 全景复盘", `
  <body class="review-body">
    <div class="review-shell">
      <header class="topbar">
        <div><h1>粪海狂蛆V3 全景复盘</h1></div>
        <div class="right">
          ${dateControlRow(date, "/review")}
        </div>
      </header>
      ${tabs("review", date)}
      ${error ? `<div class="notice bad">${esc(error)}</div>` : ""}
      <main class="review-main">
        <aside class="review-tools panel">
          <h2>上传/粘贴全景复盘</h2>
          <form method="post" action="/api/review" enctype="multipart/form-data">
            <input type="hidden" name="date" value="${esc(date)}">
            <div class="upload-box">
              <input type="file" name="review_file" accept=".md,.txt,text/markdown,text/plain">
              <p class="muted">保存到 KV：plans:${esc(date)}:overall。</p>
            </div>
            <textarea name="review_text" class="review-input" placeholder="把全景复盘 Markdown 粘贴到这里"></textarea>
            <button type="submit">保存全景复盘</button>
          </form>
          <h2>上传/粘贴 plan</h2>
          <form method="post" action="/api/plan" enctype="multipart/form-data">
            <input type="hidden" name="date" value="${esc(date)}">
            <input type="hidden" name="return_to" value="/review">
            <div class="upload-box">
              <input type="file" name="plan_file" accept=".yaml,.yml,text/yaml,application/x-yaml,text/plain">
              <p class="muted">保存到 KV：plans:${esc(date)}:yaml；保存前校验 YAML。</p>
            </div>
            <textarea name="plan_yaml" class="review-input" placeholder="把 plan.yaml 粘贴到这里"></textarea>
            <button type="submit">保存 plan.yaml</button>
          </form>
          <h2>清空当日</h2>
          <form method="post" action="/api/clear-day">
            <input type="hidden" name="date" value="${esc(date)}">
            <button type="submit" class="danger-button">清空当日复盘 / plan</button>
          </form>
          <a class="button-link secondary" href="/overall.md?date=${encodeURIComponent(date)}" target="_blank">打开 Markdown 原文</a>
        </aside>
        <section class="markdown-panel">${content}</section>
      </main>
    </div>
  </body>`);
}

export function renderLogPage(result: StatusResult, refresh: number): string {
  return page("粪海狂蛆V3 Log", `
  <body class="log-body">
    <div class="log-shell" data-log-page data-date="${esc(result.selected_date)}" data-refresh="${refresh}" data-phase="">
      <header class="topbar">
        <div><h1>粪海狂蛆V3 Log</h1></div>
        <div class="right">
          ${dateControlRow(result.selected_date, "/log", refresh, result.generated_at)}
        </div>
      </header>
      ${tabs("log", result.selected_date)}
      <main class="log-main">
        <aside class="timeline-panel panel">
          <div class="timeline-head">
            <div><b>Signal Timeline</b><span data-log-count>0 snapshots</span></div>
            <button type="button" class="button-link secondary" data-clear-log>清空</button>
          </div>
          <input class="timeline-range" type="range" min="0" max="0" value="0" data-scrubber>
          <div class="timeline-list" data-timeline-list></div>
        </aside>
        <section class="log-detail panel">
          <div class="log-summary" data-log-summary></div>
          <div class="log-error" data-log-error></div>
          <div class="log-grid" data-log-grid></div>
        </section>
      </main>
      <script id="initial-status-json" type="application/json">${jsonForScript(result)}</script>
    </div>
  </body>`, 0);
}

export function renderError(error: unknown): string {
  return page("Error", `<body><section class="error-box"><h2>操作失败</h2><pre>${esc(String(error))}</pre><p><a href="/">返回工作台</a></p></section></body>`);
}

function dashboardSubtabs(active: "plan" | "live" | "data", date: string, refresh: number): string {
  const base = `date=${encodeURIComponent(date)}&refresh=${refresh}`;
  const item = (key: "plan" | "live" | "data", label: string) => `<a class="${active === key ? "active" : ""}" href="/?${base}&tab=${key}">${label}</a>`;
  return `<nav class="dashboard-subtabs">${item("plan", "Plan 执行")}${item("live", "Live 雷达")}${item("data", "情绪数据")}</nav>`;
}

function dashboardPanel(active: "plan" | "live" | "data", result: StatusResult, plan: Plan): string {
  if (active === "live") return liveRadarPanel(result);
  if (active === "data") return emotionDataPanel(result);
  return `<section class="table-panel plan-panel"><div class="decision-wrap">${enhancedDecisionTable(result.decisions, result.live.pool, result.live.fallback_pool, result.live.stock_context, result.live.plan_opportunities || [], result.selected_date, plan)}</div></section>`;
}

function liveRadarPanel(result: StatusResult): string {
  const radar = result.live.radar_opportunities || [];
  return `<section class="table-panel radar-panel">
    <div class="radar-layout">
      <div class="radar-cards">${opportunityCards(radar)}</div>
      <div class="pool-grid">
        ${poolMiniTable("涨停池", result.live.pool?.limit_up || [], "up")}
        ${poolMiniTable("炸板池", result.live.pool?.broken || [], "warn")}
        ${poolMiniTable("跌停池", result.live.pool?.limit_down || [], "down")}
      </div>
    </div>
  </section>`;
}

function emotionDataPanel(result: StatusResult): string {
  const pool = result.live.pool;
  const fallback = result.live.fallback_pool;
  return `<section class="table-panel data-panel">
    <div class="data-grid">
      <section><h2>实时主源</h2>${pool ? poolSummary(pool.source_label, pool.date, pool.limit_up_count, pool.broken_count, pool.limit_down_count, pool.emotion_score, pool.risk_level) : '<p class="muted compact-empty">东财未取到</p>'}</section>
      <section><h2>盘后 fallback</h2>${fallback ? poolSummary(fallback.source_label, fallback.date, fallback.limit_up_count, fallback.broken_count, fallback.limit_down_count, fallback.emotion_score, fallback.risk_level) : '<p class="muted compact-empty">XGB 未取到</p>'}</section>
      <section><h2>数据健康</h2>${healthList(result)}</section>
      <section><h2>热板块</h2>${plateList(result)}</section>
    </div>
  </section>`;
}

function poolSummary(source: string, date: string, up: number, broken: number, down: number, score: number, risk: string): string {
  return `<div class="pool-summary"><b>${esc(source)} @${esc(date)}</b><span class="up-num">涨停 ${esc(up)}</span><span class="warn-num">炸板 ${esc(broken)}</span><span class="down-num">跌停 ${esc(down)}</span><span>score ${esc(score)} / ${esc(risk)}</span></div>`;
}

function poolMiniTable(title: string, rows: PoolStock[], tone: "up" | "warn" | "down"): string {
  const body = rows.slice(0, 10).map((x) => `<tr><td><b>${esc(x.name)}</b><small>${esc(x.code)}</small></td><td class="${tone === "up" ? "up-num" : tone === "down" ? "down-num" : "warn-num"}">${fmtSigned(x.pct_chg)}%</td><td>${esc(x.plates[0] || "-")}</td></tr>`).join("");
  return `<section class="pool-table-panel"><h2>${esc(title)} <b>${esc(rows.length)}</b></h2><table class="pool-table"><tbody>${body || '<tr><td colspan="3" class="muted">暂无</td></tr>'}</tbody></table></section>`;
}

function tabs(active: "dashboard" | "review" | "log", date: string): string {
  const q = `date=${encodeURIComponent(date)}`;
  return `<nav class="tabs">
    <a class="${active === "dashboard" ? "active" : ""}" href="/?${q}">Dashboard</a>
    <a class="${active === "review" ? "active" : ""}" href="/review?${q}">全景复盘</a>
    <a class="${active === "log" ? "active" : ""}" href="/log?${q}">Log</a>
  </nav>`;
}

function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (/^```/.test(trimmed)) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^={6,}$/.test(trimmed) && lines[i + 1]?.trim() && /^={6,}$/.test(lines[i + 2]?.trim() || "")) {
      out.push(`<h2>${inlineMarkdown(lines[i + 1].trim())}</h2>`);
      i += 3;
      continue;
    }
    if (/^={6,}$/.test(trimmed) || /^-{3,}$/.test(trimmed)) {
      out.push("<hr>");
      i += 1;
      continue;
    }
    if (isTableStart(lines, i)) {
      const tableLines: string[] = [];
      while (i < lines.length && (isPipeLine(lines[i]) || isTableSeparator(lines[i]))) {
        tableLines.push(lines[i]);
        i += 1;
      }
      out.push(renderMarkdownTable(tableLines));
      continue;
    }
    if (/^>\s?/.test(trimmed)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      out.push(`<blockquote>${inlineMarkdown(quote.join(" "))}</blockquote>`);
      continue;
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      out.push(`<ul>${items.map((x) => `<li>${inlineMarkdown(x)}</li>`).join("")}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      out.push(`<ol>${items.map((x) => `<li>${inlineMarkdown(x)}</li>`).join("")}</ol>`);
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    out.push(`<p>${inlineMarkdown(paragraph.join(" "))}</p>`);
  }
  return out.join("");
}

function isBlockStart(lines: string[], index: number): boolean {
  const trimmed = lines[index].trim();
  return /^```/.test(trimmed) ||
    /^={6,}$/.test(trimmed) ||
    /^-{3,}$/.test(trimmed) ||
    /^>\s?/.test(trimmed) ||
    /^#{1,4}\s+/.test(trimmed) ||
    /^[-*]\s+/.test(trimmed) ||
    /^\d+\.\s+/.test(trimmed) ||
    isTableStart(lines, index);
}

function isPipeLine(line: string): boolean {
  const trimmed = line.trim();
  const pipeCount = (trimmed.match(/\|/g) || []).length;
  return pipeCount >= 2 && !/^[|:\-\s]+$/.test(trimmed);
}

function isTableStart(lines: string[], index: number): boolean {
  return isPipeLine(lines[index] || "") && (isTableSeparator(lines[index + 1] || "") || isPipeLine(lines[index + 1] || ""));
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line.trim());
}

function renderMarkdownTable(lines: string[]): string {
  const rows = lines.filter((line) => !isTableSeparator(line)).map(splitTableLine);
  const [head, ...body] = rows;
  if (!head) return "";
  return `<div class="md-table-wrap"><table><thead><tr>${head.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function splitTableLine(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
}

function inlineMarkdown(text: string): string {
  return esc(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function enhancedDecisionTable(
  decisions: Decision[],
  pool: PoolSnapshot | null,
  fallbackPool: PoolSnapshot | null,
  contexts: Record<string, StockLiveContext>,
  opportunities: LiveOpportunity[],
  selectedDate: string,
  plan: Plan
): string {
  const ordered = [...decisions].sort((a, b) => (ACTION_ORDER.indexOf(a.action) - ACTION_ORDER.indexOf(b.action)) || a.name.localeCompare(b.name, "zh-CN"));
  const oppByName = new Map(opportunities.map((x) => [x.name, x]));
  const stockByName = new Map(plan.stocks.map((x) => [x.name, x]));
  return `<table class="decision-table decision-table-enhanced">
    <thead><tr><th>动作</th><th>标的</th><th>路由</th><th>板块</th><th>板态</th><th>价格</th><th>涨跌</th><th>Gap</th><th>仓位</th><th>阶段</th><th>入场区</th><th>低吸区</th><th>VWAP</th><th>失效</th><th>减仓</th><th>首阻断</th><th>人工</th></tr></thead>
    <tbody>${ordered.map((d) => enhancedDecisionRow(d, pool, fallbackPool, contexts[d.name] || null, oppByName.get(d.name) || null, selectedDate, stockByName.get(d.name) || null)).join("")}</tbody>
  </table>`;
}

function enhancedDecisionRow(
  d: Decision,
  pool: PoolSnapshot | null,
  fallbackPool: PoolSnapshot | null,
  ctx: StockLiveContext | null,
  opp: LiveOpportunity | null,
  selectedDate: string,
  st: StockPlan | null
): string {
  const q = d.quote;
  const cls = ACTION_CLASS[d.action] || "";
  const pct = q?.pct_chg ?? null;
  const gap = q ? quoteOpenGapPct(q) : null;
  const manual = firstText(d.manual_checks);
  const board = planBoardStatus(d, pool, fallbackPool, ctx, selectedDate);
  const buy = buyPointEstimate(d, ctx, opp);
  const setup = setupText(st);
  const stage = setupStageText(d, buy.stage);
  const blocker = d.first_blocker || buy.blocker;
  const nextManual = d.next_manual_check || manual;
  const entry = entryZoneText(st);
  const invalid = priceLevelText(st?.invalid_price ?? null);
  const reduce = priceLevelText(st?.first_reduce_price ?? null);
  return `<tr class="${cls}">
    <td><span class="row-action ${cls}">${esc(d.action)}</span></td>
    <td><b>${esc(d.name)}</b><small>${esc(q?.code || d.code || "")}</small></td>
    <td title="${esc(setup.title)}">${esc(setup.text)}</td>
    <td title="${esc(d.sector)}">${esc(d.sector)}</td>
    <td>${board.html}</td>
    <td class="num">${fmt(q?.price)}</td>
    <td class="num ${signClass(pct)}">${fmtSigned(pct)}%</td>
    <td class="num ${signClass(gap)}">${fmtSigned(gap)}%</td>
    <td class="num">${fmt(d.position_pct)}%</td>
    <td><span class="stage-badge ${stage.cls}" title="${esc(stage.title)}">${esc(stage.text)}</span></td>
    <td class="buy-zone" title="${esc(entry.title)}">${esc(entry.text)}</td>
    <td class="buy-zone" title="${esc(buy.zoneTitle)}">${esc(buy.zone)}</td>
    <td class="num ${buy.vwapClass}" title="${esc(buy.vwapTitle)}">${esc(buy.vwap)}</td>
    <td title="${esc(invalid.title || buy.invalidTitle)}">${esc(invalid.text === "-" ? buy.invalid : invalid.text)}</td>
    <td title="${esc(reduce.title)}">${esc(reduce.text)}</td>
    <td title="${esc(blocker)}">${esc(blocker)}</td>
    <td title="${esc(nextManual)}">${esc(nextManual)}</td>
  </tr>`;
}

function setupText(st: StockPlan | null): { text: string; title: string } {
  if (!st) return { text: "-", title: "缺少股票计划" };
  const text = st.setup_type || "-";
  return { text, title: [st.setup_type ? `setup_type=${st.setup_type}` : "", st.setup ? `setup=${st.setup}` : ""].filter(Boolean).join("；") || "原计划未提供设置类型" };
}

function setupStageText(d: Decision, fallbackStage: string): { text: string; cls: string; title: string } {
  const stage = d.setup_stage || fallbackStage || "-";
  const blocker = d.first_blocker || firstText(d.reasons, "-");
  return { text: stage, cls: stageClass(stage), title: blocker };
}

function entryZoneText(st: StockPlan | null): { text: string; title: string } {
  if (!st || st.entry_zone_low === null || st.entry_zone_high === null) return { text: "-", title: "原计划未提供入场区间" };
  const low = Math.min(st.entry_zone_low, st.entry_zone_high);
  const high = Math.max(st.entry_zone_low, st.entry_zone_high);
  return { text: `${fmt(low)}-${fmt(high)}`, title: `计划入场区 ${fmt(low)} 到 ${fmt(high)}` };
}

function priceLevelText(value: number | null): { text: string; title: string } {
  if (value === null || !Number.isFinite(value)) return { text: "-", title: "原计划未提供价格" };
  return { text: fmt(value), title: `计划价格 ${fmt(value)}` };
}

function buyPointEstimate(d: Decision, ctx: StockLiveContext | null, opp: LiveOpportunity | null): {
  stage: string;
  stageClass: string;
  stageTitle: string;
  zone: string;
  zoneTitle: string;
  distance: string;
  distanceTitle: string;
  vwap: string;
  vwapClass: string;
  vwapTitle: string;
  invalid: string;
  invalidTitle: string;
  blocker: string;
} {
  const stage = buyPointStage(d, ctx, opp);
  const support = ctx?.support_price ?? null;
  const price = d.quote?.price ?? ctx?.quote?.price ?? null;
  const zone = supportZone(support);
  const distance = priceDistanceText(price, support);
  const vwap = vwapText(price, ctx);
  const invalid = invalidLineText(support);
  const blocker = blockerText(d, opp);
  return {
    stage,
    stageClass: stageClass(stage),
    stageTitle: opp?.trigger || blocker,
    zone: zone.text,
    zoneTitle: zone.title,
    distance: distance.text,
    distanceTitle: distance.title,
    vwap: vwap.text,
    vwapClass: vwap.cls,
    vwapTitle: vwap.title,
    invalid: invalid.text,
    invalidTitle: invalid.title,
    blocker
  };
}

function buyPointStage(d: Decision, ctx: StockLiveContext | null, opp: LiveOpportunity | null): string {
  if (d.category === "benchmark") return "BENCH";
  if (d.category === "observe") return "OBSERVE";
  if (d.category === "forbidden") return "FORBID";
  if (d.action === "BUY_CONFIRM") return "CONFIRM";
  if (d.action === "BUY_SMALL") return "BUY_TEST";
  if (opp?.stage) return opp.stage;
  if (!ctx) return "NO_DATA";
  if (ctx.chasing_risk || d.action === "NO_TRADE") return "NO_TOUCH";
  if (ctx.near_support && ctx.above_vwap) return "ENTER_ZONE";
  if (ctx.near_support) return "ENTER_ZONE";
  return "WAIT_LOW";
}

function supportZone(support: number | null): { text: string; title: string } {
  if (support === null || !Number.isFinite(support)) return { text: "-", title: "缺少日K支撑数据" };
  const low = support * 0.995;
  const high = support * 1.025;
  return { text: `${fmt(low)}-${fmt(high)}`, title: `支撑 ${fmt(support)}；低吸区 ${fmt(low)} 到 ${fmt(high)}` };
}

function priceDistanceText(price: number | null, support: number | null): { text: string; title: string } {
  if (price === null || support === null || !Number.isFinite(price) || !Number.isFinite(support)) return { text: "-", title: "缺少现价或支撑" };
  const low = support * 0.995;
  const high = support * 1.025;
  if (price < low) {
    const pct = (price / low - 1) * 100;
    return { text: `低于区 ${fmtSigned(pct)}%`, title: `现价 ${fmt(price)}，低吸区下沿 ${fmt(low)}` };
  }
  if (price > high) {
    const pct = (price / high - 1) * 100;
    return { text: `高于区 ${fmtSigned(pct)}%`, title: `现价 ${fmt(price)}，低吸区上沿 ${fmt(high)}` };
  }
  const pct = (price / support - 1) * 100;
  return { text: `区内 ${fmtSigned(pct)}%`, title: `现价 ${fmt(price)}，支撑 ${fmt(support)}` };
}

function vwapText(price: number | null, ctx: StockLiveContext | null): { text: string; cls: string; title: string } {
  const vwap = ctx?.vwap ?? null;
  if (vwap === null || !Number.isFinite(vwap)) return { text: "-", cls: "flat-num", title: "缺少分钟 VWAP" };
  const bias = price !== null && Number.isFinite(price) && vwap > 0 ? (price / vwap - 1) * 100 : null;
  const cls = bias === null ? "flat-num" : signClass(bias);
  return { text: bias === null ? fmt(vwap) : `${fmt(vwap)} ${fmtSigned(bias)}%`, cls, title: `VWAP ${fmt(vwap)}；现价相对 VWAP ${bias === null ? "-" : `${fmtSigned(bias)}%`}` };
}

function invalidLineText(support: number | null): { text: string; title: string } {
  if (support === null || !Number.isFinite(support)) return { text: "-", title: "缺少支撑，使用分时低点/VWAP人工确认" };
  const invalid = support * 0.985;
  return { text: fmt(invalid), title: `跌破 ${fmt(invalid)} 或 VWAP 下方放量，低吸假设失效` };
}

function blockerText(d: Decision, opp: LiveOpportunity | null): string {
  if (d.action === "BUY_CONFIRM" || d.action === "BUY_SMALL") return opp?.trigger || firstText(d.reasons, "允许小仓试错");
  const block = d.trace.find((x) => x.status === "block") || d.trace.find((x) => x.status === "wait") || d.trace.find((x) => x.status === "manual");
  if (block) return `${block.label}: ${block.detail}`;
  return opp?.trigger || firstText(d.warnings.length ? d.warnings : d.reasons, "-");
}

function stageClass(stage: string): string {
  return `stage-${stage.toLowerCase().replaceAll("_", "-")}`;
}

function decisionTable(decisions: Decision[], pool: PoolSnapshot | null, fallbackPool: PoolSnapshot | null, contexts: Record<string, StockLiveContext>, selectedDate: string): string {
  const ordered = [...decisions].sort((a, b) => (ACTION_ORDER.indexOf(a.action) - ACTION_ORDER.indexOf(b.action)) || a.name.localeCompare(b.name, "zh-CN"));
  return `<table class="decision-table">
    <thead><tr><th>动作</th><th>标的</th><th>板块</th><th>板态</th><th>价格</th><th>涨跌</th><th>Gap</th><th>仓位</th><th>触发 / 风险</th><th>人工确认</th></tr></thead>
    <tbody>${ordered.map((d) => decisionRow(d, pool, fallbackPool, contexts[d.name] || null, selectedDate)).join("")}</tbody>
  </table>`;
}

function decisionRow(d: Decision, pool: PoolSnapshot | null, fallbackPool: PoolSnapshot | null, ctx: StockLiveContext | null, selectedDate: string): string {
  const q = d.quote;
  const cls = ACTION_CLASS[d.action] || "";
  const pct = q?.pct_chg ?? null;
  const gap = q ? quoteOpenGapPct(q) : null;
  const reason = firstText(d.warnings.length ? d.warnings : d.reasons);
  const manual = firstText(d.manual_checks);
  const board = planBoardStatus(d, pool, fallbackPool, ctx, selectedDate);
  return `<tr class="${cls}">
    <td><span class="row-action ${cls}">${esc(d.action)}</span></td>
    <td><b>${esc(d.name)}</b><small>${esc(q?.code || d.code || "")}</small></td>
    <td title="${esc(d.sector)}">${esc(d.sector)}</td>
    <td>${board.html}</td>
    <td class="num">${fmt(q?.price)}</td>
    <td class="num ${signClass(pct)}">${fmtSigned(pct)}%</td>
    <td class="num ${signClass(gap)}">${fmtSigned(gap)}%</td>
    <td class="num">${fmt(d.position_pct)}%</td>
    <td title="${esc(reason)}">${esc(reason)}</td>
    <td title="${esc(manual)}">${esc(manual)}</td>
  </tr>`;
}

function planBoardStatus(d: Decision, pool: PoolSnapshot | null, fallbackPool: PoolSnapshot | null, ctx: StockLiveContext | null, selectedDate: string): { html: string } {
  const code = cleanCode(d.quote?.code || d.code || "");
  const match = (x: PoolStock) => (code && x.code === code) || namesMatch(d.name, x.name);
  const today = poolBoardHit(pool, match);
  if (today) return { html: boardBadge(today.cls, today.prefix, today.row) };
  const fallback = fallbackPool && fallbackPool.date !== selectedDate ? poolBoardHit(fallbackPool, match) : null;
  if (fallback) return { html: boardBadge("history", `前${fallback.short}`, fallback.row, fallbackPool?.date) };
  const history = historicalBoardLabel(ctx?.daily || [], code, selectedDate);
  if (history) return { html: `<span class="board-badge history" title="${esc(history.title)}">${esc(history.label)}</span>` };
  return { html: `<span class="board-badge none">-</span>` };
}

function poolBoardHit(pool: PoolSnapshot | null, match: (x: PoolStock) => boolean): { cls: string; prefix: string; short: string; row: PoolStock } | null {
  if (!pool) return null;
  const down = pool.limit_down.find(match);
  if (down) return { cls: "limit-down", prefix: "跌停", short: "跌", row: down };
  const broken = pool.broken.find(match);
  if (broken) return { cls: "broken", prefix: "炸板", short: "炸", row: broken };
  const up = pool.limit_up.find(match);
  if (up) return { cls: "limit-up", prefix: "涨停", short: "板", row: up };
  return null;
}

function boardBadge(cls: string, prefix: string, row: PoolStock, date = ""): string {
  const label = row.board_label && row.board_label !== "-" ? `${prefix} ${row.board_label}` : prefix;
  const title = [row.name, date, label].filter(Boolean).join(" ");
  return `<span class="board-badge ${cls}" title="${esc(title)}">${esc(label)}</span>`;
}

function cleanCode(code: string): string {
  const digits = String(code || "").replace(/\D/g, "");
  return digits ? digits.padStart(6, "0") : "";
}

function historicalBoardLabel(daily: DailyBar[], code: string, selectedDate: string): { label: string; title: string } | null {
  const bars = daily
    .filter((x) => x.date && x.close !== null)
    .filter((x) => !selectedDate || x.date < selectedDate)
    .slice(-8);
  if (bars.length < 2) return null;
  const flags = bars.map((bar, idx) => idx > 0 && isLimitUpClose(bar, bars[idx - 1], code));
  const lastIdx = bars.length - 1;
  const recent = flags.slice(Math.max(1, flags.length - 5));
  const recentCount = recent.filter(Boolean).length;
  if (!flags[lastIdx]) {
    if (recentCount >= 2) return { label: `近5日${recentCount}板`, title: `最近5个交易日内有${recentCount}次涨停收盘` };
    return null;
  }
  let streak = 0;
  for (let i = lastIdx; i >= 1 && flags[i]; i -= 1) streak += 1;
  if (recentCount > streak) return { label: `昨 ${recent.length}天${recentCount}板`, title: `最近完成交易日涨停，近${recent.length}日${recentCount}板` };
  if (streak >= 2) return { label: `昨 ${streak}连板`, title: `最近完成交易日涨停，${streak}连板` };
  return { label: "昨 首板", title: "最近完成交易日涨停，首板" };
}

function isLimitUpClose(bar: DailyBar, prev: DailyBar, code: string): boolean {
  if (bar.close === null || prev.close === null || prev.close <= 0) return false;
  const pct = (bar.close / prev.close - 1) * 100;
  const threshold = limitUpThreshold(code);
  return pct >= threshold - 0.35;
}

function limitUpThreshold(code: string): number {
  const c = cleanCode(code);
  if (/^(300|301|688|689)/.test(c)) return 20;
  if (/^[48]/.test(c)) return 30;
  return 10;
}

function opportunityCards(items: LiveOpportunity[]): string {
  if (!items.length) {
    return `<div class="op-empty"><b>暂无低吸机会</b><span>等价格回到支撑区，或者等东财/分时数据恢复。</span></div>`;
  }
  return items.map((x) => {
    const cls = `stage-${x.stage.toLowerCase().replaceAll("_", "-")}`;
    const reason = x.reasons.slice(0, 2).join(" / ");
    const pct = x.quote?.pct_chg ?? x.pct_chg;
    return `<article class="op-card ${cls}">
      <div class="op-head"><b>${esc(x.name)}</b><span class="stage-badge ${cls}">${esc(x.stage)}</span></div>
      <div class="op-meta"><span>${esc(x.source)}</span><span>${esc(x.sector)}</span><span>${fmt(x.price)}</span><span class="${signClass(pct)}">${fmtSigned(pct)}%</span></div>
      <div class="op-zone">${esc(x.zone)}</div>
      <div class="op-trigger">${esc(x.trigger)}</div>
      <div class="op-foot"><span>score ${esc(x.score)}</span><span title="${esc(x.invalid)}">${esc(x.invalid)}</span></div>
      <small title="${esc(reason)}">${esc(reason)}</small>
    </article>`;
  }).join("");
}

function sidePanel(plan: Plan, result: StatusResult): string {
  const decisions = result.decisions;
  const warnings = decisions.flatMap((d) => d.warnings);
  const manual = decisions.flatMap((d) => d.manual_checks);
  const noTrade = decisions.filter((d) => d.action === "NO_TRADE").flatMap((d) => d.reasons);
  const marketNoTrade = Array.isArray(plan.market.global_no_trade_conditions) ? plan.market.global_no_trade_conditions.map(String) : [];
  const allowed = Array.isArray(plan.market.allowed_modes) ? plan.market.allowed_modes.map(String) : [];
  const forbidden = Array.isArray(plan.market.forbidden_modes) ? plan.market.forbidden_modes.map(String) : [];
  return `<section class="side-card health"><h2>数据健康</h2>${healthList(result)}</section>
    <section class="side-card heat"><h2>live 热板块</h2>${plateList(result)}</section>
    <section class="side-card priority"><h2>优先队列</h2>${compactList(priorityQueue(plan), 6)}</section>
    <section class="side-card promotion"><h2>可晋级观察</h2>${promotionCandidateList(decisions)}</section>
    <section class="side-card layers"><h2>交易分层</h2>${categoryLayerList(plan)}</section>
    <section class="side-card danger"><h2>全局禁买</h2>${compactList(marketNoTrade.length ? marketNoTrade : noTrade, 5)}</section>
    <section class="side-card manual"><h2>人工确认</h2>${compactList(manual, 5)}</section>
    <section class="side-card mode"><h2>模式</h2><div class="mode-line allow"><b>允许</b>${esc(allowed.slice(0, 3).join(" / "))}</div><div class="mode-line forbid"><b>禁止</b>${esc(forbidden.slice(0, 3).join(" / "))}</div></section>
    <section class="side-card ${warnings.length ? "danger" : "good"}"><h2>代码警告</h2>${warnings.length ? compactList(warnings, 4) : '<p class="ok-text">未发现 code/name 冲突</p>'}</section>`;
}

function priorityQueue(plan: Plan): string[] {
  const byName = new Map(plan.stocks.map((x) => [x.name, x]));
  const fromSummary = plan.human_action_summary.priority_next_morning
    .map((name) => byName.get(name))
    .filter((st): st is StockPlan => Boolean(st && st.category === "executable"))
    .map((st) => st.name);
  if (fromSummary.length) return fromSummary;
  return plan.stocks.filter((st) => st.category === "executable").slice(0, 6).map((st) => st.name);
}

function categoryLayerList(plan: Plan): string {
  const groups: Array<[Category, string]> = [
    ["executable", "可交易"],
    ["observe", "观察"],
    ["benchmark", "锚定"],
    ["forbidden", "禁买"]
  ];
  const rows = groups.map(([category, label]) => {
    const names = plan.stocks.filter((st) => st.category === category).map((st) => st.name);
    const text = names.length ? names.slice(0, 5).join(" / ") : "无";
    const more = names.length > 5 ? ` +${names.length - 5}` : "";
    return `<li class="layer-${category}" title="${esc(names.join(" / "))}"><b>${esc(label)} ${names.length}</b><span>${esc(text)}${esc(more)}</span></li>`;
  }).join("");
  return `<ul class="layer-list">${rows}</ul>`;
}

function healthList(result: StatusResult): string {
  return `<ul class="health-list">${result.live.health.map((x) => `<li class="${x.ok ? "ok" : "bad"}"><b>${esc(x.name)}</b><em>${x.ok ? "OK" : "BAD"}</em><span>${x.age_ms === null ? "-" : `${Math.round(x.age_ms / 1000)}s`}</span><small title="${esc(x.detail)}">${esc(x.detail)}</small></li>`).join("")}</ul>`;
}

function plateList(result: StatusResult): string {
  const plates = result.live.pool?.plates.slice(0, 6) || [];
  if (!plates.length) return '<p class="muted compact-empty">无</p>';
  return `<ul class="plate-list">${plates.map((x) => `<li><b>${esc(x.name)}</b><span class="up-num">${esc(x.limit_up_count)}</span><span class="warn-num">${esc(x.broken_count)}</span><span class="down-num">${esc(x.limit_down_count)}</span></li>`).join("")}</ul>`;
}

function promotionCandidateList(decisions: Decision[]): string {
  const candidates = decisions
    .filter((d) => d.category === "observe" && d.promotion_status === "candidate")
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  if (!candidates.length) return '<p class="muted compact-empty">无</p>';
  return `<ul class="promotion-list">${candidates.map((d) => {
    const reason = d.promotion_reason && d.promotion_reason !== "-" ? d.promotion_reason : d.first_blocker || "仅人工复核，仍 WAIT/0";
    const manual = d.next_manual_check || "人工确认是否需要未来改为 executable";
    return `<li title="${esc(reason)}"><b>${esc(d.name)}</b><span>${esc(d.setup_stage || "PROMOTE_CANDIDATE")}</span><small>${esc(reason)}；${esc(manual)}</small></li>`;
  }).join("")}</ul>`;
}

function compactList(items: string[], limit: number): string {
  const vals = uniq(items.filter((x) => String(x).trim())).slice(0, limit);
  if (!vals.length) return '<p class="muted compact-empty">无</p>';
  return `<ul class="compact-list">${vals.map((x) => `<li title="${esc(x)}">${esc(x)}</li>`).join("")}</ul>`;
}

function firstText(items: string[], fallback = ""): string {
  return uniq(items.filter((x) => String(x).trim()))[0] || fallback;
}

function fmt(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "-";
}

function fmtSigned(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}`;
}

function signClass(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "flat-num";
  if (value > 0) return "up-num";
  if (value < 0) return "down-num";
  return "flat-num";
}

function dateControlRow(date: string, action = "/", refresh: number | null = null, clockValue: string | null = null): string {
  const value = clockValue || new Date().toLocaleString("zh-CN", { hour12: false });
  return `<div class="date-control-row"><span class="time" data-live-clock>${esc(value)}</span>${dateForm(date, action, refresh)}</div>`;
}

function dateForm(date: string, action = "/", refresh: number | null = null): string {
  const refreshSelect = refresh === null ? "" : `<select name="refresh" title="行情刷新频次" onchange="this.form.submit()">${[2, 5, 10, 15, 30].map((x) => `<option value="${x}"${x === refresh ? " selected" : ""}>${x}s</option>`).join("")}</select>`;
  return `<form method="get" action="${esc(action)}" class="date-form"><input type="date" name="date" value="${esc(date)}">${refreshSelect}<button type="submit">切换日期</button></form>`;
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function page(title: string, body: string, refresh = 0, redirectUrl = ""): string {
  const refreshMeta = redirectUrl ? `<meta http-equiv="refresh" content="${refresh};url=${esc(redirectUrl)}">` : refresh ? `<meta http-equiv="refresh" content="${refresh}">` : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">${refreshMeta}<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${styleBlock()}${scriptBlock()}</head>${body}</html>`;
}

function scriptBlock(): string {
  return `<script>
document.addEventListener("DOMContentLoaded", () => {
  const clocks = Array.from(document.querySelectorAll("[data-live-clock]"));
  const tickClock = () => {
    const now = new Date().toLocaleString("zh-CN", { hour12: false });
    clocks.forEach((el) => { el.textContent = now; });
  };
  tickClock();
  setInterval(tickClock, 1000);
  initDashboardSidePanel();
  initSignalLog();
});

function initDashboardSidePanel() {
  const main = document.querySelector("[data-dashboard-main]");
  const panel = document.querySelector("[data-side-panel]");
  const button = document.querySelector("[data-side-toggle]");
  const label = document.querySelector("[data-side-toggle-text]");
  if (!main || !panel || !button) return;
  const key = "mt-dashboard-side-collapsed";
  const setCollapsed = (collapsed) => {
    main.classList.toggle("side-collapsed", collapsed);
    panel.classList.toggle("collapsed", collapsed);
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute("title", collapsed ? "展开侧栏" : "折叠侧栏");
    if (label) label.textContent = collapsed ? "展开" : "折叠";
    try { localStorage.setItem(key, collapsed ? "1" : "0"); } catch (_) {}
  };
  let initial = false;
  try { initial = localStorage.getItem(key) === "1"; } catch (_) {}
  setCollapsed(initial);
  button.addEventListener("click", () => setCollapsed(!panel.classList.contains("collapsed")));
}

function initSignalLog() {
  const root = document.querySelector("[data-log-page]");
  if (!root) return;
  const actionOrder = ["SELL", "REDUCE", "BUY_CONFIRM", "BUY_SMALL", "HOLD", "WAIT", "NO_TRADE"];
  const actionClass = { SELL: "sell", REDUCE: "reduce", BUY_CONFIRM: "buy-confirm", BUY_SMALL: "buy-small", HOLD: "hold", WAIT: "wait", NO_TRADE: "no-trade" };
  const date = root.getAttribute("data-date") || "";
  const refresh = Math.max(2, Number(root.getAttribute("data-refresh") || 5));
  const forcedPhase = root.getAttribute("data-phase") || "";
  const key = "mt-signal-log:" + date + ":" + (forcedPhase || "auto");
  const listEl = root.querySelector("[data-timeline-list]");
  const gridEl = root.querySelector("[data-log-grid]");
  const summaryEl = root.querySelector("[data-log-summary]");
  const errorEl = root.querySelector("[data-log-error]");
  const countEl = root.querySelector("[data-log-count]");
  const scrubber = root.querySelector("[data-scrubber]");
  const clearBtn = root.querySelector("[data-clear-log]");
  let history = readHistory();
  let selected = Math.max(0, history.length - 1);

  const initialNode = document.getElementById("initial-status-json");
  if (initialNode && initialNode.textContent) {
    try { ingest(JSON.parse(initialNode.textContent), true); } catch (err) { showError(err); }
  }
  render();
  setInterval(poll, refresh * 1000);
  poll();

  if (scrubber) {
    scrubber.addEventListener("input", () => {
      selected = Number(scrubber.value || 0);
      render();
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      history = [];
      selected = 0;
      localStorage.removeItem(key);
      if (initialNode && initialNode.textContent) {
        try { ingest(JSON.parse(initialNode.textContent), true); } catch (err) { showError(err); }
      }
      render();
    });
  }

  function poll() {
    const url = "/api/status?date=" + encodeURIComponent(date) + (forcedPhase ? "&phase=" + encodeURIComponent(forcedPhase) : "");
    fetch(url, { headers: { accept: "application/json" }, cache: "no-store" })
      .then((r) => r.ok ? r.json() : r.text().then((t) => Promise.reject(new Error(t))))
      .then((status) => { errorEl.textContent = ""; ingest(status, false); render(); })
      .catch(showError);
  }

  function ingest(status, preferDedupe) {
    if (!status || !Array.isArray(status.decisions)) return;
    const sig = signature(status);
    const last = history[history.length - 1];
    if (preferDedupe && last && last.signature === sig) return;
    const entry = { ts: new Date().toLocaleTimeString("zh-CN", { hour12: false }), signature: sig, changed: !last || last.signature !== sig, status };
    history.push(entry);
    if (history.length > 240) history = history.slice(history.length - 240);
    selected = history.length - 1;
    localStorage.setItem(key, JSON.stringify(history));
  }

  function readHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function signature(status) {
    return String(status.phase || "") + "|" + status.decisions.map((d) => [d.name, d.action, firstReason(d), quoteSig(d.quote)].join(":")).join("|");
  }

  function quoteSig(q) {
    if (!q) return "-";
    return [num(q.price), num(q.pct_chg), num(q.open)].join("/");
  }

  function render() {
    if (!history.length) {
      listEl.innerHTML = "<div class='timeline-empty'>等待第一条刷新记录。</div>";
      gridEl.innerHTML = "";
      summaryEl.innerHTML = "";
      if (countEl) countEl.textContent = "0 snapshots";
      return;
    }
    selected = Math.min(Math.max(selected, 0), history.length - 1);
    if (scrubber) {
      scrubber.max = String(history.length - 1);
      scrubber.value = String(selected);
    }
    if (countEl) countEl.textContent = history.length + " snapshots";
    listEl.innerHTML = history.map((entry, idx) => timelineItem(entry, idx)).reverse().join("");
    Array.from(listEl.querySelectorAll("[data-log-index]")).forEach((btn) => {
      btn.addEventListener("click", () => { selected = Number(btn.getAttribute("data-log-index")); render(); });
    });
    renderDetail(history[selected], history[selected - 1]);
  }

  function timelineItem(entry, idx) {
    const counts = countActions(entry.status.decisions);
    const chips = actionOrder.filter((a) => counts[a]).map((a) => "<span class='mini-pill " + (actionClass[a] || "") + "'>" + a + "<b>" + counts[a] + "</b></span>").join("");
    return "<button type='button' class='timeline-item " + (idx === selected ? "active" : "") + (entry.changed ? " changed" : "") + "' data-log-index='" + idx + "'><span><b>" + escJs(entry.ts) + "</b><em>" + escJs(entry.status.phase || "") + "</em></span><small>" + (entry.changed ? "changed" : "same") + "</small><div>" + chips + "</div></button>";
  }

  function renderDetail(entry, prev) {
    const status = entry.status;
    const counts = countActions(status.decisions);
    const changes = prev ? changedRows(status.decisions, prev.status.decisions) : [];
    summaryEl.innerHTML = "<div><b>" + escJs(status.generated_at || entry.ts) + "</b><span>phase " + escJs(status.phase || "") + " | provider " + escJs(status.provider || "") + " | " + escJs(status.elapsed_ms || 0) + "ms</span></div>" +
      "<div class='action-counts'>" + actionOrder.filter((a) => counts[a]).map((a) => "<span class='mini-pill " + (actionClass[a] || "") + "'>" + a + "<b>" + counts[a] + "</b></span>").join("") + "</div>" +
      (changes.length ? "<p class='change-line'>" + changes.map(escJs).join("；") + "</p>" : "<p class='change-line muted'>本帧动作无变化。</p>");
    gridEl.innerHTML = "<table class='log-table'><thead><tr><th>标的</th><th>动作</th><th>涨跌</th><th>仓位</th><th>主因</th><th>规则轨迹</th></tr></thead><tbody>" +
      status.decisions.map((d) => "<tr class='" + (actionClass[d.action] || "") + "'><td><b>" + escJs(d.name) + "</b><small>" + escJs((d.quote && d.quote.code) || d.code || "") + "</small></td><td><span class='row-action " + (actionClass[d.action] || "") + "'>" + escJs(d.action) + "</span></td><td class='" + signClassJs(d.quote && d.quote.pct_chg) + "'>" + signed(d.quote && d.quote.pct_chg) + "%</td><td>" + escJs(d.position_pct) + "%</td><td>" + escJs(firstReason(d)) + "</td><td>" + traceHtml(d.trace || []) + "</td></tr>").join("") +
      "</tbody></table>";
  }

  function traceHtml(trace) {
    return "<div class='trace-line'>" + trace.map((s) => "<span class='trace-step " + escJs(s.status || "") + "' title='" + escJs(s.detail || "") + "'><b>" + escJs(s.label || "") + "</b>" + escJs(s.detail || "") + "</span>").join("") + "</div>";
  }

  function changedRows(nowRows, prevRows) {
    const prevByName = {};
    prevRows.forEach((d) => { prevByName[d.name] = d; });
    return nowRows.filter((d) => prevByName[d.name] && prevByName[d.name].action !== d.action).map((d) => d.name + ": " + prevByName[d.name].action + " -> " + d.action);
  }

  function countActions(decisions) {
    const counts = {};
    actionOrder.forEach((a) => { counts[a] = 0; });
    decisions.forEach((d) => { counts[d.action] = (counts[d.action] || 0) + 1; });
    return counts;
  }

  function firstReason(d) {
    const arr = (d.warnings && d.warnings.length ? d.warnings : d.reasons) || [];
    return arr[0] || "";
  }

  function showError(err) {
    if (errorEl) errorEl.textContent = String(err && err.message ? err.message : err);
  }

  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : "-";
  }

  function signed(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return "-";
    return (n > 0 ? "+" : "") + n.toFixed(2);
  }

  function signClassJs(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return "flat-num";
    return n > 0 ? "up-num" : n < 0 ? "down-num" : "flat-num";
  }

  function escJs(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
}
</script>`;
}

function styleBlock(): string {
  return `<style>
:root{--bg:#eef2f6;--panel:#fff;--panel2:#f8fafc;--text:#101828;--muted:#475467;--line:#b8c2cc;--line-soft:#e4e7ec;--up:#b42318;--down:#067647;--warn:#a15c07;--blue:#175cd3;--gray:#344054;--disabled:#667085}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;padding:8px;background:var(--bg);color:var(--text);font:12px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",Arial,sans-serif;overflow:hidden}.intake-body{overflow:auto}.dashboard-shell,.review-shell,.log-shell{height:calc(100vh - 16px);display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:6px}.dashboard-shell{grid-template-rows:auto auto auto minmax(0,1fr)}header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0}.topbar{min-height:48px;padding:7px 10px;border:1px solid #cfd6dd;border-radius:8px;background:#fff;box-shadow:0 8px 24px rgba(16,24,40,.06)}h1{margin:0;font-size:20px;line-height:1.05;font-weight:950;letter-spacing:0}.muted{color:var(--muted);margin:2px 0 0}.right{text-align:right}.time{font-size:13px;font-weight:900;margin-bottom:3px;color:#111827;font-variant-numeric:tabular-nums}.links a{color:var(--blue);text-decoration:none;margin-left:6px;font-weight:900;border:1px solid #c7d7fe;background:#eff4ff;border-radius:6px;padding:2px 6px}.date-form{display:flex;justify-content:flex-end;align-items:center;gap:6px;margin:0 0 5px}.date-form input,.date-form select{background:var(--panel);border:1px solid var(--line);color:var(--text);border-radius:6px;padding:4px 6px;height:26px;font-weight:800}.date-form select{min-width:60px}.tabs{display:flex;align-items:center;gap:6px;min-height:29px}.tabs a{height:28px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);background:#fff;color:var(--gray);border-radius:6px;padding:0 11px;text-decoration:none;font-weight:900}.tabs a.active{background:var(--text);border-color:var(--text);color:#fff}button,.button-link{cursor:pointer;border:1px solid #164caa;background:var(--blue);color:#fff;border-radius:6px;padding:4px 8px;height:26px;font-weight:900;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.button-link.secondary{border-color:var(--line);background:#fff;color:var(--gray)}.danger-button{border-color:#b42318;background:#b42318;color:#fff}.intake-center{min-height:420px;display:flex;align-items:center;justify-content:center}.missing-plan{width:min(560px,100%);text-align:center}.panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px}.upload-box{border:1px dashed var(--line);border-radius:8px;padding:12px;background:var(--panel2)}.upload-box input{display:block;width:100%;color:var(--text)}textarea{display:block;width:100%;resize:vertical;background:#fff;border:1px solid var(--line);border-radius:8px;color:var(--text);padding:12px;margin:10px 0;font:13px/1.5 Consolas,"Microsoft YaHei",monospace}.notice{border-radius:8px;padding:10px 12px;margin:12px 0;background:var(--panel);border:1px solid var(--line)}.notice.bad{background:#fff1f0;border-color:#fecdca;color:var(--up)}.result{max-width:720px;margin:40px auto}.market-strip{display:grid;grid-template-columns:80px minmax(190px,1.2fr) 78px 68px 78px minmax(330px,1.5fr);gap:6px;min-height:44px}.market-strip>div{background:linear-gradient(180deg,#fff,#f9fbfd);border:1px solid var(--line);border-top:4px solid #98a2b3;border-radius:7px;padding:5px 7px;min-width:0;overflow:hidden;box-shadow:0 5px 14px rgba(16,24,40,.04)}.market-strip>div:nth-child(3){border-top-color:var(--up)}.market-strip>div:nth-child(4){border-top-color:var(--warn)}.market-strip>div:nth-child(5){border-top-color:var(--down)}.market-strip>div:nth-child(6){border-top-color:var(--blue)}.market-strip span{display:block;color:var(--muted);font-size:11px;font-weight:800}.market-strip b{display:block;margin-top:1px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.action-counts{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.mini-pill{border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:3px 6px;line-height:1;font-weight:900}.mini-pill b{display:inline;margin-left:5px;color:inherit;opacity:.78}.dashboard-main{min-height:0;display:grid;grid-template-columns:minmax(820px,1fr) 310px;gap:6px}.table-panel,.side-panel,.markdown-panel,.timeline-panel,.log-detail{min-height:0;background:var(--panel);border:1px solid var(--line);border-radius:7px;overflow:hidden;box-shadow:0 8px 24px rgba(16,24,40,.05)}.plan-panel{display:grid;grid-template-rows:auto minmax(0,1fr)}.decision-wrap{min-height:0;overflow:auto;scrollbar-gutter:stable}.live-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:6px;border-bottom:1px solid var(--line)}.op-card{min-height:102px;border:1px solid var(--line);border-left:6px solid var(--gray);border-radius:7px;background:#fff;padding:6px;display:grid;grid-template-rows:auto auto auto auto auto 1fr;gap:2px;overflow:hidden}.op-card.stage-buy-test{border-left-color:var(--up);background:#fff1f0}.op-card.stage-confirm,.op-card.stage-enter-zone{border-left-color:#c2410c;background:#fff7ed}.op-card.stage-wait-low{border-left-color:var(--blue);background:#eff4ff}.op-card.stage-no-touch{border-left-color:#98a2b3;background:#f8fafc}.op-head,.op-meta,.op-foot{display:flex;align-items:center;justify-content:space-between;gap:5px;min-width:0}.op-head b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.op-head span{font-weight:950;font-size:10px;border:1px solid currentColor;border-radius:999px;padding:1px 5px}.op-meta span{font-size:10px;color:var(--muted);font-weight:900;white-space:nowrap}.op-zone{font-weight:950;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.op-trigger{color:var(--gray);font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.op-foot span{font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.op-card small{color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.op-empty{height:102px;grid-column:1/-1;display:flex;align-items:center;justify-content:center;flex-direction:column;border:1px dashed var(--line);border-radius:7px;color:var(--muted);background:#fff}.decision-table,.log-table{width:100%;border-collapse:collapse;table-layout:fixed}.decision-table{height:auto;min-height:100%}.log-table{height:100%}.decision-table th,.log-table th{color:var(--gray);font-size:11px;font-weight:900;text-align:left;padding:5px 6px;border-bottom:1px solid var(--line);background:#e9eef5;position:sticky;top:0;z-index:2}.decision-table td,.log-table td{color:var(--text);padding:4px 6px;border-bottom:1px solid var(--line-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}.decision-table tbody tr{height:30px}.decision-table tbody tr:nth-child(even),.log-table tbody tr:nth-child(even){background:#fafcff}.decision-table tbody tr.buy-confirm,.log-table tbody tr.buy-confirm{background:#ffe7e3}.decision-table tbody tr.buy-small,.log-table tbody tr.buy-small{background:#fff1e6}.decision-table tbody tr.reduce,.log-table tbody tr.reduce{background:#fff7d6}.decision-table tbody tr.sell,.log-table tbody tr.sell{background:#dcfae6}.decision-table tbody tr.wait,.log-table tbody tr.wait{background:#f8fafc}.decision-table tbody tr.no-trade,.log-table tbody tr.no-trade{background:#eef2f6;color:#667085}.decision-table tbody tr.buy-confirm td:first-child,.decision-table tbody tr.buy-small td:first-child,.log-table tbody tr.buy-confirm td:first-child,.log-table tbody tr.buy-small td:first-child{box-shadow:inset 5px 0 0 var(--up)}.decision-table tbody tr.sell td:first-child,.log-table tbody tr.sell td:first-child{box-shadow:inset 5px 0 0 var(--down)}.decision-table tbody tr.reduce td:first-child,.log-table tbody tr.reduce td:first-child{box-shadow:inset 5px 0 0 var(--warn)}.decision-table tbody tr.no-trade td:first-child,.log-table tbody tr.no-trade td:first-child{box-shadow:inset 5px 0 0 #98a2b3}.decision-table th:nth-child(1),.decision-table td:nth-child(1){width:88px}.decision-table th:nth-child(2),.decision-table td:nth-child(2){width:138px}.decision-table th:nth-child(3),.decision-table td:nth-child(3){width:116px}.decision-table th:nth-child(4),.decision-table td:nth-child(4),.decision-table th:nth-child(5),.decision-table td:nth-child(5),.decision-table th:nth-child(6),.decision-table td:nth-child(6),.decision-table th:nth-child(7),.decision-table td:nth-child(7){width:58px}.decision-table small,.log-table small{display:block;color:var(--muted);font-size:10px;line-height:1.1;overflow:hidden;text-overflow:ellipsis}.num{text-align:right;font-variant-numeric:tabular-nums}.up-num{color:var(--up)!important;font-weight:950}.down-num{color:var(--down)!important;font-weight:950}.warn-num{color:var(--warn)!important;font-weight:950}.flat-num{color:var(--gray)}.row-action{display:inline-block;min-width:72px;text-align:center;border:1px solid currentColor;border-radius:6px;padding:2px 4px;font-weight:950;font-size:10px}.side-panel{padding:7px;display:grid;grid-template-rows:auto auto auto auto auto minmax(0,1fr);gap:6px;overflow:auto}.side-panel section{min-height:0;border-bottom:1px solid var(--line-soft);padding-bottom:4px;overflow:visible}.side-panel h2{color:var(--text);font-size:12px;margin:0 0 4px;border-left:4px solid var(--blue);padding-left:7px;line-height:1.2}.compact-list{margin:0;padding:0;list-style:none;color:var(--text)}.compact-list li{margin:0 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.compact-empty{margin:0}.health-list,.plate-list{list-style:none;margin:0;padding:0}.health-list li{display:grid;grid-template-columns:74px 32px minmax(0,1fr);gap:4px;align-items:center;margin:0 0 3px}.health-list b{white-space:nowrap}.health-list span{font-weight:950;text-align:right}.health-list small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted)}.health-list li.ok b,.health-list li.ok span{color:var(--down)}.health-list li.bad b,.health-list li.bad span{color:var(--up)}.plate-list li{display:grid;grid-template-columns:minmax(0,1fr) 30px 30px 30px;gap:4px;margin:0 0 3px}.plate-list b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mode-line{margin:0 0 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text)}.mode-line b{color:var(--muted);margin-right:8px}.ok-text{color:var(--down);margin:0;font-weight:900}.review-main{min-height:0;display:grid;grid-template-columns:330px minmax(0,1fr);gap:8px}.review-tools{min-height:0;overflow:auto}.review-tools form{margin:0 0 10px}.review-tools h2{font-size:13px;margin:12px 0 8px;border-left:4px solid var(--blue);padding-left:7px}.review-tools h2:first-child{margin-top:0}.review-input{min-height:150px}.markdown-body{height:100%;overflow:auto;padding:18px 22px;color:var(--text);font-size:14px;line-height:1.62}.markdown-body h1{font-size:24px;margin:0 0 14px;padding-bottom:8px;border-bottom:2px solid var(--line)}.markdown-body h2{font-size:18px;margin:22px 0 10px;border-left:5px solid var(--blue);padding-left:10px}.markdown-body h3{font-size:15px;margin:18px 0 8px}.markdown-body h4{font-size:14px;margin:14px 0 6px}.markdown-body p{margin:8px 0}.markdown-body ul,.markdown-body ol{margin:8px 0 10px 22px;padding:0}.markdown-body li{margin:3px 0}.markdown-body hr{border:0;border-top:1px solid var(--line);margin:16px 0}.markdown-body code{background:#eef2f6;border:1px solid #d0d5dd;border-radius:4px;padding:1px 4px;color:#344054}.markdown-body pre{white-space:pre-wrap;background:#111827;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#fef3c7;overflow:auto}.markdown-body pre code{background:transparent;border:0;color:inherit;padding:0}.md-table-wrap{overflow:auto;margin:10px 0 16px;border:1px solid var(--line);border-radius:7px}.markdown-body table{width:100%;border-collapse:collapse;min-width:680px}.markdown-body th,.markdown-body td{border-bottom:1px solid var(--line-soft);border-right:1px solid var(--line-soft);padding:7px 8px;vertical-align:top}.markdown-body th{background:#e9eef5;text-align:left;color:var(--gray);font-weight:950}.markdown-body tr:nth-child(even) td{background:#fafcff}.markdown-body td:last-child,.markdown-body th:last-child{border-right:0}.empty-review{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--muted);text-align:center}.log-main{min-height:0;display:grid;grid-template-columns:350px minmax(0,1fr);gap:8px}.timeline-panel{padding:10px;display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.timeline-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.timeline-head b{display:block;font-size:14px}.timeline-head span{display:block;color:var(--muted);font-weight:800}.timeline-range{width:100%;accent-color:var(--blue)}.timeline-list{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:6px}.timeline-item{height:auto;min-height:58px;display:block;text-align:left;border:1px solid var(--line);background:#fff;color:var(--text);border-radius:7px;padding:7px}.timeline-item.active{border-color:var(--blue);box-shadow:inset 4px 0 0 var(--blue)}.timeline-item.changed{background:#fffdf5}.timeline-item span{display:flex;align-items:center;justify-content:space-between;gap:8px}.timeline-item em{font-style:normal;color:var(--muted);font-weight:900}.timeline-item small{display:block;color:var(--muted);margin:2px 0 5px}.timeline-empty{color:var(--muted);padding:12px}.log-detail{padding:10px;display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.log-summary{border:1px solid var(--line-soft);background:var(--panel2);border-radius:7px;padding:8px}.log-summary>div:first-child{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}.log-summary span{color:var(--muted);font-weight:800}.change-line{margin:6px 0 0;color:var(--blue);font-weight:900}.log-error{color:var(--up);font-weight:900;min-height:14px}.log-grid{min-height:0;overflow:auto}.log-table th:nth-child(1),.log-table td:nth-child(1){width:150px}.log-table th:nth-child(2),.log-table td:nth-child(2){width:96px}.log-table th:nth-child(3),.log-table td:nth-child(3){width:70px;text-align:right}.log-table th:nth-child(4),.log-table td:nth-child(4){width:70px;text-align:right}.log-table th:nth-child(5),.log-table td:nth-child(5){width:220px}.trace-line{display:flex;gap:4px;overflow:hidden}.trace-step{display:inline-flex;align-items:center;gap:4px;max-width:170px;border:1px solid var(--line);border-radius:999px;background:#fff;padding:2px 6px;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.trace-step b{color:var(--gray)}.trace-step.pass{border-color:#86efac;background:#dcfae6;color:var(--down)}.trace-step.wait,.trace-step.manual{border-color:#c7d7fe;background:#eff4ff;color:var(--blue)}.trace-step.block{border-color:#fca5a5;background:#ffe7e3;color:var(--up)}.sell{border-color:#abefc6!important;color:var(--down)}.reduce{border-color:#fedf89!important;color:var(--warn)}.buy-confirm{border-color:#fecdca!important;color:var(--up)}.buy-small{border-color:#fed7aa!important;color:#c2410c}.hold{border-color:#b2ccff!important;color:var(--blue)}.wait{border-color:#cfd6dd!important;color:var(--gray)}.no-trade{border-color:#d0d5dd!important;color:var(--disabled)}.mini-pill.sell{background:#dcfae6;color:var(--down);border-color:#86efac}.mini-pill.reduce{background:#fff7d6;color:var(--warn);border-color:#facc15}.mini-pill.buy-confirm{background:#ffe7e3;color:var(--up);border-color:#fca5a5}.mini-pill.buy-small{background:#fff1e6;color:#c2410c;border-color:#fdba74}.mini-pill.hold{background:#eff4ff;color:var(--blue);border-color:#b2ccff}.row-action.sell{background:var(--down);border-color:var(--down)!important;color:#fff}.row-action.reduce{background:var(--warn);border-color:var(--warn)!important;color:#fff}.row-action.buy-confirm{background:var(--up);border-color:var(--up)!important;color:#fff}.row-action.buy-small{background:#c2410c;border-color:#c2410c!important;color:#fff}.row-action.hold{background:var(--blue);border-color:var(--blue)!important;color:#fff}.row-action.wait{background:var(--gray);border-color:var(--gray)!important;color:#fff}.row-action.no-trade{background:#eef2f6;border-color:#cfd6dd!important;color:#344054}.error-box{background:var(--panel);border:1px solid #fecdca;border-radius:8px;padding:16px}pre{white-space:pre-wrap;background:#111827;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#fef3c7}@media(max-width:1000px){body{overflow:auto}.dashboard-shell,.review-shell,.log-shell{height:auto}.market-strip{grid-template-columns:1fr 1fr}.dashboard-main,.review-main,.log-main{grid-template-columns:1fr}.side-panel{display:block}.markdown-panel{height:70vh}.log-detail{min-height:70vh}.live-board{grid-template-columns:1fr}}
.dashboard-shell{grid-template-rows:auto auto auto auto minmax(0,1fr)}.dashboard-subtabs{display:flex;gap:6px;min-height:28px}.dashboard-subtabs a{height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);background:#fff;color:var(--gray);border-radius:6px;padding:0 10px;text-decoration:none;font-weight:950}.dashboard-subtabs a.active{background:#0f172a;border-color:#0f172a;color:#fff}.radar-panel,.data-panel{min-height:0;overflow:hidden}.radar-layout{height:100%;min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr);gap:6px;padding:6px}.radar-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.pool-grid{min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.pool-table-panel{min-height:0;overflow:auto;border:1px solid var(--line-soft);border-radius:7px;background:#fff}.pool-table-panel h2{position:sticky;top:0;z-index:1;margin:0;padding:6px 7px;background:#e9eef5;color:var(--text);font-size:12px;border-bottom:1px solid var(--line)}.pool-table-panel h2 b{float:right}.pool-table{width:100%;border-collapse:collapse;table-layout:fixed}.pool-table td{padding:5px 6px;border-bottom:1px solid var(--line-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pool-table td:nth-child(2){width:58px;text-align:right}.pool-table td:nth-child(3){width:76px}.pool-table small{display:block;color:var(--muted);font-size:10px;line-height:1.1}.data-grid{height:100%;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:8px;overflow:auto}.data-grid section{min-height:0;border:1px solid var(--line-soft);border-radius:7px;background:#fff;padding:8px;overflow:auto}.data-grid h2{font-size:12px;margin:0 0 7px;border-left:4px solid var(--blue);padding-left:7px}.pool-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.pool-summary b{grid-column:1/-1;font-size:13px}.pool-summary span{border:1px solid var(--line-soft);border-radius:6px;background:#f8fafc;padding:6px;font-weight:950}.mini-pill.fallback{background:#eef2f6;color:#344054;border-color:#cfd6dd}
.side-panel{padding:6px;display:flex;flex-direction:column;gap:6px;overflow:auto;background:#f8fafc}.side-panel .side-card{flex:0 0 auto;border:1px solid var(--line-soft);border-left:5px solid var(--blue);border-radius:7px;background:#fff;padding:6px;overflow:hidden}.side-panel .side-card h2{margin:0 0 5px;padding:0;border:0;color:var(--text);font-size:12px;line-height:1.15;font-weight:950}.side-card.health{border-left-color:var(--gray)}.side-card.heat{border-left-color:var(--blue)}.side-card.danger{border-left-color:var(--up);background:#fff7f6}.side-card.manual{border-left-color:var(--warn);background:#fffaf0}.side-card.good{border-left-color:var(--down);background:#f6fef9}.side-card.mode{border-left-color:#475467}.health-list{display:flex;flex-direction:column;gap:4px}.health-list li{display:grid;grid-template-columns:minmax(0,1fr) 30px 34px;gap:4px;align-items:center;margin:0;padding:5px;border:1px solid var(--line-soft);border-radius:6px;background:#fff}.health-list li.ok{border-color:#abefc6;background:#f6fef9}.health-list li.bad{border-color:#fecdca;background:#fff1f0}.health-list b{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text)}.health-list em{font-style:normal;text-align:center;border-radius:999px;padding:1px 4px;font-size:9px;font-weight:950}.health-list li.ok em{background:#067647;color:#fff}.health-list li.bad em{background:#b42318;color:#fff}.health-list span{font-weight:950;text-align:right;font-variant-numeric:tabular-nums;color:var(--gray)}.health-list small{grid-column:1/-1;color:var(--muted);white-space:normal;overflow:visible;text-overflow:clip;line-height:1.2;word-break:break-word}.compact-list{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}.compact-list li{margin:0;padding:5px 6px;border:1px solid var(--line-soft);border-radius:6px;background:#fff;white-space:normal;overflow:visible;text-overflow:clip;line-height:1.24;word-break:break-word}.side-card.danger .compact-list li{border-color:#fecdca;background:#fff1f0;color:#7a271a}.side-card.manual .compact-list li{border-color:#fedf89;background:#fff7d6;color:#713b12}.plate-list li{padding:4px 5px;border:1px solid var(--line-soft);border-radius:6px;background:#fff}.mode-line{margin:0 0 5px;padding:5px 6px;border-radius:6px;white-space:normal;overflow:visible;text-overflow:clip;line-height:1.25;word-break:break-word}.mode-line.allow{background:#f6fef9;border:1px solid #abefc6;color:#05603a}.mode-line.forbid{background:#fff1f0;border:1px solid #fecdca;color:#7a271a}.mode-line b{display:inline-block;margin-right:6px}.ok-text{margin:0;padding:6px;border:1px solid #abefc6;background:#f6fef9;border-radius:6px;color:var(--down);font-weight:950}.decision-table th:nth-child(1),.decision-table td:nth-child(1){width:82px}.decision-table th:nth-child(2),.decision-table td:nth-child(2){width:126px}.decision-table th:nth-child(3),.decision-table td:nth-child(3){width:102px}.decision-table th:nth-child(4),.decision-table td:nth-child(4){width:88px}.decision-table th:nth-child(5),.decision-table td:nth-child(5),.decision-table th:nth-child(6),.decision-table td:nth-child(6),.decision-table th:nth-child(7),.decision-table td:nth-child(7),.decision-table th:nth-child(8),.decision-table td:nth-child(8){width:56px}.board-badge{display:inline-flex;align-items:center;justify-content:center;max-width:82px;min-width:28px;border:1px solid #d0d5dd;border-radius:999px;background:#f8fafc;color:#344054;padding:2px 5px;font-size:10px;font-weight:950;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.board-badge.limit-up{background:#ffe7e3;border-color:#fca5a5;color:var(--up)}.board-badge.broken{background:#fff7d6;border-color:#fedf89;color:var(--warn)}.board-badge.limit-down{background:#dcfae6;border-color:#abefc6;color:var(--down)}.board-badge.history{background:#eff4ff;border-color:#b2ccff;color:var(--blue)}.board-badge.none{color:#98a2b3;background:#fff}
.stage-badge.stage-buy-test{background:var(--up);border-color:var(--up);color:#fff}.stage-badge.stage-confirm{background:#c2410c;border-color:#c2410c;color:#fff}.stage-badge.stage-enter-zone{background:var(--blue);border-color:var(--blue);color:#fff}.stage-badge.stage-wait-low{background:#eff4ff;border-color:#b2ccff;color:var(--blue)}.stage-badge.stage-no-touch{background:#eef2f6;border-color:#cfd6dd;color:#344054}
.decision-table-enhanced{min-width:1360px}.decision-table-enhanced .stage-badge{display:inline-flex;align-items:center;justify-content:center;min-width:66px;max-width:86px;border:1px solid currentColor;border-radius:999px;padding:2px 5px;font-size:10px;font-weight:950;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.decision-table-enhanced .buy-zone{font-weight:950;color:var(--text)}.decision-table-enhanced th:nth-child(1),.decision-table-enhanced td:nth-child(1){width:78px}.decision-table-enhanced th:nth-child(2),.decision-table-enhanced td:nth-child(2){width:118px}.decision-table-enhanced th:nth-child(3),.decision-table-enhanced td:nth-child(3){width:86px}.decision-table-enhanced th:nth-child(4),.decision-table-enhanced td:nth-child(4){width:78px}.decision-table-enhanced th:nth-child(5),.decision-table-enhanced td:nth-child(5),.decision-table-enhanced th:nth-child(6),.decision-table-enhanced td:nth-child(6),.decision-table-enhanced th:nth-child(7),.decision-table-enhanced td:nth-child(7),.decision-table-enhanced th:nth-child(8),.decision-table-enhanced td:nth-child(8){width:54px}.decision-table-enhanced th:nth-child(9),.decision-table-enhanced td:nth-child(9){width:82px}.decision-table-enhanced th:nth-child(10),.decision-table-enhanced td:nth-child(10){width:108px}.decision-table-enhanced th:nth-child(11),.decision-table-enhanced td:nth-child(11){width:96px}.decision-table-enhanced th:nth-child(12),.decision-table-enhanced td:nth-child(12){width:112px}.decision-table-enhanced th:nth-child(13),.decision-table-enhanced td:nth-child(13){width:76px}.decision-table-enhanced th:nth-child(14),.decision-table-enhanced td:nth-child(14){width:176px}.decision-table-enhanced th:nth-child(15),.decision-table-enhanced td:nth-child(15){width:112px}.stage-badge.stage-bench{background:#eef2f6;border-color:#cfd6dd;color:#344054}.stage-badge.stage-observe{background:#fff7d6;border-color:#fedf89;color:#713b12}.stage-badge.stage-forbid,.stage-badge.stage-no-touch{background:#fff1f0;border-color:#fecdca;color:#b42318}.stage-badge.stage-no-data{background:#f8fafc;border-color:#d0d5dd;color:#667085}
.decision-table-enhanced{min-width:1580px}.decision-table-enhanced th:nth-child(1),.decision-table-enhanced td:nth-child(1){width:78px}.decision-table-enhanced th:nth-child(2),.decision-table-enhanced td:nth-child(2){width:116px}.decision-table-enhanced th:nth-child(3),.decision-table-enhanced td:nth-child(3){width:92px}.decision-table-enhanced th:nth-child(4),.decision-table-enhanced td:nth-child(4){width:94px}.decision-table-enhanced th:nth-child(5),.decision-table-enhanced td:nth-child(5){width:78px}.decision-table-enhanced th:nth-child(6),.decision-table-enhanced td:nth-child(6),.decision-table-enhanced th:nth-child(7),.decision-table-enhanced td:nth-child(7),.decision-table-enhanced th:nth-child(8),.decision-table-enhanced td:nth-child(8),.decision-table-enhanced th:nth-child(9),.decision-table-enhanced td:nth-child(9){width:54px}.decision-table-enhanced th:nth-child(10),.decision-table-enhanced td:nth-child(10){width:82px}.decision-table-enhanced th:nth-child(11),.decision-table-enhanced td:nth-child(11),.decision-table-enhanced th:nth-child(12),.decision-table-enhanced td:nth-child(12){width:104px}.decision-table-enhanced th:nth-child(13),.decision-table-enhanced td:nth-child(13){width:112px}.decision-table-enhanced th:nth-child(14),.decision-table-enhanced td:nth-child(14),.decision-table-enhanced th:nth-child(15),.decision-table-enhanced td:nth-child(15){width:70px}.decision-table-enhanced th:nth-child(16),.decision-table-enhanced td:nth-child(16){width:176px}.decision-table-enhanced th:nth-child(17),.decision-table-enhanced td:nth-child(17){width:112px}.side-card.priority{border-left-color:#c2410c;background:#fff7ed}.side-card.layers{border-left-color:#175cd3;background:#f8fbff}.layer-list{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}.layer-list li{display:grid;grid-template-columns:58px minmax(0,1fr);gap:6px;align-items:start;margin:0;padding:5px 6px;border:1px solid var(--line-soft);border-radius:6px;background:#fff;line-height:1.2}.layer-list b{font-size:10px;color:var(--gray);white-space:nowrap}.layer-list span{min-width:0;word-break:break-word}.layer-list .layer-executable{border-color:#fca5a5;background:#fff1f0}.layer-list .layer-observe{border-color:#fedf89;background:#fff7d6}.layer-list .layer-benchmark{border-color:#cfd6dd;background:#f8fafc}.layer-list .layer-forbidden{border-color:#fecdca;background:#fff7f6;color:#7a271a}
.markdown-body blockquote{margin:10px 0;padding:8px 12px;border-left:4px solid var(--blue);background:#eff4ff;color:#344054;border-radius:0 7px 7px 0}
.date-control-row{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-height:28px}.date-control-row .time{margin:0;padding:3px 7px;border:1px solid var(--line-soft);border-radius:6px;background:#f8fafc;color:#111827;white-space:nowrap}.date-control-row .date-form{margin:0}.dashboard-main.side-collapsed{grid-template-columns:minmax(0,1fr) 42px}.side-panel{overflow:hidden}.side-panel-content{min-height:0;display:flex;flex-direction:column;gap:6px;overflow:auto}.side-toggle{flex:0 0 auto;width:100%;height:24px;border-color:#c7d7fe;background:#eff4ff;color:var(--blue);font-size:11px}.side-panel.collapsed{padding:5px;align-items:center;justify-content:flex-start;overflow:hidden}.side-panel.collapsed .side-panel-content{display:none}.side-panel.collapsed .side-toggle{height:100%;min-height:150px;padding:6px 3px;writing-mode:vertical-rl;text-orientation:mixed}.side-panel.collapsed .side-toggle span{letter-spacing:0}
.side-card.promotion{border-left-color:#7c3aed;background:#fbfaff}.promotion-list{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}.promotion-list li{margin:0;padding:5px 6px;border:1px solid #ddd6fe;border-radius:6px;background:#fff;color:var(--text);line-height:1.24}.promotion-list b{display:inline-block;margin-right:6px}.promotion-list span{display:inline-flex;border:1px solid #c4b5fd;border-radius:999px;background:#f5f3ff;color:#5b21b6;padding:1px 5px;font-size:9px;font-weight:950}.promotion-list small{display:block;margin-top:3px;color:#475467;word-break:break-word}.stage-badge.stage-promote-candidate{background:#7c3aed;border-color:#7c3aed;color:#fff}.stage-badge.stage-observe-watch{background:#fff7d6;border-color:#fedf89;color:#713b12}.stage-badge.stage-observe-blocked{background:#fff1f0;border-color:#fecdca;color:#b42318}
</style>`;
}
