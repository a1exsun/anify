# 小游戏

每个文件夹是一个游戏。加一个小游戏，就是在这里加一个文件夹并向 `dev` 提 Pull Request。合并并发布后，它自动出现在公寓的游戏柜里，不用上传，也不用登记。

| 文件夹 | 内容 |
| --- | --- |
| `riichi` | 立直麻将，自己画界面的网页游戏 |
| `riichi-3d` | 同一套规则，在公寓的桌子上玩 |
| `tic-tac-toe` | 在桌子上玩的最小示例，对手是电脑 |
| `stage.ts` | 桌上游戏共用的消息和方块模型 |
| `playwright.table.ts` | 桌上游戏浏览器测试的共用配置 |
| `build.ts` | 构建所有游戏和它们的清单 `games.json`，发布和本机启动都用它 |

```sh
cd apps/web/games/tic-tac-toe
node --run test
node --run test:e2e  # 在浏览器里，坐在公寓的桌子前玩
```

在仓库根目录运行 `node --run dev`，游戏柜里就有这些游戏。改了代码，退出再打开那个游戏就是新的。

不要的游戏删掉文件夹、再运行 `corepack pnpm install` 就行。`riichi-3d` 用的是 `riichi` 的规则代码，所以删 `riichi` 时要一起删它。

## 每个游戏要有的

- 文件夹名只用小写字母、数字和 `-`，以字母开头。游戏的编号由它算出，上线后不要改名。
- `package.json`，`name` 以 `@anify/game-` 开头，否则 CI 不装它的依赖；`title` 写中英两个名字：`"title": { "zh": "井字棋", "en": "Tic-tac-toe" }`。
- `src/main.ts`，连同它引用的代码和 glb 模型打成一个 `game.js`。
- `static/index.html`，用 `<script src="game.js">` 加载。有样式就放在 `static/game.css`。`static/` 里不能有别的文件，图用代码画或做进 glb 模型。不能写内联的脚本和样式。
- 不能用 WebGL 和 WebGPU。3D 只由场景来画，走下面的桌上游戏；自己画界面就用 HTML、SVG 或 2D 画布。
- 不符合上面几条时，构建会报错并说明是哪一条。
- 竖屏能玩：在 390×844 的手机上打开时不能横向溢出。浏览器测试会打开这里的每个文件夹，中英文各一次，超出就不能合并。
- `test/*.test.ts`，规则的测试。
- 有浏览器测试时，在 `package.json` 里写 `test:e2e` 命令，CI 会运行它，可以用 Chromium 和 WebKit。没有就不写。
- 用到别人的代码时，把来源和许可全文写在 `THIRD-PARTY.txt`，构建时放在 `game.js` 开头。

游戏在单独的网址和沙盒里运行，只能加载自己的文件，用不了 cookie、存储和网络。它向网页发 `anify.game.ready` 并附上一个消息端口，此后的消息见[说明](../src/game-host/README.md#protocol-v1)。沙盒拦不住 WebRTC，所以审核时要看它往外发什么。第三方代码和素材要写进[清单](../../../docs/provenance.md)。

## 做一个桌上游戏

适合坐下来玩的牌、棋和骰子。规则写在自己的包里，场景只负责摆放、移动和点选，所以不用改 UE，也不用重新打包场景。

1. 复制 `tic-tac-toe`，改 `package.json` 的 `name` 和 `title`，在仓库根目录运行 `corepack pnpm install`。
2. `onStart` 里调用一次 `table.stage`：一个 glb 模型和 0 到 3 个对手的名字，依次坐在右、对面、左；只有一个对手时坐在对面。`onStart` 收到网站的语言，`zh` 或 `en`，玩家看到的每句话都要有这两种。模型里名为 `place` 的根节点是桌子和周围，其余每个根节点是一种棋子，节点名就是 `piece`。可以用 `model()` 拼方块，也可以像 `riichi-3d/model` 那样用 Blender 做。模型的数据都放在这一个文件里：不能写外部地址，不能有动画，贴图只用底色和发光两种。
3. 每次有变化就调用 `table.show`，写出整张桌子现在的样子。`id` 不变的棋子会移过去，新的出现，没写的消失。单位是米和度，桌面中心是原点，玩家坐在 +z。
4. 玩家点了 `touch: true` 的棋子会收到 `onPick`，点了按钮会收到 `onChoose`。提示、按钮、结算表和离开前的确认由网页统一画，触屏、鼠标、键盘和手柄都能用，游戏不用管。
5. 要在浏览器里从头玩一遍，照 `tic-tac-toe/e2e` 写，运行 `node --run test:e2e`。提示、按钮和操作本身不用测，网页自己的 `tests/explore-ue/table.spec.ts` 已经测了，它不用这里的任何游戏。

消息的全部字段和上限在 `../src/game-host/stage.ts`。每个编号和棋子名都是 1 到 64 个字，不含换行等控制字符，只差大小写算重复。写错时这局会结束，浏览器控制台里说明是哪一处。游戏的画面框是隐藏的，不能放声音，也不能联网，一秒最多发 30 条消息。

`status` 最多 160 字，屏幕上最多显示 4 行，换行当空格。`panel` 的上限：标题 40 字，正文 4000 字，表格 20 行、每行 6 格、每格 40 字。`choices` 最多 8 个，每个的 `pieces` 最多 4 个。

## 还没有的

- 桌上游戏没有声音。`riichi-3d` 没有牌谱回放，网页版有。
