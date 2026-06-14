from __future__ import annotations

import os
import re
import unicodedata
from abc import ABC, abstractmethod
from contextlib import contextmanager
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

import pandas as pd
import yaml

from .models import Quote, StockPlan


PROXY_ENV_KEYS = (
    "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
    "http_proxy", "https_proxy", "all_proxy", "no_proxy",
)


@contextmanager
def proxy_disabled(enabled: bool):
    """Temporarily disable environment proxies for requests-based providers."""
    if not enabled:
        yield
        return
    old = {k: os.environ.get(k) for k in PROXY_ENV_KEYS}
    try:
        for k in PROXY_ENV_KEYS:
            os.environ.pop(k, None)
        os.environ["NO_PROXY"] = "*"
        os.environ["no_proxy"] = "*"
        yield
    finally:
        for k in PROXY_ENV_KEYS:
            if old[k] is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = old[k]


class DataProvider(ABC):
    @abstractmethod
    def load_quotes(self, stocks: Iterable[StockPlan]) -> Dict[str, Quote]:
        """Return quotes keyed by stock name."""


class MockProvider(DataProvider):
    def __init__(self, csv_path: str | Path):
        self.csv_path = Path(csv_path)

    def load_quotes(self, stocks: Iterable[StockPlan]) -> Dict[str, Quote]:
        df = pd.read_csv(self.csv_path)
        df.columns = [str(c).strip() for c in df.columns]
        out: Dict[str, Quote] = {}
        for _, row in df.iterrows():
            q = _row_to_quote(row.to_dict(), source="mock")
            if q.name:
                out[q.name] = q
        return out


class AutoProvider(DataProvider):
    """Try multiple non-AKShare providers in order.

    The first provider that returns at least one matched quote wins. If all fail,
    raise a combined error so the caller can produce a NO_TRADE report.
    """

    def __init__(self, aliases_path: str | Path | None = None, no_proxy: bool = False, timeout: float = 8.0):
        self.providers: List[Tuple[str, DataProvider]] = [
            ("eastmoney", EastMoneyDirectProvider(aliases_path, no_proxy=no_proxy, timeout=timeout)),
            ("tencent", TencentQuoteProvider(aliases_path, no_proxy=no_proxy, timeout=timeout)),
        ]

    def load_quotes(self, stocks: Iterable[StockPlan]) -> Dict[str, Quote]:
        stock_list = list(stocks)
        errors: List[str] = []
        best: Dict[str, Quote] = {}
        best_name = ""
        for name, provider in self.providers:
            try:
                quotes = provider.load_quotes(stock_list)
                if len(quotes) > len(best):
                    best, best_name = quotes, name
                if len(quotes) >= len(stock_list):
                    return quotes
            except Exception as exc:
                errors.append(f"{name}: {type(exc).__name__}: {exc}")
        if best:
            return best
        raise RuntimeError("全部非 AKShare 行情源失败或无匹配行情；" + " | ".join(errors))


class EastMoneyDirectProvider(DataProvider):
    """东方财富全市场快照 provider，不依赖 AKShare。

    优点：能拿沪深京全市场，plan.yaml 里 code 为 null 时也可以按名称匹配。
    缺点：这是公开网页接口，不是交易级 SLA；网络/代理/接口改版时必须降级 NO_TRADE。
    """

    def __init__(self, aliases_path: str | Path | None = None, no_proxy: bool = False, timeout: float = 8.0):
        self.aliases_path = Path(aliases_path) if aliases_path else None
        self.no_proxy = no_proxy
        self.timeout = timeout
        self.aliases = _load_aliases(self.aliases_path)

    def load_quotes(self, stocks: Iterable[StockPlan]) -> Dict[str, Quote]:
        try:
            import requests
        except Exception as exc:
            raise RuntimeError("未安装 requests。请执行 pip install -r requirements.txt") from exc

        stock_list = list(stocks)
        session = requests.Session()
        if self.no_proxy:
            session.trust_env = False

        fields = "f2,f3,f5,f6,f8,f10,f12,f14,f15,f16,f17,f18"
        base_params = {
            "po": "1",
            "np": "1",
            "ut": "bd1d9ddb04089700cf9c27f6f7426281",
            "fltt": "2",
            "invt": "2",
            "fid": "f12",
            "fs": "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048",
            "fields": fields,
            "pz": "5000",
        }

        hosts = [
            "https://82.push2.eastmoney.com/api/qt/clist/get",
            "https://push2.eastmoney.com/api/qt/clist/get",
        ]
        last_error: Exception | None = None
        rows = []
        with proxy_disabled(self.no_proxy):
            for url in hosts:
                rows = []
                try:
                    for page in range(1, 6):
                        params = dict(base_params)
                        params["pn"] = str(page)
                        resp = session.get(url, params=params, timeout=self.timeout, headers={
                            "User-Agent": "Mozilla/5.0 morning-trader/0.3",
                            "Referer": "https://quote.eastmoney.com/center/gridlist.html",
                        })
                        resp.raise_for_status()
                        payload = resp.json()
                        data = payload.get("data") or {}
                        diff = data.get("diff") or []
                        if not diff:
                            break
                        rows.extend(diff)
                        total = int(data.get("total") or len(rows))
                        if len(rows) >= total:
                            break
                    if rows:
                        break
                except Exception as exc:
                    last_error = exc
                    continue

        if not rows:
            raise RuntimeError(f"东方财富直连返回空行情或失败：{last_error}")

        df = pd.DataFrame(rows).rename(columns={
            "f12": "code",
            "f14": "name",
            "f2": "price",
            "f3": "pct_chg",
            "f17": "open",
            "f18": "prev_close",
            "f15": "high",
            "f16": "low",
            "f6": "amount",
            "f5": "volume",
            "f8": "turnover",
            "f10": "volume_ratio",
        })
        return _match_quotes(df, stock_list, self.aliases, source="eastmoney_direct")


class TencentQuoteProvider(DataProvider):
    """腾讯行情 provider，不依赖 AKShare。

    它适合作为东方财富失败后的兜底源。注意：腾讯接口按代码查，
    如果 plan.yaml 里 code 为 null 且 config/symbol_aliases.yaml 也没有映射，
    该股票无法查询，会被规则引擎降级为 NO_TRADE。
    """

    def __init__(self, aliases_path: str | Path | None = None, no_proxy: bool = False, timeout: float = 8.0):
        self.aliases_path = Path(aliases_path) if aliases_path else None
        self.no_proxy = no_proxy
        self.timeout = timeout
        self.aliases = _load_aliases(self.aliases_path)

    def load_quotes(self, stocks: Iterable[StockPlan]) -> Dict[str, Quote]:
        try:
            import requests
        except Exception as exc:
            raise RuntimeError("未安装 requests。请执行 pip install -r requirements.txt") from exc

        stock_list = list(stocks)
        query_items: List[Tuple[str, str, str]] = []  # market_code, plan_name, raw_code
        for st in stock_list:
            for code in _candidate_codes(st, self.aliases):
                market_code = _to_tencent_market_code(code)
                if market_code:
                    query_items.append((market_code, st.name, code))

        if not query_items:
            raise RuntimeError("腾讯行情源需要股票代码；plan.yaml 和 aliases 都没有可用代码")

        session = requests.Session()
        if self.no_proxy:
            session.trust_env = False

        candidates_by_plan_name: Dict[str, List[Quote]] = {}
        errors: List[str] = []
        with proxy_disabled(self.no_proxy):
            for batch in _chunks(query_items, 60):
                q = ",".join(item[0] for item in batch)
                url = "https://qt.gtimg.cn/q=" + q
                try:
                    resp = session.get(url, timeout=self.timeout, headers={
                        "User-Agent": "Mozilla/5.0 morning-trader/0.3",
                        "Referer": "https://stockapp.finance.qq.com/",
                    })
                    resp.raise_for_status()
                    text = resp.content.decode("gbk", errors="ignore")
                    parsed = _parse_tencent_response(text)
                    code_to_plan_name = {raw_code: plan_name for _, plan_name, raw_code in batch}
                    for code, quote in parsed.items():
                        plan_name = code_to_plan_name.get(code)
                        if plan_name:
                            quote.source = "tencent"
                            candidates_by_plan_name.setdefault(plan_name, []).append(quote)
                except Exception as exc:
                    errors.append(str(exc))

        out: Dict[str, Quote] = {}
        for st in stock_list:
            quote = _select_quote_for_stock(st, candidates_by_plan_name.get(st.name, []), self.aliases)
            if quote:
                out[st.name] = quote
        if not out:
            raise RuntimeError("腾讯行情返回空或无匹配：" + " | ".join(errors))
        return out


def _load_aliases(path: Path | None) -> Dict[str, str]:
    if not path or not path.exists():
        return {}
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    out = {}
    for k, v in data.items():
        code = re.sub(r"\D", "", str(v))
        if code:
            out[str(k)] = code.zfill(6)
    return out


def _resolve_code(st: StockPlan, aliases: Dict[str, str]) -> Optional[str]:
    if st.code:
        code = re.sub(r"\D", "", str(st.code))
        if code:
            return code.zfill(6)
    if st.name in aliases:
        return aliases[st.name]
    return None


def _candidate_codes(st: StockPlan, aliases: Dict[str, str]) -> List[str]:
    out: List[str] = []
    alias_code = aliases.get(st.name)
    if alias_code:
        out.append(re.sub(r"\D", "", str(alias_code)).zfill(6))
    if st.code:
        code = re.sub(r"\D", "", str(st.code))
        if code:
            out.append(code.zfill(6))
    seen = set()
    return [x for x in out if x and not (x in seen or seen.add(x))]


def _to_tencent_market_code(code: str) -> Optional[str]:
    c = re.sub(r"\D", "", str(code)).zfill(6)
    if not c or len(c) != 6:
        return None
    if c.startswith(("6", "9")):
        return "sh" + c
    if c.startswith(("0", "2", "3")):
        return "sz" + c
    if c.startswith(("4", "8")):
        # 北交所；腾讯是否稳定支持 bj 取决于其接口，失败则规则引擎 NO_TRADE。
        return "bj" + c
    return None


def _parse_tencent_response(text: str) -> Dict[str, Quote]:
    out: Dict[str, Quote] = {}
    for line in text.split(";"):
        line = line.strip()
        if not line or "=" not in line:
            continue
        m = re.search(r"v_(?:sh|sz|bj)(\d{6})=\"(.*)\"", line)
        if not m:
            continue
        code = m.group(1)
        fields = m.group(2).split("~")
        # 常用字段：1名称 3现价 4昨收 5今开 6成交量(手) 31涨跌额 32涨跌幅 33最高 34最低 37成交额(万元)
        def get(idx: int):
            return fields[idx] if idx < len(fields) else None
        q = Quote(
            code=code,
            name=str(get(1) or ""),
            price=_float(get(3)),
            pct_chg=_float(get(32)),
            open=_float(get(5)),
            prev_close=_float(get(4)),
            high=_float(get(33)),
            low=_float(get(34)),
            amount=_float(get(37)),
            volume=_float(get(6)),
            turnover=None,
            volume_ratio=None,
            source="tencent",
        )
        out[code] = q
    return out


def _chunks(items: List[Tuple[str, str, str]], size: int):
    for i in range(0, len(items), size):
        yield items[i:i + size]


def _match_quotes(df: pd.DataFrame, stocks: Iterable[StockPlan], aliases: Dict[str, str], source: str) -> Dict[str, Quote]:
    df.columns = [str(c).strip() for c in df.columns]

    rename = {
        "代码": "code", "名称": "name", "最新价": "price", "涨跌幅": "pct_chg",
        "今开": "open", "昨收": "prev_close", "最高": "high", "最低": "low",
        "成交额": "amount", "成交量": "volume", "换手率": "turnover", "量比": "volume_ratio",
    }
    df = df.rename(columns={k: v for k, v in rename.items() if k in df.columns})
    required = {"code", "name"}
    if not required.issubset(set(df.columns)):
        raise RuntimeError(f"行情表缺少必要字段：{required - set(df.columns)}；实际字段={list(df.columns)}")

    by_name = {str(r["name"]): r for _, r in df.iterrows()}
    by_code = {str(r["code"]).zfill(6): r for _, r in df.iterrows()}

    out: Dict[str, Quote] = {}
    for st in stocks:
        rows = []
        if st.name in by_name:
            rows.append(by_name[st.name])
        for code in _candidate_codes(st, aliases):
            if code in by_code:
                rows.append(by_code[code])

        quotes = [_row_to_quote(dict(row), source=source) for row in rows]
        q = _select_quote_for_stock(st, quotes, aliases)
        if q is not None:
            out[st.name] = q
    return out


def _select_quote_for_stock(st: StockPlan, candidates: List[Quote], aliases: Dict[str, str]) -> Optional[Quote]:
    if not candidates:
        return None
    for q in candidates:
        if names_match(st.name, q.name):
            return q
    alias_code = aliases.get(st.name)
    if alias_code:
        code = re.sub(r"\D", "", str(alias_code)).zfill(6)
        for q in candidates:
            if q.code == code:
                return q
    if len(candidates) == 1:
        return candidates[0]
    plan_code = re.sub(r"\D", "", str(st.code or "")).zfill(6)
    for q in candidates:
        if q.code == plan_code:
            return q
    return candidates[0]


def normalize_stock_name(name: str) -> str:
    text = unicodedata.normalize("NFKC", str(name or "")).upper()
    return re.sub(r"\s+", "", text)


def names_match(a: str, b: str) -> bool:
    left = normalize_stock_name(a)
    right = normalize_stock_name(b)
    return bool(left and right and (left == right or left in right or right in left))


def _row_to_quote(row: dict, source: str) -> Quote:
    def pick(*names: str):
        for n in names:
            if n in row and pd.notna(row[n]):
                return row[n]
        return None

    return Quote(
        code=str(pick("code", "代码") or "").zfill(6),
        name=str(pick("name", "名称") or ""),
        price=_float(pick("price", "最新价")),
        pct_chg=_float(pick("pct_chg", "涨跌幅")),
        open=_float(pick("open", "今开")),
        prev_close=_float(pick("prev_close", "昨收")),
        high=_float(pick("high", "最高")),
        low=_float(pick("low", "最低")),
        amount=_float(pick("amount", "成交额")),
        volume=_float(pick("volume", "成交量")),
        turnover=_float(pick("turnover", "换手率")),
        volume_ratio=_float(pick("volume_ratio", "量比")),
        source=source,
    )


def _float(v) -> Optional[float]:
    try:
        if v is None or str(v).strip() in {"", "-", "--"}:
            return None
        return float(v)
    except Exception:
        return None
