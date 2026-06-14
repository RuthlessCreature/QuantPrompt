from __future__ import annotations

import argparse
import html
import json
import time
import webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Dict, List, Optional
from urllib.parse import parse_qs, urlparse

from .data_provider import AutoProvider, EastMoneyDirectProvider, MockProvider, TencentQuoteProvider, names_match
from .models import Decision, Plan, Quote
from .plan_reader import load_plan
from .plan_workflow import PlanWorkflowError, normalize_plan_date, plan_paths, save_plan_yaml, save_review_text
from .report import render_markdown
from .rule_engine import RuleEngine

ACTION_ORDER = ["SELL", "REDUCE", "BUY_CONFIRM", "BUY_SMALL", "HOLD", "WAIT", "NO_TRADE"]
ACTION_CLASS = {
    "BUY_CONFIRM": "buy-confirm",
    "BUY_SMALL": "buy-small",
    "HOLD": "hold",
    "REDUCE": "reduce",
    "SELL": "sell",
    "WAIT": "wait",
    "NO_TRADE": "no-trade",
}
REFRESH_OPTIONS = [2, 5, 10, 15, 30]


def build_provider(name: str, aliases: str, no_proxy: bool, mock_data: str):
    if name == "auto":
        return AutoProvider(aliases, no_proxy=no_proxy)
    if name == "em":
        return EastMoneyDirectProvider(aliases, no_proxy=no_proxy)
    if name == "tencent":
        return TencentQuoteProvider(aliases, no_proxy=no_proxy)
    if name == "mock":
        return MockProvider(mock_data)
    raise ValueError(f"unknown provider: {name}")


def auto_phase() -> str:
    now = datetime.now()
    hm = now.hour * 100 + now.minute
    if hm < 930:
        return "925"
    if hm < 940:
        return "935"
    return "intraday"


class LocalDashboardState:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        self.last_ok: Optional[dict] = None
        self.last_error: Optional[str] = None

    def resolve_plan_date(self, value: Optional[str] = None) -> str:
        return normalize_plan_date(value or self.args.date)

    def resolve_plan_path(self, plan_date: str):
        paths = plan_paths(self.args.plans_dir, plan_date)
        if not paths.yaml_path.exists():
            raise PlanWorkflowError(f"缺少 plan.yaml：{paths.yaml_path.name}")
        return paths.yaml_path

    def save_plan_yaml(self, plan_date: str, text: str):
        return save_plan_yaml(self.args.plans_dir, plan_date, text)

    def save_review_markdown(self, plan_date: str, text: str):
        return save_review_text(self.args.plans_dir, plan_date, text)

    def review_markdown(self, plan_date: str) -> str | None:
        path = plan_paths(self.args.plans_dir, plan_date).review_path
        if not path.exists():
            return None
        return path.read_text(encoding="utf-8", errors="replace")

    def clear_day(self, plan_date: str) -> None:
        paths = plan_paths(self.args.plans_dir, plan_date)
        for path in (paths.review_path, paths.yaml_path):
            if path.exists():
                path.unlink()

    def run_once(self, phase: Optional[str] = None, plan_date: Optional[str] = None) -> dict:
        phase = phase or self.args.phase or auto_phase()
        started = time.time()
        selected_date = self.resolve_plan_date(plan_date)
        plan_path = self.resolve_plan_path(selected_date)
        plan = load_plan(plan_path)
        provider = build_provider(self.args.provider, self.args.aliases, self.args.no_proxy, self.args.mock_data)
        quotes = provider.load_quotes(plan.stocks)
        decisions = RuleEngine(plan, quotes, phase=phase).run()
        elapsed_ms = int((time.time() - started) * 1000)
        result = {
            "ok": True,
            "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "elapsed_ms": elapsed_ms,
            "phase": phase,
            "plan_date": plan.date,
            "selected_date": selected_date,
            "plan_path": str(plan_path),
            "provider": self.args.provider,
            "plan": plan,
            "decisions": decisions,
            "markdown": render_markdown(plan, decisions, phase),
        }
        self.last_ok = result
        self.last_error = None
        return result


def make_handler(state: LocalDashboardState):
    class Handler(BaseHTTPRequestHandler):
        server_version = "LocalFallbackDashboard/1.0"

        def log_message(self, fmt: str, *args):
            if not state.args.quiet:
                super().log_message(fmt, *args)

        def do_GET(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            phase = normalize_phase((qs.get("phase") or [None])[0])
            plan_date = (qs.get("date") or [None])[0]
            refresh = normalize_refresh((qs.get("refresh") or [None])[0])

            if parsed.path in {"/", "/dashboard"}:
                self._send_html(render_dashboard(state, phase=phase, plan_date=plan_date, refresh=refresh))
                return
            if parsed.path == "/review":
                self._send_html(render_review_page(state, plan_date=plan_date))
                return
            if parsed.path == "/log":
                self._send_html(render_log_page(state, phase=phase, plan_date=plan_date, refresh=refresh))
                return
            if parsed.path == "/overall.md":
                self._send_review_markdown(plan_date)
                return
            if parsed.path == "/report.md":
                self._send_text(render_report_text(state, phase=phase, plan_date=plan_date), content_type="text/markdown; charset=utf-8")
                return
            if parsed.path == "/api/status":
                self._send_json(render_json_status(state, phase=phase, plan_date=plan_date))
                return
            if parsed.path == "/health":
                self._send_text("ok\n")
                return
            self._send_html(render_not_found(), status=404)

        def do_POST(self):
            parsed = urlparse(self.path)
            try:
                length = int(self.headers.get("Content-Length") or "0")
                body = self.rfile.read(length)
                form, files = parse_post_data(self.headers.get("Content-Type") or "", body)
                plan_date = state.resolve_plan_date((form.get("date") or [None])[0])
                if parsed.path == "/api/plan":
                    text = extract_uploaded_text(form, files, ("plan_file", "file"), ("plan_yaml",))
                    state.save_plan_yaml(plan_date, text)
                    target = "/review" if (form.get("return_to") or [""])[0] == "/review" else "/"
                    self._send_html(render_action_result("已保存 plan.yaml", plan_date, target), status=200)
                    return
                if parsed.path == "/api/review":
                    text = extract_uploaded_text(form, files, ("review_file", "file"), ("review_text",))
                    state.save_review_markdown(plan_date, text)
                    self._send_html(render_action_result("已保存全景复盘", plan_date, "/review"), status=200)
                    return
                if parsed.path == "/api/clear-day":
                    state.clear_day(plan_date)
                    self._send_html(render_action_result("已清空当日复盘和 plan", plan_date, "/review"), status=200)
                    return
                self._send_html(render_not_found(), status=404)
            except Exception as exc:
                self._send_html(render_action_error(f"{type(exc).__name__}: {exc}"), status=500)

        def _send_review_markdown(self, plan_date: Optional[str]):
            date = state.resolve_plan_date(plan_date)
            text = state.review_markdown(date)
            if not text:
                self._send_text(f"缺少全景复盘：{date}\n", status=404)
                return
            self._send_text(text, content_type="text/markdown; charset=utf-8")

        def _send_html(self, body: str, status: int = 200):
            self._send_bytes(body.encode("utf-8"), "text/html; charset=utf-8", status)

        def _send_text(self, body: str, content_type: str = "text/plain; charset=utf-8", status: int = 200):
            self._send_bytes(body.encode("utf-8"), content_type, status)

        def _send_json(self, obj: dict, status: int = 200):
            data = json.dumps(obj, ensure_ascii=False, indent=2).encode("utf-8")
            self._send_bytes(data, "application/json; charset=utf-8", status)

        def _send_bytes(self, data: bytes, content_type: str, status: int):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return Handler


def render_dashboard(state: LocalDashboardState, phase: Optional[str], plan_date: Optional[str], refresh: int) -> str:
    selected_date = state.resolve_plan_date(plan_date)
    if not plan_paths(state.args.plans_dir, selected_date).yaml_path.exists():
        return render_intake(selected_date)
    try:
        result = state.run_once(phase=phase, plan_date=selected_date)
        return render_dashboard_html(result, refresh)
    except PlanWorkflowError:
        return render_intake(selected_date)
    except Exception as exc:
        state.last_error = f"{type(exc).__name__}: {exc}"
        return render_error_html(state.last_error, refresh, state.last_ok)


def render_report_text(state: LocalDashboardState, phase: Optional[str], plan_date: Optional[str]) -> str:
    try:
        return state.run_once(phase=phase, plan_date=plan_date)["markdown"]
    except Exception as exc:
        return f"DATA_PROVIDER_OR_PLAN_ERROR: {type(exc).__name__}: {exc}\n\n默认动作：NO_TRADE。\n"


def render_json_status(state: LocalDashboardState, phase: Optional[str], plan_date: Optional[str]) -> dict:
    try:
        result = state.run_once(phase=phase, plan_date=plan_date)
        return status_payload_from_result(result)
    except Exception as exc:
        return {
            "ok": False,
            "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "error": f"{type(exc).__name__}: {exc}",
            "default_action": "NO_TRADE",
        }


def status_payload_from_result(result: dict) -> dict:
    return {
        "ok": True,
        "generated_at": result["generated_at"],
        "elapsed_ms": result["elapsed_ms"],
        "phase": result["phase"],
        "plan_date": result["plan_date"],
        "selected_date": result["selected_date"],
        "plan_path": result["plan_path"],
        "provider": result["provider"],
        "decisions": [decision_to_json(d) for d in result["decisions"]],
    }


def render_dashboard_html(result: dict, refresh: int) -> str:
    plan: Plan = result["plan"]
    decisions: List[Decision] = result["decisions"]
    counts = {a: sum(1 for d in decisions if d.action == a) for a in ACTION_ORDER}
    pills = "".join(f'<span class="mini-pill {ACTION_CLASS[a]}">{a}<b>{counts[a]}</b></span>' for a in ACTION_ORDER if counts[a])
    date = result["selected_date"]
    q = f"date={esc(date)}&refresh={refresh}"
    return page(
        "粪海狂蛆V2 Dashborad",
        f"""
  <body class="dashboard-body">
    <div class="dashboard-shell">
      <header class="topbar">
        <div><h1>粪海狂蛆V2 Dashborad</h1></div>
        <div class="right">
          <div class="time" data-live-clock>{esc(result["generated_at"])}</div>
          {date_form(date, "/", refresh)}
          <div class="links">
            <a href="/?{q}&phase=925">925</a>
            <a href="/?{q}&phase=935">935</a>
            <a href="/?{q}&phase=intraday">intraday</a>
            <a href="/report.md?{q}" target="_blank">Markdown</a>
            <a href="/api/status?{q}" target="_blank">JSON</a>
          </div>
        </div>
      </header>
      {tabs("dashboard", date)}
      <section class="market-strip">
        <div><span>日期</span><b>{esc(plan.date)}</b></div>
        <div><span>市场状态</span><b>{esc(plan.market.get("state", ""))}</b></div>
        <div><span>风险</span><b>{esc(plan.market.get("risk_level", ""))}</b></div>
        <div><span>情绪分</span><b>{esc(plan.market.get("emotion_score", ""))}</b></div>
        <div><span>总仓上限</span><b>{esc(plan.market.get("max_total_position_pct", ""))}%</b></div>
        <div class="action-counts">{pills}</div>
      </section>
      <main class="dashboard-main">
        <section class="table-panel">{decision_table(decisions)}</section>
        <aside class="side-panel">{side_panel(plan, decisions)}</aside>
      </main>
    </div>
  </body>""",
        refresh=refresh,
    )


def render_log_page(state: LocalDashboardState, phase: Optional[str], plan_date: Optional[str], refresh: int) -> str:
    selected_date = state.resolve_plan_date(plan_date)
    if not plan_paths(state.args.plans_dir, selected_date).yaml_path.exists():
        return render_intake(selected_date)
    try:
        result = state.run_once(phase=phase, plan_date=selected_date)
        return render_log_html(result, refresh, phase or "")
    except PlanWorkflowError:
        return render_intake(selected_date)
    except Exception as exc:
        state.last_error = f"{type(exc).__name__}: {exc}"
        return render_error_html(state.last_error, refresh, state.last_ok)


def render_log_html(result: dict, refresh: int, forced_phase: str = "") -> str:
    date = result["selected_date"]
    q = f"date={esc(date)}&refresh={refresh}"
    phase_suffix = f"&phase={esc(forced_phase)}" if forced_phase else ""
    initial_json = json_for_script(status_payload_from_result(result))
    return page(
        "粪海狂蛆V2 Log",
        f"""
  <body class="log-body">
    <div class="log-shell" data-log-page data-date="{esc(date)}" data-refresh="{refresh}" data-phase="{esc(forced_phase)}">
      <header class="topbar">
        <div><h1>粪海狂蛆V2 Log</h1></div>
        <div class="right">
          <div class="time" data-live-clock>{esc(result["generated_at"])}</div>
          {date_form(date, "/log", refresh)}
          <div class="links">
            <a href="/log?{q}&phase=925">925</a>
            <a href="/log?{q}&phase=935">935</a>
            <a href="/log?{q}&phase=intraday">intraday</a>
            <a href="/api/status?{q}{phase_suffix}" target="_blank">JSON</a>
          </div>
        </div>
      </header>
      {tabs("log", date)}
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
      <script id="initial-status-json" type="application/json">{initial_json}</script>
    </div>
  </body>""",
    )


def render_intake(date: str, error: str = "") -> str:
    return page(
        "Morning Trader Plan Intake",
        f"""
  <body class="intake-body">
    <header class="topbar">
      <div><h1>A股早盘计划工作台</h1></div>
      <div class="right">
        <div class="time" data-live-clock>{esc(now_text())}</div>
        {date_form(date, "/", 5)}
      </div>
    </header>
    {tabs("dashboard", date)}
    {f'<div class="notice bad">{esc(error)}</div>' if error else ""}
    <main class="intake-center">
      <section class="panel missing-plan">
        <h2>请上传复盘和 plan</h2>
        <p class="muted">Dashboard 只读取已保存的 plan.yaml；没有 plan 时不会调用 LLM 生成。</p>
        <a class="button-link" href="/review?date={esc(date)}">去全景复盘页上传</a>
      </section>
    </main>
  </body>""",
    )


def render_review_page(state: LocalDashboardState, plan_date: Optional[str]) -> str:
    date = state.resolve_plan_date(plan_date)
    markdown = state.review_markdown(date)
    content = (
        f'<article class="markdown-body">{markdown_to_html(markdown)}</article>'
        if markdown and markdown.strip()
        else '<div class="empty-review"><h2>还没有全景复盘</h2><p>请在左侧上传或粘贴全景复盘 Markdown。</p></div>'
    )
    return page(
        "粪海狂蛆V2 全景复盘",
        f"""
  <body class="review-body">
    <div class="review-shell">
      <header class="topbar">
        <div><h1>粪海狂蛆V2 全景复盘</h1></div>
        <div class="right">
          <div class="time" data-live-clock>{esc(now_text())}</div>
          {date_form(date, "/review")}
        </div>
      </header>
      {tabs("review", date)}
      <main class="review-main">
        <aside class="review-tools panel">
          <h2>上传/粘贴全景复盘</h2>
          <form method="post" action="/api/review" enctype="multipart/form-data">
            <input type="hidden" name="date" value="{esc(date)}">
            <div class="upload-box">
              <input type="file" name="review_file" accept=".md,.txt,text/markdown,text/plain">
              <p class="muted">保存到本地：plans/{esc(date)}.md。</p>
            </div>
            <textarea name="review_text" class="review-input" placeholder="把全景复盘 Markdown 粘贴到这里"></textarea>
            <button type="submit">保存全景复盘</button>
          </form>
          <h2>上传/粘贴 plan</h2>
          <form method="post" action="/api/plan" enctype="multipart/form-data">
            <input type="hidden" name="date" value="{esc(date)}">
            <input type="hidden" name="return_to" value="/review">
            <div class="upload-box">
              <input type="file" name="plan_file" accept=".yaml,.yml,text/yaml,application/x-yaml,text/plain">
              <p class="muted">保存到本地：plans/{esc(date)}.yaml；保存前校验 YAML。</p>
            </div>
            <textarea name="plan_yaml" class="review-input" placeholder="把 plan.yaml 粘贴到这里"></textarea>
            <button type="submit">保存 plan.yaml</button>
          </form>
          <h2>清空当日</h2>
          <form method="post" action="/api/clear-day">
            <input type="hidden" name="date" value="{esc(date)}">
            <button type="submit" class="danger-button">清空当日复盘 / plan</button>
          </form>
          <a class="button-link secondary" href="/overall.md?date={esc(date)}" target="_blank">打开 Markdown 原文</a>
        </aside>
        <section class="markdown-panel">{content}</section>
      </main>
    </div>
  </body>""",
    )


def render_action_result(message: str, date: str, target_path: str = "/") -> str:
    target = f"{target_path}?date={date}"
    label = "打开全景复盘" if target_path == "/review" else "打开 Dashboard"
    return page("Done", f'<body><section class="panel result"><h1>{esc(message)}</h1><p><a href="{esc(target)}">{label}：{esc(date)}</a></p></section></body>', refresh=1, redirect_url=target)


def render_action_error(error: str) -> str:
    return page("Action Error", f'<body><section class="error-box"><h2>操作失败</h2><pre>{esc(error)}</pre><p><a href="/">返回工作台</a></p></section></body>')


def render_error_html(error: str, refresh: int, last_ok: Optional[dict]) -> str:
    last = f"<p>上一次成功刷新：{esc(last_ok.get('generated_at', ''))}｜phase={esc(last_ok.get('phase', ''))}</p>" if last_ok else ""
    return page(
        "Morning Trader Error",
        f"""
<body>
  <section class="error-box">
    <h2>DATA_PROVIDER_OR_PLAN_ERROR</h2>
    <p>行情源或 plan 读取失败。默认动作：<b>NO_TRADE</b>。</p>
    <pre>{esc(error)}</pre>
    {last}
    <p class="muted">页面每 {refresh}s 自动重试。检查代理、DNS、provider、股票代码映射和 plan.yaml 格式。</p>
  </section>
</body>""",
        refresh=refresh,
    )


def render_not_found() -> str:
    return "<html><body><h1>404</h1><p>Use /, /review, /log, /report.md, or /api/status.</p></body></html>"


def decision_table(decisions: List[Decision]) -> str:
    ordered = sorted(decisions, key=lambda d: (ACTION_ORDER.index(d.action) if d.action in ACTION_ORDER else 99, d.name))
    return f"""
    <table class="decision-table">
      <thead><tr><th>动作</th><th>标的</th><th>板块</th><th>价格</th><th>涨跌</th><th>Gap</th><th>仓位</th><th>触发 / 风险</th><th>人工确认</th></tr></thead>
      <tbody>{''.join(decision_row(d) for d in ordered)}</tbody>
    </table>
    """


def decision_row(d: Decision) -> str:
    q = d.quote
    cls = ACTION_CLASS.get(d.action, "")
    code = q.code if q else d.code
    quote_name = f" / {q.name}" if q and q.name and not names_match(d.name, q.name) else ""
    pct = q.pct_chg if q else None
    gap = q.open_gap_pct if q else None
    reason = first_text(d.warnings or d.reasons)
    manual = first_text(d.manual_checks)
    return f"""
      <tr class="{cls}">
        <td><span class="row-action {cls}">{esc(d.action)}</span></td>
        <td><b>{esc(d.name)}</b><small>{esc(code)}{esc(quote_name)}</small></td>
        <td title="{esc(d.sector)}">{esc(d.sector)}</td>
        <td class="num">{fmt(q.price if q else None)}</td>
        <td class="num {sign_class(pct)}">{fmt_signed(pct)}%</td>
        <td class="num {sign_class(gap)}">{fmt_signed(gap)}%</td>
        <td class="num">{fmt(d.position_pct)}%</td>
        <td title="{esc(reason)}">{esc(reason)}</td>
        <td title="{esc(manual)}">{esc(manual)}</td>
      </tr>
    """


def side_panel(plan: Plan, decisions: List[Decision]) -> str:
    warnings = [x for d in decisions for x in d.warnings]
    manual = [x for d in decisions for x in d.manual_checks]
    no_trade = [x for d in decisions if d.action == "NO_TRADE" for x in d.reasons]
    market_no_trade = plan.market.get("global_no_trade_conditions") or []
    allowed = plan.market.get("allowed_modes") or []
    forbidden = plan.market.get("forbidden_modes") or []
    return f"""
      <section><h2>全局禁买</h2>{compact_list(market_no_trade or no_trade, 6)}</section>
      <section><h2>人工确认</h2>{compact_list(manual, 7)}</section>
      <section><h2>模式</h2><div class="mode-line"><b>允许</b>{esc(' / '.join(str(x) for x in allowed[:4]))}</div><div class="mode-line"><b>禁止</b>{esc(' / '.join(str(x) for x in forbidden[:4]))}</div></section>
      <section><h2>代码警告</h2>{compact_list(warnings, 4) if warnings else '<p class="ok-text">未发现 code/name 冲突</p>'}</section>
    """


def compact_list(items, limit: int) -> str:
    vals = dedup([str(x) for x in (items or []) if str(x).strip()])[:limit]
    if not vals:
        return '<p class="muted compact-empty">无</p>'
    return "<ul class='compact-list'>" + "".join(f"<li title='{esc(x)}'>{esc(x)}</li>" for x in vals) + "</ul>"


def markdown_to_html(markdown: str) -> str:
    lines = markdown.replace("\r\n", "\n").split("\n")
    out: List[str] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        trimmed = line.strip()
        if not trimmed:
            i += 1
            continue
        if trimmed.startswith("```"):
            code: List[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            if i < len(lines):
                i += 1
            out.append(f"<pre><code>{esc(chr(10).join(code))}</code></pre>")
            continue
        if is_rule(trimmed) and i + 2 < len(lines) and lines[i + 1].strip() and is_rule(lines[i + 2].strip()):
            out.append(f"<h2>{inline_markdown(lines[i + 1].strip())}</h2>")
            i += 3
            continue
        if is_rule(trimmed):
            out.append("<hr>")
            i += 1
            continue
        if is_table_start(lines, i):
            table_lines: List[str] = []
            while i < len(lines) and (is_pipe_line(lines[i]) or is_table_separator(lines[i])):
                table_lines.append(lines[i])
                i += 1
            out.append(render_markdown_table(table_lines))
            continue
        heading = heading_level(trimmed)
        if heading:
            level, text = heading
            out.append(f"<h{level}>{inline_markdown(text)}</h{level}>")
            i += 1
            continue
        if trimmed.startswith(("- ", "* ")):
            items: List[str] = []
            while i < len(lines) and lines[i].strip().startswith(("- ", "* ")):
                items.append(lines[i].strip()[2:])
                i += 1
            out.append("<ul>" + "".join(f"<li>{inline_markdown(x)}</li>" for x in items) + "</ul>")
            continue
        if ordered_item(trimmed):
            items: List[str] = []
            while i < len(lines) and ordered_item(lines[i].strip()):
                items.append(lines[i].strip().split(".", 1)[1].strip())
                i += 1
            out.append("<ol>" + "".join(f"<li>{inline_markdown(x)}</li>" for x in items) + "</ol>")
            continue
        paragraph: List[str] = []
        while i < len(lines) and lines[i].strip() and not block_start(lines, i):
            paragraph.append(lines[i].strip())
            i += 1
        out.append(f"<p>{inline_markdown(' '.join(paragraph))}</p>")
    return "".join(out)


def render_markdown_table(lines: List[str]) -> str:
    rows = [split_table_line(x) for x in lines if not is_table_separator(x)]
    if not rows:
        return ""
    head, body = rows[0], rows[1:]
    return "<div class='md-table-wrap'><table><thead><tr>" + "".join(f"<th>{inline_markdown(x)}</th>" for x in head) + "</tr></thead><tbody>" + "".join("<tr>" + "".join(f"<td>{inline_markdown(x)}</td>" for x in row) + "</tr>" for row in body) + "</tbody></table></div>"


def split_table_line(line: str) -> List[str]:
    raw = line.strip()
    if raw.startswith("|"):
        raw = raw[1:]
    if raw.endswith("|"):
        raw = raw[:-1]
    return [x.strip() for x in raw.split("|")]


def is_rule(trimmed: str) -> bool:
    return (len(trimmed) >= 6 and set(trimmed) == {"="}) or (len(trimmed) >= 3 and set(trimmed) == {"-"})


def is_pipe_line(line: str) -> bool:
    trimmed = line.strip()
    return trimmed.count("|") >= 2 and not all(ch in "|:- " for ch in trimmed)


def is_table_separator(line: str) -> bool:
    trimmed = line.strip().strip("|")
    if "|" not in trimmed:
        return False
    return all(set(part.strip()) <= set(":- ") and "-" in part for part in trimmed.split("|"))


def is_table_start(lines: List[str], index: int) -> bool:
    return is_pipe_line(lines[index] if index < len(lines) else "") and (
        is_table_separator(lines[index + 1] if index + 1 < len(lines) else "")
        or is_pipe_line(lines[index + 1] if index + 1 < len(lines) else "")
    )


def block_start(lines: List[str], index: int) -> bool:
    trimmed = lines[index].strip()
    return (
        trimmed.startswith("```")
        or is_rule(trimmed)
        or bool(heading_level(trimmed))
        or trimmed.startswith(("- ", "* "))
        or ordered_item(trimmed)
        or is_table_start(lines, index)
    )


def heading_level(trimmed: str):
    if not trimmed.startswith("#"):
        return None
    marks, _, text = trimmed.partition(" ")
    if 1 <= len(marks) <= 4 and set(marks) == {"#"} and text:
        return len(marks), text
    return None


def ordered_item(trimmed: str) -> bool:
    left, dot, rest = trimmed.partition(".")
    return bool(dot and left.isdigit() and rest.strip())


def inline_markdown(text: str) -> str:
    escaped = esc(text)
    escaped = escaped.replace("**", "<strong>", 1).replace("**", "</strong>", 1) if escaped.count("**") >= 2 else escaped
    return replace_inline_code(escaped)


def replace_inline_code(text: str) -> str:
    parts = text.split("`")
    if len(parts) < 3:
        return text
    out = []
    for idx, part in enumerate(parts):
        out.append(f"<code>{part}</code>" if idx % 2 else part)
    return "".join(out)


def tabs(active: str, date: str) -> str:
    q = f"date={esc(date)}"
    return f"<nav class='tabs'><a class=\"{'active' if active == 'dashboard' else ''}\" href='/?{q}'>Dashboard</a><a class=\"{'active' if active == 'review' else ''}\" href='/review?{q}'>全景复盘</a><a class=\"{'active' if active == 'log' else ''}\" href='/log?{q}'>Log</a></nav>"


def date_form(date: str, action: str = "/", refresh: Optional[int] = None) -> str:
    select = ""
    if refresh is not None:
        select = "<select name='refresh' title='行情刷新频次' onchange='this.form.submit()'>" + "".join(f"<option value='{x}'{' selected' if x == refresh else ''}>{x}s</option>" for x in REFRESH_OPTIONS) + "</select>"
    return f"<form method='get' action='{esc(action)}' class='date-form'><input type='date' name='date' value='{esc(date)}'>{select}<button type='submit'>切换日期</button></form>"


def page(title: str, body: str, refresh: int = 0, redirect_url: str = "") -> str:
    refresh_meta = f'<meta http-equiv="refresh" content="{refresh};url={esc(redirect_url)}">' if redirect_url else (f'<meta http-equiv="refresh" content="{refresh}">' if refresh else "")
    return f"<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'>{refresh_meta}<meta name='viewport' content='width=device-width, initial-scale=1'><title>{esc(title)}</title>{style_block()}{script_block()}</head>{body}</html>"


def json_for_script(value) -> str:
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c")


def style_block() -> str:
    return """<style>
:root{--bg:#eef2f6;--panel:#fff;--panel2:#f8fafc;--text:#101828;--muted:#475467;--line:#b8c2cc;--line-soft:#e4e7ec;--up:#b42318;--down:#067647;--warn:#a15c07;--blue:#175cd3;--gray:#344054;--disabled:#667085}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;padding:10px;background:var(--bg);color:var(--text);font:12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",Arial,sans-serif;overflow:hidden}.intake-body{overflow:auto}.dashboard-shell{height:calc(100vh - 20px);display:grid;grid-template-rows:auto auto auto minmax(0,1fr);gap:8px}header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0}.topbar{min-height:54px;padding:9px 12px;border:1px solid #cfd6dd;border-radius:8px;background:#fff;box-shadow:0 8px 24px rgba(16,24,40,.06)}h1{margin:0;font-size:22px;line-height:1.05;font-weight:950;letter-spacing:0}.muted{color:var(--muted);margin:2px 0 0}.right{text-align:right}.time{font-size:14px;font-weight:900;margin-bottom:5px;color:#111827;font-variant-numeric:tabular-nums}.links a{color:var(--blue);text-decoration:none;margin-left:8px;font-weight:900;border:1px solid #c7d7fe;background:#eff4ff;border-radius:6px;padding:3px 7px}.date-form{display:flex;justify-content:flex-end;align-items:center;gap:7px;margin:0 0 7px}.date-form input,.date-form select{background:var(--panel);border:1px solid var(--line);color:var(--text);border-radius:6px;padding:5px 7px;height:28px;font-weight:800}.date-form select{min-width:64px}.tabs{display:flex;align-items:center;gap:6px;min-height:32px}.tabs a{height:30px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);background:#fff;color:var(--gray);border-radius:6px;padding:0 12px;text-decoration:none;font-weight:900}.tabs a.active{background:var(--text);border-color:var(--text);color:#fff}button,.button-link{cursor:pointer;border:1px solid #164caa;background:var(--blue);color:#fff;border-radius:6px;padding:5px 9px;height:28px;font-weight:900;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.button-link.secondary{border-color:var(--line);background:#fff;color:var(--gray)}.danger-button{border-color:#b42318;background:#b42318;color:#fff}.intake-center{min-height:420px;display:flex;align-items:center;justify-content:center}.missing-plan{width:min(560px,100%);text-align:center}.panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px}.upload-box{border:1px dashed var(--line);border-radius:8px;padding:12px;background:var(--panel2)}.upload-box input{display:block;width:100%;color:var(--text)}textarea{display:block;width:100%;resize:vertical;background:#fff;border:1px solid var(--line);border-radius:8px;color:var(--text);padding:12px;margin:10px 0;font:13px/1.5 Consolas,"Microsoft YaHei",monospace}.notice{border-radius:8px;padding:10px 12px;margin:12px 0;background:var(--panel);border:1px solid var(--line)}.notice.bad{background:#fff1f0;border-color:#fecdca;color:var(--up)}.result{max-width:720px;margin:40px auto}.market-strip{display:grid;grid-template-columns:90px minmax(220px,1.3fr) 90px 70px 90px minmax(360px,1.5fr);gap:8px;min-height:50px}.market-strip>div{background:linear-gradient(180deg,#fff,#f9fbfd);border:1px solid var(--line);border-top:4px solid #98a2b3;border-radius:7px;padding:6px 8px;min-width:0;overflow:hidden;box-shadow:0 5px 14px rgba(16,24,40,.04)}.market-strip>div:nth-child(3){border-top-color:var(--up)}.market-strip>div:nth-child(4){border-top-color:var(--warn)}.market-strip>div:nth-child(5){border-top-color:var(--down)}.market-strip>div:nth-child(6){border-top-color:var(--blue)}.market-strip span{display:block;color:var(--muted);font-size:11px;font-weight:800}.market-strip b{display:block;margin-top:2px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.action-counts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.mini-pill{border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:4px 7px;line-height:1;font-weight:900}.mini-pill b{display:inline;margin-left:5px;color:inherit;opacity:.78}.dashboard-main{min-height:0;display:grid;grid-template-columns:minmax(850px,1fr) 330px;gap:8px}.table-panel,.side-panel{min-height:0;background:var(--panel);border:1px solid var(--line);border-radius:7px;overflow:hidden;box-shadow:0 8px 24px rgba(16,24,40,.05)}.decision-table{width:100%;height:100%;border-collapse:collapse;table-layout:fixed}.decision-table th{color:var(--gray);font-size:11px;font-weight:900;text-align:left;padding:6px 7px;border-bottom:1px solid var(--line);background:#e9eef5}.decision-table td{color:var(--text);padding:5px 7px;border-bottom:1px solid var(--line-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}.decision-table tbody tr{height:38px}.decision-table tbody tr:nth-child(even){background:#fafcff}.decision-table tbody tr.buy-confirm{background:#ffe7e3}.decision-table tbody tr.buy-small{background:#fff1e6}.decision-table tbody tr.reduce{background:#fff7d6}.decision-table tbody tr.sell{background:#dcfae6}.decision-table tbody tr.wait{background:#f8fafc}.decision-table tbody tr.no-trade{background:#eef2f6;color:#667085}.decision-table tbody tr.buy-confirm td:first-child,.decision-table tbody tr.buy-small td:first-child{box-shadow:inset 5px 0 0 var(--up)}.decision-table tbody tr.sell td:first-child{box-shadow:inset 5px 0 0 var(--down)}.decision-table tbody tr.reduce td:first-child{box-shadow:inset 5px 0 0 var(--warn)}.decision-table tbody tr.no-trade td:first-child{box-shadow:inset 5px 0 0 #98a2b3}.decision-table th:nth-child(1),.decision-table td:nth-child(1){width:92px}.decision-table th:nth-child(2),.decision-table td:nth-child(2){width:148px}.decision-table th:nth-child(3),.decision-table td:nth-child(3){width:132px}.decision-table th:nth-child(4),.decision-table td:nth-child(4),.decision-table th:nth-child(5),.decision-table td:nth-child(5),.decision-table th:nth-child(6),.decision-table td:nth-child(6),.decision-table th:nth-child(7),.decision-table td:nth-child(7){width:62px}.decision-table small{display:block;color:var(--muted);font-size:10px;line-height:1.1;overflow:hidden;text-overflow:ellipsis}.num{text-align:right;font-variant-numeric:tabular-nums}.up-num{color:var(--up)!important;font-weight:950}.down-num{color:var(--down)!important;font-weight:950}.flat-num{color:var(--gray)}.row-action{display:inline-block;min-width:76px;text-align:center;border:1px solid currentColor;border-radius:6px;padding:3px 5px;font-weight:950;font-size:10px}.side-panel{padding:8px;display:grid;grid-template-rows:auto auto auto 1fr;gap:8px}.side-panel section{min-height:0;border-bottom:1px solid var(--line-soft);padding-bottom:6px;overflow:hidden}.side-panel h2{color:var(--text);font-size:13px;margin:0 0 5px;border-left:4px solid var(--blue);padding-left:7px;line-height:1.2}.compact-list{margin:0;padding:0;list-style:none;color:var(--text)}.compact-list li{margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.compact-empty{margin:0}.mode-line{margin:0 0 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text)}.mode-line b{color:var(--muted);margin-right:8px}.ok-text{color:var(--down);margin:0;font-weight:900}.review-shell{height:calc(100vh - 20px);display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.review-main{min-height:0;display:grid;grid-template-columns:330px minmax(0,1fr);gap:8px}.review-tools{min-height:0;overflow:auto}.review-tools form{margin:0 0 10px}.review-tools h2{font-size:13px;margin:12px 0 8px;border-left:4px solid var(--blue);padding-left:7px}.review-tools h2:first-child{margin-top:0}.review-input{min-height:150px}.markdown-panel{min-height:0;background:#fff;border:1px solid var(--line);border-radius:8px;overflow:hidden;box-shadow:0 8px 24px rgba(16,24,40,.05)}.markdown-body{height:100%;overflow:auto;padding:18px 22px;color:var(--text);font-size:14px;line-height:1.62}.markdown-body h1{font-size:24px;margin:0 0 14px;padding-bottom:8px;border-bottom:2px solid var(--line)}.markdown-body h2{font-size:18px;margin:22px 0 10px;border-left:5px solid var(--blue);padding-left:10px}.markdown-body h3{font-size:15px;margin:18px 0 8px}.markdown-body h4{font-size:14px;margin:14px 0 6px}.markdown-body p{margin:8px 0}.markdown-body ul,.markdown-body ol{margin:8px 0 10px 22px;padding:0}.markdown-body li{margin:3px 0}.markdown-body hr{border:0;border-top:1px solid var(--line);margin:16px 0}.markdown-body code{background:#eef2f6;border:1px solid #d0d5dd;border-radius:4px;padding:1px 4px;color:#344054}.markdown-body pre{white-space:pre-wrap;background:#111827;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#fef3c7;overflow:auto}.markdown-body pre code{background:transparent;border:0;color:inherit;padding:0}.md-table-wrap{overflow:auto;margin:10px 0 16px;border:1px solid var(--line);border-radius:7px}.markdown-body table{width:100%;border-collapse:collapse;min-width:680px}.markdown-body th,.markdown-body td{border-bottom:1px solid var(--line-soft);border-right:1px solid var(--line-soft);padding:7px 8px;vertical-align:top}.markdown-body th{background:#e9eef5;text-align:left;color:var(--gray);font-weight:950}.markdown-body tr:nth-child(even) td{background:#fafcff}.markdown-body td:last-child,.markdown-body th:last-child{border-right:0}.empty-review{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--muted);text-align:center}.sell{border-color:#abefc6!important;color:var(--down)}.reduce{border-color:#fedf89!important;color:var(--warn)}.buy-confirm{border-color:#fecdca!important;color:var(--up)}.buy-small{border-color:#fed7aa!important;color:#c2410c}.hold{border-color:#b2ccff!important;color:var(--blue)}.wait{border-color:#cfd6dd!important;color:var(--gray)}.no-trade{border-color:#d0d5dd!important;color:var(--disabled)}.mini-pill.sell{background:#dcfae6;color:var(--down);border-color:#86efac}.mini-pill.reduce{background:#fff7d6;color:var(--warn);border-color:#facc15}.mini-pill.buy-confirm{background:#ffe7e3;color:var(--up);border-color:#fca5a5}.mini-pill.buy-small{background:#fff1e6;color:#c2410c;border-color:#fdba74}.mini-pill.hold{background:#eff4ff;color:var(--blue);border-color:#b2ccff}.row-action.sell{background:var(--down);border-color:var(--down)!important;color:#fff}.row-action.reduce{background:var(--warn);border-color:var(--warn)!important;color:#fff}.row-action.buy-confirm{background:var(--up);border-color:var(--up)!important;color:#fff}.row-action.buy-small{background:#c2410c;border-color:#c2410c!important;color:#fff}.row-action.hold{background:var(--blue);border-color:var(--blue)!important;color:#fff}.row-action.wait{background:var(--gray);border-color:var(--gray)!important;color:#fff}.row-action.no-trade{background:#eef2f6;border-color:#cfd6dd!important;color:#344054}.error-box{background:var(--panel);border:1px solid #fecdca;border-radius:8px;padding:16px}pre{white-space:pre-wrap;background:#111827;border:1px solid #1f2937;border-radius:8px;padding:12px;color:#fef3c7}@media(max-width:1000px){body{overflow:auto}.dashboard-shell,.review-shell{height:auto}.market-strip{grid-template-columns:1fr 1fr}.dashboard-main,.review-main{grid-template-columns:1fr}.side-panel{display:block}.markdown-panel{height:70vh}}
.log-shell{height:calc(100vh - 20px);display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.log-main{min-height:0;display:grid;grid-template-columns:350px minmax(0,1fr);gap:8px}.timeline-panel,.log-detail{min-height:0;background:var(--panel);border:1px solid var(--line);border-radius:7px;overflow:hidden;box-shadow:0 8px 24px rgba(16,24,40,.05)}.timeline-panel{padding:10px;display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.timeline-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.timeline-head b{display:block;font-size:14px}.timeline-head span{display:block;color:var(--muted);font-weight:800}.timeline-range{width:100%;accent-color:var(--blue)}.timeline-list{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:6px}.timeline-item{height:auto;min-height:58px;display:block;text-align:left;border:1px solid var(--line);background:#fff;color:var(--text);border-radius:7px;padding:7px}.timeline-item.active{border-color:var(--blue);box-shadow:inset 4px 0 0 var(--blue)}.timeline-item.changed{background:#fffdf5}.timeline-item span{display:flex;align-items:center;justify-content:space-between;gap:8px}.timeline-item em{font-style:normal;color:var(--muted);font-weight:900}.timeline-item small{display:block;color:var(--muted);margin:2px 0 5px}.timeline-empty{color:var(--muted);padding:12px}.log-detail{padding:10px;display:grid;grid-template-rows:auto auto minmax(0,1fr);gap:8px}.log-summary{border:1px solid var(--line-soft);background:var(--panel2);border-radius:7px;padding:8px}.log-summary>div:first-child{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}.log-summary span{color:var(--muted);font-weight:800}.change-line{margin:6px 0 0;color:var(--blue);font-weight:900}.log-error{color:var(--up);font-weight:900;min-height:14px}.log-grid{min-height:0;overflow:auto}.log-table{width:100%;height:100%;border-collapse:collapse;table-layout:fixed}.log-table th{color:var(--gray);font-size:11px;font-weight:900;text-align:left;padding:6px 7px;border-bottom:1px solid var(--line);background:#e9eef5}.log-table td{color:var(--text);padding:5px 7px;border-bottom:1px solid var(--line-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}.log-table th:nth-child(1),.log-table td:nth-child(1){width:150px}.log-table th:nth-child(2),.log-table td:nth-child(2){width:96px}.log-table th:nth-child(3),.log-table td:nth-child(3){width:70px;text-align:right}.log-table th:nth-child(4),.log-table td:nth-child(4){width:70px;text-align:right}.log-table th:nth-child(5),.log-table td:nth-child(5){width:220px}.trace-line{display:flex;gap:4px;overflow:hidden}.trace-step{display:inline-flex;align-items:center;gap:4px;max-width:170px;border:1px solid var(--line);border-radius:999px;background:#fff;padding:2px 6px;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.trace-step b{color:var(--gray)}.trace-step.pass{border-color:#86efac;background:#dcfae6;color:var(--down)}.trace-step.wait,.trace-step.manual{border-color:#c7d7fe;background:#eff4ff;color:var(--blue)}.trace-step.block{border-color:#fca5a5;background:#ffe7e3;color:var(--up)}@media(max-width:1000px){.log-shell{height:auto}.log-main{grid-template-columns:1fr}.log-detail{min-height:70vh}}
</style>"""


def script_block() -> str:
    return """<script>
document.addEventListener("DOMContentLoaded", () => {
  const clocks = Array.from(document.querySelectorAll("[data-live-clock]"));
  const tick = () => {
    const now = new Date().toLocaleString("zh-CN", { hour12: false });
    clocks.forEach((el) => { el.textContent = now; });
  };
  tick();
  setInterval(tick, 1000);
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
</script>"""


def decision_to_json(d: Decision) -> dict:
    q = d.quote
    return {
        "name": d.name,
        "code": q.code if q else d.code,
        "sector": d.sector,
        "category": d.category,
        "action": d.action,
        "position_pct": d.position_pct,
        "reasons": d.reasons,
        "warnings": d.warnings,
        "manual_checks": d.manual_checks,
        "quote": quote_to_json(q),
        "trace": d.trace,
    }


def quote_to_json(q: Optional[Quote]) -> Optional[dict]:
    if q is None:
        return None
    return {
        "code": q.code,
        "name": q.name,
        "price": q.price,
        "pct_chg": q.pct_chg,
        "open": q.open,
        "prev_close": q.prev_close,
        "open_gap_pct": q.open_gap_pct,
        "high": q.high,
        "low": q.low,
        "amount": q.amount,
        "volume": q.volume,
        "turnover": q.turnover,
        "volume_ratio": q.volume_ratio,
        "source": q.source,
    }


def parse_post_data(content_type: str, body: bytes) -> tuple[dict, dict]:
    if content_type.lower().startswith("multipart/form-data"):
        return parse_multipart_form(content_type, body)
    text = body.decode("utf-8", errors="replace")
    return parse_qs(text, keep_blank_values=True), {}


def parse_multipart_form(content_type: str, body: bytes) -> tuple[dict, dict]:
    boundary = header_param(content_type, "boundary")
    if not boundary:
        raise PlanWorkflowError("上传请求缺少 multipart boundary。")
    delimiter = b"--" + boundary.encode("utf-8")
    fields: dict = {}
    files: dict = {}
    for raw_part in body.split(delimiter):
        part = raw_part.strip(b"\r\n")
        if not part or part == b"--":
            continue
        if part.endswith(b"--"):
            part = part[:-2].rstrip(b"\r\n")
        header_blob, sep, content = part.partition(b"\r\n\r\n")
        if not sep:
            header_blob, sep, content = part.partition(b"\n\n")
        if not sep:
            continue
        part_headers = parse_multipart_headers(header_blob)
        disposition = part_headers.get("content-disposition", "")
        name = header_param(disposition, "name")
        if not name:
            continue
        filename = header_param(disposition, "filename")
        content = content.rstrip(b"\r\n")
        if filename is None:
            fields.setdefault(name, []).append(content.decode("utf-8", errors="replace"))
        else:
            files.setdefault(name, []).append({"filename": filename, "content": content})
    return fields, files


def parse_multipart_headers(header_blob: bytes) -> dict:
    headers = {}
    text = header_blob.decode("utf-8", errors="replace")
    for line in text.replace("\r\n", "\n").split("\n"):
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        headers[key.strip().lower()] = value.strip()
    return headers


def header_param(header: str, name: str) -> str | None:
    target = name.lower()
    for chunk in header.split(";"):
        if "=" not in chunk:
            continue
        key, value = chunk.split("=", 1)
        if key.strip().lower() != target:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] == '"':
            value = value[1:-1].replace('\\"', '"')
        return value
    return None


def extract_uploaded_text(form: dict, files: dict, file_fields: tuple[str, ...], text_fields: tuple[str, ...]) -> str:
    for field_name in file_fields:
        for item in files.get(field_name, []):
            content = item.get("content") or b""
            if content.strip():
                return content.decode("utf-8-sig", errors="replace")
    for field_name in text_fields:
        value = (form.get(field_name) or [""])[0]
        if value.strip():
            return value
    return ""


def normalize_phase(value: Optional[str]) -> Optional[str]:
    return value if value in {"925", "935", "intraday"} else None


def normalize_refresh(value: Optional[str]) -> int:
    try:
        n = int(value or 5)
    except ValueError:
        n = 5
    return n if n in REFRESH_OPTIONS else 5


def first_text(items: List[str], default: str = "") -> str:
    vals = dedup([str(x) for x in items if str(x).strip()])
    return vals[0] if vals else default


def fmt(x) -> str:
    if x is None:
        return "-"
    try:
        return f"{float(x):.2f}"
    except Exception:
        return str(x)


def fmt_signed(x) -> str:
    if x is None:
        return "-"
    try:
        value = float(x)
    except Exception:
        return str(x)
    return f"{'+' if value > 0 else ''}{value:.2f}"


def sign_class(x) -> str:
    try:
        value = float(x)
    except Exception:
        return "flat-num"
    if value > 0:
        return "up-num"
    if value < 0:
        return "down-num"
    return "flat-num"


def dedup(items: List[str]) -> List[str]:
    seen = set()
    out = []
    for x in items:
        if x not in seen:
            out.append(x)
            seen.add(x)
    return out


def esc(x) -> str:
    return html.escape("" if x is None else str(x), quote=True)


def now_text() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="粪海狂蛆V2 本地备用 Dashboard")
    parser.add_argument("--plans-dir", default="plans", help="日期工作流目录，默认 plans")
    parser.add_argument("--provider", choices=["auto", "em", "tencent", "mock"], default="auto", help="行情源：auto / em / tencent / mock")
    parser.add_argument("--mock-data", default="samples/mock_quotes.csv", help="mock 行情 CSV")
    parser.add_argument("--aliases", default="config/symbol_aliases.yaml", help="名称到代码 fallback 映射")
    parser.add_argument("--phase", choices=["925", "935", "intraday"], default=None, help="固定阶段；不填则按本地时间自动判断")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认127.0.0.1")
    parser.add_argument("--port", type=int, default=8787, help="监听端口，默认8787")
    parser.add_argument("--no-proxy", action="store_true", help="禁用 HTTP_PROXY/HTTPS_PROXY/ALL_PROXY 环境代理后再请求行情")
    parser.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    parser.add_argument("--quiet", action="store_true", help="减少访问日志输出")
    args = parser.parse_args(argv)
    args.date = normalize_plan_date(None)

    state = LocalDashboardState(args)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(state))
    url = f"http://{args.host}:{args.port}/"
    print(f"Local fallback dashboard running: {url}")
    print(f"plans_dir={args.plans_dir} default_date={args.date} provider={args.provider}")
    print("Press Ctrl+C to stop.")
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nDashboard stopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
