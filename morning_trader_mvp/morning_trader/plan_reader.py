from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Dict, List, Tuple

import yaml

from .models import Plan, SectorPlan, StockPlan, ACTIONS, CATEGORIES


class PlanLoadError(Exception):
    pass


def load_plan(path: str | Path) -> Plan:
    path = Path(path)
    text = path.read_text(encoding="utf-8")
    data = None
    errors: List[str] = []

    try:
        data = yaml.safe_load(text)
    except Exception as exc:
        errors.append(f"strict_yaml_failed: {exc}")

    if not isinstance(data, dict):
        try:
            data = parse_relaxed_plan(text)
        except Exception as exc:
            errors.append(f"relaxed_parse_failed: {exc}")
            raise PlanLoadError("计划文件无法解析。请先生成严格 YAML。\n" + "\n".join(errors)) from exc

    plan = dict_to_plan(data)
    validate_plan(plan)
    return plan


def dict_to_plan(data: Dict[str, Any]) -> Plan:
    sectors_raw = data.get("sectors") or []
    stocks_raw = data.get("stocks") or []
    sectors: List[SectorPlan] = []
    stocks: List[StockPlan] = []

    for s in sectors_raw:
        if not isinstance(s, dict):
            continue
        sectors.append(
            SectorPlan(
                raw=s,
                name=str(s.get("name") or ""),
                status=str(s.get("status") or ""),
                rank=_to_int(s.get("rank")),
                role=str(s.get("role") or ""),
                strength=str(s.get("strength") or ""),
                front_stocks=_list(s.get("front_stocks")),
                medium_stocks=_list(s.get("medium_stocks")),
                benchmark_stocks=_list(s.get("benchmark_stocks")),
                confirm_conditions=_list(s.get("confirm_conditions")),
                fail_conditions=_list(s.get("fail_conditions")),
                trade_permission=str(s.get("trade_permission") or ""),
                notes=str(s.get("notes") or ""),
            )
        )

    for st in stocks_raw:
        if not isinstance(st, dict):
            continue
        category = str(st.get("category") or "observe")
        action_if = st.get("action_if") if isinstance(st.get("action_if"), dict) else {}
        action_if = {str(k): _sanitize_action(v) for k, v in action_if.items()}
        stocks.append(
            StockPlan(
                raw=st,
                code=_none_or_str(st.get("code")),
                name=str(st.get("name") or ""),
                sector=str(st.get("sector") or ""),
                category=category,
                role=str(st.get("role") or ""),
                setup=str(st.get("setup") or ""),
                allow_trade=bool(st.get("allow_trade", False)),
                no_trade_reason=str(st.get("no_trade_reason") or ""),
                score=_to_float(st.get("score")),
                max_position_pct=float(st.get("max_position_pct") or 0),
                action_if=action_if,
                invalid_conditions=_list(st.get("invalid_conditions")),
                auction_conditions=_dict_of_lists(st.get("auction_conditions")),
                intraday_confirm_conditions=_dict_of_lists(st.get("intraday_confirm_conditions")),
                watch_points=_list(st.get("watch_points")),
                missing_fields=_list(st.get("missing_fields")),
            )
        )

    return Plan(
        raw=data,
        date=str(data.get("date") or ""),
        market=data.get("market") if isinstance(data.get("market"), dict) else {},
        sectors=sectors,
        stocks=stocks,
        quality_gate=data.get("quality_gate") if isinstance(data.get("quality_gate"), dict) else {},
    )


def validate_plan(plan: Plan) -> None:
    if not plan.stocks:
        raise PlanLoadError("plan.stocks 为空。")
    for st in plan.stocks:
        if not st.name:
            raise PlanLoadError("存在缺失 name 的股票计划。")
        if st.category not in CATEGORIES:
            raise PlanLoadError(f"{st.name}: category={st.category} 非法，必须是 {sorted(CATEGORIES)}")
        if st.category != "executable" and st.max_position_pct != 0:
            raise PlanLoadError(f"{st.name}: 非 executable 的 max_position_pct 必须为 0。")
        if st.category == "executable" and st.max_position_pct <= 0:
            raise PlanLoadError(f"{st.name}: executable 必须有 max_position_pct > 0。")
        if st.category == "forbidden" and not st.no_trade_reason:
            raise PlanLoadError(f"{st.name}: forbidden 必须有 no_trade_reason。")
        for k, v in st.action_if.items():
            if v not in ACTIONS:
                raise PlanLoadError(f"{st.name}: action_if.{k}={v} 非法，必须是 {sorted(ACTIONS)}")


def parse_relaxed_plan(text: str) -> Dict[str, Any]:
    """Fallback parser for common LLM pseudo-YAML.

    This is deliberately conservative: it extracts the fields the decision engine needs,
    and ignores ambiguous nested formatting rather than hallucinating structure.
    """
    text = text.replace("\t", "  ")
    text = re.sub(r"^(\s*)\*\s+", r"\1- ", text, flags=re.M)

    data: Dict[str, Any] = {}
    data["date"] = _regex_scalar(text, "date") or ""
    data["source_type"] = _regex_scalar(text, "source_type") or "relaxed_parse"
    data["version"] = _regex_scalar(text, "version") or "relaxed"

    data["market"] = _parse_market(text)
    data["sectors"] = _parse_sectors(text)
    data["stocks"] = _parse_stocks(text)
    data["quality_gate"] = _parse_quality_gate(text)
    return data


def _parse_market(text: str) -> Dict[str, Any]:
    m = _between(text, "market:", "sectors:")
    return {
        "state": _regex_scalar(m, "state") or "",
        "emotion_score": _to_int(_regex_scalar(m, "emotion_score")),
        "risk_level": _regex_scalar(m, "risk_level") or "",
        "cycle_stage": _regex_scalar(m, "cycle_stage") or "",
        "allowed_modes": _list_after_key(m, "allowed_modes"),
        "forbidden_modes": _list_after_key(m, "forbidden_modes"),
        "max_total_position_pct": _to_int(_regex_scalar(m, "max_total_position_pct")),
        "global_no_trade_conditions": _list_after_key(m, "global_no_trade_conditions"),
        "market_confirm_conditions": _list_after_key(m, "market_confirm_conditions"),
        "market_fail_conditions": _list_after_key(m, "market_fail_conditions"),
    }


def _parse_sectors(text: str) -> List[Dict[str, Any]]:
    sec_text = _between(text, "sectors:", "stocks:")
    blocks = _split_blocks(sec_text, ["name"])
    out: List[Dict[str, Any]] = []
    for b in blocks:
        name = _regex_scalar(b, "name")
        if not name:
            continue
        out.append({
            "name": name,
            "status": _regex_scalar(b, "status") or "",
            "rank": _to_int(_regex_scalar(b, "rank")),
            "role": _regex_scalar(b, "role") or "",
            "strength": _regex_scalar(b, "strength") or "",
            "front_stocks": _list_after_key(b, "front_stocks"),
            "medium_stocks": _list_after_key(b, "medium_stocks"),
            "benchmark_stocks": _list_after_key(b, "benchmark_stocks"),
            "confirm_conditions": _list_after_key(b, "confirm_conditions"),
            "fail_conditions": _list_after_key(b, "fail_conditions"),
            "trade_permission": _regex_scalar(b, "trade_permission") or "",
            "notes": _regex_scalar(b, "notes") or "",
        })
    return out


def _parse_stocks(text: str) -> List[Dict[str, Any]]:
    stock_text = _between(text, "stocks:", "morning_checklist:")
    blocks = _split_blocks(stock_text, ["code"])
    out: List[Dict[str, Any]] = []
    for b in blocks:
        name = _regex_scalar(b, "name")
        if not name:
            continue
        raw_code = _regex_scalar(b, "code")
        code = None if raw_code in (None, "null", "None", "") else raw_code
        out.append({
            "code": code,
            "name": name,
            "sector": _regex_scalar(b, "sector") or "",
            "category": _regex_scalar(b, "category") or "observe",
            "role": _regex_scalar(b, "role") or "",
            "setup": _regex_scalar(b, "setup") or "",
            "allow_trade": _to_bool(_regex_scalar(b, "allow_trade")),
            "no_trade_reason": _regex_scalar(b, "no_trade_reason") or "",
            "score": _to_float(_regex_scalar(b, "score")),
            "max_position_pct": _to_float(_regex_scalar(b, "max_position_pct")) or 0,
            "key_prices": {
                "support": _list_after_key(b, "support"),
                "resistance": _list_after_key(b, "resistance"),
                "stop_loss": _to_float(_regex_scalar(b, "stop_loss")),
                "strong_weak_line": _to_float(_regex_scalar(b, "strong_weak_line")),
            },
            "auction_conditions": {
                "strong": _sublist(b, "auction_conditions", "strong"),
                "normal": _sublist(b, "auction_conditions", "normal"),
                "weak": _sublist(b, "auction_conditions", "weak"),
            },
            "intraday_confirm_conditions": {
                "buy": _sublist(b, "intraday_confirm_conditions", "buy"),
                "hold": _sublist(b, "intraday_confirm_conditions", "hold"),
                "reduce": _sublist(b, "intraday_confirm_conditions", "reduce"),
                "sell": _sublist(b, "intraday_confirm_conditions", "sell"),
            },
            "invalid_conditions": _list_after_key(b, "invalid_conditions"),
            "action_if": _parse_action_if(b),
            "watch_points": _list_after_key(b, "watch_points"),
            "notes": _regex_scalar(b, "notes") or "",
            "missing_fields": _list_after_key(b, "missing_fields"),
        })
    return out


def _parse_quality_gate(text: str) -> Dict[str, Any]:
    q = _between(text, "quality_gate:", "__END_DO_NOT_MATCH__")
    if not q:
        return {}
    return {
        "stock_count": _to_int(_regex_scalar(q, "stock_count")),
        "has_global_risk_control": _to_bool(_regex_scalar(q, "has_global_risk_control")),
        "has_sector_confirm_conditions": _to_bool(_regex_scalar(q, "has_sector_confirm_conditions")),
        "has_stock_invalid_conditions": _to_bool(_regex_scalar(q, "has_stock_invalid_conditions")),
        "has_position_limits": _to_bool(_regex_scalar(q, "has_position_limits")),
        "has_no_trade_reasons": _to_bool(_regex_scalar(q, "has_no_trade_reasons")),
        "yaml_ready_for_python": _to_bool(_regex_scalar(q, "yaml_ready_for_python")),
    }


def _parse_action_if(block: str) -> Dict[str, str]:
    part = _between(block, "action_if:", "watch_points:") or ""
    result: Dict[str, str] = {}
    for line in part.splitlines():
        m = re.match(r"\s*([a-zA-Z0-9_]+):\s*(.+?)\s*$", line)
        if m:
            result[m.group(1)] = _sanitize_action(_strip_quotes(m.group(2)))
    return result


def _split_blocks(text: str, start_keys: List[str]) -> List[str]:
    # split before lines like '- code:' or '- name:' at column 0
    key_pat = "|".join(re.escape(k) for k in start_keys)
    positions = [m.start() for m in re.finditer(rf"(?m)^-\s+(?:{key_pat}):", text)]
    if not positions:
        return []
    positions.append(len(text))
    return [text[positions[i]:positions[i + 1]].strip() for i in range(len(positions) - 1)]


def _between(text: str, start: str, end: str) -> str:
    """Return text between YAML-like section markers.

    Prefer line-anchored markers so `stocks:` does not match `front_stocks:`.
    Falls back to plain find for nested mini-blocks such as `action_if:`.
    """
    start_re = re.search(rf"(?m)^\s*{re.escape(start)}\s*$", text)
    if start_re:
        s = start_re.end()
        end_re = re.search(rf"(?m)^\s*{re.escape(end)}\s*$", text[s:])
        e = s + end_re.start() if end_re else len(text)
        return text[s:e]

    s = text.find(start)
    if s < 0:
        return ""
    s += len(start)
    e = text.find(end, s)
    if e < 0:
        e = len(text)
    return text[s:e]


def _regex_scalar(text: str, key: str) -> str | None:
    # first occurrence. Works with unindented or indented keys.
    pat = rf"(?m)^\s*(?:-\s+)?{re.escape(key)}:\s*(.*?)\s*$"
    m = re.search(pat, text)
    if not m:
        return None
    return _strip_quotes(m.group(1))


def _strip_quotes(v: Any) -> str:
    if v is None:
        return ""
    s = str(v).strip()
    if s in {"[]", "{}"}:
        return ""
    if len(s) >= 2 and s[0] == s[-1] and s[0] in {'"', "'"}:
        return s[1:-1]
    return s


def _list_after_key(text: str, key: str) -> List[str]:
    lines = text.splitlines()
    out: List[str] = []
    active = False
    key_indent = 10**9
    for line in lines:
        if re.match(rf"^\s*{re.escape(key)}:\s*\[\]\s*$", line):
            return []
        m_key = re.match(rf"^(\s*){re.escape(key)}:\s*(.*)$", line)
        if m_key:
            active = True
            key_indent = len(m_key.group(1))
            inline = m_key.group(2).strip()
            if inline and inline not in {"[]", "null"}:
                # simple inline list not heavily supported, but parse quoted values.
                out.extend(re.findall(r"['\"]([^'\"]+)['\"]", inline))
            continue
        if active:
            m_item = re.match(r"^\s*-\s+(.*?)\s*$", line)
            if m_item:
                out.append(_strip_quotes(m_item.group(1)))
                continue
            m_next_key = re.match(r"^(\s*)[A-Za-z_][\w_]*:\s*", line)
            if m_next_key and len(m_next_key.group(1)) <= key_indent + 4:
                break
    return [x for x in out if x]


def _sublist(block: str, parent: str, child: str) -> List[str]:
    parent_text = _between(block, f"{parent}:", "invalid_conditions:")
    if not parent_text:
        parent_text = block
    return _list_after_key(parent_text, child)


def _list(v: Any) -> List[str]:
    if v is None:
        return []
    if isinstance(v, list):
        return [str(x) for x in v if x is not None]
    if isinstance(v, str):
        return [v] if v else []
    return [str(v)]


def _dict_of_lists(v: Any) -> Dict[str, List[str]]:
    if not isinstance(v, dict):
        return {}
    return {str(k): _list(val) for k, val in v.items()}


def _none_or_str(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    if not s or s.lower() == "null":
        return None
    return s


def _to_int(v: Any) -> int | None:
    try:
        if v in (None, "", "null"):
            return None
        return int(float(str(v).strip()))
    except Exception:
        return None


def _to_float(v: Any) -> float | None:
    try:
        if v in (None, "", "null"):
            return None
        return float(str(v).strip())
    except Exception:
        return None


def _to_bool(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    s = str(v).strip().lower()
    return s in {"true", "1", "yes", "y"}


def _sanitize_action(v: Any) -> str:
    s = _strip_quotes(v).strip().upper()
    return s if s in ACTIONS else "WAIT"
