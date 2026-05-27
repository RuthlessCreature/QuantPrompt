from __future__ import annotations

from typing import Dict, List, Tuple

from .condition_engine import build_sector_context, eval_conditions
from .models import Decision, Plan, Quote, SectorPlan, StockPlan, ACTIONS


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
        # Conservative global risk: any forbidden/high-risk anchor nuked.
        for st in self.plan.stocks:
            q = self.quotes_by_name.get(st.name)
            text = f"{st.role} {st.setup} {st.category} {st.name}"
            if q and q.is_nuke and any(k in text for k in ["高标", "风险", "情绪", "龙头", "最高标"]):
                reasons.append(f"风险锚 {st.name} 疑似核按钮/大幅低开：pct={q.pct_chg}, gap={q.open_gap_pct}")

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
        # Evaluate text conditions partially.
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
        reasons: List[str] = []
        warnings: List[str] = []
        manual: List[str] = []

        if q is None:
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
            )

        # Category hard gates.
        if st.category == "forbidden":
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, [st.no_trade_reason or "forbidden 分类，禁止交易"], [], st.watch_points, q)
        if st.category == "benchmark":
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["benchmark 只用于判断板块/情绪，不直接交易"], [], st.watch_points, q)
        if st.category == "observe":
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, [st.no_trade_reason or "observe 分类，只观察不交易"], [], st.watch_points, q)

        if st.category != "executable":
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, [f"未知 category={st.category}"], [], st.watch_points, q)

        if global_risk:
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["全局风控触发"] + global_reasons, [], st.watch_points, q)

        sector_failed, sec_fail_reasons = self._sector_failed(sector, ctx)
        if sector_failed:
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["板块失败/风险触发"] + sec_fail_reasons, [], st.watch_points, q)

        # Stock-level weak conditions.
        weak_ev = eval_conditions(st.auction_conditions.get("weak", []), q, ctx)
        if weak_ev.pass_ratio >= 0.5 and weak_ev.passed:
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["个股弱条件触发"] + weak_ev.passed, [], weak_ev.manual + st.watch_points, q)

        if q.is_nuke:
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["个股疑似核按钮/大幅低开"], [], st.watch_points, q)

        if q.high_open_low_go:
            return Decision(q.code, st.name, st.sector, st.category, "NO_TRADE", 0, ["高开低走风险，禁止追买"], [], st.watch_points, q)

        sector_confirmed, sec_confirm_reasons, sec_manual = self._sector_confirmed(sector, ctx)
        manual.extend(sec_manual)

        strong_ev = eval_conditions(st.auction_conditions.get("strong", []), q, ctx)
        normal_ev = eval_conditions(st.auction_conditions.get("normal", []), q, ctx)
        buy_ev = eval_conditions(st.intraday_confirm_conditions.get("buy", []), q, ctx)
        reduce_ev = eval_conditions(st.intraday_confirm_conditions.get("reduce", []), q, ctx)
        sell_ev = eval_conditions(st.intraday_confirm_conditions.get("sell", []), q, ctx)
        manual.extend(strong_ev.manual + normal_ev.manual + buy_ev.manual + reduce_ev.manual + sell_ev.manual)

        # Sell/reduce has priority over buy.
        if sell_ev.pass_ratio >= 0.5 and sell_ev.passed:
            return Decision(q.code, st.name, st.sector, st.category, "SELL", 0, ["清仓条件触发"] + sell_ev.passed, [], manual, q)
        if reduce_ev.pass_ratio >= 0.5 and reduce_ev.passed:
            return Decision(q.code, st.name, st.sector, st.category, "REDUCE", max(0, st.max_position_pct / 2), ["减仓条件触发"] + reduce_ev.passed, [], manual, q)

        # Buy logic. 925 only marks wait unless condition is very clear; 935 can produce buy.
        if not sector_confirmed:
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["板块未确认，等待"] + sec_confirm_reasons, [], manual + st.watch_points, q)

        if self.phase == "925":
            # 9:25 不追，只把强竞价纳入 9:30-9:35 观察。
            if strong_ev.pass_ratio >= 0.5 or (q.is_red and not q.high_open_low_go):
                return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["竞价不弱，但9:25不直接追买，等待9:30-9:35承接"] + sec_confirm_reasons + strong_ev.passed, [], manual + st.watch_points, q)
            return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["竞价未形成可执行买点"] + sec_confirm_reasons, [], manual + st.watch_points, q)

        # 935/盘中：允许小仓或确认。
        if q.is_red and (buy_ev.pass_ratio >= 0.3 or strong_ev.pass_ratio >= 0.5):
            configured = st.action_if.get("intraday_confirmed") or st.action_if.get("sector_confirmed") or "BUY_SMALL"
            action = configured if configured in ACTIONS else "BUY_SMALL"
            if action == "BUY_CONFIRM" and st.max_position_pct <= 10:
                # Conservative cap: only permit BUY_CONFIRM when the plan really says so.
                pos = st.max_position_pct
            elif action.startswith("BUY"):
                action = "BUY_SMALL"
                pos = min(st.max_position_pct, 10)
            else:
                pos = 0
            return Decision(q.code, st.name, st.sector, st.category, action, pos, ["板块确认 + 个股红盘/承接条件部分满足"] + sec_confirm_reasons + buy_ev.passed + strong_ev.passed, [], manual + st.watch_points, q)

        return Decision(q.code, st.name, st.sector, st.category, "WAIT", 0, ["未触发买点，继续等待"], [], manual + st.watch_points, q)
