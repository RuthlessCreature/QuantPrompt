from __future__ import annotations

from typing import Dict, List, Tuple

from .condition_engine import EvalResult, build_sector_context, eval_conditions
from .data_provider import names_match
from .models import ACTIONS, Decision, Plan, Quote, SectorPlan, StockPlan


class RuleEngine:
    def __init__(self, plan: Plan, quotes_by_name: Dict[str, Quote], phase: str = "925"):
        self.plan = plan
        self.quotes_by_name = quotes_by_name
        self.phase = phase
        self.sector_by_name = {s.name: s for s in plan.sectors}
        self.sector_ctx = {s.name: build_sector_context(s, quotes_by_name) for s in plan.sectors}

    def run(self) -> List[Decision]:
        global_risk, global_reasons = self._global_risk()
        decisions: List[Decision] = []
        for st in self.plan.stocks:
            q = self.quotes_by_name.get(st.name)
            sector = self.sector_by_name.get(st.sector)
            ctx = self.sector_ctx.get(st.sector, {})
            decisions.append(self._decide_stock(st, q, sector, ctx, global_risk, global_reasons))
        return decisions

    def _global_risk(self) -> Tuple[bool, List[str]]:
        reasons: List[str] = []
        for st in self.plan.stocks:
            q = self.quotes_by_name.get(st.name)
            text = f"{st.role} {st.setup} {st.category} {st.name}"
            if q and q.is_nuke and any(k in text for k in ["高标", "风险", "情绪", "龙头", "最高标"]):
                reasons.append(f"风险锚 {st.name} 疑似核按钮/大幅低开：pct={fmt_pct(q.pct_chg)}, gap={fmt_pct(q.open_gap_pct)}")

        risk_level = str(self.plan.market.get("risk_level", "")).lower()
        emotion = self.plan.market.get("emotion_score")
        if isinstance(emotion, (int, float)) and emotion < 35:
            reasons.append(f"情绪分过低：{emotion}")
        if risk_level in {"high", "very_high", "extreme"}:
            reasons.append(f"市场风险级别过高：{risk_level}")

        return bool(reasons), reasons

    def _sector_failed(self, sector: SectorPlan | None, ctx: dict) -> Tuple[bool, List[str]]:
        if sector is None:
            return False, []
        reasons: List[str] = []
        if ctx.get("medium_green_break_count", 0) >= 1:
            reasons.append(f"板块中军绿盘破位风险：{sector.name}")
        if ctx.get("front_nuke_count", 0) >= 1:
            reasons.append(f"板块前排出现核按钮：{sector.name}")
        if sector.trade_permission == "no_trade":
            reasons.append(f"板块交易权限为 no_trade：{sector.name}")
        if str(sector.status).lower() in {"avoid", "weak"}:
            reasons.append(f"板块状态为规避/弱：{sector.status}")
        return bool(reasons), reasons

    def _sector_confirmed(self, sector: SectorPlan | None, ctx: dict) -> Tuple[bool, List[str], List[str]]:
        if sector is None:
            return False, [], ["缺少板块配置"]
        reasons: List[str] = []
        manual: List[str] = []
        if ctx.get("front_red_count", 0) >= 2:
            reasons.append(f"前排红盘数量 >= 2：{ctx.get('front_red_count')}")
        if ctx.get("medium_red_count", 0) >= 1:
            reasons.append(f"中军红盘数量 >= 1：{ctx.get('medium_red_count')}")
        ev = eval_conditions(sector.confirm_conditions, None, ctx)
        manual.extend(ev.manual)
        confirmed = (ctx.get("front_red_count", 0) >= 2 or ctx.get("medium_red_count", 0) >= 1) and ctx.get("front_nuke_count", 0) == 0
        return confirmed, reasons, manual

    def _decide_stock(
        self,
        st: StockPlan,
        q: Quote | None,
        sector: SectorPlan | None,
        ctx: dict,
        global_risk: bool,
        global_reasons: List[str],
    ) -> Decision:
        warnings: List[str] = []
        manual: List[str] = []
        trace: List[dict] = []

        def push(label: str, status: str, detail: str) -> None:
            trace.append({"label": label, "status": status, "detail": detail})

        if q is None:
            push("行情", "block", "未获取到行情，禁止给买入信号")
            return Decision(
                code=st.code,
                name=st.name,
                sector=st.sector,
                category=st.category,
                action="NO_TRADE",
                position_pct=0,
                reasons=["未获取到行情，禁止给买入信号"],
                warnings=["检查 code 是否为空、名称是否与行情源一致、或数据源是否断连"],
                manual_checks=st.watch_points,
                quote=None,
                trace=trace,
            )

        if q.name and not names_match(st.name, q.name):
            warnings.append(f"行情名称与计划名称不一致：计划={st.name}，行情={q.name}，代码={q.code}")
        push("行情", "pass", f"pct={fmt_pct(q.pct_chg)} gap={fmt_pct(q.open_gap_pct)} price={fmt_num(q.price)} open={fmt_num(q.open)}")

        if st.category == "forbidden":
            push("分类", "block", "forbidden 分类，禁止交易")
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, [st.no_trade_reason or "forbidden 分类，禁止交易"], warnings, st.watch_points, q, trace)
        if st.category == "benchmark":
            push("分类", "wait", "benchmark 只用于判断板块/情绪，不直接交易")
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["benchmark 只用于判断板块/情绪，不直接交易"], warnings, st.watch_points, q, trace)
        if st.category == "observe":
            push("分类", "wait", "observe 分类，只观察不交易")
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, [st.no_trade_reason or "observe 分类，只观察不交易"], warnings, st.watch_points, q, trace)
        if st.category != "executable":
            push("分类", "block", f"未知 category={st.category}")
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, [f"未知 category={st.category}"], warnings, st.watch_points, q, trace)
        push("分类", "pass", "executable 可交易池")

        if global_risk:
            push("全局风控", "block", "；".join(global_reasons) or "全局风控触发")
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["全局风控触发"] + global_reasons, warnings, st.watch_points, q, trace)
        push("全局风控", "pass", "未触发全局禁买")

        sector_failed, sec_fail_reasons = self._sector_failed(sector, ctx)
        if sector_failed:
            push("板块风险", "block", "；".join(sec_fail_reasons))
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["板块失败/风险触发"] + sec_fail_reasons, warnings, st.watch_points, q, trace)
        push("板块风险", "pass", "未触发板块禁买")

        weak_ev = eval_conditions(st.auction_conditions.get("weak", []), q, ctx)
        if weak_ev.pass_ratio >= 0.5 and weak_ev.passed:
            push("个股弱条件", "block", f"{ratio_text(weak_ev)}：" + "；".join(weak_ev.passed))
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["个股弱条件触发"] + weak_ev.passed, warnings, weak_ev.manual + st.watch_points, q, trace)
        push("个股弱条件", "manual" if weak_ev.manual else "pass", ratio_text(weak_ev) if (weak_ev.passed or weak_ev.failed) else "无机器可判弱条件")

        if q.is_nuke:
            push("核按钮", "block", "个股疑似核按钮/大幅低开")
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["个股疑似核按钮/大幅低开"], warnings, st.watch_points, q, trace)
        push("核按钮", "pass", "未触发核按钮")

        if q.high_open_low_go:
            push("高开低走", "block", "高开后明显走弱，禁止追买")
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["高开低走风险，禁止追买"], warnings, st.watch_points, q, trace)
        push("高开低走", "pass", "未触发高开低走禁买")

        sector_confirmed, sec_confirm_reasons, sec_manual = self._sector_confirmed(sector, ctx)
        manual.extend(sec_manual)
        push("板块确认", "pass" if sector_confirmed else "wait", "；".join(sec_confirm_reasons) if sector_confirmed else "前排/中军红盘确认不足")

        strong_ev = eval_conditions(st.auction_conditions.get("strong", []), q, ctx)
        normal_ev = eval_conditions(st.auction_conditions.get("normal", []), q, ctx)
        buy_ev = eval_conditions(st.intraday_confirm_conditions.get("buy", []), q, ctx)
        reduce_ev = eval_conditions(st.intraday_confirm_conditions.get("reduce", []), q, ctx)
        sell_ev = eval_conditions(st.intraday_confirm_conditions.get("sell", []), q, ctx)
        manual.extend(strong_ev.manual + normal_ev.manual + buy_ev.manual + reduce_ev.manual + sell_ev.manual)

        if sell_ev.pass_ratio >= 0.5 and sell_ev.passed:
            push("卖出优先", "block", f"{ratio_text(sell_ev)}：" + "；".join(sell_ev.passed))
            return Decision(q.code, st.name, st.sector, st.category, "SELL", 0, ["清仓条件触发"] + sell_ev.passed, warnings, manual, q, trace)
        push("卖出优先", "pass", "未触发清仓条件")

        if reduce_ev.pass_ratio >= 0.5 and reduce_ev.passed:
            push("减仓优先", "block", f"{ratio_text(reduce_ev)}：" + "；".join(reduce_ev.passed))
            return Decision(q.code, st.name, st.sector, st.category, "REDUCE", max(0, st.max_position_pct / 2), ["减仓条件触发"] + reduce_ev.passed, warnings, manual, q, trace)
        push("减仓优先", "pass", "未触发减仓条件")

        if not sector_confirmed:
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["板块未确认，等待"] + sec_confirm_reasons, warnings, manual + st.watch_points, q, trace)

        pressure_ok, pressure_detail, pressure_reason = buy_pressure(q, buy_ev, strong_ev, normal_ev)
        push("买入压力", "pass" if pressure_ok else "wait", pressure_detail)

        if self.phase == "925":
            push("阶段", "wait", "925 只观察，不直接买入")
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["竞价不弱也不在 9:25 直接追买，等待 9:30-9:35 承接"] + sec_confirm_reasons + strong_ev.passed, warnings, manual + st.watch_points, q, trace)

        if pressure_ok:
            configured = st.action_if.get("intraday_confirmed") or st.action_if.get("sector_confirmed") or "BUY_SMALL"
            action = configured if configured in ACTIONS else "BUY_SMALL"
            rich_confirm = (buy_ev.pass_ratio >= 0.5 and bool(buy_ev.passed)) or (strong_ev.pass_ratio >= 0.5 and bool(strong_ev.passed))
            phase_cap = 5 if self.phase == "935" else 10

            if action == "BUY_CONFIRM" and self.phase == "intraday" and rich_confirm:
                pos = min(st.max_position_pct, 15)
            elif action.startswith("BUY"):
                action = "BUY_SMALL"
                pos = min(st.max_position_pct, phase_cap)
            else:
                pos = 0
            push("阶段", "pass", f"{self.phase} 允许 {'小仓试错' if self.phase == '935' else '确认/小仓'}，cap={phase_cap}%")
            return Decision(q.code, st.name, st.sector, st.category, action, pos, ["板块确认 + 个股红盘/承接压力满足"] + sec_confirm_reasons + buy_ev.passed + strong_ev.passed + [pressure_reason], warnings, manual + st.watch_points, q, trace)

        return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["未触发买点，继续等待", pressure_detail], warnings, manual + st.watch_points, q, trace)


def buy_pressure(q: Quote, buy_ev: EvalResult, strong_ev: EvalResult, normal_ev: EvalResult) -> Tuple[bool, str, str]:
    pct = q.pct_chg
    gap = q.open_gap_pct
    holds_open = q.price is not None and q.open is not None and q.price >= q.open
    red = q.is_red
    machine_buy = buy_ev.pass_ratio >= 0.3 and bool(buy_ev.passed)
    strong_auction = strong_ev.pass_ratio >= 0.5 and bool(strong_ev.passed)
    normal_auction = normal_ev.pass_ratio >= 0.5 and bool(normal_ev.passed)
    quote_fallback = red and (
        holds_open
        or (pct is not None and pct >= 1.0)
        or (gap is not None and gap >= 0 and pct is not None and pct >= 0.5)
    )
    ok = red and (machine_buy or strong_auction or normal_auction or quote_fallback)
    reason = "行情兜底：红盘且承接不弱" if quote_fallback else "条件命中：买入/强竞价/正常竞价"
    detail = (
        f"red={'Y' if red else 'N'} holds_open={'Y' if holds_open else 'N'} "
        f"buy={ratio_text(buy_ev)} strong={ratio_text(strong_ev)} normal={ratio_text(normal_ev)} "
        f"pct={fmt_pct(pct)} gap={fmt_pct(gap)}"
    )
    return ok, detail, reason


def ratio_text(ev: EvalResult) -> str:
    total = len(ev.passed) + len(ev.failed)
    if not total:
        return f"manual={len(ev.manual)}" if ev.manual else "0/0"
    return f"{len(ev.passed)}/{total}"


def fmt_pct(value: float | None) -> str:
    if value is None:
        return "-"
    return f"{'+' if value > 0 else ''}{value:.2f}%"


def fmt_num(value: float | None) -> str:
    if value is None:
        return "-"
    return f"{value:.2f}"
