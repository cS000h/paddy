# 《稻》工程规则（给所有在这个仓库里写代码的人和 AI 助手）

这是一款中式田园像素生活 RPG。本文件是唯一的规则来源：不管由谁来写，都按这里的分层、
人物设定和测试要求来。规则和代码不一致时，先停下来问，不要各改各的。

## 先跑这几条

```
npm install       # 第一次
npm run dev       # 开发：http://127.0.0.1:5173/ （加 ?debug 打开写入检查和调试入口 window.__dao）
npm test          # 快测试（fast），每次改动后都要跑
npm run test:pr   # fast 和 medium，含回放指纹检查
npm run test:all  # 全部测试：再加格式、类型、真实浏览器
npm run format    # 按 Prettier 排版
npm run art:sheet # 不开浏览器，把整张场景和素材导出到 .cache/ 里看
```

## 分层

依赖只能从下往上，`tests/L0-static/architecture.test.js` 会自动检查。

| 层         | 放什么                                                                           | 可以引用                                    |
| ---------- | -------------------------------------------------------------------------------- | ------------------------------------------- |
| `kernel`   | 内核：命令事务、规则事件、计算管道、数据切片校验、写入检查、查询                 | 无                                          |
| `content`  | 数据：日历、物品作物、人物设定、台词、地图。只有数据，没有规则                   | 无                                          |
| `sim`      | 规则插件：时间、人物、家当、田地、乡邻、收菜筐、手记                             | kernel、content                             |
| `port`     | 端口：外壳能用的全部接口，加存档格式与升级                                       | sim、content                                |
| `art`      | 素材：用程序画的像素图。纯运算，Node 里也能跑                                    | 无                                          |
| `platform` | 运行环境的差异：存档放哪、窗口切走、画面方向（手机一律横屏）、键鼠还是触屏、声音 | 无                                          |
| `shell`    | 外壳共用的东西：输入意图、界面状态                                               | content                                     |
| `world`    | 像素世界（Phaser）：地图、人、镜头、动作反馈、设备适配器                         | port、content、art、platform、shell、phaser |
| `panels`   | 界面面板（DOM）：日期、体力、工具栏、手记、小窗、触屏摇杆                        | port、content、art、platform、shell         |
| `app`      | 启动与组装，以及跨着几块的流程（过夜、存档、时间流逝）                           | 以上除 kernel、sim 之外的全部               |

`server/` 是仓库外缘的小网关，不打进游戏包。它只许引用 `node:*`、`server/` 内部、`src/content/`
和 `src/sim/voice-check.js`，后者只引用 `content`。密钥只放在网关环境，由架构测试检查引用范围。

三条不能破的约定：

1. **规则和画面之间只有端口。** `world`、`panels`、`app` 只用 `dispatch`（发命令）、`ask`（查询）、
   `onCommit` / `on`（听已经发生的事）、`save`。不许直接读世界的数据结构。
2. **所有人物是同一种数据。** 玩家只是 `world.player.controls` 指着的那个人。东西和钱属于“一户”。
   将来换下一代接班，不应该需要改任何规则。
3. **存档带版本号。** 改了世界的数据结构：`SAVE_VERSION` 加一，在 `src/port/migrations.js` 的 `MIGRATIONS`
   里写上一级怎么升，再留一份旧版本的样本存档（`node tools/make-fixture.mjs`）。

**移动端一律横屏。** 手机竖着拿时，平台层把整个画面转 90 度（`platform.viewport`）。所以：
布局不要写媒体查询，用平台层设在 `#app` 上的 `narrow`、`compact` 两个类；
屏幕坐标要先经 `viewport.toLocal` / `toLocalDelta` 换算，不要直接用 `clientX`、`clientY` 或引擎自己算的指针位置。

规则一侧（kernel、content、sim、port、art、shell）不许碰浏览器、真实时钟和无种子的随机数。
同一个种子、同一串命令，结果必须逐字节相同。

## 改动放在哪儿

| 想做的事                               | 改哪里                                                                                                                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 改提示词或人物口吻                     | `src/content/voice/prompts.js`，并把 `VOICE_REV` 加一                                                                                                                                                           |
| 让模型参与一件会改世界的事             | 用到它的那个插件：挂槽位、具名命令、锁定兜底，照「运行时 AI 接入」                                                                                                                                              |
| 加一种村里的外人                       | 先分清是哪一类：外乡过客（`sim/plugins/passers.js`，手写的故事，一人一段剧情）；流动过客（`sim/plugins/visitors.js`，随机拼的、住几天就走，#86 在它上面加档案）；路人（`world/wayfolk.js`，只在画面，不进存档） |
| 改文案字数或禁用词                     | `src/content/voice/rules.js`，网关和游戏同时生效                                                                                                                                                                |
| 改叙事网关                             | `server/`                                                                                                                                                                                                       |
| 加一种作物、物品、台词，调数值         | `src/content/`                                                                                                                                                                                                  |
| 改浇水、干湿、天气给地加减的水         | `src/content/items.js` 的 `SOIL`、`src/content/weather.js`；跑 `node tools/farm-sim.mjs 100 all` 看四季                                                                                                         |
| 改乡邻去哪儿、几点回家                 | `src/content/people.js` 的 `ROUTINES`、`ROUTINE_DAY`                                                                                                                                                            |
| 改做完一件事后的那段话                 | `src/content/life-text.js`；规则把它写进事实的 `line`，画面照着显示                                                                                                                                             |
| 加一条玩法规则                         | `src/sim/plugins/` 里加一个插件，列进 `src/sim/index.js` 的 `PLUGINS`；验收：新玩法至少有一个[玩家可见出口](docs/玩法出口表.md)，PR 写明是哪一个。                                                              |
| 让画面知道一件新的事                   | 规则里 `fact(...)` 发事实，或 `queries.define(...)` 定义查询；再更新 L3 的端口清单                                                                                                                              |
| 加一张地图、一种物件                   | `src/content/maps/`（数据）+ `src/art/`（画法，登记进 `art/index.js`）                                                                                                                                          |
| 换一张图的画法，或换成手绘图           | `src/art/index.js` 里换它的来源，别处不动                                                                                                                                                                       |
| 加一个村民会做的动作（借、帮、传……）   | 数和见闻的话在 `src/content/deeds.js`（新动作往 `DEEDS` 末尾加），能不能做、做了改什么在 `src/sim/deeds.js`                                                                                                     |
| 村民拿主意要看一样新的处境             | 在 `src/sim/deeds.js` 的 `SITUATION` 和 `READ` 各加一项，再在要用它的动作（`src/content/deeds.js`）的 `at` 里写权重                                                                                             |
| 有热闹时让村民围过去                   | 在自己插件的 `'resident.positions'` 接口里调 `src/sim/crowd.js` 的 `gather`，站位写进那张地图的 `spots`                                                                                                         |
| 院里加一处能修的地方、修好招谁进院     | 名单、材料、话和进院的人在 `src/content/yard-fix.js`，修好的图在 `src/art/yard-fix-sketches.js`                                                                                                                 |
| 院里加一件成就摆件、稻穗纪念           | 哪个成就、摆哪儿、谁看见说什么在 `src/content/keepsakes.js`（稻穗那三件在 `achievement-text.js` 的 `RICE_MARKS`），图在 `src/art/keepsake-sketches.js`                                                          |
| 改各户的营生、年景、大开销             | `src/content/purse.js`；跑 `node tools/village-sim.mjs` 看一季下来各户的钱                                                                                                                                      |
| 改本事长得快慢、升级要多少经验         | `src/content/growth.js` 的 `LEVELS`、`XP`；跑 `node tools/growth-curve.mjs` 看几种玩法的曲线                                                                                                                    |
| 改食材归哪一类、膳食结构、口味         | `src/content/diet.js`（数和话）；规则在 `src/sim/plugins/diet.js`，口味怎么判在 `src/sim/taste.js`                                                                                                              |
| 改没有菜谱的菜怎么起名                 | `src/sim/cuisine-words.js`；有名有姓的菜谱在 `src/content/recipes.js` 的 `RECIPES`                                                                                                                              |
| 改心烦怎么涨落、哪件事算什么做法       | `src/content/stress.js`；性情顺着、违着哪些做法在 `src/content/traits.js`                                                                                                                                       |
| 加一件找上门、碰上的事（局面）         | 谁在场、什么性情、选项和后果在 `src/content/scenes.js`；什么时候冒出来在 `src/sim/plugins/scenes.js`                                                                                                            |
| 改节令、年景                           | `src/content/almanac.js`（节日、年景的话和哪户受累），聚人和传话在 `src/sim/plugins/almanac.js`                                                                                                                 |
| 改村民的盼头                           | `src/content/hopes.js`；你能插手的那一件在 `scenes.js` 的 `hope.*`                                                                                                                                              |
| 改头半个月怎么攒出性情                 | `src/content/leaning.js`（攒多少冒一句、跟家里性情顶着的话）                                                                                                                                                    |
| 改借钱还钱、接济、传闲话、顺手拿       | 做不做的权重在 `src/content/deeds.js`，别的数和话在 `debts.js`（开口借、还钱的在 `purse-lines.js`）；规则在 `src/sim/plugins/debts.js`、`quiet-deeds.js`                                                        |
| 调村里的数以后，看改了多少             | 子 Issue 写明 `--focus`，一批种子调数，换 `--from 201` 确认，PR 贴两张比较表。命令见 `tools/village-sim.mjs` 开头                                                                                               |
| 村民拿主意时要用随机                   | 在 `src/sim/streams.js` 的 `STREAM` 末尾登一个新编号、写一句用在哪儿，再调 `roll`；别用 `core.random`，也别拿 `meta.seed` 当种子                                                                                |
| 让一件活在世界里演出来（采、劈、做饭） | 动作帧画在 `src/art/acts-*.js`（共用的小人在 `worker.js`）；演哪几步写在 `src/world/scripts.js`                                                                                                                 |
| 支持一种新的输入设备（比如手柄）       | `src/world/input.js` 里加一个适配器，发的还是那几种意图                                                                                                                                                         |
| 上一个新的运行环境（桌面壳、小游戏）   | 照 `src/platform/web.js` 的形状再写一个平台                                                                                                                                                                     |
| 加一种小窗                             | 在 `src/panels/` 写视图函数、登记进 `modals.js` 的 `VIEWS`，用 `panels/html.js` 拼                                                                                                                              |
| 小窗按钮要做的事                       | `src/app/` 里按主题分的 `*Actions`（行囊吃喝在 `home.js`），`main.js` 只负责组装                                                                                                                                |
| 世界提示条和面板都要说的话             | `src/shell/words.js`（例如体力价钱的写法）                                                                                                                                                                      |
| 程序出错时怎么记、怎么告诉玩家         | `src/app/problems.js`；画面一侧的保护在 `src/world/safety.js`                                                                                                                                                   |
| 换引擎或换镜头                         | 只动 `src/world/`                                                                                                                                                                                               |

## 写一个规则插件

```js
export const example = {
  id: 'sim.example',
  provides: ['example'], // 它提供的服务
  requires: ['schema', 'commands', 'reactions', 'queries', 'store'], // 它用到的服务，没列的用不了
  writes: ['example'], // 它自己直接改的数据切片，只列自己的
  install(ctx) {
    const { schema, commands, reactions, queries, store } = ctx.services;
    schema.slice('example', {
      initial: () => ({ n: 0 }),
      validate: s => Number.isInteger(s.n) || 'n',
    });
    commands.register('example.do', ({ draft, input, fact }) => {
      if (input.n > 3) return { ok: false, reason: '给玩家看的拒绝原因' };
      draft.world.example.n += 1;
      store.add(draft.world, 'veg.qingcai', 1); // 动别人的数据，走别人的服务
      fact('example.done', { n: draft.world.example.n });
    });
    reactions.on('day.started', s => (s.world.example.n = 0)); // 听别人发的事
    queries.define('example', w => ({ n: w.example.n })); // 给画面的只读答案
    ctx.provide('example', Object.freeze({ bump: ctx.own(w => (w.example.n += 1)) })); // 会改数据的服务用 ctx.own 包住
  },
};
```

选哪种机制：要结果或可能被拒绝，直接调服务；“发生了一件事”，发事实让别人听；
一个数被好几处加减，用计算管道（`compute.tap`）；给画面看的，定义查询。

几条守住韧性的规矩（内核和测试会查）：

- **模型文字只进浏览器缓存。** 回包须经 `narrate.check(item, text)` 校验，返回 `stale` 就丢弃。
- **只有命令本身能拒绝。** 反应（`reactions.on`）里调到会 `refuse` 的服务，内核当成程序出错。
  过夜、走时这类玩家推不掉的事尤其如此：清早的回礼放不进行囊，用 `pack.deliver`（放不下就收进家里），
  不能让“行囊满了”把睡觉都否掉。
- **每人、每户、每张地图一份的数据**，`validate` 先用 `is.keyedBy(all, 名单)` 查齐，再查每一项；
  只查“每一项都对”，空对象、数组、`true` 都能蒙混过去。
- **命令的输入在端口查过**：只能是普通的 JSON 数据，带原型链上名字（`constructor`、`__proto__`……）
  的直接拒绝。规则里查数据表仍然用 `Object.hasOwn`。
- **加了新命令**，在 `tests/chaos.js` 里教乱玩的人怎么用它；不教的话 L4-03 会点名。
  加了新的存档数据，L3-03 会随机弄坏它，看校验挡不挡得住。

外壳一侧（world、panels、app）出错的去处只有一个：`report(error, where)`（`src/app/problems.js`）。
端口、外壳状态、输入意图的听众都各自隔开，一个出错不连累别的；画面每一帧、场景的 `update`
和定时回调都包了一层（`src/world/safety.js`），一帧出错下一帧照常。新写的定时回调、异步按钮
也照这样包：定时回调里用 `scene.guard(fn)`，按钮动作由面板统一接住。

## 运行时 AI 接入

模型是「第二个玩家」：它说的话、出的主意，和玩家的操作一样，要么只进画面，要么经过规则校验才算数。
没有网关、断网、超时、回包不合格，游戏都照常往下走，玩家只是看不到润色和新花样。
village-sim、乱玩测试和离线单文件版都不调模型，它们看到的世界必须和联网时一样完整。

先分清是哪一类：

| 类别                         | 例子                       | 走哪条路                                                            | 进存档吗             |
| ---------------------------- | -------------------------- | ------------------------------------------------------------------- | -------------------- |
| 表达类：只换说法，不改世界   | 风闻、灶台品鉴、村志、聊聊 | `src/app/voice.js` 的 `now()` / `overnight()`，规则出事实包和兜底句 | 不进，只进浏览器缓存 |
| 提案类：会改世界、要记进存档 | 流动过客的档案（#86）      | 规则先挂槽位，模型经具名命令改写，到日子规则锁定                    | 进                   |

**表达类**照「写一个规则插件」里那条：回包经 `narrate.check(item, text)` 校验，`stale` 就丢弃。
表达类带出的数值变化（聊一次加好感、记「今天聊过」）仍走原来的规则命令，模型只出文字。

**提案类只用这一种做法：提前挂槽位，到日子锁定。**

1. **规则先开槽位，并且提前。** 要在第 N+1 天用到的东西，最晚第 N 天由规则写进存档：
   `{ id, day: N+1, fallback, ai: null, locked: false }`。`fallback` 用规则自己的随机数现拼好，
   和不接模型时一模一样。槽位由用到它的那个插件自己拥有（写进它的 `writes` 切片）。
2. **模型只能改写没锁的槽位，而且只能走具名命令。** 命令按插件和动作命名，比如 `visitor.describe`，
   不做 `ai.propose` 这种什么都能装的口袋。命令输入要自带完整内容，不引用浏览器缓存。
3. **命令要校验语义，不看全局版本号。** 端口发命令时自己填当前 revision，所以不会因为回包晚到
   报 `Stale command`；真正要防的是局面变了，模型是照着旧局面写的。命令要查：槽位还在、没锁、
   日子对得上、牵涉到的人和地方都还在；任何一项不对就拒绝，app 丢掉这份回包，不重试。
4. **到日子，规则在 `day.started` 里锁定。** 有通过校验的 `ai` 就用它，没有就用 `fallback`。
   锁定后再来的命令一律拒绝。锁定这一步不能拒绝，也不能等模型。
5. **字段分两类。** 规则会读的字段（身份、性情、目的这类）只能从 `src/content/` 里现成的表里选，
   表外的值拒绝。自由文字（来历、口头禅）只拿来显示，规则不读也不解析；它不能进说书人、风闻、
   村民接话的素材（`narrate.requests`、`talk.news`），也不能提村里人的名字，免得模型编的事被当成事实传下去。
6. **存进去的模型文字要能经受坏档和分享。** 每个字段限长，只收中文和常用标点；写进 `validate`，
   L3-03 会随机弄坏它；界面上标「AI 生成」。
7. **收口：存档只留还在用的。** 槽位锁定时，内容搬进正式的实体（比如当天进村的过客），槽位随即删掉；
   实体离开时一并删掉。同时开着的槽位有上限，过了日子还没锁的槽位清早直接清掉。
   长局（L4-03）里存档大小不能随天数一直涨。
8. **测试不调模型。** L2 至少测：锁定前写入生效、锁定后拒绝、日子不对拒绝、表外值拒绝、
   不发命令时用 `fallback`、锁定后槽位已清理。在 `tests/chaos.js` 里教乱玩的人用写死的样例调这条命令；
   第一次教会它时回放指纹会变，写明原因。
9. **额度另算。** 网关给提案类单独留一份每日额度，不和润色抢；不在白天为每个局面实时请求模型。

## 测试

规则写在 `TESTING.md`。要点：加测试必须在那张清单里登记；规则测试只通过端口发命令；
行为有意改变时，按 L4 测试的提示更新基线指纹，并在提交说明里写明为什么变。

## 写法

- 提交前跑 `npm run format` 和 `npm run test:pr`。一行不超过 100 个字符。
- 单个源文件超过 400 行会提醒，在 PR 里说明为什么不拆；超过 600 行检查失败。
- 注释用中文写“为什么”，不写“这一行在做什么”。给玩家看的文字全部是中文。
- 画面和手感的改动，按 `TESTING.md` 末尾的 L6 清单试玩，把结论写进提交说明。
- 时间参数、数值都是占位：单日长度、季节天数、经济平衡还没有定案，只从 `src/content/` 读。

## 几个人一起写

几个人各自带着 AI 在同一个仓库里写，靠 GitHub 的 Issue 和 PR 协作。给人看的那份在
[docs/协作.md](docs/协作.md)（风险标签怎么判断也在那里）。AI 照下面做：

1. **一个 Issue 一个分支一个 PR。** 从最新的 main 开分支，名字带 Issue 编号（如 `fix/12-灶台按钮`）。
   PR 描述照 `.github/pull_request_template.md` 填，第一行 `Closes #编号`。
2. **先报再改。** 动手前告诉人：要改哪些文件、各为什么；照 docs/协作.md 属于哪几个风险标签；
   要跑哪些测试；会不会改已有的测试。人点头再改。
3. **只做这一件事。** 做的过程中发现别的问题，不要修，用 `gh issue create` 记成新 Issue
   （用不了 `gh` 就把标题和内容写给人），在 PR 的「顺便发现的问题」里列出编号。不顺手重构、不顺手改格式。
4. **新玩法、改玩法方向、改存档、工程类**（流程、测试、自动检查、打包发布），Issue 里没有 cS000h 的
   「可以做」就不动手。改存档的同一时间只能有一个 PR。
5. **新玩法太大就拆成几个 PR**：规则插件和 L2 测试 → 端口和 L3 → 世界和面板 → 素材。每个合进去游戏都能玩。
   这种大块开一条总 Issue，拆出来的每一步挂成它的子 Issue（Sub-issues），一条子 Issue 一个 PR，
   PR 里 `Closes` 的是子 Issue。
6. **提 PR 前**：`npm run format:check`、`npm run test:pr` 全过；打了「要浏览器测」的再跑 `npm run test:browser`。
   测试不过就修代码，不删测试、不改断言凑通过；有意改了行为要改测试的，PR 里写为什么。
   只有字体检查报「这些字还没裁进字体」可以先推：GitHub 的「补裁字体」会裁好、提交回这个分支，
   之后再推之前先 `git pull`。补完以后新提交上的检查要等 cS000h 在 PR 页批准才会跑，不用管它。
7. **不碰 `docs/执行方案.md`**，整份只由 cS000h 改。
8. **不合并 PR、不开自动合并、不往 main 推。** 只推自己的分支、开 PR；合并只由 cS000h 来。
9. **README 只写不常变的东西**：游戏是什么、在哪玩、怎么操作、怎么跑起来、文档在哪。改了操作方式、
   运行命令、网址或文档位置，在同一个 PR 里改 README 对应的那一段；加玩法、调数值不碰 README，
   进度只写在 `docs/执行方案.md`。
10. **Issue 和 PR 这样写**（读的是一起开发的人，要一读就懂）：
    - 标题动词开头，说清做什么，再用「以便」「用来」「以免」带出目的，一行写完。
      例：「让村民的决定单独取随机数，以免受其他抽签干扰」。不要写成过程描述或一串要点。
    - 正文最前面三句：**为什么**、**做了什么**（Issue 写「做成什么样」）、**结果**；文件、数据、对比表放在后面。
    - 总 Issue 的清单一步一行：`- [ ] #编号 第 N 步：标题`，最多补半句；怎么做写在子 Issue 正文开头，一两句话。
    - 术语（村志、回放指纹、存档版本……）第一次出现时解释一次；不写只有写的人自己懂的说法。

**和 main 冲突时**（人说「同步最新 main，按 AGENTS.md 解决冲突」）：把 main 合进本分支，然后——

- 回放指纹 `GOLDEN.fingerprint`：取 main 的，跑 `npm run test:pr`，按 L4 的提示写回新指纹。
- 内嵌字体 `src/panels/fonts/chars.txt`、`noto-serif-sc.woff2`：取 main 的，推上去，缺的字「补裁字体」会补上
  （从 fork 提的 PR 补不了，要在本机跑 `npm run font:subset`）。
- 存档版本：main 已经升过版本，本分支的版本号和迁移往后挪一版，重做样本存档（`node tools/make-fixture.mjs`）。
- 登记表（`src/sim/index.js` 的 `PLUGINS`、`src/art/index.js`、`tests/chaos.js`、`TESTING.md` 的清单）：
  两边新加的都留下。
- 别的冲突看不明白两边各想做什么，就停下来问人，不要猜着删。

别人的作品（Gemini 的文字、画的图）单独提交，说明开头写是谁的（「Gemini：」）。

## 接下来做什么

见 [docs/执行方案.md](docs/执行方案.md)。要做的事以 GitHub 上的 Issue 为准，认领了再动手。
