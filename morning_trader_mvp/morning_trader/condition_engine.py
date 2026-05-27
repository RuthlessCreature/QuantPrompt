from __future__ import annotations

import re
from typing import Dict, Iterable, List, Tuple

from .models import Quote, SectorPlan, StockPlan


class EvalResult:
    def __init__(self, passed: List[str] | None = None, failed: List[str] | None = None, manual: List[str] | None = None):
        self.passed = passed or []
        self.failed = failed or []
        self.manual = manual or []

    @property
    def pass_ratio(self) -> float:
        total = len(self.passed) + len(self.failed)
        return 0.0 if total == 0 else len(self.passed) / total


def eval_conditions(conditions: Iterable[str], quote: Quote | None, sector_ctx: dict | None = None) -> EvalResult:
    res = EvalResult()
    for cond in conditions or []:
        status = eval_one_condition(cond, quote, sector_ctx or {})
        if status == "pass":
            res.passed.append(cond)
        elif status == "fail":
            res.failed.append(cond)
        else:
            res.manual.append(cond)
    return res


def eval_one_condition(cond: str, quote: Quote | None, sector_ctx: dict) -> str:
    c = str(cond)
    if quote is None:
        return "manual"

    pct = quote.pct_chg
    gap = quote.open_gap_pct

    # Direct quote-level semantics.
    if "红盘" in c:
        return "pass" if pct is not None and pct > 0 else "fail"
    if "绿盘" in c:
        return "pass" if pct is not None and pct < 0 else "fail"
    if "低开" in c:
        return "pass" if gap is not None and gap < 0 else "fail"
    if "高开低走" in c:
        return "pass" if quote.high_open_low_go else "fail"
    if "被核" in c or "核按钮" in c:
        return "pass" if quote.is_nuke else "fail"
    if "竞价不被核" in c or "不被核" in c:
        return "pass" if not quote.is_nuke else "fail"
    if "强于指数" in c:
        idx_pct = sector_ctx.get("index_pct", 0.0)
        return "pass" if pct is not None and pct > idx_pct else "fail"
    if "跌破前日低点" in c or "跌破前一日低点" in c:
        # Need previous day low from history; unavailable in spot-only MVP.
        return "manual"
    if "冲高无量" in c or "放量" in c or "缩量" in c or "分时均线" in c or "承接" in c:
        return "manual"

    # Sector aggregate semantics.
    if "助攻" in c and ("2只" in c or "至少2" in c):
        return "pass" if sector_ctx.get("front_red_count", 0) >= 2 else "fail"
    if "前排" in c and ("未被核" in c or "不被核" in c):
        return "pass" if sector_ctx.get("front_nuke_count", 0) == 0 else "fail"
    if "集中炸板" in c or "炸板扩散" in c:
        return "manual"

    return "manual"


def build_sector_context(sector: SectorPlan, quotes_by_name: Dict[str, Quote]) -> dict:
    front_quotes = [quotes_by_name[n] for n in sector.front_stocks if n in quotes_by_name]
    medium_quotes = [quotes_by_name[n] for n in sector.medium_stocks if n in quotes_by_name]
    bench_quotes = [quotes_by_name[n] for n in sector.benchmark_stocks if n in quotes_by_name]

    def red_count(qs):
        return sum(1 for q in qs if q.is_red)

    def nuke_count(qs):
        return sum(1 for q in qs if q.is_nuke)

    def green_break_count(qs):
        return sum(1 for q in qs if q.pct_chg is not None and q.pct_chg <= -2.0)

    all_q = front_quotes + medium_quotes + bench_quotes
    avg_pct = None
    vals = [q.pct_chg for q in all_q if q.pct_chg is not None]
    if vals:
        avg_pct = sum(vals) / len(vals)

    return {
        "front_red_count": red_count(front_quotes),
        "medium_red_count": red_count(medium_quotes),
        "benchmark_red_count": red_count(bench_quotes),
        "front_nuke_count": nuke_count(front_quotes),
        "medium_green_break_count": green_break_count(medium_quotes),
        "benchmark_nuke_count": nuke_count(bench_quotes),
        "avg_pct": avg_pct,
        "index_pct": 0.0,
        "front_total": len(front_quotes),
        "medium_total": len(medium_quotes),
        "benchmark_total": len(bench_quotes),
    }
