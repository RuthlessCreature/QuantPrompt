# morning_trader_mvp

A股超短线 `plan.yaml` 通用早盘执行器。

v0.6 增加日期工作流：服务启动后默认读取当天计划；缺失时页面会提供“上传/粘贴 plan.yaml”和“AI 生成 plan.yaml”入口。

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
python -m morning_trader.validate --plan path\to\plan.yaml
```

## 终端模式：9:25

```powershell
python -m morning_trader.run `
  --plan path\to\plan.yaml `
  --provider auto `
  --no-proxy `
  --phase 925 `
  --out output/0925_report.md `
  --write-error-report
```

## 终端模式：9:35

```powershell
python -m morning_trader.run `
  --plan path\to\plan.yaml `
  --provider auto `
  --no-proxy `
  --phase 935 `
  --out output/0935_report.md `
  --write-error-report
```

## 本地备用 Dashboard

Cloudflare 不能用时，直接跑这个本地版。它不调用 LLM，只读写本地文件：

- 全景复盘：`plans/YYYY-MM-DD.md`
- 交易计划：`plans/YYYY-MM-DD.yaml`

启动：

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp
.\start_local_fallback.ps1
```

如果 8787 端口被占用：

```powershell
.\start_local_fallback.ps1 -Port 8788
```

不自动打开浏览器：

```powershell
.\start_local_fallback.ps1 -NoOpen
```

不用脚本也可以：

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp
python -m morning_trader.local_web `
  --plans-dir plans `
  --provider auto `
  --no-proxy `
  --host 127.0.0.1 `
  --port 8787 `
  --open
```

打开：

```text
http://127.0.0.1:8787/
```

页面行为和 Worker 版一致：

- Dashboard 有 `plan.yaml` 就拉行情并执行规则。
- Dashboard 没有 `plan.yaml` 就提示上传复盘和 plan。
- 全景复盘页左侧上传/粘贴复盘、上传/粘贴 plan、清空当日。
- 全景复盘页右侧渲染 Markdown reader。
- 刷新频次可选：2s / 5s / 10s / 15s / 30s，默认 5s。

## 网页 Dashboard：10 秒自动刷新

推荐新工作流。只上传或粘贴 `plan.yaml` 时不需要 AI Key；需要页面用 CodexZH/OpenAI-compatible 接口生成时再配置：

```powershell
$env:CODEXZH_API_KEY="sk-你的key"

python -m morning_trader.web `
  --plans-dir plans `
  --ai-api-key $env:CODEXZH_API_KEY `
  --ai-base-url https://api.codexzh.com/v1 `
  --ai-model gpt-5.4 `
  --ai-reasoning-effort high `
  --ai-text-verbosity low `
  --ai-reasoning-summary auto `
  --provider auto `
  --no-proxy `
  --refresh 10 `
  --host 127.0.0.1 `
  --port 8787 `
  --open
```

页面支持切换日期。日期工作流规则：

- 启动参数不需要日期；默认计划日为下一工作日（周末顺延，A 股法定假期手动切换），页面右上角可切换日期。
- 如果 `plans/YYYY-MM-DD.yaml` 已存在，直接读取 YAML。
- 如果 YAML 缺失，页面会让你上传 `plan.yaml`；备用方式是直接粘贴 YAML 内容。
- 如果有全景复盘 Markdown，可以上传/粘贴，让 AI 按 `plan.md` 编译成 YAML。
- 如果选择“自动源材料”，服务会先抓取选股宝涨停池、跌停池、炸板池生成源材料 Markdown，再用 AI 编译 YAML。
- 交易风格默认是低吸、分歧介入、确认后小仓试错，可用 `--trade-style` 修改。

打开：

```text
http://127.0.0.1:8787/
```

页面每 10 秒刷新一次。每次刷新都会重新读取 `plan.yaml`、重新拉行情、重新执行规则引擎。

## Cloudflare Worker 版

Worker 版在 `worker_mvp/`，用于部署到 Cloudflare Workers Paid。它不使用 Python、本地文件、`requests` 或 `http.server`：

- `http.server` 已替换为 Worker `fetch` handler。
- `requests` 已替换为 Worker `fetch()`。
- `plans/YYYY-MM-DD.yaml` 本地文件已替换为 KV：`plans:YYYY-MM-DD:yaml`。
- Worker 不调用 LLM；全景复盘 Markdown 和 `plan.yaml` 都在页面上传或粘贴。
- Dashboard 缺少 plan 时只提示去上传复盘和 plan。

启动本地 Worker：

```powershell
cd worker_mvp
npm install
npm run dev
```

部署前：

```powershell
wrangler kv namespace create PLANS
wrangler kv namespace create PLANS --preview
```

把 KV id 填进 `worker_mvp/wrangler.toml` 后执行：

```powershell
npm run deploy
```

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
