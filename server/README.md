# 《稻》叙事网关

在仓库根目录用 Node.js 22 或更新版本运行 `npm run gateway`。没有密钥时默认使用本地模拟。
`GET /api/voice` 查看模式和模型名。

| 变量                | 默认值                             | 用途                             |
| ------------------- | ---------------------------------- | -------------------------------- |
| `VOICE_MODE`        | 有密钥时为 `deepseek`，否则 `mock` | `deepseek`、`mock` 或 `off`      |
| `DEEPSEEK_API_KEY`  | 空                                 | 从网关进程的环境读取             |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com`         | 模型 API 基址                    |
| `VOICE_MODEL`       | `deepseek-flash`                   | 模型标识                         |
| `PORT`              | `8787`                             | 网关端口                         |
| `VOICE_STATIC`      | `dist`                             | 提供网页的目录                   |
| `VOICE_ORIGINS`     | 空                                 | 额外允许的完整网页来源，逗号分隔 |
| `VOICE_DAILY`       | `2000`                             | 每个 UTC 日最多调用模型的条数    |

Vite 或 GitHub Pages 跨域调用时，把来源填到 `VOICE_ORIGINS`。HTTPS 网页也需要 HTTPS 网关。
每个来源 IP 每分钟至多 30 批。每批至多 12 条、32 KiB。模型处理超过 10 秒时，返回已经完成且合格的条目。

`POST /api/voice` 的正文和回包如下。一条也装在数组里。

```json
{
  "items": [
    {
      "key": "news.38.57",
      "genre": "rumorHeadline",
      "speaker": "shi",
      "facts": { "thing": "新米" },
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

单条字段名按 #108 对查询的描述暂定。`allowed` 是许可的人名、地名和菜名列表。
#108 合入后以实际查询回包对齐。游戏发请求前按说话人的见闻筛事实。网关先检查文字格式，接入层再用
`narrate.check` 核对知情边界。

浏览器端用 `createVoice({ url })`。调用 `request(items)` 得到候选结果。
调用方校验通过后用 `remember(key, text)` 存，用 `get(key)` 取，用 `clear()` 清空。
URL 留空时不会发请求，缓存最多 400 条。这个底座尚未接入游戏的过夜、便条和茶摊。
