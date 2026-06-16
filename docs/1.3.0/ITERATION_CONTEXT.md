# Iteration Context: 1.3.0

| Item | Value |
|---|---|
| Project | QuantPrompt |
| Project Root | current working directory |
| Project Mode | INCREMENTAL |
| Base Version | 1.2.0 |
| Base Path | /Users/nicole/Documents/GitHub/QuantPrompt/docs/1.2.0 |
| Target Version | 1.3.0 |
| Created At | 2026-06-16T09:34:50 |

## Iteration Goal

Observe 晋级逻辑：在保留 ChatGPT 生成 Markdown/YAML 后上传 Worker 的人工工作流、保留 category 兼容、不做任何券商自动交易的前提下，让 category=observe 的股票在满足明确晋级条件时在 Worker 中显示为可晋级候选/候选观察，提供晋级阶段、阻断原因和人工检查，但绝不产生 BUY 动作、不改写原始 category。

## Orchestrator Rules

- Execute every stage in order.
- Builder must not write `qa/`.
- QA must not modify code.
- Fixer must not modify QA standards.
- Release Judge must not modify code.
- `SKIPPED` and `NOT RUN` are not `PASS`.
- No `qa/ISSUE_LIST.md` means no RC.
