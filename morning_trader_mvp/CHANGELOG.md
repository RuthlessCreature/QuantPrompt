# CHANGELOG

## v0.5

- 新增本地网页 Dashboard：`python -m morning_trader.web`
- 支持 10 秒自动刷新，刷新间隔可用 `--refresh` 修改
- 网页每次刷新都会重新读取 `plan.yaml`、拉行情、执行规则
- 新增 `/report.md` 和 `/api/status` 导出端点
- 网页支持 `?phase=925`、`?phase=935`、`?phase=intraday` 手动切换阶段
- 网页行情源失败时显示错误页，并自动重试；默认动作 `NO_TRADE`

## v0.4

- 报告默认终端打印，同时可保存 Markdown
- 增加 `--quiet`

## v0.3

- 移除 AKShare 主链路
- 增加东方财富直连、腾讯直连、auto fallback

## v0.2

- 增加 `--no-proxy`
- 增加 provider 错误报告

## v0.1

- 初版 plan.yaml 读取、行情获取、规则执行、Markdown 报告
