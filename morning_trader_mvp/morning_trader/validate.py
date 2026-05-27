from __future__ import annotations

import argparse
import sys

from .plan_reader import load_plan, PlanLoadError


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="校验 plan.yaml 是否可被早盘引擎读取")
    parser.add_argument("--plan", required=True)
    args = parser.parse_args(argv)
    try:
        plan = load_plan(args.plan)
    except PlanLoadError as exc:
        print(f"INVALID\n{exc}", file=sys.stderr)
        return 2
    print("VALID")
    print(f"date={plan.date}")
    print(f"sectors={len(plan.sectors)}")
    print(f"stocks={len(plan.stocks)}")
    print(f"quality_gate={plan.quality_gate}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
