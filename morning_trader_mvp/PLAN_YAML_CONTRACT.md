# plan.yaml 生成约束

这段追加到你的“第二次提示词”末尾，避免大模型输出伪 YAML。

```text
硬性格式要求：
1. 必须输出严格 YAML，不允许使用 Markdown bullet `*`，列表只能使用 `-`。
2. 所有子字段必须正确缩进两个空格。
3. `market:` 下的字段必须缩进，例如：
   market:
     state: ""
     emotion_score: 0
4. `sectors:` 和 `stocks:` 必须是 YAML list，例如：
   sectors:
     - name: ""
       status: ""
   stocks:
     - code: "600000"
       name: ""
5. 禁止输出 `quality_gate.yaml_ready_for_python: true`，除非 YAML 能被 Python 的 `yaml.safe_load()` 直接解析。
6. code 能查到必须填写 6 位字符串；查不到才允许 null。
7. 不允许把字段名写到上一个 list item 的缩进下面，例如：
   错误：
     front_stocks:
       - "A"
         medium_stocks:
   正确：
     front_stocks:
       - "A"
     medium_stocks:
       - "B"
8. 最后只输出 YAML，不要输出代码块标记。
9. `human_action_summary.priority_next_morning` 必须只包含 `category: executable` 的股票，数量 3—6；没有 executable 时允许空列表。
10. `stocks` 仍然最多 12 只，但它是核心宇宙，不等于全部可交易；benchmark/observe/forbidden 不得进入早盘优先队列。
11. `category: observe` 可以包含 `promotion_conditions: []`，只表示“可晋级观察/人工复核”条件；它不改变 category，不赋予交易权限，不得进入 `priority_next_morning`，也不得把动作写成 BUY。
```

## v0.3 额外约束：不要依赖 AKShare

本项目 v0.3 起，主链路不再使用 AKShare。为了让 `tencent` 兜底源可用，`plan.yaml` 必须尽量输出股票代码：

```yaml
code: "600183"
name: "生益科技"
```

如果原文没有代码，第二次提示词应基于股票名称补充 A 股代码；若无法确认，才允许 `code: null`，并在 `missing_fields` 里标注 `code`。

`quality_gate.yaml_ready_for_python: true` 的最低要求：

1. `yaml.safe_load()` 可以解析。
2. `stocks` 数量 <= 12。
3. 每只股票 `category` 合法。
4. 每只股票 `action_if` 只使用动作枚举。
5. 每只 executable 股票有仓位上限。
6. 每只股票必须有 `code`；如果没有，必须能在 `config/symbol_aliases.yaml` 里找到。
7. 如果输出 1.2 可交易字段，`category: executable` 的 `setup_type` 只能使用 `low_absorb`、`weak_to_strong`、`trend_pullback`、`front_switch_board`、`reboard`、`momentum_confirm`；非 executable 可为空，未知形态不要编造。
8. `entry_zone_low`、`entry_zone_high`、`invalid_price`、`first_reduce_price` 没有原文依据时必须为 `null`，不允许编价格。
9. 如果输出 1.3 观察晋级字段，`promotion_conditions` 必须是 YAML list；缺少明确晋级路径时输出空列表，并在 `no_trade_reason` 说明只能观察。
