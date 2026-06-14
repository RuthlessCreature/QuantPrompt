# Test Accounts 1.0.0

## App Accounts

No application login exists in 1.0.0. The app assumes a single trusted operator with access to the Worker URL and Cloudflare account.

## Cloudflare Access

The tester needs one of the following:

- Local dev only: no Cloudflare login required after dependencies are installed.
- Production deploy: Cloudflare account with permission to deploy `morning-trader-v3` and manage the `PLANS` KV namespace.

## Secrets

No LLM API key is required. `CODEXZH_API_KEY`, `OPENAI_API_KEY`, and `DEEPSEEK_API_KEY` are not used by Worker V3 1.0.0.

## Test Data

Use disposable dates or the current date when testing upload/clear flows. Do not use production trading-plan dates unless overwrite/clear behavior is intended.

Suggested manual sample content:

```markdown
# 全景复盘测试

| 板块 | 状态 |
| --- | --- |
| 机器人 | 分歧 |
```

Suggested minimal plan should include at least:

- one executable stock with code,
- one observe stock,
- one forbidden stock,
- one sector with front/medium benchmark stocks,
- buy/reduce/sell condition arrays.
