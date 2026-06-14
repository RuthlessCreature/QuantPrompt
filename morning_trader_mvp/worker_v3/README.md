# Morning Trader Worker V3

V3 是从 `worker_mvp` / V2 复制出来的独立 Worker。

- Worker name: `morning-trader-v3`
- Production URL: `https://morning-trader-v3.nostalgia-ho.workers.dev`
- KV namespace: `PLANS_V3`
- LLM generation: removed
- Live data: Xuangubao 涨停/炸板/跌停池，Tencent 实时行情/日 K，Sina 5 分钟线
- Low-absorb mode: plan 内票才可能给试错买点，XGB live 新票只进入观察/等待低吸

## V3 SOP

```powershell
cd E:\GitHub\QuantPrompt\morning_trader_mvp\worker_v3
npm install
npm run typecheck
npx wrangler dev --port 8790 --local-protocol http
npx wrangler deploy
```

打开：

```text
https://morning-trader-v3.nostalgia-ho.workers.dev
```

本地验证：

```powershell
curl.exe -F "date=2026-05-27" -F "plan_file=@E:/GitHub/QuantPrompt/morning_trader_mvp/samples/sample_plan.yaml;type=text/yaml" http://127.0.0.1:8790/api/plan
Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8790/api/status?date=2026-05-27&phase=intraday"
```

Cloudflare Worker 版早盘工作台。它不使用 Python、本地文件、`requests` 或 `http.server`，只依赖 Worker `fetch` 和 KV。

## Setup

```powershell
cd morning_trader_mvp\worker_v3
npm install
wrangler kv namespace create PLANS
wrangler kv namespace create PLANS --preview
```

把创建出来的 KV id 填进 `wrangler.toml`。

不传 `date` 打开页面时，默认计划日为当天（按 Asia/Shanghai）；需要看下一交易日时在页面手动切换日期。Worker 不调用 LLM：全景复盘 Markdown 和 `plan.yaml` 都由页面上传或粘贴保存。

## Dev

```powershell
npm run dev
```

打开：

```text
http://127.0.0.1:8787/
```

## Routes

- `GET /`：Dashboard；缺少 plan 时提示上传复盘和 plan。
- `GET /review`：全景复盘 Markdown tab。
- `GET /overall.md?date=YYYY-MM-DD`：返回已保存全景复盘 Markdown 原文。
- `GET /api/status?date=YYYY-MM-DD&phase=935`：返回决策 JSON。
- `POST /api/plan`：上传或粘贴 `plan.yaml`。
- `POST /api/review`：上传或粘贴全景复盘 Markdown。
- `POST /api/clear-day`：清空当日全景复盘、plan 和旧 source 快照。

KV key 约定：

- `plans:YYYY-MM-DD:yaml`
- `plans:YYYY-MM-DD:overall`
- `plans:YYYY-MM-DD:source`
- `config:symbol_aliases`，可选 JSON，例如 `{ "华塑控股": "000509" }`
