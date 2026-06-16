# Iteration Context: 1.2.0

| Item | Value |
|---|---|
| Project | QuantPrompt |
| Project Root | current working directory |
| Project Mode | INCREMENTAL |
| Base Version | 1.1.0 |
| Base Path | /Users/nicole/Documents/GitHub/QuantPrompt/docs/1.1.0 |
| Target Version | 1.2.0 |
| Created At | 2026-06-16T09:08:46 |

## Iteration Goal

Worker V4 Setup Router: 基于 1.1.0 的提示词/YAML 可交易字段，升级 Worker V3 决策引擎为按 setup_type 路由的人工可执行判断面板；保留 ChatGPT 生成 Markdown/YAML 后上传 Worker 的工作流；保留 category 兼容；不做东方财富或任何券商自动交易。

## Orchestrator Rules

- Execute every stage in order.
- Builder must not write `qa/`.
- QA must not modify code.
- Fixer must not modify QA standards.
- Release Judge must not modify code.
- `SKIPPED` and `NOT RUN` are not `PASS`.
- No `qa/ISSUE_LIST.md` means no RC.
