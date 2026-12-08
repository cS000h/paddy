# 《稻》叙事网关

在仓库根目录用 Node.js 22 或更新版本运行 `npm run gateway`。默认关闭生成。
`GET /api/voice` 查看模式和模型名。

默认网页里的 `voice-gateway` 地址为空，游戏照常离线运行。本地联调时，构建前设
`VOICE_GATEWAY=/api/voice`，启动网关时设 `VOICE_MODE=mock`，然后打开 `http://localhost:8787/`。

| 变量                | 默认值                     | 用途                               |
| ------------------- | -------------------------- | ---------------------------------- |
| `VOICE_MODE`        | `off`                      | `deepseek`、`mock` 或 `off`        |
| `DEEPSEEK_API_KEY`  | 空                         | 从网关进程的环境读取               |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | 模型 API 基址                      |
| `VOICE_MODEL`       | `deepseek-flash`           | 模型标识                           |
| `PORT`              | `8787`                     | 网关端口                           |
| `VOICE_STATIC`      | `dist`                     | 提供网页的目录                     |
| `VOICE_ORIGINS`     | 空                         | 额外允许的完整网页来源，逗号分隔   |
| `VOICE_DAILY`       | `2000`                     | 每个 UTC 日最多调用模型的条数      |
| `VOICE_TRUST_PROXY` | 空                         | 可信代理后设 `1`，按转发头首段限流 |

`VOICE_GATEWAY` 是构建变量：构建时填入网页的网关地址，不设则网页仍走离线规则。

Vite 或 GitHub Pages 跨域调用时，把来源填到 `VOICE_ORIGINS`。HTTPS 网页也需要 HTTPS 网关。
每个来源 IP 每分钟至多 30 批。每批至多 12 条、32 KiB。
网关等待模型最多 8 秒，超时或上游失败的条目退回当日额度。
网关达到时限时，返回已经完成且合格的条目。

## 部署到 Node 平台（Zeabur、Render 等）

- 构建命令：`npm ci && VOICE_GATEWAY=/api/voice npm run build`。
- 启动命令：`npm run gateway`。一个进程同时提供 `dist/` 网页和 `/api/voice`。
- 运行环境设 `VOICE_MODE=deepseek`、`VOICE_DAILY`，在平台的密钥设置中填 `DEEPSEEK_API_KEY`。
  同源部署时 `VOICE_ORIGINS` 留空。
- 确认网关只经可信反向代理进入，且代理会清理并重写 `x-forwarded-for`，再设
  `VOICE_TRUST_PROXY=1`。打开后按 `x-forwarded-for` 第一段限流；不符合条件就留空。

1. 当日额度存在内存里，实例休眠或重启后清零。费用上限要在 DeepSeek 账户侧设置。
2. 冷启动赶不上第一次过夜的等待时间时，第一夜退回规则文字是正常现象。
3. 构建阶段不要设 `NODE_ENV=production`，否则不会安装 Vite。
4. 上线前在 DeepSeek 控制台核对 `VOICE_MODEL` 是否有效。

`POST /api/voice` 的正文和回包如下。一条也装在数组里。

```json
{
  "items": [
    {
      "key": "news.38.57",
      "genre": "rumorHeadline",
      "speaker": "shi",
      "facts": [{ "thing": "新米" }],
      "limit": 24,
      "allowed": ["新米"],
      "fallback": "新米下来了。"
    }
  ]
}
```

```json
{ "items": [{ "key": "news.38.57", "text": "新米下来了。" }] }
```

`allowed` 最多 16 项，来自说话人的见闻。网关和游戏用同一份规则检查字数、禁用词和实体许可。
真实调用需显式设 `VOICE_MODE=deepseek`，密钥从网关进程环境读取。模拟仅用于本机联调，回包另带
`mock: true`。浏览器只在当前页面保留这些句子，刷新即失效。
模拟模式原样回显合规兜底，兜底未过检查时尝试回「记下了。」。

浏览器端用 `createVoice({ url })`。调用 `request(items)` 得到 `{ items, cache }`。
调用方校验通过且 `cache` 为真时用 `remember(key, text)` 存，用 `get(key)` 取，用 `clear()` 清空。
URL 留空时不会发请求，缓存最多 400 条。浏览器网络超时为 12 秒。
过夜最多等两秒，逾时先用规则兜底；迟到的合格文字可在仍能查到对应事实时存入缓存。
可从「进度与玩法」清掉 AI 写的话。清早便条及当日茶摊采纳模型文字时会标出「AI 写」，
存档照常保留规则文字。

生产模型的配置见 [DeepSeek 接口文档](https://api-docs.deepseek.com/api/create-chat-completion/)。

## 秋社宴席台词（B3）

过夜会预取迎客、过客、乡邻闲聊，按这个顺序逐夜最多 48 条宴席台词。
实测入睡提交后、调用过夜预取时：前一天 06:00 没有宴席菜单；当天 06:00 已有六家的菜，
哪怕长桌还没开，也能预取端菜与聊菜的话。两天 06:00 普通过客仍未到，因此他们基本说规则原句。
这次不在早上补发；如果日后需要，可另开 Issue 用 `voice.now` 补发过客台词。

四批各 12 条最多用 48 条 `VOICE_DAILY` 额度（默认 2000 的 2.4%），另计当夜风闻和村志；
两晚都拉满时最多 96 条宴席台词。模拟网关不访问真模型。客户端的 `VOICE_BATCH`（`src/app/voice.js`）
与网关的 `maxItems` 要一起改，迟到的合格回包仍可进入浏览器缓存。
