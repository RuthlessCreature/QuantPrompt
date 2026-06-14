from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

ACTIONS = {"BUY_SMALL", "BUY_CONFIRM", "HOLD", "REDUCE", "SELL", "WAIT", "NO_TRADE"}
CATEGORIES = {"executable", "observe", "benchmark", "forbidden"}


@dataclass
class Quote:
    code: str
    name: str
    price: Optional[float] = None
    pct_chg: Optional[float] = None
    open: Optional[float] = None
    prev_close: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    amount: Optional[float] = None
    volume: Optional[float] = None
    turnover: Optional[float] = None
    volume_ratio: Optional[float] = None
    source: str = "unknown"

    @property
    def open_gap_pct(self) -> Optional[float]:
        if self.open is None or self.prev_close in (None, 0):
            return None
        return (self.open / self.prev_close - 1) * 100

    @property
    def is_red(self) -> bool:
        return self.pct_chg is not None and self.pct_chg > 0

    @property
    def is_green(self) -> bool:
        return self.pct_chg is not None and self.pct_chg < 0

    @property
    def is_nuke(self) -> bool:
        # A股普通股票跌停约 -10%；创业/科创可能 -20%。MVP 用 -8% 作为核按钮风险阈值。
        vals = [v for v in [self.pct_chg, self.open_gap_pct] if v is not None]
        return bool(vals) and min(vals) <= -8.0

    @property
    def high_open_low_go(self) -> bool:
        gap = self.open_gap_pct
        if gap is None or self.price is None or self.open is None:
            return False
        return gap >= 1.0 and self.price < self.open * 0.985


@dataclass
class StockPlan:
    raw: Dict[str, Any]
    code: Optional[str]
    name: str
    sector: str
    category: str
    role: str = ""
    setup: str = ""
    allow_trade: bool = False
    no_trade_reason: str = ""
    score: Optional[float] = None
    max_position_pct: float = 0
    action_if: Dict[str, str] = field(default_factory=dict)
    invalid_conditions: List[str] = field(default_factory=list)
    auction_conditions: Dict[str, List[str]] = field(default_factory=dict)
    intraday_confirm_conditions: Dict[str, List[str]] = field(default_factory=dict)
    watch_points: List[str] = field(default_factory=list)
    missing_fields: List[str] = field(default_factory=list)


@dataclass
class SectorPlan:
    raw: Dict[str, Any]
    name: str
    status: str = ""
    rank: Optional[int] = None
    role: str = ""
    strength: str = ""
    front_stocks: List[str] = field(default_factory=list)
    medium_stocks: List[str] = field(default_factory=list)
    benchmark_stocks: List[str] = field(default_factory=list)
    confirm_conditions: List[str] = field(default_factory=list)
    fail_conditions: List[str] = field(default_factory=list)
    trade_permission: str = ""
    notes: str = ""


@dataclass
class Plan:
    raw: Dict[str, Any]
    date: str
    market: Dict[str, Any]
    sectors: List[SectorPlan]
    stocks: List[StockPlan]
    quality_gate: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Decision:
    code: Optional[str]
    name: str
    sector: str
    category: str
    action: str
    position_pct: float
    reasons: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    manual_checks: List[str] = field(default_factory=list)
    quote: Optional[Quote] = None
    trace: List[Dict[str, Any]] = field(default_factory=list)
