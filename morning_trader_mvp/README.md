# morning_trader_mvp

A股超短线 `plan.yaml` 通用早盘执行器。

v0.5 默认不使用 AKShare，支持：

- 东方财富直连：`--provider em`
- 腾讯行情直连：`--provider tencent`
- 自动兜底：`--provider auto`
- 本地模拟行情：`--provider mock`
- 终端输出 + Markdown 保存
- 本地网页 Dashboard，支持 10 秒自动刷新

## 安装

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Linux/macOS:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## 校验 plan

```powershell
python -m morning_trader.validate --plan plans/2026-05-27.yaml
```

## 终端模式：9:25

```powershell
python -m morning_trader.run `
  --plan plans/2026-05-27.yaml `
  --provider auto `
  --no-proxy `
  --phase 925 `
  --out output/0925_report.md `
  --write-error-report
```

## 终端模式：9:35

```powershell
python -m morning_trader.run `
  --plan plans/2026-05-27.yaml `
  --provider auto `
  --no-proxy `
  --phase 935 `
  --out output/0935_report.md `
  --write-error-report
```

## 网页 Dashboard：10 秒自动刷新

```powershell
python -m morning_trader.web `
  --plan plans/2026-05-27.yaml `
  --provider auto `
  --no-proxy `
  --refresh 10 `
  --host 127.0.0.1 `
  --port 8787 `
  --open
```

打开：

```text
http://127.0.0.1:8787/
```

页面每 10 秒刷新一次。每次刷新都会重新读取 `plan.yaml`、重新拉行情、重新执行规则引擎。

可手动切换阶段：

```text
http://127.0.0.1:8787/?phase=925
http://127.0.0.1:8787/?phase=935
http://127.0.0.1:8787/?phase=intraday
```

导出接口：

```text
http://127.0.0.1:8787/report.md
http://127.0.0.1:8787/api/status
```

## 关键原则

- 行情源失败：默认 `NO_TRADE`。
- `forbidden` 永远不交易。
- `benchmark` 只做板块/情绪锚，不直接交易。
- `observe` 只观察，不交易。
- 只有 `executable` 才可能输出 `BUY_SMALL` / `BUY_CONFIRM`。
- 9:25 默认不追，只等 9:30—9:35 承接确认。

## 股票代码映射

如果 `plan.yaml` 里 `code: null`，程序会尝试用 `config/symbol_aliases.yaml` 做名称到代码映射。

建议你的第二次提示词强制输出股票代码：

```yaml
code: "600183"
name: "生益科技"
```
