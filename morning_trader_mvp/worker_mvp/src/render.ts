import type { Decision, Plan, StatusResult } from "./types";
import { esc, quoteOpenGapPct, uniq } from "./util";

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

export function renderDashboard(result: StatusResult, plan: Plan, refresh: number): string {
  const counts: Record<string, number> = Object.fromEntries(ACTION_ORDER.map((a) => [a, result.decisions.filter((d) => d.action === a).length]));
  const pills = ACTION_ORDER.filter((a) => counts[a]).map((a) => `<span class="mini-pill ${ACTION_CLASS[a]}">${a}<b>${counts[a]}</b></span>`).join("");
  const dateQ = `date=${encodeURIComponent(result.selected_date)}&refresh=${refresh}`;
  return page("粪海狂蛆V2 Dashborad", `
  <body class="dashboard-body">
    <div class="dashboard-shell">
      <header class="topbar">
        <div><h1>粪海狂蛆V2 Dashborad</h1></div>
        <div class="right">
          <div class="time" data-live-clock>${esc(result.generated_at)}</div>
          ${dateForm(result.selected_date, "/", refresh)}
          <div class="links">
            <a href="/?${dateQ}&phase=925">925</a>
            <a href="/?${dateQ}&phase=935">935</a>
            <a href="/?${dateQ}&phase=intraday">intraday</a>
            <a href="/log?${dateQ}">Log</a>
            <a href="/api/status?${dateQ}" target="_blank">JSON</a>
          </div>
        </div>
      </header>
      ${tabs("dashboard", result.selected_date)}
      <section class="market-strip">
        <div><span>日期</span><b>${esc(plan.date)}</b></div>
        <div><span>市场状态</span><b>${esc(plan.market.state)}</b></div>
        <div><span>风险</span><b>${esc(plan.market.risk_level)}</b></div>
        <div><span>情绪分</span><b>${esc(plan.market.emotion_score)}</b></div>
        <div><span>总仓上限</span><b>${esc(plan.market.max_total_position_pct)}%</b></div>
        <div class="action-counts">${pills}</div>
      </section>
      <main class="dashboard-main">
        <section class="table-panel">${decisionTable(result.decisions)}</section>
        <aside class="side-panel">${sidePanel(plan, result.decisions)}</aside>
      </main>
    </div>
  </body>`, refresh);
}

export function renderIntake(date: string, error = ""): string {
  return page("Morning Trader Plan Intake", `
  <body class="intake-body">
    <header class="topbar">
      <div><h1>粪海狂蛆V2 Dashborad</h1></div>
      <div class="right">
        <div class="time" data-live-clock>${new Date().toLocaleString("zh-CN", { hour12: false })}</div>
        ${dateForm(date, "/", 5)}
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
  return page("粪海狂蛆V2 全景复盘", `
  <body class="review-body">
    <div class="review-shell">
      <header class="topbar">
        <div><h1>粪海狂蛆V2 全景复盘</h1></div>
        <div class="right">
          <div class="time" data-live-clock>${new Date().toLocaleString("zh-CN", { hour12: false })}</div>
          ${dateForm(date, "/review")}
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

export function renderLogPage(result: StatusResult, refresh: number, forcedPhase = ""): string {
  const dateQ = `date=${encodeURIComponent(result.selected_date)}&refresh=${refresh}`;
  const phaseSuffix = forcedPhase ? `&phase=${encodeURIComponent(forcedPhase)}` : "";
  return page("粪海狂蛆V2 Log", `
  <body class="log-body">
    <div class="log-shell" data-log-page data-date="${esc(result.selected_date)}" data-refresh="${refresh}" data-phase="${esc(forcedPhase)}">
      <header class="topbar">
        <div><h1>粪海狂蛆V2 Log</h1></div>
        <div class="right">
          <div class="time" data-live-clock>${esc(result.generated_at)}</div>
          ${dateForm(result.selected_date, "/log", refresh)}
          <div class="links">
            <a href="/log?${dateQ}&phase=925">925</a>
            <a href="/log?${dateQ}&phase=935">935</a>
            <a href="/log?${dateQ}&phase=intraday">intraday</a>
            <a href="/api/status?${dateQ}${phaseSuffix}" target="_blank">JSON</a>
          </div>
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

function decisionTable(decisions: Decision[]): string {
  const ordered = [...decisions].sort((a, b) => (ACTION_ORDER.indexOf(a.action) - ACTION_ORDER.indexOf(b.action)) || a.name.localeCompare(b.name, "zh-CN"));
  return `<table class="decision-table">
    <thead><tr><th>动作</th><th>标的</th><th>板块</th><th>价格</th><th>涨跌</th><th>Gap</th><th>仓位</th><th>触发 / 风险</th><th>人工确认</th></tr></thead>
    <tbody>${ordered.map(decisionRow).join("")}</tbody>
  </table>`;
}

function decisionRow(d: Decision): string {
  const q = d.quote;
  const cls = ACTION_CLASS[d.action] || "";
  const pct = q?.pct_chg ?? null;
  const gap = q ? quoteOpenGapPct(q) : null;
  const reason = firstText(d.warnings.length ? d.warnings : d.reasons);
  const manual = firstText(d.manual_checks);
  return `<tr class="${cls}">
    <td><span class="row-action ${cls}">${esc(d.action)}</span></td>
    <td><b>${esc(d.name)}</b><small>${esc(q?.code || d.code || "")}</small></td>
    <td title="${esc(d.sector)}">${esc(d.sector)}</td>
    <td class="num">${fmt(q?.price)}</td>
    <td class="num ${signClass(pct)}">${fmtSigned(pct)}%</td>
    <td class="num ${signClass(gap)}">${fmtSigned(gap)}%</td>
    <td class="num">${fmt(d.position_pct)}%</td>
    <td title="${esc(reason)}">${esc(reason)}</td>
    <td title="${esc(manual)}">${esc(manual)}</td>
  </tr>`;
}

function sidePanel(plan: Plan, decisions: Decision[]): string {
  const warnings = decisions.flatMap((d) => d.warnings);
  const manual = decisions.flatMap((d) => d.manual_checks);
  const noTrade = decisions.filter((d) => d.action === "NO_TRADE").flatMap((d) => d.reasons);
  const marketNoTrade = Array.isArray(plan.market.global_no_trade_conditions) ? plan.market.global_no_trade_conditions.map(String) : [];
  const allowed = Array.isArray(plan.market.allowed_modes) ? plan.market.allowed_modes.map(String) : [];
  const forbidden = Array.isArray(plan.market.forbidden_modes) ? plan.market.forbidden_modes.map(String) : [];
  return `<section><h2>全局禁买</h2>${compactList(marketNoTrade.length ? marketNoTrade : noTrade, 6)}</section>
    <section><h2>人工确认</h2>${compactList(manual, 7)}</section>
    <section><h2>模式</h2><div class="mode-line"><b>允许</b>${esc(allowed.slice(0, 4).join(" / "))}</div><div class="mode-line"><b>禁止</b>${esc(forbidden.slice(0, 4).join(" / "))}</div></section>
    <section><h2>代码警告</h2>${warnings.length ? compactList(warnings, 4) : '<p class="ok-text">未发现 code/name 冲突</p>'}</section>`;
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
  initSignalLog();
});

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
*{box-sizing:border-box}html,body{height:100%}body{margin:0;padding:10px;background:var(--bg);color:var(--text);font:12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",Arial,sans-serif;overflow:hidden}.intake-body{overflow:auto}.dashboard-shell,.review-shell,.log-shell{height:calc(100vh - 20px);display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.dashboard-shell{grid-template-rows:auto auto auto minmax(0,1fr)}header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0}.topbar{min-height:54px;padding:9px 12px;border:1px solid #cfd6dd;border-radius:8px;background:#fff;box-shadow:0 8px 24px rgba(16,24,40,.06)}h1{margin:0;font-size:22px;line-height:1.05;font-weight:950;letter-spacing:0}.muted{color:var(--muted);margin:2px 0 0}.right{text-align:right}.time{font-size:14px;font-weight:900;margin-bottom:5px;color:#111827;font-variant-numeric:tabular-nums}.links a{color:var(--blue);text-decoration:none;margin-left:8px;font-weight:900;border:1px solid #c7d7fe;background:#eff4ff;border-radius:6px;padding:3px 7px}.date-form{display:flex;justify-content:flex-end;align-items:center;gap:7px;margin:0 0 7px}.date-form input,.date-form select{background:var(--panel);border:1px solid var(--line);color:var(--text);border-radius:6px;padding:5px 7px;height:28px;font-weight:800}.date-form select{min-width:64px}.tabs{display:flex;align-items:center;gap:6px;min-height:32px}.tabs a{height:30px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);background:#fff;color:var(--gray);border-radius:6px;padding:0 12px;text-decoration:none;font-weight:900}.tabs a.active{background:var(--text);border-color:var(--text);color:#fff}button,.button-link{cursor:pointer;border:1px solid #164caa;background:var(--blue);color:#fff;border-radius:6px;padding:5px 9px;height:28px;font-weight:900;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.button-link.secondary{border-color:var(--line);background:#fff;color:var(--gray)}.danger-button{border-color:#b42318;background:#b42318;color:#fff}.intake-center{min-height:420px;display:flex;align-items:center;justify-content:center}.missing-plan{width:min(560px,100%);text-align:center}.panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px}.upload-box{border:1px dashed var(--line);border-radius:8px;padding:12px;background:var(--panel2)}.upload-box input{display:block;width:100%;color:var(--text)}textarea{display:block;width:100%;resize:vertical;background:#fff;border:1px solid var(--line);border-radius:8px;color:var(--text);padding:12px;margin:10px 0;font:13px/1.5 Consolas,"Microsoft YaHei",monospace}.notice{border-radius:8px;padding:10px 12px;margin:12px 0;background:var(--panel);border:1px solid var(--line)}.notice.bad{background:#fff1f0;border-color:#fecdca;color:var(--up)}.result{max-width:720px;margin:40px auto}.market-strip{display:grid;grid-template-columns:90px minmax(220px,1.3fr) 90px 70px 90px minmax(360px,1.5fr);gap:8px;min-height:50px}.market-strip>div{background:linear-gradient(180deg,#fff,#f9fbfd);border:1px solid var(--line);border-top:4px solid #98a2b3;border-radius:7px;padding:6px 8px;min-width:0;overflow:hidden;box-shadow:0 5px 14px rgba(16,24,40,.04)}.market-strip>div:nth-child(3){border-top-color:var(--up)}.market-strip>div:nth-child(4){border-top-color:var(--warn)}.market-strip>div:nth-child(5){border-top-color:var(--down)}.market-strip>div:nth-child(6){border-top-color:var(--blue)}.market-strip span{display:block;color:var(--muted);font-size:11px;font-weight:800}.market-strip b{display:block;margin-top:2px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.action-counts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.mini-pill{border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:4px 7px;line-height:1;font-weight:900}.mini-pill b{display:inline;margin-left:5px;color:inherit;opacity:.78}.dashboard-main{min-height:0;display:grid;grid-template-columns:minmax(850px,1fr) 330px;gap:8px}.table-panel,.side-panel,.markdown-panel,.timeline-panel,.log-detail{min-height:0;background:var(--panel);border:1px solid var(--line);border-radius:7px;overflow:hidden;box-shadow:0 8px 24px rgba(16,24,40,.05)}.decision-table,.log-table{width:100%;height:100%;border-collapse:collapse;table-layout:fixed}.decision-table th,.log-table th{color:var(--gray);font-size:11px;font-weight:900;text-align:left;padding:6px 7px;border-bottom:1px solid var(--line);background:#e9eef5}.decision-table td,.log-table td{color:var(--text);padding:5px 7px;border-bottom:1px solid var(--line-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}.decision-table tbody tr{height:38px}.decision-table tbody tr:nth-child(even),.log-table tbody tr:nth-child(even){background:#fafcff}.decision-table tbody tr.buy-confirm,.log-table tbody tr.buy-confirm{background:#ffe7e3}.decision-table tbody tr.buy-small,.log-table tbody tr.buy-small{background:#fff1e6}.decision-table tbody tr.reduce,.log-table tbody tr.reduce{background:#fff7d6}.decision-table tbody tr.sell,.log-table tbody tr.sell{background:#dcfae6}.decision-table tbody tr.wait,.log-table tbody tr.wait{background:#f8fafc}.decision-table tbody tr.no-trade,.log-table tbody tr.no-trade{background:#eef2f6;color:#667085}.decision-table tbody tr.buy-confirm td:first-child,.decision-table tbody tr.buy-small td:first-child,.log-table tbody tr.buy-confirm td:first-child,.log-table tbody tr.buy-small td:first-child{box-shadow:inset 5px 0 0 var(--up)}.decision-table tbody tr.sell td:first-child,.log-table tbody tr.sell td:first-child{box-shadow:inset 5px 0 0 var(--down)}.decision-table tbody tr.reduce td:first-child,.log-table tbody tr.reduce td:first-child{box-shadow:inset 5px 0 0 var(--warn)}.decision-table tbody tr.no-trade td:first-child,.log-table tbody tr.no-trade td:first-child{box-shadow:inset 5px 0 0 #98a2b3}.decision-table th:nth-child(1),.decision-table td:nth-child(1){width:92px}.decision-table th:nth-child(2),.decision-table td:nth-child(2){width:148px}.decision-table th:nth-child(3),.decision-table td:nth-child(3){width:132px}.decision-table th:nth-child(4),.decision-table td:nth-child(4),.decision-table th:nth-child(5),.decision-table td:nth-child(5),.decision-table th:nth-child(6),.decision-table td:nth-child(6),.decision-table th:nth-child(7),.decision-table td:nth-child(7){width:62px}.decision-table small,.log-table small{display:block;color:var(--muted);font-size:10px;line-height:1.1;overflow:hidden;text-overflow:ellipsis}.num{text-align:right;font-variant-numeric:tabular-nums}.up-num{color:var(--up)!important;font-weight:950}.down-num{color:var(--down)!important;font-weight:950}.flat-num{color:var(--gray)}.row-action{display:inline-block;min-width:76px;text-align:center;border:1px solid currentColor;border-radius:6px;padding:3px 5px;font-weight:950;font-size:10px}.side-panel{padding:8px;display:grid;grid-template-rows:auto auto auto 1fr;gap:8px}.side-panel section{min-height:0;border-bottom:1px solid var(--line-soft);padding-bottom:6px;overflow:hidden}.side-panel h2{color:var(--text);font-size:13px;margin:0 0 5px;border-left:4px solid var(--blue);padding-left:7px;line-height:1.2}.compact-list{margin:0;padding:0;list-style:none;color:var(--text)}.compact-list li{margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.compact-empty{margin:0}.mode-line{margin:0 0 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text)}.mode-line b{color:var(--muted);margin-right:8px}.ok-text{color:var(--down);margin:0;font-weight:900}.review-main{min-height:0;display:grid;grid-template-columns:330px minmax(0,1fr);gap:8px}.review-tools{min-height:0;overflow:auto}.review-tools form{margin:0 0 10px}.review-tools h2{font-size:13px;margin:12px 0 8px;border-left:4px solid var(--blue);padding-left:7px}.review-tools h2:first-child{margin-top:0}.review-input{min-height:150px}.markdown-body{height:100%;overflow:auto;padding:18px 22px;color:var(--text);font-size:14px;line-height:1.62}.markdown-body h1{font-size:24px;margin:0 0 14px;padding-bottom:8px;border-bottom:2px solid var(--line)}.markdown-body h2{font-size:18px;margin:22px 0 10px;border-left:5px solid var(--blue);padding-left:10px}.markdown-body h3{font-size:15px;margin:18px 0 8px}.markdown-body h4{font-size:14px;margin:14px 0 6px}.markdown-body p{margin:8px 0}.markdown-body ul,.markdown-body ol{margin:8px 0 10px 22px;padding:0}.markdown-body li{margin:3px 0}.markdown-body hr{border:0;border-top:1px solid var(--line);margin:16px 0}.markdown-body code{background:#eef2f6;border:1px solid #d0d5dd;border-radius:4px;padding:1px 4px;color:#344054}.markdown-body pre{white-space:pre-wrap;background:#111827;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#fef3c7;overflow:auto}.markdown-body pre code{background:transparent;border:0;color:inherit;padding:0}.md-table-wrap{overflow:auto;margin:10px 0 16px;border:1px solid var(--line);border-radius:7px}.markdown-body table{width:100%;border-collapse:collapse;min-width:680px}.markdown-body th,.markdown-body td{border-bottom:1px solid var(--line-soft);border-right:1px solid var(--line-soft);padding:7px 8px;vertical-align:top}.markdown-body th{background:#e9eef5;text-align:left;color:var(--gray);font-weight:950}.markdown-body tr:nth-child(even) td{background:#fafcff}.markdown-body td:last-child,.markdown-body th:last-child{border-right:0}.empty-review{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--muted);text-align:center}.log-main{min-height:0;display:grid;grid-template-columns:350px minmax(0,1fr);gap:8px}.timeline-panel{padding:10px;display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.timeline-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.timeline-head b{display:block;font-size:14px}.timeline-head span{display:block;color:var(--muted);font-weight:800}.timeline-range{width:100%;accent-color:var(--blue)}.timeline-list{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:6px}.timeline-item{height:auto;min-height:58px;display:block;text-align:left;border:1px solid var(--line);background:#fff;color:var(--text);border-radius:7px;padding:7px}.timeline-item.active{border-color:var(--blue);box-shadow:inset 4px 0 0 var(--blue)}.timeline-item.changed{background:#fffdf5}.timeline-item span{display:flex;align-items:center;justify-content:space-between;gap:8px}.timeline-item em{font-style:normal;color:var(--muted);font-weight:900}.timeline-item small{display:block;color:var(--muted);margin:2px 0 5px}.timeline-empty{color:var(--muted);padding:12px}.log-detail{padding:10px;display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.log-summary{border:1px solid var(--line-soft);background:var(--panel2);border-radius:7px;padding:8px}.log-summary>div:first-child{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}.log-summary span{color:var(--muted);font-weight:800}.change-line{margin:6px 0 0;color:var(--blue);font-weight:900}.log-error{color:var(--up);font-weight:900;min-height:14px}.log-grid{min-height:0;overflow:auto}.log-table th:nth-child(1),.log-table td:nth-child(1){width:150px}.log-table th:nth-child(2),.log-table td:nth-child(2){width:96px}.log-table th:nth-child(3),.log-table td:nth-child(3){width:70px;text-align:right}.log-table th:nth-child(4),.log-table td:nth-child(4){width:70px;text-align:right}.log-table th:nth-child(5),.log-table td:nth-child(5){width:220px}.trace-line{display:flex;gap:4px;overflow:hidden}.trace-step{display:inline-flex;align-items:center;gap:4px;max-width:170px;border:1px solid var(--line);border-radius:999px;background:#fff;padding:2px 6px;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.trace-step b{color:var(--gray)}.trace-step.pass{border-color:#86efac;background:#dcfae6;color:var(--down)}.trace-step.wait,.trace-step.manual{border-color:#c7d7fe;background:#eff4ff;color:var(--blue)}.trace-step.block{border-color:#fca5a5;background:#ffe7e3;color:var(--up)}.sell{border-color:#abefc6!important;color:var(--down)}.reduce{border-color:#fedf89!important;color:var(--warn)}.buy-confirm{border-color:#fecdca!important;color:var(--up)}.buy-small{border-color:#fed7aa!important;color:#c2410c}.hold{border-color:#b2ccff!important;color:var(--blue)}.wait{border-color:#cfd6dd!important;color:var(--gray)}.no-trade{border-color:#d0d5dd!important;color:var(--disabled)}.mini-pill.sell{background:#dcfae6;color:var(--down);border-color:#86efac}.mini-pill.reduce{background:#fff7d6;color:var(--warn);border-color:#facc15}.mini-pill.buy-confirm{background:#ffe7e3;color:var(--up);border-color:#fca5a5}.mini-pill.buy-small{background:#fff1e6;color:#c2410c;border-color:#fdba74}.mini-pill.hold{background:#eff4ff;color:var(--blue);border-color:#b2ccff}.row-action.sell{background:var(--down);border-color:var(--down)!important;color:#fff}.row-action.reduce{background:var(--warn);border-color:var(--warn)!important;color:#fff}.row-action.buy-confirm{background:var(--up);border-color:var(--up)!important;color:#fff}.row-action.buy-small{background:#c2410c;border-color:#c2410c!important;color:#fff}.row-action.hold{background:var(--blue);border-color:var(--blue)!important;color:#fff}.row-action.wait{background:var(--gray);border-color:var(--gray)!important;color:#fff}.row-action.no-trade{background:#eef2f6;border-color:#cfd6dd!important;color:#344054}.error-box{background:var(--panel);border:1px solid #fecdca;border-radius:8px;padding:16px}pre{white-space:pre-wrap;background:#111827;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#fef3c7}@media(max-width:1000px){body{overflow:auto}.dashboard-shell,.review-shell,.log-shell{height:auto}.market-strip{grid-template-columns:1fr 1fr}.dashboard-main,.review-main,.log-main{grid-template-columns:1fr}.side-panel{display:block}.markdown-panel{height:70vh}.log-detail{min-height:70vh}}
</style>`;
}
