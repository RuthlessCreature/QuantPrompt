from __future__ import annotations

import argparse
import html
import json
import time
import webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, List, Optional
from urllib.parse import parse_qs, urlparse

from .data_provider import AutoProvider, EastMoneyDirectProvider, MockProvider, TencentQuoteProvider, names_match
from .models import Decision, Plan, Quote
from .plan_reader import load_plan
from .plan_workflow import (
    PlanWorkflowError,
    ensure_plan_from_review,
    generate_review_and_plan,
    get_ai_api_key,
    normalize_plan_date,
    plan_paths,
    save_review_and_plan,
    save_plan_yaml,
)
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
    """Best-effort phase detection based on local clock.

    A股阶段不是交易判断来源，只用于页面默认展示；用户可以用 ?phase=925/935/intraday 手动覆盖。
    """
    now = datetime.now()
    hm = now.hour * 100 + now.minute
    if hm < 930:
        return "925"
    if hm < 940:
        return "935"
    return "intraday"


class DashboardState:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        self.last_ok: Optional[dict] = None
        self.last_error: Optional[str] = None

    def workflow_enabled(self) -> bool:
        return True

    def api_key(self) -> str | None:
        return get_ai_api_key(self.args.ai_api_key, self.args.ai_api_key_env)

    def resolve_plan_date(self, value: Optional[str] = None) -> str:
        return normalize_plan_date(value or self.args.date)

    def resolve_plan_path(self, plan_date: Optional[str] = None) -> Path:
        plan_date = self.resolve_plan_date(plan_date)
        paths = plan_paths(self.args.plans_dir, plan_date)
        if paths.yaml_path.exists():
            return paths.yaml_path
        if paths.review_path.exists():
            ensure_plan_from_review(
                plans_dir=self.args.plans_dir,
                plan_date=plan_date,
                api_key=self.api_key(),
                model=self.args.ai_model,
                base_url=self.args.ai_base_url,
                compiler_prompt=self.args.compiler_prompt,
                trade_style=self.args.trade_style,
                max_tokens=self.args.ai_max_tokens,
                reasoning_effort=self.args.ai_reasoning_effort,
                text_verbosity=self.args.ai_text_verbosity,
                reasoning_summary=self.args.ai_reasoning_summary,
                cache_key=self.args.ai_cache_key,
            )
            return paths.yaml_path
        raise PlanWorkflowError(f"缺少 {paths.yaml_path.name}。请上传或粘贴 YAML，或使用 AI 生成。")

    def save_pasted_yaml(self, plan_date: str, text: str):
        return save_plan_yaml(self.args.plans_dir, plan_date, text)

    def compile_existing_review(self, plan_date: str):
        return ensure_plan_from_review(
            plans_dir=self.args.plans_dir,
            plan_date=plan_date,
            api_key=self.api_key(),
            model=self.args.ai_model,
            base_url=self.args.ai_base_url,
            compiler_prompt=self.args.compiler_prompt,
            trade_style=self.args.trade_style,
            max_tokens=self.args.ai_max_tokens,
            reasoning_effort=self.args.ai_reasoning_effort,
            text_verbosity=self.args.ai_text_verbosity,
            reasoning_summary=self.args.ai_reasoning_summary,
            cache_key=self.args.ai_cache_key,
            force=True,
        )

    def generate_plan_from_source(self, plan_date: str, text: str):
        return save_review_and_plan(
            plans_dir=self.args.plans_dir,
            plan_date=plan_date,
            review_text=text,
            api_key=self.api_key(),
            model=self.args.ai_model,
            base_url=self.args.ai_base_url,
            compiler_prompt=self.args.compiler_prompt,
            trade_style=self.args.trade_style,
            max_tokens=self.args.ai_max_tokens,
            reasoning_effort=self.args.ai_reasoning_effort,
            text_verbosity=self.args.ai_text_verbosity,
            reasoning_summary=self.args.ai_reasoning_summary,
            cache_key=self.args.ai_cache_key,
        )

    def auto_generate_plan(self, plan_date: str):
        return generate_review_and_plan(
            plans_dir=self.args.plans_dir,
            plan_date=plan_date,
            api_key=self.api_key(),
            model=self.args.ai_model,
            base_url=self.args.ai_base_url,
            compiler_prompt=self.args.compiler_prompt,
            trade_style=self.args.trade_style,
            max_tokens=self.args.ai_max_tokens,
            reasoning_effort=self.args.ai_reasoning_effort,
            text_verbosity=self.args.ai_text_verbosity,
            reasoning_summary=self.args.ai_reasoning_summary,
            cache_key=self.args.ai_cache_key,
        )

    def run_once(self, phase: Optional[str] = None, plan_date: Optional[str] = None) -> dict:
        phase = phase or self.args.phase or auto_phase()
        started = time.time()
        resolved_date = self.resolve_plan_date(plan_date)
        plan_path = self.resolve_plan_path(resolved_date)
        plan = load_plan(plan_path)
        provider = build_provider(self.args.provider, self.args.aliases, self.args.no_proxy, self.args.mock_data)
        quotes = provider.load_quotes(plan.stocks)
        engine = RuleEngine(plan, quotes, phase=phase)
        decisions = engine.run()
        markdown = render_markdown(plan, decisions, phase)
        elapsed_ms = int((time.time() - started) * 1000)
        result = {
            "ok": True,
            "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "elapsed_ms": elapsed_ms,
            "phase": phase,
            "plan_date": plan.date,
            "selected_date": resolved_date,
            "plan_path": str(plan_path),
            "provider": self.args.provider,
            "plan": plan,
            "decisions": decisions,
            "markdown": markdown,
        }
        self.last_ok = result
        self.last_error = None
        return result


def make_handler(state: DashboardState):
    class Handler(BaseHTTPRequestHandler):
        server_version = "MorningTraderDashboard/0.5"

        def log_message(self, fmt: str, *args):
            if not state.args.quiet:
                super().log_message(fmt, *args)

        def do_GET(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            phase = (qs.get("phase") or [None])[0]
            plan_date = (qs.get("date") or [None])[0]
            if phase not in {"925", "935", "intraday", None}:
                phase = None

            if parsed.path in {"/", "/dashboard"}:
                self._send_html(render_dashboard(state, phase=phase, plan_date=plan_date), status=200)
                return
            if parsed.path == "/report.md":
                self._send_text(render_report_text(state, phase=phase, plan_date=plan_date), content_type="text/markdown; charset=utf-8")
                return
            if parsed.path == "/api/status":
                self._send_json(render_json_status(state, phase=phase, plan_date=plan_date))
                return
            self._send_html(render_not_found(), status=404)

        def do_POST(self):
            parsed = urlparse(self.path)
            try:
                length = int(self.headers.get("Content-Length") or "0")
                body = self.rfile.read(length)
                form, files = parse_post_data(self.headers.get("Content-Type") or "", body)
                plan_date = state.resolve_plan_date((form.get("date") or [None])[0])
                if parsed.path in {"/api/plan", "/api/review"}:
                    text = extract_uploaded_plan_text(form, files)
                    state.save_pasted_yaml(plan_date, text)
                    self._send_html(render_action_result("已保存 plan.yaml", plan_date), status=200)
                    return
                if parsed.path == "/api/source":
                    text = extract_uploaded_source_text(form, files)
                    state.generate_plan_from_source(plan_date, text)
                    self._send_html(render_action_result("已用 AI 生成 plan.yaml", plan_date), status=200)
                    return
                if parsed.path == "/api/compile":
                    state.compile_existing_review(plan_date)
                    self._send_html(render_action_result("已重新编译 plan.yaml", plan_date), status=200)
                    return
                if parsed.path == "/api/generate":
                    state.auto_generate_plan(plan_date)
                    self._send_html(render_action_result("已自动整理源材料并生成 plan.yaml", plan_date), status=200)
                    return
                self._send_html(render_not_found(), status=404)
            except Exception as exc:
                msg = f"{type(exc).__name__}: {exc}"
                self._send_html(render_action_error(msg), status=500)

        def _send_html(self, body: str, status: int = 200):
            data = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _send_text(self, body: str, content_type: str = "text/plain; charset=utf-8", status: int = 200):
            data = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _send_json(self, obj: dict, status: int = 200):
            data = json.dumps(obj, ensure_ascii=False, indent=2).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return Handler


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


def extract_uploaded_plan_text(form: dict, files: dict) -> str:
    for field_name in ("plan_file", "file"):
        for item in files.get(field_name, []):
            content = item.get("content") or b""
            if content.strip():
                return content.decode("utf-8-sig", errors="replace")
    return (form.get("plan_yaml") or form.get("review_text") or [""])[0]


def extract_uploaded_source_text(form: dict, files: dict) -> str:
    for field_name in ("source_file", "review_file", "file"):
        for item in files.get(field_name, []):
            content = item.get("content") or b""
            if content.strip():
                return content.decode("utf-8-sig", errors="replace")
    return (form.get("source_text") or form.get("review_text") or [""])[0]


def render_dashboard(state: DashboardState, phase: Optional[str] = None, plan_date: Optional[str] = None) -> str:
    refresh = max(3, int(state.args.refresh))
    selected_date = state.resolve_plan_date(plan_date)
    if state.workflow_enabled():
        paths = plan_paths(state.args.plans_dir, selected_date)
        if not paths.yaml_path.exists() and not paths.review_path.exists():
            return render_plan_intake_html(state, selected_date, refresh, missing_yaml=True)
        if paths.review_path.exists() and not paths.yaml_path.exists() and not state.api_key():
            return render_plan_intake_html(state, selected_date, refresh, error="缺少 plan.yaml。可以上传或粘贴 YAML；已有复盘源材料但缺少 AI API Key，无法自动编译。")
    try:
        result = state.run_once(phase=phase, plan_date=selected_date)
        return render_ok_html(result, refresh=refresh, args=state.args)
    except PlanWorkflowError as exc:
        return render_plan_intake_html(state, selected_date, refresh, error=str(exc))
    except Exception as exc:
        state.last_error = f"{type(exc).__name__}: {exc}"
        return render_error_html(state.last_error, refresh=refresh, args=state.args, last_ok=state.last_ok)


def render_report_text(state: DashboardState, phase: Optional[str] = None, plan_date: Optional[str] = None) -> str:
    try:
        result = state.run_once(phase=phase, plan_date=plan_date)
        return result["markdown"]
    except Exception as exc:
        return f"DATA_PROVIDER_OR_PLAN_ERROR: {type(exc).__name__}: {exc}\n\n默认动作：NO_TRADE。\n"


def render_json_status(state: DashboardState, phase: Optional[str] = None, plan_date: Optional[str] = None) -> dict:
    try:
        result = state.run_once(phase=phase, plan_date=plan_date)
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
    except Exception as exc:
        return {
            "ok": False,
            "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "error": f"{type(exc).__name__}: {exc}",
            "default_action": "NO_TRADE",
        }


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


def render_ok_html(result: dict, refresh: int, args: argparse.Namespace) -> str:
    plan: Plan = result["plan"]
    decisions: List[Decision] = result["decisions"]
    grouped: Dict[str, List[Decision]] = {a: [] for a in ACTION_ORDER}
    for d in decisions:
        grouped.setdefault(d.action, []).append(d)

    counts = {a: len(grouped.get(a, [])) for a in ACTION_ORDER}
    action_tabs = "".join(f'<span class="mini-pill {ACTION_CLASS.get(a, "")}">{a}<b>{counts[a]}</b></span>' for a in ACTION_ORDER if counts[a])
    decision_table = render_decision_table(decisions)
    side_panel = render_side_panel(plan, decisions)

    market_state = esc(plan.market.get("state", ""))
    risk_level = esc(plan.market.get("risk_level", ""))
    emotion = esc(plan.market.get("emotion_score", ""))
    max_pos = esc(plan.market.get("max_total_position_pct", ""))
    selected_date = esc(result.get("selected_date") or plan.date)
    date_q = f"date={selected_date}"

    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="{refresh}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Morning Trader Dashboard</title>
  {style_block()}
</head>
<body class="dashboard-body">
  <div class="dashboard-shell">
  <header class="topbar">
    <div>
      <h1>A股早盘作战 Dashboard</h1>
      <p class="muted">每 {refresh}s 自动刷新｜计划日 {selected_date}｜phase {esc(result['phase'])}｜provider {esc(result['provider'])}｜耗时 {result['elapsed_ms']}ms</p>
      <p class="muted">读取本地日计划；启动参数不需要日期路径</p>
    </div>
    <div class="right">
      <div class="time">{esc(result['generated_at'])}</div>
      {render_date_form(selected_date)}
      <div class="links">
        <a href="/?{date_q}&phase=925">925</a>
        <a href="/?{date_q}&phase=935">935</a>
        <a href="/?{date_q}&phase=intraday">intraday</a>
        <a href="/report.md?{date_q}" target="_blank">Markdown</a>
        <a href="/api/status?{date_q}" target="_blank">JSON</a>
      </div>
    </div>
  </header>

  <section class="market-strip">
    <div><span>日期</span><b>{esc(plan.date)}</b></div>
    <div><span>市场状态</span><b>{market_state}</b></div>
    <div><span>风险</span><b>{risk_level}</b></div>
    <div><span>情绪分</span><b>{emotion}</b></div>
    <div><span>总仓上限</span><b>{max_pos}%</b></div>
    <div class="action-counts">{action_tabs}</div>
  </section>

  <main class="dashboard-main">
    <section class="table-panel">{decision_table}</section>
    <aside class="side-panel">{side_panel}</aside>
  </main>
  </div>
</body>
</html>"""


def render_action_section(action: str, decisions: List[Decision]) -> str:
    cards = "".join(render_decision_card(d) for d in decisions)
    return f'<section class="action-section" id="{action}"><h2 class="{ACTION_CLASS.get(action, "")}">{action} <span>{len(decisions)}</span></h2><div class="grid">{cards}</div></section>'


def render_decision_card(d: Decision) -> str:
    q = d.quote
    quote_line = "无行情"
    code = d.code or ""
    pct = ""
    gap = ""
    price = ""
    if q:
        code = q.code
        price = fmt(q.price)
        pct = fmt(q.pct_chg)
        gap = fmt(q.open_gap_pct)
        quote_line = f"现价 {price}｜涨跌 {pct}%｜开盘Gap {gap}%｜{esc(q.source)}"
    reasons = render_list(d.reasons, "触发原因", limit=6)
    warnings = render_list(d.warnings, "警告", limit=4)
    manual = render_list(d.manual_checks, "人工确认", limit=8)
    cls = ACTION_CLASS.get(d.action, "")
    return f"""
    <article class="card {cls}">
      <div class="card-head">
        <div>
          <h3>{esc(d.name)} <small>{esc(code)}</small></h3>
          <p>{esc(d.sector)}｜{esc(d.category)}</p>
        </div>
        <div class="action-badge {cls}">{esc(d.action)}</div>
      </div>
      <div class="quote">{quote_line}</div>
      <div class="pos">建议仓位：<b>{fmt(d.position_pct)}%</b></div>
      {reasons}
      {warnings}
      {manual}
    </article>
    """


def render_list(items: List[str], title: str, limit: int = 6) -> str:
    if not items:
        return ""
    body = "".join(f"<li>{esc(x)}</li>" for x in dedup(items)[:limit])
    return f"<div class='list'><b>{esc(title)}</b><ul>{body}</ul></div>"


def render_decision_table(decisions: List[Decision]) -> str:
    ordered = sorted(decisions, key=lambda d: (ACTION_ORDER.index(d.action) if d.action in ACTION_ORDER else 99, d.name))
    rows = "".join(render_decision_row(d) for d in ordered)
    return f"""
    <table class="decision-table">
      <thead>
        <tr>
          <th>动作</th>
          <th>标的</th>
          <th>板块</th>
          <th>价格</th>
          <th>涨跌</th>
          <th>Gap</th>
          <th>仓位</th>
          <th>触发 / 风险</th>
          <th>人工确认</th>
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
    """


def render_decision_row(d: Decision) -> str:
    q = d.quote
    cls = ACTION_CLASS.get(d.action, "")
    code = q.code if q else d.code
    price = fmt(q.price) if q else "-"
    pct = fmt(q.pct_chg) if q else "-"
    gap = fmt(q.open_gap_pct) if q else "-"
    pct_cls = sign_class(q.pct_chg if q else None)
    gap_cls = sign_class(q.open_gap_pct if q else None)
    reason = first_text(d.warnings or d.reasons)
    manual = first_text(d.manual_checks)
    quote_name = f" / {q.name}" if q and q.name and not names_match(d.name, q.name) else ""
    return f"""
      <tr class="{cls}">
        <td><span class="row-action {cls}">{esc(d.action)}</span></td>
        <td><b>{esc(d.name)}</b><small>{esc(code)}{esc(quote_name)}</small></td>
        <td title="{esc(d.sector)}">{esc(d.sector)}</td>
        <td class="num">{price}</td>
        <td class="num {pct_cls}">{pct}%</td>
        <td class="num {gap_cls}">{gap}%</td>
        <td class="num">{fmt(d.position_pct)}%</td>
        <td title="{esc(reason)}">{esc(reason)}</td>
        <td title="{esc(manual)}">{esc(manual)}</td>
      </tr>
    """


def render_side_panel(plan: Plan, decisions: List[Decision]) -> str:
    warnings = []
    manual = []
    no_trade = []
    for d in decisions:
        warnings.extend(d.warnings)
        manual.extend(d.manual_checks)
        if d.action == "NO_TRADE":
            no_trade.extend(d.reasons)
    market_no_trade = plan.market.get("global_no_trade_conditions") or []
    allowed = plan.market.get("allowed_modes") or []
    forbidden = plan.market.get("forbidden_modes") or []
    return f"""
      <section>
        <h2>全局禁买</h2>
        {render_compact_list(market_no_trade or no_trade, 6)}
      </section>
      <section>
        <h2>人工确认</h2>
        {render_compact_list(manual, 7)}
      </section>
      <section>
        <h2>模式</h2>
        <div class="mode-line"><b>允许</b>{esc(' / '.join(str(x) for x in allowed[:4]))}</div>
        <div class="mode-line"><b>禁止</b>{esc(' / '.join(str(x) for x in forbidden[:4]))}</div>
      </section>
      <section>
        <h2>代码警告</h2>
        {render_compact_list(warnings, 4) if warnings else '<p class="ok-text">未发现 code/name 冲突</p>'}
      </section>
    """


def render_compact_list(items, limit: int) -> str:
    vals = dedup([str(x) for x in (items or []) if str(x).strip()])
    if not vals:
        return '<p class="muted compact-empty">无</p>'
    return "<ul class='compact-list'>" + "".join(f"<li title='{esc(x)}'>{esc(x)}</li>" for x in vals[:limit]) + "</ul>"


def first_text(items: List[str], default: str = "") -> str:
    vals = dedup([str(x) for x in items if str(x).strip()])
    return vals[0] if vals else default


def render_plan_intake_html(
    state: DashboardState,
    plan_date: str,
    refresh: int,
    missing_yaml: bool = False,
    error: str | None = None,
) -> str:
    paths = plan_paths(state.args.plans_dir, plan_date)
    review_preview = ""
    compile_panel = ""
    if paths.review_path.exists():
        text = paths.review_path.read_text(encoding="utf-8", errors="replace")
        review_preview = f"<h3>已保存复盘源材料</h3><pre>{esc(text[:2400])}</pre>"
        compile_panel = f"""
        <form method="post" action="/api/compile" class="inline-form">
          <input type="hidden" name="date" value="{esc(plan_date)}">
          <button type="submit">重新生成 plan.yaml</button>
        </form>
        """
    key_status = "已配置" if state.api_key() else "未配置"
    err = f"<div class='notice bad'>{esc(error)}</div>" if error else ""
    missing = "缺少 plan.yaml" if missing_yaml else "等待 plan.yaml"
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Morning Trader Plan Intake</title>
  {style_block()}
</head>
<body class="intake-body">
  <header>
    <div>
      <h1>A股早盘计划工作台</h1>
      <p class="muted">{esc(missing)}｜计划日 {esc(plan_date)}｜AI Key：{key_status}｜model：{esc(state.args.ai_model)}</p>
      <p class="muted">启动命令不传日期；页面按计划日保存到本地日计划目录。</p>
    </div>
    <div class="right">
      <div class="time">{esc(datetime.now().strftime('%Y-%m-%d %H:%M:%S'))}</div>
      {render_date_form(plan_date)}
    </div>
  </header>
  {err}
  <main class="intake-grid">
    <section class="panel">
      <h2>上传 plan.yaml</h2>
      <form method="post" action="/api/plan" enctype="multipart/form-data">
        <input type="hidden" name="date" value="{esc(plan_date)}">
        <div class="upload-box">
          <input type="file" name="plan_file" accept=".yaml,.yml,text/yaml,application/x-yaml,text/plain">
          <p class="muted">上传后保存为 {esc(paths.yaml_path.name)}；同名文件会覆盖，保存前会先校验 YAML。</p>
        </div>
        <textarea name="plan_yaml" placeholder="备用：也可以直接把 plan.yaml 内容粘贴到这里"></textarea>
        <button type="submit">保存 plan.yaml</button>
      </form>
    </section>
    <section class="panel">
      <h2>AI 生成 plan.yaml</h2>
      <form method="post" action="/api/source" enctype="multipart/form-data">
        <input type="hidden" name="date" value="{esc(plan_date)}">
        <div class="upload-box">
          <input type="file" name="source_file" accept=".md,.txt,text/markdown,text/plain">
          <p class="muted">上传或粘贴全景复盘 Markdown，服务会按 plan.md 编译成 plan.yaml。</p>
        </div>
        <textarea name="source_text" placeholder="把 single.MD、全景复盘、盘前材料粘贴到这里；原来的直接粘贴 YAML 入口仍保留在左侧"></textarea>
        <button type="submit">用 AI 生成 plan.yaml</button>
      </form>
    </section>
    <section class="panel">
      <h2>自动源材料</h2>
      <p class="muted">会先抓取选股宝涨停池、跌停池、炸板池作为源材料，再用 {esc(state.args.ai_model)} 编译成 plan.yaml。</p>
      <form method="post" action="/api/generate" class="inline-form">
        <input type="hidden" name="date" value="{esc(plan_date)}">
        <button type="submit">抓池子并生成</button>
      </form>
      {compile_panel}
      {review_preview}
    </section>
  </main>
</body>
</html>"""


def render_action_result(message: str, plan_date: str) -> str:
    safe_date = esc(plan_date)
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="refresh" content="1;url=/?date={safe_date}">{style_block()}<title>Done</title></head>
<body><section class="panel result"><h1>{esc(message)}</h1><p><a href="/?date={safe_date}">打开 {safe_date} Dashboard</a></p></section></body></html>"""


def render_action_error(error: str) -> str:
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">{style_block()}<title>Action Error</title></head>
<body><section class="error-box"><h2>操作失败</h2><pre>{esc(error)}</pre><p><a href="/">返回工作台</a></p></section></body></html>"""


def render_date_form(plan_date: str) -> str:
    return f"""
    <form method="get" action="/" class="date-form">
      <input type="date" name="date" value="{esc(plan_date)}">
      <button type="submit">切换日期</button>
    </form>
    """


def render_error_html(error: str, refresh: int, args: argparse.Namespace, last_ok: Optional[dict] = None) -> str:
    last = ""
    if last_ok:
        last = f"<p>上一次成功刷新：{esc(last_ok.get('generated_at', ''))}｜phase={esc(last_ok.get('phase', ''))}</p>"
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="refresh" content="{refresh}"><meta name="viewport" content="width=device-width, initial-scale=1">{style_block()}<title>Morning Trader Error</title></head>
<body>
<header><h1>A股早盘作战 Dashboard</h1><div class="right"><div class="time">{esc(datetime.now().strftime('%Y-%m-%d %H:%M:%S'))}</div></div></header>
<section class="error-box">
  <h2>DATA_PROVIDER_OR_PLAN_ERROR</h2>
  <p>行情源或 plan 读取失败。默认动作：<b>NO_TRADE</b>。</p>
  <pre>{esc(error)}</pre>
  {last}
  <p class="muted">页面每 {refresh}s 自动重试。检查代理、DNS、provider、股票代码映射和 plan.yaml 格式。</p>
</section>
</body></html>"""


def render_not_found() -> str:
    return "<html><body><h1>404</h1><p>Use /, /report.md, or /api/status.</p></body></html>"


def style_block() -> str:
    return """
<style>
:root {
  --bg:#f2f5f9;
  --panel:#ffffff;
  --panel2:#f8fafc;
  --text:#101828;
  --muted:#475467;
  --line:#b8c2cc;
  --line-soft:#e4e7ec;
  --up:#b42318;
  --down:#067647;
  --warn:#a15c07;
  --blue:#175cd3;
  --gray:#344054;
  --disabled:#667085;
}
* { box-sizing:border-box; }
html, body { height:100%; }
body { margin:0; padding:10px; background:var(--bg); color:var(--text); font:12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",Arial,sans-serif; overflow:hidden; }
.intake-body { overflow:auto; }
.dashboard-shell { height:calc(100vh - 20px); display:grid; grid-template-rows:auto auto minmax(0, 1fr); gap:8px; }
header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; margin:0; }
.topbar { min-height:58px; padding-bottom:6px; border-bottom:1px solid var(--line); }
h1 { margin:0; font-size:20px; line-height:1.1; }
.muted { color:var(--muted); margin:2px 0 0; }
.right { text-align:right; }
.time { font-size:13px; font-weight:700; margin-bottom:5px; }
.links a { color:var(--blue); text-decoration:none; margin-left:10px; font-weight:700; }
.date-form { display:flex; justify-content:flex-end; gap:8px; margin:0 0 8px; }
.date-form input { background:var(--panel); border:1px solid var(--line); color:var(--text); border-radius:6px; padding:5px 7px; height:28px; }
button { cursor:pointer; border:1px solid #164caa; background:var(--blue); color:#fff; border-radius:6px; padding:5px 9px; height:28px; font-weight:800; }
.inline-form { margin:10px 0; }
.intake-grid { display:grid; grid-template-columns:minmax(360px, 1fr) minmax(360px, 1fr); gap:14px; align-items:start; }
.panel { background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:14px; }
.panel h2 { margin-top:0; }
.upload-box { border:1px dashed var(--line); border-radius:8px; padding:12px; background:var(--panel2); }
.upload-box input { display:block; width:100%; color:var(--text); }
textarea { display:block; width:100%; min-height:420px; resize:vertical; background:#fff; border:1px solid var(--line); border-radius:8px; color:var(--text); padding:12px; margin:10px 0; font:13px/1.5 Consolas,"Microsoft YaHei",monospace; }
.notice { border-radius:8px; padding:10px 12px; margin:12px 0; background:var(--panel); border:1px solid var(--line); }
.notice.bad { background:#fff1f0; border-color:#fecdca; color:var(--up); }
.result { max-width:720px; margin:40px auto; }
.market-strip { display:grid; grid-template-columns:90px minmax(220px,1.3fr) 90px 70px 90px minmax(360px,1.5fr); gap:8px; min-height:48px; }
.market-strip > div { background:var(--panel); border:1px solid var(--line); border-radius:6px; padding:6px 8px; min-width:0; overflow:hidden; }
.market-strip span { display:block; color:var(--muted); font-size:11px; font-weight:700; }
.market-strip b { display:block; margin-top:2px; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.action-counts { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.mini-pill { border:1px solid var(--line); background:var(--panel2); border-radius:999px; padding:4px 7px; line-height:1; font-weight:800; }
.mini-pill b { display:inline; margin-left:5px; color:inherit; opacity:.72; }
.dashboard-main { min-height:0; display:grid; grid-template-columns:minmax(850px, 1fr) 330px; gap:8px; }
.table-panel, .side-panel { min-height:0; background:var(--panel); border:1px solid var(--line); border-radius:6px; overflow:hidden; }
.decision-table { width:100%; height:100%; border-collapse:collapse; table-layout:fixed; }
.decision-table th { color:var(--gray); font-size:11px; font-weight:800; text-align:left; padding:5px 7px; border-bottom:1px solid var(--line); background:#edf2f7; }
.decision-table td { color:var(--text); padding:5px 7px; border-bottom:1px solid var(--line-soft); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; vertical-align:middle; }
.decision-table tbody tr { height:38px; }
.decision-table tbody tr:nth-child(even) { background:#fafcff; }
.decision-table tbody tr.buy-confirm { background:#fff1f0; }
.decision-table tbody tr.buy-small { background:#fff7ed; }
.decision-table tbody tr.reduce { background:#fffaeb; }
.decision-table tbody tr.sell { background:#ecfdf3; }
.decision-table tbody tr.wait { background:#f8fafc; }
.decision-table tbody tr.no-trade { background:#f3f4f6; }
.decision-table th:nth-child(1), .decision-table td:nth-child(1) { width:92px; }
.decision-table th:nth-child(2), .decision-table td:nth-child(2) { width:148px; }
.decision-table th:nth-child(3), .decision-table td:nth-child(3) { width:132px; }
.decision-table th:nth-child(4), .decision-table td:nth-child(4),
.decision-table th:nth-child(5), .decision-table td:nth-child(5),
.decision-table th:nth-child(6), .decision-table td:nth-child(6),
.decision-table th:nth-child(7), .decision-table td:nth-child(7) { width:62px; }
.decision-table small { display:block; color:var(--muted); font-size:10px; line-height:1.1; overflow:hidden; text-overflow:ellipsis; }
.num { text-align:right; font-variant-numeric:tabular-nums; }
.up-num { color:var(--up)!important; font-weight:900; }
.down-num { color:var(--down)!important; font-weight:900; }
.flat-num { color:var(--gray); }
.row-action { display:inline-block; min-width:76px; text-align:center; border:1px solid currentColor; border-radius:6px; padding:3px 5px; font-weight:900; font-size:10px; }
.side-panel { padding:8px; display:grid; grid-template-rows:auto auto auto 1fr; gap:8px; }
.side-panel section { min-height:0; border-bottom:1px solid var(--line-soft); padding-bottom:6px; overflow:hidden; }
.side-panel h2 { color:var(--text); font-size:13px; margin:0 0 5px; border-left:4px solid var(--blue); padding-left:7px; line-height:1.2; }
.compact-list { margin:0; padding:0; list-style:none; color:var(--text); }
.compact-list li { margin:0 0 4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.compact-empty { margin:0; }
.mode-line { margin:0 0 5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--text); }
.mode-line b { color:var(--muted); margin-right:8px; }
.ok-text { color:var(--down); margin:0; font-weight:800; }
.tabs { position:sticky; top:0; z-index:5; background:rgba(242,245,249,.92); backdrop-filter: blur(6px); padding:8px 0 12px; display:flex; gap:8px; flex-wrap:wrap; }
.pill { border:1px solid var(--line); background:var(--panel); border-radius:999px; padding:7px 10px; color:var(--text); text-decoration:none; }
.pill b { margin-left:6px; color:var(--muted); }
.action-section { margin:18px 0 26px; }
h2 { font-size:18px; margin:0 0 10px; border-left:5px solid var(--gray); padding-left:10px; }
h2 span { color:var(--muted); font-size:14px; }
.grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap:12px; }
.card { background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:12px; box-shadow:0 6px 16px rgba(16,24,40,.08); }
.card-head { display:flex; justify-content:space-between; gap:10px; align-items:flex-start; }
h3 { margin:0; font-size:18px; }
h3 small { color:var(--muted); font-size:12px; font-weight:500; }
.card p { margin:3px 0 0; color:var(--muted); }
.action-badge { white-space:nowrap; border-radius:999px; padding:5px 9px; font-weight:800; background:var(--panel2); border:1px solid var(--line); }
.quote { margin-top:10px; padding:8px; background:var(--panel2); border-radius:8px; color:var(--text); }
.pos { margin-top:8px; }
.list { margin-top:10px; }
.list b { color:var(--text); }
ul { margin:6px 0 0 18px; padding:0; color:var(--text); }
li { margin:3px 0; }
.sell { border-color:#abefc6!important; color:var(--down); }
.reduce { border-color:#fedf89!important; color:var(--warn); }
.buy-confirm { border-color:#fecdca!important; color:var(--up); }
.buy-small { border-color:#fed7aa!important; color:#c2410c; }
.hold { border-color:#b2ccff!important; color:var(--blue); }
.wait { border-color:#cfd6dd!important; color:var(--gray); }
.no-trade { border-color:#d0d5dd!important; color:var(--disabled); }
.mini-pill.sell { background:#ecfdf3; }
.mini-pill.reduce { background:#fffaeb; }
.mini-pill.buy-confirm { background:#fff1f0; }
.mini-pill.buy-small { background:#fff7ed; }
.mini-pill.hold { background:#eff4ff; }
.mini-pill.wait, .mini-pill.no-trade { background:#f8fafc; }
.row-action.sell { background:var(--down); border-color:var(--down)!important; color:#fff; }
.row-action.reduce { background:var(--warn); border-color:var(--warn)!important; color:#fff; }
.row-action.buy-confirm { background:var(--up); border-color:var(--up)!important; color:#fff; }
.row-action.buy-small { background:#c2410c; border-color:#c2410c!important; color:#fff; }
.row-action.hold { background:var(--blue); border-color:var(--blue)!important; color:#fff; }
.row-action.wait { background:var(--gray); border-color:var(--gray)!important; color:#fff; }
.row-action.no-trade { background:#eef2f6; border-color:#cfd6dd!important; color:#344054; }
.error-box { background:var(--panel); border:1px solid #fecdca; border-radius:8px; padding:16px; }
pre { white-space:pre-wrap; background:#111827; border:1px solid #1f2937; border-radius:8px; padding:12px; color:#fef3c7; }
footer { color:var(--muted); margin:24px 0 8px; }
@media (max-width: 1000px) { body{overflow:auto;} .dashboard-shell{height:auto;} .market-strip{grid-template-columns:1fr 1fr;} .dashboard-main{grid-template-columns:1fr;} .side-panel{display:block;} .grid{grid-template-columns:1fr;} .intake-grid{grid-template-columns:1fr;} }
</style>
"""


def esc(x) -> str:
    return html.escape("" if x is None else str(x))


def fmt(x) -> str:
    if x is None:
        return ""
    try:
        return f"{float(x):.2f}"
    except Exception:
        return str(x)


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


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="A股早盘 plan.yaml 本地网页 Dashboard｜10秒自动刷新")
    parser.add_argument("--plans-dir", default="plans", help="日期工作流目录，默认 plans")
    parser.add_argument("--provider", choices=["auto", "em", "tencent", "mock"], default="auto", help="行情源：auto / em / tencent / mock")
    parser.add_argument("--mock-data", default="samples/mock_quotes.csv", help="mock 行情 CSV")
    parser.add_argument("--aliases", default="config/symbol_aliases.yaml", help="名称到代码 fallback 映射")
    parser.add_argument("--phase", choices=["925", "935", "intraday"], default=None, help="固定阶段；不填则按本地时间自动判断")
    parser.add_argument("--refresh", type=int, default=10, help="网页自动刷新秒数，默认10秒，最小3秒")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认127.0.0.1")
    parser.add_argument("--port", type=int, default=8787, help="监听端口，默认8787")
    parser.add_argument("--ai-api-key", default=None, help="OpenAI-compatible API Key；也可以用 CODEXZH_API_KEY / OPENAI_API_KEY")
    parser.add_argument("--ai-api-key-env", default="CODEXZH_API_KEY,OPENAI_API_KEY", help="按顺序读取 API Key 的环境变量名，逗号分隔")
    parser.add_argument("--ai-base-url", default="https://api.codexzh.com/v1", help="OpenAI-compatible base_url")
    parser.add_argument("--ai-model", default="gpt-5.4", help="AI 模型，默认 gpt-5.4；可改成中转站支持的 fast/xhigh 模型")
    parser.add_argument("--ai-max-tokens", type=int, default=12000, help="AI 生成 plan.yaml 的 max_tokens")
    parser.add_argument("--ai-reasoning-effort", default="high", help="推理强度，例如 high / xhigh / fast")
    parser.add_argument("--ai-text-verbosity", default="low", help="输出 verbosity，例如 low")
    parser.add_argument("--ai-reasoning-summary", default="auto", help="reasoning summary，例如 auto")
    parser.add_argument("--ai-cache-key", action="store_true", help="请求体附带 setCachekey=true，适配部分中转站")
    parser.add_argument("--compiler-prompt", default=None, help="plan.md 编译提示词路径；不填自动查找仓库根目录 plan.md")
    parser.add_argument("--trade-style", default="低吸、分歧介入、确认后小仓试错", help="传给编译器的交易风格")
    parser.add_argument("--no-proxy", action="store_true", help="禁用 HTTP_PROXY/HTTPS_PROXY/ALL_PROXY 环境代理后再请求行情")
    parser.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    parser.add_argument("--quiet", action="store_true", help="减少访问日志输出")
    args = parser.parse_args(argv)
    args.date = normalize_plan_date(None)

    state = DashboardState(args)
    handler = make_handler(state)
    server = ThreadingHTTPServer((args.host, args.port), handler)
    url = f"http://{args.host}:{args.port}/"
    print(f"Morning Trader Dashboard running: {url}")
    key_state = "configured" if state.api_key() else "missing"
    print(f"plans_dir={args.plans_dir} default_date={args.date} ai_model={args.ai_model} key={key_state} provider={args.provider} refresh={max(3, int(args.refresh))}s")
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
