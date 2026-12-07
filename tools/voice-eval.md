# 复跑叙事评测

登记分支提交、模型和运行日期。导出不读取环境密钥，也不发网络请求。以下命令用
24 个种子，各模拟 42 天。评测用固定抽样种子 114 选出 300 条，默认对每一条各跑一次两组。

```sh
node tools/village-sim.mjs --seeds 24 --days 42 --from 1 --requests .cache/voice-requests.json
node tools/voice-eval.mjs --mock
node tools/voice-eval.mjs .cache/voice-requests.json --deepseek --n 20 --days 42
node tools/voice-eval.mjs .cache/voice-requests.json --deepseek --n 300 --days 42
```

`--deepseek` 从当前进程读 `DEEPSEEK_API_KEY`，复用正式网关提示词和模型请求格式，
把过滤前原文交给游戏的 `checkNarration`。默认模型为 `deepseek-flash`，可用 `VOICE_MODEL`
指定。它每批并发至多六条，批次间隔至少 2.1 秒，单条超时 12 秒。先小跑核对，再运行正式样本。

也可在本地启动网关，改用 `--gateway http://localhost:8787`。脚本每次送一条，
请求间隔至少 2.1 秒。网关已拦下的原文无法观察，报告会标明该口径。若只跑一组，
传 `--arm known` 或 `--arm all`。`--out .cache/run.json` 同时生成 JSON 和 Markdown。
生成文件留在 `.cache/`。`--days` 用于记录导出时配置的每局天数。

两组共用同一批事件、说话人和许可名单，只有发送的事实不同。格式合规和兜底均以请求总数为
分母。知情越界按未知见闻独有的实体做字面命中检测，分别按有原文条数和总请求条数计算。
遇到缺失原文或异常，结果记录原因。越界命中单独统计，兜底采用共享校验器和传输结果。
明细 JSON 包含发出的请求、返回原文、规则兜底、实际采用的文本及命中的未知实体。
