from __future__ import annotations

import os
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date as Date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import requests
import yaml

from .plan_reader import PlanLoadError, dict_to_plan, load_plan, validate_plan


class PlanWorkflowError(Exception):
    pass


@dataclass(frozen=True)
class PlanPaths:
    plan_date: str
    review_path: Path
    yaml_path: Path


def normalize_plan_date(value: str | None) -> str:
    raw = (value or "").strip()
    if not raw:
        return next_weekday(Date.today()).isoformat()
    for fmt in ("%Y-%m-%d", "%Y%m%d"):
        try:
            return datetime.strptime(raw, fmt).date().isoformat()
        except ValueError:
            pass
    raise PlanWorkflowError(f"日期格式非法：{raw}，请使用 YYYY-MM-DD 或 YYYYMMDD")


def next_weekday(base: Date) -> Date:
    d = base + timedelta(days=1)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def plan_paths(plans_dir: str | Path, plan_date: str) -> PlanPaths:
    d = Path(plans_dir)
    return PlanPaths(
        plan_date=plan_date,
        review_path=d / f"{plan_date}.md",
        yaml_path=d / f"{plan_date}.yaml",
    )


def get_ai_api_key(explicit_key: str | None, env_names: str = "CODEXZH_API_KEY,OPENAI_API_KEY") -> str | None:
    key = (explicit_key or "").strip()
    if key:
        return key
    for env_name in [x.strip() for x in env_names.split(",") if x.strip()]:
        key = (os.environ.get(env_name) or "").strip()
        if key:
            return key
    return None


def default_compiler_prompt_path() -> Path | None:
    candidates = [
        Path(__file__).resolve().parents[2] / "plan.md",
        Path.cwd() / "plan.md",
        Path.cwd().parent / "plan.md",
        Path(__file__).resolve().parents[2] / "yaml.md",
        Path.cwd() / "yaml.md",
        Path.cwd().parent / "yaml.md",
    ]
    for p in candidates:
        if p.exists():
            return p
    return None


def load_compiler_prompt(path: str | Path | None = None) -> str:
    prompt_path = Path(path) if path else default_compiler_prompt_path()
    if not prompt_path or not prompt_path.exists():
        raise PlanWorkflowError("找不到 plan.md 编译提示词，请用 --compiler-prompt 指定路径。")
    return prompt_path.read_text(encoding="utf-8")


def save_review_text(plans_dir: str | Path, plan_date: str, text: str) -> PlanPaths:
    content = text.strip()
    if not content:
        raise PlanWorkflowError("粘贴内容为空，未保存。")
    paths = plan_paths(plans_dir, plan_date)
    paths.review_path.parent.mkdir(parents=True, exist_ok=True)
    paths.review_path.write_text(content + "\n", encoding="utf-8")
    return paths


def save_plan_yaml(plans_dir: str | Path, plan_date: str, text: str) -> PlanPaths:
    content = extract_yaml_text(text)
    if not content:
        raise PlanWorkflowError("粘贴 YAML 为空，未保存。")
    validate_yaml_text(content)
    paths = plan_paths(plans_dir, plan_date)
    paths.yaml_path.parent.mkdir(parents=True, exist_ok=True)
    paths.yaml_path.write_text(content.rstrip() + "\n", encoding="utf-8")
    return paths


def save_review_and_plan(
    *,
    plans_dir: str | Path,
    plan_date: str,
    review_text: str,
    api_key: str | None,
    model: str,
    base_url: str,
    compiler_prompt: str | Path | None,
    trade_style: str,
    max_tokens: int,
    reasoning_effort: str | None = None,
    text_verbosity: str | None = None,
    reasoning_summary: str | None = None,
    cache_key: bool = False,
) -> PlanPaths:
    save_review_text(plans_dir, plan_date, review_text)
    return ensure_plan_from_review(
        plans_dir=plans_dir,
        plan_date=plan_date,
        api_key=api_key,
        model=model,
        base_url=base_url,
        compiler_prompt=compiler_prompt,
        trade_style=trade_style,
        max_tokens=max_tokens,
        reasoning_effort=reasoning_effort,
        text_verbosity=text_verbosity,
        reasoning_summary=reasoning_summary,
        cache_key=cache_key,
        force=True,
    )


def ensure_plan_from_review(
    *,
    plans_dir: str | Path,
    plan_date: str,
    api_key: str | None,
    model: str,
    base_url: str,
    compiler_prompt: str | Path | None,
    trade_style: str,
    max_tokens: int,
    reasoning_effort: str | None = None,
    text_verbosity: str | None = None,
    reasoning_summary: str | None = None,
    cache_key: bool = False,
    force: bool = False,
) -> PlanPaths:
    paths = plan_paths(plans_dir, plan_date)
    yaml_is_fresh = (
        paths.yaml_path.exists()
        and (not paths.review_path.exists() or paths.yaml_path.stat().st_mtime >= paths.review_path.stat().st_mtime)
    )
    if yaml_is_fresh and not force:
        load_plan(paths.yaml_path)
        return paths
    if not paths.review_path.exists():
        raise PlanWorkflowError(f"缺少复盘原文：{paths.review_path}")
    if not api_key:
        raise PlanWorkflowError("缺少 AI API Key。请启动时传 --ai-api-key，或设置 CODEXZH_API_KEY / OPENAI_API_KEY。")

    review_text = paths.review_path.read_text(encoding="utf-8")
    yaml_text = compile_review_to_yaml(
        review_text=review_text,
        plan_date=plan_date,
        api_key=api_key,
        model=model,
        base_url=base_url,
        compiler_prompt=compiler_prompt,
        trade_style=trade_style,
        max_tokens=max_tokens,
        reasoning_effort=reasoning_effort,
        text_verbosity=text_verbosity,
        reasoning_summary=reasoning_summary,
        cache_key=cache_key,
    )
    paths.yaml_path.write_text(yaml_text.rstrip() + "\n", encoding="utf-8")
    load_plan(paths.yaml_path)
    return paths


def compile_review_to_yaml(
    *,
    review_text: str,
    plan_date: str,
    api_key: str,
    model: str,
    base_url: str,
    compiler_prompt: str | Path | None,
    trade_style: str,
    max_tokens: int = 12000,
    reasoning_effort: str | None = None,
    text_verbosity: str | None = None,
    reasoning_summary: str | None = None,
    cache_key: bool = False,
) -> str:
    prompt = load_compiler_prompt(compiler_prompt)
    user_content = _build_compile_user_content(review_text, plan_date, trade_style)
    output = _call_openai_compatible(
        api_key=api_key,
        base_url=base_url,
        model=model,
        messages=[
            {"role": "system", "content": prompt},
            {"role": "user", "content": user_content},
        ],
        max_tokens=max_tokens,
        reasoning_effort=reasoning_effort,
        text_verbosity=text_verbosity,
        reasoning_summary=reasoning_summary,
        cache_key=cache_key,
    )
    yaml_text = extract_yaml_text(output)
    try:
        validate_yaml_text(yaml_text)
        return yaml_text
    except Exception as exc:
        repair_prompt = (
            "上一轮输出不能被 Python 读取。请只输出修复后的严格 YAML，不要解释。\n\n"
            f"校验错误：{type(exc).__name__}: {exc}\n\n"
            f"原始输出：\n{yaml_text}"
        )
        repaired = _call_openai_compatible(
            api_key=api_key,
            base_url=base_url,
            model=model,
            messages=[
                {"role": "system", "content": prompt},
                {"role": "user", "content": user_content},
                {"role": "assistant", "content": yaml_text},
                {"role": "user", "content": repair_prompt},
            ],
            max_tokens=max_tokens,
            reasoning_effort=reasoning_effort,
            text_verbosity=text_verbosity,
            reasoning_summary=reasoning_summary,
            cache_key=cache_key,
        )
        repaired_yaml = extract_yaml_text(repaired)
        validate_yaml_text(repaired_yaml)
        return repaired_yaml


def validate_yaml_text(text: str) -> None:
    try:
        data = yaml.safe_load(text)
    except Exception as exc:
        raise PlanLoadError(f"strict_yaml_failed: {exc}") from exc
    if not isinstance(data, dict):
        raise PlanLoadError("YAML 顶层必须是 mapping。")
    plan = dict_to_plan(data)
    validate_plan(plan)


def extract_yaml_text(text: str) -> str:
    raw = text.strip()
    fenced = re.search(r"```(?:yaml|yml)?\s*(.*?)```", raw, flags=re.S | re.I)
    if fenced:
        raw = fenced.group(1).strip()
    raw = raw.replace("\r\n", "\n")
    return raw.strip()


def generate_auto_review_source(plan_date: str, required_days: int = 5, max_calendar_days: int = 20) -> str:
    """Build a markdown source review from public XuanGuBao pools.

    This is source material for AI compilation, not a final trading opinion.
    """
    target = datetime.strptime(plan_date, "%Y-%m-%d").date()
    days: List[Dict[str, Any]] = []
    errors: List[str] = []
    current = target
    for _ in range(max_calendar_days):
        day = current.isoformat()
        try:
            snapshot = fetch_xgb_day(day)
            if any(snapshot[k] for k in ("limit_up", "limit_down", "broken")):
                days.append({"date": day, **snapshot})
        except Exception as exc:
            errors.append(f"{day}: {type(exc).__name__}: {exc}")
        if len(days) >= required_days:
            break
        current -= timedelta(days=1)

    if not days:
        raise PlanWorkflowError("选股宝池子没有拿到有效交易日数据，无法自动生成复盘源材料。")

    lines: List[str] = [
        f"# {plan_date} 早盘计划自动源材料",
        "",
        "说明：这份 Markdown 由服务端从选股宝涨停池、跌停池、炸板池自动整理，供 AI 编译 plan.yaml 使用。",
        "交易风格：低吸、分歧介入、确认后小仓试错；不追高，不做后排补涨，不把新闻刺激直接当买点。",
        "",
        "## 最近有效交易日情绪数据",
    ]
    for d in days:
        lu = d["limit_up"]
        ld = d["limit_down"]
        br = d["broken"]
        lines.extend([
            "",
            f"### {d['date']}",
            f"- 涨停数量：{len(lu)}",
            f"- 跌停数量：{len(ld)}",
            f"- 炸板数量：{len(br)}",
            f"- 封板率：{_seal_rate(len(lu), len(br))}",
            f"- 连板高度：{_max_board_height(lu)}",
            f"- 涨停方向统计：{_format_counter(_plate_counter(lu), 10)}",
            f"- 炸板方向统计：{_format_counter(_plate_counter(br), 8)}",
            "- 高辨识度涨停/连板：",
        ])
        for item in _top_pool_items(lu, 12):
            lines.append(f"  - {item}")
        if br:
            lines.append("- 炸板风险样本：")
            for item in _top_pool_items(br, 8):
                lines.append(f"  - {item}")
        if ld:
            lines.append("- 跌停/风险样本：")
            for item in _top_pool_items(ld, 8):
                lines.append(f"  - {item}")

    if errors:
        lines.extend(["", "## 数据缺失/异常", *[f"- {e}" for e in errors[:10]]])
    lines.extend([
        "",
        "## 编译要求",
        "- 只允许从上述数据中提取核心方向和核心股票。",
        "- 缺少价格位、均线、分时承接等字段时必须写 null 或 missing_fields，不允许编造。",
        "- 如果无法形成买点，把股票降级为 observe、benchmark 或 forbidden。",
    ])
    return "\n".join(lines).strip() + "\n"


def generate_review_and_plan(
    *,
    plans_dir: str | Path,
    plan_date: str,
    api_key: str | None,
    model: str,
    base_url: str,
    compiler_prompt: str | Path | None,
    trade_style: str,
    max_tokens: int,
    reasoning_effort: str | None = None,
    text_verbosity: str | None = None,
    reasoning_summary: str | None = None,
    cache_key: bool = False,
) -> PlanPaths:
    if not api_key:
        raise PlanWorkflowError("缺少 AI API Key。请启动时传 --ai-api-key，或设置 CODEXZH_API_KEY / OPENAI_API_KEY。")
    source = generate_auto_review_source(plan_date)
    paths = save_review_text(plans_dir, plan_date, source)
    return ensure_plan_from_review(
        plans_dir=plans_dir,
        plan_date=plan_date,
        api_key=api_key,
        model=model,
        base_url=base_url,
        compiler_prompt=compiler_prompt,
        trade_style=trade_style,
        max_tokens=max_tokens,
        reasoning_effort=reasoning_effort,
        text_verbosity=text_verbosity,
        reasoning_summary=reasoning_summary,
        cache_key=cache_key,
        force=True,
    )


def fetch_xgb_day(day: str) -> Dict[str, List[Dict[str, Any]]]:
    return {
        "limit_up": fetch_xgb_pool("limit_up", day),
        "limit_down": fetch_xgb_pool("limit_down", day),
        "broken": fetch_xgb_pool("broken", day),
    }


def fetch_xgb_pool(pool_name: str, day: str) -> List[Dict[str, Any]]:
    resp = requests.get(
        "https://flash-api.xuangubao.cn/api/pool/detail",
        params={"pool_name": pool_name, "date": day},
        timeout=10,
        headers={"User-Agent": "morning-trader-mvp/0.6"},
    )
    resp.raise_for_status()
    payload = resp.json()
    data = payload.get("data")
    if isinstance(data, list):
        return [x for x in data if isinstance(x, dict)]
    if isinstance(data, dict):
        for key in ("items", "list", "stocks", "pool"):
            value = data.get(key)
            if isinstance(value, list):
                return [x for x in value if isinstance(x, dict)]
    return []


def _call_openai_compatible(
    *,
    api_key: str,
    base_url: str,
    model: str,
    messages: List[Dict[str, str]],
    max_tokens: int,
    reasoning_effort: str | None = None,
    text_verbosity: str | None = None,
    reasoning_summary: str | None = None,
    cache_key: bool = False,
) -> str:
    url = base_url.rstrip("/") + "/chat/completions"
    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "max_tokens": max_tokens,
    }
    if reasoning_effort:
        payload["reasoning_effort"] = reasoning_effort
    if text_verbosity:
        payload["text_verbosity"] = text_verbosity
    if reasoning_summary:
        payload["reasoning_summary"] = reasoning_summary
    if cache_key:
        payload["setCachekey"] = True
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=120,
    )
    resp.raise_for_status()
    data = resp.json()
    try:
        content = data["choices"][0]["message"]["content"]
    except Exception as exc:
        raise PlanWorkflowError(f"AI 返回格式异常：{data}") from exc
    if not str(content).strip():
        raise PlanWorkflowError("AI 返回空内容。")
    return str(content)


def _build_compile_user_content(review_text: str, plan_date: str, trade_style: str) -> str:
    return f"""目标交易日：{plan_date}
交易风格：{trade_style}

请把下面的【全景复盘原文】编译成严格 plan.yaml。最终只输出 YAML，不要 Markdown 代码块。

【全景复盘原文】
{review_text.strip()}
"""


def _plate_counter(items: Iterable[Dict[str, Any]]) -> Counter:
    counter: Counter = Counter()
    for item in items:
        reason = item.get("surge_reason") if isinstance(item.get("surge_reason"), dict) else {}
        plates = reason.get("related_plates") if isinstance(reason.get("related_plates"), list) else []
        if not plates:
            counter["未归类"] += 1
        for p in plates:
            if isinstance(p, dict):
                counter[str(p.get("plate_name") or "未归类")] += 1
    return counter


def _format_counter(counter: Counter, limit: int) -> str:
    if not counter:
        return "无"
    return "；".join(f"{name} {count}" for name, count in counter.most_common(limit))


def _max_board_height(items: Iterable[Dict[str, Any]]) -> int:
    vals = []
    for item in items:
        vals.append(_to_int(item.get("limit_up_days")))
        vals.append(_to_int(item.get("m_days_n_boards_boards")))
    return max([v for v in vals if v is not None] or [0])


def _top_pool_items(items: Iterable[Dict[str, Any]], limit: int) -> List[str]:
    def score(item: Dict[str, Any]) -> tuple:
        return (
            _to_int(item.get("limit_up_days")) or 0,
            _to_int(item.get("m_days_n_boards_boards")) or 0,
            float(item.get("non_restricted_capital") or 0),
        )

    out = []
    for item in sorted(items, key=score, reverse=True)[:limit]:
        name = str(item.get("stock_chi_name") or "")
        symbol = str(item.get("symbol") or "")
        boards = _to_int(item.get("limit_up_days")) or 0
        m_boards = _to_int(item.get("m_days_n_boards_boards")) or 0
        reason = item.get("surge_reason") if isinstance(item.get("surge_reason"), dict) else {}
        plates = _format_counter(_plate_counter([item]), 3)
        stock_reason = str(reason.get("stock_reason") or "").replace("\n", " ")
        if len(stock_reason) > 120:
            stock_reason = stock_reason[:117] + "..."
        out.append(f"{name} {symbol}，连板={boards}，N板={m_boards}，方向={plates}，原因={stock_reason}")
    return out


def _seal_rate(limit_up_count: int, broken_count: int) -> str:
    total = limit_up_count + broken_count
    if total <= 0:
        return "null"
    return f"{limit_up_count / total:.2%}"


def _to_int(value: Any) -> Optional[int]:
    try:
        if value is None or value == "":
            return None
        return int(float(value))
    except Exception:
        return None
