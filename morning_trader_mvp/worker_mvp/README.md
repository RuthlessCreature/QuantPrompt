# Morning Trader Worker

Cloudflare Worker 版早盘工作台。它不使用 Python、本地文件、`requests` 或 `http.server`，只依赖 Worker `fetch` 和 KV。

## Setup

```powershell
cd morning_trader_mvp\worker_mvp
npm install
wrangler kv namespace create PLANS
wrangler kv namespace create PLANS --preview
```

把创建出来的 KV id 填进 `wrangler.toml`。

不传 `date` 打开页面时，默认计划日为下一工作日（按 Asia/Shanghai，周末顺延；A 股法定假期需要手动切换日期）。Worker 不调用 LLM：全景复盘 Markdown 和 `plan.yaml` 都由页面上传或粘贴保存。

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
