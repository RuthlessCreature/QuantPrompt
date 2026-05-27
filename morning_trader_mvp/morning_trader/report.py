from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Iterable, List

from .models import Decision, Plan


def render_markdown(plan: Plan, decisions: List[Decision], phase: str) -> str:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines: List[str] = []
    lines.append(f"# A股早盘作战报告 - {plan.date} - phase={phase}")
    lines.append("")
    lines.append(f"生成时间：{now}")
    lines.append("")
    lines.append("## 市场计划")
    lines.append(f"- 状态：{plan.market.get('state', '')}")
    lines.append(f"- 情绪分：{plan.market.get('emotion_score', '')}")
    lines.append(f"- 风险级别：{plan.market.get('risk_level', '')}")
    lines.append(f"- 总仓位上限：{plan.market.get('max_total_position_pct', '')}%")
    lines.append("")

    groups = {
        "BUY_CONFIRM": [], "BUY_SMALL": [], "HOLD": [], "REDUCE": [], "SELL": [], "WAIT": [], "NO_TRADE": []
    }
    for d in decisions:
        groups.setdefault(d.action, []).append(d)

    for action in ["SELL", "REDUCE", "BUY_CONFIRM", "BUY_SMALL", "HOLD", "WAIT", "NO_TRADE"]:
        ds = groups.get(action, [])
        if not ds:
            continue
        lines.append(f"## {action}")
        lines.append("")
        for d in ds:
            q = d.quote
            quote_text = "无行情"
            if q:
                gap = q.open_gap_pct
                quote_text = f"{q.code} | 现价={_fmt(q.price)} | 涨跌幅={_fmt(q.pct_chg)}% | 竞价/开盘gap={_fmt(gap)}%"
            lines.append(f"### {d.name}｜{d.category}｜{d.sector}")
            lines.append(f"- 建议动作：**{d.action}**")
            lines.append(f"- 建议仓位：{d.position_pct}%")
            lines.append(f"- 行情：{quote_text}")
            if d.reasons:
                lines.append("- 触发原因：")
                for r in d.reasons[:8]:
                    lines.append(f"  - {r}")
            if d.warnings:
                lines.append("- 警告：")
                for w in d.warnings[:5]:
                    lines.append(f"  - {w}")
            if d.manual_checks:
                lines.append("- 需要人工确认：")
                for m in _dedup(d.manual_checks)[:10]:
                    lines.append(f"  - {m}")
            lines.append("")

    lines.append("## 机器可读动作表")
    lines.append("")
    lines.append("| name | code | category | sector | action | position_pct | pct_chg | gap_pct |")
    lines.append("|---|---:|---|---|---|---:|---:|---:|")
    for d in decisions:
        q = d.quote
        lines.append(
            f"| {d.name} | {q.code if q else (d.code or '')} | {d.category} | {d.sector} | {d.action} | {d.position_pct} | {_fmt(q.pct_chg if q else None)} | {_fmt(q.open_gap_pct if q else None)} |"
        )
    lines.append("")
    return "\n".join(lines)


def save_report(text: str, out: str | Path | None, *, echo: bool = True) -> None:
    """Print the report to terminal and optionally save it to a file.

    Morning trading reports must be visible immediately in the terminal;
    writing a markdown file is only a persistence side effect.
    """
    if echo:
        print(text)

    if not out:
        return

    path = Path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    if echo:
        print(f"\n[report saved] {path}")
    else:
        print(f"report saved: {path}")


def _fmt(v):
    if v is None:
        return ""
    try:
        return f"{float(v):.2f}"
    except Exception:
        return str(v)


def _dedup(items: Iterable[str]) -> List[str]:
    seen = set()
    out = []
    for x in items:
        if x not in seen:
            out.append(x)
            seen.add(x)
    return out
