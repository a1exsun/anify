# 小游戏

每个文件夹是一个独立的包，构建后得到一个 ZIP，在 Studio 上传后出现在公寓里。

| 文件夹 | 内容 |
| --- | --- |
| `riichi` | 立直麻将，自己画界面的网页游戏 |
| `riichi-3d` | 同一套规则，在公寓的桌子上玩 |
| `tic-tac-toe` | 在桌子上玩的最小示例，对手是电脑 |
| `stage.ts` | 桌上游戏共用的消息和方块模型 |

```sh
cd apps/web/games/tic-tac-toe
node --run test
node --run build     # dist/tic-tac-toe-1.0.0.zip
```

## 做一个桌上游戏

适合坐下来玩的牌、棋和骰子。规则写在自己的包里，场景只负责摆放、移动和点选，所以不用改 UE，也不用重新打包场景。

1. 复制 `tic-tac-toe`，改 `package.json` 的名字和 `static/manifest.json` 的 `id`、`title`，在仓库根目录运行 `corepack pnpm install`。
2. `onStart` 里调用一次 `table.stage`：一个 glb 模型和 0 到 3 个对手的名字。模型里名为 `place` 的根节点是桌子和周围，其余每个根节点是一种棋子，节点名就是 `piece`。可以用 `model()` 拼方块，也可以像 `riichi-3d/model` 那样用 Blender 做。
3. 每次有变化就调用 `table.show`，写出整张桌子现在的样子。`id` 不变的棋子会移过去，新的出现，没写的消失。单位是米和度，桌面中心是原点，玩家坐在 +z。
4. 玩家点了 `touch: true` 的棋子会收到 `onPick`，点了按钮会收到 `onChoose`。提示、按钮、结算表和离开前的确认由网页统一画。

消息的全部字段和上限在 `../src/game-host/stage.ts`。写错时这局会结束，浏览器控制台里说明是哪一处。游戏的画面框是隐藏的，不能放声音，也不能联网，一秒最多发 30 条消息。
