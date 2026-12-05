# 《稻》叙事网关

在仓库根目录用 Node.js 22 或更新版本运行 `npm run gateway`。默认关闭生成。
`GET /api/voice` 查看模式和模型名。

默认网页里的 `voice-gateway` 地址为空，游戏照常离线运行。在本地试用时，把 `index.html` 的
该 meta 标签的 `content` 改成 `/api/voice`，执行 `npm run build` 和 `npm run gateway`，
然后打开 `http://localhost:8787/`。联调时显式设 `VOICE_MODE=mock`。公开版和离线包可以继续使用空地址。

| 变量                | 默认值                     | 用途                             |
| ------------------- | -------------------------- | -------------------------------- |
| `VOICE_MODE`        | `off`                      | `deepseek`、`mock` 或 `off`      |
| `DEEPSEEK_API_KEY`  | 空                         | 从网关进程的环境读取             |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | 模型 API 基址                    |
| `VOICE_MODEL`       | `deepseek-flash`           | 模型标识                         |
| `PORT`              | `8787`                     | 网关端口                         |
| `VOICE_STATIC`      | `dist`                     | 提供网页的目录                   |
| `VOICE_ORIGINS`     | 空                         | 额外允许的完整网页来源，逗号分隔 |
| `VOICE_DAILY`       | `2000`                     | 每个 UTC 日最多调用模型的条数    |

Vite 或 GitHub Pages 跨域调用时，把来源填到 `VOICE_ORIGINS`。HTTPS 网页也需要 HTTPS 网关。
每个来源 IP 每分钟至多 30 批。每批至多 12 条、32 KiB。网关等待模型最多 8 秒，超时或上游失败的条目退回当日额度。
网关达到时限时，返回已经完成且合格的条目。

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
可从「进度与玩法」清掉 AI 写的话。清早便条及当日茶摊采纳模型文字时会标出「AI 写」，存档照常保留规则文字。

生产模型的配置见 [DeepSeek 接口文档](https://api-docs.deepseek.com/api/create-chat-completion/)。
