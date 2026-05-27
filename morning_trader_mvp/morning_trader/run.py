from __future__ import annotations

import argparse
import sys
from datetime import datetime

from .data_provider import AutoProvider, EastMoneyDirectProvider, MockProvider, TencentQuoteProvider
from .plan_reader import load_plan, PlanLoadError
from .rule_engine import RuleEngine
from .report import render_markdown, save_report


def _render_provider_error_report(plan_path: str, phase: str, err: Exception) -> str:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    return f"""# A股早盘作战报告｜phase={phase}

生成时间：{now}

## DATA_PROVIDER_ERROR

行情源获取失败，未生成任何买入建议。默认动作：**NO_TRADE**。

- plan: `{plan_path}`
- error: `{type(err).__name__}: {err}`

## 处理建议

1. 先用 `--provider auto --no-proxy` 重试。
2. 如果东方财富失败但腾讯可用，确保 `config/symbol_aliases.yaml` 里有股票代码映射。
3. 如果全部失败，检查 DNS、系统代理、Clash/TUN、公司网络或防火墙。
4. 行情源未恢复前，不执行 BUY_SMALL / BUY_CONFIRM。
"""


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="A股早盘 plan.yaml 通用执行器｜无 AKShare 版")
    parser.add_argument("--plan", required=True, help="plan.yaml 路径")
    parser.add_argument("--provider", choices=["auto", "em", "tencent", "mock"], default="auto", help="行情源：auto / em(东方财富直连) / tencent / mock")
    parser.add_argument("--mock-data", default="samples/mock_quotes.csv", help="mock 行情 CSV")
    parser.add_argument("--aliases", default="config/symbol_aliases.yaml", help="名称到代码 fallback 映射")
    parser.add_argument("--phase", choices=["925", "935", "intraday"], default="925", help="运行阶段")
    parser.add_argument("--out", default=None, help="输出 markdown 文件；不填则打印到 stdout")
    parser.add_argument("--no-proxy", action="store_true", help="禁用 HTTP_PROXY/HTTPS_PROXY/ALL_PROXY 环境代理后再请求行情")
    parser.add_argument("--write-error-report", action="store_true", help="行情失败时也写出 NO_TRADE 错误报告")
    parser.add_argument("--quiet", action="store_true", help="只保存报告，不在终端打印；默认会同时打印并保存")
    args = parser.parse_args(argv)

    try:
        plan = load_plan(args.plan)
    except PlanLoadError as exc:
        print(f"PLAN_LOAD_ERROR:\n{exc}", file=sys.stderr)
        return 2

    if args.provider == "auto":
        provider = AutoProvider(args.aliases, no_proxy=args.no_proxy)
    elif args.provider == "em":
        provider = EastMoneyDirectProvider(args.aliases, no_proxy=args.no_proxy)
    elif args.provider == "tencent":
        provider = TencentQuoteProvider(args.aliases, no_proxy=args.no_proxy)
    else:
        provider = MockProvider(args.mock_data)

    try:
        quotes = provider.load_quotes(plan.stocks)
    except Exception as exc:
        print(f"DATA_PROVIDER_ERROR: {exc}", file=sys.stderr)
        if args.write_error_report:
            report = _render_provider_error_report(args.plan, args.phase, exc)
            save_report(report, args.out, echo=not args.quiet)
        return 3

    engine = RuleEngine(plan, quotes, phase=args.phase)
    decisions = engine.run()
    report = render_markdown(plan, decisions, args.phase)
    save_report(report, args.out, echo=not args.quiet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
