from __future__ import annotations

import argparse
import html
import json
import sys
import time
import webbrowser
from dataclasses import asdict
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, List, Optional
from urllib.parse import parse_qs, urlparse

from .data_provider import AutoProvider, EastMoneyDirectProvider, MockProvider, TencentQuoteProvider
from .models import Decision, Plan, Quote
from .plan_reader import PlanLoadError, load_plan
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

    def run_once(self, phase: Optional[str] = None) -> dict:
        phase = phase or self.args.phase or auto_phase()
        started = time.time()
        plan = load_plan(self.args.plan)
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
            if phase not in {"925", "935", "intraday", None}:
                phase = None

            if parsed.path in {"/", "/dashboard"}:
                self._send_html(render_dashboard(state, phase=phase), status=200)
                return
            if parsed.path == "/report.md":
                self._send_text(render_report_text(state, phase=phase), content_type="text/markdown; charset=utf-8")
                return
            if parsed.path == "/api/status":
                self._send_json(render_json_status(state, phase=phase))
                return
            self._send_html(render_not_found(), status=404)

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


def render_dashboard(state: DashboardState, phase: Optional[str] = None) -> str:
    refresh = max(3, int(state.args.refresh))
    try:
        result = state.run_once(phase=phase)
        return render_ok_html(result, refresh=refresh, args=state.args)
    except Exception as exc:
        state.last_error = f"{type(exc).__name__}: {exc}"
        return render_error_html(state.last_error, refresh=refresh, args=state.args, last_ok=state.last_ok)


def render_report_text(state: DashboardState, phase: Optional[str] = None) -> str:
    try:
        result = state.run_once(phase=phase)
        return result["markdown"]
    except Exception as exc:
        return f"DATA_PROVIDER_OR_PLAN_ERROR: {type(exc).__name__}: {exc}\n\n默认动作：NO_TRADE。\n"


def render_json_status(state: DashboardState, phase: Optional[str] = None) -> dict:
    try:
        result = state.run_once(phase=phase)
        return {
            "ok": True,
            "generated_at": result["generated_at"],
            "elapsed_ms": result["elapsed_ms"],
            "phase": result["phase"],
            "plan_date": result["plan_date"],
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
    action_tabs = "".join(
        f'<a class="pill {ACTION_CLASS.get(a, "")}" href="#{a}">{a}<b>{counts[a]}</b></a>'
        for a in ACTION_ORDER
        if counts[a]
    )
    sections = "".join(render_action_section(a, grouped.get(a, [])) for a in ACTION_ORDER if grouped.get(a))

    market_state = esc(plan.market.get("state", ""))
    risk_level = esc(plan.market.get("risk_level", ""))
    emotion = esc(plan.market.get("emotion_score", ""))
    max_pos = esc(plan.market.get("max_total_position_pct", ""))

    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="{refresh}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Morning Trader Dashboard</title>
  {style_block()}
</head>
<body>
  <header>
    <div>
      <h1>A股早盘作战 Dashboard</h1>
      <p class="muted">每 {refresh}s 自动刷新｜phase={esc(result['phase'])}｜provider={esc(result['provider'])}｜耗时 {result['elapsed_ms']}ms</p>
    </div>
    <div class="right">
      <div class="time">{esc(result['generated_at'])}</div>
      <div class="links">
        <a href="/?phase=925">925</a>
        <a href="/?phase=935">935</a>
        <a href="/?phase=intraday">intraday</a>
        <a href="/report.md" target="_blank">Markdown</a>
        <a href="/api/status" target="_blank">JSON</a>
      </div>
    </div>
  </header>

  <section class="market">
    <div><span>日期</span><b>{esc(plan.date)}</b></div>
    <div><span>市场状态</span><b>{market_state}</b></div>
    <div><span>风险</span><b>{risk_level}</b></div>
    <div><span>情绪分</span><b>{emotion}</b></div>
    <div><span>总仓上限</span><b>{max_pos}%</b></div>
  </section>

  <nav class="tabs">{action_tabs}</nav>

  <main>{sections}</main>

  <footer>
    本页仅是 plan.yaml 规则执行结果。行情源失败、代码缺失、人工确认项未满足时，默认不要交易。
  </footer>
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
:root { --bg:#0b0f14; --panel:#121922; --panel2:#17212d; --text:#e9eef5; --muted:#8ea0b5; --line:#263445; --red:#ff6b6b; --green:#2ed573; --yellow:#ffd166; --blue:#6aa7ff; --gray:#7d8896; }
* { box-sizing:border-box; }
body { margin:0; padding:18px; background:var(--bg); color:var(--text); font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",Arial,sans-serif; }
header { display:flex; align-items:flex-start; justify-content:space-between; gap:18px; margin-bottom:16px; }
h1 { margin:0; font-size:24px; }
.muted { color:var(--muted); margin:4px 0 0; }
.right { text-align:right; }
.time { font-size:15px; font-weight:700; margin-bottom:8px; }
.links a { color:var(--blue); text-decoration:none; margin-left:10px; }
.market { display:grid; grid-template-columns: repeat(5, minmax(120px, 1fr)); gap:10px; margin-bottom:14px; }
.market div { background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:10px; min-height:64px; }
.market span { display:block; color:var(--muted); font-size:12px; }
.market b { display:block; margin-top:4px; }
.tabs { position:sticky; top:0; z-index:5; background:rgba(11,15,20,.92); backdrop-filter: blur(6px); padding:8px 0 12px; display:flex; gap:8px; flex-wrap:wrap; }
.pill { border:1px solid var(--line); background:var(--panel); border-radius:999px; padding:7px 10px; color:var(--text); text-decoration:none; }
.pill b { margin-left:6px; color:var(--muted); }
.action-section { margin:18px 0 26px; }
h2 { font-size:18px; margin:0 0 10px; border-left:5px solid var(--gray); padding-left:10px; }
h2 span { color:var(--muted); font-size:14px; }
.grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap:12px; }
.card { background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:12px; box-shadow:0 10px 24px rgba(0,0,0,.18); }
.card-head { display:flex; justify-content:space-between; gap:10px; align-items:flex-start; }
h3 { margin:0; font-size:18px; }
h3 small { color:var(--muted); font-size:12px; font-weight:500; }
.card p { margin:3px 0 0; color:var(--muted); }
.action-badge { white-space:nowrap; border-radius:999px; padding:5px 9px; font-weight:800; background:var(--panel2); border:1px solid var(--line); }
.quote { margin-top:10px; padding:8px; background:var(--panel2); border-radius:10px; color:#d9e4f0; }
.pos { margin-top:8px; }
.list { margin-top:10px; }
.list b { color:#cbd6e2; }
ul { margin:6px 0 0 18px; padding:0; color:#c7d3df; }
li { margin:3px 0; }
.sell { border-color:rgba(255,107,107,.55)!important; color:var(--red); }
.reduce { border-color:rgba(255,209,102,.55)!important; color:var(--yellow); }
.buy-confirm { border-color:rgba(46,213,115,.70)!important; color:var(--green); }
.buy-small { border-color:rgba(46,213,115,.45)!important; color:#8bf0a8; }
.hold { border-color:rgba(106,167,255,.45)!important; color:var(--blue); }
.wait { border-color:rgba(125,136,150,.45)!important; color:#c0cad6; }
.no-trade { border-color:rgba(125,136,150,.25)!important; color:var(--gray); }
.error-box { background:var(--panel); border:1px solid rgba(255,107,107,.5); border-radius:14px; padding:16px; }
pre { white-space:pre-wrap; background:#070a0e; border:1px solid var(--line); border-radius:10px; padding:12px; color:#ffb4b4; }
footer { color:var(--muted); margin:24px 0 8px; }
@media (max-width: 800px) { body{padding:12px;} header{display:block;} .right{text-align:left;margin-top:10px;} .market{grid-template-columns:1fr;} .grid{grid-template-columns:1fr;} }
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
    parser.add_argument("--plan", required=True, help="plan.yaml 路径")
    parser.add_argument("--provider", choices=["auto", "em", "tencent", "mock"], default="auto", help="行情源：auto / em / tencent / mock")
    parser.add_argument("--mock-data", default="samples/mock_quotes.csv", help="mock 行情 CSV")
    parser.add_argument("--aliases", default="config/symbol_aliases.yaml", help="名称到代码 fallback 映射")
    parser.add_argument("--phase", choices=["925", "935", "intraday"], default=None, help="固定阶段；不填则按本地时间自动判断")
    parser.add_argument("--refresh", type=int, default=10, help="网页自动刷新秒数，默认10秒，最小3秒")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认127.0.0.1")
    parser.add_argument("--port", type=int, default=8787, help="监听端口，默认8787")
    parser.add_argument("--no-proxy", action="store_true", help="禁用 HTTP_PROXY/HTTPS_PROXY/ALL_PROXY 环境代理后再请求行情")
    parser.add_argument("--open", action="store_true", help="启动后自动打开浏览器")
    parser.add_argument("--quiet", action="store_true", help="减少访问日志输出")
    args = parser.parse_args(argv)

    # Fail fast on plan format only. Quote provider failures are shown in the web page and retried.
    try:
        load_plan(args.plan)
    except PlanLoadError as exc:
        print(f"PLAN_LOAD_ERROR:\n{exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"PLAN_LOAD_ERROR: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 2

    state = DashboardState(args)
    handler = make_handler(state)
    server = ThreadingHTTPServer((args.host, args.port), handler)
    url = f"http://{args.host}:{args.port}/"
    print(f"Morning Trader Dashboard running: {url}")
    print(f"plan={args.plan} provider={args.provider} refresh={max(3, int(args.refresh))}s")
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
