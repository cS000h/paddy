# 叙事文案对照评测

```sh
node tools/voice-eval.mjs --mock
node tools/voice-eval.mjs requests.json --gateway http://localhost:8787 --n 300
```

默认跑两组。用 `--arm known` 或 `--arm all` 只跑一组。用 `--out 结果.json` 指定明细，汇总写到同名 Markdown。
默认输出在 `tools/eval-output/`。离线样例用附件中的角色卡、字数限制、词表和部分兜底句，刻意包含坏格式、超时和越界。

真实评测的输入是 JSON 数组，每条包含 `id`、`genre`、`speaker`、`knownFacts`、`allFacts`、
`allowed`、`forbiddenEntities` 和 `fallback`，可加 `limit`、`game` 和 `day`。
两组使用相同的条目与许可名单，仅替换发给网关的事实。`forbiddenEntities` 只留给评测器使用。
`allFacts` 可能含角色不知情的游戏事实，只在受控评测中送给网关。

判越界时查原文中是否出现禁止词条。例如「小乔家」也会命中「小乔」。
汇总同时给出以可见原文为分母和以总请求为分母的比例。真实网关不返回被拦截的原文，
因此真实运行中这两项都只反映已观察到的越界，漏掉的原文不能按合格计入。所有没采纳的请求都记作兜底。

#108 合入后接上 `village-sim` 的请求导出和正式校验器。留存复现实验时的代码提交、模型、日期、局数、
模拟天数、抽样条数和抽检结论。每天的真实请求和模型样本由实际联调产生。
