日期工作流文件约定：

- `YYYY-MM-DD.yaml`：早盘计划主文件。页面默认按今天读取，缺失时可以直接上传 `plan.yaml` 保存到当天日期。
- `YYYY-MM-DD.md`：可选源材料。只有需要 AI 自动编译或自动生成计划时才用到。

启动工作台。只上传 `plan.yaml` 时不需要 AI Key；需要页面生成时再配置：

```powershell
$env:CODEXZH_API_KEY="sk-你的key"

python -m morning_trader.web `
  --plans-dir plans `
  --ai-api-key $env:CODEXZH_API_KEY `
  --ai-base-url https://api.codexzh.com/v1 `
  --ai-model gpt-5.4 `
  --provider auto `
  --no-proxy `
  --open
```

单独校验：

```powershell
python -m morning_trader.validate --plan path\to\plan.yaml
```
