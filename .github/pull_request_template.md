<!-- 一个 PR 只解决一个 Issue。规矩见 docs/协作.md。 -->

Closes #

## 这个 PR 只做了一件事

<!-- 一两句话：改之前是什么样，改之后是什么样。 -->

## 改了哪些文件

<!-- 按文件夹列出来，每个写一句为什么要改它。 -->

## 风险

<!-- 有源文件超过 400 行时，写一句为什么不拆。 -->

<!-- 照 docs/协作.md 的「四个风险标签怎么判断」勾选，可以多选；四个都套不上就勾最后一个。 -->

- [ ] 低风险：只改了 `src/content/`（不含 `maps/`）、`src/art/`、`docs/`
- [ ] 改规则：`tests/L4-replay/replay.test.js` 里的 `GOLDEN` 指纹变了（写一句为什么变）
- [ ] 改存档：改了 `src/port/migrations.js`，或加了 `tests/fixtures/save-v*.json`
- [ ] 要浏览器测：改了 `src/world/`、`src/app/`、`src/panels/`、`src/platform/`、`src/shell/`、`src/content/maps/`、`index.html`，或动了开局
- [ ] 都不是：只改了 `tests/`、`tools/`、`.github/`、根目录的配置和说明，或者只是重构、指纹没变（由 cS000h 自己看）

## 怎么试的

<!-- 试玩路径，比如：开新档 → 去菜地锄一格 → 看到了…… 改了画面的附截图。 -->
<!-- 改了画面的，附上 TESTING.md「真机清单」里实际走过的几行。 -->

## 顺便发现的问题

<!-- 做的时候看到的别的问题，没有在这里修，另开了 Issue：#xx。没有就写「无」。 -->
